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

export default function Index() {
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
  const offer = classifyIntroOffer(activeProduct?.variables, introEligible);

  const ctaLabel =
    offer.kind === "free_trial"
      ? t("paywall.ctaTrial")
      : offer.kind === "intro_discount"
        ? offer.trialPrice
          ? t("paywall.ctaDiscountPrice", { price: offer.trialPrice })
          : t("paywall.ctaDiscountBare")
        : selectedPlan === "annual"
          ? t("paywall.ctaYearly")
          : t("paywall.ctaDefault");

  const features = [
    t("features.quizzesAndDecks"),
    t("features.summaries"),
    t("features.uploads"),
    t("features.counts"),
  ];

  return (
    <main className="page" data-open={isOpen ? "true" : "false"}>
      <SkeemeBackdrop />

      <div className="content-layer">
        <section className="glass-card sw-reveal sw-reveal--hero">
          <h1 className="card-headline">
            {t("paywall.titleLine1")}
            <br />
            {t("paywall.titleLine2")}
          </h1>

          <ul className="feature-list" aria-label={t("paywall.featuresLabel")}>
            {features.map((label) => (
              <li className="feature-item" key={label}>
                <span className="feature-check">
                  <FeatureCheckIcon />
                </span>
                <span className="feature-text">{label}</span>
              </li>
            ))}
          </ul>

          <div className="plans-wrap sw-reveal sw-reveal--d1">
            <PlanSelector selected={selectedPlan} onSelect={setSelectedPlan} />
          </div>

          <div className="cta-wrap sw-reveal sw-reveal--d2">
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
          </div>
        </section>

        <footer className="footer sw-reveal sw-reveal--d3">
          <div className="legal-row">
            <button
              type="button"
              className="link"
              onClick={() => {
                haptics.light();
                openUrl(PRIVACY_URL);
              }}
            >
              {t("paywall.privacy")}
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
                setNotice(
                  result.status === "restored" ? t("restore.restored") : t("restore.failed"),
                );
              }}
            >
              {t("paywall.restore")}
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
              {t("paywall.terms")}
            </button>
          </div>

          <p className="auto-renew-copy">{t("paywall.autoRenewNotice")}</p>
        </footer>
      </div>
    </main>
  );
}
