// Package apierror writes JSON error responses that carry a shared error
// category. The mobile app maps each category to a single UI treatment, so new
// endpoints should use these helpers rather than hand-written error bodies.
package apierror

import (
	"encoding/json"
	"net/http"
)

type Category string

const (
	UsageLimit         Category = "usage_limit"
	Cooldown           Category = "cooldown"
	Validation         Category = "validation"
	Generation         Category = "generation"
	Network            Category = "network"
	ServiceUnavailable Category = "service_unavailable"
	Authentication     Category = "authentication"
	Storage            Category = "storage"
	Unexpected         Category = "unexpected"
)

// Write sends {"error": code, "code": code, "category": category, "message": message, ...extra}.
// The legacy "error" field mirrors "code" so existing clients keep working.
func Write(w http.ResponseWriter, status int, category Category, code, message string, extra map[string]any) {
	body := make(map[string]any, len(extra)+4)
	for k, v := range extra {
		body[k] = v
	}
	body["error"] = code
	body["code"] = code
	body["category"] = string(category)
	if message != "" {
		body["message"] = message
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}
