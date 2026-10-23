export interface PrFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patch?: string | null;
}

export type DiffRowType = "hunk" | "add" | "del" | "context";

export interface DiffRow {
  type: DiffRowType;
  oldLine: number | null;
  newLine: number | null;
  text: string;
}

// Turns GitHub's unified diff text into rows with old/new line numbers.
export function parsePatch(patch: string): DiffRow[] {
  const rows: DiffRow[] = [];
  let oldLine = 0;
  let newLine = 0;

  for (const raw of patch.split(/\r?\n/)) {
    if (raw === "") continue;

    if (raw.startsWith("@@")) {
      const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
      if (match) {
        oldLine = Number(match[1]);
        newLine = Number(match[2]);
      }
      rows.push({ type: "hunk", oldLine: null, newLine: null, text: raw });
    } else if (raw.startsWith("\\")) {
      continue; // "\ No newline at end of file"
    } else if (raw.startsWith("+")) {
      rows.push({ type: "add", oldLine: null, newLine, text: raw.slice(1) });
      newLine += 1;
    } else if (raw.startsWith("-")) {
      rows.push({ type: "del", oldLine, newLine: null, text: raw.slice(1) });
      oldLine += 1;
    } else {
      rows.push({ type: "context", oldLine, newLine, text: raw.slice(1) });
      oldLine += 1;
      newLine += 1;
    }
  }

  return rows;
}