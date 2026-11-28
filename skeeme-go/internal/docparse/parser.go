package docparse

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

const (
	defaultLandingAIURL   = "https://api.ade.landing.ai/v2/parse"
	defaultLandingAIModel = "dpt-3-verity-latest"
	defaultDeepReadURL    = "https://api.deepread.tech"
	defaultDeepReadPipe   = "extract"
)

// ParseResult contains structured markdown extracted from an uploaded document.
type ParseResult struct {
	Markdown string
	Provider string
}

// DocumentParser parses PDFs, DOCX, or images into clean structured Markdown.
// Future providers (e.g. Google Cloud Document AI) can implement this interface
// and be added to MultiParser without changing handlers.
type DocumentParser interface {
	Name() string
	Parse(ctx context.Context, filename string, content []byte) (ParseResult, error)
}

// MultiParser alternates requests across configured providers (round-robin)
// and automatically fails over to the next provider if one returns an error,
// hits a rate/credit limit, or rejects a file type.
type MultiParser struct {
	providers []DocumentParser
	counter   atomic.Uint64
}

// NewFromEnv builds a MultiParser from LANDING_AI_API_KEY and DEEPREAD_API_KEY.
// Returns nil if neither key is configured.
func NewFromEnv() DocumentParser {
	var providers []DocumentParser

	if key := strings.TrimSpace(os.Getenv("LANDING_AI_API_KEY")); key != "" {
		model := strings.TrimSpace(os.Getenv("LANDING_AI_MODEL"))
		if model == "" {
			model = defaultLandingAIModel
		}
		providers = append(providers, NewLandingAIParser(key, model, ""))
	}

	if key := strings.TrimSpace(os.Getenv("DEEPREAD_API_KEY")); key != "" {
		pipeline := strings.TrimSpace(os.Getenv("DEEPREAD_PIPELINE"))
		if pipeline == "" {
			pipeline = defaultDeepReadPipe
		}
		providers = append(providers, NewDeepReadParser(key, pipeline, ""))
	}

	if len(providers) == 0 {
		return nil
	}
	return NewMultiParser(providers...)
}

func NewMultiParser(providers ...DocumentParser) *MultiParser {
	filtered := make([]DocumentParser, 0, len(providers))
	for _, p := range providers {
		if p != nil {
			filtered = append(filtered, p)
		}
	}
	return &MultiParser{providers: filtered}
}

func (m *MultiParser) Name() string {
	names := make([]string, 0, len(m.providers))
	for _, p := range m.providers {
		names = append(names, p.Name())
	}
	return "multi(" + strings.Join(names, ",") + ")"
}

func (m *MultiParser) Parse(ctx context.Context, filename string, content []byte) (ParseResult, error) {
	if len(m.providers) == 0 {
		return ParseResult{}, errors.New("no document parser providers configured")
	}

	startIdx := int((m.counter.Add(1) - 1) % uint64(len(m.providers)))
	var errs []string

	for offset := 0; offset < len(m.providers); offset++ {
		if ctx.Err() != nil {
			return ParseResult{}, ctx.Err()
		}
		provider := m.providers[(startIdx+offset)%len(m.providers)]
		res, err := provider.Parse(ctx, filename, content)
		if err == nil && strings.TrimSpace(res.Markdown) != "" {
			res.Markdown = CleanStructuredMarkdown(res.Markdown)
			return res, nil
		}
		if err != nil {
			log.Printf("[docparse] provider=%s failed for %s: %v", provider.Name(), filename, err)
			errs = append(errs, fmt.Sprintf("%s: %v", provider.Name(), err))
		} else {
			errs = append(errs, fmt.Sprintf("%s: empty markdown response", provider.Name()))
		}
	}

	return ParseResult{}, fmt.Errorf("all document parsers failed: %s", strings.Join(errs, "; "))
}

// LandingAIParser calls LandingAI ADE Gen2 synchronous /v2/parse endpoint.
type LandingAIParser struct {
	apiKey     string
	model      string
	endpoint   string
	httpClient *http.Client
}

func NewLandingAIParser(apiKey, model, endpoint string) *LandingAIParser {
	if endpoint == "" {
		endpoint = defaultLandingAIURL
	}
	if model == "" {
		model = defaultLandingAIModel
	}
	return &LandingAIParser{
		apiKey:   apiKey,
		model:    model,
		endpoint: endpoint,
		httpClient: &http.Client{
			Timeout: 55 * time.Second,
		},
	}
}

func (p *LandingAIParser) Name() string { return "landingai" }

func (p *LandingAIParser) Parse(ctx context.Context, filename string, content []byte) (ParseResult, error) {
	if filename == "" {
		filename = "document.pdf"
	}

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)

	part, err := writer.CreateFormFile("document", filepath.Base(filename))
	if err != nil {
		return ParseResult{}, err
	}
	if _, err := part.Write(content); err != nil {
		return ParseResult{}, err
	}
	if err := writer.WriteField("model", p.model); err != nil {
		return ParseResult{}, err
	}

	// Keep responses lean and structured: markdown tables, no bulky per-word grounding.
	optionsJSON := `{"atomic_grounding":false,"inline_markdown":false,"blocks":{"table":{"markdown":true,"format":"markdown"}}}`
	if err := writer.WriteField("options", optionsJSON); err != nil {
		return ParseResult{}, err
	}
	if err := writer.Close(); err != nil {
		return ParseResult{}, err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.endpoint, &body)
	if err != nil {
		return ParseResult{}, err
	}
	req.Header.Set("Authorization", "Bearer "+p.apiKey)
	req.Header.Set("Content-Type", writer.FormDataContentType())

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return ParseResult{}, err
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return ParseResult{}, err
	}

	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusPartialContent {
		return ParseResult{}, fmt.Errorf("status %d: %s", resp.StatusCode, truncateString(string(respBytes), 240))
	}

	var parsed struct {
		Markdown string `json:"markdown"`
	}
	if err := json.Unmarshal(respBytes, &parsed); err != nil {
		return ParseResult{}, fmt.Errorf("decode response: %w", err)
	}
	if strings.TrimSpace(parsed.Markdown) == "" {
		return ParseResult{}, errors.New("empty markdown in response")
	}

	return ParseResult{
		Markdown: parsed.Markdown,
		Provider: p.Name(),
	}, nil
}

// DeepReadParser calls DeepRead /v1/process and polls /v1/jobs/{id} until completion.
type DeepReadParser struct {
	apiKey       string
	pipeline     string
	baseURL      string
	httpClient   *http.Client
	pollInterval time.Duration
	maxWait      time.Duration
}

func NewDeepReadParser(apiKey, pipeline, baseURL string) *DeepReadParser {
	if baseURL == "" {
		baseURL = defaultDeepReadURL
	}
	baseURL = strings.TrimRight(baseURL, "/")
	if pipeline == "" {
		pipeline = defaultDeepReadPipe
	}
	return &DeepReadParser{
		apiKey:       apiKey,
		pipeline:     pipeline,
		baseURL:      baseURL,
		httpClient:   &http.Client{Timeout: 30 * time.Second},
		pollInterval: 1500 * time.Millisecond,
		maxWait:      55 * time.Second,
	}
}

func (p *DeepReadParser) Name() string { return "deepread" }

func (p *DeepReadParser) Parse(ctx context.Context, filename string, content []byte) (ParseResult, error) {
	if filename == "" {
		filename = "document.pdf"
	}

	jobID, err := p.submitJob(ctx, filename, content)
	if err != nil {
		return ParseResult{}, err
	}

	deadline := time.Now().Add(p.maxWait)
	if ctxDeadline, ok := ctx.Deadline(); ok && ctxDeadline.Before(deadline) {
		deadline = ctxDeadline
	}

	wait := p.pollInterval
	if wait <= 0 {
		wait = 1500 * time.Millisecond
	}

	for {
		if time.Now().After(deadline) {
			return ParseResult{}, fmt.Errorf("job %s timed out", jobID)
		}

		select {
		case <-ctx.Done():
			return ParseResult{}, ctx.Err()
		case <-time.After(wait):
		}

		markdown, done, retryAfter, err := p.pollJob(ctx, jobID)
		if err != nil {
			return ParseResult{}, err
		}
		if done {
			return ParseResult{
				Markdown: markdown,
				Provider: p.Name(),
			}, nil
		}

		if retryAfter > 0 {
			wait = retryAfter
		} else if wait < 4*time.Second {
			wait = wait + 750*time.Millisecond
		}
	}
}

func (p *DeepReadParser) submitJob(ctx context.Context, filename string, content []byte) (string, error) {
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)

	part, err := writer.CreateFormFile("file", filepath.Base(filename))
	if err != nil {
		return "", err
	}
	if _, err := part.Write(content); err != nil {
		return "", err
	}
	if p.pipeline != "" {
		if err := writer.WriteField("pipeline", p.pipeline); err != nil {
			return "", err
		}
	}
	if err := writer.Close(); err != nil {
		return "", err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.baseURL+"/v1/process", &body)
	if err != nil {
		return "", err
	}
	req.Header.Set("X-API-Key", p.apiKey)
	req.Header.Set("Content-Type", writer.FormDataContentType())

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", err
	}

	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusAccepted {
		return "", fmt.Errorf("submit status %d: %s", resp.StatusCode, truncateString(string(respBytes), 240))
	}

	var created struct {
		ID     string `json:"id"`
		Status string `json:"status"`
	}
	if err := json.Unmarshal(respBytes, &created); err != nil {
		return "", fmt.Errorf("decode submit response: %w", err)
	}
	if strings.TrimSpace(created.ID) == "" {
		return "", errors.New("missing job id in submit response")
	}
	return created.ID, nil
}

func (p *DeepReadParser) pollJob(ctx context.Context, jobID string) (markdown string, done bool, retryAfter time.Duration, err error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, p.baseURL+"/v1/jobs/"+jobID, nil)
	if err != nil {
		return "", false, 0, err
	}
	req.Header.Set("X-API-Key", p.apiKey)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return "", false, 0, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusTooManyRequests {
		secs, _ := strconv.Atoi(strings.TrimSpace(resp.Header.Get("Retry-After")))
		if secs <= 0 {
			secs = 3
		}
		return "", false, time.Duration(secs) * time.Second, nil
	}

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return "", false, 0, err
	}

	if resp.StatusCode != http.StatusOK {
		return "", false, 0, fmt.Errorf("poll status %d: %s", resp.StatusCode, truncateString(string(respBytes), 240))
	}

	var job struct {
		Status   string `json:"status"`
		Error    string `json:"error"`
		Document *struct {
			Content struct {
				Text    string `json:"text"`
				TextURL string `json:"text_url"`
			} `json:"content"`
		} `json:"document"`
	}
	if err := json.Unmarshal(respBytes, &job); err != nil {
		return "", false, 0, fmt.Errorf("decode poll response: %w", err)
	}

	switch job.Status {
	case "queued", "processing":
		return "", false, 0, nil
	case "failed":
		msg := strings.TrimSpace(job.Error)
		if msg == "" {
			msg = "deepread job failed"
		}
		return "", false, 0, errors.New(msg)
	case "completed":
		if job.Document == nil {
			return "", false, 0, errors.New("completed job missing document payload")
		}
		if text := strings.TrimSpace(job.Document.Content.Text); text != "" {
			return text, true, 0, nil
		}
		if textURL := strings.TrimSpace(job.Document.Content.TextURL); textURL != "" {
			fetched, fetchErr := p.fetchExternalText(ctx, textURL)
			if fetchErr != nil {
				return "", false, 0, fetchErr
			}
			return fetched, true, 0, nil
		}
		return "", false, 0, errors.New("completed job returned empty text")
	default:
		return "", false, 0, fmt.Errorf("unexpected job status: %s", job.Status)
	}
}

func (p *DeepReadParser) fetchExternalText(ctx context.Context, textURL string) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, textURL, nil)
	if err != nil {
		return "", err
	}
	resp, err := p.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("external text status %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return "", err
	}
	return string(data), nil
}

var (
	htmlAnchorRe   = regexp.MustCompile(`(?i)<a\s+id=['"][^'"]*['"]\s*></a>`)
	htmlCommentRe  = regexp.MustCompile(`(?s)<!--.*?-->`)
	multiNewlineRe = regexp.MustCompile(`\n{3,}`)
)

// CleanStructuredMarkdown strips API anchor comments and normalizes paragraph spacing
// while preserving headings, bullet lists, and tables.
func CleanStructuredMarkdown(raw string) string {
	s := strings.ReplaceAll(raw, "\r\n", "\n")
	s = htmlAnchorRe.ReplaceAllString(s, "")
	s = htmlCommentRe.ReplaceAllString(s, "")
	s = multiNewlineRe.ReplaceAllString(s, "\n\n")
	return strings.TrimSpace(s)
}

func truncateString(s string, max int) string {
	s = strings.TrimSpace(s)
	if len(s) <= max {
		return s
	}
	return s[:max] + "..."
}
