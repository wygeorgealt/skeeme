import type { SuperwallKnownProductVariables } from "@superwall/runtime";
import { useHaptics, useIntroductoryOffer, useProducts, useTranslation } from "superwall/hooks";

export type PlanId = "annual" | "monthly";

export type OfferKind =
  | { kind: "free_trial"; trialText: string }
  | {
      kind: "intro_discount";
      trialPrice?: string;
      rawTrialPrice?: number;
      monthlyEquivalent?: string;
      discountPercent?: number;
    }
  | { kind: "standard" };

function formatCurrencyFallback(
  amount: number,
  currencyCode?: string,
  locale?: string,
): string | undefined {
  if (!Number.isFinite(amount) || amount <= 0 || !currencyCode) return undefined;
  try {
    return new Intl.NumberFormat(locale || undefined, {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return undefined;
  }
}

/**
 * Distinguishes a genuine free trial ($0 intro price, <= 60 days) from a paid
 * introductory discount (e.g. 50% off first year where trialPeriodDays is 365
 * and rawTrialPeriodPrice > 0) so copy, pricing, and badges stay 100% accurate.
 */
export function classifyIntroOffer(
  variables: SuperwallKnownProductVariables | undefined,
  introEligible: boolean | undefined,
): OfferKind {
  if (introEligible !== true || !variables) return { kind: "standard" };

  const trialDays = Number(variables.trialPeriodDays);
  const trialText = variables.trialPeriodText?.trim();
  const hasIntroDuration = Number.isFinite(trialDays) && trialDays > 0 && Boolean(trialText);
  if (!hasIntroDuration || !trialText) return { kind: "standard" };

  const rawTrialPrice =
    variables.rawTrialPeriodPrice !== undefined && variables.rawTrialPeriodPrice !== ""
      ? Number(variables.rawTrialPeriodPrice)
      : NaN;
  const rawPrice =
    variables.rawPrice !== undefined && variables.rawPrice !== ""
      ? Number(variables.rawPrice)
      : NaN;

  // Paid introductory discount (e.g. discounted first year) or period > 60 days
  if ((Number.isFinite(rawTrialPrice) && rawTrialPrice > 0) || trialDays > 60) {
    const discountPercent =
      Number.isFinite(rawTrialPrice) &&
      Number.isFinite(rawPrice) &&
      rawTrialPrice > 0 &&
      rawPrice > rawTrialPrice
        ? Math.round((1 - rawTrialPrice / rawPrice) * 100)
        : undefined;

    const monthlyEquivalent =
      variables.trialPeriodMonthlyPrice?.trim() ||
      (Number.isFinite(rawTrialPrice) && rawTrialPrice > 0
        ? formatCurrencyFallback(rawTrialPrice / 12, variables.currencyCode, variables.locale)
        : undefined);

    return {
      kind: "intro_discount",
      trialPrice: variables.trialPeriodPrice?.trim() || undefined,
      rawTrialPrice: Number.isFinite(rawTrialPrice) ? rawTrialPrice : undefined,
      monthlyEquivalent,
      discountPercent,
    };
  }

  return { kind: "free_trial", trialText };
}

type PlanSelectorProps = {
  selected: PlanId;
  onSelect: (plan: PlanId) => void;
  compact?: boolean;
};

/**
 * Full-width stacked Yearly + Monthly selector.
 * When Yearly carries a paid introductory discount (e.g. 50% off first year),
 * shows the intro discount badge ("50% OFF FIRST YEAR"), current discounted price,
 * crossed-out original price, monthly equivalent, and clear renewal price ("Then $34.99/year")
 * with no competing yearly-vs-monthly savings percentage.
 */
export function PlanSelector({ selected, onSelect, compact = false }: PlanSelectorProps) {
  const { getProduct } = useProducts();
  const { eligible: introEligible } = useIntroductoryOffer();
  const { t } = useTranslation();
  const haptics = useHaptics();

  const annual = getProduct("annual");
  const monthly = getProduct("monthly");

  const annualPrice = annual?.variables.price;
  const monthlyPrice = monthly?.variables.price;
  const annualOffer = classifyIntroOffer(annual?.variables, introEligible);

  const hasAnnualIntroDiscount =
    annualOffer.kind === "intro_discount" && Boolean(annualOffer.trialPrice);

  const annualBadge = hasAnnualIntroDiscount
    ? annualOffer.discountPercent && annualOffer.discountPercent >= 5
      ? t("plans.introOffBadge", { percent: String(annualOffer.discountPercent) })
      : t("plans.introOffBadgeFallback")
    : t("plans.bestValue");

  const choose = (plan: PlanId) => {
    if (plan === selected) return;
    haptics.selection();
    onSelect(plan);
  };

  return (
    <div
      className={`plan-stack${compact ? " plan-stack--compact" : ""}`}
      role="radiogroup"
      aria-label={t("plans.groupLabel")}
    >
      {/* Yearly Card */}
      <button
        type="button"
        role="radio"
        aria-checked={selected === "annual"}
        data-selected={selected === "annual" ? "true" : "false"}
        className={`plan-row-card plan-row-card--annual${compact ? " plan-row-card--compact" : ""}`}
        onClick={() => choose("annual")}
      >
        <span className="plan-ring" aria-hidden="true" />
        <span className="plan-badge">{annualBadge}</span>

        <div className="plan-row-left">
          <span className="plan-radio" aria-hidden="true">
            <span className="plan-radio-dot" />
          </span>

          <div className="plan-row-info">
            <div className="plan-title-line">
              <span className="plan-title">{t("plans.annualTitle")}</span>
              {hasAnnualIntroDiscount && annualOffer.monthlyEquivalent ? (
                <span className="plan-equiv">
                  {t("plans.monthlyEquivalent", { price: annualOffer.monthlyEquivalent })}
                </span>
              ) : null}
            </div>

            {hasAnnualIntroDiscount && annualPrice ? (
              <span className="plan-renewal">
                {t("plans.thenPerYear", { price: annualPrice })}
              </span>
            ) : null}
          </div>
        </div>

        <div className="plan-row-pricing">
          {hasAnnualIntroDiscount && annualOffer.trialPrice ? (
            <>
              {annualPrice ? (
                <span className="plan-price-strike">{annualPrice}</span>
              ) : null}
              <span className="plan-price">{annualOffer.trialPrice}</span>
            </>
          ) : (
            <div className="plan-price-inline">
              <span className="plan-price">{annualPrice ?? t("plans.annualTitle")}</span>
              {annualPrice ? <span className="plan-period">{t("plans.perYear")}</span> : null}
            </div>
          )}
        </div>
      </button>

      {/* Monthly Card (clean — no subtext) */}
      <button
        type="button"
        role="radio"
        aria-checked={selected === "monthly"}
        data-selected={selected === "monthly" ? "true" : "false"}
        className={`plan-row-card plan-row-card--monthly${compact ? " plan-row-card--compact" : ""}`}
        onClick={() => choose("monthly")}
      >
        <span className="plan-ring" aria-hidden="true" />

        <div className="plan-row-left">
          <span className="plan-radio" aria-hidden="true">
            <span className="plan-radio-dot" />
          </span>
          <span className="plan-title">{t("plans.monthlyTitle")}</span>
        </div>

        <div className="plan-price-inline">
          <span className="plan-price plan-price--monthly">
            {monthlyPrice ?? t("plans.monthlyTitle")}
          </span>
          {monthlyPrice ? <span className="plan-period">{t("plans.perMonth")}</span> : null}
        </div>
      </button>
    </div>
  );
}
