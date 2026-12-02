package handlers

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jmoiron/sqlx"
	"skeeme-go/internal/middleware"
)

type SummaryHandler struct {
	DB *sqlx.DB
}

type summaryInputMeta struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Subtitle  string `json:"subtitle"`
	CreatedAt int64  `json:"createdAt"`
}

func (h *SummaryHandler) List(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUser(r.Context())
	if user == nil {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	var payloads []json.RawMessage
	if err := h.DB.SelectContext(r.Context(), &payloads, `
		SELECT payload
		FROM user_summaries
		WHERE user_id = $1
		ORDER BY created_at DESC
		LIMIT 100
	`, user.ID); err != nil {
		http.Error(w, "Could not load summaries", http.StatusInternalServerError)
		return
	}
	if payloads == nil {
		payloads = []json.RawMessage{}
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(payloads)
}

func (h *SummaryHandler) Save(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUser(r.Context())
	if user == nil {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	body, err := io.ReadAll(io.LimitReader(r.Body, 512*1024))
	if err != nil || len(body) == 0 || !json.Valid(body) {
		http.Error(w, "Invalid summary payload", http.StatusBadRequest)
		return
	}

	var meta summaryInputMeta
	if err := json.Unmarshal(body, &meta); err != nil {
		http.Error(w, "Invalid summary payload", http.StatusBadRequest)
		return
	}

	id := strings.TrimSpace(meta.ID)
	title := strings.TrimSpace(meta.Title)
	if id == "" || len(id) > 64 || title == "" {
		http.Error(w, "Summary id and title are required", http.StatusBadRequest)
		return
	}

	createdAt := time.Now().UTC()
	if meta.CreatedAt > 0 {
		createdAt = time.UnixMilli(meta.CreatedAt).UTC()
	}

	if _, err := h.DB.ExecContext(r.Context(), `
		INSERT INTO user_summaries (id, user_id, title, subtitle, payload, created_at)
		VALUES ($1, $2, $3, $4, $5::jsonb, $6)
		ON CONFLICT (id) DO UPDATE
		SET title = EXCLUDED.title,
		    subtitle = EXCLUDED.subtitle,
		    payload = EXCLUDED.payload
		WHERE user_summaries.user_id = EXCLUDED.user_id
	`, id, user.ID, title, strings.TrimSpace(meta.Subtitle), string(body), createdAt); err != nil {
		http.Error(w, "Failed to save summary", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"status": "ok", "id": id})
}

func (h *SummaryHandler) Delete(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUser(r.Context())
	if user == nil {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	id := strings.TrimSpace(chi.URLParam(r, "id"))
	if id == "" {
		http.Error(w, "Summary id is required", http.StatusBadRequest)
		return
	}

	if _, err := h.DB.ExecContext(r.Context(), `
		DELETE FROM user_summaries
		WHERE id = $1 AND user_id = $2
	`, id, user.ID); err != nil {
		http.Error(w, "Failed to delete summary", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"status": "ok"})
}
