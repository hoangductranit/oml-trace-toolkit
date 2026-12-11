import crypto from "node:crypto";
import path from "node:path";
import type { OmlModule, Platform } from "../types";
import { emptyModule, inferKindFromName, inferLayerFromName } from "./module-shell";
import { buildModuleFromFragments } from "./oml-fragments";
import { findElements, looksLikeXml } from "./xml";

/**
 * Reads a module model exported as XML.
 *
 * Any XML that uses the OutSystems element tags works here: an OutDoc export, a
 * fragment recovered from an `.oml`, or the XML a sync connector saved next to
 * the cache. One file may describe several modules, so each `<Module>` /
 * `<eSpace>` element becomes its own module and a file without one is treated as
 * a single module named after the file.
 */
export interface XmlParseOptions {
  fileName: string;
  platform?: Platform;
  app?: string;
}

export function parseOutDocXml(xml: string, opts: XmlParseOptions): OmlModule[] {
  if (!looksLikeXml(xml)) return [];

  // Element search is case-insensitive, so `eSpace` and `Espace` are the same
  // search: running both found every module twice.
  const containers = [...findElements(xml, "Module"), ...findElements(xml, "eSpace")];

  const digest = (value: string) =>
    crypto.createHash("sha256").update(value).digest("hex").slice(0, 16);

  if (containers.length === 0) {
    const name = path.basename(opts.fileName).replace(/\.xml$/i, "");
    const shell = emptyModule({
      key: `xml:${digest(opts.fileName + xml.length)}`,
      name,
      platform: opts.platform ?? "O11",
      kind: inferKindFromName(name),
      layer: inferLayerFromName(name),
      app: opts.app,
      sourceKind: "outdoc-xml",
      sourcePath: opts.fileName,
    });
    return [buildModuleFromFragments(shell, [{ name: opts.fileName, xml }])];
  }

  return containers.map((container) => {
    const name =
      container.attrs.Name ?? container.attrs.name ?? path.basename(opts.fileName, ".xml");
    const platform: Platform =
      opts.platform ?? (/odc/i.test(container.attrs.Platform ?? "") ? "ODC" : "O11");

    const shell = emptyModule({
      key: `xml:${digest(`${opts.fileName}:${name}`)}`,
      name,
      platform,
      kind: inferKindFromName(name),
      layer: inferLayerFromName(name),
      app: container.attrs.Application ?? container.attrs.App ?? opts.app,
      sourceKind: "outdoc-xml",
      sourcePath: opts.fileName,
    });
    shell.description = container.attrs.Description;
    shell.revision = Number(container.attrs.Version ?? container.attrs.Revision ?? "") || undefined;

    return buildModuleFromFragments(shell, [{ name: opts.fileName, xml: container.inner }]);
  });
}
