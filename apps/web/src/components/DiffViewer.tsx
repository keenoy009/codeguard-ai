
"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { PrFile, parsePatch } from "@/lib/diff";
import { Finding, Severity } from "@/lib/types";

export interface DiffFocus {
  file: string;
  line: number | null;
  key: number;
}

const SEVERITY_ORDER: Severity[] = ["critical", "warning", "suggestion", "optimization"];

const DOT: Record<Severity, string> = {
  critical: "bg-red-400",
  warning: "bg-amber-400",
  suggestion: "bg-sky-400",
  optimization: "bg-emerald-400",
};

const MARK_BORDER: Record<Severity, string> = {
  critical: "border-l-red-500",
  warning: "border-l-amber-400",
  suggestion: "border-l-sky-400",
  optimization: "border-l-emerald-400",
};

function topSeverity(list: Finding[]): Severity {
  return SEVERITY_ORDER.find((s) => list.some((f) => f.severity === s)) ?? "suggestion";
}

export default function DiffViewer({
  files,
  findings,
  focus,
}: {
  files: PrFile[];
  findings: Finding[];
  focus: DiffFocus | null;
}) {
  const [selected, setSelected] = useState(files[0]?.filename ?? "");
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLTableRowElement | null>(null);
  const handledKey = useRef<number | null>(null);

  useEffect(() => {
    if (!focus) return;
    setSelected(focus.file);
    setActiveLine(focus.line);
  }, [focus]);

  const file = files.find((f) => f.filename === selected) ?? files[0];
  const rows = useMemo(() => (file?.patch ? parsePatch(file.patch) : []), [file]);

  const findingsByLine = useMemo(() => {
    const map = new Map<number, Finding[]>();
    for (const f of findings) {
      if (f.file !== file?.filename || f.line === null) continue;
      map.set(f.line, [...(map.get(f.line) ?? []), f]);
    }
    return map;
  }, [findings, file]);

  useEffect(() => {
    if (!focus || handledKey.current === focus.key) return;
    if (file?.filename !== focus.file) return;
    const el = activeRef.current;
    const container = containerRef.current;
    if (el && container) {
      handledKey.current = focus.key;
      container.scrollTo({
        top: Math.max(0, el.offsetTop - container.clientHeight / 2),
        behavior: "smooth",
      });
    }
  }, [focus, file, activeLine, rows]);

  if (!file) return null;

  return (
    <div className="grid overflow-hidden rounded-xl border border-white/10 md:grid-cols-[240px_1fr]">
      <aside className="border-b border-white/10 bg-black/20 md:border-b-0 md:border-r">
        <p className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Changed files ({files.length})
        </p>
        <ul>
          {files.map((f) => {
            const count = findings.filter((x) => x.file === f.filename).length;
            const isSelected = f.filename === file.filename;
            return (
              <li key={f.filename}>
                <button
                  onClick={() => {
                    setSelected(f.filename);
                    setActiveLine(null);
                  }}
                  className={`w-full px-4 py-2.5 text-left transition ${
                    isSelected ? "bg-indigo-500/15" : "hover:bg-white/5"
                  }`}
                >
                  <span className="block break-all font-mono text-xs text-slate-200">
                    {f.filename}
                  </span>
                  <span className="mt-1 flex items-center gap-2 text-[11px]">
                    <span className="text-emerald-400">+{f.additions}</span>
                    <span className="text-red-400">-{f.deletions}</span>
                    {count > 0 && (
                      <span className="rounded bg-white/10 px-1.5 text-slate-300">
                        {count} finding{count > 1 ? "s" : ""}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <div ref={containerRef} className="max-h-[520px] min-w-0 overflow-auto bg-black/30">
        {!file.patch ? (
          <p className="p-6 text-sm text-slate-500">
            No diff available for this file (it may be binary or very large).
          </p>
        ) : (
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
                    ? findingsByLine.get(row.newLine) ?? []
                    : [];
                const flagged = here.length > 0;
                const sev = flagged ? topSeverity(here) : null;
                const isActive =
                  activeLine !== null && row.type !== "del" && row.newLine === activeLine;

                const tone =
                  row.type === "add"
                    ? "bg-emerald-500/10 text-emerald-100"
                    : row.type === "del"
                      ? "bg-red-500/10 text-red-100"
                      : "text-slate-300";

                return (
                  <Fragment key={i}>
                    <tr
                      ref={isActive ? activeRef : undefined}
                      className={`${tone} ${isActive ? "bg-indigo-500/25 ring-1 ring-inset ring-indigo-400" : ""}`}
                    >
                      <td
                        className={`w-12 select-none border-l-2 px-2 text-right text-slate-600 ${
                          sev ? MARK_BORDER[sev] : "border-l-transparent"
                        }`}
                      >
                        {row.oldLine ?? ""}
                      </td>
                      <td className="w-12 select-none px-2 text-right text-slate-600">
                        {row.newLine ?? ""}
                      </td>
                      <td className="w-6 select-none text-center">
                        {sev ? (
                          <span className={`inline-block h-2 w-2 rounded-full ${DOT[sev]}`} />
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

                    {flagged && (
                      <tr className="bg-black/40">
                        <td colSpan={3} />
                        <td className="py-1.5 pr-4">
                          <div className="flex flex-wrap gap-2 font-sans">
                            {here.map((f) => (
                              <span
                                key={f.id}
                                className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-slate-200"
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${DOT[f.severity]}`} />
                                {f.title}
                              </span>
                            ))}
                          </div>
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
    </div>
  );
}