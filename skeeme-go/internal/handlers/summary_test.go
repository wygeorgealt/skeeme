package handlers

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"regexp"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/go-chi/chi/v5"
	"github.com/jmoiron/sqlx"
	"skeeme-go/internal/middleware"
	"skeeme-go/internal/models"
)

func TestSummaryHandlerSaveListDelete(t *testing.T) {
	rawDB, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer rawDB.Close()
	db := sqlx.NewDb(rawDB, "postgres")
	h := &SummaryHandler{DB: db}
	user := &models.User{ID: 42}

	// 1. Save
	payload := `{"id":"sum_1","title":"Photosynthesis","subtitle":"Study Guide","keyPoints":["Light reactions"],"createdAt":1764640000000}`
	mock.ExpectExec(regexp.QuoteMeta("INSERT INTO user_summaries (id, user_id, title, subtitle, payload, created_at)")).
		WillReturnResult(sqlmock.NewResult(1, 1))

	saveReq := httptest.NewRequest(http.MethodPost, "/summaries", bytes.NewBufferString(payload))
	saveReq = saveReq.WithContext(middleware.SetUser(saveReq.Context(), user))
	saveRec := httptest.NewRecorder()
	h.Save(saveRec, saveReq)
	if saveRec.Code != http.StatusOK {
		t.Fatalf("Save status = %d: %s", saveRec.Code, saveRec.Body.String())
	}

	// 2. List
	mock.ExpectQuery(regexp.QuoteMeta("SELECT payload\n\t\tFROM user_summaries\n\t\tWHERE user_id = $1\n\t\tORDER BY created_at DESC\n\t\tLIMIT 100")).
		WithArgs(int64(42)).
		WillReturnRows(sqlmock.NewRows([]string{"payload"}).AddRow([]byte(payload)))

	listReq := httptest.NewRequest(http.MethodGet, "/summaries", nil)
	listReq = listReq.WithContext(middleware.SetUser(listReq.Context(), user))
	listRec := httptest.NewRecorder()
	h.List(listRec, listReq)
	if listRec.Code != http.StatusOK {
		t.Fatalf("List status = %d: %s", listRec.Code, listRec.Body.String())
	}
	var listed []json.RawMessage
	if err := json.Unmarshal(listRec.Body.Bytes(), &listed); err != nil || len(listed) != 1 {
		t.Fatalf("unexpected List output: %s (err=%v)", listRec.Body.String(), err)
	}

	// 3. Delete (scoped by id AND user_id)
	mock.ExpectExec(regexp.QuoteMeta("DELETE FROM user_summaries\n\t\tWHERE id = $1 AND user_id = $2")).
		WithArgs("sum_1", int64(42)).
		WillReturnResult(sqlmock.NewResult(0, 1))

	r := chi.NewRouter()
	r.Delete("/summaries/{id}", h.Delete)
	delReq := httptest.NewRequest(http.MethodDelete, "/summaries/sum_1", nil)
	delReq = delReq.WithContext(middleware.SetUser(delReq.Context(), user))
	delRec := httptest.NewRecorder()
	r.ServeHTTP(delRec, delReq)
	if delRec.Code != http.StatusOK {
		t.Fatalf("Delete status = %d: %s", delRec.Code, delRec.Body.String())
	}

	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}
