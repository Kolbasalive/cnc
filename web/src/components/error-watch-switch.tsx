import { useEffect, useState } from "react";
import { isWatched, setWatched } from "@/lib/error-watch";
import { cn } from "@/lib/utils";

export function ErrorWatchSwitch({ watchKey, label }: { watchKey: string; label: string }) {
  const [enabled, setEnabled] = useState(() => isWatched(watchKey));

  useEffect(() => {
    const sync = () => setEnabled(isWatched(watchKey));
    window.addEventListener("cnc-error-watch", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("cnc-error-watch", sync);
      window.removeEventListener("storage", sync);
    };
  }, [watchKey]);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={enabled ? `Не следить: ${label}` : `Следить: ${label}`}
      onClick={() => {
        const next = !enabled;
        setWatched(watchKey, next, label);
        setEnabled(next);
      }}
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2 text-[11px] transition",
        enabled
          ? "border-rose-400/40 bg-rose-400/10 text-rose-100"
          : "border-border bg-black/20 text-muted",
      )}
    >
      <span
        className={cn(
          "h-3.5 w-3.5 rounded-full border",
          enabled ? "border-rose-200 bg-rose-400" : "border-muted bg-transparent",
        )}
      />
      {enabled ? "слежу" : "выкл"}
    </button>
  );
}
