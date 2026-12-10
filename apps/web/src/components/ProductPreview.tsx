"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";

// An illustrative (static, made-up) review used on the login and landing pages to show what
// CodeGuard produces. It animates in: the score counts up and findings appear one by one.

const FINDINGS = [
  {
    sev: "Critical",
    tone: "bg-red-500/15 text-red-300 ring-red-400/30",
    title: "SQL query built from request input",
    file: "api/orders.ts:42",
  },
  {
    sev: "Warning",
    tone: "bg-amber-500/15 text-amber-300 ring-amber-400/30",
    title: "Webhook payload used before signature check",
    file: "api/webhooks.ts:18",
  },
  {
    sev: "Suggestion",
    tone: "bg-sky-500/15 text-sky-300 ring-sky-400/30",
    title: "N+1 query inside the order loop",
    file: "services/report.ts:77",
  },
];

const CATEGORIES = [
  { label: "Security", value: 62, color: "#f87171" },
  { label: "Bugs", value: 88, color: "#fbbf24" },
  { label: "Performance", value: 79, color: "#38bdf8" },
  { label: "Maintainability", value: 91, color: "#34d399" },
];

export function ProductPreview({ compact = false }: { compact?: boolean }) {
  const target = 74;
  const [score, setScore] = useState(0);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 1200);
      setScore(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    const delay = setTimeout(() => (frame = requestAnimationFrame(tick)), 250);
    const timers = FINDINGS.map((_, i) => setTimeout(() => setShown(i + 1), 700 + i * 380));
    return () => {
      clearTimeout(delay);
      timers.forEach(clearTimeout);
      cancelAnimationFrame(frame);
    };
  }, []);

  const r = 34;
  const circumference = 2 * Math.PI * r;

  return (
    <div className="relative animate-fade-up [animation-delay:120ms]">
      <div className="absolute -inset-px rounded-[22px] bg-gradient-to-br from-indigo-400/40 via-white/5 to-fuchsia-400/30" />
      <div className="relative rounded-[21px] bg-[#0b1120]/95 p-5 shadow-2xl shadow-black/60 backdrop-blur">
        {/* PR header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/5 pb-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300 ring-1 ring-inset ring-emerald-400/25">
              <Icon name="pr" size={15} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-100">feat: add order export endpoint</p>
              <p className="truncate font-mono text-[11px] text-slate-500">acme/shop-api · #128 · +214 −37</p>
            </div>
          </div>
          <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
            <Icon name="check" size={11} strokeWidth={3} />
            Reviewed in 38s
          </span>
        </div>

        <div className={`mt-4 grid gap-5 ${compact ? "" : "sm:grid-cols-[auto_1fr]"}`}>
          {/* Score */}
          <div className="flex items-center gap-4">
            <div className="relative h-[84px] w-[84px]">
              <svg viewBox="0 0 84 84" className="h-full w-full -rotate-90">
                <circle cx="42" cy="42" r={r} fill="none" stroke="rgb(255 255 255 / 0.07)" strokeWidth="8" />
                <circle
                  cx="42"
                  cy="42"
                  r={r}
                  fill="none"
                  stroke="url(#preview-score)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - score / 100)}
                />
                <defs>
                  <linearGradient id="preview-score" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#fbbf24" />
                    <stop offset="100%" stopColor="#a78bfa" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-semibold tabular-nums text-white">{score}</span>
                <span className="text-[10px] uppercase tracking-wider text-slate-500">score</span>
              </div>
            </div>
            {compact && (
              <p className="text-xs leading-relaxed text-slate-400">
                1 critical issue to fix before merging.
              </p>
            )}
          </div>

          {!compact && (
            <ul className="space-y-2.5 self-center">
              {CATEGORIES.map((c) => (
                <li key={c.label} className="grid grid-cols-[96px_1fr_28px] items-center gap-3 text-xs">
                  <span className="text-slate-400">{c.label}</span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <span
                      className="block h-full rounded-full transition-[width] duration-1000 ease-out"
                      style={{ width: `${score ? c.value : 0}%`, background: c.color }}
                    />
                  </span>
                  <span className="text-right tabular-nums text-slate-300">{c.value}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Findings */}
        <ul className="mt-5 space-y-2">
          {FINDINGS.map((f, i) => (
            <li
              key={f.title}
              className={`flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.025] px-3 py-2.5 transition-all duration-500 ${
                i < shown ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
              }`}
            >
              <span className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${f.tone}`}>
                {f.sev}
              </span>
              <span className="min-w-0 flex-1 truncate text-xs text-slate-200">{f.title}</span>
              <span className="hidden shrink-0 font-mono text-[10px] text-slate-500 sm:block">{f.file}</span>
            </li>
          ))}
        </ul>
      </div>

      {!compact && (
        <div className="absolute -right-4 -top-5 hidden animate-float rounded-xl border border-white/10 bg-[#111a2e]/95 px-3 py-2 shadow-xl shadow-black/40 backdrop-blur xl:block">
          <p className="flex items-center gap-2 text-[11px] font-medium text-slate-200">
            <Icon name="sparkles" size={13} className="text-violet-300" />
            Suggested fix ready
          </p>
        </div>
      )}
    </div>
  );
}
