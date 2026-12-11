import type { FindingCategory, SymptomClass } from "../types";

/**
 * Turns a bug report written in prose into something the engine can act on.
 *
 * This is a vocabulary, not a model. It is the part of the investigator that the
 * user can read and correct, which matters more here than cleverness: if the
 * classification is wrong, the report says which words drove it.
 */
interface SymptomVocabulary {
  symptom: SymptomClass;
  /** Categories of finding that explain this kind of symptom. */
  categories: FindingCategory[];
  /** Rules that are a direct explanation, scored above a category match. */
  prime: string[];
  phrases: string[];
}

export const SYMPTOM_VOCABULARY: SymptomVocabulary[] = [
  {
    symptom: "Performance",
    categories: ["Logic", "SQL", "Architecture"],
    prime: ["LOG001", "LOG002", "SQL004", "SQL007", "SQL003", "MISS007", "MISS008", "LOG015", "MISS013"],
    phrases: [
      "slow", "slowly", "slower", "performance", "latency", "lag", "laggy", "hang", "hangs",
      "hanging", "freeze", "frozen", "timeout", "timed out", "times out", "spinner",
      "loading forever", "never loads", "takes ages", "takes minutes", "cpu", "memory",
      "degrade", "degraded", "unresponsive", "stuck loading", "slow query", "long time",
      "seconds", "minutes", "waiting", "forever", "load time", "takes too long",
    ],
  },
  {
    symptom: "Security",
    categories: ["Security", "JavaScript", "SQL"],
    prime: ["SEC001", "SEC002", "SEC003", "SEC004", "SEC005", "SEC006", "SEC007", "SQL001", "SQL002", "JS001", "JS002", "JS003"],
    phrases: [
      "unauthorized", "unauthorised", "not authorized", "permission", "permissions", "role",
      "anonymous", "without login", "not logged in", "access", "leak", "leaked", "exposed",
      "exposes", "token", "password", "secret", "api key", "hacked", "injection", "xss",
      "cross-site", "bypass", "can see", "should not see", "shouldn't see", "other user",
      "another user", "privacy", "gdpr", "personal data", "pii",
    ],
  },
  {
    symptom: "DataCorrectness",
    categories: ["Logic", "WhatIMissed", "SQL"],
    prime: ["LOG012", "LOG017", "LOG009", "MISS011", "MISS007", "SQL006", "SQL016", "MISS010"],
    phrases: [
      "wrong", "incorrect", "mismatch", "does not match", "duplicate", "duplicated",
      "duplicates", "missing", "disappeared", "disappears", "not saved", "did not save",
      "not updated", "overwritten", "stale", "out of date", "empty list", "blank", "no rows",
      "zero", "null", "double", "twice", "inconsistent", "lost data", "reverted",
    ],
  },
  {
    symptom: "Database",
    categories: ["SQL", "WhatIMissed", "Logic"],
    prime: ["SQL001", "SQL005", "SQL008", "SQL013", "MISS007", "MISS008", "LOG005", "MISS006"],
    phrases: [
      "deadlock", "lock", "locked", "constraint", "foreign key", "fk", "index", "query",
      "sql", "table", "rollback", "rolled back", "transaction", "commit", "database",
      "db error", "duplicate key", "unique", "integrity", "cascade", "delete rule",
    ],
  },
  {
    symptom: "Css",
    categories: ["CSS"],
    prime: ["CSS001", "CSS003", "CSS005", "CSS007", "CSS010", "CSS011"],
    phrases: [
      "layout", "alignment", "aligned", "misaligned", "overlap", "overlapping", "style",
      "styles", "styling", "css", "theme", "font", "colour", "color", "dark mode", "rtl",
      "right to left", "responsive", "mobile view", "on my phone", "scroll", "scrolling",
      "cut off", "cuts off", "overflow", "too wide", "off screen", "looks broken", "spacing",
    ],
  },
  {
    symptom: "JavaScript",
    categories: ["JavaScript"],
    prime: ["JS001", "JS002", "JS005", "JS007", "JS008", "JS009", "JS013"],
    phrases: [
      "javascript", "js error", "script error", "console", "undefined is not",
      "cannot read property", "cannot read properties", "is not a function", "nan",
      "click does nothing", "button does nothing", "widget does not", "browser console",
      "devtools", "uncaught",
    ],
  },
  {
    symptom: "Integration",
    categories: ["Logic", "Security", "Architecture"],
    prime: ["LOG003", "SEC003", "SEC012", "ARCH005", "EXT004"],
    phrases: [
      "rest", "api", "integration", "endpoint", "webhook", "soap", "third party",
      "third-party", "external", "401", "403", "404", "429", "500", "502", "503", "504",
      "certificate", "ssl", "handshake", "bad gateway", "upstream", "connector", "sync",
    ],
  },
  {
    symptom: "Crash",
    categories: ["Logic", "JavaScript", "SQL", "Extraction"],
    prime: ["LOG003", "LOG004", "LOG008", "LOG009", "JS008", "SQL005"],
    phrases: [
      "crash", "crashes", "crashed", "error screen", "exception", "stack trace",
      "something went wrong", "unexpected error", "white screen", "blank page",
      "500 error", "server error", "fails", "failed", "failure", "breaks", "broken",
    ],
  },
];

export interface Classification {
  symptomClasses: SymptomClass[];
  categories: FindingCategory[];
  primeRules: Set<string>;
  /** Rule id to the best-ranked symptom it explains; rank 0 is the main symptom. */
  primeRank: Map<string, { symptom: SymptomClass; rank: number }>;
  /** Category to the best-ranked symptom it belongs to. */
  categoryRank: Map<FindingCategory, { symptom: SymptomClass; rank: number }>;
  /** The phrases that drove the classification, so the report can show its reasoning. */
  matchedPhrases: { symptom: SymptomClass; phrase: string }[];
}

export function classify(issue: string): Classification {
  const text = ` ${issue.toLowerCase().replace(/\s+/g, " ")} `;
  const matchedPhrases: { symptom: SymptomClass; phrase: string }[] = [];
  const scores = new Map<SymptomClass, number>();

  for (const entry of SYMPTOM_VOCABULARY) {
    for (const phrase of entry.phrases) {
      const needle = phrase.includes(" ") ? phrase : `\\b${phrase}\\b`;
      if (!new RegExp(needle).test(text)) continue;
      matchedPhrases.push({ symptom: entry.symptom, phrase });
      // A longer phrase is a more specific signal than a single word.
      scores.set(entry.symptom, (scores.get(entry.symptom) ?? 0) + (phrase.includes(" ") ? 3 : 2));
    }
  }

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  // A symptom matched by one stray word should not compete with the main one.
  const top = ranked[0]?.[1] ?? 0;
  const symptomClasses: SymptomClass[] =
    ranked.length > 0
      ? ranked
          .filter(([, score]) => score * 2 >= top)
          .slice(0, 3)
          .map(([symptom]) => symptom)
      : ["Unknown"];

  const primeRank = new Map<string, { symptom: SymptomClass; rank: number }>();
  const categoryRank = new Map<FindingCategory, { symptom: SymptomClass; rank: number }>();

  symptomClasses.forEach((symptom, rank) => {
    const entry = SYMPTOM_VOCABULARY.find((v) => v.symptom === symptom);
    if (!entry) return;
    for (const rule of entry.prime) {
      if (!primeRank.has(rule)) primeRank.set(rule, { symptom, rank });
    }
    for (const category of entry.categories) {
      if (!categoryRank.has(category)) categoryRank.set(category, { symptom, rank });
    }
  });

  const allCategories: FindingCategory[] = [
    "Architecture",
    "Logic",
    "SQL",
    "CSS",
    "JavaScript",
    "Security",
    "WhatIMissed",
    "Extraction",
  ];
  if (categoryRank.size === 0) {
    for (const category of allCategories) categoryRank.set(category, { symptom: "Unknown", rank: 0 });
  }

  return {
    symptomClasses,
    categories: [...categoryRank.keys()],
    primeRules: new Set(primeRank.keys()),
    primeRank,
    categoryRank,
    matchedPhrases,
  };
}

/** Words that carry no signal when matching an issue against element names. */
const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "when", "from", "into", "they", "them", "then",
  "there", "their", "have", "has", "had", "was", "were", "been", "being", "are", "but", "not",
  "all", "any", "can", "cannot", "does", "did", "doing", "get", "gets", "got", "how", "its",
  "it's", "just", "like", "make", "makes", "more", "most", "much", "only", "other", "our",
  "out", "over", "page", "per", "see", "seems", "should", "some", "such", "than", "too",
  "very", "what", "which", "who", "why", "will", "would", "you", "your", "about", "after",
  "again", "also", "before", "because", "every", "issue", "issues", "problem", "bug",
  "users", "user", "screen", "screens", "app", "application", "module", "modules", "says",
]);

export interface Keyword {
  term: string;
  /** Identifiers and quoted text matter more than a bare word. */
  weight: number;
}

/**
 * Pulls the searchable terms out of the report: quoted text, identifiers in
 * CamelCase or dotted form, error codes, and the remaining content words.
 */
export function keywordsOf(issue: string): Keyword[] {
  const out = new Map<string, number>();
  const add = (term: string, weight: number) => {
    const key = term.trim();
    if (key.length < 3) return;
    out.set(key, Math.max(out.get(key) ?? 0, weight));
  };

  for (const match of issue.matchAll(/"([^"]{3,80})"|'([^']{3,80})'/g)) {
    add(match[1] ?? match[2] ?? "", 5);
  }
  for (const match of issue.matchAll(/\b([A-Z][a-z0-9]+(?:[A-Z][a-z0-9]+)+)\b/g)) {
    add(match[1], 4);
  }
  for (const match of issue.matchAll(/\b(\w+(?:_\w+)+)\b/g)) {
    add(match[1], 4);
  }
  for (const match of issue.matchAll(/\b(\w+\.\w+)\b/g)) {
    add(match[1], 4);
  }
  for (const match of issue.matchAll(/\b(OS-[A-Z]+-\d+|\d{3})\b/g)) {
    add(match[1], 3);
  }
  for (const word of issue.toLowerCase().match(/[a-z][a-z0-9]{2,}/g) ?? []) {
    if (STOP_WORDS.has(word)) continue;
    add(word, 1);
  }

  return [...out.entries()]
    .map(([term, weight]) => ({ term, weight }))
    .sort((a, b) => b.weight - a.weight || a.term.localeCompare(b.term));
}
