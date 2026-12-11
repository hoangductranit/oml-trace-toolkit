import type { CodeLang, FindingCategory, Severity } from "../../types";

/**
 * The text rules.
 *
 * Every SQL statement, stylesheet and script the hub extracted is matched against
 * this table. Each entry is a plain regular expression, which is what keeps the
 * audit deterministic and free: the same module always produces the same
 * findings, on a laptop, with no model call.
 */
export interface PatternRule {
  id: string;
  lang: CodeLang;
  category: FindingCategory;
  severity: Severity;
  title: string;
  pattern: RegExp;
  detail: string;
  remediation: string;
  /** Limits the rule to one platform when the platforms differ. */
  platform?: "O11" | "ODC";
  /** Report at most this many hits per fragment, so one bad file cannot flood. */
  maxPerFragment?: number;
}

export const PATTERN_RULES: PatternRule[] = [
  /* --------------------------------------------------------------- SQL ---- */
  {
    id: "SQL002",
    lang: "sql",
    category: "SQL",
    severity: "Critical",
    title: "Parameter concatenated into the statement",
    pattern: /'[^']*'\s*(?:\+|\|\|)\s*@\w+|@\w+\s*(?:\+|\|\|)\s*'/g,
    detail:
      "A query parameter is concatenated into the SQL text instead of being bound, so the value is parsed as SQL.",
    remediation:
      "Bind the value as a parameter (@Param used directly in the predicate). For a LIKE, build the wildcards in the parameter value, not in the statement.",
  },
  {
    id: "SQL003",
    lang: "sql",
    category: "SQL",
    severity: "Medium",
    title: "SELECT * returns every column",
    pattern: /select\s+\*\s+from/gi,
    detail:
      "The query fetches all columns, which moves more data than the screen needs and breaks when an attribute is added.",
    remediation: "List the attributes the caller actually reads.",
  },
  {
    id: "SQL004",
    lang: "sql",
    category: "SQL",
    severity: "High",
    title: "LIKE with a leading wildcard",
    pattern: /like\s*(?:'%|\s*'%|@?\w*\s*\+\s*'%')/gi,
    detail:
      "A pattern that starts with % cannot use an index, so the database scans the whole table.",
    remediation:
      "Anchor the search (LIKE 'term%'), or move free-text search to a dedicated search column or full-text index.",
  },
  {
    id: "SQL005",
    lang: "sql",
    category: "SQL",
    severity: "Critical",
    title: "UPDATE or DELETE with no WHERE",
    pattern: /\b(?:update|delete\s+from)\b(?:(?!\bwhere\b)[\s\S])*$/gi,
    detail: "The statement has no WHERE clause, so it affects every row in the table.",
    remediation: "Add a WHERE clause, or state in the action's description why the whole table is meant to change.",
    maxPerFragment: 1,
  },
  {
    id: "SQL006",
    lang: "sql",
    category: "SQL",
    severity: "Medium",
    title: "Implicit join in the FROM clause",
    pattern: /from\s+\{?\w+\}?\s*(?:\[\w+\]\s*)?,\s*\{?\w+\}?/gi,
    detail:
      "Tables are joined by listing them in FROM and filtering in WHERE, which hides the join condition and risks a cross join.",
    remediation: "Write the join explicitly with INNER JOIN / LEFT JOIN and an ON clause.",
  },
  {
    id: "SQL008",
    lang: "sql",
    category: "SQL",
    severity: "High",
    title: "SQL Server syntax in an ODC query",
    pattern: /\b(?:getdate\s*\(\s*\)|isnull\s*\(|len\s*\(|select\s+top\s+\d+|nolock|datediff\s*\(|convert\s*\()/gi,
    detail:
      "ODC runs on Aurora PostgreSQL. This is T-SQL, so the query fails or behaves differently there.",
    remediation:
      "Use the PostgreSQL equivalents: CURRENT_TIMESTAMP (or NOW()) for GETDATE, COALESCE for ISNULL, LENGTH for LEN, LIMIT for TOP, and CAST for CONVERT. There is no NOLOCK hint.",
    platform: "ODC",
  },
  {
    id: "SQL009",
    lang: "sql",
    category: "SQL",
    severity: "Medium",
    title: "Function applied to a filtered column",
    pattern: /(?:where|and|or)\s+(?:upper|lower|trim|cast|convert|substring)\s*\(\s*\{?\w+\}?/gi,
    detail:
      "Wrapping the column in a function stops the index on that column being used, so the filter scans.",
    remediation:
      "Compare the raw column, or store a normalised copy of the value. On ODC, a CIAI collation column or an expression index does the same job without the scan.",
  },
  {
    id: "SQL010",
    lang: "sql",
    category: "SQL",
    severity: "High",
    title: "Physical table name instead of the entity placeholder",
    pattern: /\b(?:from|join|update|into)\s+(?:dbo\.|ossys_|OSUSR_)\w+/gi,
    detail:
      "The query names a database object directly, so the platform cannot rewrite it per environment and the reference is invisible to impact analysis.",
    remediation: "Reference the entity with the {Entity}.[Attribute] syntax.",
  },
  {
    id: "SQL011",
    lang: "sql",
    category: "SQL",
    severity: "Medium",
    title: "NOLOCK hint allows dirty reads",
    pattern: /with\s*\(\s*nolock\s*\)/gi,
    detail:
      "NOLOCK reads uncommitted rows, so the query can return data that is rolled back a moment later.",
    remediation:
      "Remove the hint and fix the contention instead (narrower transactions, the right indexes, or a read replica).",
    platform: "O11",
  },
  {
    id: "SQL013",
    lang: "sql",
    category: "SQL",
    severity: "Critical",
    title: "Schema change inside an Advanced Query",
    pattern: /\b(?:create|drop|alter|truncate)\s+(?:table|index|view|sequence)\b/gi,
    detail:
      "The query changes the database schema at runtime, which the platform does not track and a deployment will not reproduce.",
    remediation:
      "Model the change as an entity or index in the module, or run it as a one-off database script that the DBA owns.",
  },
  {
    id: "SQL014",
    lang: "sql",
    category: "SQL",
    severity: "Medium",
    title: "Correlated subquery in the SELECT list",
    pattern: /select[^;]*?,\s*\(\s*select[\s\S]*?\bfrom\b/gi,
    detail: "A subquery in the SELECT list runs once per returned row.",
    remediation: "Rewrite it as a join or a grouped aggregate so the database evaluates it once.",
    maxPerFragment: 2,
  },
  {
    id: "SQL016",
    lang: "sql",
    category: "SQL",
    severity: "Low",
    title: "DISTINCT used to hide duplicate rows",
    pattern: /select\s+distinct/gi,
    detail:
      "DISTINCT usually means the join multiplies rows. It also forces a sort or hash over the whole result.",
    remediation: "Fix the join cardinality, or aggregate with GROUP BY on the keys you need.",
  },

  /* --------------------------------------------------------------- CSS ---- */
  {
    id: "CSS001",
    lang: "css",
    category: "CSS",
    severity: "Medium",
    title: "!important overrides the theme",
    pattern: /!\s*important/gi,
    detail:
      "The declaration wins over every theme rule, so the design system can no longer restyle this element and the next override has to shout louder.",
    remediation:
      "Raise specificity properly or restyle through the theme's variables instead of forcing the value.",
  },
  {
    id: "CSS002",
    lang: "css",
    category: "CSS",
    severity: "Medium",
    title: "Hard-coded colour instead of a design token",
    pattern: /:\s*(#[0-9a-f]{3,8}|rgba?\([^)]*\))\s*(?:!important)?\s*;/gi,
    detail:
      "A literal colour bypasses the theme's palette, so dark mode and a rebrand miss this rule.",
    remediation:
      "Use the OutSystems UI custom properties (var(--color-primary) and friends) or the theme's colour variables.",
    maxPerFragment: 6,
  },
  {
    id: "CSS003",
    lang: "css",
    category: "CSS",
    severity: "High",
    title: "Fixed pixel width breaks the responsive layout",
    pattern: /\bwidth\s*:\s*\d{3,}px/gi,
    detail: "A hard width does not shrink, so the layout overflows on a phone or a narrow split view.",
    remediation: "Use a percentage, max-width, or the grid's column classes.",
  },
  {
    id: "CSS004",
    lang: "css",
    category: "CSS",
    severity: "Low",
    title: "Font size in pixels",
    pattern: /font-size\s*:\s*\d+px/gi,
    detail: "A pixel font size ignores the user's browser text-size setting, which is an accessibility problem.",
    remediation: "Use rem, or the theme's typography variables.",
    maxPerFragment: 4,
  },
  {
    id: "CSS005",
    lang: "css",
    category: "CSS",
    severity: "Medium",
    title: "Styling by id",
    pattern: /^\s*#[A-Za-z][\w-]*\s*(?:,|\{|\s[>+~])/gm,
    detail:
      "An id selector is nearly impossible to override and the platform generates ids, so the rule breaks when the widget is renamed or reused.",
    remediation: "Give the widget a style class and target the class.",
  },
  {
    id: "CSS006",
    lang: "css",
    category: "CSS",
    severity: "Low",
    title: "Deep descendant selector",
    pattern: /^\s*(?:[.#]?[\w-]+\s*[>+~]?\s+){3,}[.#]?[\w-]+\s*\{/gm,
    detail:
      "The rule depends on three or more levels of markup, so it stops matching when the widget tree changes.",
    remediation: "Target a single class on the element you mean to style.",
  },
  {
    id: "CSS008",
    lang: "css",
    category: "CSS",
    severity: "Low",
    title: "Negative margin used for positioning",
    pattern: /margin(?:-\w+)?\s*:\s*-\d/gi,
    detail: "A negative margin pulls the element out of flow and usually breaks at another width.",
    remediation: "Fix the spacing with the container's padding or gap instead.",
  },
  {
    id: "CSS009",
    lang: "css",
    category: "CSS",
    severity: "Low",
    title: "Magic z-index",
    pattern: /z-index\s*:\s*(?:\d{3,}|9+)/gi,
    detail: "A large z-index competes with the platform's own layers (menus, dialogs, toasts).",
    remediation: "Use the theme's layering variables, or a value inside the documented range.",
  },
  {
    id: "CSS010",
    lang: "css",
    category: "CSS",
    severity: "Low",
    title: "Physical side property blocks right-to-left",
    pattern: /\b(?:margin|padding|border)-(?:left|right)\s*:/gi,
    detail:
      "A left or right property does not flip in a right-to-left language, so the layout mirrors incorrectly.",
    remediation: "Use the logical properties (margin-inline-start / -end) or the theme's RTL helpers.",
    maxPerFragment: 4,
  },
  {
    id: "CSS011",
    lang: "css",
    category: "CSS",
    severity: "High",
    title: "Overriding an OutSystems UI internal class",
    pattern: /^\s*\.(?:osui|ThemeGrid|ph-|layout|list|card|tabs|dropdown)[\w-]*\s*[,{>+~\s]/gim,
    detail:
      "The rule targets a class the design system owns, so the next OutSystems UI upgrade can change or remove it under you.",
    remediation:
      "Add your own class to the widget and style that, or use the pattern's documented extensibility hooks.",
  },

  /* -------------------------------------------------------- JavaScript ---- */
  {
    id: "JS001",
    lang: "javascript",
    category: "JavaScript",
    severity: "Critical",
    title: "eval or new Function executes data as code",
    pattern: /\b(?:eval\s*\(|new\s+Function\s*\()/g,
    detail:
      "Whatever reaches this call runs as script in the user's session, which turns any tainted value into code execution.",
    remediation:
      "Parse the value (JSON.parse) or branch on it explicitly. If a formatter has to be configurable, map a known name to a function you ship.",
  },
  {
    id: "JS002",
    lang: "javascript",
    category: "JavaScript",
    severity: "Critical",
    title: "Markup written straight into the DOM",
    pattern: /\.(?:innerHTML|outerHTML)\s*(?:\+)?=|document\.write\s*\(|insertAdjacentHTML\s*\(/g,
    detail:
      "Server or user data is inserted as HTML, so a value containing a tag becomes script (cross-site scripting).",
    remediation:
      "Set textContent, or render the value through a widget and let the platform escape it.",
  },
  {
    id: "JS003",
    lang: "javascript",
    category: "JavaScript",
    severity: "Critical",
    title: "Credential-looking literal in client script",
    pattern:
      /\b(?:api[_-]?key|apikey|secret|token|password|passwd|bearer)\b\s*[:=]\s*["'][^"']{8,}["']|["'](?:sk_live_|AKIA|ghp_|xox[baprs]-)[A-Za-z0-9_-]{8,}["']/gi,
    detail:
      "The value ships to every browser that opens the screen, so it is public the moment the screen is published.",
    remediation:
      "Keep the credential server side: call the integration from a server action, or read it from a secret and never return it to the client.",
  },
  {
    id: "JS004",
    lang: "javascript",
    category: "JavaScript",
    severity: "Low",
    title: "console logging left in the module",
    pattern: /console\.(?:log|debug|info|table)\s*\(/g,
    detail: "The log runs in production and can print data the user should not see in a shared console.",
    remediation: "Remove it, or route diagnostics through the platform's logging so it is controllable.",
    maxPerFragment: 3,
  },
  {
    id: "JS005",
    lang: "javascript",
    category: "JavaScript",
    severity: "Medium",
    title: "Direct DOM lookup instead of a widget reference",
    pattern: /document\.(?:getElementById|querySelector|querySelectorAll|getElementsBy\w+)\s*\(/g,
    detail:
      "The script depends on generated markup, so renaming a widget or changing a pattern silently breaks it with no compile error.",
    remediation:
      "Pass the widget in as a JavaScript node input, or use the widget's Name as a runtime reference.",
    maxPerFragment: 4,
  },
  {
    id: "JS006",
    lang: "javascript",
    category: "JavaScript",
    severity: "Medium",
    title: "jQuery used in a reactive module",
    pattern: /(?:^|[^\w$])\$\s*\(\s*["'.#]|\bjQuery\s*\(/g,
    detail:
      "Reactive web and mobile apps do not ship jQuery, and manipulating the DOM behind the framework fights its own rendering.",
    remediation: "Use plain DOM APIs on a widget you were given, or do the work in the OutSystems flow.",
    maxPerFragment: 3,
  },
  {
    id: "JS007",
    lang: "javascript",
    category: "JavaScript",
    severity: "High",
    title: "Timer started with no way to stop it",
    pattern: /setInterval\s*\(/g,
    detail:
      "The interval keeps running after the user navigates away, so the work piles up and the screen leaks memory and requests.",
    remediation:
      "Keep the handle and clearInterval in the screen's OnDestroy, or poll from the flow with a Refresh on a timer variable.",
  },
  {
    id: "JS010",
    lang: "javascript",
    category: "JavaScript",
    severity: "Medium",
    title: "Value parked on the global object",
    pattern: /\bwindow\.\w+\s*=/g,
    detail:
      "A global survives navigation and is readable by every script on the page, including anything injected.",
    remediation: "Keep the value in the module's scope, or in a client variable the platform owns.",
    maxPerFragment: 3,
  },
  {
    id: "JS011",
    lang: "javascript",
    category: "JavaScript",
    severity: "Low",
    title: "Loose equality comparison",
    pattern: /[^=!<>]\s(?:==|!=)\s[^=]/g,
    detail:
      "== coerces types, so \"0\", 0, false and an empty string compare equal and a null check passes for undefined.",
    remediation: "Use === and !==.",
    maxPerFragment: 3,
  },
  {
    id: "JS012",
    lang: "javascript",
    category: "JavaScript",
    severity: "Medium",
    title: "alert or debugger left in the script",
    pattern: /\b(?:alert\s*\(|debugger\b)/g,
    detail: "It blocks the browser for the end user and is almost always left over from debugging.",
    remediation: "Remove it and use the platform's feedback message or logging instead.",
  },
  {
    id: "JS013",
    lang: "javascript",
    category: "JavaScript",
    severity: "Medium",
    title: "Session storage or cookies accessed directly",
    pattern: /\b(?:localStorage|sessionStorage)\s*\.\s*(?:get|set)Item\s*\(|document\.cookie/g,
    detail:
      "Anything stored here is readable by any script on the page, so a token kept this way is exposed to cross-site scripting.",
    remediation:
      "Let the platform hold the session. If the value must persist on the client, keep it non-sensitive.",
    maxPerFragment: 3,
  },

  /* ------------------------------------------------------- extension C# ---- */
  {
    id: "SEC009",
    lang: "csharp",
    category: "Security",
    severity: "Critical",
    title: "Connection string or password in extension code",
    pattern: /(?:password|pwd)\s*=\s*[^;"']{3,}|Server\s*=\s*[^;"']+;\s*User\s*Id\s*=/gi,
    detail:
      "The credential is compiled into the library, so it travels with every deployment and cannot be rotated without a rebuild.",
    remediation:
      "Read it from a Site Property (O11) or a Setting / secret (ODC) and pass it in as an input parameter.",
  },
  {
    id: "SQL017",
    lang: "csharp",
    category: "SQL",
    severity: "Critical",
    title: "SQL command built by string concatenation",
    pattern: /"\s*(?:select|insert|update|delete|exec)[^"]*"\s*\+|\+\s*"[^"]*(?:where|values)/gi,
    detail: "The statement is assembled from values, so a value containing SQL changes the statement.",
    remediation: "Use parameterised commands (SqlParameter / DbParameter), never concatenation.",
  },
];

export function patternRulesFor(lang: CodeLang, platform: "O11" | "ODC"): PatternRule[] {
  return PATTERN_RULES.filter((r) => r.lang === lang && (!r.platform || r.platform === platform));
}
