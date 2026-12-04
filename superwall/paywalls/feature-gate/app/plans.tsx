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
import { classifyIntroOffer, PlanSelector, type PlanId } from "@/components/PlanSelector";
import { SkeemeBackdrop } from "@/components/SkeemeBackdrop";

const TERMS_URL = "https://skeeme.com/terms";
const PRIVACY_URL = "https://skeeme.com/privacy";

function FeatureCheckIcon() {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" fill="none" aria-hidden="true">
      <path
        d="M4.2 10.4L8.1 14.3L16 6"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Plans() {
  const { restore, openUrl } = useActions();
  const { getProduct } = useProducts();
  const { purchase } = usePurchase();
  const { eligible: introEligible } = useIntroductoryOffer();
  const { paywall } = useSuperwallSnapshot();
  const { t } = useTranslation();
  const haptics = useHaptics();

  const [selectedPlan, setSelectedPlan] = React.useState<PlanId>("annual");
  const [notice, setNotice] = React.useState<string>();

  const isOpen = paywall !== undefined;
  const activeProduct = getProduct(selectedPlan);
  const price = activeProduct?.variables.price;
  const offer = classifyIntroOffer(activeProduct?.variables, introEligible);

  const ctaLabel =
    offer.kind === "free_trial"
      ? t("sheet.ctaTrial", { trial: offer.trialText })
      : offer.kind === "intro_discount"
        ? offer.trialPrice
          ? t("sheet.ctaDiscountPrice", { price: offer.trialPrice })
          : t("sheet.ctaDiscountBare")
        : price
          ? t("sheet.ctaWithPrice", { cta: t("gates.default.cta"), price })
          : t("gates.default.cta");

  const benefits = [
    t("benefits.practiceTitle"),
    t("benefits.summariesTitle"),
    t("benefits.notesTitle"),
    t("benefits.flowTitle"),
  ];

  return (
    <main className="sheet-page" data-open={isOpen ? "true" : "false"}>
      <SkeemeBackdrop compact />

      <div className="sheet-content">
        <section className="glass-card glass-card--sheet glass-card--plans sw-reveal sw-reveal--hero">
          <header className="sheet-card-header">
            <h2>{t("sheet.plansTitle")}</h2>
          </header>

          <ul className="feature-list" aria-label={t("sheet.plansTitle")}>
            {benefits.map((label) => (
              <li className="feature-item" key={label}>
                <span className="feature-check">
                  <FeatureCheckIcon />
                </span>
                <span className="feature-text">{label}</span>
              </li>
            ))}
          </ul>

          <PlanSelector selected={selectedPlan} onSelect={setSelectedPlan} compact />

          {notice ? (
            <p className="notice" role="status">
              {notice}
            </p>
          ) : null}

          <Button
            variant="primary"
            className="cta-shine"
            onClick={async () => {
              haptics.light();
              setNotice(undefined);
              const result = await purchase(selectedPlan);
              if (result.status === "completed") haptics.success();
              else if (result.status === "failed") setNotice(t("purchase.failed"));
            }}
          >
            {ctaLabel}
          </Button>
        </section>

        <div className="sheet-footer sw-reveal sw-reveal--d1">
          <p className="reassurance">{t("sheet.reassurance")}</p>

          <div className="legal-row">
            <button
              type="button"
              className="link"
              onClick={async () => {
                haptics.light();
                setNotice(undefined);
                const result = await restore();
                if (result.status === "restored") haptics.success();
                setNotice(
                  result.status === "restored" ? t("restore.restored") : t("restore.failed"),
                );
              }}
            >
              {t("sheet.restore")}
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
              {t("sheet.terms")}
            </button>
            <span className="legal-dot" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              className="link"
              onClick={() => {
                haptics.light();
                openUrl(PRIVACY_URL);
              }}
            >
              {t("sheet.privacy")}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
