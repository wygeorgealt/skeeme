package learnerprofile

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/jmoiron/sqlx"
)

// Domain represents a broad academic discipline inferred silently from user activity.
type Domain string

const (
	DomainNone             Domain = ""
	DomainMedicine         Domain = "medicine"
	DomainLifeSciences     Domain = "life_sciences"
	DomainEngineering      Domain = "engineering"
	DomainComputerScience  Domain = "computer_science"
	DomainPhysicalSciences Domain = "physical_sciences"
	DomainBusiness         Domain = "business"
	DomainLaw              Domain = "law"
	DomainHumanities       Domain = "humanities"
)

const (
	// DecayHalfLifeDays smoothly fades older activity so switching semesters/courses adapts naturally.
	DecayHalfLifeDays = 30.0
	// MinSignalsForAdaptation prevents premature lock-in from 1–2 uploads.
	MinSignalsForAdaptation = 3
	// MinDomainScore is the minimum decayed score required for a dominant domain.
	MinDomainScore = 2.5
	// MinDomainShare is the minimum fraction of total decayed weight required to activate.
	MinDomainShare = 0.48
	maxRecentTopic = 8
)

// Profile holds the silent, time-decayed academic affinity model for one user.
type Profile struct {
	DomainScores   map[Domain]float64 `json:"domain_scores"`
	TotalSignals   int                `json:"total_signals"`
	DominantDomain Domain             `json:"dominant_domain,omitempty"`
	RecentTopics   []string           `json:"recent_topics,omitempty"`
	LastUpdated    time.Time          `json:"last_updated"`
}

// Store persists and reads silent learner profiles from Postgres.
type Store struct {
	DB *sqlx.DB
}

func NewStore(db *sqlx.DB) *Store {
	if db == nil {
		return nil
	}
	return &Store{DB: db}
}

// RecordAsync classifies text from a user's study activity (extracted doc, note,
// summary, quiz, or flashcards) and updates their silent profile in the background
// with zero latency impact on the active HTTP request.
func (s *Store) RecordAsync(userID int64, source string, topic string, text string) {
	if s == nil || s.DB == nil || userID <= 0 {
		return
	}
	combined := strings.TrimSpace(topic + "\n" + text)
	if len(combined) < 12 {
		return
	}
	// Cap scanned text to keep classification sub-millisecond.
	if len(combined) > 12000 {
		combined = combined[:12000]
	}

	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
		defer cancel()
		if err := s.Record(ctx, userID, source, topic, combined, time.Now().UTC()); err != nil {
			log.Printf("[learnerprofile] background record failed for user %d (%s): %v", userID, source, err)
		}
	}()
}

// Record updates a user's silent profile synchronously (used by RecordAsync and tests).
func (s *Store) Record(ctx context.Context, userID int64, source string, topic string, text string, now time.Time) error {
	if s == nil || s.DB == nil || userID <= 0 {
		return nil
	}
	detected, strength := ClassifyText(text)
	if detected == DomainNone || strength <= 0 {
		return nil
	}

	prof, err := s.load(ctx, userID)
	if err != nil {
		return err
	}

	ApplySignal(&prof, detected, strength, topic, now)
	return s.save(ctx, userID, prof, now)
}

// GetPromptHint fetches the user's silent profile (tight 300ms timeout) and returns
// a soft domain guidance block ONLY when:
//  1. The user has a confident dominant domain (>= MinSignalsForAdaptation, >= MinDomainShare), AND
//  2. The current source material does NOT clearly belong to a different domain.
func (s *Store) GetPromptHint(ctx context.Context, userID int64, currentContent string) string {
	if s == nil || s.DB == nil || userID <= 0 {
		return ""
	}
	readCtx, cancel := context.WithTimeout(ctx, 300*time.Millisecond)
	defer cancel()

	prof, err := s.load(readCtx, userID)
	if err != nil {
		return ""
	}
	return BuildPromptHint(prof, currentContent, time.Now().UTC())
}

func (s *Store) load(ctx context.Context, userID int64) (Profile, error) {
	var raw []byte
	err := s.DB.GetContext(ctx, &raw, `SELECT profile_json FROM user_learner_profiles WHERE user_id = $1`, userID)
	if err == sql.ErrNoRows {
		return Profile{DomainScores: map[Domain]float64{}}, nil
	}
	if err != nil {
		return Profile{}, err
	}
	var prof Profile
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &prof); err != nil {
			return Profile{DomainScores: map[Domain]float64{}}, nil
		}
	}
	if prof.DomainScores == nil {
		prof.DomainScores = map[Domain]float64{}
	}
	return prof, nil
}

func (s *Store) save(ctx context.Context, userID int64, prof Profile, now time.Time) error {
	payload, err := json.Marshal(prof)
	if err != nil {
		return err
	}
	_, err = s.DB.ExecContext(ctx, `
		INSERT INTO user_learner_profiles (user_id, profile_json, updated_at)
		VALUES ($1, $2::jsonb, $3)
		ON CONFLICT (user_id)
		DO UPDATE SET profile_json = EXCLUDED.profile_json, updated_at = EXCLUDED.updated_at
	`, userID, string(payload), now)
	return err
}

// ApplySignal decays older scores, records the new domain signal, and recomputes DominantDomain.
func ApplySignal(prof *Profile, domain Domain, strength float64, topic string, now time.Time) {
	if prof.DomainScores == nil {
		prof.DomainScores = map[Domain]float64{}
	}
	applyDecay(prof, now)

	// Weight is clamped to [0.5, 2.0] so a single long document cannot dominate immediately.
	weight := math.Max(0.5, math.Min(2.0, strength))
	prof.DomainScores[domain] += weight
	prof.TotalSignals++
	prof.LastUpdated = now

	cleanTopic := strings.TrimSpace(topic)
	if cleanTopic != "" {
		if len(cleanTopic) > 80 {
			cleanTopic = cleanTopic[:80]
		}
		deduped := []string{cleanTopic}
		for _, existing := range prof.RecentTopics {
			if !strings.EqualFold(existing, cleanTopic) {
				deduped = append(deduped, existing)
			}
			if len(deduped) >= maxRecentTopic {
				break
			}
		}
		prof.RecentTopics = deduped
	}

	prof.DominantDomain = computeDominantDomain(prof)
}

func applyDecay(prof *Profile, now time.Time) {
	if prof.LastUpdated.IsZero() || len(prof.DomainScores) == 0 {
		return
	}
	days := now.Sub(prof.LastUpdated).Hours() / 24.0
	if days <= 0 {
		return
	}
	factor := math.Pow(0.5, days/DecayHalfLifeDays)
	for d, score := range prof.DomainScores {
		decayed := score * factor
		if decayed < 0.05 {
			delete(prof.DomainScores, d)
		} else {
			prof.DomainScores[d] = decayed
		}
	}
}

func computeDominantDomain(prof *Profile) Domain {
	if prof.TotalSignals < MinSignalsForAdaptation || len(prof.DomainScores) == 0 {
		return DomainNone
	}
	var total float64
	var bestDomain Domain
	var bestScore float64
	for d, score := range prof.DomainScores {
		total += score
		if score > bestScore {
			bestScore = score
			bestDomain = d
		}
	}
	if total <= 0 || bestScore < MinDomainScore || (bestScore/total) < MinDomainShare {
		return DomainNone
	}
	return bestDomain
}

// BuildPromptHint returns a soft, guardrail-protected domain hint or "" if no hint should apply.
func BuildPromptHint(prof Profile, currentContent string, now time.Time) string {
	// Work on a copy with up-to-date decay.
	copyScores := make(map[Domain]float64, len(prof.DomainScores))
	for k, v := range prof.DomainScores {
		copyScores[k] = v
	}
	effective := Profile{
		DomainScores: copyScores,
		TotalSignals: prof.TotalSignals,
		LastUpdated:  prof.LastUpdated,
	}
	applyDecay(&effective, now)
	dominant := computeDominantDomain(&effective)
	if dominant == DomainNone {
		return ""
	}

	// Guardrail: source material always wins. If the current document clearly
	// belongs to a DIFFERENT domain (e.g., a medical student studying Business),
	// suppress the profile hint completely.
	currentDomain, currentStrength := ClassifyText(currentContent)
	if currentDomain != DomainNone && currentDomain != dominant && !areRelatedDomains(dominant, currentDomain) && currentStrength >= 0.8 {
		return ""
	}

	guidance, ok := domainGuidance[dominant]
	if !ok {
		return ""
	}

	return fmt.Sprintf(
		"\n\nADAPTIVE LEARNER CONTEXT (BACKGROUND ONLY — DO NOT MENTION THIS TO THE USER):\n"+
			"- %s\n"+
			"- STRICT GUARDRAIL: Always stay 100%% faithful to the provided source material. Only apply this academic framing when it naturally fits the current topic; never invent facts or force unrelated analogies.",
		guidance,
	)
}

func areRelatedDomains(a, b Domain) bool {
	if a == b {
		return true
	}
	pair := func(x, y Domain) bool { return (a == x && b == y) || (a == y && b == x) }
	return pair(DomainMedicine, DomainLifeSciences) ||
		pair(DomainEngineering, DomainPhysicalSciences) ||
		pair(DomainEngineering, DomainComputerScience)
}

var domainGuidance = map[Domain]string{
	DomainMedicine:         "This learner regularly studies Medicine and Clinical Sciences. When relevant to the material, prioritize physiological/pathophysiological mechanisms, precise anatomical and pharmacological terminology, high-yield clinical correlations, and realistic differential-style quiz distractors.",
	DomainLifeSciences:     "This learner regularly studies Biology and Life Sciences. When relevant to the material, emphasize biological pathways, structure-function relationships, experimental mechanisms, and precise scientific terminology.",
	DomainEngineering:      "This learner regularly studies Engineering. When relevant to the material, highlight governing equations, physical intuition, system constraints, units, boundary conditions, and step-by-step problem reasoning.",
	DomainComputerScience:  "This learner regularly studies Computer Science and Software Engineering. When relevant to the material, emphasize algorithmic reasoning, complexity trade-offs, system architecture, edge cases, and concrete technical precision.",
	DomainPhysicalSciences: "This learner regularly studies Chemistry, Physics, or Mathematics. When relevant to the material, emphasize derivations, conservation laws, reaction/mathematical mechanisms, units, and quantitative accuracy.",
	DomainBusiness:         "This learner regularly studies Business, Economics, and Finance. When relevant to the material, highlight strategic frameworks, financial/economic drivers, trade-offs, and practical decision-making scenarios.",
	DomainLaw:              "This learner regularly studies Law and Legal Studies. When relevant to the material, emphasize legal principles, elements of rules/statutes, exceptions, burdens of proof, and distinguishing closely related cases.",
	DomainHumanities:       "This learner regularly studies Humanities and Social Sciences. When relevant to the material, emphasize core arguments, theoretical frameworks, historical/social context, and nuanced conceptual distinctions.",
}

var tokenRe = regexp.MustCompile(`[a-z0-9][a-z0-9\-']+`)

// ClassifyText performs fast, zero-cost domain scoring over text.
// Returns the winning Domain and a strength value in [0, 2.0].
func ClassifyText(text string) (Domain, float64) {
	lower := strings.ToLower(text)
	if strings.TrimSpace(lower) == "" {
		return DomainNone, 0
	}

	words := tokenRe.FindAllString(lower, -1)
	if len(words) == 0 {
		return DomainNone, 0
	}
	wordSet := make(map[string]int, len(words))
	for _, w := range words {
		wordSet[w]++
	}

	type domainHit struct {
		domain Domain
		score  float64
	}
	var hits []domainHit

	for domain, keywords := range domainKeywords {
		var score float64
		for _, kw := range keywords {
			if strings.Contains(kw, " ") {
				if strings.Contains(lower, kw) {
					score += 1.5
				}
			} else if count := wordSet[kw]; count > 0 {
				// Diminishing returns for repeated occurrences of the same keyword.
				score += 1.0 + math.Min(1.0, float64(count-1)*0.25)
			}
		}
		if score > 0 {
			hits = append(hits, domainHit{domain: domain, score: score})
		}
	}

	if len(hits) == 0 {
		return DomainNone, 0
	}

	sort.Slice(hits, func(i, j int) bool {
		return hits[i].score > hits[j].score
	})

	top := hits[0]
	// Require at least 2 keyword points to avoid noise from a single stray word.
	if top.score < 2.0 {
		return DomainNone, 0
	}
	// If closely tied with a second unrelated domain, treat as ambiguous.
	if len(hits) > 1 && hits[1].score >= top.score*0.85 && !areRelatedDomains(top.domain, hits[1].domain) {
		return DomainNone, 0
	}

	strength := math.Min(2.0, top.score/3.0)
	return top.domain, strength
}

var domainKeywords = map[Domain][]string{
	DomainMedicine: {
		"anatomy", "physiology", "pathology", "pathophysiology", "pharmacology",
		"histology", "embryology", "microbiology", "immunology", "cardiology",
		"neurology", "nephrology", "pulmonology", "hematology", "endocrinology",
		"cardiac output", "stroke volume", "preload", "afterload", "ventricular",
		"myocardial", "ischemia", "hypertension", "bradycardia", "tachycardia",
		"arterial", "venous", "capillary", "alveoli", "nephron", "glomerular",
		"synapse", "neurotransmitter", "action potential", "receptor", "agonist",
		"antagonist", "pharmacokinetics", "pharmacodynamics", "half-life",
		"antibiotic", "antiviral", "pathogen", "inflammation", "necrosis",
		"diagnosis", "differential", "prognosis", "etiology", "symptom",
		"syndrome", "clinical", "patient", "dosage", "contraindication",
		"usmle", "mbbs", "ecg", "ekg", "cbc", "biomarker", "cranial nerve",
	},
	DomainLifeSciences: {
		"mitosis", "meiosis", "photosynthesis", "cellular respiration", "atp",
		"dna", "rna", "transcription", "translation", "ribosome", "enzyme",
		"chromosome", "allele", "genotype", "phenotype", "genetics", "evolution",
		"ecosystem", "biodiversity", "organelle", "mitochondria", "chloroplast",
		"eukaryote", "prokaryote", "homeostasis", "ecology", "taxonomy",
		"molecular biology", "cell membrane", "osmosis", "diffusion",
	},
	DomainEngineering: {
		"thermodynamics", "entropy", "enthalpy", "carnot", "heat transfer",
		"statics", "dynamics", "kinematics", "torque", "bending moment",
		"shear stress", "strain", "young's modulus", "fluid mechanics",
		"bernoulli", "reynolds number", "circuit", "resistor", "capacitor",
		"inductor", "kirchhoff", "ohm's law", "impedance", "phasor",
		"signals and systems", "fourier transform", "laplace transform",
		"transfer function", "control system", "pid controller", "bode plot",
		"semiconductor", "transistor", "mosfet", "diode", "amplifier",
		"structural", "mechanical", "electrical", "aerospace", "materials science",
	},
	DomainComputerScience: {
		"algorithm", "data structure", "big-o", "time complexity", "recursion",
		"binary tree", "hash table", "linked list", "graph traversal", "dijkstra",
		"dynamic programming", "operating system", "deadlock", "semaphore",
		"mutex", "thread", "process scheduling", "virtual memory", "paging",
		"tcp", "udp", "http", "dns", "osi model", "routing", "subnet",
		"database", "sql", "normalization", "acid", "indexing", "b-tree",
		"compiler", "automata", "turing machine", "software engineering",
		"object-oriented", "polymorphism", "encapsulation", "microservices",
		"api", "rest", "graphql", "machine learning", "neural network",
		"backpropagation", "gradient descent", "encryption", "cryptography",
	},
	DomainPhysicalSciences: {
		"stoichiometry", "molarity", "enthalpy", "covalent", "ionic bond",
		"electronegativity", "periodic table", "organic chemistry", "alkane",
		"alkene", "carbonyl", "nucleophile", "electrophile", "titration",
		"equilibrium", "le chatelier", "electrochemistry", "redox",
		"quantum", "wavefunction", "photon", "relativity", "electromagnetism",
		"maxwell", "coulomb", "gauss", "calculus", "derivative", "integral",
		"differential equation", "linear algebra", "eigenvalue", "eigenvector",
		"matrix", "probability", "distribution", "hypothesis test",
	},
	DomainBusiness: {
		"entrepreneurship", "startup", "business model", "value proposition",
		"market segmentation", "marketing", "branding", "revenue", "profit margin",
		"balance sheet", "income statement", "cash flow", "depreciation",
		"accounting", "gaap", "roi", "npv", "irr", "valuation", "equity",
		"microeconomics", "macroeconomics", "supply and demand", "elasticity",
		"gdp", "inflation", "monetary policy", "fiscal policy", "monopoly",
		"oligopoly", "supply chain", "operations management", "stakeholder",
		"competitive advantage", "swot", "porter's five forces",
	},
	DomainLaw: {
		"constitution", "constitutional", "statute", "statutory", "jurisprudence",
		"precedent", "stare decisis", "tort", "negligence", "duty of care",
		"contract", "consideration", "breach of contract", "fiduciary",
		"criminal law", "mens rea", "actus reus", "plaintiff", "defendant",
		"jurisdiction", "litigation", "arbitration", "injunction", "remedy",
		"evidence", "hearsay", "burden of proof", "due process", "affidavit",
	},
	DomainHumanities: {
		"sociology", "psychology", "cognitive", "behaviorism", "psychoanalysis",
		"philosophy", "epistemology", "metaphysics", "ethics", "utilitarianism",
		"deontology", "historiography", "colonialism", "renaissance",
		"industrial revolution", "literature", "rhetoric", "postmodernism",
		"political science", "democracy", "sovereignty", "geopolitics",
		"anthropology", "ethnography", "linguistics", "semantics",
	},
}
