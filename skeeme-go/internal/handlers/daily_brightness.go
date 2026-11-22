package handlers

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/jmoiron/sqlx"
	"skeeme-go/internal/middleware"
)

var dailyActivityCategories = []string{"notes", "quizzes", "flashcards"}

type dailyBrightnessDB interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
	SelectContext(context.Context, any, string, ...any) error
	QueryRowxContext(context.Context, string, ...any) *sqlx.Row
}

type dailyBrightnessSnapshot struct {
	ActivityDate        string   `json:"activity_date"`
	Timezone            string   `json:"timezone"`
	CompletedCategories []string `json:"completed_categories"`
	CompletedCount      int      `json:"completed_count"`
	Goal                int      `json:"goal"`
	NextResetAt         string   `json:"next_reset_at"`
	NewlyCompleted      bool     `json:"newly_completed,omitempty"`
	ShouldCelebrate     bool     `json:"should_celebrate,omitempty"`
}

func localDayWindow(now time.Time, timezone string) (time.Time, time.Time, string) {
	location, err := time.LoadLocation(timezone)
	if err != nil {
		timezone = "UTC"
		location = time.UTC
	}
	localNow := now.In(location)
	year, month, day := localNow.Date()
	start := time.Date(year, month, day, 0, 0, 0, 0, location)
	next := time.Date(year, month, day+1, 0, 0, 0, 0, location)
	return start, next, timezone
}

func dailyBrightnessForDay(start, next time.Time, timezone string, categories []string) dailyBrightnessSnapshot {
	if categories == nil {
		categories = []string{}
	}
	return dailyBrightnessSnapshot{
		ActivityDate:        start.Format("2006-01-02"),
		Timezone:            timezone,
		CompletedCategories: categories,
		CompletedCount:      len(categories),
		Goal:                len(dailyActivityCategories),
		NextResetAt:         next.UTC().Format(time.RFC3339),
	}
}

func recordDailyActivity(ctx context.Context, db dailyBrightnessDB, userID int64, timezone, category string, now time.Time) (dailyBrightnessSnapshot, error) {
	if !isDailyActivityCategory(category) {
		return dailyBrightnessSnapshot{}, fmt.Errorf("unsupported daily activity category %q", category)
	}
	start, next, timezone := localDayWindow(now, timezone)
	date := start.Format("2006-01-02")
	result, err := db.ExecContext(ctx, `
		INSERT INTO daily_brightness_completions (user_id, activity_date, category)
		VALUES ($1, $2, $3)
		ON CONFLICT (user_id, activity_date, category) DO NOTHING
	`, userID, date, category)
	if err != nil {
		return dailyBrightnessSnapshot{}, err
	}
	rows, err := result.RowsAffected()
	if err != nil {
		return dailyBrightnessSnapshot{}, err
	}
	var categories []string
	if err := db.SelectContext(ctx, &categories, `
		SELECT category FROM daily_brightness_completions
		WHERE user_id = $1 AND activity_date = $2
		ORDER BY completed_at ASC, CASE category WHEN 'notes' THEN 1 WHEN 'quizzes' THEN 2 ELSE 3 END
	`, userID, date); err != nil {
		return dailyBrightnessSnapshot{}, err
	}
	snapshot := dailyBrightnessForDay(start, next, timezone, categories)
	snapshot.NewlyCompleted = rows == 1
	snapshot.ShouldCelebrate = rows == 1 && snapshot.CompletedCount == len(dailyActivityCategories)
	return snapshot, nil
}

func isDailyActivityCategory(category string) bool {
	for _, supported := range dailyActivityCategories {
		if category == supported {
			return true
		}
	}
	return false
}

type DailyBrightnessHandler struct{ DB *sqlx.DB }

func (h *DailyBrightnessHandler) Today(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUser(r.Context())
	if user == nil {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	start, next, timezone := localDayWindow(time.Now(), user.Timezone)
	date := start.Format("2006-01-02")
	var categories []string
	if err := h.DB.SelectContext(r.Context(), &categories, `
		SELECT category FROM daily_brightness_completions
		WHERE user_id = $1 AND activity_date = $2
		ORDER BY completed_at ASC, CASE category WHEN 'notes' THEN 1 WHEN 'quizzes' THEN 2 ELSE 3 END
	`, user.ID, date); err != nil {
		http.Error(w, "Could not load daily activity", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(dailyBrightnessForDay(start, next, timezone, categories))
}
