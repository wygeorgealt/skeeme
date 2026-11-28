package handlers

import (
	"encoding/json"
	"io"
	"log"
	"net/http"

	"github.com/jmoiron/sqlx"
)

type WebhookHandler struct {
	DB *sqlx.DB
}

func (h *WebhookHandler) Paystack(w http.ResponseWriter, r *http.Request) {
	// In a real app, verify Paystack signature here
	
	body, err := io.ReadAll(r.Body)
	if err != nil {
		http.Error(w, "Failed to read body", http.StatusBadRequest)
		return
	}

	var event map[string]interface{}
	if err := json.Unmarshal(body, &event); err != nil {
		http.Error(w, "Invalid JSON", http.StatusBadRequest)
		return
	}

	// Just log it or acknowledge it for now
	w.WriteHeader(http.StatusOK)
}

func (h *WebhookHandler) RevenueCat(w http.ResponseWriter, r *http.Request) {
	// In a real app, verify RevenueCat webhook signature here
	
	body, err := io.ReadAll(r.Body)
	if err != nil {
		http.Error(w, "Failed to read body", http.StatusBadRequest)
		return
	}

	var event map[string]interface{}
	if err := json.Unmarshal(body, &event); err != nil {
		http.Error(w, "Invalid JSON", http.StatusBadRequest)
		return
	}

	eventData, ok := event["event"].(map[string]interface{})
	if ok {
		eventType, _ := eventData["type"].(string)
		appUserIDStr, _ := eventData["app_user_id"].(string)
		
		// Map appUserID back to local user.ID
		var userID int64
		err := h.DB.Get(&userID, "SELECT id FROM users WHERE id::text = $1 OR rc_app_user_id = $1 LIMIT 1", appUserIDStr)
		
		if err == nil {
			switch eventType {
			case "INITIAL_PURCHASE", "RENEWAL", "NON_RENEWING_PURCHASE", "UNCANCELLATION", "PRODUCT_CHANGE", "TRIAL_CONVERTED":
				// Determine tier based on entitlements
				tier := "free"
				if entitlements, ok := eventData["entitlement_ids"].([]interface{}); ok {
					for _, e := range entitlements {
						if eStr, _ := e.(string); eStr == "pro" {
							tier = "pro"
							break
						}
					}
				}
				if _, execErr := h.DB.Exec("UPDATE users SET subscription_tier = $1 WHERE id = $2", tier, userID); execErr != nil {
					log.Printf("RevenueCat webhook: failed to update user %d to %s: %v", userID, tier, execErr)
				} else {
					log.Printf("RevenueCat webhook: updated user %d to tier %s (event=%s)", userID, tier, eventType)
				}
			case "EXPIRATION":
				// Downgrade to free only when the subscription actually expires
				// (CANCELLATION only turns off auto-renew; access remains until EXPIRATION).
				if _, execErr := h.DB.Exec("UPDATE users SET subscription_tier = 'free' WHERE id = $1", userID); execErr != nil {
					log.Printf("RevenueCat webhook: failed to downgrade user %d: %v", userID, execErr)
				} else {
					log.Printf("RevenueCat webhook: downgraded user %d to free (event=%s)", userID, eventType)
				}
			}
			
			// Optional: log transaction
			h.DB.Exec(`
				INSERT INTO transactions (user_id, type, amount, description, metadata, created_at, updated_at) 
				VALUES ($1, 'subscription', 0, $2, $3, NOW(), NOW())
			`, userID, "RevenueCat event: "+eventType, string(body))
		} else {
			log.Printf("RevenueCat webhook: User not found for app_user_id %s (err=%v)", appUserIDStr, err)
		}
	}

	w.WriteHeader(http.StatusOK)
}
