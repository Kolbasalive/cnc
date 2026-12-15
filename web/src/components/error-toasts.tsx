import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useOverview } from "@/api/queries";
import {
  errorWatchKey,
  isErrorStatus,
  isWatched,
  rememberError,
  setWatched,
  statusWatchKey,
} from "@/lib/error-watch";

type Toast = {
  id: number;
  watchKey: string;
  title: string;
  body: string;
  href: string;
};

let toastSeq = 1;

export function ErrorToasts() {
  const overview = useOverview();
  const primed = useRef(false);
  const previous = useRef<Set<string>>(new Set());
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    const stands = overview.data?.stands;
    if (!stands) return;

    const current = new Set<string>();
    const fresh: Toast[] = [];

    for (const stand of stands) {
      if (stand.errors.length > 0) {
        for (const error of stand.errors) {
          const key = errorWatchKey(stand.stand_id, error.code, error.channel);
          const label = `Стенд ${stand.stand_id} · ${error.code || "без кода"} · канал ${error.channel}`;
          current.add(key);
          rememberError(key, label);
          if (primed.current && !previous.current.has(key) && isWatched(key)) {
            fresh.push({
              id: toastSeq++,
              watchKey: key,
              title: label,
              body: error.message || "Стенд сообщил об ошибке",
              href: `/stands/${stand.stand_id}`,
            });
          }
        }
        continue;
      }

      if (isErrorStatus(stand.status)) {
        const key = statusWatchKey(stand.stand_id);
        const label = `Стенд ${stand.stand_id} · статус «${stand.status}»`;
        current.add(key);
        rememberError(key, label);
        if (primed.current && !previous.current.has(key) && isWatched(key)) {
          fresh.push({
            id: toastSeq++,
            watchKey: key,
            title: label,
            body: stand.program_name ? `Программа ${stand.program_name}` : "Канал перешёл в ошибку",
            href: `/stands/${stand.stand_id}`,
          });
        }
      }
    }

    previous.current = current;
    primed.current = true;
    if (fresh.length === 0) return;

    setToasts((items) => [...items, ...fresh].slice(-4));
    const ids = fresh.map((item) => item.id);
    window.setTimeout(() => {
      setToasts((items) => items.filter((item) => !ids.includes(item.id)));
    }, 8000);
  }, [overview.data]);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-stretch gap-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto w-full max-w-md rounded-xl border border-rose-400/50 bg-rose-950/95 px-3 py-3 text-rose-50 shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
        >
          <div className="flex items-start gap-3">
            <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-rose-400" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{toast.title}</p>
              <p className="mt-0.5 text-xs text-rose-100/80">{toast.body}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Link to={toast.href} className="text-xs text-rose-100 underline">
                  Открыть стенд
                </Link>
                <button
                  type="button"
                  className="text-xs text-rose-200/80"
                  onClick={() => {
                    setWatched(toast.watchKey, false, toast.title);
                    setToasts((items) => items.filter((item) => item.id !== toast.id));
                  }}
                >
                  Больше не следить
                </button>
              </div>
            </div>
            <button
              type="button"
              aria-label="Закрыть оповещение"
              className="px-1 text-lg leading-none text-rose-200/80"
              onClick={() => setToasts((items) => items.filter((item) => item.id !== toast.id))}
            >
              ×
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
