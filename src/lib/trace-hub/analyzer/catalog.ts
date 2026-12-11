import type { FindingCategory, Severity } from "../types";
import { PATTERN_RULES } from "./rules/patterns";

/**
 * The rule catalog, so the hub can show what it checks before it has anything to
 * report. The text rules come from the pattern table; the rest are declared here
 * alongside the code that raises them, and a test asserts that every finding's
 * rule id appears in this list.
 */
export interface RuleMeta {
  id: string;
  category: FindingCategory;
  severity: Severity;
  title: string;
  /** Platform the rule applies to; absent means both. */
  platform?: "O11" | "ODC";
}

const MODEL_RULES: RuleMeta[] = [
  /* architecture — the Architecture Canvas, which is OutSystems 11 only */
  { id: "ARCH001", category: "Architecture", severity: "High", title: "Reference points up the layer stack", platform: "O11" },
  { id: "ARCH002", category: "Architecture", severity: "Critical", title: "Module reference cycle" },
  { id: "ARCH003", category: "Architecture", severity: "Medium", title: "End-user module reads a core entity directly", platform: "O11" },
  { id: "ARCH004", category: "Architecture", severity: "Low", title: "Module layer cannot be determined", platform: "O11" },
  { id: "ARCH005", category: "Architecture", severity: "Critical", title: "Reference crosses O11 and ODC" },
  { id: "ARCH006", category: "Architecture", severity: "High", title: "Public entity is writable by consumers" },
  { id: "ARCH007", category: "Architecture", severity: "Medium", title: "Entities declared outside the core layer", platform: "O11" },
  { id: "ARCH008", category: "Architecture", severity: "Medium", title: "Module holds too many elements" },
  { id: "ARCH009", category: "Architecture", severity: "Low", title: "Module has no consumers and no screens" },
  { id: "ARCH010", category: "Architecture", severity: "Medium", title: "Screens in a service-layer module", platform: "O11" },
  { id: "ARCH012", category: "Architecture", severity: "Low", title: "Same action name implemented in several modules" },
  { id: "ARCH013", category: "Architecture", severity: "High", title: "Foundation module depends on business logic", platform: "O11" },
  { id: "ARCH014", category: "Architecture", severity: "Low", title: "One action orchestrates many modules" },
  { id: "ARCH015", category: "Architecture", severity: "High", title: "Entity declared in more than one module" },

  /* architecture — ODC's own model: apps stay loose, libraries are the strong dependency */
  { id: "ODC001", category: "Architecture", severity: "High", title: "An app consumes another app's elements", platform: "ODC" },
  { id: "ODC002", category: "Architecture", severity: "Critical", title: "A library depends on an app", platform: "ODC" },
  { id: "ODC003", category: "Architecture", severity: "Medium", title: "Several apps share a library's data model", platform: "ODC" },
  { id: "ODC004", category: "Architecture", severity: "Medium", title: "An app with no screens is consumed as a library", platform: "ODC" },
  { id: "ODC005", category: "Architecture", severity: "High", title: "A mobile library is consumed by something that is not a mobile app", platform: "ODC" },

  /* logic */
  { id: "LOG001", category: "Logic", severity: "High", title: "Query inside a loop" },
  { id: "LOG002", category: "Logic", severity: "High", title: "Aggregate with no Max. Records" },
  { id: "LOG003", category: "Logic", severity: "High", title: "No exception handler around a call that can fail" },
  { id: "LOG004", category: "Logic", severity: "Medium", title: "Module has no global exception handler" },
  { id: "LOG005", category: "Logic", severity: "High", title: "Timer writes without committing" },
  { id: "LOG006", category: "Logic", severity: "Low", title: "Flow is very long" },
  { id: "LOG007", category: "Logic", severity: "Low", title: "Too many decisions in one action" },
  { id: "LOG008", category: "Logic", severity: "Medium", title: "Flow node is a dead end" },
  { id: "LOG009", category: "Logic", severity: "Medium", title: "Flow node is unreachable" },
  { id: "LOG010", category: "Logic", severity: "Low", title: "No Start node in the extracted flow" },
  { id: "LOG011", category: "Logic", severity: "Low", title: "Public action has no callers" },
  { id: "LOG012", category: "Logic", severity: "Medium", title: "Client-side action writes data" },
  { id: "LOG013", category: "Logic", severity: "Low", title: "Action takes too many input parameters" },
  { id: "LOG014", category: "Logic", severity: "Low", title: "Action has no logic" },
  { id: "LOG015", category: "Logic", severity: "Medium", title: "Aggregate joins many sources" },
  { id: "LOG016", category: "Logic", severity: "Medium", title: "Timer has no timeout" },
  { id: "LOG017", category: "Logic", severity: "Low", title: "The same fetch runs twice in one action" },

  /* SQL and CSS checks that read the model rather than the text */
  { id: "SQL001", category: "SQL", severity: "Critical", title: "Expand Inline parameter is injectable" },
  { id: "SQL007", category: "SQL", severity: "Medium", title: "SQL node has no Max. Records" },
  { id: "CSS007", category: "CSS", severity: "Medium", title: "Inline style on a widget" },
  { id: "JS008", category: "JavaScript", severity: "High", title: "Network call with no failure path" },
  { id: "JS009", category: "JavaScript", severity: "Medium", title: "Interval is never cleared" },

  /* security */
  { id: "SEC001", category: "Security", severity: "High", title: "Screen reachable without signing in" },
  { id: "SEC002", category: "Security", severity: "Critical", title: "Anonymous screen writes data" },
  { id: "SEC003", category: "Security", severity: "Critical", title: "Exposed endpoint without authentication" },
  { id: "SEC004", category: "Security", severity: "Critical", title: "Credential in a setting, in clear text" },
  { id: "SEC005", category: "Security", severity: "Critical", title: "Delete with no role check on any path" },
  { id: "SEC006", category: "Security", severity: "Medium", title: "Personal data rendered on a screen" },
  { id: "SEC007", category: "Security", severity: "High", title: "Entity with personal data is publicly writable" },
  { id: "SEC008", category: "Security", severity: "Medium", title: "Role is never checked" },
  { id: "SEC010", category: "Security", severity: "High", title: "Setting value looks like a credential" },
  { id: "SEC011", category: "Security", severity: "Medium", title: "Public action writes with no role check" },
  { id: "SEC012", category: "Security", severity: "Medium", title: "Integration timeout set to zero" },

  /* what I missed */
  { id: "MISS001", category: "WhatIMissed", severity: "Medium", title: "List screen has no empty state" },
  { id: "MISS002", category: "WhatIMissed", severity: "Low", title: "List screen has no loading state" },
  { id: "MISS003", category: "WhatIMissed", severity: "Medium", title: "Screen does not handle a failed fetch" },
  { id: "MISS004", category: "WhatIMissed", severity: "Low", title: "Public action has no description" },
  { id: "MISS005", category: "WhatIMissed", severity: "Low", title: "Text attribute has no length" },
  { id: "MISS006", category: "WhatIMissed", severity: "Low", title: "Text attribute is very wide" },
  { id: "MISS007", category: "WhatIMissed", severity: "High", title: "Foreign key has no index" },
  { id: "MISS008", category: "WhatIMissed", severity: "High", title: "Large entity has no index" },
  { id: "MISS009", category: "WhatIMissed", severity: "Medium", title: "Input is not mandatory but the attribute is" },
  { id: "MISS010", category: "WhatIMissed", severity: "Low", title: "Entity records no audit trail" },
  { id: "MISS011", category: "WhatIMissed", severity: "Medium", title: "Entity has no unique business key" },
  { id: "MISS012", category: "WhatIMissed", severity: "Low", title: "Setting has no default value" },
  { id: "MISS013", category: "WhatIMissed", severity: "Medium", title: "Screen aggregate fetches everything" },
  { id: "MISS014", category: "WhatIMissed", severity: "Low", title: "Public entity has no description" },

  /* extraction honesty */
  { id: "EXT001", category: "Extraction", severity: "Medium", title: "Part of a module could not be read" },
  { id: "EXT002", category: "Extraction", severity: "Low", title: "Code fragment was not readable" },
  { id: "EXT003", category: "Extraction", severity: "High", title: "Module read from .oml with no readable flows" },
  { id: "EXT004", category: "Extraction", severity: "Medium", title: "Referenced module is not in the cache" },
  { id: "EXT005", category: "Extraction", severity: "Low", title: "Call target is not in the model" },
];

export const RULE_CATALOG: RuleMeta[] = [
  ...MODEL_RULES,
  ...PATTERN_RULES.map((r) => ({
    id: r.id,
    category: r.category,
    severity: r.severity,
    title: r.title,
    platform: r.platform,
  })),
].sort((a, b) => a.id.localeCompare(b.id));

export const RULE_BY_ID = new Map(RULE_CATALOG.map((r) => [r.id, r]));

export function rulesByCategory(): { category: FindingCategory; rules: RuleMeta[] }[] {
  const order: FindingCategory[] = [
    "Architecture",
    "Logic",
    "SQL",
    "CSS",
    "JavaScript",
    "Security",
    "WhatIMissed",
    "Extraction",
  ];
  return order.map((category) => ({
    category,
    rules: RULE_CATALOG.filter((r) => r.category === category),
  }));
}
