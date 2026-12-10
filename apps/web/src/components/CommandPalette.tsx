"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { ReviewListItem } from "@/lib/types";
import { scoreTone } from "@/lib/format";
import { Icon, IconName } from "./Icon";

export interface PaletteAction {
  id: string;
  label: string;
  hint?: string;
  icon: IconName;
  run: () => void;
}

interface Item {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: IconName;
  right?: React.ReactNode;
  run: () => void;
}

// Ctrl/Cmd+K: jump to any page, run an action, or open a review by PR title or repository
export function CommandPalette({
  open,
  onClose,
  pages,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  pages: { label: string; href: string; icon: IconName }[];
  actions: PaletteAction[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [reviews, setReviews] = useState<ReviewListItem[] | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    setTimeout(() => inputRef.current?.focus(), 10);
    apiFetch<{ reviews: ReviewListItem[] }>("/api/reviews")
      .then((d) => setReviews(d.reviews))
      .catch(() => setReviews([]));
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase();
    const match = (s: string) => !q || s.toLowerCase().includes(q);
    const go = (href: string) => () => {
      router.push(href);
      onClose();
    };

    const pageItems: Item[] = pages
      .filter((p) => match(p.label))
      .map((p) => ({ id: `page:${p.href}`, group: "Go to", label: p.label, icon: p.icon, run: go(p.href) }));

    const actionItems: Item[] = actions
      .filter((a) => match(a.label))
      .map((a) => ({
        id: `action:${a.id}`,
        group: "Actions",
        label: a.label,
        hint: a.hint,
        icon: a.icon,
        run: () => {
          onClose();
          a.run();
        },
      }));

    const reviewItems: Item[] = (reviews ?? [])
      .filter((r) => match(`${r.prTitle} ${r.repository} #${r.prNumber}`))
      .slice(0, q ? 8 : 5)
      .map((r) => ({
        id: `review:${r.id}`,
        group: q ? "Reviews" : "Recent reviews",
        label: r.prTitle,
        hint: `${r.repository} #${r.prNumber}`,
        icon: "pr",
        right:
          r.status === "completed" ? (
            <span className={`text-xs font-semibold tabular-nums ${scoreTone(r.score)}`}>{r.score}</span>
          ) : (
            <span className="text-[11px] capitalize text-slate-500">{r.status}</span>
          ),
        run: go(`/reviews/${r.id}`),
      }));

    return [...pageItems, ...actionItems, ...reviewItems];
  }, [query, pages, actions, reviews, router, onClose]);

  useEffect(() => {
    setActive((i) => Math.min(i, Math.max(0, items.length - 1)));
  }, [items.length]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      items[active]?.run();
    } else if (e.key === "Escape") {
      onClose();
    }
  }

  let lastGroup = "";

  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal="true">
      <div className="absolute inset-0 animate-fade-in bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-xl animate-scale-in overflow-hidden rounded-2xl border border-white/10 bg-[#0d1322] shadow-2xl shadow-black/60">
        <div className="flex items-center gap-3 border-b border-white/10 px-4">
          <Icon name="search" size={17} className="text-slate-500" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search reviews, pages and actions..."
            className="h-14 flex-1 bg-transparent text-sm text-slate-100 placeholder-slate-500 outline-none"
          />
          <kbd className="rounded-md border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">ESC</kbd>
        </div>

        <ul ref={listRef} className="max-h-[50vh] overflow-y-auto p-2">
          {items.length === 0 && (
            <li className="px-3 py-10 text-center text-sm text-slate-500">No results for “{query}”</li>
          )}
          {items.map((item, index) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <li key={item.id}>
                {header && (
                  <p className="px-3 pb-1.5 pt-3 text-[11px] font-medium uppercase tracking-wider text-slate-500">{header}</p>
                )}
                <button
                  data-index={index}
                  onMouseMove={() => setActive(index)}
                  onClick={item.run}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                    index === active ? "bg-indigo-500/15 text-white" : "text-slate-300"
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      index === active ? "bg-indigo-500/25 text-indigo-200" : "bg-white/5 text-slate-400"
                    }`}
                  >
                    <Icon name={item.icon} size={14} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{item.label}</span>
                    {item.hint && <span className="block truncate text-xs text-slate-500">{item.hint}</span>}
                  </span>
                  {item.right}
                  {index === active && <Icon name="arrowRight" size={14} className="text-slate-500" />}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="flex items-center gap-4 border-t border-white/10 px-4 py-2.5 text-[11px] text-slate-500">
          <span className="flex items-center gap-1">
            <kbd className="rounded border border-white/10 px-1 font-mono">↑</kbd>
            <kbd className="rounded border border-white/10 px-1 font-mono">↓</kbd> navigate
          </span>
          <span className="flex items-center gap-1">
            <kbd className="rounded border border-white/10 px-1 font-mono">↵</kbd> open
          </span>
        </div>
      </div>
    </div>
  );
}
