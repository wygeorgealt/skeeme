package handlers

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jmoiron/sqlx"
	"skeeme-go/internal/middleware"
)

const dailyBrightnessGoal = 3

var dailyActivityCategories = []string{"notes", "summaries", "quizzes", "flashcards"}

type dailyBrightnessDB interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
	SelectContext(context.Context, any, string, ...any) error
	QueryRowxContext(context.Context, string, ...any) *sqlx.Row
}

type dailyBrightnessSnapshot struct {
	ActivityDate        string   `json:"activity_date"`
	Timezone            string   `json:"timezone"`
	CompletedCategories []string `json:"completed_categories"`
	CompletedTaskIDs    []string `json:"completed_task_ids,omitempty"`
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
	count := len(categories)
	if count > dailyBrightnessGoal {
		count = dailyBrightnessGoal
	}
	return dailyBrightnessSnapshot{
		ActivityDate:        start.Format("2006-01-02"),
		Timezone:            timezone,
		CompletedCategories: categories,
		CompletedCount:      count,
		Goal:                dailyBrightnessGoal,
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
		ORDER BY completed_at ASC, CASE category WHEN 'notes' THEN 1 WHEN 'summaries' THEN 2 WHEN 'quizzes' THEN 3 ELSE 4 END
	`, userID, date); err != nil {
		return dailyBrightnessSnapshot{}, err
	}
	snapshot := dailyBrightnessForDay(start, next, timezone, categories)
	snapshot.NewlyCompleted = rows == 1
	snapshot.ShouldCelebrate = rows == 1 && snapshot.CompletedCount == dailyBrightnessGoal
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

func (h *DailyBrightnessHandler) loadTodaySnapshot(ctx context.Context, userID int64, timezone string, now time.Time) (dailyBrightnessSnapshot, error) {
	start, next, timezone := localDayWindow(now, timezone)
	date := start.Format("2006-01-02")
	var categories []string
	if err := h.DB.SelectContext(ctx, &categories, `
		SELECT category FROM daily_brightness_completions
		WHERE user_id = $1 AND activity_date = $2
		ORDER BY completed_at ASC, CASE category WHEN 'notes' THEN 1 WHEN 'summaries' THEN 2 WHEN 'quizzes' THEN 3 ELSE 4 END
	`, userID, date); err != nil {
		return dailyBrightnessSnapshot{}, err
	}

	var taskIDs []string
	_ = h.DB.SelectContext(ctx, &taskIDs, `
		SELECT task_id FROM daily_task_completions
		WHERE user_id = $1 AND activity_date = $2
		ORDER BY completed_at ASC
	`, userID, date)

	snapshot := dailyBrightnessForDay(start, next, timezone, categories)
	if len(taskIDs) > 0 {
		snapshot.CompletedTaskIDs = taskIDs
		if len(taskIDs) > snapshot.CompletedCount {
			count := len(taskIDs)
			if count > dailyBrightnessGoal {
				count = dailyBrightnessGoal
			}
			snapshot.CompletedCount = count
		}
	}
	return snapshot, nil
}

func (h *DailyBrightnessHandler) Today(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUser(r.Context())
	if user == nil {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	snapshot, err := h.loadTodaySnapshot(r.Context(), user.ID, user.Timezone, time.Now())
	if err != nil {
		http.Error(w, "Could not load daily activity", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(snapshot)
}

type completeDailyTaskRequest struct {
	TaskID string `json:"task_id"`
}

func (h *DailyBrightnessHandler) CompleteTask(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUser(r.Context())
	if user == nil {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	var req completeDailyTaskRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid request payload", http.StatusBadRequest)
		return
	}
	taskID := strings.TrimSpace(req.TaskID)
	if taskID == "" || len(taskID) > 64 {
		http.Error(w, "Valid task_id is required", http.StatusBadRequest)
		return
	}

	now := time.Now()
	start, _, timezone := localDayWindow(now, user.Timezone)
	date := start.Format("2006-01-02")

	result, err := h.DB.ExecContext(r.Context(), `
		INSERT INTO daily_task_completions (user_id, activity_date, task_id)
		VALUES ($1, $2, $3)
		ON CONFLICT (user_id, activity_date, task_id) DO NOTHING
	`, user.ID, date, taskID)
	if err != nil {
		http.Error(w, "Could not record daily task", http.StatusInternalServerError)
		return
	}
	rows, _ := result.RowsAffected()

	snapshot, err := h.loadTodaySnapshot(r.Context(), user.ID, timezone, now)
	if err != nil {
		http.Error(w, "Could not load daily activity", http.StatusInternalServerError)
		return
	}
	snapshot.NewlyCompleted = rows == 1
	snapshot.ShouldCelebrate = rows == 1 && snapshot.CompletedCount == dailyBrightnessGoal

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(snapshot)
}
