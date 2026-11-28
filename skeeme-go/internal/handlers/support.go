package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"github.com/jmoiron/sqlx"
	"skeeme-go/internal/apierror"
	"skeeme-go/internal/middleware"
)

type SupportHandler struct {
	DB *sqlx.DB
}

func normalizeSupportCategory(raw string) (code string, label string) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "bug":
		return "bug", "Bug"
	case "error":
		return "error", "Error"
	case "billing":
		return "billing", "Billing"
	case "feedback":
		return "feedback", "Feedback"
	default:
		return "general", "Support"
	}
}

func (h *SupportHandler) Contact(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUser(r.Context())
	if user == nil {
		apierror.Write(w, http.StatusUnauthorized, apierror.Authentication, "unauthenticated", "Please sign in to send a support request.", nil)
		return
	}

	err := r.ParseMultipartForm(10 << 20)
	if err != nil {
		apierror.Write(w, http.StatusBadRequest, apierror.Validation, "invalid_request", "Invalid form data.", nil)
		return
	}

	message := strings.TrimSpace(r.FormValue("message"))
	if message == "" {
		apierror.Write(w, http.StatusBadRequest, apierror.Validation, "message_required", "Please describe what happened so we can help.", nil)
		return
	}

	categoryCode, categoryLabel := normalizeSupportCategory(r.FormValue("category"))

	cleanForSubject := message
	prefix := fmt.Sprintf("[%s]", categoryLabel)
	if strings.HasPrefix(strings.ToLower(cleanForSubject), strings.ToLower(prefix)) {
		cleanForSubject = strings.TrimSpace(cleanForSubject[len(prefix):])
	}

	snippet := cleanForSubject
	if len(snippet) > 60 {
		snippet = snippet[:57] + "..."
	}
	subject := fmt.Sprintf("[%s] %s", categoryLabel, snippet)
	if snippet == "" {
		subject = fmt.Sprintf("[%s] Support Request", categoryLabel)
	}

	storedMessage := message
	if !strings.HasPrefix(strings.ToLower(storedMessage), strings.ToLower(prefix)) {
		storedMessage = fmt.Sprintf("[%s] %s", categoryLabel, message)
	}

	_, err = h.DB.ExecContext(
		r.Context(),
		"INSERT INTO support_tickets (user_id, subject, message, status, created_at, updated_at) VALUES ($1, $2, $3, 'open', NOW(), NOW())",
		user.ID,
		subject,
		storedMessage,
	)
	if err != nil {
		apierror.Write(w, http.StatusInternalServerError, apierror.ServiceUnavailable, "support_save_failed", "Could not send your message right now. Please try again.", nil)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{
		"message":  "Support ticket created successfully",
		"category": categoryCode,
	})
}
