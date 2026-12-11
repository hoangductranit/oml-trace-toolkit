import crypto from "node:crypto";
import type { Finding } from "../types";

export type FindingInput = Omit<Finding, "id">;

/**
 * The id is a hash of what the finding is about, not of when it ran, so the same
 * defect keeps the same id across syncs and a user can dismiss or track one.
 */
export function makeFinding(input: FindingInput): Finding {
  const signature = [
    input.ruleId,
    input.module,
    input.element ?? "",
    input.node ?? "",
    input.line ?? "",
    input.title,
  ].join("|");
  const id = crypto.createHash("sha1").update(signature).digest("hex").slice(0, 12);
  return { id, ...input };
}

export function sortFindings(findings: Finding[]): Finding[] {
  const rank = { Critical: 0, High: 1, Medium: 2, Low: 3 } as const;
  return [...findings].sort(
    (a, b) =>
      rank[a.severity] - rank[b.severity] ||
      a.module.localeCompare(b.module) ||
      (a.element ?? "").localeCompare(b.element ?? "") ||
      (a.line ?? 0) - (b.line ?? 0) ||
      a.ruleId.localeCompare(b.ruleId),
  );
}

/** Line number (1-based) of an offset inside a block of code. */
export function lineOfOffset(code: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < code.length; i++) {
    if (code[i] === "\n") line++;
  }
  return line;
}

/** The matched line, trimmed, so a finding can quote evidence without the file. */
export function snippetAt(code: string, offset: number, max = 160): string {
  const start = code.lastIndexOf("\n", offset) + 1;
  const endRaw = code.indexOf("\n", offset);
  const end = endRaw === -1 ? code.length : endRaw;
  const text = code.slice(start, end).trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
