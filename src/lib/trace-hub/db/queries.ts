import type { Db } from "./connection";
import { getMeta, setMeta } from "./connection";
import type {
  ActionEl,
  CodeFragment,
  Entity,
  Finding,
  FindingCategory,
  FlowNode,
  LayerRole,
  ModuleKind,
  OmlModule,
  Platform,
  Portfolio,
  RestEndpoint,
  RoleEl,
  ScreenEl,
  Severity,
  SettingEl,
  SourceKind,
  Structure,
} from "../types";
import { tokenSavings } from "../tokens";

export interface PortfolioSummary {
  id: string;
  name: string;
  platform?: Platform;
  host?: string;
  stage?: string;
  syncedAt?: string;
  moduleCount: number;
}

export function listPortfolios(db: Db): PortfolioSummary[] {
  return db
    .prepare(
      `SELECT p.id, p.name, p.platform, p.host, p.stage, p.synced_at AS syncedAt,
              (SELECT COUNT(*) FROM modules m WHERE m.portfolio_id = p.id) AS moduleCount
         FROM portfolios p ORDER BY p.synced_at DESC`,
    )
    .all() as PortfolioSummary[];
}

export function activePortfolioId(db: Db): string | undefined {
  const explicit = getMeta(db, "active_portfolio");
  if (explicit) {
    const exists = db.prepare("SELECT 1 AS hit FROM portfolios WHERE id = ?").get(explicit);
    if (exists) return explicit;
  }
  const first = db
    .prepare("SELECT id FROM portfolios ORDER BY synced_at DESC LIMIT 1")
    .get() as { id: string } | undefined;
  return first?.id;
}

export function setActivePortfolio(db: Db, id: string): void {
  setMeta(db, "active_portfolio", id);
}

/* ------------------------------------------------------------- rehydration */

interface ModuleRow {
  key: string;
  name: string;
  display_name: string | null;
  platform: Platform;
  kind: ModuleKind;
  app: string | null;
  layer: LayerRole;
  description: string | null;
  revision: number | null;
  digest: string | null;
  last_modified_by: string | null;
  last_modified_at: string | null;
  source_kind: SourceKind;
  source_path: string | null;
  size_bytes: number | null;
  has_global_exception_handler: number;
}

/**
 * Rebuilds the canonical model from the map.
 *
 * The audit rules and the investigator run on the model, not on SQL, so every
 * surface (web, CLI) can work from a sync done days ago without re-reading the
 * environment.
 */
export function loadPortfolio(db: Db, portfolioId?: string): Portfolio | undefined {
  const id = portfolioId ?? activePortfolioId(db);
  if (!id) return undefined;

  const head = db.prepare("SELECT * FROM portfolios WHERE id = ?").get(id) as
    | { id: string; name: string; platform: Platform | null; host: string | null; stage: string | null; synced_at: string | null }
    | undefined;
  if (!head) return undefined;

  const moduleRows = db
    .prepare("SELECT * FROM modules WHERE portfolio_id = ? ORDER BY name")
    .all(id) as ModuleRow[];

  const modules: OmlModule[] = moduleRows.map((row) => {
    const name = row.name;

    const deps = db
      .prepare("SELECT producer, kind, elements_json FROM module_deps WHERE portfolio_id = ? AND consumer = ?")
      .all(id, name) as { producer: string; kind: string | null; elements_json: string | null }[];

    const elementRows = db
      .prepare("SELECT name, kind, sub_kind, owner, is_public, description, roles, meta_json FROM elements WHERE portfolio_id = ? AND module = ?")
      .all(id, name) as {
      name: string;
      kind: string;
      sub_kind: string | null;
      owner: string | null;
      is_public: number;
      description: string | null;
      roles: string | null;
      meta_json: string | null;
    }[];

    const screens: ScreenEl[] = [];
    const structures: Structure[] = [];
    const roles: RoleEl[] = [];
    const restEndpoints: RestEndpoint[] = [];
    const settings: SettingEl[] = [];
    const actionHeads: { name: string; meta: Record<string, unknown>; isPublic: boolean; owner?: string; description?: string }[] = [];

    for (const el of elementRows) {
      const meta = el.meta_json ? JSON.parse(el.meta_json) : {};
      switch (el.kind) {
        case "Screen":
        case "Block":
          screens.push(meta as ScreenEl);
          break;
        case "Structure":
          structures.push(meta as Structure);
          break;
        case "Role":
          roles.push(meta as RoleEl);
          break;
        case "Rest":
          restEndpoints.push(meta as RestEndpoint);
          break;
        case "Setting":
          settings.push(meta as SettingEl);
          break;
        case "Action":
          actionHeads.push({
            name: el.name,
            meta,
            isPublic: el.is_public === 1,
            owner: el.owner ?? undefined,
            description: el.description ?? undefined,
          });
          break;
      }
    }

    const nodeRows = db
      .prepare("SELECT * FROM nodes WHERE portfolio_id = ? AND module = ? ORDER BY element, line")
      .all(id, name) as {
      element: string;
      node_id: string;
      kind: string;
      label: string | null;
      line: number | null;
      parent_id: string | null;
      targets_json: string | null;
      call_module: string | null;
      call_action: string | null;
      meta_json: string | null;
    }[];

    const opRows = db
      .prepare("SELECT element, node_id, entity, entity_module, op FROM entity_ops WHERE portfolio_id = ? AND module = ?")
      .all(id, name) as {
      element: string;
      node_id: string | null;
      entity: string;
      entity_module: string | null;
      op: string;
    }[];

    const actions: ActionEl[] = actionHeads.map((head) => {
      const nodes: FlowNode[] = nodeRows
        .filter((n) => n.element === head.name)
        .map((n): FlowNode => {
          const meta = n.meta_json ? JSON.parse(n.meta_json) : {};
          return {
            id: n.node_id,
            kind: n.kind as FlowNode["kind"],
            label: n.label ?? n.node_id,
            line: n.line ?? 0,
            targets: n.targets_json ? JSON.parse(n.targets_json) : [],
            parentId: n.parent_id ?? undefined,
            sql: meta.sql,
            aggregate: meta.aggregate,
            script: meta.script,
            rest: meta.rest,
            rolesChecked: meta.rolesChecked,
            note: meta.note,
            call: n.call_action
              ? { module: n.call_module ?? undefined, action: n.call_action }
              : undefined,
            entityOps: opRows
              .filter((o) => o.element === head.name && o.node_id === n.node_id)
              .map((o) => ({
                entity: o.entity,
                entityModule: o.entity_module ?? undefined,
                op: o.op as "Read" | "Create" | "Update" | "Delete",
              })),
          };
        });

      const meta = head.meta as {
        kind?: ActionEl["kind"];
        isFunction?: boolean;
        parameters?: ActionEl["parameters"];
        variables?: ActionEl["variables"];
        schedule?: string;
        timeoutMinutes?: number;
      };

      return {
        name: head.name,
        kind: meta.kind ?? "Server",
        isPublic: head.isPublic,
        owner: head.owner,
        description: head.description,
        isFunction: meta.isFunction,
        parameters: meta.parameters ?? [],
        variables: meta.variables ?? [],
        schedule: meta.schedule,
        timeoutMinutes: meta.timeoutMinutes,
        nodes,
      } satisfies ActionEl;
    });

    const entityRows = db
      .prepare("SELECT name, is_public, is_static, expose_read_only, description, volume FROM entities WHERE portfolio_id = ? AND module = ? ORDER BY name")
      .all(id, name) as {
      name: string;
      is_public: number;
      is_static: number;
      expose_read_only: number | null;
      description: string | null;
      volume: string | null;
    }[];

    const entities: Entity[] = entityRows.map((e) => ({
      name: e.name,
      isPublic: e.is_public === 1,
      isStatic: e.is_static === 1,
      exposeReadOnly: e.expose_read_only === null ? undefined : e.expose_read_only === 1,
      description: e.description ?? undefined,
      volume: (e.volume as Entity["volume"]) ?? undefined,
      attributes: (
        db
          .prepare("SELECT name, data_type, is_mandatory, is_sensitive, is_identifier, length FROM attributes WHERE portfolio_id = ? AND module = ? AND entity = ?")
          .all(id, name, e.name) as {
          name: string;
          data_type: string;
          is_mandatory: number;
          is_sensitive: number;
          is_identifier: number;
          length: number | null;
        }[]
      ).map((a) => ({
        name: a.name,
        dataType: a.data_type,
        isMandatory: a.is_mandatory === 1,
        isSensitive: a.is_sensitive === 1,
        isIdentifier: a.is_identifier === 1,
        length: a.length ?? undefined,
      })),
      indexes: (
        db
          .prepare("SELECT name, attributes, is_unique FROM entity_indexes WHERE portfolio_id = ? AND module = ? AND entity = ?")
          .all(id, name, e.name) as { name: string; attributes: string; is_unique: number }[]
      ).map((i) => ({
        name: i.name,
        attributes: i.attributes ? i.attributes.split(",") : [],
        isUnique: i.is_unique === 1,
      })),
      foreignKeys: (
        db
          .prepare("SELECT attribute, target_entity, target_module, delete_rule FROM foreign_keys WHERE portfolio_id = ? AND module = ? AND entity = ?")
          .all(id, name, e.name) as {
          attribute: string;
          target_entity: string;
          target_module: string | null;
          delete_rule: string;
        }[]
      ).map((f) => ({
        attribute: f.attribute,
        targetEntity: f.target_entity,
        targetModule: f.target_module ?? undefined,
        deleteRule: f.delete_rule as Entity["foreignKeys"][number]["deleteRule"],
      })),
    }));

    const codeFragments: CodeFragment[] = (
      db
        .prepare("SELECT name, lang, owner, owner_kind, element_name, node_id, code, extracted, reason FROM code_fragments WHERE portfolio_id = ? AND module = ?")
        .all(id, name) as {
        name: string;
        lang: string;
        owner: string | null;
        owner_kind: string | null;
        element_name: string | null;
        node_id: string | null;
        code: string | null;
        extracted: number;
        reason: string | null;
      }[]
    ).map((f) => ({
      name: f.name,
      lang: f.lang as CodeFragment["lang"],
      owner: f.owner ?? "",
      ownerKind: (f.owner_kind as CodeFragment["ownerKind"]) ?? "Module",
      elementName: f.element_name ?? undefined,
      nodeId: f.node_id ?? undefined,
      code: f.code ?? undefined,
      extracted: f.extracted === 1,
      reason: f.reason ?? undefined,
    }));

    const extractionGaps = db
      .prepare("SELECT area, reason, remedy FROM extraction_gaps WHERE portfolio_id = ? AND module = ?")
      .all(id, name) as { area: string; reason: string; remedy: string }[];

    return {
      key: row.key,
      name: row.name,
      displayName: row.display_name ?? undefined,
      platform: row.platform,
      kind: row.kind,
      app: row.app ?? undefined,
      layer: row.layer,
      description: row.description ?? undefined,
      revision: row.revision ?? undefined,
      digest: row.digest ?? undefined,
      lastModifiedBy: row.last_modified_by ?? undefined,
      lastModifiedAt: row.last_modified_at ?? undefined,
      sourceKind: row.source_kind,
      sourcePath: row.source_path ?? undefined,
      sizeBytes: row.size_bytes ?? undefined,
      hasGlobalExceptionHandler: row.has_global_exception_handler === 1,
      extractionGaps,
      dependencies: deps.map((d) => ({
        module: d.producer,
        kind: (d.kind as OmlModule["dependencies"][number]["kind"]) ?? "Mixed",
        elements: d.elements_json ? JSON.parse(d.elements_json) : [],
      })),
      entities,
      structures,
      screens,
      actions,
      roles,
      restEndpoints,
      settings,
      codeFragments,
    } satisfies OmlModule;
  });

  return {
    id: head.id,
    name: head.name,
    modules,
    syncedAt: head.synced_at ?? undefined,
    environment: head.platform
      ? { platform: head.platform, host: head.host ?? undefined, stage: head.stage ?? undefined }
      : undefined,
  };
}

/* ----------------------------------------------------------------- overview */

export interface HubOverview {
  portfolio: PortfolioSummary;
  counts: {
    modules: number;
    screens: number;
    blocks: number;
    actions: number;
    entities: number;
    nodes: number;
    restEndpoints: number;
    jsFragments: number;
    cssFragments: number;
    sqlFragments: number;
    findings: number;
  };
  platforms: { platform: Platform; modules: number }[];
  findingsBySeverity: { severity: Severity; count: number }[];
  findingsByCategory: { category: FindingCategory; count: number }[];
  extractionGaps: number;
  lastSync?: { op: string; at: string; modules: number; rawMcpEstimate: number };
  tokens: ReturnType<typeof tokenSavings>;
}

export function hubOverview(db: Db, portfolioId?: string): HubOverview | undefined {
  const id = portfolioId ?? activePortfolioId(db);
  if (!id) return undefined;
  const summary = listPortfolios(db).find((p) => p.id === id);
  if (!summary) return undefined;

  const count = (sql: string, ...args: unknown[]): number => {
    const row = db.prepare(sql).get(id, ...args) as { c: number } | undefined;
    return row?.c ?? 0;
  };

  const ledger = db
    .prepare(
      "SELECT op, at, modules, raw_mcp_estimate AS rawMcpEstimate FROM token_ledger WHERE portfolio_id = ? ORDER BY id DESC LIMIT 1",
    )
    .get(id) as { op: string; at: string; modules: number; rawMcpEstimate: number } | undefined;

  const cumulative = db
    .prepare("SELECT COALESCE(SUM(raw_mcp_estimate), 0) AS total FROM token_ledger WHERE portfolio_id = ?")
    .get(id) as { total: number };

  return {
    portfolio: summary,
    counts: {
      modules: count("SELECT COUNT(*) c FROM modules WHERE portfolio_id = ?"),
      screens: count("SELECT COUNT(*) c FROM elements WHERE portfolio_id = ? AND kind = 'Screen'"),
      blocks: count("SELECT COUNT(*) c FROM elements WHERE portfolio_id = ? AND kind = 'Block'"),
      actions: count("SELECT COUNT(*) c FROM elements WHERE portfolio_id = ? AND kind = 'Action'"),
      entities: count("SELECT COUNT(*) c FROM entities WHERE portfolio_id = ?"),
      nodes: count("SELECT COUNT(*) c FROM nodes WHERE portfolio_id = ?"),
      restEndpoints: count("SELECT COUNT(*) c FROM elements WHERE portfolio_id = ? AND kind = 'Rest'"),
      jsFragments: count("SELECT COUNT(*) c FROM code_fragments WHERE portfolio_id = ? AND lang = 'javascript'"),
      cssFragments: count("SELECT COUNT(*) c FROM code_fragments WHERE portfolio_id = ? AND lang = 'css'"),
      sqlFragments: count("SELECT COUNT(*) c FROM code_fragments WHERE portfolio_id = ? AND lang = 'sql'"),
      findings: count("SELECT COUNT(*) c FROM findings WHERE portfolio_id = ?"),
    },
    platforms: db
      .prepare("SELECT platform, COUNT(*) AS modules FROM modules WHERE portfolio_id = ? GROUP BY platform")
      .all(id) as { platform: Platform; modules: number }[],
    findingsBySeverity: db
      .prepare("SELECT severity, COUNT(*) AS count FROM findings WHERE portfolio_id = ? GROUP BY severity")
      .all(id) as { severity: Severity; count: number }[],
    findingsByCategory: db
      .prepare("SELECT category, COUNT(*) AS count FROM findings WHERE portfolio_id = ? GROUP BY category")
      .all(id) as { category: FindingCategory; count: number }[],
    extractionGaps: count("SELECT COUNT(*) c FROM extraction_gaps WHERE portfolio_id = ?"),
    lastSync: ledger,
    tokens: tokenSavings(cumulative.total),
  };
}

/* ------------------------------------------------------------------- search */

/**
 * FTS5 treats bare punctuation as syntax, so each word becomes a quoted term and
 * a prefix term. Matching is OR-based: the ranking decides, not the parser.
 */
export function toFtsQuery(raw: string): string {
  const words = raw
    .toLowerCase()
    .split(/[^a-z0-9_]+/i)
    .map((w) => w.trim())
    .filter((w) => w.length > 1);
  if (words.length === 0) return "";
  return words.map((w) => `"${w}"* OR "${w}"`).join(" OR ");
}

export interface SearchHit {
  kind: string;
  module: string;
  element?: string;
  node?: string;
  line?: number;
  title: string;
  score: number;
  excerpt: string;
}

export function search(db: Db, query: string, opts?: { portfolioId?: string; limit?: number; modules?: string[] }): SearchHit[] {
  const id = opts?.portfolioId ?? activePortfolioId(db);
  if (!id) return [];
  const match = toFtsQuery(query);
  if (!match) return [];

  const rows = db
    .prepare(
      `SELECT kind, module, element, node, line, title,
              bm25(search_fts) AS rank,
              snippet(search_fts, 0, '[', ']', ' … ', 18) AS excerpt
         FROM search_fts
        WHERE search_fts MATCH ? AND portfolio_id = ?
        ORDER BY rank
        LIMIT ?`,
    )
    .all(match, id, opts?.limit ?? 40) as {
    kind: string;
    module: string;
    element: string | null;
    node: string | null;
    line: number | null;
    title: string;
    rank: number;
    excerpt: string;
  }[];

  return rows
    .filter((r) => !opts?.modules?.length || opts.modules.includes(r.module))
    .map((r) => ({
      kind: r.kind,
      module: r.module,
      element: r.element ?? undefined,
      node: r.node ?? undefined,
      line: r.line ?? undefined,
      title: r.title,
      // bm25 returns a negative score where more negative is a better match.
      score: Math.round(Math.abs(r.rank) * 100) / 100,
      excerpt: r.excerpt,
    }));
}

/* ----------------------------------------------------- targeted CLI lookups */

export interface EntityTouch {
  module: string;
  element: string;
  node?: string;
  op: string;
  line?: number;
}

/** Everything that reads or writes an entity, across every module in the map. */
export function entityTouch(db: Db, entity: string, portfolioId?: string): EntityTouch[] {
  const id = portfolioId ?? activePortfolioId(db);
  if (!id) return [];
  return db
    .prepare(
      `SELECT module, element, node_id AS node, op, line
         FROM entity_ops
        WHERE portfolio_id = ? AND LOWER(entity) = LOWER(?)
        ORDER BY module, element, line`,
    )
    .all(id, entity) as EntityTouch[];
}

export interface ReferenceHit {
  module: string;
  element?: string;
  node?: string;
  kind: string;
  line?: number;
  detail?: string;
}

/** Who calls an action, consumes an entity, or mentions a symbol. */
export function findReferences(db: Db, symbol: string, portfolioId?: string): ReferenceHit[] {
  const id = portfolioId ?? activePortfolioId(db);
  if (!id) return [];
  const hits: ReferenceHit[] = [];

  const callers = db
    .prepare(
      `SELECT module, element, node_id AS node, kind, line, call_module
         FROM nodes
        WHERE portfolio_id = ? AND LOWER(call_action) = LOWER(?)
        ORDER BY module, element, line`,
    )
    .all(id, symbol) as {
    module: string;
    element: string;
    node: string;
    kind: string;
    line: number;
    call_module: string | null;
  }[];
  for (const c of callers) {
    hits.push({
      module: c.module,
      element: c.element,
      node: c.node,
      kind: "calls",
      line: c.line,
      detail: c.call_module ? `calls ${c.call_module}.${symbol}` : `calls ${symbol}`,
    });
  }

  for (const touch of entityTouch(db, symbol, id)) {
    hits.push({
      module: touch.module,
      element: touch.element,
      node: touch.node,
      kind: touch.op.toLowerCase(),
      line: touch.line,
      detail: `${touch.op} ${symbol}`,
    });
  }

  const declared = db
    .prepare(
      `SELECT module, name, kind, sub_kind FROM elements
        WHERE portfolio_id = ? AND LOWER(name) = LOWER(?)`,
    )
    .all(id, symbol) as { module: string; name: string; kind: string; sub_kind: string | null }[];
  for (const d of declared) {
    hits.push({
      module: d.module,
      element: d.name,
      kind: "declares",
      detail: `${d.sub_kind ?? d.kind} declared here`,
    });
  }

  const inFk = db
    .prepare(
      `SELECT module, entity, attribute, delete_rule FROM foreign_keys
        WHERE portfolio_id = ? AND LOWER(target_entity) = LOWER(?)`,
    )
    .all(id, symbol) as { module: string; entity: string; attribute: string; delete_rule: string }[];
  for (const f of inFk) {
    hits.push({
      module: f.module,
      element: f.entity,
      kind: "foreign-key",
      detail: `${f.entity}.${f.attribute} -> ${symbol} (Delete Rule ${f.delete_rule})`,
    });
  }

  return hits;
}

export interface FindingFilter {
  portfolioId?: string;
  categories?: FindingCategory[];
  severities?: Severity[];
  modules?: string[];
  limit?: number;
}

export function listFindings(db: Db, filter: FindingFilter = {}): Finding[] {
  const id = filter.portfolioId ?? activePortfolioId(db);
  if (!id) return [];
  const rows = db
    .prepare(
      `SELECT id, rule_id AS ruleId, category, severity, title, detail, remediation,
              module, element, node, line, snippet, evidence
         FROM findings WHERE portfolio_id = ?
        ORDER BY CASE severity WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END,
                 module, element`,
    )
    .all(id) as (Omit<Finding, "evidence"> & { evidence: string | null })[];

  return rows
    .filter((r) => !filter.categories?.length || filter.categories.includes(r.category))
    .filter((r) => !filter.severities?.length || filter.severities.includes(r.severity))
    .filter((r) => !filter.modules?.length || filter.modules.includes(r.module))
    .slice(0, filter.limit ?? 1000)
    .map((r) => ({ ...r, evidence: r.evidence ? JSON.parse(r.evidence) : [] }));
}

export function listExtractionGaps(
  db: Db,
  portfolioId?: string,
): { module: string; area: string; reason: string; remedy: string }[] {
  const id = portfolioId ?? activePortfolioId(db);
  if (!id) return [];
  return db
    .prepare("SELECT module, area, reason, remedy FROM extraction_gaps WHERE portfolio_id = ? ORDER BY module")
    .all(id) as { module: string; area: string; reason: string; remedy: string }[];
}

export function listSyncState(
  db: Db,
  portfolioId?: string,
): { moduleName: string; revision: number | null; digest: string | null; sourceKind: string; syncedAt: string }[] {
  const id = portfolioId ?? activePortfolioId(db);
  if (!id) return [];
  return db
    .prepare(
      `SELECT module_name AS moduleName, revision, digest, source_kind AS sourceKind, synced_at AS syncedAt
         FROM sync_state WHERE portfolio_id = ? ORDER BY module_name`,
    )
    .all(id) as {
    moduleName: string;
    revision: number | null;
    digest: string | null;
    sourceKind: string;
    syncedAt: string;
  }[];
}
