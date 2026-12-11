/**
 * Canonical multi-OML intermediate representation.
 *
 * Everything the hub knows about an OutSystems 11 or ODC module is normalised into
 * these shapes, whichever way it arrived (Service Studio MCP, Service Center,
 * LifeTime, ODC APIs, or a file dropped on the hub). The analyzer, graph builders,
 * investigator and SQLite indexer only ever read this model, never a raw payload.
 */

export type Platform = "O11" | "ODC";

/**
 * Where a module sits in its platform's own architecture model.
 *
 * The first four are Architecture Canvas layers and apply to OutSystems 11
 * only, with Theme as the support role the house pattern adds. ODC has no
 * Canvas: an ODC asset is an `App` or a `Library`, and that distinction is what
 * governs coupling there, so the Canvas rules never run against one.
 */
export type LayerRole =
  | "EndUser"
  | "Orchestration"
  | "Core"
  | "Foundation"
  | "Library"
  | "Theme"
  | "App"
  | "Unknown";

export type ModuleKind =
  | "Reactive"
  | "Traditional"
  | "Mobile"
  | "Service"
  | "Library"
  | "Theme"
  // The four shapes an ODC asset comes in, plus mobile as its own kind.
  | "ODCApp"
  | "ODCMobileApp"
  | "ODCAgenticApp"
  | "ODCLibrary"
  | "ODCMobileLibrary"
  | "Unknown";

/** How a module reached the local cache. Drives the extraction-depth warnings. */
export type SourceKind =
  | "o11-service-studio-mcp"
  | "o11-service-center"
  | "o11-lifetime-source"
  | "odc-asset-repository"
  | "odc-mcp"
  | "odc-studio-autosave"
  | "odc-studio-file"
  | "oml-binary"
  | "package-zip"
  | "outdoc-xml"
  | "snapshot-json"
  | "demo";

export type EntityOpKind = "Read" | "Create" | "Update" | "Delete";

export type DeleteRule = "Protect" | "Delete" | "Ignore";

export type ActionKind =
  | "Client"
  | "Server"
  | "Service"
  | "ScreenAction"
  | "DataAction"
  | "Function"
  | "Timer";

export type FlowNodeKind =
  | "Start"
  | "End"
  | "Assign"
  | "If"
  | "Switch"
  | "ForEach"
  | "Aggregate"
  | "SQL"
  | "JavaScript"
  | "ExecuteAction"
  | "ExceptionHandler"
  | "RaiseError"
  | "CommitTransaction"
  | "RestCall"
  | "Destination"
  | "Comment";

export type CodeLang = "sql" | "css" | "javascript" | "csharp";

export type OwnerKind =
  | "Screen"
  | "Block"
  | "Theme"
  | "Module"
  | "Action"
  | "Required"
  | "Entity";

export interface Attribute {
  name: string;
  dataType: string;
  isMandatory?: boolean;
  length?: number;
  isIdentifier?: boolean;
  /** Marks personal or otherwise sensitive data, used by the exposure rules. */
  isSensitive?: boolean;
  description?: string;
}

export interface EntityIndex {
  name: string;
  attributes: string[];
  isUnique?: boolean;
}

export interface ForeignKey {
  attribute: string;
  targetEntity: string;
  targetModule?: string;
  deleteRule: DeleteRule;
}

export interface Entity {
  name: string;
  isPublic: boolean;
  isStatic?: boolean;
  /** O11 "Expose Read Only"; ODC entities expose read-only by default. */
  exposeReadOnly?: boolean;
  description?: string;
  /** Rough volume class, used by performance heuristics when known. */
  volume?: "small" | "medium" | "large";
  attributes: Attribute[];
  indexes: EntityIndex[];
  foreignKeys: ForeignKey[];
}

export interface Structure {
  name: string;
  isPublic: boolean;
  description?: string;
  attributes: Attribute[];
}

export interface EntityOp {
  entity: string;
  entityModule?: string;
  op: EntityOpKind;
}

export interface SqlPayload {
  name: string;
  query: string;
  /** Parameters bound with @Param. */
  parameters?: string[];
  /** Parameters marked Expand Inline, which are concatenated into the statement. */
  expandInline?: string[];
  outputEntities?: string[];
  maxRecords?: number;
}

export interface AggregatePayload {
  name: string;
  sources: string[];
  joins?: string[];
  filters?: string[];
  sorts?: string[];
  maxRecords?: number;
  /** Attributes actually fetched; empty means "all attributes". */
  attributes?: string[];
}

export interface ScriptPayload {
  name: string;
  code?: string;
  extracted: boolean;
  reason?: string;
}

export interface FlowNode {
  id: string;
  kind: FlowNodeKind;
  label: string;
  /**
   * Deterministic ordinal within the owning element, so findings and traces can
   * cite a stable "line" the way Service Studio numbers a flow.
   */
  line: number;
  targets: string[];
  parentId?: string;
  sql?: SqlPayload;
  aggregate?: AggregatePayload;
  script?: ScriptPayload;
  call?: { module?: string; action: string };
  rest?: { endpoint: string; method: string; isExposed?: boolean };
  entityOps?: EntityOp[];
  /** Role names checked by this node (CheckRole / GetUserId style guards). */
  rolesChecked?: string[];
  note?: string;
}

export interface Parameter {
  name: string;
  dataType: string;
  direction: "In" | "Out";
  isMandatory?: boolean;
}

export interface LocalVariable {
  name: string;
  dataType: string;
}

export interface ActionEl {
  name: string;
  kind: ActionKind;
  isPublic: boolean;
  /** Screen or block that owns a screen action; empty for module-level logic. */
  owner?: string;
  description?: string;
  isFunction?: boolean;
  parameters: Parameter[];
  variables: LocalVariable[];
  nodes: FlowNode[];
  /** Timer-only: schedule text and configured timeout in minutes. */
  schedule?: string;
  timeoutMinutes?: number;
}

export interface WidgetSummary {
  name: string;
  kind: string;
  /** Inline style attribute, if the developer set one. */
  inlineStyle?: string;
  isMandatory?: boolean;
  bindsTo?: string;
  cssClasses?: string[];
}

export interface ScreenEl {
  name: string;
  kind: "Screen" | "Block";
  flow?: string;
  description?: string;
  isPublic?: boolean;
  roles: string[];
  /** True when the screen is reachable without authentication. */
  anonymous?: boolean;
  /** Screen is a deliberate public landing page (login, signup, public portal). */
  isPublicByDesign?: boolean;
  widgets: WidgetSummary[];
  aggregates: AggregatePayload[];
  /** Names of the screen actions defined on this screen or block. */
  actions: string[];
  hasEmptyState?: boolean;
  hasLoadingState?: boolean;
  hasErrorHandling?: boolean;
  /** Writes data, so anonymous access is a stronger smell. */
  writesData?: boolean;
}

export interface RoleEl {
  name: string;
  isPublic?: boolean;
  description?: string;
}

export interface RestEndpoint {
  name: string;
  method: string;
  path: string;
  /** Exposed REST API (server side) versus a consumed one. */
  isExposed: boolean;
  requiresAuthentication?: boolean;
  description?: string;
}

export interface CodeFragment {
  /** Unique within its module. */
  name: string;
  lang: CodeLang;
  owner: string;
  ownerKind: OwnerKind;
  code?: string;
  /** False when the source fragment could not be read (encrypted .oml, for example). */
  extracted: boolean;
  reason?: string;
  /** Flow node this fragment belongs to, when it came from a JavaScript or SQL node. */
  nodeId?: string;
  elementName?: string;
}

export interface SettingEl {
  name: string;
  /** Site Property (O11) or Setting (ODC). */
  value?: string;
  isSecret?: boolean;
  description?: string;
}

export interface ModuleDependency {
  /** Producer module name. */
  module: string;
  /** Producer platform, when the producer is known to the hub. */
  elements?: string[];
  kind?: "Entity" | "Action" | "Screen" | "Block" | "Structure" | "Role" | "Theme" | "Mixed";
}

export interface ExtractionGap {
  /** Fragment or area that could not be read. */
  area: string;
  reason: string;
  /** What the user should do to close the gap. */
  remedy: string;
}

export interface OmlModule {
  /** Stable key: asset key on ODC, module key on O11, or a deterministic hash. */
  key: string;
  name: string;
  displayName?: string;
  platform: Platform;
  kind: ModuleKind;
  /** Application (O11) or app/library name (ODC). */
  app?: string;
  layer: LayerRole;
  description?: string;
  revision?: number;
  digest?: string;
  lastModifiedBy?: string;
  lastModifiedAt?: string;
  sourceKind: SourceKind;
  sourcePath?: string;
  /** Uncompressed module size in bytes, when the source knows it. */
  sizeBytes?: number;
  extractionGaps: ExtractionGap[];
  dependencies: ModuleDependency[];
  entities: Entity[];
  structures: Structure[];
  screens: ScreenEl[];
  actions: ActionEl[];
  roles: RoleEl[];
  restEndpoints: RestEndpoint[];
  settings: SettingEl[];
  codeFragments: CodeFragment[];
  /** True when the module defines a global exception handler flow. */
  hasGlobalExceptionHandler?: boolean;
}

export interface Portfolio {
  /** Workspace id, e.g. "o11-demo" or a synced environment id. */
  id: string;
  name: string;
  modules: OmlModule[];
  syncedAt?: string;
  environment?: {
    platform: Platform;
    host?: string;
    stage?: string;
  };
}

/* ------------------------------------------------------------------ findings */

export type FindingCategory =
  | "Architecture"
  | "Logic"
  | "SQL"
  | "CSS"
  | "JavaScript"
  | "Security"
  | "WhatIMissed"
  | "Extraction";

export type Severity = "Critical" | "High" | "Medium" | "Low";

export interface Finding {
  /** Deterministic id so the same defect keeps the same id across runs. */
  id: string;
  ruleId: string;
  category: FindingCategory;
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
}

/* ------------------------------------------------------------- investigation */

export type SymptomClass =
  | "Performance"
  | "Security"
  | "DataCorrectness"
  | "Database"
  | "Css"
  | "JavaScript"
  | "Integration"
  | "Crash"
  | "Unknown";

export interface TraceHop {
  module: string;
  element: string;
  node?: string;
  kind: string;
  line?: number;
  detail?: string;
}

export interface Suspect {
  rank: number;
  /** 0-100, from rule severity, symptom match and retrieval score. */
  confidence: number;
  title: string;
  why: string;
  module: string;
  element?: string;
  node?: string;
  line?: number;
  category: FindingCategory;
  severity: Severity;
  snippet?: string;
  /** Cross-OML path that reaches this suspect. */
  trace: TraceHop[];
  assumptions: string[];
  verify: string[];
  findingIds: string[];
}

export interface Investigation {
  issue: string;
  symptomClasses: SymptomClass[];
  keywords: string[];
  scopeModules: string[];
  entryPoints: TraceHop[];
  suspects: Suspect[];
  notes: string[];
  /** Deterministic engine, so this is always zero. */
  aiTokensUsed: 0;
}
