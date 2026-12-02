package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/joho/godotenv"
	"github.com/robfig/cron/v3"

	"skeeme-go/internal/ai"
	"skeeme-go/internal/cache"
	"skeeme-go/internal/db"
	"skeeme-go/internal/docparse"
	"skeeme-go/internal/emailassets"
	"skeeme-go/internal/handlers"
	"skeeme-go/internal/jobs"
	"skeeme-go/internal/learnerprofile"
	"skeeme-go/internal/middleware"
	"skeeme-go/migrations"
)

func main() {
	// Load .env if present (mostly for local development)
	_ = godotenv.Load()

	// Allow /app/api to also execute one-off cron commands directly (e.g., `/app/api backup`)
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "backup":
			log.Println("[API CLI] Running Postgres backup to R2...")
			if err := jobs.RunPostgresBackup(); err != nil {
				log.Fatalf("[API CLI] Backup failed: %v", err)
			}
			log.Println("[API CLI] Backup finished successfully.")
			return
		case "streaks":
			database, err := db.NewStudentDB()
			if err != nil {
				log.Fatalf("[API CLI] DB connection failed: %v", err)
			}
			defer database.Close()
			if err := jobs.ResetStreaks(database); err != nil {
				log.Fatalf("[API CLI] ResetStreaks failed: %v", err)
			}
			log.Println("[API CLI] Streaks reset successfully.")
			return
		case "cleanup":
			database, err := db.NewStudentDB()
			if err != nil {
				log.Fatalf("[API CLI] DB connection failed: %v", err)
			}
			defer database.Close()
			jobs.PendingCleanup(database)
			jobs.CleanupDailyUsageRequests(database)
			log.Println("[API CLI] Cleanup finished.")
			return
		case "health":
			jobs.AIHealthCheck()
			return
		case "all":
			database, err := db.NewStudentDB()
			if err != nil {
				log.Fatalf("[API CLI] DB connection failed: %v", err)
			}
			defer database.Close()
			_ = jobs.ResetStreaks(database)
			jobs.PendingCleanup(database)
			jobs.CleanupDailyUsageRequests(database)
			_ = jobs.RunPostgresBackup()
			jobs.AIHealthCheck()
			return
		}
	}

	// Initialize DB
	database, err := db.NewStudentDB()
	if err != nil {
		log.Fatalf("Failed to initialize database: %v", err)
	}
	defer database.Close()

	migrationCtx, cancelMigrations := context.WithTimeout(context.Background(), 2*time.Minute)
	if err := migrations.Apply(migrationCtx, database); err != nil {
		cancelMigrations()
		log.Fatalf("Failed to apply database migrations: %v", err)
	}
	cancelMigrations()

	// Initialize in-process Background Scheduler (backups & cleanups)
	if os.Getenv("DISABLE_INTERNAL_CRON") != "true" {
		c := cron.New()

		// Run every hour: pending student cleanup
		c.AddFunc("0 * * * *", func() {
			log.Println("[Scheduler] Running hourly pending student cleanup...")
			jobs.PendingCleanup(database)
		})

		c.AddFunc("0 1 * * *", func() {
			log.Println("[Scheduler] Pruning old daily AI usage request records...")
			jobs.CleanupDailyUsageRequests(database)
		})

		// Run every 3 hours: AI Health Check
		c.AddFunc("0 */3 * * *", func() {
			log.Println("[Scheduler] Running AI health check...")
			jobs.AIHealthCheck()
		})

		// Midnight UTC: Reset streaks
		c.AddFunc("0 0 * * *", func() {
			log.Println("[Scheduler] Running midnight ResetStreaks job...")
			if err := jobs.ResetStreaks(database); err != nil {
				log.Printf("[Scheduler] ResetStreaks failed: %v", err)
			}
		})

		// In-process Database Backup to R2 (runs automatically inside Go, no external cron required)
		backupSchedule := os.Getenv("BACKUP_CRON_SCHEDULE")
		if backupSchedule == "" {
			backupSchedule = "0 * * * *" // Hourly at minute 0 UTC
		}
		c.AddFunc(backupSchedule, func() {
			log.Println("[Scheduler] Running scheduled database backup to R2...")
			if err := jobs.RunPostgresBackup(); err != nil {
				log.Printf("[Scheduler] Database backup failed: %v", err)
			}
		})

		c.Start()
		log.Printf("[Scheduler] In-process background scheduler started (streaks, cleanups, health checks & backup on '%s' active)\n", backupSchedule)
	}

	// Initialize Redis
	redisClient, err := cache.NewRedisClient()
	if err != nil {
		log.Fatalf("Failed to initialize redis: %v", err)
	}
	defer redisClient.Close()

	// Setup Router
	r := chi.NewRouter()

	// Middleware
	r.Use(chimw.RequestID)
	r.Use(chimw.RealIP)
	r.Use(middleware.LoggingMiddleware)
	r.Use(middleware.FirewallMiddleware(redisClient))
	r.Use(chimw.Recoverer)

	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   []string{"*"}, // Adjust for production
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-CSRF-Token"},
		AllowCredentials: true,
		MaxAge:           300, // Maximum value not ignored by any of major browsers
	}))

	// Initialize Handlers
	healthHandler := &handlers.HealthHandler{DB: database, Redis: redisClient}
	systemHandler := &handlers.SystemHandler{DB: database, Redis: redisClient}
	authHandler := &handlers.AuthHandler{DB: database, Redis: redisClient}
	otpHandler := &handlers.OtpHandler{DB: database, Redis: redisClient}
	oauthHandler := &handlers.OAuthHandler{DB: database, Redis: redisClient}
	profileHandler := &handlers.ProfileHandler{DB: database}
	internalAIHandler := &handlers.InternalAIHandler{DB: database, Redis: redisClient}
	syncHandler := &handlers.SyncHandler{DB: database}
	quizHandler := &handlers.QuizHandler{DB: database}
	flashcardHandler := &handlers.FlashcardHandler{DB: database}
	summaryHandler := &handlers.SummaryHandler{DB: database}
	streakHandler := &handlers.StreakHandler{DB: database}
	dailyBrightnessHandler := &handlers.DailyBrightnessHandler{DB: database}
	pushTokenHandler := &handlers.PushTokenHandler{DB: database}
	onboardingHandler := &handlers.OnboardingHandler{DB: database}
	ocrClient, _, ocrErr := ai.NewOCRClient(
		os.Getenv("OCR_PROVIDER"),
		os.Getenv("RAPIDAPI_API_KEY"),
		os.Getenv("REPLICATE_API_TOKEN"),
		os.Getenv("GOOGLE_CLOUD_VISION_API_KEY"),
	)
	if ocrErr != nil {
		log.Printf("[API] OCR provider configuration error: %v", ocrErr)
	}
	docParser := docparse.NewFromEnv()
	if docParser != nil {
		log.Printf("[API] Structured document parser enabled: %s", docParser.Name())
	} else {
		log.Printf("[API] Structured document parser not configured (set LANDING_AI_API_KEY and/or DEEPREAD_API_KEY); using local fallback")
	}
	learnerProfileStore := learnerprofile.NewStore(database)
	fileExtractHandler := &handlers.FileExtractHandler{
		DB:             database,
		Redis:          redisClient,
		OCR:            ocrClient,
		DocParser:      docParser,
		LearnerProfile: learnerProfileStore,
	}
	userExamHandler := &handlers.UserExamHandler{DB: database}
	billingHandler := &handlers.BillingHandler{DB: database}
	webhookHandler := &handlers.WebhookHandler{DB: database}
	referralHandler := &handlers.ReferralHandler{DB: database}
	supportHandler := &handlers.SupportHandler{DB: database}
	publicSupportHandler := &handlers.PublicSupportHandler{DB: database, Redis: redisClient}
	gradeHandler := &handlers.GradeHandler{}
	aiHandler := handlers.NewAIHandler(database, redisClient)

	// Middleware
	requireAuth := middleware.AuthMiddleware(database)

	// Root & Health Checks (handles GET & HEAD for Brimble and cloud health-checks)
	rootHandler := func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		if r.Method != http.MethodHead {
			_, _ = w.Write([]byte(`{"status":"ok","service":"skeeme-api"}`))
		}
	}

	r.Get("/", rootHandler)
	r.Head("/", rootHandler)
	r.Get("/health", healthHandler.Check)
	r.Head("/health", healthHandler.Check)
	r.Get("/api/health", healthHandler.Check)
	r.Head("/api/health", healthHandler.Check)

	// Public transactional email assets (Skeemy mascot & brand mark)
	r.Get("/assets/email/{name}", emailassets.Handler)
	r.Head("/assets/email/{name}", emailassets.Handler)

	// Webhooks (public) — accept both /api/webhooks/* and /api/v2/webhooks/*
	r.Post("/api/webhooks/paystack", webhookHandler.Paystack)
	r.Post("/api/webhooks/revenuecat", webhookHandler.RevenueCat)
	r.Post("/api/v2/webhooks/paystack", webhookHandler.Paystack)
	r.Post("/api/v2/webhooks/revenuecat", webhookHandler.RevenueCat)

	// Cron endpoints (for manual triggering, Brimble HTTP cron, or external webhooks)
	r.Route("/api/cron", func(r chi.Router) {
		r.Use(func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				secret := os.Getenv("CRON_SECRET")
				requireSecret := os.Getenv("REQUIRE_CRON_AUTH") == "true"
				if requireSecret && secret != "" {
					authHeader := r.Header.Get("Authorization")
					cronHeader := r.Header.Get("X-Cron-Secret")
					querySecret := r.URL.Query().Get("secret")
					if cronHeader != secret && querySecret != secret && authHeader != "Bearer "+secret {
						log.Printf("[Cron Route] Unauthorized request from IP %s (require auth active)\n", r.RemoteAddr)
						w.Header().Set("Content-Type", "application/json")
						w.WriteHeader(http.StatusUnauthorized)
						_, _ = w.Write([]byte(`{"error":"unauthorized"}`))
						return
					}
				}
				next.ServeHTTP(w, r)
			})
		})

		handleBackup := func(w http.ResponseWriter, r *http.Request) {
			log.Printf("[Cron Route] Backup triggered via %s from %s\n", r.Method, r.RemoteAddr)
			if err := jobs.RunPostgresBackup(); err != nil {
				log.Printf("[Cron Route] Backup failed: %v\n", err)
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusInternalServerError)
				_, _ = w.Write([]byte(fmt.Sprintf(`{"error":"%s"}`, err.Error())))
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"status":"ok","message":"backup completed successfully"}`))
		}
		r.Get("/backup", handleBackup)
		r.Post("/backup", handleBackup)

		handleStreaks := func(w http.ResponseWriter, r *http.Request) {
			log.Printf("[Cron Route] Streaks reset triggered via %s from %s\n", r.Method, r.RemoteAddr)
			if err := jobs.ResetStreaks(database); err != nil {
				log.Printf("[Cron Route] Streaks reset failed: %v\n", err)
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusInternalServerError)
				_, _ = w.Write([]byte(fmt.Sprintf(`{"error":"%s"}`, err.Error())))
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"status":"ok","message":"streaks reset successfully"}`))
		}
		r.Get("/streaks", handleStreaks)
		r.Post("/streaks", handleStreaks)

		handleCleanup := func(w http.ResponseWriter, r *http.Request) {
			log.Printf("[Cron Route] Cleanup triggered via %s from %s\n", r.Method, r.RemoteAddr)
			jobs.PendingCleanup(database)
			jobs.CleanupDailyUsageRequests(database)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"status":"ok","message":"cleanup completed successfully"}`))
		}
		r.Get("/cleanup", handleCleanup)
		r.Post("/cleanup", handleCleanup)
	})

	// Native Go AI Engine Routes
	r.Group(func(r chi.Router) {
		r.Use(requireAuth)
		r.Post("/api/scan/solve", aiHandler.Solve)
		r.Post("/api/scan/chat", aiHandler.Chat)
		r.Post("/api/quizzes/generate", aiHandler.GenerateQuiz)
		r.Post("/api/flashcards/generate", aiHandler.GenerateFlashcards)
		r.Post("/api/summaries/generate", aiHandler.GenerateSummary)
	})

	// Admin AI Switchboard & Credit Dispenser (Password-protected Web UI & API)
	r.Get("/admin/ai-switch", aiHandler.ServeSwitchUI)
	r.Get("/admin/credits", aiHandler.ServeSwitchUI)
	r.Get("/api/admin/ai/provider", aiHandler.GetAdminProvider)
	r.Post("/api/admin/ai/provider", aiHandler.SetAdminProvider)
	r.Post("/api/admin/ai/verify", aiHandler.VerifyAdminPassword)
	r.Post("/api/admin/credits/grant", aiHandler.GrantAdminCredits)

	// Legacy Internal AI Routes (retained for backward compatibility)
	r.Route("/api/v2/internal/ai", func(r chi.Router) {
		r.With(requireAuth).Post("/authorize", internalAIHandler.Authorize)
		r.With(requireAuth).Post("/complete", internalAIHandler.Complete)
		r.With(requireAuth).Post("/refund", internalAIHandler.Refund)
	})

	r.Route("/api/v2/student", func(r chi.Router) {
		r.Post("/admin/credits/grant", aiHandler.GrantAdminCredits)

		r.Route("/system", func(r chi.Router) {
			r.Get("/pricing", systemHandler.Pricing)
			r.Get("/app-version", systemHandler.AppVersion)
		})

		// Public Auth Routes
		r.Post("/guest", authHandler.Guest)
		r.Post("/login", authHandler.Login)
		r.Post("/register", authHandler.Register)
		r.Post("/oauth/{provider}", oauthHandler.HandleProvider)
		r.Post("/otp/send", otpHandler.Send)
		r.Post("/otp/verify", otpHandler.Verify)
		r.Post("/otp/resend", otpHandler.Resend)
		r.Post("/auth/verify-account", authHandler.VerifyAccount)
		r.Post("/auth/reset-password", authHandler.ResetPassword)

		// Public website contact (no auth)
		r.Post("/public/contact", publicSupportHandler.Contact)

		// Protected Routes
		r.Group(func(r chi.Router) {
			r.Use(requireAuth)

			r.Post("/logout", authHandler.Logout)
			r.Get("/me", authHandler.Me)
			r.Patch("/profile", profileHandler.Update)
			r.Post("/preferences", profileHandler.Preferences)
			r.Post("/me/onboarding", onboardingHandler.CompleteOnboarding)
			r.Post("/files/extract", fileExtractHandler.Extract)
			r.Post("/quizzes/grade-theory", gradeHandler.GradeTheory)
			r.Delete("/profile", profileHandler.DeleteAccount)
			r.Post("/profile/password", profileHandler.UpdatePassword)

			// Support
			r.Post("/support/contact", supportHandler.Contact)

			// Data & Session Endpoints
			r.Get("/sync", syncHandler.Sync)
			r.Get("/daily-brightness", dailyBrightnessHandler.Today)
			r.Post("/daily-brightness/task", dailyBrightnessHandler.CompleteTask)

			r.Route("/summaries", func(r chi.Router) {
				r.Get("/", summaryHandler.List)
				r.Post("/", summaryHandler.Save)
				r.Delete("/{id}", summaryHandler.Delete)
			})

			r.Route("/quizzes/history", func(r chi.Router) {
				r.Get("/", quizHandler.History)
				r.Post("/", quizHandler.StoreSession)
				r.Get("/{id}", quizHandler.GetSession)
				r.Delete("/{id}", quizHandler.DeleteSession)
			})

			r.Route("/flashcards", func(r chi.Router) {
				r.Route("/decks", func(r chi.Router) {
					r.Get("/", flashcardHandler.ListDecks)
					r.Post("/", flashcardHandler.CreateDeck)
					r.Get("/{id}", flashcardHandler.GetDeck)
					r.Delete("/{id}", flashcardHandler.DeleteDeck)
					r.Post("/{id}/cards", flashcardHandler.SaveCards)
				})
				r.Route("/history", func(r chi.Router) {
					r.Get("/", flashcardHandler.History)
					r.Post("/", flashcardHandler.StoreSession)
				})
			})

			r.Route("/streaks", func(r chi.Router) {
				r.Get("/heatmap", streakHandler.Heatmap)
				r.Get("/freezes", streakHandler.Freezes)
			})

			// Notifications
			r.Post("/device-token", pushTokenHandler.UpdateToken)

			// Referrals
			r.Get("/referral/my-code", referralHandler.MyCode)
			r.Post("/referral/redeem", referralHandler.Redeem)

			// Billing
			r.Get("/billing/history", billingHandler.History)

			// User Exams CRUD
			r.Route("/user-exams", func(r chi.Router) {
				r.Get("/", userExamHandler.List)
				r.Post("/", userExamHandler.Create)
				r.Delete("/{id}", userExamHandler.Delete)
			})

			// AI Endpoints (Aliased under student API)
			r.Post("/scan/solve", aiHandler.Solve)
			r.Post("/scan/chat", aiHandler.Chat)
			r.Post("/quizzes/generate", aiHandler.GenerateQuiz)
			r.Post("/flashcards/generate", aiHandler.GenerateFlashcards)
			r.Post("/summaries/generate", aiHandler.GenerateSummary)
		})
	})

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Printf("Server starting on port %s", port)
	if err := http.ListenAndServe(fmt.Sprintf(":%s", port), r); err != nil {
		log.Fatalf("Server failed to start: %v", err)
	}
}
