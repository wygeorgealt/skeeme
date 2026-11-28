package learnerprofile

import (
	"strings"
	"testing"
	"time"
)

func TestClassifyText_MedicineAndBusiness(t *testing.T) {
	medDomain, medStrength := ClassifyText("Cardiovascular Physiology: cardiac output equals heart rate times stroke volume; preload and afterload regulate ventricular contraction.")
	if medDomain != DomainMedicine || medStrength <= 0 {
		t.Fatalf("expected medicine, got domain=%q strength=%v", medDomain, medStrength)
	}

	bizDomain, bizStrength := ClassifyText("Introduction to Entrepreneurship: value proposition, market segmentation, balance sheet, cash flow, and competitive advantage.")
	if bizDomain != DomainBusiness || bizStrength <= 0 {
		t.Fatalf("expected business, got domain=%q strength=%v", bizDomain, bizStrength)
	}
}

func TestGuardrails_ThresholdAndSourceMaterialWins(t *testing.T) {
	now := time.Date(2026, 11, 28, 12, 0, 0, 0, time.UTC)
	prof := Profile{}

	// 1st and 2nd medical signals: should NOT activate yet (Guardrail: MinSignalsForAdaptation = 3).
	ApplySignal(&prof, DomainMedicine, 1.5, "Cardiovascular Physiology", now)
	if hint := BuildPromptHint(prof, "Cardiac output and preload", now); hint != "" {
		t.Fatalf("expected no hint after 1 signal, got: %s", hint)
	}
	ApplySignal(&prof, DomainMedicine, 1.5, "Renal Pharmacology", now.Add(time.Hour))
	if hint := BuildPromptHint(prof, "Diuretics and nephron physiology", now.Add(time.Hour)); hint != "" {
		t.Fatalf("expected no hint after 2 signals, got: %s", hint)
	}

	// 3rd medical signal: now confident -> Medicine hint activates for medical material.
	ApplySignal(&prof, DomainMedicine, 1.5, "Autonomic Receptors", now.Add(2*time.Hour))
	if prof.DominantDomain != DomainMedicine {
		t.Fatalf("expected dominant domain medicine, got %q", prof.DominantDomain)
	}
	medHint := BuildPromptHint(prof, "Beta-adrenergic agonist pharmacology and myocardial receptor response", now.Add(2*time.Hour))
	if !strings.Contains(medHint, "Medicine and Clinical Sciences") {
		t.Fatalf("expected medicine hint for medical material, got: %q", medHint)
	}

	// Guardrail: medical student uploads an unrelated Business / Entrepreneurship PDF ->
	// Medicine hint MUST be suppressed so the AI never forces medical analogies onto business notes!
	bizHint := BuildPromptHint(prof, "Entrepreneurship: business model, value proposition, cash flow, and marketing strategy", now.Add(3*time.Hour))
	if bizHint != "" {
		t.Fatalf("expected empty hint when current document is clearly business, got: %q", bizHint)
	}
}

func TestGuardrail_TimeDecayAdaptsAcrossSemesters(t *testing.T) {
	t0 := time.Date(2026, 9, 1, 12, 0, 0, 0, time.UTC)
	prof := Profile{}
	for i := 0; i < 4; i++ {
		ApplySignal(&prof, DomainMedicine, 1.2, "Anatomy", t0)
	}
	if prof.DominantDomain != DomainMedicine {
		t.Fatalf("expected initial dominant medicine, got %q", prof.DominantDomain)
	}

	// 90 days later (3 half-lives: medicine score decayed to 1/8th), user studies CS.
	tLater := t0.Add(90 * 24 * time.Hour)
	for i := 0; i < 3; i++ {
		ApplySignal(&prof, DomainComputerScience, 1.5, "Algorithms", tLater)
	}
	if prof.DominantDomain != DomainComputerScience {
		t.Fatalf("expected profile to adapt to computer_science after decay, got %q", prof.DominantDomain)
	}
}
