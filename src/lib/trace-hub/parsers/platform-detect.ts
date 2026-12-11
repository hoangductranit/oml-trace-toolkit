import type { ModuleKind, Platform } from "../types";
import type { OmlInspection } from "./oml-binary";

/**
 * Telling an ODC asset from a traditional OutSystems 11 module, and saying which
 * kind of ODC asset it is.
 *
 * A dropped file is the only place this is a guess at all: a connector is told
 * the asset's type by the platform. So every verdict carries the evidence it was
 * reached on, and "I cannot tell" is a real answer rather than a default. The
 * import policy then decides what to do with each verdict, which is why this
 * module decides nothing itself.
 */
export type OdcAssetKind =
  | "ODCApp"
  | "ODCMobileApp"
  | "ODCAgenticApp"
  | "ODCLibrary"
  | "ODCMobileLibrary";

export interface PlatformVerdict {
  platform: Platform | "Unknown";
  /** Set only when the platform is ODC. */
  assetKind?: OdcAssetKind;
  /** Why, in the order the signals were found. Always populated. */
  evidence: string[];
}

export const ODC_ASSET_LABEL: Record<OdcAssetKind, string> = {
  ODCApp: "app (web)",
  ODCMobileApp: "app (mobile)",
  ODCAgenticApp: "agentic app",
  ODCLibrary: "library",
  ODCMobileLibrary: "mobile library",
};

export const MODULE_KIND_LABEL: Record<ModuleKind, string> = {
  Reactive: "reactive web",
  Traditional: "traditional web",
  Mobile: "mobile",
  Service: "service",
  Library: "library",
  Theme: "theme",
  ...ODC_ASSET_LABEL,
  Unknown: "unknown kind",
};

const ODC_TOKENS = [
  "OutSystemsDeveloperCloud",
  "OutSystems Developer Cloud",
  "outsystems.dev",
  "ODCStudio",
  "ODC Studio",
  "AgentDefinition",
  "AIModelConnection",
  "KnowledgeBase",
  "LowCodeLibrary",
  "WidgetLibrary",
  "ExtensionLibrary",
  "MobileLibrary",
  "AssetType",
  "assetKey",
];

/**
 * Markers only OutSystems 11 has. Service Center and LifeTime are O11's own
 * consoles, RichWidgets and OutSystemsUIWeb are O11-only libraries, and a
 * traditional web module's own element names (WebScreen, WebBlock) exist in no
 * ODC asset.
 */
const O11_TOKENS = [
  "ServiceCenter",
  "LifeTime",
  "RichWidgets",
  "OutSystemsUIWeb",
  "WebScreen",
  "WebBlock",
  "ExtensionReference",
];

/**
 * Names both platforms use, so finding one proves nothing.
 *
 * `eSpace` is the first thing you see in any OML of either platform: ODC's model
 * descends from the same metamodel, so its files say `eSpace` too. Treating that
 * as an OutSystems 11 marker is what made an ODC asset come back as
 * "traditional", so these are kept apart and reported as what they are.
 */
const SHARED_TOKENS = ["eSpace", "ESpaceName", "WebFlow", "MainFlow", "Entity", "Screen"];

const AGENTIC_TOKENS = ["AgentDefinition", "AIModelConnection", "KnowledgeBase", "AgentTool"];
const MOBILE_TOKENS = ["MobileApp", "NativeShell", "CordovaPlugin", "MobilePlatform", "PWA"];

function haystack(inspection: OmlInspection): string {
  return [
    inspection.headerText ?? "",
    ...inspection.strings.slice(0, 2000),
    ...inspection.fragments.map((fragment) => fragment.text.slice(0, 4000)),
  ].join("\n");
}

const found = (text: string, tokens: string[]): string[] =>
  tokens.filter((token) => text.toLowerCase().includes(token.toLowerCase()));

/**
 * Which ODC asset kind this is, from the four the platform offers: an app (web
 * or mobile), an agentic app, a library, or a mobile library.
 */
export function odcAssetKind(name: string, text = ""): OdcAssetKind {
  const upper = `${name}`.toUpperCase();
  const agentic =
    found(text, AGENTIC_TOKENS).length > 0 || /\b(AGENT|AGENTIC|AIAGENT)\b|AGENT$/.test(upper);
  const mobile = found(text, MOBILE_TOKENS).length > 0 || /(MOBILE|PHONE|TABLET)/.test(upper);
  const library =
    /MOBILELIBRARY|LOWCODELIBRARY|WIDGETLIBRARY|EXTENSIONLIBRARY|EXTERNALLIBRARY/i.test(text) ||
    /(_LIB|LIBRARY|_CS|_BL|_IS)$/.test(upper);

  if (agentic) return "ODCAgenticApp";
  if (library) return mobile || /MOBILELIBRARY/i.test(text) ? "ODCMobileLibrary" : "ODCLibrary";
  return mobile ? "ODCMobileApp" : "ODCApp";
}

/** Maps the asset type the ODC Portfolio API reports onto the same four kinds. */
export function odcAssetKindFromType(type: string | undefined, name: string): OdcAssetKind {
  const value = (type ?? "").toLowerCase();
  if (/agent/.test(value)) return "ODCAgenticApp";
  if (/mobilelibrary/.test(value)) return "ODCMobileLibrary";
  if (/library/.test(value)) return "ODCLibrary";
  if (/mobile|phone|tablet/.test(value)) return "ODCMobileApp";
  if (/app/.test(value)) return "ODCApp";
  return odcAssetKind(name, type ?? "");
}

/**
 * Reads the platform out of a module export.
 *
 * Only a marker that one platform has and the other cannot settles this. A
 * version in the 11.x series is *not* one of them: ODC's OML descends from the
 * same model, so an ODC asset's container can report a number from that series
 * too, and calling such a file "traditional" on that alone is wrong. So the
 * version is reported as supporting evidence and never decides on its own, and
 * when nothing decisive is there the answer is `Unknown` — which is a refusal
 * that says "I cannot prove this", not "this is OutSystems 11".
 */
export function classifyOml(inspection: OmlInspection, name: string): PlatformVerdict {
  const evidence: string[] = [];
  const text = haystack(inspection);

  const odcHits = found(text, ODC_TOKENS);
  const o11Hits = found(text, O11_TOKENS);
  const sharedHits = found(text, SHARED_TOKENS);
  const version = inspection.versionHint;

  if (odcHits.length > 0 && o11Hits.length === 0) {
    evidence.push(`the file carries ODC-only markers (${odcHits.slice(0, 3).join(", ")})`);
    const kind = odcAssetKind(name, text);
    evidence.push(`its markers and name read as an ODC ${ODC_ASSET_LABEL[kind]}`);
    return { platform: "ODC", assetKind: kind, evidence };
  }

  if (o11Hits.length > 0 && odcHits.length === 0) {
    evidence.push(
      `the file carries markers only OutSystems 11 has (${o11Hits.slice(0, 3).join(", ")})`,
    );
    if (version) evidence.push(`its container header reports platform version ${version}`);
    return { platform: "O11", evidence };
  }

  if (odcHits.length > 0 && o11Hits.length > 0) {
    evidence.push(
      `the file carries ODC markers (${odcHits.slice(0, 2).join(", ")}) and OutSystems 11 markers ` +
        `(${o11Hits.slice(0, 2).join(", ")}) at once, so neither is proved`,
    );
    return { platform: "Unknown", evidence };
  }

  // Nothing decisive. Say exactly what was there instead of picking a platform.
  evidence.push(
    inspection.fragments.length === 0
      ? "the model is encrypted, so there is nothing readable in it to name a platform"
      : "nothing in the readable part of the file is specific to either platform",
  );
  if (sharedHits.length > 0) {
    evidence.push(
      `it does carry ${sharedHits.slice(0, 3).join(", ")}, which both ODC and OutSystems 11 use`,
    );
  }
  if (version) {
    evidence.push(
      `its container header reports version ${version}, which the two platforms share a model series for`,
    );
  }
  return { platform: "Unknown", evidence };
}
