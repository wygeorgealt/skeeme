package docparse

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestLandingAIParser_Success(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer test-landing-key" {
			t.Errorf("unexpected auth header: %s", r.Header.Get("Authorization"))
		}
		if err := r.ParseMultipartForm(4 << 20); err != nil {
			t.Fatalf("parse multipart: %v", err)
		}
		if got := r.FormValue("model"); got != "dpt-3-verity-latest" {
			t.Errorf("unexpected model: %s", got)
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"markdown": "<a id='p1'></a>\n# Chapter 1\n\n\n\nIntro paragraph.\n<!-- comment -->\n- Bullet A",
		})
	}))
	defer srv.Close()

	parser := NewLandingAIParser("test-landing-key", "", srv.URL)
	res, err := parser.Parse(context.Background(), "notes.pdf", []byte("%PDF-1.4 sample"))
	if err != nil {
		t.Fatalf("expected success, got error: %v", err)
	}
	if res.Provider != "landingai" {
		t.Fatalf("expected provider landingai, got %s", res.Provider)
	}
	cleaned := CleanStructuredMarkdown(res.Markdown)
	if !strings.Contains(cleaned, "# Chapter 1") || strings.Contains(cleaned, "<a id=") || strings.Contains(cleaned, "<!--") {
		t.Fatalf("unexpected cleaned markdown: %q", cleaned)
	}
}

func TestDeepReadParser_AsyncPollAndTextURL(t *testing.T) {
	var polls atomic.Int32
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/v1/process":
			if r.Header.Get("X-API-Key") != "test-deepread-key" {
				t.Errorf("missing X-API-Key")
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"id":     "job-123",
				"status": "queued",
			})
		case r.Method == http.MethodGet && r.URL.Path == "/v1/jobs/job-123":
			n := polls.Add(1)
			if n == 1 {
				_ = json.NewEncoder(w).Encode(map[string]any{"id": "job-123", "status": "processing"})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"id":     "job-123",
				"status": "completed",
				"document": map[string]any{
					"content": map[string]any{
						"text_url": srv.URL + "/blob/job-123.md",
					},
				},
			})
		case r.Method == http.MethodGet && r.URL.Path == "/blob/job-123.md":
			_, _ = w.Write([]byte("# Lecture 2\n\nKey equations and summary."))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	parser := NewDeepReadParser("test-deepread-key", "extract", srv.URL)
	parser.pollInterval = 10 * time.Millisecond

	res, err := parser.Parse(context.Background(), "lecture.pdf", []byte("%PDF-1.4 sample"))
	if err != nil {
		t.Fatalf("expected success, got error: %v", err)
	}
	if res.Provider != "deepread" {
		t.Fatalf("expected provider deepread, got %s", res.Provider)
	}
	if !strings.Contains(res.Markdown, "# Lecture 2") {
		t.Fatalf("unexpected markdown: %q", res.Markdown)
	}
}

func TestMultiParser_AlternatesAndFailsOver(t *testing.T) {
	var failFirst atomic.Bool
	p1 := stubParser{
		name: "landingai",
		fn: func() (ParseResult, error) {
			if failFirst.Load() {
				return ParseResult{}, context.DeadlineExceeded
			}
			return ParseResult{Markdown: "from landingai", Provider: "landingai"}, nil
		},
	}
	p2 := stubParser{
		name: "deepread",
		fn: func() (ParseResult, error) {
			return ParseResult{Markdown: "from deepread", Provider: "deepread"}, nil
		},
	}

	multi := NewMultiParser(p1, p2)

	r1, err := multi.Parse(context.Background(), "a.pdf", []byte("x"))
	if err != nil || r1.Provider != "landingai" {
		t.Fatalf("req 1 expected landingai, got %+v err=%v", r1, err)
	}

	r2, err := multi.Parse(context.Background(), "b.pdf", []byte("x"))
	if err != nil || r2.Provider != "deepread" {
		t.Fatalf("req 2 expected deepread, got %+v err=%v", r2, err)
	}

	// Next turn starts on landingai again; force it to fail and verify failover to deepread.
	failFirst.Store(true)
	r3, err := multi.Parse(context.Background(), "c.pdf", []byte("x"))
	if err != nil || r3.Provider != "deepread" {
		t.Fatalf("req 3 expected failover to deepread, got %+v err=%v", r3, err)
	}
}

type stubParser struct {
	name string
	fn   func() (ParseResult, error)
}

func (s stubParser) Name() string { return s.name }
func (s stubParser) Parse(_ context.Context, _ string, _ []byte) (ParseResult, error) {
	return s.fn()
}
