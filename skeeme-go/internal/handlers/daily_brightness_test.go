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

const testSelectCategoriesSQL = "\n\t\tSELECT category FROM daily_brightness_completions\n\t\tWHERE user_id = $1 AND activity_date = $2\n\t\tORDER BY completed_at ASC, CASE category WHEN 'notes' THEN 1 WHEN 'summaries' THEN 2 WHEN 'quizzes' THEN 3 ELSE 4 END\n\t"

const testSelectTasksSQL = "\n\t\tSELECT task_id FROM daily_task_completions\n\t\tWHERE user_id = $1 AND activity_date = $2\n\t\tORDER BY completed_at ASC\n\t"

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
	categories := [][]string{{}, {"summaries"}, {"summaries", "quizzes"}, {"summaries", "quizzes", "flashcards"}}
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
	selectCategories := regexp.QuoteMeta(testSelectCategoriesSQL)

	threeCategories := []string{"summaries", "quizzes", "flashcards"}
	for index, category := range threeCategories {
		mock.ExpectExec(insert).WithArgs(int64(7), "2026-06-02", category).WillReturnResult(sqlmock.NewResult(1, 1))
		completed := append([]string(nil), threeCategories[:index+1]...)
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
	rows := sqlmock.NewRows([]string{"category"}).AddRow("summaries").AddRow("quizzes").AddRow("flashcards")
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
	query := regexp.QuoteMeta(testSelectCategoriesSQL)
	taskQuery := regexp.QuoteMeta(testSelectTasksSQL)

	for range 2 { // a fresh request simulates a dashboard reload after app restart
		mock.ExpectQuery(query).WithArgs(int64(21), date).
			WillReturnRows(sqlmock.NewRows([]string{"category"}).AddRow("summaries").AddRow("quizzes"))
		mock.ExpectQuery(taskQuery).WithArgs(int64(21), date).
			WillReturnRows(sqlmock.NewRows([]string{"task_id"}).AddRow("summary_generate"))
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
		if response.CompletedCount != 2 || len(response.CompletedCategories) != 2 || len(response.CompletedTaskIDs) != 1 || response.ActivityDate != date {
			t.Fatalf("persisted snapshot = %+v", response)
		}
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestCompleteTaskRecordsAndReturnsSnapshot(t *testing.T) {
	rawDB, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer rawDB.Close()
	db := sqlx.NewDb(rawDB, "postgres")
	handler := &DailyBrightnessHandler{DB: db}
	user := &models.User{ID: 33, Timezone: "UTC"}
	date := time.Now().UTC().Format("2006-01-02")

	insertTask := regexp.QuoteMeta("\n\t\tINSERT INTO daily_task_completions (user_id, activity_date, task_id)\n\t\tVALUES ($1, $2, $3)\n\t\tON CONFLICT (user_id, activity_date, task_id) DO NOTHING\n\t")
	mock.ExpectExec(insertTask).WithArgs(int64(33), date, "note_create").WillReturnResult(sqlmock.NewResult(1, 1))
	mock.ExpectQuery(regexp.QuoteMeta(testSelectCategoriesSQL)).WithArgs(int64(33), date).
		WillReturnRows(sqlmock.NewRows([]string{"category"}))
	mock.ExpectQuery(regexp.QuoteMeta(testSelectTasksSQL)).WithArgs(int64(33), date).
		WillReturnRows(sqlmock.NewRows([]string{"task_id"}).AddRow("note_create"))

	body := bytes.NewBufferString(`{"task_id":"note_create"}`)
	req := httptest.NewRequest(http.MethodPost, "/daily-brightness/task", body)
	req = req.WithContext(middleware.SetUser(req.Context(), user))
	rec := httptest.NewRecorder()
	handler.CompleteTask(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("CompleteTask status = %d: %s", rec.Code, rec.Body.String())
	}
	var resp dailyBrightnessSnapshot
	if err := json.NewDecoder(bytes.NewReader(rec.Body.Bytes())).Decode(&resp); err != nil {
		t.Fatal(err)
	}
	if resp.CompletedCount != 1 || !resp.NewlyCompleted || resp.ShouldCelebrate {
		t.Fatalf("unexpected CompleteTask response: %+v", resp)
	}

	// Repeated submission of the same task_id must be idempotent and not inflate CompletedCount.
	mock.ExpectExec(insertTask).WithArgs(int64(33), date, "note_create").WillReturnResult(sqlmock.NewResult(0, 0))
	mock.ExpectQuery(regexp.QuoteMeta(testSelectCategoriesSQL)).WithArgs(int64(33), date).
		WillReturnRows(sqlmock.NewRows([]string{"category"}))
	mock.ExpectQuery(regexp.QuoteMeta(testSelectTasksSQL)).WithArgs(int64(33), date).
		WillReturnRows(sqlmock.NewRows([]string{"task_id"}).AddRow("note_create"))

	dupReq := httptest.NewRequest(http.MethodPost, "/daily-brightness/task", bytes.NewBufferString(`{"task_id":"note_create"}`))
	dupReq = dupReq.WithContext(middleware.SetUser(dupReq.Context(), user))
	dupRec := httptest.NewRecorder()
	handler.CompleteTask(dupRec, dupReq)
	if dupRec.Code != http.StatusOK {
		t.Fatalf("duplicate CompleteTask status = %d: %s", dupRec.Code, dupRec.Body.String())
	}
	var dupResp dailyBrightnessSnapshot
	if err := json.NewDecoder(bytes.NewReader(dupRec.Body.Bytes())).Decode(&dupResp); err != nil {
		t.Fatal(err)
	}
	if dupResp.CompletedCount != 1 || dupResp.NewlyCompleted || dupResp.ShouldCelebrate {
		t.Fatalf("duplicate CompleteTask inflated response: %+v", dupResp)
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
	want := []string{"notes", "summaries", "quizzes", "flashcards"}
	if len(dailyActivityCategories) != 4 {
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
