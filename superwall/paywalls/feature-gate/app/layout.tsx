import type { PropsWithChildren } from "react";
import { useActions, useHaptics, useTranslation } from "superwall/hooks";
import { useRouter } from "superwall/navigation";
import "./theme.css";

export default function Layout({ children }: PropsWithChildren) {
  const { close } = useActions();
  const router = useRouter();
  const { t } = useTranslation();
  const haptics = useHaptics();

  return (
    <div className="sheet-shell">
      <div className="sheet-grabber" aria-hidden="true" />
      {router.canGoBack() ? (
        <button
          type="button"
          className="chrome-circle chrome-circle--left"
          aria-label={t("sheet.back")}
          onClick={() => {
            haptics.light();
            router.back();
          }}
        >
          <span className="chrome-circle-face" aria-hidden="true">
            <svg
              viewBox="0 0 16 16"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10 3.5 5.5 8 10 12.5" />
            </svg>
          </span>
        </button>
      ) : null}

      <button
        type="button"
        className="chrome-circle chrome-circle--right"
        aria-label={t("sheet.close")}
        onClick={() => {
          haptics.light();
          close();
        }}
      >
        <span className="chrome-circle-face" aria-hidden="true">
          <svg
            viewBox="0 0 16 16"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M4 4 12 12M12 4 4 12" />
          </svg>
        </span>
      </button>

      {children}
    </div>
  );
}
