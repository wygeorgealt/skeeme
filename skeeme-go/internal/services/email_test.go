package services

import (
	"strings"
	"testing"
)

func TestRenderOTPEmailVerification(t *testing.T) {
	svc := &EmailService{AssetBaseURL: "https://skeeme.brimble.app"}
	subject, htmlBody, textBody := svc.RenderOTPEmail("353357", "verification")

	if subject != "Your Skeeme verification code" {
		t.Fatalf("unexpected subject: %q", subject)
	}
	for _, want := range []string{
		"#f6f2e8",
		"#fffdf7",
		"border-left:3px solid #1688f5",
		"#e4f1ff",
		"#075eaa",
		"353357",
		"https://skeeme.brimble.app/assets/email/skeeme-mark.png",
		"https://skeeme.brimble.app/assets/email/skeemy-otp.png",
	} {
		if !strings.Contains(htmlBody, want) {
			t.Errorf("OTP HTML missing %q", want)
		}
	}
	if !strings.Contains(textBody, "353357") {
		t.Errorf("OTP text missing code")
	}
}

func TestRenderOTPEmailPasswordReset(t *testing.T) {
	svc := &EmailService{AssetBaseURL: "https://skeeme.brimble.app"}
	subject, htmlBody, textBody := svc.RenderOTPEmail("908172", "password_reset")

	if subject != "Reset your Skeeme password" {
		t.Fatalf("unexpected subject: %q", subject)
	}
	if !strings.Contains(htmlBody, "Reset your password") || !strings.Contains(textBody, "908172") {
		t.Fatalf("password reset copy or code missing")
	}
}

func TestRenderWelcomeEmailEscapesNameAndIncludesMascot(t *testing.T) {
	svc := &EmailService{AssetBaseURL: "https://skeeme.brimble.app"}
	subject, htmlBody, textBody := svc.RenderWelcomeEmail(`<script>Ada</script> Lovelace`)

	if subject != "Welcome to Skeeme" {
		t.Fatalf("unexpected subject: %q", subject)
	}
	if strings.Contains(htmlBody, "<script>") {
		t.Fatalf("HTML did not escape user name")
	}
	if !strings.Contains(htmlBody, "https://skeeme.brimble.app/assets/email/skeemy-welcome.png") {
		t.Fatalf("welcome HTML missing mascot asset")
	}
	if !strings.Contains(textBody, "Capture") || !strings.Contains(textBody, "Spark") || !strings.Contains(textBody, "Glow") {
		t.Fatalf("welcome text missing study loop")
	}
}
