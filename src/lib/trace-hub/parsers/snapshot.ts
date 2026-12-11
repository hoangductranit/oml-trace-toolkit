import type { OmlModule, Platform, Portfolio } from "../types";
import { emptyModule } from "./module-shell";

/**
 * Reads a hub snapshot: the JSON the sync connectors write and the format the
 * hub exports. A snapshot is already the canonical model, so this only has to
 * fill in anything an older or hand-written file left out, and keep whatever
 * else it carried.
 */
export interface SnapshotParseResult {
  portfolio?: Portfolio;
  modules: OmlModule[];
  notes: string[];
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function normalizeModule(raw: unknown, fallbackPlatform: Platform): OmlModule | undefined {
  const rec = asRecord(raw);
  const name = typeof rec?.name === "string" ? rec.name : undefined;
  if (!rec || !name) return undefined;

  const platform: Platform = rec.platform === "ODC" ? "ODC" : fallbackPlatform;
  const shell = emptyModule({
    key: typeof rec.key === "string" ? rec.key : `snapshot:${name}`,
    name,
    platform,
    sourceKind: "snapshot-json",
  });

  const merged: OmlModule = { ...shell, ...(rec as Partial<OmlModule>), name, platform };
  merged.sourceKind = (rec.sourceKind as OmlModule["sourceKind"]) ?? "snapshot-json";
  merged.kind = (rec.kind as OmlModule["kind"]) ?? shell.kind;
  merged.layer = (rec.layer as OmlModule["layer"]) ?? shell.layer;

  // Guarantee the array shapes the rest of the hub indexes without checking.
  merged.extractionGaps = Array.isArray(rec.extractionGaps) ? merged.extractionGaps : [];
  merged.dependencies = Array.isArray(rec.dependencies) ? merged.dependencies : [];
  merged.entities = Array.isArray(rec.entities) ? merged.entities : [];
  merged.structures = Array.isArray(rec.structures) ? merged.structures : [];
  merged.screens = Array.isArray(rec.screens) ? merged.screens : [];
  merged.actions = Array.isArray(rec.actions) ? merged.actions : [];
  merged.roles = Array.isArray(rec.roles) ? merged.roles : [];
  merged.restEndpoints = Array.isArray(rec.restEndpoints) ? merged.restEndpoints : [];
  merged.settings = Array.isArray(rec.settings) ? merged.settings : [];
  merged.codeFragments = Array.isArray(rec.codeFragments) ? merged.codeFragments : [];

  for (const action of merged.actions) {
    action.parameters = Array.isArray(action.parameters) ? action.parameters : [];
    action.variables = Array.isArray(action.variables) ? action.variables : [];
    action.nodes = Array.isArray(action.nodes) ? action.nodes : [];
    for (const node of action.nodes) {
      node.targets = Array.isArray(node.targets) ? node.targets : [];
    }
  }
  for (const screen of merged.screens) {
    screen.roles = Array.isArray(screen.roles) ? screen.roles : [];
    screen.widgets = Array.isArray(screen.widgets) ? screen.widgets : [];
    screen.aggregates = Array.isArray(screen.aggregates) ? screen.aggregates : [];
    screen.actions = Array.isArray(screen.actions) ? screen.actions : [];
  }
  for (const entity of merged.entities) {
    entity.attributes = Array.isArray(entity.attributes) ? entity.attributes : [];
    entity.indexes = Array.isArray(entity.indexes) ? entity.indexes : [];
    entity.foreignKeys = Array.isArray(entity.foreignKeys) ? entity.foreignKeys : [];
  }

  return merged;
}

export function parseSnapshot(text: string, fileName: string): SnapshotParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return {
      modules: [],
      notes: [`${fileName} is not valid JSON: ${(error as Error).message}`],
    };
  }

  const root = asRecord(data);
  const rawPortfolio = asRecord(root?.portfolio) ?? root;
  const rawModules = Array.isArray(data)
    ? data
    : Array.isArray(rawPortfolio?.modules)
      ? (rawPortfolio.modules as unknown[])
      : [];

  const fallbackPlatform: Platform =
    asRecord(rawPortfolio?.environment)?.platform === "ODC" ? "ODC" : "O11";

  const modules = rawModules
    .map((m) => normalizeModule(m, fallbackPlatform))
    .filter((m): m is OmlModule => Boolean(m));

  if (modules.length === 0) {
    return { modules: [], notes: [`${fileName} contains no modules.`] };
  }

  const portfolio: Portfolio | undefined =
    typeof rawPortfolio?.id === "string" && typeof rawPortfolio?.name === "string"
      ? {
          id: rawPortfolio.id,
          name: rawPortfolio.name,
          modules,
          syncedAt: typeof rawPortfolio.syncedAt === "string" ? rawPortfolio.syncedAt : undefined,
          environment: asRecord(rawPortfolio.environment) as Portfolio["environment"],
        }
      : undefined;

  return {
    portfolio,
    modules,
    notes: [`${fileName}: ${modules.length} module(s) read from the snapshot.`],
  };
}
