import type { Finding } from "../../types";
import { layerRank, type TraceGraph } from "../../graph";
import { makeFinding } from "../finding";

/**
 * Architecture rules, read across the whole portfolio.
 *
 * These are the findings a single module cannot produce: a reference that points
 * up the layer stack, a cycle between two modules, an end-user module reaching
 * straight into a core entity, a reference that crosses O11 and ODC.
 *
 * The two platforms are judged by their own models. OutSystems 11 follows the
 * Architecture Canvas, so the layer rules below run on O11 modules only. ODC has
 * no Canvas: it has apps and libraries, where an app consuming a library is a
 * deliberate strong dependency and two apps are meant to stay loosely coupled.
 * Those are the ODC rules, and neither set is ever applied to the other
 * platform — a Canvas finding against an ODC app would be noise about a rule
 * that platform does not have.
 */
const LARGE_MODULE_ELEMENTS = 120;
const WIDE_FAN_OUT_MODULES = 4;

/** "1 entity", "3 entities" — a count a reviewer can read out loud. */
const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

const ODC_LIBRARY_KINDS = ["ODCLibrary", "ODCMobileLibrary"];
const isOdcLibrary = (mod: { platform: string; kind: string }) =>
  mod.platform === "ODC" && ODC_LIBRARY_KINDS.includes(mod.kind);
const isOdcApp = (mod: { platform: string; kind: string }) =>
  mod.platform === "ODC" && !ODC_LIBRARY_KINDS.includes(mod.kind);

/**
 * ODC's own architecture model: apps and libraries.
 *
 * An app is a deployable unit of its own. A library exists to be consumed, and
 * consuming one is a compile-time dependency: strong on purpose, and the way
 * reuse is meant to happen. Two apps, on the other hand, should stay loosely
 * coupled — an exposed REST API, an event, a workflow — because a direct
 * element reference between them ties their releases together and removes the
 * independence that made them separate apps.
 *
 * None of this is the Architecture Canvas, and none of these rules looks at a
 * layer.
 */
function odcRules(graph: TraceGraph): Finding[] {
  const findings: Finding[] = [];
  const libraryConsumers = new Map<string, string[]>();

  for (const mod of graph.modules) {
    if (mod.platform !== "ODC") continue;

    for (const dep of mod.dependencies) {
      const producer = graph.moduleByName.get(dep.module.toLowerCase());
      if (!producer || producer.platform !== "ODC") continue;

      /* ODC001: one app consuming another app's elements */
      if (isOdcApp(mod) && isOdcApp(producer)) {
        findings.push(
          makeFinding({
            ruleId: "ODC001",
            category: "Architecture",
            severity: "High",
            title: `${mod.name} consumes elements from the app ${producer.name}`,
            detail:
              "Two ODC apps are separate deployable units, and they are meant to stay loosely coupled. A direct element reference makes this a strong dependency: the two apps have to be released together, a breaking change in one breaks the other, and neither can be retired on its own.",
            remediation: `Keep the coupling loose: move the shared element into a library both apps consume, or have ${producer.name} expose it as a REST API or an event that ${mod.name} calls at runtime.`,
            module: mod.name,
            evidence: [`from ${producer.name}: ${(dep.elements ?? []).join(", ") || "elements not named"}`],
          }),
        );
      }

      /* ODC002: a library that depends on an app */
      if (isOdcLibrary(mod) && isOdcApp(producer)) {
        findings.push(
          makeFinding({
            ruleId: "ODC002",
            category: "Architecture",
            severity: "Critical",
            title: `The library ${mod.name} depends on the app ${producer.name}`,
            detail:
              "A library is consumed by apps, so it must not depend on one. This inverts the dependency: the library cannot be reused anywhere this app is not deployed, and the two can no longer be published independently.",
            remediation: `Pass what ${mod.name} needs in as parameters, or move the shared part out of ${producer.name} into a library that both can consume.`,
            module: mod.name,
            evidence: [`from ${producer.name}: ${(dep.elements ?? []).join(", ") || "elements not named"}`],
          }),
        );
      }

      /* ODC005: a mobile library consumed by something that is not mobile */
      if (producer.kind === "ODCMobileLibrary" && mod.kind !== "ODCMobileApp") {
        findings.push(
          makeFinding({
            ruleId: "ODC005",
            category: "Architecture",
            severity: "High",
            title: `${mod.name} consumes the mobile library ${producer.name}`,
            detail:
              "A mobile library carries mobile-only elements, so only a mobile app can consume it. A reference from anything else cannot resolve, which means either the asset kinds are not what the hub read or this reference is stale.",
            remediation: `Move the shared element into a plain library if both kinds need it, or make ${mod.name} a mobile app if it really is one.`,
            module: mod.name,
            evidence: [`${mod.kind} consuming ${producer.kind}`],
          }),
        );
      }

      if (isOdcLibrary(producer) && isOdcApp(mod)) {
        libraryConsumers.set(producer.name, [...(libraryConsumers.get(producer.name) ?? []), mod.name]);
      }
    }

    /* ODC004: an app with no UI that other assets consume is a library */
    const consumers = [...(graph.moduleConsumers.get(mod.name) ?? [])];
    if (isOdcApp(mod) && mod.screens.length === 0 && consumers.length > 0) {
      findings.push(
        makeFinding({
          ruleId: "ODC004",
          category: "Architecture",
          severity: "Medium",
          title: `${mod.name} is an app with no screens, consumed by ${plural(consumers.length, "other asset", "other assets")}`,
          detail:
            "This asset is only used for its logic or data, which is what a library is for. As an app it is a separate deployable with its own lifecycle, so consumers depend on something that is released as if it had users of its own.",
          remediation: "Make it a library, so the dependency is the strong, intended kind and the asset is versioned for reuse.",
          module: mod.name,
          evidence: consumers,
        }),
      );
    }
  }

  /* ODC003: a library's data model shared across several apps */
  for (const [library, consumers] of libraryConsumers) {
    const producer = graph.moduleByName.get(library.toLowerCase());
    const unique = [...new Set(consumers)];
    if (!producer || unique.length < 2 || producer.entities.length === 0) continue;
    findings.push(
      makeFinding({
        ruleId: "ODC003",
        category: "Architecture",
        severity: "Medium",
        title: `${unique.length} apps share ${plural(producer.entities.length, "entity", "entities")} through the library ${library}`,
        detail:
          "Consuming a library is a strong dependency by design, and entities make it the strongest kind: every one of these apps is bound to this data model, and a breaking change forces all of them to be republished together.",
        remediation: `Keep ${library}'s entities and their public actions stable, change them additively, and republish every consumer deliberately. Where one app needs a model of its own, give it its own entity rather than widening this one.`,
        module: library,
        evidence: unique,
      }),
    );
  }

  return findings;
}

export function architectureRules(graph: TraceGraph): Finding[] {
  const findings: Finding[] = [];

  for (const mod of graph.modules) {
    const consumerRank = layerRank(mod.layer);
    const canvas = mod.platform === "O11";

    for (const dep of mod.dependencies) {
      const producer = graph.moduleByName.get(dep.module.toLowerCase());
      if (!producer) continue;

      /* ARCH001: a reference that points up the layer stack */
      const producerRank = layerRank(producer.layer);
      if (canvas && consumerRank > 0 && producerRank > 0 && producerRank > consumerRank) {
        findings.push(
          makeFinding({
            ruleId: "ARCH001",
            category: "Architecture",
            severity: "High",
            title: `${mod.name} (${mod.layer}) references ${producer.name} (${producer.layer})`,
            detail:
              "A module may only consume modules below it in the Architecture Canvas. This reference points upwards, which couples the layers together and makes either module impossible to deploy on its own.",
            remediation:
              `Move the shared element down into a lower layer, or invert the call so ${producer.name} does not have to be a producer for ${mod.name}.`,
            module: mod.name,
            evidence: [`references ${(dep.elements ?? []).join(", ") || producer.name}`],
          }),
        );
      }

      /* ARCH003: an end-user module reading a core entity directly */
      if (
        canvas &&
        mod.layer === "EndUser" &&
        dep.kind === "Entity" &&
        ["Core", "Foundation"].includes(producer.layer)
      ) {
        findings.push(
          makeFinding({
            ruleId: "ARCH003",
            category: "Architecture",
            severity: "Medium",
            title: `${mod.name} reads ${producer.name} entities directly`,
            detail:
              "The screen module binds to the entity instead of calling the service that owns it, so every change to the data model reaches the UI and business rules can be bypassed.",
            remediation:
              `Expose the read as a public action on ${producer.name} (or an orchestration module) and consume that.`,
            module: mod.name,
            evidence: [`entities: ${(dep.elements ?? []).join(", ")}`],
          }),
        );
      }

      /* ARCH005: a reference across the two platforms */
      if (producer.platform !== mod.platform) {
        findings.push(
          makeFinding({
            ruleId: "ARCH005",
            category: "Architecture",
            severity: "Critical",
            title: `${mod.name} (${mod.platform}) references ${producer.name} (${producer.platform})`,
            detail:
              "O11 modules and ODC apps cannot consume each other's elements. A reference like this cannot resolve at compile time, so either the model is stale or the integration actually goes over REST and is not what it looks like here.",
            remediation:
              "Integrate the two platforms over an exposed REST API (or an ODC external integration), and remove the direct reference from the model.",
            module: mod.name,
            evidence: [`declared elements: ${(dep.elements ?? []).join(", ")}`],
          }),
        );
      }

      /* ARCH013: a foundation module that depends on business logic */
      if (
        canvas &&
        mod.layer === "Foundation" &&
        !["Foundation", "Library", "Theme", "Unknown"].includes(producer.layer)
      ) {
        findings.push(
          makeFinding({
            ruleId: "ARCH013",
            category: "Architecture",
            severity: "High",
            title: `Foundation module ${mod.name} depends on ${producer.name} (${producer.layer})`,
            detail:
              "A foundation module is meant to be reusable in any application. Depending on business logic ties it to this one.",
            remediation: `Pass what ${mod.name} needs in as parameters, or move the shared part into a library.`,
            module: mod.name,
          }),
        );
      }
    }

    /* ARCH004: no layer could be determined from the name */
    if (canvas && mod.layer === "Unknown") {
      findings.push(
        makeFinding({
          ruleId: "ARCH004",
          category: "Architecture",
          severity: "Low",
          title: `${mod.name} does not say which layer it belongs to`,
          detail:
            "The module name carries no layer suffix, so neither a reviewer nor this audit can tell whether its references are allowed.",
          remediation:
            "Rename it with the house suffix (_UI, _CW, _BL, _CS, _IS, _LIB, _TH), or record the intended layer in the module description.",
          module: mod.name,
        }),
      );
    }

    /* ARCH006: a public entity that is writable by its consumers */
    for (const entity of mod.entities) {
      if (entity.isPublic && entity.exposeReadOnly === false) {
        findings.push(
          makeFinding({
            ruleId: "ARCH006",
            category: "Architecture",
            severity: "High",
            title: `${entity.name} is public and writable`,
            detail:
              "Every consumer module can create, update and delete rows directly, so the validations in this module's actions can be skipped entirely.",
            remediation:
              "Set Expose Read Only on the entity and publish the writes as actions, so the rules live in one place.",
            module: mod.name,
            element: entity.name,
          }),
        );
      }
    }

    /* ARCH007: entities declared outside the core layer */
    if (canvas && mod.entities.length > 0 && ["EndUser", "Orchestration"].includes(mod.layer)) {
      findings.push(
        makeFinding({
          ruleId: "ARCH007",
          category: "Architecture",
          severity: "Medium",
          title: `${mod.name} (${mod.layer}) owns ${plural(mod.entities.length, "entity", "entities")}`,
          detail:
            "Data belongs in a core module. Entities in a screen or orchestration module cannot be reused and are deleted with the UI that happened to need them.",
          remediation: `Move ${mod.entities.map((e) => e.name).join(", ")} into a core services module.`,
          module: mod.name,
        }),
      );
    }

    /* ARCH008: one module doing too much */
    const elementCount =
      mod.screens.length + mod.actions.length + mod.entities.length + mod.structures.length;
    if (elementCount > LARGE_MODULE_ELEMENTS) {
      findings.push(
        makeFinding({
          ruleId: "ARCH008",
          category: "Architecture",
          severity: "Medium",
          title: `${mod.name} holds ${elementCount} elements`,
          detail:
            "A module this large is published as one unit, so every change rebuilds and redeploys all of it, and two teams cannot work in it at once.",
          remediation: "Split it along its own seams: one module per business concept or per user journey.",
          module: mod.name,
        }),
      );
    }

    /* ARCH009: nothing references this module and it has no UI of its own */
    const consumers = graph.moduleConsumers.get(mod.name);
    if ((consumers?.size ?? 0) === 0 && mod.screens.length === 0 && mod.actions.length > 0) {
      findings.push(
        makeFinding({
          ruleId: "ARCH009",
          category: "Architecture",
          severity: "Low",
          title: `Nothing in this portfolio consumes ${mod.name}`,
          detail:
            "The module exposes logic but has no screens and no consumers in what the hub has synced. It is either dead, or consumed by something that has not been synced yet.",
          remediation:
            "Sync the rest of the portfolio to confirm, then retire the module if it really is unused.",
          module: mod.name,
        }),
      );
    }

    /* ARCH010: UI in a module that is not an end-user module */
    if (
      canvas &&
      mod.screens.some((s) => s.kind === "Screen") &&
      ["Core", "Foundation"].includes(mod.layer)
    ) {
      findings.push(
        makeFinding({
          ruleId: "ARCH010",
          category: "Architecture",
          severity: "Medium",
          title: `${mod.name} (${mod.layer}) contains screens`,
          detail:
            "Screens in a service layer module mean the layer is doing two jobs, and the module can no longer be reused without its UI.",
          remediation: "Move the screens into an end-user module that consumes this one.",
          module: mod.name,
          evidence: mod.screens.filter((s) => s.kind === "Screen").map((s) => s.name),
        }),
      );
    }

    /* ARCH014: one action reaching into many modules */
    for (const action of mod.actions) {
      const reached = new Set(
        action.nodes
          .map((n) => n.call?.module)
          .filter((m): m is string => Boolean(m) && m?.toLowerCase() !== mod.name.toLowerCase()),
      );
      if (reached.size >= WIDE_FAN_OUT_MODULES) {
        findings.push(
          makeFinding({
            ruleId: "ARCH014",
            category: "Architecture",
            severity: "Low",
            title: `${action.name} orchestrates ${reached.size} modules`,
            detail:
              "One action depends on this many producers, so any of them failing or changing breaks it, and it cannot be tested in isolation.",
            remediation:
              "Split the orchestration, or put the coordination in a dedicated orchestration module with each step behind its own action.",
            module: mod.name,
            element: action.name,
            evidence: [...reached],
          }),
        );
      }
    }
  }

  findings.push(...odcRules(graph));

  /* ARCH002: reference cycles */
  for (const cycle of graph.cycles) {
    findings.push(
      makeFinding({
        ruleId: "ARCH002",
        category: "Architecture",
        severity: "Critical",
        title: `Reference cycle: ${[...cycle, cycle[0]].join(" → ")}`,
        detail:
          "These modules reference each other, so they cannot be published independently and a change in any of them forces the others to be republished. In O11 a cycle also blocks a clean deployment plan.",
        remediation:
          "Break the loop by moving the shared elements into a lower module both can consume, or by replacing one direction with an input parameter or an event.",
        module: cycle[0],
        evidence: cycle,
      }),
    );
  }

  /* ARCH015: the same entity declared in more than one module */
  const entityHomes = new Map<string, string[]>();
  for (const mod of graph.modules) {
    for (const entity of mod.entities) {
      const key = entity.name.toLowerCase();
      entityHomes.set(key, [...(entityHomes.get(key) ?? []), mod.name]);
    }
  }
  for (const [name, homes] of entityHomes) {
    if (homes.length < 2) continue;
    findings.push(
      makeFinding({
        ruleId: "ARCH015",
        category: "Architecture",
        severity: "High",
        title: `Entity ${name} is declared in ${homes.length} modules`,
        detail:
          "Two modules own a table with the same name, so the data is duplicated and the two copies drift apart. A reader cannot tell which one is authoritative.",
        remediation:
          "Keep one owner, expose it read-only, and have the other module consume it instead of holding a copy.",
        module: homes[0],
        evidence: homes,
      }),
    );
  }

  /* ARCH012: the same element name implemented in several modules */
  const actionHomes = new Map<string, string[]>();
  for (const mod of graph.modules) {
    for (const action of mod.actions) {
      if (action.kind === "ScreenAction") continue;
      const key = action.name.toLowerCase();
      actionHomes.set(key, [...(actionHomes.get(key) ?? []), mod.name]);
    }
  }
  for (const [name, homes] of actionHomes) {
    if (homes.length < 3) continue;
    findings.push(
      makeFinding({
        ruleId: "ARCH012",
        category: "Architecture",
        severity: "Low",
        title: `${homes.length} modules implement an action called ${name}`,
        detail:
          "The same name in this many modules is usually copy-and-paste, which means a fix has to be applied in each of them.",
        remediation: "Keep one implementation in a shared module and consume it.",
        module: homes[0],
        evidence: homes,
      }),
    );
  }

  return findings;
}
