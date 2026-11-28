package handlers

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/ledongthuc/pdf"
	"github.com/redis/go-redis/v9"
	"skeeme-go/internal/ai"
	"skeeme-go/internal/docparse"
	"skeeme-go/internal/learnerprofile"
	"skeeme-go/internal/middleware"
)

type FileExtractHandler struct {
	DB             *sqlx.DB
	Redis          *redis.Client
	OCR            ai.OCRClient
	DocParser      docparse.DocumentParser
	LearnerProfile *learnerprofile.Store
}

type FileExtractResponse struct {
	ExtractionID  string `json:"extraction_id"`
	ExtractedText string `json:"extracted_text,omitempty"`
}

func (h *FileExtractHandler) Extract(w http.ResponseWriter, r *http.Request) {
	user := middleware.GetUser(r.Context())
	if user == nil {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 10<<20)
	err := r.ParseMultipartForm(10 << 20)
	if err != nil {
		http.Error(w, "File too large or invalid format", http.StatusBadRequest)
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		http.Error(w, "No file uploaded", http.StatusBadRequest)
		return
	}
	defer file.Close()

	// Read file content
	content, err := io.ReadAll(file)
	if err != nil {
		http.Error(w, "Failed to read file", http.StatusInternalServerError)
		return
	}

	var extractedText string
	filename := strings.ToLower(header.Filename)
	mediaType := http.DetectContentType(content)
	isPDF := strings.HasSuffix(filename, ".pdf")
	isDocx := strings.HasSuffix(filename, ".docx")
	isImage := strings.HasPrefix(mediaType, "image/")

	// 1. Prefer fast structured document parsing (LandingAI ADE / DeepRead round-robin + failover)
	// for PDFs, DOCX, and images when configured.
	if (isPDF || isDocx || isImage) && h.DocParser != nil {
		allowed, limitErr := h.checkOCRRateLimit(r, user.ID)
		if limitErr != nil {
			log.Printf("[fileExtract] rate limit check failed: %v", limitErr)
		} else if !allowed {
			http.Error(w, "Too many document extraction requests. Please wait a moment and try again.", http.StatusTooManyRequests)
			return
		} else {
			parsed, parseErr := h.DocParser.Parse(r.Context(), header.Filename, content)
			if parseErr == nil && strings.TrimSpace(parsed.Markdown) != "" {
				log.Printf("[fileExtract] parsed %s via %s (%d chars)", header.Filename, parsed.Provider, len(parsed.Markdown))
				extractedText = parsed.Markdown
			} else if parseErr != nil {
				log.Printf("[fileExtract] structured parser fallback for %s: %v", header.Filename, parseErr)
			}
		}
	}

	// 2. Fallback extractors when structured parser is unavailable or failed.
	if strings.TrimSpace(extractedText) == "" {
		if isPDF {
			text, err := extractPdfText(content, int64(len(content)))
			if err == nil {
				extractedText = text
			}
			if strings.TrimSpace(extractedText) == "" && h.OCR != nil {
				allowed, limitErr := h.checkOCRRateLimit(r, user.ID)
				if limitErr != nil {
					log.Printf("[fileExtract] OCR rate limit check failed: %v", limitErr)
					http.Error(w, "OCR is temporarily unavailable", http.StatusServiceUnavailable)
					return
				}
				if !allowed {
					http.Error(w, "Too many OCR requests. Please wait a moment and try again.", http.StatusTooManyRequests)
					return
				}
				extractedText, err = h.OCR.ExtractText(r.Context(), encodeImageData(mediaType, content))
				if err != nil {
					http.Error(w, "Failed to extract text from PDF", http.StatusUnprocessableEntity)
					return
				}
			} else if err != nil {
				http.Error(w, "Failed to extract text from PDF", http.StatusUnprocessableEntity)
				return
			}
		} else if isDocx {
			text, err := extractDocxText(content)
			if err != nil {
				http.Error(w, "Failed to extract text from DOCX", http.StatusUnprocessableEntity)
				return
			}
			extractedText = text
		} else if isImage {
			if h.OCR == nil {
				http.Error(w, "Image OCR is not configured", http.StatusServiceUnavailable)
				return
			}
			allowed, limitErr := h.checkOCRRateLimit(r, user.ID)
			if limitErr != nil {
				log.Printf("[fileExtract] OCR rate limit check failed: %v", limitErr)
				http.Error(w, "OCR is temporarily unavailable", http.StatusServiceUnavailable)
				return
			}
			if !allowed {
				http.Error(w, "Too many OCR requests. Please wait a moment and try again.", http.StatusTooManyRequests)
				return
			}
			extractedText, err = h.OCR.ExtractText(r.Context(), encodeImageData(mediaType, content))
			if err != nil {
				http.Error(w, "Failed to extract text from image", http.StatusUnprocessableEntity)
				return
			}
		} else {
			// Fallback for TXT / Markdown
			extractedText = string(content)
		}
	}

	// Basic cleanup
	extractedText = strings.TrimSpace(extractedText)
	if len(extractedText) == 0 {
		http.Error(w, "No extractable text found in document", http.StatusUnprocessableEntity)
		return
	}

	// Limit to max characters if needed (e.g., 50000)
	if len(extractedText) > 50000 {
		extractedText = extractedText[:50000]
	}

	extractionID := uuid.New().String()

	// Store in Redis with 1 hour expiration
	redisKey := fmt.Sprintf("extraction:%d:%s", user.ID, extractionID)
	err = h.Redis.Set(r.Context(), redisKey, extractedText, 1*time.Hour).Err()
	if err != nil {
		http.Error(w, "Failed to cache extracted text", http.StatusInternalServerError)
		return
	}

	// Silently learn academic domain signal from extracted document in the background.
	if h.LearnerProfile != nil {
		h.LearnerProfile.RecordAsync(user.ID, "file_extract", header.Filename, extractedText)
	}

	res := FileExtractResponse{
		ExtractionID: extractionID,
	}
	if r.FormValue("include_text") == "true" {
		res.ExtractedText = extractedText
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(res)
}

func (h *FileExtractHandler) checkOCRRateLimit(r *http.Request, userID int64) (bool, error) {
	if h.Redis == nil {
		return false, fmt.Errorf("Redis is not configured")
	}

	key := fmt.Sprintf("ratelimit:ocr:%d", userID)
	count, err := h.Redis.Incr(r.Context(), key).Result()
	if err != nil {
		return false, err
	}
	if count == 1 {
		if err := h.Redis.Expire(r.Context(), key, time.Minute).Err(); err != nil {
			return false, err
		}
	}
	return count <= 10, nil
}

func encodeImageData(mediaType string, content []byte) string {
	return "data:" + mediaType + ";base64," + base64.StdEncoding.EncodeToString(content)
}

// Helper to extract text using ledongthuc/pdf
func extractPdfText(content []byte, size int64) (string, error) {
	reader, err := pdf.NewReader(bytes.NewReader(content), size)
	if err != nil {
		return "", err
	}
	var buf bytes.Buffer
	b, err := reader.GetPlainText()
	if err != nil {
		return "", err
	}
	buf.ReadFrom(b)
	return buf.String(), nil
}

// extractDocxText parses word/document.xml inside a DOCX zip archive into clean paragraphs.
func extractDocxText(content []byte) (string, error) {
	zr, err := zip.NewReader(bytes.NewReader(content), int64(len(content)))
	if err != nil {
		return "", err
	}
	for _, f := range zr.File {
		if f.Name != "word/document.xml" {
			continue
		}
		rc, err := f.Open()
		if err != nil {
			return "", err
		}
		defer rc.Close()

		dec := xml.NewDecoder(rc)
		var paragraphs []string
		var current strings.Builder

		for {
			tok, err := dec.Token()
			if err == io.EOF {
				break
			}
			if err != nil {
				return "", err
			}
			switch t := tok.(type) {
			case xml.StartElement:
				if t.Name.Local == "br" {
					current.WriteString("\n")
				} else if t.Name.Local == "tab" {
					current.WriteString("\t")
				}
			case xml.CharData:
				current.Write(t)
			case xml.EndElement:
				if t.Name.Local == "p" {
					line := strings.TrimSpace(current.String())
					if line != "" {
						paragraphs = append(paragraphs, line)
					}
					current.Reset()
				}
			}
		}
		return strings.Join(paragraphs, "\n\n"), nil
	}
	return "", fmt.Errorf("word/document.xml not found in DOCX")
}
