"use client";

import { Fragment, useEffect, useMemo, useRef } from "react";
import { PrFile, parsePatch, pairRows } from "@/lib/diff";
import { Finding, Severity } from "@/lib/types";
import { SEVERITY_ORDER, SEVERITY_STYLE } from "@/lib/ui";

export type DiffMode = "split" | "unified";
export interface DiffFocus {
  file: string;
  line: number | null;
  key: number;
}

function topSeverity(list: Finding[]): Severity {
  return SEVERITY_ORDER.find((s) => list.some((f) => f.severity === s)) ?? "suggestion";
}

function Chips({ list, onSelect }: { list: Finding[]; onSelect: (id: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2 font-sans">
      {list.map((f) => (
        <button
          key={f.id}
          onClick={() => onSelect(f.id)}
          className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-slate-200 transition hover:bg-white/10"
        >
          <span className={`h-1.5 w-1.5 rounded-full ${SEVERITY_STYLE[f.severity].dot}`} />
          {f.title}
        </button>
      ))}
    </div>
  );
}

interface Props {
  file: PrFile;
  findings: Finding[]; // only the findings for this file
  mode: DiffMode;
  activeLine: number | null;
  focusKey: number;
  onSelectFinding: (id: string) => void;
}

export default function DiffViewer({
  file,
  findings,
  mode,
  activeLine,
  focusKey,
  onSelectFinding,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => (file.patch ? parsePatch(file.patch) : []), [file.patch]);
  const items = useMemo(() => pairRows(rows), [rows]);

  const findingsByLine = useMemo(() => {
    const map = new Map<number, Finding[]>();
    for (const f of findings) {
      if (f.line === null) continue;
      map.set(f.line, [...(map.get(f.line) ?? []), f]);
    }
    return map;
  }, [findings]);

  // Scroll the highlighted line to the middle of the code panel
  useEffect(() => {
    if (activeLine === null) return;
    const container = containerRef.current;
    const el = container?.querySelector<HTMLElement>('[data-active="true"]');
    if (!container || !el) return;

    const top =
      el.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
    container.scrollTo({
      top: Math.max(0, top - container.clientHeight / 2),
      behavior: "smooth",
    });
  }, [activeLine, focusKey, mode, file.filename]);

  if (!file.patch) {
    return (
      <p className="p-6 text-sm text-slate-500">
        No diff available for this file (it may be binary or very large).
      </p>
    );
  }

  return (
    <div ref={containerRef} className="max-h-[560px] overflow-auto">
      {mode === "unified" ? (
        <table className="w-full border-collapse font-mono text-xs leading-6">
          <tbody>
            {rows.map((row, i) => {
              if (row.type === "hunk") {
                return (
                  <tr key={i} className="bg-indigo-500/10 text-indigo-300">
                    <td colSpan={4} className="px-3 py-1">
                      {row.text}
                    </td>
                  </tr>
                );
              }

              const here =
                row.type !== "del" && row.newLine !== null
                  ? (findingsByLine.get(row.newLine) ?? [])
                  : [];
              const sev = here.length > 0 ? topSeverity(here) : null;
              const isActive =
                activeLine !== null && row.type !== "del" && row.newLine === activeLine;

              const tone = isActive
                ? "bg-indigo-500/30 text-slate-100"
                : row.type === "add"
                  ? "bg-emerald-500/10 text-emerald-100"
                  : row.type === "del"
                    ? "bg-red-500/10 text-red-100"
                    : "text-slate-300";

              return (
                <Fragment key={i}>
                  <tr
                    data-active={isActive ? "true" : undefined}
                    className={`${tone} ${sev ? "cursor-pointer" : ""}`}
                    onClick={sev ? () => onSelectFinding(here[0].id) : undefined}
                  >
                    <td
                      className={`w-12 select-none border-l-2 px-2 text-right text-slate-600 ${
                        sev ? SEVERITY_STYLE[sev].border : "border-l-transparent"
                      }`}
                    >
                      {row.oldLine ?? ""}
                    </td>
                    <td className="w-12 select-none px-2 text-right text-slate-600">
                      {row.newLine ?? ""}
                    </td>
                    <td className="w-6 select-none text-center">
                      {sev ? (
                        <span
                          className={`inline-block h-2 w-2 rounded-full ${SEVERITY_STYLE[sev].dot}`}
                        />
                      ) : row.type === "add" ? (
                        "+"
                      ) : row.type === "del" ? (
                        "-"
                      ) : (
                        ""
                      )}
                    </td>
                    <td className="whitespace-pre pr-4">{row.text}</td>
                  </tr>

                  {here.length > 0 && (
                    <tr className="bg-black/40">
                      <td colSpan={3} />
                      <td className="py-1.5 pr-4">
                        <Chips list={here} onSelect={onSelectFinding} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      ) : (
        <table className="w-full min-w-[640px] table-fixed border-collapse font-mono text-xs leading-6">
          <colgroup>
            <col className="w-10" />
            <col />
            <col className="w-10" />
            <col />
          </colgroup>
          <tbody>
            {items.map((item, i) => {
              if (item.kind === "hunk") {
                return (
                  <tr key={i} className="bg-indigo-500/10 text-indigo-300">
                    <td colSpan={4} className="px-3 py-1">
                      {item.text}
                    </td>
                  </tr>
                );
              }

              const { left, right } = item;
              const line = right && right.type !== "del" ? right.newLine : null;
              const here = line !== null ? (findingsByLine.get(line) ?? []) : [];
              const sev = here.length > 0 ? topSeverity(here) : null;
              const isActive = activeLine !== null && line === activeLine;

              const leftTone = !left
                ? "bg-white/[0.02]"
                : left.type === "del"
                  ? "bg-red-500/10 text-red-100"
                  : "text-slate-300";
              const rightTone = isActive
                ? "bg-indigo-500/30 text-slate-100"
                : !right
                  ? "bg-white/[0.02]"
                  : right.type === "add"
                    ? "bg-emerald-500/10 text-emerald-100"
                    : "text-slate-300";

              return (
                <Fragment key={i}>
                  <tr
                    data-active={isActive ? "true" : undefined}
                    className={sev ? "cursor-pointer" : ""}
                    onClick={sev ? () => onSelectFinding(here[0].id) : undefined}
                  >
                    <td className={`select-none px-2 text-right text-slate-600 ${leftTone}`}>
                      {left?.oldLine ?? ""}
                    </td>
                    <td className={`whitespace-pre-wrap break-words px-2 ${leftTone}`}>
                      {left?.text ?? ""}
                    </td>
                    <td
                      className={`select-none px-2 text-right text-slate-600 ${rightTone}`}
                    >
                      {sev && (
                        <span
                          className={`mr-1 inline-block h-2 w-2 rounded-full ${SEVERITY_STYLE[sev].dot}`}
                        />
                      )}
                      {right?.newLine ?? ""}
                    </td>
                    <td className={`whitespace-pre-wrap break-words px-2 ${rightTone}`}>
                      {right?.text ?? ""}
                    </td>
                  </tr>

                  {here.length > 0 && (
                    <tr className="bg-black/40">
                      <td colSpan={2} />
                      <td colSpan={2} className="py-1.5 pr-4">
                        <Chips list={here} onSelect={onSelectFinding} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}