package middleware

import (
	"context"
	"net/http"
	"strings"

	"github.com/jmoiron/sqlx"
	"skeeme-go/internal/apierror"
	"skeeme-go/internal/auth"
	"skeeme-go/internal/models"
)

type contextKey string

const UserContextKey = contextKey("user")

func AuthMiddleware(db *sqlx.DB) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			authHeader := r.Header.Get("Authorization")
			if authHeader == "" || !strings.HasPrefix(authHeader, "Bearer ") {
				apierror.Write(w, http.StatusUnauthorized, apierror.Authentication, "unauthenticated", "Your session has expired. Please sign in again.", nil)
				return
			}

			token := strings.TrimPrefix(authHeader, "Bearer ")
			user, err := auth.ValidateSanctumToken(r.Context(), db, token)
			if err != nil || user == nil {
				apierror.Write(w, http.StatusUnauthorized, apierror.Authentication, "unauthenticated", "Your session has expired. Please sign in again.", nil)
				return
			}

			// Add user to context
			ctx := context.WithValue(r.Context(), UserContextKey, user)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func GetUser(ctx context.Context) *models.User {
	if user, ok := ctx.Value(UserContextKey).(*models.User); ok {
		return user
	}
	return nil
}

func SetUser(ctx context.Context, user *models.User) context.Context {
	return context.WithValue(ctx, UserContextKey, user)
}
