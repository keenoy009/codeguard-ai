"use client";

import { useEffect, useState } from "react";
import { TOAST_EVENT, ToastItem } from "@/lib/toast";

const TONES = {
  success: { ring: "ring-emerald-400/30", dot: "bg-emerald-400", icon: "M20 6 9 17l-5-5" },
  error: { ring: "ring-red-400/30", dot: "bg-red-400", icon: "M18 6 6 18M6 6l12 12" },
  info: { ring: "ring-indigo-400/30", dot: "bg-indigo-400", icon: "M12 16v-4M12 8h.01" },
} as const;

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    function onToast(e: Event) {
      const item = (e as CustomEvent<ToastItem>).detail;
      setItems((list) => [...list.slice(-3), item]);
      window.setTimeout(() => setItems((list) => list.filter((t) => t.id !== item.id)), 4500);
    }
    window.addEventListener(TOAST_EVENT, onToast);
    return () => window.removeEventListener(TOAST_EVENT, onToast);
  }, []);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-[min(380px,calc(100vw-2.5rem))] flex-col gap-2"
    >
      {items.map((t) => {
        const tone = TONES[t.tone];
        return (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex animate-slide-in items-start gap-3 rounded-2xl bg-[#0f1524]/95 p-4 shadow-2xl shadow-black/50 ring-1 backdrop-blur ${tone.ring}`}
          >
            <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${tone.dot}`}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#0b1020" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                <path d={tone.icon} />
              </svg>
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-100">{t.title}</p>
              {t.description && <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{t.description}</p>}
            </div>
            <button
              onClick={() => setItems((list) => list.filter((x) => x.id !== t.id))}
              aria-label="Dismiss"
              className="text-slate-500 transition hover:text-slate-200"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        );
      })}
    </div>
  );
}
