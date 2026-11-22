package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"regexp"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/jmoiron/sqlx"
	"skeeme-go/internal/middleware"
	"skeeme-go/internal/models"
)

func TestLocalDayWindowRespectsTimezoneBoundary(t *testing.T) {
	now := time.Date(2026, time.January, 2, 0, 30, 0, 0, time.UTC)
	start, next, timezone := localDayWindow(now, "America/Los_Angeles")
	if timezone != "America/Los_Angeles" {
		t.Fatalf("timezone = %q", timezone)
	}
	if got, want := start.Format("2006-01-02"), "2026-01-01"; got != want {
		t.Fatalf("local date = %s, want %s", got, want)
	}
	if got, want := next.UTC().Format(time.RFC3339), "2026-01-02T08:00:00Z"; got != want {
		t.Fatalf("next reset = %s, want %s", got, want)
	}
}

func TestDailyBrightnessSnapshotCoversEveryProgressValue(t *testing.T) {
	start, next, timezone := localDayWindow(time.Date(2026, time.June, 2, 12, 0, 0, 0, time.UTC), "UTC")
	categories := [][]string{{}, {"notes"}, {"notes", "quizzes"}, {"notes", "quizzes", "flashcards"}}
	for want, completed := range categories {
		snapshot := dailyBrightnessForDay(start, next, timezone, completed)
		if snapshot.CompletedCount != want || snapshot.Goal != 3 {
			t.Errorf("progress = %d/%d, want %d/3", snapshot.CompletedCount, snapshot.Goal, want)
		}
	}
}

func TestRecordDailyActivityCelebratesOnlyNewThirdCategory(t *testing.T) {
	rawDB, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer rawDB.Close()
	db := sqlx.NewDb(rawDB, "postgres")
	now := time.Date(2026, time.June, 2, 12, 0, 0, 0, time.UTC)
	insert := regexp.QuoteMeta("\n\t\tINSERT INTO daily_brightness_completions (user_id, activity_date, category)\n\t\tVALUES ($1, $2, $3)\n\t\tON CONFLICT (user_id, activity_date, category) DO NOTHING\n\t")
	selectCategories := regexp.QuoteMeta("\n\t\tSELECT category FROM daily_brightness_completions\n\t\tWHERE user_id = $1 AND activity_date = $2\n\t\tORDER BY completed_at ASC, CASE category WHEN 'notes' THEN 1 WHEN 'quizzes' THEN 2 ELSE 3 END\n\t")
	for index, category := range dailyActivityCategories {
		mock.ExpectExec(insert).WithArgs(int64(7), "2026-06-02", category).WillReturnResult(sqlmock.NewResult(1, 1))
		completed := append([]string(nil), dailyActivityCategories[:index+1]...)
		rows := sqlmock.NewRows([]string{"category"})
		for _, value := range completed {
			rows.AddRow(value)
		}
		mock.ExpectQuery(selectCategories).WithArgs(int64(7), "2026-06-02").WillReturnRows(rows)
		progress, err := recordDailyActivity(context.Background(), db, 7, "UTC", category, now)
		if err != nil {
			t.Fatal(err)
		}
		if progress.CompletedCount != index+1 || progress.ShouldCelebrate != (index == 2) || !progress.NewlyCompleted {
			t.Fatalf("category %s returned %+v", category, progress)
		}
	}

	// A retry after all three completions has no inserted row and cannot replay.
	mock.ExpectExec(insert).WithArgs(int64(7), "2026-06-02", "flashcards").WillReturnResult(sqlmock.NewResult(0, 0))
	rows := sqlmock.NewRows([]string{"category"}).AddRow("notes").AddRow("quizzes").AddRow("flashcards")
	mock.ExpectQuery(selectCategories).WithArgs(int64(7), "2026-06-02").WillReturnRows(rows)
	duplicate, err := recordDailyActivity(context.Background(), db, 7, "UTC", "flashcards", now)
	if err != nil {
		t.Fatal(err)
	}
	if duplicate.CompletedCount != 3 || duplicate.NewlyCompleted || duplicate.ShouldCelebrate {
		t.Fatalf("duplicate completion returned %+v", duplicate)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestTodayReturnsPersistedActivityOnRepeatedLoads(t *testing.T) {
	rawDB, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer rawDB.Close()
	db := sqlx.NewDb(rawDB, "postgres")
	handler := &DailyBrightnessHandler{DB: db}
	user := &models.User{ID: 21, Timezone: "UTC"}
	date := time.Now().UTC().Format("2006-01-02")
	query := regexp.QuoteMeta("\n\t\tSELECT category FROM daily_brightness_completions\n\t\tWHERE user_id = $1 AND activity_date = $2\n\t\tORDER BY completed_at ASC, CASE category WHEN 'notes' THEN 1 WHEN 'quizzes' THEN 2 ELSE 3 END\n\t")

	for range 2 { // a fresh request simulates a dashboard reload after app restart
		mock.ExpectQuery(query).WithArgs(int64(21), date).
			WillReturnRows(sqlmock.NewRows([]string{"category"}).AddRow("notes").AddRow("quizzes"))
		req := httptest.NewRequest(http.MethodGet, "/daily-brightness", nil)
		req = req.WithContext(middleware.SetUser(req.Context(), user))
		recorder := httptest.NewRecorder()
		handler.Today(recorder, req)
		if recorder.Code != http.StatusOK {
			t.Fatalf("Today status = %d: %s", recorder.Code, recorder.Body.String())
		}
		var response dailyBrightnessSnapshot
		if err := json.NewDecoder(bytes.NewReader(recorder.Body.Bytes())).Decode(&response); err != nil {
			t.Fatal(err)
		}
		if response.CompletedCount != 2 || len(response.CompletedCategories) != 2 || response.ActivityDate != date {
			t.Fatalf("persisted snapshot = %+v", response)
		}
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestLocalDayWindowUsesCalendarMidnightAcrossDST(t *testing.T) {
	for _, test := range []struct {
		name string
		now  time.Time
		want time.Duration
	}{
		{name: "spring forward", now: time.Date(2026, time.March, 8, 12, 0, 0, 0, time.UTC), want: 23 * time.Hour},
		{name: "fall back", now: time.Date(2026, time.November, 1, 12, 0, 0, 0, time.UTC), want: 25 * time.Hour},
	} {
		t.Run(test.name, func(t *testing.T) {
			start, next, _ := localDayWindow(test.now, "America/New_York")
			if got := next.Sub(start); got != test.want {
				t.Fatalf("calendar day duration = %s, want %s", got, test.want)
			}
		})
	}
}

func TestLocalDayWindowFallsBackForInvalidTimezone(t *testing.T) {
	now := time.Date(2026, time.January, 2, 0, 30, 0, 0, time.UTC)
	start, _, timezone := localDayWindow(now, "invalid/timezone")
	if timezone != "UTC" || start.Format("2006-01-02") != "2026-01-02" {
		t.Fatalf("invalid timezone fallback = %q, %s", timezone, start.Format("2006-01-02"))
	}
}

func TestDailyActivityCategoriesAreUniqueAndComplete(t *testing.T) {
	want := []string{"notes", "quizzes", "flashcards"}
	if len(dailyActivityCategories) != 3 {
		t.Fatalf("activity categories = %v", dailyActivityCategories)
	}
	for _, category := range want {
		if !isDailyActivityCategory(category) {
			t.Errorf("category %q was not accepted", category)
		}
	}
	if isDailyActivityCategory("notes ") || isDailyActivityCategory("streak") {
		t.Fatal("unsupported category was accepted")
	}
}
