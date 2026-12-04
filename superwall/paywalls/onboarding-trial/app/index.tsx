import * as React from "react";
import {
  useActions,
  useHaptics,
  useIntroductoryOffer,
  useProducts,
  usePurchase,
  useSuperwallSnapshot,
  useTranslation,
} from "superwall/hooks";
import { Button } from "@/components/Button";
import { classifyIntroOffer } from "@/components/PlanSelector";
import encouragesPoster from "@/assets/mascot/encourages-poster.png";

const TERMS_URL = "https://skeeme.com/terms";
const PRIVACY_URL = "https://skeeme.com/privacy";

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
      <rect x="5" y="11" width="14" height="10" rx="2.5" fill="currentColor" />
      <path
        d="M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
      <path
        d="M12 3a6 6 0 0 0-6 6v3.6l-1.5 2.5A1 1 0 0 0 5.36 16.5h13.28a1 1 0 0 0 .86-1.4L18 12.6V9a6 6 0 0 0-6-6z"
        fill="currentColor"
      />
      <path
        d="M9.6 18.5a2.4 2.4 0 0 0 4.8 0"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function StarIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
      <path
        d="M12 2.7l2.76 5.6 6.18.9-4.47 4.35 1.05 6.15L12 16.8l-5.52 2.9 1.05-6.15L3.06 9.2l6.18-.9L12 2.7z"
        fill="currentColor"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Index() {
  const { close, restore, openUrl } = useActions();
  const { getProduct } = useProducts();
  const { purchase } = usePurchase();
  const { eligible: introEligible } = useIntroductoryOffer();
  const { paywall } = useSuperwallSnapshot();
  const { t } = useTranslation();
  const haptics = useHaptics();

  const [notice, setNotice] = React.useState<string>();

  const isOpen = paywall !== undefined;
  const monthly = getProduct("monthly");
  const vars = monthly?.variables;
  const price = vars?.price?.trim();
  const offer = classifyIntroOffer(vars, introEligible);
  const hasFreeTrial = offer.kind === "free_trial";
  const trialEndDate = vars?.trialPeriodEndDate?.trim();

  const step3Body = hasFreeTrial
    ? price && trialEndDate
      ? t("trial.step3BodyDate", { price, date: trialEndDate })
      : price
        ? t("trial.step3BodyFallback", { price, trial: offer.trialText })
        : t("trial.step3BodyBare")
    : price
      ? t("trial.step3IneligibleBody", { price })
      : t("trial.step3IneligibleBodyBare");

  const steps = [
    {
      key: "today",
      icon: <LockIcon />,
      title: hasFreeTrial ? t("trial.step1Title") : t("trial.step1IneligibleTitle"),
      body: t("trial.step1Body"),
    },
    {
      key: "reminder",
      icon: <BellIcon />,
      title: hasFreeTrial ? t("trial.step2Title") : t("trial.step2IneligibleTitle"),
      body: hasFreeTrial ? t("trial.step2Body") : t("trial.step2IneligibleBody"),
    },
    {
      key: "charge",
      icon: <StarIcon />,
      title: hasFreeTrial ? t("trial.step3Title") : t("trial.step3IneligibleTitle"),
      body: step3Body,
    },
  ];

  const summaryLine = hasFreeTrial
    ? price
      ? t("trial.summaryTrial", { trial: offer.trialText, price })
      : t("trial.summaryTrialBare", { trial: offer.trialText })
    : price
      ? t("trial.summaryStandard", { price })
      : t("trial.summaryStandardBare");

  const zeroPrice = React.useMemo(() => {
    const currencyCode = vars?.currencyCode?.trim();
    if (!currencyCode) return undefined;
    try {
      return new Intl.NumberFormat(vars?.locale || undefined, {
        style: "currency",
        currency: currencyCode,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(0);
    } catch {
      return undefined;
    }
  }, [vars?.currencyCode, vars?.locale]);

  const ctaLabel = hasFreeTrial
    ? zeroPrice
      ? t("trial.ctaTrialZero", { price: zeroPrice })
      : t("trial.ctaTrialFallback")
    : t("trial.ctaDefault");

  return (
    <main className="page" data-open={isOpen ? "true" : "false"}>
      <header className="top-header sw-reveal sw-reveal--hero">
        <div className="brand-wordmark">
          <img className="brand-icon" src={encouragesPoster} alt="" aria-hidden="true" draggable={false} />
          <span className="brand-name">{t("trial.brandName")}</span>
          <span className="brand-pill">{t("trial.brandSuffix")}</span>
        </div>

        <button
          type="button"
          className="close-btn"
          aria-label={t("trial.close")}
          onClick={() => {
            haptics.light();
            close();
          }}
        >
          <svg
            viewBox="0 0 16 16"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          >
            <path d="M4 4 12 12M12 4 4 12" />
          </svg>
        </button>
      </header>

      <div className="content-area">
        <h1 className="hero-title sw-reveal sw-reveal--hero">
          {hasFreeTrial ? (
            <>
              {t("trial.titleTrialLine1")}
              <br />
              {t("trial.titleTrialLine2")}
            </>
          ) : (
            <>
              {t("trial.titleStandardLine1")}
              <br />
              {t("trial.titleStandardLine2")}
            </>
          )}
        </h1>

        <section
          className="timeline-grid sw-reveal sw-reveal--d1"
          aria-label={t("trial.timelineLabel")}
        >
          <div className="timeline-pill-tail" aria-hidden="true" />
          <div className="timeline-pill-track" aria-hidden="true" />

          {steps.map((step, idx) => {
            const gridRow = idx + 1;
            return (
              <React.Fragment key={step.key}>
                <div className="timeline-icon-cell" style={{ gridRow, gridColumn: 1 }}>
                  {step.icon}
                </div>
                <div className="timeline-copy-cell" style={{ gridRow, gridColumn: 2 }}>
                  <h2 className="timeline-title">{step.title}</h2>
                  <p className="timeline-body">{step.body}</p>
                </div>
              </React.Fragment>
            );
          })}
        </section>
      </div>

      <section className="bottom-sheet sw-reveal sw-reveal--d2">
        {notice ? (
          <p className="notice" role="status">
            {notice}
          </p>
        ) : null}

        <p className="summary-line">{summaryLine}</p>

        <Button
          variant="primary"
          className="cta-shine"
          onClick={async () => {
            haptics.light();
            setNotice(undefined);
            const result = await purchase("monthly");
            if (result.status === "completed") haptics.success();
            else if (result.status === "failed") setNotice(t("purchase.failed"));
          }}
        >
          {ctaLabel}
        </Button>

        <div className="legal-row">
          <button
            type="button"
            className="link"
            onClick={() => {
              haptics.light();
              openUrl(PRIVACY_URL);
            }}
          >
            {t("trial.privacy")}
          </button>
          <span className="legal-dot" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            className="link"
            onClick={async () => {
              haptics.light();
              setNotice(undefined);
              const result = await restore();
              if (result.status === "restored") haptics.success();
              setNotice(result.status === "restored" ? t("restore.restored") : t("restore.failed"));
            }}
          >
            {t("trial.restore")}
          </button>
          <span className="legal-dot" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            className="link"
            onClick={() => {
              haptics.light();
              openUrl(TERMS_URL);
            }}
          >
            {t("trial.terms")}
          </button>
        </div>
      </section>
    </main>
  );
}
