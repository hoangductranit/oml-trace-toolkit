import type { Db } from "./connection";
import { setMeta } from "./connection";
import type { Finding, OmlModule, Portfolio } from "../types";
import { estimateRawMcpTokens } from "../tokens";
import { normalizePortfolio } from "../model";

export type IndexMode = "replace" | "delta";

export interface ModuleIndexResult {
  module: string;
  action: "inserted" | "updated" | "unchanged";
  reason?: string;
}

export interface IndexResult {
  portfolioId: string;
  modules: ModuleIndexResult[];
  inserted: number;
  updated: number;
  unchanged: number;
  elements: number;
  aiTokensUsed: 0;
  rawMcpEstimate: number;
}

const nowIso = () => new Date().toISOString();

/** Everything a module owns, removed in one shot so a re-index cannot duplicate rows. */
function deleteModuleRows(db: Db, portfolioId: string, moduleName: string): void {
  const tables = [
    "elements",
    "nodes",
    "entity_ops",
    "entities",
    "attributes",
    "entity_indexes",
    "foreign_keys",
    "code_fragments",
    "extraction_gaps",
    "findings",
  ];
  for (const table of tables) {
    db.prepare(`DELETE FROM ${table} WHERE portfolio_id = ? AND module = ?`).run(
      portfolioId,
      moduleName,
    );
  }
  db.prepare("DELETE FROM module_deps WHERE portfolio_id = ? AND consumer = ?").run(
    portfolioId,
    moduleName,
  );
  db.prepare("DELETE FROM modules WHERE portfolio_id = ? AND name = ?").run(
    portfolioId,
    moduleName,
  );
  db.prepare("DELETE FROM search_fts WHERE portfolio_id = ? AND module = ?").run(
    portfolioId,
    moduleName,
  );
}

interface SearchDoc {
  text: string;
  title: string;
  kind: string;
  module: string;
  element?: string;
  node?: string;
  line?: number;
}

function insertModule(db: Db, portfolioId: string, mod: OmlModule): number {
  const docs: SearchDoc[] = [];
  let elementCount = 0;

  db.prepare(
    `INSERT INTO modules (key, portfolio_id, name, display_name, platform, kind, app, layer,
       description, revision, digest, last_modified_by, last_modified_at, source_kind,
       source_path, size_bytes, has_global_exception_handler, indexed_at)
     VALUES (@key, @portfolio_id, @name, @display_name, @platform, @kind, @app, @layer,
       @description, @revision, @digest, @last_modified_by, @last_modified_at, @source_kind,
       @source_path, @size_bytes, @has_global_exception_handler, @indexed_at)
     ON CONFLICT(key) DO UPDATE SET
       portfolio_id = excluded.portfolio_id, name = excluded.name, revision = excluded.revision,
       digest = excluded.digest, indexed_at = excluded.indexed_at, source_kind = excluded.source_kind`,
  ).run({
    key: mod.key,
    portfolio_id: portfolioId,
    name: mod.name,
    display_name: mod.displayName ?? mod.name,
    platform: mod.platform,
    kind: mod.kind,
    app: mod.app ?? null,
    layer: mod.layer,
    description: mod.description ?? null,
    revision: mod.revision ?? null,
    digest: mod.digest ?? null,
    last_modified_by: mod.lastModifiedBy ?? null,
    last_modified_at: mod.lastModifiedAt ?? null,
    source_kind: mod.sourceKind,
    source_path: mod.sourcePath ?? null,
    size_bytes: mod.sizeBytes ?? null,
    has_global_exception_handler: mod.hasGlobalExceptionHandler ? 1 : 0,
    indexed_at: nowIso(),
  });

  docs.push({
    text: [mod.name, mod.displayName, mod.app, mod.layer, mod.kind, mod.description]
      .filter(Boolean)
      .join(" "),
    title: mod.name,
    kind: "module",
    module: mod.name,
  });

  const depStmt = db.prepare(
    `INSERT INTO module_deps (portfolio_id, consumer, producer, kind, elements_json)
     VALUES (?, ?, ?, ?, ?)`,
  );
  for (const dep of mod.dependencies) {
    depStmt.run(
      portfolioId,
      mod.name,
      dep.module,
      dep.kind ?? "Mixed",
      JSON.stringify(dep.elements ?? []),
    );
  }

  const elementStmt = db.prepare(
    `INSERT INTO elements (portfolio_id, module, name, kind, sub_kind, owner, is_public, description, roles, meta_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const nodeStmt = db.prepare(
    `INSERT INTO nodes (portfolio_id, module, element, node_id, kind, label, line, parent_id,
        targets_json, call_module, call_action, meta_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const opStmt = db.prepare(
    `INSERT INTO entity_ops (portfolio_id, module, element, node_id, entity, entity_module, op, line)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  /* screens and blocks */
  for (const screen of mod.screens) {
    elementCount++;
    elementStmt.run(
      portfolioId,
      mod.name,
      screen.name,
      screen.kind,
      screen.flow ?? null,
      null,
      screen.isPublic ? 1 : 0,
      screen.description ?? null,
      screen.roles.join(","),
      JSON.stringify(screen),
    );
    docs.push({
      text: [
        screen.name,
        screen.flow,
        screen.description,
        screen.roles.join(" "),
        screen.anonymous ? "anonymous public access" : "",
        screen.widgets.map((w) => `${w.name} ${w.kind} ${(w.cssClasses ?? []).join(" ")}`).join(" "),
        screen.aggregates.map((a) => `${a.name} ${a.sources.join(" ")}`).join(" "),
      ]
        .filter(Boolean)
        .join(" "),
      title: `${mod.name}.${screen.name}`,
      kind: screen.kind.toLowerCase(),
      module: mod.name,
      element: screen.name,
    });
    for (const agg of screen.aggregates) {
      for (const source of agg.sources) {
        opStmt.run(portfolioId, mod.name, screen.name, agg.name, source, null, "Read", null);
      }
    }
  }

  /* actions, their flow nodes and the entity operations each node performs */
  for (const action of mod.actions) {
    elementCount++;
    elementStmt.run(
      portfolioId,
      mod.name,
      action.name,
      "Action",
      action.kind,
      action.owner ?? null,
      action.isPublic ? 1 : 0,
      action.description ?? null,
      null,
      JSON.stringify({
        kind: action.kind,
        isFunction: action.isFunction,
        parameters: action.parameters,
        variables: action.variables,
        schedule: action.schedule,
        timeoutMinutes: action.timeoutMinutes,
        nodeCount: action.nodes.length,
      }),
    );
    docs.push({
      text: [
        action.name,
        action.kind,
        action.owner,
        action.description,
        action.parameters.map((p) => `${p.name} ${p.dataType}`).join(" "),
        action.nodes.map((n) => `${n.kind} ${n.label}`).join(" "),
      ]
        .filter(Boolean)
        .join(" "),
      title: `${mod.name}.${action.name}`,
      kind: "action",
      module: mod.name,
      element: action.name,
    });

    for (const node of action.nodes) {
      nodeStmt.run(
        portfolioId,
        mod.name,
        action.name,
        node.id,
        node.kind,
        node.label,
        node.line,
        node.parentId ?? null,
        JSON.stringify(node.targets),
        node.call?.module ?? null,
        node.call?.action ?? null,
        JSON.stringify({
          sql: node.sql,
          aggregate: node.aggregate,
          script: node.script,
          rest: node.rest,
          rolesChecked: node.rolesChecked,
          note: node.note,
        }),
      );
      for (const op of node.entityOps ?? []) {
        opStmt.run(
          portfolioId,
          mod.name,
          action.name,
          node.id,
          op.entity,
          op.entityModule ?? null,
          op.op,
          node.line,
        );
      }
      const nodeText = [
        node.label,
        node.kind,
        node.sql?.query,
        node.aggregate?.sources.join(" "),
        node.aggregate?.filters?.join(" "),
        node.script?.code,
        node.rest?.endpoint,
        node.call?.action,
      ]
        .filter(Boolean)
        .join(" ");
      if (nodeText.trim()) {
        docs.push({
          text: nodeText,
          title: `${mod.name}.${action.name} / ${node.label}`,
          kind: `node:${node.kind}`,
          module: mod.name,
          element: action.name,
          node: node.id,
          line: node.line,
        });
      }
    }
  }

  /* entities with attributes, indexes and foreign keys (delete rules included) */
  const entityStmt = db.prepare(
    `INSERT INTO entities (portfolio_id, module, name, is_public, is_static, expose_read_only, description, volume)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const attrStmt = db.prepare(
    `INSERT INTO attributes (portfolio_id, module, entity, name, data_type, is_mandatory, is_sensitive, is_identifier, length)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const idxStmt = db.prepare(
    `INSERT INTO entity_indexes (portfolio_id, module, entity, name, attributes, is_unique)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const fkStmt = db.prepare(
    `INSERT INTO foreign_keys (portfolio_id, module, entity, attribute, target_entity, target_module, delete_rule)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const entity of mod.entities) {
    elementCount++;
    entityStmt.run(
      portfolioId,
      mod.name,
      entity.name,
      entity.isPublic ? 1 : 0,
      entity.isStatic ? 1 : 0,
      entity.exposeReadOnly === undefined ? null : entity.exposeReadOnly ? 1 : 0,
      entity.description ?? null,
      entity.volume ?? null,
    );
    for (const attr of entity.attributes) {
      attrStmt.run(
        portfolioId,
        mod.name,
        entity.name,
        attr.name,
        attr.dataType,
        attr.isMandatory ? 1 : 0,
        attr.isSensitive ? 1 : 0,
        attr.isIdentifier ? 1 : 0,
        attr.length ?? null,
      );
    }
    for (const index of entity.indexes) {
      idxStmt.run(
        portfolioId,
        mod.name,
        entity.name,
        index.name,
        index.attributes.join(","),
        index.isUnique ? 1 : 0,
      );
    }
    for (const fk of entity.foreignKeys) {
      fkStmt.run(
        portfolioId,
        mod.name,
        entity.name,
        fk.attribute,
        fk.targetEntity,
        fk.targetModule ?? null,
        fk.deleteRule,
      );
    }
    docs.push({
      text: [
        entity.name,
        entity.description,
        entity.attributes.map((a) => `${a.name} ${a.dataType}`).join(" "),
        entity.foreignKeys.map((f) => `${f.attribute} ${f.targetEntity} ${f.deleteRule}`).join(" "),
      ]
        .filter(Boolean)
        .join(" "),
      title: `${mod.name}.${entity.name}`,
      kind: "entity",
      module: mod.name,
      element: entity.name,
    });
  }

  for (const structure of mod.structures) {
    elementCount++;
    elementStmt.run(
      portfolioId,
      mod.name,
      structure.name,
      "Structure",
      null,
      null,
      structure.isPublic ? 1 : 0,
      structure.description ?? null,
      null,
      JSON.stringify(structure),
    );
    docs.push({
      text: [structure.name, structure.attributes.map((a) => a.name).join(" ")].join(" "),
      title: `${mod.name}.${structure.name}`,
      kind: "structure",
      module: mod.name,
      element: structure.name,
    });
  }

  for (const role of mod.roles) {
    elementStmt.run(
      portfolioId,
      mod.name,
      role.name,
      "Role",
      null,
      null,
      role.isPublic ? 1 : 0,
      role.description ?? null,
      null,
      JSON.stringify(role),
    );
  }

  for (const rest of mod.restEndpoints) {
    elementCount++;
    elementStmt.run(
      portfolioId,
      mod.name,
      rest.name,
      "Rest",
      rest.isExposed ? "Exposed" : "Consumed",
      null,
      rest.isExposed ? 1 : 0,
      rest.description ?? null,
      null,
      JSON.stringify(rest),
    );
    docs.push({
      text: [rest.name, rest.method, rest.path, rest.isExposed ? "exposed api" : "consumed api"].join(
        " ",
      ),
      title: `${mod.name}.${rest.name}`,
      kind: "rest",
      module: mod.name,
      element: rest.name,
    });
  }

  for (const setting of mod.settings) {
    elementStmt.run(
      portfolioId,
      mod.name,
      setting.name,
      "Setting",
      setting.isSecret ? "Secret" : null,
      null,
      0,
      setting.description ?? null,
      null,
      JSON.stringify({ ...setting, value: setting.isSecret ? undefined : setting.value }),
    );
  }

  /* embedded SQL, CSS, JavaScript and extension code */
  const fragStmt = db.prepare(
    `INSERT INTO code_fragments (portfolio_id, module, name, lang, owner, owner_kind, element_name,
        node_id, code, extracted, reason, line_count)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const frag of mod.codeFragments) {
    const lineCount = frag.code ? frag.code.split("\n").length : 0;
    fragStmt.run(
      portfolioId,
      mod.name,
      frag.name,
      frag.lang,
      frag.owner,
      frag.ownerKind,
      frag.elementName ?? null,
      frag.nodeId ?? null,
      frag.code ?? null,
      frag.extracted ? 1 : 0,
      frag.reason ?? null,
      lineCount,
    );
    if (frag.code) {
      docs.push({
        text: `${frag.name} ${frag.lang} ${frag.code}`,
        title: `${mod.name} ${frag.lang}: ${frag.name}`,
        kind: `code:${frag.lang}`,
        module: mod.name,
        element: frag.elementName ?? frag.owner,
        node: frag.nodeId,
      });
    }
  }

  const gapStmt = db.prepare(
    `INSERT INTO extraction_gaps (portfolio_id, module, area, reason, remedy) VALUES (?, ?, ?, ?, ?)`,
  );
  for (const gap of mod.extractionGaps) {
    gapStmt.run(portfolioId, mod.name, gap.area, gap.reason, gap.remedy);
  }

  const ftsStmt = db.prepare(
    `INSERT INTO search_fts (text, title, kind, module, element, node, line, portfolio_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const doc of docs) {
    ftsStmt.run(
      doc.text,
      doc.title,
      doc.kind,
      doc.module,
      doc.element ?? null,
      doc.node ?? null,
      doc.line ?? null,
      portfolioId,
    );
  }

  db.prepare(
    `INSERT INTO sync_state (portfolio_id, module_key, module_name, revision, digest, source_kind, synced_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(portfolio_id, module_key) DO UPDATE SET
       module_name = excluded.module_name, revision = excluded.revision,
       digest = excluded.digest, source_kind = excluded.source_kind, synced_at = excluded.synced_at`,
  ).run(
    portfolioId,
    mod.key,
    mod.name,
    mod.revision ?? null,
    mod.digest ?? null,
    mod.sourceKind,
    nowIso(),
  );

  return elementCount;
}

/**
 * Writes a portfolio into the map.
 *
 * In `delta` mode a module whose revision and digest are unchanged is left alone,
 * which is what makes the daily refresh cheap: only modules someone actually
 * republished are re-parsed and re-indexed.
 */
export function indexPortfolio(
  db: Db,
  rawPortfolio: Portfolio,
  mode: IndexMode = "delta",
): IndexResult {
  const portfolio = normalizePortfolio(rawPortfolio);
  const results: ModuleIndexResult[] = [];
  let elements = 0;

  const run = db.transaction(() => {
    db.prepare(
      `INSERT INTO portfolios (id, name, platform, host, stage, synced_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, platform = excluded.platform,
         host = excluded.host, stage = excluded.stage, synced_at = excluded.synced_at`,
    ).run(
      portfolio.id,
      portfolio.name,
      portfolio.environment?.platform ?? null,
      portfolio.environment?.host ?? null,
      portfolio.environment?.stage ?? null,
      portfolio.syncedAt ?? nowIso(),
      nowIso(),
    );

    if (mode === "replace") {
      const existing = db
        .prepare("SELECT name FROM modules WHERE portfolio_id = ?")
        .all(portfolio.id) as { name: string }[];
      for (const row of existing) deleteModuleRows(db, portfolio.id, row.name);
      db.prepare("DELETE FROM sync_state WHERE portfolio_id = ?").run(portfolio.id);
    }

    for (const mod of portfolio.modules) {
      const prior = db
        .prepare("SELECT revision, digest FROM sync_state WHERE portfolio_id = ? AND module_key = ?")
        .get(portfolio.id, mod.key) as { revision: number | null; digest: string | null } | undefined;

      const alreadyIndexed =
        db
          .prepare("SELECT 1 AS hit FROM modules WHERE portfolio_id = ? AND name = ?")
          .get(portfolio.id, mod.name) !== undefined;

      const unchanged =
        mode === "delta" &&
        alreadyIndexed &&
        prior !== undefined &&
        (prior.digest ?? null) === (mod.digest ?? null) &&
        (prior.revision ?? null) === (mod.revision ?? null);

      if (unchanged) {
        results.push({ module: mod.name, action: "unchanged", reason: "revision and digest match" });
        continue;
      }

      deleteModuleRows(db, portfolio.id, mod.name);
      elements += insertModule(db, portfolio.id, mod);
      results.push({ module: mod.name, action: alreadyIndexed ? "updated" : "inserted" });
    }

    const rawMcpEstimate = estimateRawMcpTokens(
      portfolio.modules.filter((m) => results.find((r) => r.module === m.name)?.action !== "unchanged"),
    );

    db.prepare(
      `INSERT INTO token_ledger (portfolio_id, op, modules, elements, ai_tokens_used, raw_mcp_estimate, at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`,
    ).run(
      portfolio.id,
      mode === "replace" ? "full-sync" : "delta-refresh",
      results.filter((r) => r.action !== "unchanged").length,
      elements,
      rawMcpEstimate,
      nowIso(),
    );

    setMeta(db, "active_portfolio", portfolio.id);
  });

  run();

  const changed = portfolio.modules.filter(
    (m) => results.find((r) => r.module === m.name)?.action !== "unchanged",
  );

  return {
    portfolioId: portfolio.id,
    modules: results,
    inserted: results.filter((r) => r.action === "inserted").length,
    updated: results.filter((r) => r.action === "updated").length,
    unchanged: results.filter((r) => r.action === "unchanged").length,
    elements,
    aiTokensUsed: 0,
    rawMcpEstimate: estimateRawMcpTokens(changed),
  };
}

export interface RemovalResult {
  removed: string[];
  notFound: string[];
  elementsRemoved: number;
  findingsRemoved: number;
  /** True when the portfolio held nothing else and was removed with them. */
  portfolioRemoved: boolean;
}

/**
 * Takes modules back out of the cache, with everything derived from them:
 * elements, flow nodes, entities and their attributes, code fragments,
 * extraction gaps, findings, search rows and the sync state that would otherwise
 * make a later delta refresh think the module was still known.
 *
 * References from other modules to a removed one are deliberately left in place.
 * The dependency is still real, and the graph shows it as unresolved, which is
 * the truthful answer rather than a quietly tidier one.
 */
export function removeModules(db: Db, portfolioId: string, names: string[]): RemovalResult {
  const present = db
    .prepare("SELECT name FROM modules WHERE portfolio_id = ?")
    .all(portfolioId) as { name: string }[];
  const byLower = new Map(present.map((row) => [row.name.toLowerCase(), row.name]));

  const removed: string[] = [];
  const notFound: string[] = [];
  for (const name of names) {
    const match = byLower.get(name.trim().toLowerCase());
    if (match) removed.push(match);
    else notFound.push(name);
  }

  let elementsRemoved = 0;
  let findingsRemoved = 0;
  let portfolioRemoved = false;

  const run = db.transaction(() => {
    for (const name of removed) {
      elementsRemoved += (
        db
          .prepare("SELECT COUNT(*) AS n FROM elements WHERE portfolio_id = ? AND module = ?")
          .get(portfolioId, name) as { n: number }
      ).n;
      findingsRemoved += (
        db
          .prepare("SELECT COUNT(*) AS n FROM findings WHERE portfolio_id = ? AND module = ?")
          .get(portfolioId, name) as { n: number }
      ).n;

      deleteModuleRows(db, portfolioId, name);
      db.prepare("DELETE FROM sync_state WHERE portfolio_id = ? AND module_name = ?").run(
        portfolioId,
        name,
      );
    }

    const left = (
      db
        .prepare("SELECT COUNT(*) AS n FROM modules WHERE portfolio_id = ?")
        .get(portfolioId) as { n: number }
    ).n;
    if (left === 0) {
      db.prepare("DELETE FROM findings WHERE portfolio_id = ?").run(portfolioId);
      db.prepare("DELETE FROM sync_state WHERE portfolio_id = ?").run(portfolioId);
      db.prepare("DELETE FROM search_fts WHERE portfolio_id = ?").run(portfolioId);
      db.prepare("DELETE FROM portfolios WHERE id = ?").run(portfolioId);
      portfolioRemoved = true;

      const next = db.prepare("SELECT id FROM portfolios LIMIT 1").get() as
        | { id: string }
        | undefined;
      if (next) setMeta(db, "active_portfolio", next.id);
      else db.prepare("DELETE FROM hub_meta WHERE key = 'active_portfolio'").run();
    }
  });

  run();
  return { removed, notFound, elementsRemoved, findingsRemoved, portfolioRemoved };
}

export function writeFindings(db: Db, portfolioId: string, findings: Finding[]): void {
  const run = db.transaction(() => {
    db.prepare("DELETE FROM findings WHERE portfolio_id = ?").run(portfolioId);
    const stmt = db.prepare(
      `INSERT INTO findings (id, portfolio_id, rule_id, category, severity, title, detail,
          remediation, module, element, node, line, snippet, evidence)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(portfolio_id, id) DO NOTHING`,
    );
    for (const f of findings) {
      stmt.run(
        f.id,
        portfolioId,
        f.ruleId,
        f.category,
        f.severity,
        f.title,
        f.detail,
        f.remediation,
        f.module,
        f.element ?? null,
        f.node ?? null,
        f.line ?? null,
        f.snippet ?? null,
        JSON.stringify(f.evidence ?? []),
      );
    }
  });
  run();
}

export interface ClearResult {
  portfolios: number;
  modules: number;
  findings: number;
  elements: number;
  searchRows: number;
}

/**
 * Empties the whole cache: every portfolio, including the demo one, and
 * everything derived from it.
 *
 * This is what "clear everything" has to mean for a tool whose tabs all read
 * the same cache. Removing the modules you imported leaves whatever else was
 * cached — the demo portfolio, an earlier sync — and the overview, findings,
 * architecture, flows and data model keep answering from that, which reads as
 * if your files were still there. So this clears the lot and records that it
 * happened, because an empty cache the hub quietly re-seeds is not empty.
 */
export function clearCache(db: Db): ClearResult {
  const count = (table: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

  const before: ClearResult = {
    portfolios: count("portfolios"),
    modules: count("modules"),
    findings: count("findings"),
    elements: count("elements"),
    searchRows: count("search_fts"),
  };

  const tables = [
    "search_fts",
    "findings",
    "extraction_gaps",
    "code_fragments",
    "foreign_keys",
    "entity_indexes",
    "attributes",
    "entities",
    "entity_ops",
    "nodes",
    "elements",
    "module_deps",
    "modules",
    "sync_state",
    "token_ledger",
    "portfolios",
  ];

  const run = db.transaction(() => {
    for (const table of tables) db.prepare(`DELETE FROM ${table}`).run();
    db.prepare("DELETE FROM hub_meta WHERE key = 'active_portfolio'").run();
    setMeta(db, "cleared_at", new Date().toISOString());
  });
  run();

  return before;
}
