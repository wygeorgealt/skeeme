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
import { SkeemyMascot } from "@/components/SkeemyMascot";
import penIcon from "@/assets/icons/Pen--Streamline-Stickies.svg";
import educationIcon from "@/assets/icons/Education-Degree--Streamline-Stickies.svg";
import summaryIcon from "@/assets/icons/Library-Research--Streamline-Stickies.svg";
import flashcardsIcon from "@/assets/icons/Drawer-Inbox--Streamline-Stickies.svg";

const TERMS_URL = "https://skeeme.com/terms";
const PRIVACY_URL = "https://skeeme.com/privacy";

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
  const price = activeProduct?.variables.price;
  const offer = classifyIntroOffer(activeProduct?.variables, introEligible);

  const periodSuffix =
    selectedPlan === "annual" ? ` ${t("plans.perYear")}` : ` ${t("plans.perMonth")}`;

  const ctaLabel =
    offer.kind === "free_trial"
      ? t("paywall.ctaTrial", { trial: offer.trialText })
      : offer.kind === "intro_discount"
        ? offer.trialPrice
          ? t("paywall.ctaDiscountPrice", { price: offer.trialPrice })
          : t("paywall.ctaDiscountBare")
        : price
          ? t("paywall.ctaPrice", { price })
          : t("paywall.ctaBare");

  const reassuranceText =
    (offer.kind === "free_trial" || offer.kind === "intro_discount") && price
      ? t("paywall.reassuranceTrial", { price, period: periodSuffix })
      : t("paywall.reassuranceDefault");

  const benefits = [
    { icon: penIcon, title: t("benefits.notesTitle"), body: t("benefits.notesBody") },
    { icon: educationIcon, title: t("benefits.practiceTitle"), body: t("benefits.practiceBody") },
    { icon: summaryIcon, title: t("benefits.summariesTitle"), body: t("benefits.summariesBody") },
    { icon: flashcardsIcon, title: t("benefits.flowTitle"), body: t("benefits.flowBody") },
  ];

  return (
    <main className="page" data-open={isOpen ? "true" : "false"}>
      <header className="hero sw-reveal">
        <SkeemyMascot size={104} alt={t("paywall.mascotAlt")} />
        <h1>{t("paywall.title")}</h1>
        <p className="hero-subtitle">{t("paywall.subtitle")}</p>
      </header>

      <section
        className="benefits-card sw-reveal sw-reveal--d1"
        aria-label={t("paywall.benefitsLabel")}
      >
        {benefits.map((item) => (
          <div className="benefit-row" key={item.title}>
            <img className="benefit-icon" src={item.icon} alt="" aria-hidden="true" draggable={false} />
            <div className="benefit-copy">
              <span className="benefit-title">{item.title}</span>
              <span className="benefit-body">{item.body}</span>
            </div>
          </div>
        ))}
      </section>

      <section className="plans-section sw-reveal sw-reveal--d2">
        <PlanSelector selected={selectedPlan} onSelect={setSelectedPlan} />
      </section>

      <div className="actions sw-reveal sw-reveal--d3">
        {notice ? (
          <p className="notice" role="status">
            {notice}
          </p>
        ) : null}

        <Button
          variant="primary"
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

        <p className="reassurance">{reassuranceText}</p>

        <div className="legal-row">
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
            {t("paywall.privacy")}
          </button>
        </div>
      </div>
    </main>
  );
}
