package usage

import (
	"context"
	"database/sql"
	"errors"
	"math"
	"regexp"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/jmoiron/sqlx"
)

func TestDailyLimit(t *testing.T) {
	tests := []struct {
		name    string
		feature Feature
		tier    string
		want    int
	}{
		{"free chat", Chat, "free", 2},
		{"paid chat", Chat, "pro", UnlimitedDailyLimit},
		{"free scan", Scan, "free", 1},
		{"paid scan", Scan, "standard", UnlimitedDailyLimit},
		{"free quiz", Quiz, "free", 1},
		{"paid quiz", Quiz, "pro", UnlimitedDailyLimit},
		{"paid flashcards", Flashcards, "elite", UnlimitedDailyLimit},
		{"paid summary", Summary, "max", UnlimitedDailyLimit},
		{"free summary", Summary, "free", 1},
		{"empty tier is free", Summary, "", 1},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := DailyLimit(tt.feature, tt.tier)
			if err != nil {
				t.Fatalf("DailyLimit() error = %v", err)
			}
			if got != tt.want {
				t.Fatalf("DailyLimit() = %d, want %d", got, tt.want)
			}
		})
	}

	if _, err := DailyLimit("unknown", "free"); err == nil {
		t.Fatal("DailyLimit() expected unsupported feature error")
	}

	if got, err := DailyLimit(Quiz, "guest"); err != nil || got != 1 {
		t.Fatalf("DailyLimit(Quiz, guest) = (%d, %v), want (1, nil)", got, err)
	}
}

func TestReserveGuestEnforcesOneTotalAcrossAllFeatures(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	sqlxDB := sqlx.NewDb(db, "postgres")
	now := time.Date(2026, 3, 2, 12, 0, 0, 0, time.UTC)
	expectedDate := time.Date(2026, 3, 2, 0, 0, 0, 0, time.UTC)

	mock.ExpectBegin()
	mock.ExpectQuery(regexp.QuoteMeta("SELECT id FROM users WHERE id = $1 FOR UPDATE")).
		WithArgs(int64(77)).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(77))
	mock.ExpectExec(regexp.QuoteMeta("INSERT INTO ai_daily_usage_requests")).
		WithArgs(int64(77), "req-2", "quiz", expectedDate).
		WillReturnResult(sqlmock.NewResult(1, 1))
	mock.ExpectQuery(regexp.QuoteMeta("SELECT COALESCE(SUM(used), 0) FROM ai_daily_usage WHERE user_id = $1")).
		WithArgs(int64(77)).
		WillReturnRows(sqlmock.NewRows([]string{"coalesce"}).AddRow(1))
	mock.ExpectRollback()

	_, err = Reserve(context.Background(), sqlxDB, 77, "req-2", Quiz, "guest", now)
	if !errors.Is(err, ErrGuestLimitReached) {
		t.Fatalf("Reserve(guest 2nd action) error = %v, want ErrGuestLimitReached", err)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestReserve(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	sqlxDB := sqlx.NewDb(db, "postgres")
	now := time.Date(2026, 3, 2, 23, 30, 0, 0, time.FixedZone("local", -5*60*60))
	expectedDate := time.Date(2026, 3, 3, 0, 0, 0, 0, time.UTC)
	mock.ExpectBegin()
	mock.ExpectExec(regexp.QuoteMeta("INSERT INTO ai_daily_usage_requests")).
		WithArgs(int64(7), "chat-request", "chat", expectedDate).
		WillReturnResult(sqlmock.NewResult(1, 1))
	mock.ExpectQuery(regexp.QuoteMeta("INSERT INTO ai_daily_usage")).
		WithArgs(int64(7), "chat", expectedDate, 2).
		WillReturnRows(sqlmock.NewRows([]string{"used"}).AddRow(2))
	mock.ExpectCommit()

	reservation, err := Reserve(context.Background(), sqlxDB, 7, "chat-request", Chat, "free", now)
	if err != nil {
		t.Fatalf("Reserve() error = %v", err)
	}
	if reservation.Used != 2 || reservation.Limit != 2 || !reservation.Date.Equal(expectedDate) {
		t.Fatalf("unexpected reservation: %+v", reservation)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestReserveLimitReached(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	sqlxDB := sqlx.NewDb(db, "postgres")
	mock.ExpectBegin()
	mock.ExpectExec(regexp.QuoteMeta("INSERT INTO ai_daily_usage_requests")).
		WithArgs(int64(8), "scan-request", "scan", sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(1, 1))
	mock.ExpectQuery(regexp.QuoteMeta("INSERT INTO ai_daily_usage")).
		WithArgs(int64(8), "scan", sqlmock.AnyArg(), 1).
		WillReturnError(sql.ErrNoRows)
	mock.ExpectRollback()

	_, err = Reserve(context.Background(), sqlxDB, 8, "scan-request", Scan, "free", time.Now())
	if !errors.Is(err, ErrDailyLimitReached) {
		t.Fatalf("Reserve() error = %v, want ErrDailyLimitReached", err)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestRelease(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	sqlxDB := sqlx.NewDb(db, "postgres")
	date := time.Date(2026, 3, 3, 0, 0, 0, 0, time.UTC)
	mock.ExpectBegin()
	mock.ExpectQuery(regexp.QuoteMeta("UPDATE ai_daily_usage_requests")).
		WithArgs(int64(7), "quiz-request").
		WillReturnRows(sqlmock.NewRows([]string{"feature", "usage_date"}).AddRow("quiz", date))
	mock.ExpectExec(regexp.QuoteMeta("UPDATE ai_daily_usage")).
		WithArgs(int64(7), "quiz", date).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	err = Release(context.Background(), sqlxDB, Reservation{UserID: 7, RequestID: "quiz-request"})
	if err != nil {
		t.Fatalf("Release() error = %v", err)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestReserveDuplicateRequestDoesNotIncrementUsage(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	sqlxDB := sqlx.NewDb(db, "postgres")
	date := time.Date(2026, 3, 3, 0, 0, 0, 0, time.UTC)
	mock.ExpectBegin()
	mock.ExpectExec(regexp.QuoteMeta("INSERT INTO ai_daily_usage_requests")).
		WithArgs(int64(9), "same-request", "quiz", sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 0))
	mock.ExpectQuery(regexp.QuoteMeta("SELECT r.feature, r.usage_date, r.status")).
		WithArgs(int64(9), "same-request").
		WillReturnRows(sqlmock.NewRows([]string{"feature", "usage_date", "status", "used"}).
			AddRow("quiz", date, "completed", 1))
	mock.ExpectCommit()

	reservation, err := Reserve(context.Background(), sqlxDB, 9, "same-request", Quiz, "free", date)
	if err != nil {
		t.Fatalf("Reserve() error = %v", err)
	}
	if !reservation.AlreadyReserved || reservation.Used != 1 {
		t.Fatalf("unexpected duplicate reservation: %+v", reservation)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestReserveProTierIsUncapped(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	sqlxDB := sqlx.NewDb(db, "postgres")
	date := time.Date(2026, 3, 3, 0, 0, 0, 0, time.UTC)
	mock.ExpectBegin()
	mock.ExpectExec(regexp.QuoteMeta("INSERT INTO ai_daily_usage_requests")).
		WithArgs(int64(11), "pro-request", "quiz", date).
		WillReturnResult(sqlmock.NewResult(1, 1))
	// Usage is still recorded, but the cap passed to SQL is never reachable.
	mock.ExpectQuery(regexp.QuoteMeta("INSERT INTO ai_daily_usage")).
		WithArgs(int64(11), "quiz", date, math.MaxInt32).
		WillReturnRows(sqlmock.NewRows([]string{"used"}).AddRow(250))
	mock.ExpectCommit()

	reservation, err := Reserve(context.Background(), sqlxDB, 11, "pro-request", Quiz, "pro", date)
	if err != nil {
		t.Fatalf("Reserve(pro) error = %v, want nil", err)
	}
	if reservation.Limit != UnlimitedDailyLimit || reservation.Used != 250 {
		t.Fatalf("unexpected pro reservation: %+v", reservation)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestNextResetUTC(t *testing.T) {
	now := time.Date(2026, 3, 3, 23, 59, 0, 0, time.FixedZone("local", -5*60*60))
	want := time.Date(2026, 3, 5, 0, 0, 0, 0, time.UTC)
	if got := NextResetUTC(now); !got.Equal(want) {
		t.Fatalf("NextResetUTC() = %v, want %v", got, want)
	}
}
