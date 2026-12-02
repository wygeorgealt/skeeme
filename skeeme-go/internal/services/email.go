package services

import (
	"bytes"
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"os"
	"strings"
)

const defaultEmailAssetBaseURL = "https://skeeme.brimble.app"

type EmailService struct {
	APIKey       string
	AssetBaseURL string
}

func NewEmailService() *EmailService {
	assetBase := strings.TrimRight(strings.TrimSpace(os.Getenv("EMAIL_ASSET_BASE_URL")), "/")
	if assetBase == "" {
		assetBase = defaultEmailAssetBaseURL
	}
	return &EmailService{
		APIKey:       os.Getenv("RESEND_API_KEY"),
		AssetBaseURL: assetBase,
	}
}

type ResendPayload struct {
	From    string `json:"from"`
	To      string `json:"to"`
	Subject string `json:"subject"`
	Html    string `json:"html"`
	Text    string `json:"text,omitempty"`
}

func (s *EmailService) assetURL(filename string) string {
	base := strings.TrimRight(strings.TrimSpace(s.AssetBaseURL), "/")
	if base == "" {
		base = defaultEmailAssetBaseURL
	}
	return fmt.Sprintf("%s/assets/email/%s", base, filename)
}

// RenderOTPEmail builds the subject, HTML body, and plain-text body for OTP emails
// using Skeeme's Annotated Study Guide design system and Skeemy mascot.
func (s *EmailService) RenderOTPEmail(code, otpType string) (subject, htmlBody, textBody string) {
	subject = "Your Skeeme verification code"
	heading := "Your verification code"
	lead := "Enter this code in Skeeme to verify your email."
	preheader := fmt.Sprintf("Your Skeeme code is %s — expires in 10 minutes.", code)

	if otpType == "password_reset" {
		subject = "Reset your Skeeme password"
		heading = "Reset your password"
		lead = "Enter this code in Skeeme to set a new password."
		preheader = fmt.Sprintf("Your Skeeme password reset code is %s — expires in 10 minutes.", code)
	}

	safeCode := html.EscapeString(strings.TrimSpace(code))
	mascotURL := s.assetURL("skeemy-otp.png")

	content := fmt.Sprintf(`
                <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td valign="middle" style="padding-right:16px;">
                      <h1 style="margin:0 0 8px 0;font-family:'Literata',Georgia,'Times New Roman',serif;font-size:24px;line-height:1.2;font-weight:600;letter-spacing:-0.03em;color:#1a2735;">%s</h1>
                      <p style="margin:0;font-family:'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:15px;line-height:1.55;color:#4b5c6e;">%s</p>
                    </td>
                    <td valign="middle" align="right" width="84" style="width:84px;">
                      <img src="%s" width="76" height="76" alt="Skeemy" style="display:block;width:76px;height:76px;border:0;outline:none;text-decoration:none;" />
                    </td>
                  </tr>
                </table>

                <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 24px 0;">
                  <tr>
                    <td align="center" style="background-color:#e4f1ff;border:1px solid #c7e0fb;border-radius:6px;padding:22px 20px;">
                      <span style="display:inline-block;font-family:'SFMono-Regular',Menlo,Monaco,Consolas,'Liberation Mono',monospace;font-size:34px;line-height:1.1;font-weight:700;letter-spacing:8px;padding-left:8px;color:#075eaa;">%s</span>
                    </td>
                  </tr>
                </table>

                <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="border-top:1px solid #d6d0c4;padding-top:18px;">
                      <p style="margin:0;font-family:'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:13px;line-height:1.6;color:#4b5c6e;">Expires in 10 minutes. If you didn't request this, you can safely ignore this email.</p>
                    </td>
                  </tr>
                </table>`,
		html.EscapeString(heading),
		html.EscapeString(lead),
		html.EscapeString(mascotURL),
		safeCode,
	)

	htmlBody = s.wrapStudySheet(subject, preheader, content)
	textBody = fmt.Sprintf(
		"%s\n\n%s\n\n%s\n\nExpires in 10 minutes. If you didn't request this, you can safely ignore this email.\n\n— Skeeme",
		heading,
		lead,
		strings.TrimSpace(code),
	)
	return subject, htmlBody, textBody
}

// RenderWelcomeEmail builds the subject, HTML body, and plain-text body for welcome emails.
func (s *EmailService) RenderWelcomeEmail(name string) (subject, htmlBody, textBody string) {
	subject = "Welcome to Skeeme"
	cleanName := strings.TrimSpace(name)
	heading := "Welcome to Skeeme."
	if cleanName != "" {
		firstName := strings.Fields(cleanName)[0]
		heading = fmt.Sprintf("Welcome, %s.", firstName)
	}
	lead := "Skeemy is ready whenever you are."
	preheader := "Turn your notes into summaries, quizzes, and flashcards with Skeeme."
	mascotURL := s.assetURL("skeemy-welcome.png")

	content := fmt.Sprintf(`
                <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td valign="middle" style="padding-right:16px;">
                      <h1 style="margin:0 0 8px 0;font-family:'Literata',Georgia,'Times New Roman',serif;font-size:24px;line-height:1.2;font-weight:600;letter-spacing:-0.03em;color:#1a2735;">%s</h1>
                      <p style="margin:0;font-family:'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:15px;line-height:1.55;color:#4b5c6e;">%s</p>
                    </td>
                    <td valign="middle" align="right" width="86" style="width:86px;">
                      <img src="%s" width="78" height="78" alt="Skeemy celebrating" style="display:block;width:78px;height:78px;border:0;outline:none;text-decoration:none;" />
                    </td>
                  </tr>
                </table>

                <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 22px 0;">
                  <tr>
                    <td style="border-top:1px solid #d6d0c4;padding:14px 0;">
                      <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td width="34" valign="top" style="width:34px;font-family:'SFMono-Regular',Menlo,Monaco,Consolas,monospace;font-size:12px;font-weight:700;color:#1688f5;padding-top:2px;">01</td>
                          <td valign="top" style="font-family:'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:14px;line-height:1.5;color:#1a2735;">
                            <strong style="font-weight:700;">Capture</strong> &mdash; <span style="color:#4b5c6e;">Add a note or upload study material.</span>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td style="border-top:1px solid #d6d0c4;padding:14px 0;">
                      <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td width="34" valign="top" style="width:34px;font-family:'SFMono-Regular',Menlo,Monaco,Consolas,monospace;font-size:12px;font-weight:700;color:#1688f5;padding-top:2px;">02</td>
                          <td valign="top" style="font-family:'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:14px;line-height:1.5;color:#1a2735;">
                            <strong style="font-weight:700;">Spark</strong> &mdash; <span style="color:#4b5c6e;">Turn it into summaries, quizzes, or flashcards.</span>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td style="border-top:1px solid #d6d0c4;border-bottom:1px solid #d6d0c4;padding:14px 0;">
                      <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td width="34" valign="top" style="width:34px;font-family:'SFMono-Regular',Menlo,Monaco,Consolas,monospace;font-size:12px;font-weight:700;color:#1688f5;padding-top:2px;">03</td>
                          <td valign="top" style="font-family:'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:14px;line-height:1.5;color:#1a2735;">
                            <strong style="font-weight:700;">Glow</strong> &mdash; <span style="color:#4b5c6e;">Complete 3 study activities a day.</span>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>

                <p style="margin:0;font-family:'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:14px;line-height:1.6;color:#4b5c6e;">
                  See you at your desk,<br />
                  <strong style="color:#1a2735;font-weight:700;">Skeeme</strong>
                </p>`,
		html.EscapeString(heading),
		html.EscapeString(lead),
		html.EscapeString(mascotURL),
	)

	htmlBody = s.wrapStudySheet(subject, preheader, content)
	textBody = fmt.Sprintf(
		"%s\n%s\n\n01 Capture — Add a note or upload study material.\n02 Spark — Turn it into summaries, quizzes, or flashcards.\n03 Glow — Complete 3 study activities a day.\n\nSee you at your desk,\nSkeeme",
		heading,
		lead,
	)
	return subject, htmlBody, textBody
}

func (s *EmailService) wrapStudySheet(title, preheader, bodyContent string) string {
	logoURL := s.assetURL("skeeme-mark.png")
	return fmt.Sprintf(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="x-apple-disable-message-reformatting" />
    <title>%s</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=Literata:wght@600&display=swap" rel="stylesheet" />
  </head>
  <body style="margin:0;padding:0;background-color:#f6f2e8;color:#1a2735;-webkit-font-smoothing:antialiased;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">%s</div>
    <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f6f2e8;">
      <tr>
        <td align="center" style="padding:36px 16px 40px 16px;">
          <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;margin:0 auto;">
            <tr>
              <td style="padding:0 0 16px 0;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td valign="middle" style="padding-right:10px;">
                      <img src="%s" width="28" height="28" alt="Skeeme" style="display:block;width:28px;height:28px;border-radius:7px;border:0;outline:none;text-decoration:none;" />
                    </td>
                    <td valign="middle" style="font-family:'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:18px;font-weight:700;letter-spacing:-0.035em;color:#1a2735;">
                      Skeeme
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="background-color:#fffdf7;border:1px solid #d6d0c4;border-left:3px solid #1688f5;padding:32px 30px 28px 30px;box-shadow:0 14px 36px rgba(26,39,53,0.08),0 2px 6px rgba(26,39,53,0.04);">
%s
              </td>
            </tr>
            <tr>
              <td style="padding:18px 2px 0 2px;font-family:'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-size:12px;line-height:1.5;color:#4b5c6e;">
                Skeeme &middot; <a href="mailto:support@contact.skeeme.com" style="color:#075eaa;text-decoration:none;">support@contact.skeeme.com</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`,
		html.EscapeString(title),
		html.EscapeString(preheader),
		html.EscapeString(logoURL),
		bodyContent,
	)
}

func (s *EmailService) SendOTP(email, code, otpType string) error {
	subject, htmlBody, textBody := s.RenderOTPEmail(code, otpType)
	return s.send(email, subject, htmlBody, textBody)
}

func (s *EmailService) SendWelcome(email, name string) error {
	subject, htmlBody, textBody := s.RenderWelcomeEmail(name)
	return s.send(email, subject, htmlBody, textBody)
}

func (s *EmailService) send(to, subject, htmlBody, textBody string) error {
	if s.APIKey == "" {
		// Fallback to console in development
		fmt.Printf("\n--- MOCK EMAIL ---\nTo: %s\nSubject: %s\nText: %s\n------------------\n", to, subject, textBody)
		return nil
	}

	payload := ResendPayload{
		From:    "Skeeme <hello@contact.skeeme.com>", // Make sure to use verified domain
		To:      to,
		Subject: subject,
		Html:    htmlBody,
		Text:    textBody,
	}

	jsonData, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequest("POST", "https://api.resend.com/emails", bytes.NewBuffer(jsonData))
	if err != nil {
		return err
	}

	req.Header.Set("Authorization", "Bearer "+s.APIKey)
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		return fmt.Errorf("failed to send email via Resend, status: %d", resp.StatusCode)
	}

	return nil
}
