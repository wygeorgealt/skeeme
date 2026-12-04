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

export function formatCurrencyFallback(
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

export function formatZeroWholeCurrency(
  currencyCode?: string,
  locale?: string,
): string | undefined {
  if (!currencyCode) return undefined;
  try {
    return new Intl.NumberFormat(locale || undefined, {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(0);
  } catch {
    return undefined;
  }
}

export function parseNumericPrice(
  raw: string | number | undefined,
  formatted?: string,
): number {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? raw : NaN;
  }

  const parseNormalized = (input: string): number => {
    const trimmed = input.trim();
    if (!trimmed) return NaN;
    const direct = Number(trimmed);
    if (Number.isFinite(direct) && direct > 0) return direct;

    // Strip spaces/currency symbols and keep digits, commas, dots
    const cleaned = trimmed.replace(/[^\d.,]/g, "");
    if (!cleaned) return NaN;

    const lastDot = cleaned.lastIndexOf(".");
    const lastComma = cleaned.lastIndexOf(",");

    let normalized = cleaned;
    if (lastComma > lastDot) {
      // Comma is the decimal separator (e.g. "29,99" or "1.299,99")
      normalized = cleaned.replace(/\./g, "").replace(",", ".");
    } else if (lastComma !== -1) {
      // Comma is a thousands separator (e.g. "1,234.56")
      normalized = cleaned.replace(/,/g, "");
    }

    const parsed = Number(normalized);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : NaN;
  };

  if (typeof raw === "string") {
    const fromRaw = parseNormalized(raw);
    if (Number.isFinite(fromRaw) && fromRaw > 0) return fromRaw;
  }

  if (typeof formatted === "string" && formatted.trim()) {
    return parseNormalized(formatted);
  }

  return NaN;
}

export function computeYearlySavingsPercent(
  annualVars: SuperwallKnownProductVariables | undefined,
  monthlyVars: SuperwallKnownProductVariables | undefined,
): number | undefined {
  const annualRaw = parseNumericPrice(annualVars?.rawPrice, annualVars?.price);
  const monthlyRaw = parseNumericPrice(monthlyVars?.rawPrice, monthlyVars?.price);
  if (
    !Number.isFinite(annualRaw) ||
    !Number.isFinite(monthlyRaw) ||
    annualRaw <= 0 ||
    monthlyRaw <= 0 ||
    monthlyRaw * 12 <= annualRaw
  ) {
    return undefined;
  }
  return Math.round((1 - annualRaw / (monthlyRaw * 12)) * 100);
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

  const daysRaw = Number(variables.trialPeriodDays);
  const weeksRaw = Number(variables.trialPeriodWeeks);
  const trialDays =
    Number.isFinite(daysRaw) && daysRaw > 0
      ? daysRaw
      : Number.isFinite(weeksRaw) && weeksRaw > 0
        ? weeksRaw * 7
        : NaN;

  if (!Number.isFinite(trialDays) || trialDays <= 0) return { kind: "standard" };

  const roundedDays = Math.round(trialDays);
  const trialText =
    variables.trialPeriodText?.trim() ||
    (roundedDays === 7 ? "7 days" : `${roundedDays} days`);

  const rawTrialPrice = parseNumericPrice(
    variables.rawTrialPeriodPrice,
    variables.trialPeriodPrice,
  );
  const rawPrice = parseNumericPrice(variables.rawPrice, variables.price);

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

  const annualPrice = annual?.variables.price?.trim();
  const monthlyPrice = monthly?.variables.price?.trim();
  const annualOffer = classifyIntroOffer(annual?.variables, introEligible);
  const monthlyOffer = classifyIntroOffer(monthly?.variables, introEligible);

  const hasAnnualIntroDiscount =
    annualOffer.kind === "intro_discount" && Boolean(annualOffer.trialPrice);
  const hasMonthlyFreeTrial = monthlyOffer.kind === "free_trial";

  const annualRaw = parseNumericPrice(annual?.variables.rawPrice, annualPrice);
  const zeroWhole = formatZeroWholeCurrency(
    monthly?.variables.currencyCode ?? annual?.variables.currencyCode,
    monthly?.variables.locale ?? annual?.variables.locale,
  );

  const annualMonthlyEquiv = hasAnnualIntroDiscount
    ? annualOffer.monthlyEquivalent
    : annual?.variables.monthlyPrice?.trim() ||
      (Number.isFinite(annualRaw) && annualRaw > 0
        ? formatCurrencyFallback(
            annualRaw / 12,
            annual?.variables.currencyCode,
            annual?.variables.locale,
          )
        : undefined);

  const annualBadge = t("plans.savePercent", { percent: "50" });

  const monthlyRightPrimary = hasMonthlyFreeTrial
    ? zeroWhole
      ? t("plans.zeroToday", { price: zeroWhole })
      : t("plans.freeToday")
    : (monthlyPrice ?? t("plans.monthlyTitle"));

  const monthlyLeftSubtitle =
    hasMonthlyFreeTrial && monthlyPrice
      ? t("plans.thenPerMonth", { price: monthlyPrice })
      : t("plans.billedMonthly");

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
        <span className="plan-badge plan-badge--right">{annualBadge}</span>

        <div className="plan-row-info">
          <span className="plan-title">{t("plans.annualTitle")}</span>
          {hasAnnualIntroDiscount && annualPrice ? (
            <span className="plan-subline">{t("plans.thenPerYear", { price: annualPrice })}</span>
          ) : annualMonthlyEquiv ? (
            <span className="plan-subline">
              {t("plans.monthlyEquivalent", { price: annualMonthlyEquiv })}
            </span>
          ) : null}
        </div>

        <div className="plan-row-pricing">
          {hasAnnualIntroDiscount && annualOffer.trialPrice ? (
            <>
              {annualPrice ? <span className="plan-price-strike">{annualPrice}</span> : null}
              <span className="plan-price">{annualOffer.trialPrice}</span>
            </>
          ) : (
            <span className="plan-price">{annualPrice ?? t("plans.annualTitle")}</span>
          )}
        </div>
      </button>

      {/* Monthly Card */}
      <button
        type="button"
        role="radio"
        aria-checked={selected === "monthly"}
        data-selected={selected === "monthly" ? "true" : "false"}
        className={`plan-row-card plan-row-card--monthly${hasMonthlyFreeTrial ? " plan-row-card--with-badge" : ""}${compact ? " plan-row-card--compact" : ""}`}
        onClick={() => choose("monthly")}
      >
        <span className="plan-ring" aria-hidden="true" />
        {hasMonthlyFreeTrial ? (
          <span className="plan-badge plan-badge--right plan-badge--trial">
            {t("plans.freeTrialBadge", { trial: monthlyOffer.trialText.toUpperCase() })}
          </span>
        ) : null}

        <div className="plan-row-info">
          <span className="plan-title">{t("plans.monthlyTitle")}</span>
          <span className="plan-subline">{monthlyLeftSubtitle}</span>
        </div>

        <div className="plan-row-pricing">
          <span className="plan-price plan-price--monthly">{monthlyRightPrimary}</span>
        </div>
      </button>
    </div>
  );
}
