import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { odcStudioConnector, discover, studioRoots } from "@/lib/trace-hub/connectors/odc-studio";
import type { ConnectionProfile, ConnectorContext } from "@/lib/trace-hub/connectors/types";

/**
 * Reading the app ODC Studio has open, from this machine.
 *
 * ODC Studio keeps an AutoSave copy of the open app on disk and deletes it when
 * the app closes, which is what makes this connection "the app you have open"
 * rather than "a file you remembered to export". The fake folder below is that
 * folder, so the walk, the naming and the honesty about an unreadable container
 * can be checked without ODC Studio.
 */
let dir: string;
let hub: string;

const ctx: ConnectorContext = { secret: () => undefined };

function profileFor(folder: string): ConnectionProfile {
  return {
    id: "studio-1",
    label: "ODC Studio here",
    platform: "ODC",
    kind: "odc-studio",
    portfolioId: "studio-1",
    localPath: folder,
    createdAt: new Date().toISOString(),
  };
}

/** A readable ODC model, as generated source would carry it. */
const MODEL_XML =
  `<eSpace xmlns="http://www.outsystems.com/" Name="KidStart">` +
  `<Entity Name="Child" IsPublic="true"><Attribute Name="Id" DataType="Long Integer"/>` +
  `<Attribute Name="FullName" DataType="Text" IsMandatory="true"/></Entity>` +
  `<Screen Name="Enrol" Flow="MainFlow"/>` +
  `<Action Name="CreateEnrolment" Kind="Server" IsPublic="true"/>` +
  `</eSpace>`;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "odc-studio-"));
  hub = fs.mkdtempSync(path.join(os.tmpdir(), "odc-studio-hub-"));
  process.env.TRACE_HUB_DIR = hub;

  // ODC Studio's own shape: an AutoSave folder holding the open app.
  fs.mkdirSync(path.join(dir, "AutoSave"), { recursive: true });
  fs.writeFileSync(path.join(dir, "AutoSave", "KidStart.bak"), MODEL_XML);
  fs.writeFileSync(path.join(dir, "ignore-me.txt"), "not a model");
  fs.writeFileSync(path.join(dir, "tiny.oml"), "no");
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(hub, { recursive: true, force: true });
  delete process.env.TRACE_HUB_DIR;
});

describe("finding what ODC Studio left on this machine", () => {
  it("looks where ODC Studio keeps things on this platform", () => {
    const roots = studioRoots();
    expect(roots.length).toBeGreaterThan(0);
    if (process.platform === "win32") {
      expect(roots.join("|")).toMatch(/ODC Studio/);
    }
  });

  it("names the app from the AutoSave file and marks it as the open one", () => {
    const { files } = discover(profileFor(dir));
    expect(files.map((f) => f.name)).toContain("KidStart");
    expect(files.find((f) => f.name === "KidStart")?.autoSave).toBe(true);
  });

  it("leaves alone what is not a model, and what is too small to be one", () => {
    const { files } = discover(profileFor(dir));
    expect(files.map((f) => path.basename(f.file))).not.toContain("ignore-me.txt");
    expect(files.map((f) => path.basename(f.file))).not.toContain("tiny.oml");
  });

  it("says a folder is not on this machine rather than inventing a listing", () => {
    const { roots } = discover(profileFor(path.join(dir, "nowhere")));
    expect(roots[0]).toMatchObject({ exists: false, files: 0 });
  });
});

describe("listing before reading", () => {
  it("offers the app with where it came from and when it was saved", async () => {
    const catalog = await odcStudioConnector.listAssets!(profileFor(dir), ctx);
    const asset = catalog.assets.find((a) => a.name === "KidStart");
    expect(asset?.platform).toBe("ODC");
    expect(asset?.kind).toMatch(/AutoSave/);
    expect(asset?.description).toContain("KidStart.bak");
    expect(catalog.notes.join(" ")).toMatch(/ODC Studio (is|does not appear)/);
  });
});

describe("reading the app", () => {
  it("reads the AutoSave copy as the .oml it is", async () => {
    const result = await odcStudioConnector.fetchPortfolio(profileFor(dir), {
      ...ctx,
      include: ["KidStart"],
    });
    const read = result.portfolio.modules.find((m) => m.name === "KidStart");
    expect(read?.platform).toBe("ODC");
    expect(read?.sourceKind).toBe("odc-studio-autosave");
    expect(read?.entities.map((e) => e.name)).toEqual(["Child"]);
    expect(read?.screens.map((s) => s.name)).toEqual(["Enrol"]);
    expect(result.notes.join("\n")).toContain("ODC Studio's copy of the open app");
  });

  it("reads only the app that was picked", async () => {
    fs.writeFileSync(path.join(dir, "AutoSave", "StaffRoster.bak"), MODEL_XML.replace(/KidStart/g, "StaffRoster"));
    const result = await odcStudioConnector.fetchPortfolio(profileFor(dir), {
      ...ctx,
      include: ["StaffRoster"],
    });
    expect(result.portfolio.modules.map((m) => m.name)).toEqual(["StaffRoster"]);
  });

  it("says plainly when there is nothing of ODC Studio's to read", async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "odc-studio-empty-"));
    await expect(
      odcStudioConnector.fetchPortfolio(
        { ...profileFor(empty), localPath: empty },
        ctx,
      ),
    ).rejects.toThrow(/Nothing of ODC Studio's was found/);
    fs.rmSync(empty, { recursive: true, force: true });
  });

  it("reports an unreadable container as a gap instead of an empty app", async () => {
    // A container with a plausible header and random payload: what an encrypted
    // export looks like to any reader.
    const header = Buffer.from("OML\u00001.2.3\u0000", "latin1");
    const payload = Buffer.from(
      Array.from({ length: 4096 }, (_, index) => (index * 7919 + 13) % 256),
    );
    fs.writeFileSync(path.join(dir, "AutoSave", "Sealed.bak"), Buffer.concat([header, payload]));

    const result = await odcStudioConnector.fetchPortfolio(profileFor(dir), {
      ...ctx,
      include: ["Sealed"],
    });
    const read = result.portfolio.modules.find((m) => m.name === "Sealed");
    expect(read?.extractionGaps.length ?? 0).toBeGreaterThan(0);
    expect(read?.entities).toEqual([]);
  });

  it("reads a file the person saved themselves, not only an AutoSave", async () => {
    fs.writeFileSync(path.join(dir, "ParentPortal.xml"), MODEL_XML.replace(/KidStart/g, "ParentPortal"));

    const result = await odcStudioConnector.fetchPortfolio(profileFor(dir), {
      ...ctx,
      include: ["ParentPortal"],
    });
    const read = result.portfolio.modules.find((m) => m.name === "ParentPortal");
    expect(read?.entities.map((e) => e.name)).toEqual(["Child"]);
    expect(read?.sourceKind).toBe("odc-studio-file");
  });
});
