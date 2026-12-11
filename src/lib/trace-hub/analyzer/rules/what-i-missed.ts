import type { Finding } from "../../types";
import type { TraceGraph } from "../../graph";
import { makeFinding } from "../finding";

/**
 * "What I missed".
 *
 * These are not bugs in the code that is there; they are the things that are not
 * there yet. An empty state nobody designed, a foreign key with no index, a
 * delete rule left on Ignore, an entity with no audit columns. They are the
 * findings a reviewer writes down in a handover and a static checker usually
 * skips.
 */
const LARGE_TEXT = 2000;

export function whatIMissedRules(graph: TraceGraph): Finding[] {
  const findings: Finding[] = [];

  for (const mod of graph.modules) {
    for (const screen of mod.screens) {
      const fetches = screen.aggregates.length > 0;

      /* MISS001 / MISS002 / MISS003: the states a list screen needs */
      if (fetches && screen.hasEmptyState !== true) {
        findings.push(
          makeFinding({
            ruleId: "MISS001",
            category: "WhatIMissed",
            severity: "Medium",
            title: `${screen.name} has no empty state`,
            detail:
              "The screen fetches a list but there is nothing to show when the list is empty, so a new user sees a blank panel and cannot tell whether it is loading, broken, or genuinely empty.",
            remediation:
              "Add an empty-state block with one line of explanation and the action that creates the first record.",
            module: mod.name,
            element: screen.name,
          }),
        );
      }
      if (fetches && screen.hasLoadingState !== true) {
        findings.push(
          makeFinding({
            ruleId: "MISS002",
            category: "WhatIMissed",
            severity: "Low",
            title: `${screen.name} has no loading state`,
            detail:
              "While the fetch is in flight the screen shows its final layout with no data, which reads as an error on a slow connection.",
            remediation: "Show the list's skeleton or a spinner while the aggregate is still fetching.",
            module: mod.name,
            element: screen.name,
          }),
        );
      }
      if (screen.hasErrorHandling !== true) {
        findings.push(
          makeFinding({
            ruleId: "MISS003",
            category: "WhatIMissed",
            severity: "Medium",
            title: `${screen.name} does not handle a failed fetch`,
            detail:
              "If the data or the action fails, nothing on the screen tells the user, and there is no way to retry.",
            remediation: "Handle the exception on the screen and show a message with a retry.",
            module: mod.name,
            element: screen.name,
          }),
        );
      }

      /* MISS009: a widget bound to a mandatory attribute but not marked mandatory */
      for (const widget of screen.widgets) {
        if (!widget.bindsTo || widget.isMandatory !== false) continue;
        const [entityName, attributeName] = widget.bindsTo.split(".");
        const owner = graph.entityOwner.get((entityName ?? "").toLowerCase());
        const attribute = owner?.module.entities
          .find((e) => e.name.toLowerCase() === (entityName ?? "").toLowerCase())
          ?.attributes.find((a) => a.name.toLowerCase() === (attributeName ?? "").toLowerCase());
        if (!attribute?.isMandatory) continue;

        findings.push(
          makeFinding({
            ruleId: "MISS009",
            category: "WhatIMissed",
            severity: "Medium",
            title: `${widget.name} is bound to a mandatory attribute but is not mandatory`,
            detail:
              `${widget.bindsTo} cannot be null in the database, but the input does not require a value, so the user gets a database error instead of a validation message.`,
            remediation:
              "Set Mandatory on the input and leave the label text bare; the platform draws the red asterisk itself.",
            module: mod.name,
            element: screen.name,
            node: widget.name,
          }),
        );
      }

      /* MISS013: a screen aggregate with no filter */
      for (const agg of screen.aggregates) {
        if ((agg.filters ?? []).length > 0 || agg.maxRecords !== undefined) continue;
        findings.push(
          makeFinding({
            ruleId: "MISS013",
            category: "WhatIMissed",
            severity: "Medium",
            title: `${agg.name} on ${screen.name} fetches everything`,
            detail:
              "The screen's aggregate has neither a filter nor a row limit, so it reads the whole table on every open.",
            remediation:
              "Filter to the signed-in user's own rows (or the current context) and page the list.",
            module: mod.name,
            element: screen.name,
            node: agg.name,
            evidence: agg.sources,
          }),
        );
      }
    }

    /* MISS004: public logic with no description */
    for (const action of mod.actions) {
      if (!action.isPublic || action.description) continue;
      findings.push(
        makeFinding({
          ruleId: "MISS004",
          category: "WhatIMissed",
          severity: "Low",
          title: `Public action ${action.name} has no description`,
          detail:
            "It is part of this module's contract with every consumer, and there is nothing that says what it does, what it assumes, or what it does on failure.",
          remediation:
            "Write one or two sentences in the action's description: what it does, what it expects, what it returns on failure.",
          module: mod.name,
          element: action.name,
        }),
      );
    }

    for (const entity of mod.entities) {
      /* MISS014: a public entity with no description */
      if (entity.isPublic && !entity.description) {
        findings.push(
          makeFinding({
            ruleId: "MISS014",
            category: "WhatIMissed",
            severity: "Low",
            title: `Public entity ${entity.name} has no description`,
            detail:
              "Consumer modules bind to this entity, and nothing records what a row means or which module is allowed to write one.",
            remediation: "Describe the entity and, where it matters, each attribute.",
            module: mod.name,
            element: entity.name,
          }),
        );
      }

      /* MISS005: text attributes with no sensible length */
      for (const attribute of entity.attributes) {
        if (!/^text$/i.test(attribute.dataType)) continue;
        if (attribute.length === undefined) {
          findings.push(
            makeFinding({
              ruleId: "MISS005",
              category: "WhatIMissed",
              severity: "Low",
              title: `${entity.name}.${attribute.name} has no length`,
              detail:
                "A text attribute with no length becomes the platform's default, which is usually far wider than the data and makes indexing it impossible.",
              remediation: "Set the length the business actually needs.",
              module: mod.name,
              element: entity.name,
              node: attribute.name,
            }),
          );
        } else if (attribute.length >= LARGE_TEXT) {
          findings.push(
            makeFinding({
              ruleId: "MISS006",
              category: "WhatIMissed",
              severity: "Low",
              title: `${entity.name}.${attribute.name} is ${attribute.length} characters wide`,
              detail:
                "A column this wide cannot be indexed, is returned in full by every SELECT * and makes the row large even when the value is empty.",
              remediation:
                "Move long free text to its own entity, or to a binary/document store, and keep the main row narrow.",
              module: mod.name,
              element: entity.name,
              node: attribute.name,
            }),
          );
        }
      }

      /* MISS007: foreign key with no supporting index */
      const indexed = new Set(
        entity.indexes.flatMap((i) => i.attributes.map((a) => a.toLowerCase())),
      );
      for (const fk of entity.foreignKeys) {
        if (indexed.has(fk.attribute.toLowerCase())) continue;
        findings.push(
          makeFinding({
            ruleId: "MISS007",
            category: "WhatIMissed",
            severity: entity.volume === "large" ? "High" : "Medium",
            title: `${entity.name}.${fk.attribute} has no index`,
            detail:
              `Every join and filter on ${fk.attribute} scans ${entity.name}, and the platform checks this key on each delete of a ${fk.targetEntity}.`,
            remediation: `Add an index on ${fk.attribute} (the platform does not create one for you).`,
            module: mod.name,
            element: entity.name,
            node: fk.attribute,
            evidence: [`delete rule: ${fk.deleteRule}`, `target: ${fk.targetEntity}`],
          }),
        );
      }

      /* MISS008: a large entity with no index at all */
      if (entity.volume === "large" && entity.indexes.length === 0) {
        findings.push(
          makeFinding({
            ruleId: "MISS008",
            category: "WhatIMissed",
            severity: "High",
            title: `${entity.name} has no index`,
            detail:
              "The entity is expected to grow and has only its primary key, so every filter on it is a full scan.",
            remediation:
              "Index the attributes the screens filter and sort on, starting with the foreign keys.",
            module: mod.name,
            element: entity.name,
          }),
        );
      }

      /* MISS011: no natural key on a business entity */
      if (!entity.isStatic && entity.indexes.every((i) => !i.isUnique) && entity.attributes.length > 3) {
        findings.push(
          makeFinding({
            ruleId: "MISS011",
            category: "WhatIMissed",
            severity: "Medium",
            title: `${entity.name} has no unique business key`,
            detail:
              "Only the generated id is unique, so the same real-world record can be created twice and nothing in the database stops it.",
            remediation:
              "Add a unique index on the attributes that identify the record in the business (a reference, a code, or an owner plus a date).",
            module: mod.name,
            element: entity.name,
          }),
        );
      }

      /* MISS010: no audit columns */
      const hasAudit = entity.attributes.some((a) =>
        /(createdon|createdby|changedon|changedby|updatedon|updatedby|modifiedon)/i.test(a.name),
      );
      const auditedElsewhere = mod.entities.some((e) =>
        new RegExp(`^${entity.name}(audit|history|log)$`, "i").test(e.name),
      );
      if (!entity.isStatic && !hasAudit && !auditedElsewhere) {
        findings.push(
          makeFinding({
            ruleId: "MISS010",
            category: "WhatIMissed",
            severity: "Low",
            title: `${entity.name} records no audit trail`,
            detail:
              "There is no created/changed column and no history entity, so once a value changes there is no way to answer who changed it or when.",
            remediation:
              "Add CreatedOn/CreatedBy and ChangedOn/ChangedBy, or write a history row for the changes that matter.",
            module: mod.name,
            element: entity.name,
          }),
        );
      }
    }

    /* MISS012: a setting with no default */
    for (const setting of mod.settings) {
      if (setting.isSecret || setting.value !== undefined) continue;
      findings.push(
        makeFinding({
          ruleId: "MISS012",
          category: "WhatIMissed",
          severity: "Low",
          title: `${setting.name} has no default value`,
          detail:
            "The module reads it at runtime, so a fresh environment runs with an empty value until someone remembers to set it.",
          remediation:
            "Give it a safe default, or validate it on first use and fail with a message that names the setting.",
          module: mod.name,
          element: setting.name,
        }),
      );
    }
  }

  return findings;
}
