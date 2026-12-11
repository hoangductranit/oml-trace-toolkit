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
  "AgentDefinition",
  "AIModelConnection",
  "KnowledgeBase",
  "LowCodeLibrary",
  "WidgetLibrary",
  "ExtensionLibrary",
  "MobileLibrary",
];

const O11_TOKENS = [
  "eSpace",
  "ESpaceName",
  "ServiceCenter",
  "LifeTime",
  "RichWidgets",
  "OutSystemsUIWeb",
  "WebFlow",
];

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
 * OutSystems 11 stamps the 11.x platform series into the container header, which
 * is the one unambiguous signal either format carries. Everything else is a
 * token found in the readable part of the file, and when nothing is found the
 * verdict is `Unknown` — an ODC asset whose header says nothing is not promoted
 * to ODC on hope.
 */
export function classifyOml(inspection: OmlInspection, name: string): PlatformVerdict {
  const evidence: string[] = [];
  const text = haystack(inspection);

  if (inspection.versionHint && /^11\./.test(inspection.versionHint)) {
    evidence.push(
      `the container header reports platform version ${inspection.versionHint}, and the 11.x series is OutSystems 11`,
    );
    return { platform: "O11", evidence };
  }

  const odcHits = found(text, ODC_TOKENS);
  const o11Hits = found(text, O11_TOKENS);

  if (odcHits.length > 0 && o11Hits.length === 0) {
    evidence.push(`the file carries ODC-only markers (${odcHits.slice(0, 3).join(", ")})`);
    const kind = odcAssetKind(name, text);
    evidence.push(`its markers and name read as an ODC ${ODC_ASSET_LABEL[kind]}`);
    return { platform: "ODC", assetKind: kind, evidence };
  }

  if (o11Hits.length > 0) {
    evidence.push(`the file carries OutSystems 11 markers (${o11Hits.slice(0, 3).join(", ")})`);
    return { platform: "O11", evidence };
  }

  if (odcHits.length > 0) {
    evidence.push(
      `the file carries both ODC markers (${odcHits.slice(0, 2).join(", ")}) and OutSystems 11 markers (${o11Hits.slice(0, 2).join(", ")})`,
    );
    return { platform: "Unknown", evidence };
  }

  evidence.push(
    inspection.fragments.length === 0
      ? "the model is encrypted and the readable header names neither platform"
      : "nothing in the readable part of the file names either platform",
  );
  return { platform: "Unknown", evidence };
}
