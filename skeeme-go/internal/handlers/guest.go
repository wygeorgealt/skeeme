package handlers

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
	"golang.org/x/crypto/bcrypt"

	"skeeme-go/internal/auth"
	"skeeme-go/internal/models"
)

type GuestSessionRequest struct {
	DeviceID   string `json:"device_id"`
	DeviceName string `json:"device_name"`
	FirstName  string `json:"first_name"`
}

// Guest handles POST /api/v2/student/guest.
// Creates or resumes a server-backed anonymous guest account keyed by device_id
// and returns a standard Sanctum AuthResponse.
func (h *AuthHandler) Guest(w http.ResponseWriter, r *http.Request) {
	var req GuestSessionRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil && !errors.Is(err, http.ErrBodyReadAfterClose) {
		// Allow empty body gracefully; only reject malformed non-empty JSON.
		if err.Error() != "EOF" {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(map[string]any{
				"message": "Invalid request payload",
			})
			return
		}
	}

	deviceID := strings.TrimSpace(req.DeviceID)
	if len(deviceID) > 128 {
		deviceID = deviceID[:128]
	}
	if deviceID == "" {
		deviceID = uuid.NewString()
	}

	deviceName := strings.TrimSpace(req.DeviceName)
	if deviceName == "" {
		deviceName = "mobile_app_guest"
	}

	firstName := strings.TrimSpace(req.FirstName)
	fullName := firstName
	if fullName == "" {
		fullName = "Student"
	}

	// Best-effort IP rate limit (max 15 guest session starts per IP per hour)
	if h.Redis != nil {
		ipKey := fmt.Sprintf("guest_create_rl:%s", r.RemoteAddr)
		if count, rlErr := h.Redis.Incr(r.Context(), ipKey).Result(); rlErr == nil {
			if count == 1 {
				_ = h.Redis.Expire(r.Context(), ipKey, time.Hour).Err()
			}
			if count > 15 {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusTooManyRequests)
				json.NewEncoder(w).Encode(map[string]any{
					"message": "Too many guest sessions created. Please sign in or try again later.",
				})
				return
			}
		}
	}

	// 1. Resume existing guest account for this device_id if one exists.
	var user models.User
	err := h.DB.GetContext(
		r.Context(),
		&user,
		"SELECT * FROM users WHERE guest_device_id = $1 AND is_guest = TRUE LIMIT 1",
		deviceID,
	)
	if err == nil {
		if firstName != "" && (strings.TrimSpace(user.Name) == "" || user.Name == "Student") {
			_, _ = h.DB.ExecContext(
				r.Context(),
				"UPDATE users SET name = $1, first_name = $2, updated_at = NOW() WHERE id = $3",
				firstName,
				firstName,
				user.ID,
			)
			user.Name = firstName
			user.FirstName = sql.NullString{String: firstName, Valid: true}
		} else {
			_, _ = h.DB.ExecContext(
				r.Context(),
				"UPDATE users SET updated_at = NOW() WHERE id = $1",
				user.ID,
			)
		}

		token, tokenErr := auth.GenerateSanctumToken(h.DB, user.ID, deviceName)
		if tokenErr != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusInternalServerError)
			json.NewEncoder(w).Encode(map[string]any{"message": "Could not resume guest session"})
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		json.NewEncoder(w).Encode(AuthResponse{User: &user, Token: token})
		return
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]any{"message": "Could not initialize guest session"})
		return
	}

	// 2. Create a fresh shadow guest user row.
	pwBytes := make([]byte, 24)
	if _, err := rand.Read(pwBytes); err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]any{"message": "Could not initialize guest session"})
		return
	}
	hashedPassword, err := bcrypt.GenerateFromPassword([]byte(hex.EncodeToString(pwBytes)), bcrypt.DefaultCost)
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]any{"message": "Could not initialize guest session"})
		return
	}

	refBytes := make([]byte, 3)
	_, _ = rand.Read(refBytes)
	refCode := strings.ToUpper(hex.EncodeToString(refBytes))
	guestEmail := fmt.Sprintf("guest_%s@guest.skeeme.local", strings.ReplaceAll(uuid.NewString(), "-", ""))

	insertQuery := `
		INSERT INTO users (
			name, first_name, email, password, role, status,
			subscription_tier, referral_code, ai_preferences,
			is_guest, guest_device_id, created_at, updated_at
		) VALUES ($1, $2, $3, $4, 'student', 'active', 'guest', $5, '{}'::jsonb, TRUE, $6, NOW(), NOW())
		RETURNING *
	`
	err = h.DB.QueryRowxContext(
		r.Context(),
		insertQuery,
		fullName,
		nullIfEmpty(firstName),
		guestEmail,
		string(hashedPassword),
		refCode,
		deviceID,
	).StructScan(&user)
	if err != nil {
		// Handle concurrent creation race for the same device_id
		if pqErr, ok := err.(*pq.Error); ok && pqErr.Code == "23505" {
			if lookupErr := h.DB.GetContext(
				r.Context(),
				&user,
				"SELECT * FROM users WHERE guest_device_id = $1 AND is_guest = TRUE LIMIT 1",
				deviceID,
			); lookupErr == nil {
				token, tokenErr := auth.GenerateSanctumToken(h.DB, user.ID, deviceName)
				if tokenErr == nil {
					w.Header().Set("Content-Type", "application/json")
					w.WriteHeader(http.StatusOK)
					json.NewEncoder(w).Encode(AuthResponse{User: &user, Token: token})
					return
				}
			}
		}
		log.Printf("[guest] Failed to create guest user: %v", err)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]any{"message": "Could not create guest session"})
		return
	}

	token, err := auth.GenerateSanctumToken(h.DB, user.ID, deviceName)
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]any{"message": "Could not create guest token"})
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(AuthResponse{User: &user, Token: token})
}

// resolveOptionalGuestUser inspects Authorization: Bearer <token> (if present)
// and returns the user ONLY when it is a valid active guest account.
func resolveOptionalGuestUser(ctx context.Context, db *sqlx.DB, r *http.Request) *models.User {
	if db == nil || r == nil {
		return nil
	}
	authHeader := r.Header.Get("Authorization")
	if !strings.HasPrefix(authHeader, "Bearer ") {
		return nil
	}
	token := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
	if token == "" {
		return nil
	}
	u, err := auth.ValidateSanctumToken(ctx, db, token)
	if err != nil || u == nil || !u.IsGuest {
		return nil
	}
	return u
}

// PromoteGuestOAuth promotes an existing guest user row in-place for a brand-new
// OAuth (Google/Apple) signup so user.ID and all child history stay intact.
func PromoteGuestOAuth(
	ctx context.Context,
	db *sqlx.DB,
	guestID int64,
	fullName, firstName, lastName, email, hashedPassword, provider, subject, picture, refCode string,
) (models.User, error) {
	var promoted models.User
	query := `
		UPDATE users
		SET name = $1,
		    first_name = COALESCE(NULLIF($2, ''), first_name),
		    last_name = COALESCE(NULLIF($3, ''), last_name),
		    email = $4,
		    password = $5,
		    role = 'student',
		    status = 'active',
		    subscription_tier = CASE WHEN subscription_tier = 'guest' THEN 'free' ELSE subscription_tier END,
		    provider = $6,
		    provider_id = $7,
		    avatar = $8,
		    referral_code = COALESCE(NULLIF(referral_code, ''), $9),
		    is_guest = FALSE,
		    guest_device_id = NULL,
		    email_verified_at = NOW(),
		    approved_at = NOW(),
		    updated_at = NOW()
		WHERE id = $10 AND is_guest = TRUE
		RETURNING *
	`
	err := db.QueryRowxContext(
		ctx,
		query,
		fullName,
		firstName,
		lastName,
		email,
		hashedPassword,
		provider,
		subject,
		nullIfEmpty(picture),
		refCode,
		guestID,
	).StructScan(&promoted)
	return promoted, err
}

// MergeGuestIntoUser transfers all study history, preferences (if missing on target),
// and daily brightness progress from guestID to targetUserID inside one transaction,
// then removes the orphan guest row and its tokens.
func MergeGuestIntoUser(ctx context.Context, db *sqlx.DB, guestID, targetUserID int64) error {
	if db == nil || guestID <= 0 || targetUserID <= 0 || guestID == targetUserID {
		return nil
	}

	tx, err := db.BeginTxx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin guest merge: %w", err)
	}
	defer tx.Rollback()

	var isGuest bool
	if err := tx.GetContext(ctx, &isGuest, `SELECT is_guest FROM users WHERE id = $1 FOR UPDATE`, guestID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		return fmt.Errorf("load guest user for merge: %w", err)
	}
	if !isGuest {
		return nil
	}

	// 1. Reassign study artifacts.
	reassignTables := []string{
		"UPDATE quiz_sessions SET user_id = $1 WHERE user_id = $2",
		"UPDATE flashcard_decks SET user_id = $1 WHERE user_id = $2",
		"UPDATE flashcard_sessions SET user_id = $1 WHERE user_id = $2",
	}
	for _, stmt := range reassignTables {
		if _, err := tx.ExecContext(ctx, stmt, targetUserID, guestID); err != nil {
			return fmt.Errorf("merge guest records (%s): %w", stmt, err)
		}
	}

	// 2. Merge Daily Brightness completions without duplicating categories.
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO daily_brightness_completions (user_id, activity_date, category, completed_at)
		SELECT $1, activity_date, category, completed_at
		FROM daily_brightness_completions
		WHERE user_id = $2
		ON CONFLICT (user_id, activity_date, category) DO NOTHING
	`, targetUserID, guestID); err != nil {
		return fmt.Errorf("merge guest daily brightness: %w", err)
	}

	// 3. Preserve onboarding answers on target user if target lacks them.
	if _, err := tx.ExecContext(ctx, `
		UPDATE users AS target
		SET ai_preferences = COALESCE(guest.ai_preferences, '{}'::jsonb) || COALESCE(target.ai_preferences, '{}'::jsonb),
		    updated_at = NOW()
		FROM users AS guest
		WHERE target.id = $1 AND guest.id = $2
	`, targetUserID, guestID); err != nil {
		return fmt.Errorf("merge guest preferences: %w", err)
	}

	// 4. Clean up guest-owned metadata rows and delete the orphan guest user.
	cleanupStmts := []string{
		"DELETE FROM personal_access_tokens WHERE tokenable_id = $1",
		"DELETE FROM ai_daily_usage_requests WHERE user_id = $1",
		"DELETE FROM ai_daily_usage WHERE user_id = $1",
		"DELETE FROM daily_brightness_completions WHERE user_id = $1",
		"DELETE FROM user_ai_profiles WHERE user_id = $1",
		"DELETE FROM study_streaks WHERE user_id = $1",
		"DELETE FROM users WHERE id = $1 AND is_guest = TRUE",
	}
	for _, stmt := range cleanupStmts {
		if _, err := tx.ExecContext(ctx, stmt, guestID); err != nil {
			return fmt.Errorf("cleanup guest records (%s): %w", stmt, err)
		}
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit guest merge: %w", err)
	}
	return nil
}

func pendingGuestMergeKey(cleanEmail string) string {
	return fmt.Sprintf("pending_guest_merge:%s", cleanEmail)
}

func parseGuestIDString(raw string) int64 {
	id, err := strconv.ParseInt(strings.TrimSpace(raw), 10, 64)
	if err != nil || id <= 0 {
		return 0
	}
	return id
}
