import * as React from "react";
import {
  useActions,
  useHaptics,
  useIntroductoryOffer,
  useProducts,
  usePurchase,
  useSuperwallSnapshot,
  useTranslation,
  useVariables,
} from "superwall/hooks";
import { useRouter } from "superwall/navigation";
import { Button } from "@/components/Button";
import { classifyIntroOffer, PlanSelector, type PlanId } from "@/components/PlanSelector";
import { SkeemeBackdrop } from "@/components/SkeemeBackdrop";
import { SkeemyMascot } from "@/components/SkeemyMascot";
import pictureIcon from "@/assets/icons/Picture--Streamline-Stickies.svg";
import docIcon from "@/assets/icons/Cloud-Data-Transfer--Streamline-Stickies.svg";
import quizIcon from "@/assets/icons/Education-Degree--Streamline-Stickies.svg";
import flashcardsIcon from "@/assets/icons/Drawer-Inbox--Streamline-Stickies.svg";

type GateFeature =
  | "notes_image"
  | "notes_doc"
  | "quiz_length"
  | "flashcard_length"
  | "daily_quiz"
  | "daily_flashcard"
  | "daily_summary"
  | "default";

const KNOWN_FEATURES = new Set<string>([
  "notes_image",
  "notes_doc",
  "quiz_length",
  "flashcard_length",
  "daily_quiz",
  "daily_flashcard",
  "daily_summary",
]);

function resolveFeature(raw: unknown): GateFeature {
  if (typeof raw === "string" && KNOWN_FEATURES.has(raw)) {
    return raw as GateFeature;
  }
  return "default";
}

export default function Index() {
  const { close, restore } = useActions();
  const router = useRouter();
  const { getProduct } = useProducts();
  const { purchase } = usePurchase();
  const { eligible: introEligible } = useIntroductoryOffer();
  const { params } = useVariables();
  const { paywall } = useSuperwallSnapshot();
  const { t } = useTranslation();
  const haptics = useHaptics();

  const [selectedPlan, setSelectedPlan] = React.useState<PlanId>("annual");
  const [notice, setNotice] = React.useState<string>();

  const isOpen = paywall !== undefined;
  const feature = resolveFeature(params?.feature);
  const rawCount = Number(params?.count);
  const countStr = Number.isFinite(rawCount) && rawCount > 0 ? String(rawCount) : undefined;
  const resetIn =
    typeof params?.resetIn === "string" && params.resetIn.trim().length > 0
      ? params.resetIn.trim()
      : undefined;

  const isDailyGate =
    feature === "daily_quiz" ||
    feature === "daily_flashcard" ||
    feature === "daily_summary" ||
    feature === "default";

  const iconByFeature: Record<string, string> = {
    notes_image: pictureIcon,
    notes_doc: docIcon,
    quiz_length: quizIcon,
    flashcard_length: flashcardsIcon,
  };

  let headline: string;
  let body: string;
  let baseCta: string;
  let dismissLabel: string;

  switch (feature) {
    case "notes_image":
      headline = t("gates.notes_image.title");
      body = t("gates.notes_image.body");
      baseCta = t("gates.notes_image.cta");
      dismissLabel = t("gates.notes_image.dismiss");
      break;
    case "notes_doc":
      headline = t("gates.notes_doc.title");
      body = t("gates.notes_doc.body");
      baseCta = t("gates.notes_doc.cta");
      dismissLabel = t("gates.notes_doc.dismiss");
      break;
    case "quiz_length":
      headline = countStr
        ? t("gates.quiz_length.title", { count: countStr })
        : t("gates.quiz_length.titleBare");
      body = t("gates.quiz_length.body");
      baseCta = t("gates.quiz_length.cta");
      dismissLabel = t("gates.quiz_length.dismiss");
      break;
    case "flashcard_length":
      headline = countStr
        ? t("gates.flashcard_length.title", { count: countStr })
        : t("gates.flashcard_length.titleBare");
      body = t("gates.flashcard_length.body");
      baseCta = t("gates.flashcard_length.cta");
      dismissLabel = t("gates.flashcard_length.dismiss");
      break;
    case "daily_quiz":
      headline = t("gates.daily_quiz.title");
      body = resetIn
        ? t("gates.daily_quiz.body", { resetIn })
        : t("gates.daily_quiz.bodyBare");
      baseCta = t("gates.daily_quiz.cta");
      dismissLabel = t("gates.daily_quiz.dismiss");
      break;
    case "daily_flashcard":
      headline = t("gates.daily_flashcard.title");
      body = resetIn
        ? t("gates.daily_flashcard.body", { resetIn })
        : t("gates.daily_flashcard.bodyBare");
      baseCta = t("gates.daily_flashcard.cta");
      dismissLabel = t("gates.daily_flashcard.dismiss");
      break;
    case "daily_summary":
      headline = t("gates.daily_summary.title");
      body = resetIn
        ? t("gates.daily_summary.body", { resetIn })
        : t("gates.daily_summary.bodyBare");
      baseCta = t("gates.daily_summary.cta");
      dismissLabel = t("gates.daily_summary.dismiss");
      break;
    default:
      headline = t("gates.default.title");
      body = t("gates.default.body");
      baseCta = t("gates.default.cta");
      dismissLabel = t("gates.default.dismiss");
      break;
  }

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
          ? t("sheet.ctaWithPrice", { cta: baseCta, price })
          : baseCta;

  return (
    <main className="sheet-page" data-open={isOpen ? "true" : "false"}>
      <SkeemeBackdrop compact />

      <div className="sheet-content">
        <header className="sheet-hero sw-reveal sw-reveal--hero">
          {isDailyGate ? (
            <SkeemyMascot size={96} alt={t("sheet.mascotAlt")} />
          ) : (
            <div className="feature-icon-badge" aria-hidden="true">
              <img
                className="feature-icon-img"
                src={iconByFeature[feature]}
                alt=""
                draggable={false}
              />
            </div>
          )}
        </header>

        <section className="glass-card glass-card--sheet sw-reveal sw-reveal--d1">
          <div className="sheet-card-header">
            <h2>{headline}</h2>
            <p className="sheet-body">{body}</p>
          </div>

          <PlanSelector selected={selectedPlan} onSelect={setSelectedPlan} compact />

          <button
            type="button"
            className="see-all-btn"
            onClick={() => {
              haptics.light();
              router.push("plans");
            }}
          >
            {t("sheet.seeAllBenefits")}
          </button>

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

        <div className="sheet-footer sw-reveal sw-reveal--d2">
          <Button
            variant="ghost"
            onClick={() => {
              haptics.light();
              close();
            }}
          >
            {dismissLabel}
          </Button>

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
          </div>
        </div>
      </div>
    </main>
  );
}
