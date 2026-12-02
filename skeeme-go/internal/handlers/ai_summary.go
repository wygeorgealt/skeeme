package handlers

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"

	"skeeme-go/internal/ai"
	"skeeme-go/internal/middleware"
	dailyusage "skeeme-go/internal/usage"
)

// stripJSONFences removes optional ```json fences some models wrap around output.
func stripJSONFences(s string) string {
	s = strings.TrimSpace(s)
	s = strings.TrimPrefix(s, "```json")
	s = strings.TrimPrefix(s, "```")
	s = strings.TrimSuffix(s, "```")
	return strings.TrimSpace(s)
}

// GenerateSummary handles POST /api/summaries/generate.
// Streams a topic-specific study summary (notes + mind map) as JSON over SSE.
func (h *AIHandler) GenerateSummary(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUser(r.Context())
	if user == nil {
		http.Error(w, `{"error":"Authentication required. Please log in to generate summaries."}`, http.StatusUnauthorized)
		return
	}

	if !h.checkRateLimit(r.Context(), user.ID) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusTooManyRequests)
		json.NewEncoder(w).Encode(map[string]string{
			"error": "Too many requests. Please wait a moment before generating another summary.",
		})
		return
	}

	var req ai.SummaryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Invalid request payload"}`, http.StatusBadRequest)
		return
	}

	content := ""
	if strings.TrimSpace(req.Content) != "" {
		rawNote := strings.TrimSpace(req.Content)
		if len(rawNote) > 12000 {
			rawNote = rawNote[:12000]
		}
		content = rawNote
	}
	if extracted := h.getExtractedText(r.Context(), user.ID, req.ExtractionID); extracted != "" {
		// Cap prompt size; the extractor stores up to 50k chars.
		if len(extracted) > 12000 {
			extracted = extracted[:12000]
		}
		if content != "" {
			content = content + "\n\n" + extracted
		} else {
			content = extracted
		}
	}
	if strings.TrimSpace(req.Topic) == "" && content == "" {
		http.Error(w, `{"error":"Please provide a topic or upload notes to summarise."}`, http.StatusBadRequest)
		return
	}

	reservation, ok := h.reserveDailyUsage(w, r, user.ID, user.SubscriptionTier, h.getIdempotencyKey(r), dailyusage.Summary)
	if !ok {
		return
	}
	usageSucceeded := false
	defer func() {
		if !usageSucceeded {
			h.releaseDailyUsage(reservation)
		}
	}()

	rc, stopHeartbeat, err := h.setupSSE(w)
	if err != nil {
		http.Error(w, `{"error":"Streaming unsupported"}`, http.StatusInternalServerError)
		return
	}
	defer stopHeartbeat()

	if h.LearnerProfile != nil {
		req.DomainHint = h.LearnerProfile.GetPromptHint(r.Context(), user.ID, req.Topic+"\n"+content)
		h.LearnerProfile.RecordAsync(user.ID, "summary", req.Topic, content)
	}

	var accumulatedText strings.Builder
	var streamMutex sync.Mutex

	streamErr := h.AIService.StreamSummary(r.Context(), req, content, func(token string) error {
		streamMutex.Lock()
		defer streamMutex.Unlock()

		accumulatedText.WriteString(token)
		chunkJSON, _ := json.Marshal(map[string]string{"text": token})
		if _, writeErr := fmt.Fprintf(w, "data: %s\n\n", string(chunkJSON)); writeErr != nil {
			return writeErr
		}
		return rc.Flush()
	})

	if streamErr != nil {
		log.Printf("[aiHandler] Summary stream error for user %d: %v", user.ID, streamErr)
		fmt.Fprintf(w, "event: error\ndata: {\"error\":\"stream_interrupted\"}\n\n")
		_ = rc.Flush()
		return
	}

	finalOutput := stripJSONFences(accumulatedText.String())
	var parsed struct {
		Error     string   `json:"error"`
		Title     string   `json:"title"`
		KeyPoints []string `json:"keyPoints"`
	}
	if !json.Valid([]byte(finalOutput)) || json.Unmarshal([]byte(finalOutput), &parsed) != nil {
		log.Printf("[aiHandler] Summary produced invalid JSON for user %d.", user.ID)
		fmt.Fprintf(w, "event: error\ndata: {\"error\":\"incomplete_response\"}\n\n")
		_ = rc.Flush()
		return
	}
	if parsed.Error == "non_educational" {
		fmt.Fprintf(w, "event: error\ndata: {\"error\":\"non_educational\"}\n\n")
		_ = rc.Flush()
		return
	}
	if parsed.Title == "" || len(parsed.KeyPoints) == 0 {
		log.Printf("[aiHandler] Summary missing required fields for user %d.", user.ID)
		fmt.Fprintf(w, "event: error\ndata: {\"error\":\"incomplete_response\"}\n\n")
		_ = rc.Flush()
		return
	}

	dailyBrightness, err := recordDailyActivity(r.Context(), h.DB, user.ID, user.Timezone, "summaries", time.Now())
	if err != nil {
		log.Printf("[aiHandler] Summary daily activity record error for user %d: %v", user.ID, err)
		fmt.Fprintf(w, "event: error\ndata: {\"error\":\"activity_tracking_failed\"}\n\n")
		_ = rc.Flush()
		return
	}

	h.completeDailyUsage(reservation)
	usageSucceeded = true
	activityData, _ := json.Marshal(map[string]any{"daily_brightness": dailyBrightness})
	fmt.Fprintf(w, "event: daily_activity\ndata: %s\n\n", activityData)
	_ = rc.Flush()
	fmt.Fprintf(w, "data: [DONE]\n\n")
	_ = rc.Flush()
}
