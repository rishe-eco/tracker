import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { onStaleBuild } from "~/api/staleBuild";

/**
 * "Tracker was updated. Reload" (PD-11, W28's neutral style) — the app-wide
 * line for a tab left open across a deploy whose own bundle just called an
 * operation the server no longer has (AC-72). Mounted once, outside the
 * router, so it can show over any page, signed in or not.
 *
 * Reloading is the only recovery: nothing was written (the call failed
 * before reaching a resolver), so there is nothing to lose and nothing a
 * retry could fix — the fix is the newer bundle a reload fetches.
 */
export default function StaleBuildNotice() {
  const { t } = useTranslation();
  const [stale, setStale] = useState(false);

  useEffect(() => onStaleBuild(() => setStale(true)), []);

  if (!stale) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-4 top-4 z-50 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-md border bg-card px-4 py-3 text-sm shadow-lg"
      data-testid="stale-build-notice"
    >
      <span>{t("rhythm.staleBuild.message")}</span>
      <button
        type="button"
        className="shrink-0 font-medium text-primary hover:underline"
        onClick={() => window.location.reload()}
      >
        {t("rhythm.staleBuild.reload")}
      </button>
    </div>
  );
}
