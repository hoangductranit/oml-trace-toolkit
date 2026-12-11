/**
 * The local architecture map.
 *
 * Every module the hub has ever seen is flattened into these tables so that the
 * web UI, the audit rules and the CLI can answer questions with a single indexed
 * query instead of walking a module payload. `search_fts` is a standalone FTS5
 * table (not external-content) because delta refresh deletes a module's rows by
 * module name, which a contentless table cannot do.
 */
export const SCHEMA_VERSION = 1;

export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS hub_meta (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS portfolios (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  platform   TEXT,
  host       TEXT,
  stage      TEXT,
  synced_at  TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS modules (
  key                          TEXT PRIMARY KEY,
  portfolio_id                 TEXT NOT NULL,
  name                         TEXT NOT NULL,
  display_name                 TEXT,
  platform                     TEXT NOT NULL,
  kind                         TEXT,
  app                          TEXT,
  layer                        TEXT,
  description                  TEXT,
  revision                     INTEGER,
  digest                       TEXT,
  last_modified_by             TEXT,
  last_modified_at             TEXT,
  source_kind                  TEXT,
  source_path                  TEXT,
  size_bytes                   INTEGER,
  has_global_exception_handler INTEGER DEFAULT 0,
  indexed_at                   TEXT
);
CREATE INDEX IF NOT EXISTS idx_modules_portfolio ON modules(portfolio_id, name);

CREATE TABLE IF NOT EXISTS module_deps (
  portfolio_id  TEXT NOT NULL,
  consumer      TEXT NOT NULL,
  producer      TEXT NOT NULL,
  kind          TEXT,
  elements_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_deps_consumer ON module_deps(portfolio_id, consumer);
CREATE INDEX IF NOT EXISTS idx_deps_producer ON module_deps(portfolio_id, producer);

CREATE TABLE IF NOT EXISTS elements (
  portfolio_id TEXT NOT NULL,
  module       TEXT NOT NULL,
  name         TEXT NOT NULL,
  kind         TEXT NOT NULL,
  sub_kind     TEXT,
  owner        TEXT,
  is_public    INTEGER DEFAULT 0,
  description  TEXT,
  roles        TEXT,
  meta_json    TEXT
);
CREATE INDEX IF NOT EXISTS idx_elements_module ON elements(portfolio_id, module, kind);
CREATE INDEX IF NOT EXISTS idx_elements_name ON elements(portfolio_id, name);

CREATE TABLE IF NOT EXISTS nodes (
  portfolio_id TEXT NOT NULL,
  module       TEXT NOT NULL,
  element      TEXT NOT NULL,
  node_id      TEXT NOT NULL,
  kind         TEXT NOT NULL,
  label        TEXT,
  line         INTEGER,
  parent_id    TEXT,
  targets_json TEXT,
  call_module  TEXT,
  call_action  TEXT,
  meta_json    TEXT
);
CREATE INDEX IF NOT EXISTS idx_nodes_element ON nodes(portfolio_id, module, element);
CREATE INDEX IF NOT EXISTS idx_nodes_call ON nodes(portfolio_id, call_action);

CREATE TABLE IF NOT EXISTS entity_ops (
  portfolio_id  TEXT NOT NULL,
  module        TEXT NOT NULL,
  element       TEXT NOT NULL,
  node_id       TEXT,
  entity        TEXT NOT NULL,
  entity_module TEXT,
  op            TEXT NOT NULL,
  line          INTEGER
);
CREATE INDEX IF NOT EXISTS idx_entity_ops_entity ON entity_ops(portfolio_id, entity);

CREATE TABLE IF NOT EXISTS entities (
  portfolio_id     TEXT NOT NULL,
  module           TEXT NOT NULL,
  name             TEXT NOT NULL,
  is_public        INTEGER DEFAULT 0,
  is_static        INTEGER DEFAULT 0,
  expose_read_only INTEGER,
  description      TEXT,
  volume           TEXT
);
CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(portfolio_id, name);

CREATE TABLE IF NOT EXISTS attributes (
  portfolio_id  TEXT NOT NULL,
  module        TEXT NOT NULL,
  entity        TEXT NOT NULL,
  name          TEXT NOT NULL,
  data_type     TEXT,
  is_mandatory  INTEGER DEFAULT 0,
  is_sensitive  INTEGER DEFAULT 0,
  is_identifier INTEGER DEFAULT 0,
  length        INTEGER
);
CREATE INDEX IF NOT EXISTS idx_attributes_entity ON attributes(portfolio_id, module, entity);

CREATE TABLE IF NOT EXISTS entity_indexes (
  portfolio_id TEXT NOT NULL,
  module       TEXT NOT NULL,
  entity       TEXT NOT NULL,
  name         TEXT,
  attributes   TEXT,
  is_unique    INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_entity_indexes_entity ON entity_indexes(portfolio_id, module, entity);

CREATE TABLE IF NOT EXISTS foreign_keys (
  portfolio_id  TEXT NOT NULL,
  module        TEXT NOT NULL,
  entity        TEXT NOT NULL,
  attribute     TEXT NOT NULL,
  target_entity TEXT NOT NULL,
  target_module TEXT,
  delete_rule   TEXT
);
CREATE INDEX IF NOT EXISTS idx_fk_entity ON foreign_keys(portfolio_id, module, entity);
CREATE INDEX IF NOT EXISTS idx_fk_target ON foreign_keys(portfolio_id, target_entity);

CREATE TABLE IF NOT EXISTS code_fragments (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  portfolio_id TEXT NOT NULL,
  module       TEXT NOT NULL,
  name         TEXT NOT NULL,
  lang         TEXT NOT NULL,
  owner        TEXT,
  owner_kind   TEXT,
  element_name TEXT,
  node_id      TEXT,
  code         TEXT,
  extracted    INTEGER DEFAULT 1,
  reason       TEXT,
  line_count   INTEGER
);
CREATE INDEX IF NOT EXISTS idx_fragments_module ON code_fragments(portfolio_id, module, lang);

CREATE TABLE IF NOT EXISTS extraction_gaps (
  portfolio_id TEXT NOT NULL,
  module       TEXT NOT NULL,
  area         TEXT,
  reason       TEXT,
  remedy       TEXT
);

CREATE TABLE IF NOT EXISTS findings (
  id           TEXT NOT NULL,
  portfolio_id TEXT NOT NULL,
  rule_id      TEXT NOT NULL,
  category     TEXT NOT NULL,
  severity     TEXT NOT NULL,
  title        TEXT NOT NULL,
  detail       TEXT,
  remediation  TEXT,
  module       TEXT NOT NULL,
  element      TEXT,
  node         TEXT,
  line         INTEGER,
  snippet      TEXT,
  evidence     TEXT,
  PRIMARY KEY (portfolio_id, id)
);
CREATE INDEX IF NOT EXISTS idx_findings_module ON findings(portfolio_id, module);
CREATE INDEX IF NOT EXISTS idx_findings_category ON findings(portfolio_id, category, severity);

CREATE TABLE IF NOT EXISTS sync_state (
  portfolio_id TEXT NOT NULL,
  module_key   TEXT NOT NULL,
  module_name  TEXT NOT NULL,
  revision     INTEGER,
  digest       TEXT,
  source_kind  TEXT,
  synced_at    TEXT,
  PRIMARY KEY (portfolio_id, module_key)
);

CREATE TABLE IF NOT EXISTS token_ledger (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  portfolio_id     TEXT NOT NULL,
  op               TEXT NOT NULL,
  modules          INTEGER DEFAULT 0,
  elements         INTEGER DEFAULT 0,
  ai_tokens_used   INTEGER DEFAULT 0,
  raw_mcp_estimate INTEGER DEFAULT 0,
  at               TEXT
);

CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5(
  text,
  title,
  kind         UNINDEXED,
  module       UNINDEXED,
  element      UNINDEXED,
  node         UNINDEXED,
  line         UNINDEXED,
  portfolio_id UNINDEXED
);
`;
