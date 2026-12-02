package emailassets

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
)

func TestHandlerServesEmbeddedAssets(t *testing.T) {
	r := chi.NewRouter()
	r.Get("/assets/email/{name}", Handler)
	r.Head("/assets/email/{name}", Handler)

	for _, name := range []string{"skeeme-mark.png", "skeemy-otp.png", "skeemy-welcome.png"} {
		req := httptest.NewRequest(http.MethodGet, "/assets/email/"+name, nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("%s: expected 200, got %d", name, rec.Code)
		}
		if ct := rec.Header().Get("Content-Type"); ct != "image/png" {
			t.Fatalf("%s: expected image/png, got %q", name, ct)
		}
		if rec.Body.Len() == 0 {
			t.Fatalf("%s: expected non-empty body", name)
		}
	}

	headReq := httptest.NewRequest(http.MethodHead, "/assets/email/skeemy-otp.png", nil)
	headRec := httptest.NewRecorder()
	r.ServeHTTP(headRec, headReq)
	if headRec.Code != http.StatusOK || headRec.Body.Len() != 0 {
		t.Fatalf("HEAD expected 200 with empty body, got %d with %d bytes", headRec.Code, headRec.Body.Len())
	}

	missingReq := httptest.NewRequest(http.MethodGet, "/assets/email/does-not-exist.png", nil)
	missingRec := httptest.NewRecorder()
	r.ServeHTTP(missingRec, missingReq)
	if missingRec.Code != http.StatusNotFound {
		t.Fatalf("missing asset: expected 404, got %d", missingRec.Code)
	}
}
