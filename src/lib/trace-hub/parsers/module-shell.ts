import type { LayerRole, ModuleKind, OmlModule, Platform, SourceKind } from "../types";

export interface ModuleShellInput {
  key: string;
  name: string;
  platform: Platform;
  kind?: ModuleKind;
  layer?: LayerRole;
  app?: string;
  sourceKind: SourceKind;
  sourcePath?: string;
}

/** An empty module, so every parser starts from the same complete shape. */
export function emptyModule(input: ModuleShellInput): OmlModule {
  return {
    key: input.key,
    name: input.name,
    displayName: input.name,
    platform: input.platform,
    kind: input.kind ?? "Unknown",
    layer: input.layer ?? "Unknown",
    app: input.app,
    sourceKind: input.sourceKind,
    sourcePath: input.sourcePath,
    extractionGaps: [],
    dependencies: [],
    entities: [],
    structures: [],
    screens: [],
    actions: [],
    roles: [],
    restEndpoints: [],
    settings: [],
    codeFragments: [],
  };
}

/**
 * The house naming convention (`_UI`, `_CW`, `_BL`, `_CS`, `_IS`, `_TH`, `_LIB`)
 * is the only layer hint a bare file carries. A module that follows no convention
 * stays `Unknown` rather than being guessed into a layer, and the architecture
 * rules report that separately.
 */
export function inferLayerFromName(name: string): LayerRole {
  const upper = name.toUpperCase();
  if (/(_TH|_THEME)$/.test(upper)) return "Theme";
  if (/(_LIB|_UTILS?|_PATTERNS?)$/.test(upper)) return "Library";
  if (/(_UI|_FE|_FRONTEND|_PORTAL|_APP)$/.test(upper)) return "EndUser";
  if (/(_CW|_BL|_ORCH|_PROCESS)$/.test(upper)) return "Orchestration";
  if (/(_CS|_CORE|_CORESERVICES?)$/.test(upper)) return "Core";
  if (/(_IS|_INT|_INTEGRATION|_API|_EXT)$/.test(upper)) return "Foundation";
  return "Unknown";
}

/**
 * An ODC asset's place in ODC's own model: it is an app or it is a library.
 *
 * ODC has no Architecture Canvas, so a name like `Claims_CS` means nothing
 * there. Reading a Canvas layer out of an ODC asset's name is how an audit ends
 * up reporting layer violations against a platform that has no layers, which is
 * why this maps from the asset kind and nothing else.
 */
export function odcLayerFor(kind: ModuleKind): LayerRole {
  return kind === "ODCLibrary" || kind === "ODCMobileLibrary" ? "Library" : "App";
}

export function inferKindFromName(name: string): ModuleKind {
  const upper = name.toUpperCase();
  if (/(_TH|_THEME)$/.test(upper)) return "Theme";
  if (/(_LIB)$/.test(upper)) return "Library";
  if (/(_CS|_BL|_IS|_API)$/.test(upper)) return "Service";
  return "Reactive";
}
