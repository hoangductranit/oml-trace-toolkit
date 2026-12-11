export type Severity = "Critical" | "High" | "Medium" | "Low";
export type Category =
  | "Architecture"
  | "Logic"
  | "SQL"
  | "CSS"
  | "JavaScript"
  | "Security"
  | "WhatIMissed"
  | "Extraction";

export const CATEGORIES: Category[] = [
  "Architecture",
  "Logic",
  "SQL",
  "CSS",
  "JavaScript",
  "Security",
  "WhatIMissed",
  "Extraction",
];

export const SEVERITIES: Severity[] = ["Critical", "High", "Medium", "Low"];

export const CATEGORY_LABEL: Record<Category, string> = {
  Architecture: "Architecture",
  Logic: "Logic",
  SQL: "SQL",
  CSS: "CSS",
  JavaScript: "JavaScript",
  Security: "Security",
  WhatIMissed: "What I missed",
  Extraction: "Extraction gaps",
};

export const SEVERITY_CLASS: Record<Severity, string> = {
  Critical: "bg-red-600/15 text-red-700 ring-red-600/30 dark:text-red-300",
  High: "bg-orange-500/15 text-orange-700 ring-orange-500/30 dark:text-orange-300",
  Medium: "bg-amber-400/15 text-amber-700 ring-amber-400/30 dark:text-amber-300",
  Low: "bg-sky-500/15 text-sky-700 ring-sky-500/30 dark:text-sky-300",
};

export const SEVERITY_FILL: Record<Severity, string> = {
  Critical: "bg-red-600",
  High: "bg-orange-500",
  Medium: "bg-amber-400",
  Low: "bg-sky-500",
};

export const LAYER_CLASS: Record<string, string> = {
  EndUser: "bg-violet-500/15 text-violet-700 ring-violet-500/30 dark:text-violet-300",
  Orchestration: "bg-blue-500/15 text-blue-700 ring-blue-500/30 dark:text-blue-300",
  Core: "bg-emerald-500/15 text-emerald-700 ring-emerald-500/30 dark:text-emerald-300",
  Foundation: "bg-amber-500/15 text-amber-700 ring-amber-500/30 dark:text-amber-300",
  Library: "bg-zinc-500/15 text-zinc-700 ring-zinc-500/30 dark:text-zinc-300",
  App: "bg-sky-500/15 text-sky-700 ring-sky-500/30 dark:text-sky-300",
  Theme: "bg-pink-500/15 text-pink-700 ring-pink-500/30 dark:text-pink-300",
  Unknown: "bg-zinc-500/10 text-zinc-600 ring-zinc-500/20 dark:text-zinc-400",
};

export interface Finding {
  id: string;
  ruleId: string;
  category: Category;
  severity: Severity;
  title: string;
  detail: string;
  remediation: string;
  module: string;
  element?: string;
  node?: string;
  line?: number;
  snippet?: string;
  evidence?: string[];
  confidence?: "certain" | "likely" | "assumption";
}

export interface Overview {
  empty?: boolean;
  portfolio?: {
    id: string;
    name: string;
    platform?: string;
    host?: string;
    stage?: string;
    syncedAt?: string;
    moduleCount?: number;
  };
  counts?: Record<string, number>;
  platforms?: { platform: string; modules: number }[];
  findingsBySeverity?: { severity: Severity; count: number }[];
  findingsByCategory?: { category: Category; count: number }[];
  extractionGaps?: number;
  lastSync?: { op: string; at: string; modules?: number; rawMcpEstimate?: number };
  tokens?: {
    aiTokensUsed: number;
    rawMcpEstimate: number;
    savedTokens: number;
    contextWindowShare: number;
  };
  portfolios?: { id: string; name: string; moduleCount?: number }[];
  gaps?: { module: string; area: string; reason: string; remedy?: string }[];
  sources?: {
    moduleName: string;
    revision?: number;
    sourceKind?: string;
    syncedAt?: string;
    digest?: string;
  }[];
}

/** Turns one of the overview's `{ key, count }` rows into a lookup. */
export function countsBy<K extends string>(
  rows: { count: number }[] | undefined,
  key: string,
): Record<K, number> {
  const out = {} as Record<K, number>;
  for (const row of rows ?? []) {
    out[(row as unknown as Record<string, K>)[key]] = row.count;
  }
  return out;
}

export class ApiError extends Error {
  hint?: string;
  constructor(message: string, hint?: string) {
    super(message);
    this.hint = hint;
  }
}

async function unwrap<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as { error?: string; hint?: string };
  if (!response.ok) throw new ApiError(body.error ?? `Request failed (${response.status})`, body.hint);
  return body as T;
}

export async function getJson<T>(path: string): Promise<T> {
  return unwrap<T>(await fetch(path, { cache: "no-store" }));
}

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  return unwrap<T>(
    await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

export async function postForm<T>(path: string, form: FormData): Promise<T> {
  return unwrap<T>(await fetch(path, { method: "POST", body: form }));
}

export function num(value: number | undefined): string {
  return (value ?? 0).toLocaleString("en-US");
}

export function qualified(module: string, element?: string, node?: string): string {
  const base = element ? `${module}.${element}` : module;
  return node ? `${base} / ${node}` : base;
}
