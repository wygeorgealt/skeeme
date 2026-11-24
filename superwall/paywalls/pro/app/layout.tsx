import type { PropsWithChildren } from "react";
import { useActions, useHaptics, useTranslation } from "superwall/hooks";
import "./theme.css";

export default function Layout({ children }: PropsWithChildren) {
  const { close } = useActions();
  const { t } = useTranslation();
  const haptics = useHaptics();

  return (
    <div className="shell">
      <button
        type="button"
        className="chrome-circle chrome-circle--right"
        aria-label={t("paywall.close")}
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
