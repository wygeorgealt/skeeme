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
import penIcon from "@/assets/icons/Pen--Streamline-Stickies.svg";
import educationIcon from "@/assets/icons/Education-Degree--Streamline-Stickies.svg";
import summaryIcon from "@/assets/icons/Library-Research--Streamline-Stickies.svg";
import flashcardsIcon from "@/assets/icons/Drawer-Inbox--Streamline-Stickies.svg";

const TERMS_URL = "https://skeeme.com/terms";
const PRIVACY_URL = "https://skeeme.com/privacy";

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
    { icon: penIcon, title: t("benefits.notesTitle"), body: t("benefits.notesBody") },
    { icon: educationIcon, title: t("benefits.practiceTitle"), body: t("benefits.practiceBody") },
    { icon: summaryIcon, title: t("benefits.summariesTitle"), body: t("benefits.summariesBody") },
    { icon: flashcardsIcon, title: t("benefits.flowTitle"), body: t("benefits.flowBody") },
  ];

  return (
    <main className="sheet-page" data-open={isOpen ? "true" : "false"}>
      <header className="sheet-hero">
        <h2>{t("sheet.plansTitle")}</h2>
        <p className="sheet-body">{t("sheet.plansSubtitle")}</p>
      </header>

      <section className="benefits-card" aria-label={t("sheet.plansTitle")}>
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

      <section className="sheet-plans-wrap">
        <PlanSelector selected={selectedPlan} onSelect={setSelectedPlan} compact />
      </section>

      <div className="sheet-actions">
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
              setNotice(result.status === "restored" ? t("restore.restored") : t("restore.failed"));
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
    </main>
  );
}
