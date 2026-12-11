import type { Finding, OmlModule } from "../../types";
import { entryPaths, reachingScreens, refKey, type TraceGraph } from "../../graph";
import { makeFinding } from "../finding";

/**
 * Security rules.
 *
 * The ones that need the cross-module graph are the valuable ones: a delete that
 * an anonymous screen can reach through two other modules is invisible in either
 * module on its own.
 */
const SECRET_NAME = /(key|secret|token|password|pwd|credential|client[_-]?secret)/i;
const SECRET_VALUE =
  /^(?:sk_live_|sk_test_|AKIA|ghp_|xox[baprs]-|eyJ[A-Za-z0-9_-]{10,})|^[A-Za-z0-9+/]{32,}={0,2}$/;
const SENSITIVE_ATTR = /(ssn|social|nric|passport|dob|dateofbirth|birth|iban|card|cvv|salary|tax)/i;

export function securityRules(graph: TraceGraph): Finding[] {
  const findings: Finding[] = [];

  for (const mod of graph.modules) {
    /* SEC001 / SEC002: screens that need no sign-in */
    for (const screen of mod.screens) {
      if (screen.kind !== "Screen") continue;
      const anonymous = screen.anonymous === true || screen.roles.length === 0;
      if (!anonymous || screen.isPublicByDesign) continue;

      findings.push(
        makeFinding({
          ruleId: screen.writesData ? "SEC002" : "SEC001",
          category: "Security",
          severity: screen.writesData ? "Critical" : "High",
          title: screen.writesData
            ? `${screen.name} is anonymous and writes data`
            : `${screen.name} is reachable without signing in`,
          detail: screen.writesData
            ? "The screen has no role, so anyone with the URL can reach it, and the actions on it change data."
            : "The screen has no role assigned, so it is served to anonymous visitors. Whatever it reads is public.",
          remediation: screen.isPublicByDesign
            ? "Confirm this is a deliberate public page."
            : `Assign the role that should open ${screen.name} (${mod.roles.map((r) => r.name).join(", ") || "no roles are declared in this module"}), and check the role again in the server action, not only on the screen.`,
          module: mod.name,
          element: screen.name,
          evidence: [`roles: ${screen.roles.join(", ") || "none"}`],
        }),
      );
    }

    /* SEC003: an exposed endpoint with no authentication */
    for (const endpoint of mod.restEndpoints) {
      if (!endpoint.isExposed || endpoint.requiresAuthentication !== false) continue;
      findings.push(
        makeFinding({
          ruleId: "SEC003",
          category: "Security",
          severity: endpoint.method.toUpperCase() === "GET" ? "High" : "Critical",
          title: `${endpoint.method} ${endpoint.path} is exposed without authentication`,
          detail:
            "The endpoint answers any caller on the internet. A write method this way lets anyone change data; a read this way publishes it.",
          remediation:
            "Set the API's authentication (basic, OAuth or a custom OnRequest), and check the caller's role inside the method as well.",
          module: mod.name,
          element: endpoint.name,
        }),
      );
    }

    /* SEC004 / SEC010: credentials in settings */
    for (const setting of mod.settings) {
      const value = setting.value ?? "";
      const looksSecret = SECRET_NAME.test(setting.name);
      const valueLooksSecret = value.length >= 12 && SECRET_VALUE.test(value);

      if (looksSecret && value && !setting.isSecret) {
        findings.push(
          makeFinding({
            ruleId: "SEC004",
            category: "Security",
            severity: "Critical",
            title: `${setting.name} holds its value in clear text`,
            detail:
              "The setting is named like a credential and carries a value, so it is readable by anyone with access to Service Center or the ODC portal, and it travels with every deployment.",
            remediation:
              mod.platform === "ODC"
                ? "Move it to a secret in ODC and read it through the platform's secret resolution."
                : "Store it in a Site Property marked as a secret, or in a vault the extension reads at runtime, and rotate the value that was exposed.",
            module: mod.name,
            element: setting.name,
            snippet: `${setting.name} = ${value.slice(0, 6)}…`,
          }),
        );
      } else if (valueLooksSecret && !looksSecret) {
        findings.push(
          makeFinding({
            ruleId: "SEC010",
            category: "Security",
            severity: "High",
            title: `${setting.name} looks like it holds a credential`,
            detail:
              "The value has the shape of an access key or a token even though the setting is not named like one.",
            remediation: "Confirm what the value is; if it is a credential, move it to a secret and rotate it.",
            module: mod.name,
            element: setting.name,
          }),
        );
      }

      if (/timeout/i.test(setting.name) && /^0+$/.test(value.trim())) {
        findings.push(
          makeFinding({
            ruleId: "SEC012",
            category: "Security",
            severity: "Medium",
            title: `${setting.name} is zero, so the call never times out`,
            detail:
              "A request with no timeout holds its thread until the other side answers. A slow dependency then takes the whole front end down with it.",
            remediation: "Set a timeout the user can wait for, and handle the timeout in the flow.",
            module: mod.name,
            element: setting.name,
          }),
        );
      }
    }

    /* SEC006 / SEC007: sensitive attributes */
    for (const entity of mod.entities) {
      const sensitive = entity.attributes.filter(
        (a) => a.isSensitive || SENSITIVE_ATTR.test(a.name),
      );
      if (sensitive.length === 0) continue;

      if (entity.isPublic && entity.exposeReadOnly === false) {
        findings.push(
          makeFinding({
            ruleId: "SEC007",
            category: "Security",
            severity: "High",
            title: `${entity.name} exposes personal data for writing`,
            detail:
              `${sensitive.map((a) => a.name).join(", ")} is personal data, and the entity is public and writable, so any consumer module can read or change it with no rule in between.`,
            remediation:
              "Expose the entity read-only, return the sensitive attributes only from an action that checks the role, and record who read them.",
            module: mod.name,
            element: entity.name,
          }),
        );
      }

      for (const other of graph.modules) {
        for (const screen of other.screens) {
          const shown = screen.widgets.filter((w) =>
            sensitive.some((a) => (w.bindsTo ?? "").toLowerCase().endsWith(a.name.toLowerCase())),
          );
          if (shown.length === 0) continue;
          findings.push(
            makeFinding({
              ruleId: "SEC006",
              category: "Security",
              severity: screen.anonymous ? "Critical" : "Medium",
              title: `${screen.name} displays ${shown.map((w) => w.bindsTo).join(", ")}`,
              detail: screen.anonymous
                ? "Personal data is rendered on a screen that needs no sign-in."
                : "Personal data is rendered in full. Most journeys only need the last digits or a yes/no answer.",
              remediation:
                "Mask the value, show it only to the role that needs it, and log the access so a later audit can answer who saw it.",
              module: other.name,
              element: screen.name,
              node: shown[0].name,
              evidence: [`${mod.name}.${entity.name}`],
            }),
          );
        }
      }
    }

    /* SEC005 / SEC011: destructive or writing logic with no role check */
    for (const action of mod.actions) {
      const destructive = action.nodes.filter((n) =>
        (n.entityOps ?? []).some((op) => op.op === "Delete"),
      );
      const writes = action.nodes.filter((n) =>
        (n.entityOps ?? []).some((op) => op.op === "Create" || op.op === "Update"),
      );
      const ref = { module: mod.name, element: action.name, kind: "Action" as const };
      const checksRole = checksRoleOnPath(graph, ref);

      if (destructive.length > 0 && !checksRole) {
        const screens = reachingScreens(graph, ref);
        const anonymous = screens.filter((s) => s.screen.anonymous);
        const paths = entryPaths(graph, ref, 3);
        findings.push(
          makeFinding({
            ruleId: "SEC005",
            category: "Security",
            severity: anonymous.length > 0 ? "Critical" : "High",
            title: `${action.name} deletes data with no role check on any path to it`,
            detail:
              anonymous.length > 0
                ? `No node on the way to this delete checks a role, and ${anonymous
                    .map((s) => `${s.module.name}.${s.screen.name}`)
                    .join(", ")} can reach it without signing in.`
                : "No node on the way to this delete checks a role, so authorisation depends entirely on who can open the calling screen.",
            remediation:
              "Check the role in this action (CheckRole / the role's Check action) before the delete, and prefer a soft delete so a mistake is recoverable.",
            module: mod.name,
            element: action.name,
            node: destructive[0].id,
            line: destructive[0].line,
            evidence: paths.map((p) => p.hops.map((h) => `${h.module}.${h.element}`).join(" → ")),
          }),
        );
      } else if (action.isPublic && writes.length > 0 && !checksRole && action.kind !== "ScreenAction") {
        findings.push(
          makeFinding({
            ruleId: "SEC011",
            category: "Security",
            severity: "Medium",
            title: `Public action ${action.name} writes data with no role check`,
            detail:
              "Any consumer module can call it, and it writes without asking who the caller is. Authorisation is left to each caller to remember.",
            remediation:
              "Check the role inside the action so the rule holds no matter which module calls it.",
            module: mod.name,
            element: action.name,
            node: writes[0].id,
            line: writes[0].line,
          }),
        );
      }
    }

    /* SEC008: a role nothing uses */
    for (const role of mod.roles) {
      const usedOnScreen = graph.modules.some((m) =>
        m.screens.some((s) => s.roles.some((r) => r.toLowerCase() === role.name.toLowerCase())),
      );
      const usedInLogic = graph.modules.some((m) =>
        m.actions.some((a) =>
          a.nodes.some((n) =>
            (n.rolesChecked ?? []).some((r) => r.toLowerCase() === role.name.toLowerCase()),
          ),
        ),
      );
      if (usedOnScreen || usedInLogic) continue;
      findings.push(
        makeFinding({
          ruleId: "SEC008",
          category: "Security",
          severity: "Medium",
          title: `Role ${role.name} is never checked`,
          detail:
            "The role is declared and can be granted to users, but no screen requires it and no logic checks it, so granting it changes nothing and the protection it implies does not exist.",
          remediation:
            "Either assign it to the screens and actions it is meant to protect, or remove it so the permission model matches reality.",
          module: mod.name,
          element: role.name,
        }),
      );
    }
  }

  return findings;
}

/** True when any node on any path into this element checks a role. */
function checksRoleOnPath(graph: TraceGraph, ref: { module: string; element: string; kind: "Action" }): boolean {
  const seen = new Set<string>();
  const stack = [refKey(ref)];

  while (stack.length > 0) {
    const key = stack.pop();
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const element = graph.elements.get(key);
    const nodes = element?.action?.nodes ?? [];
    if (nodes.some((n) => (n.rolesChecked ?? []).length > 0)) return true;
    if (element?.screen && element.screen.roles.length > 0) return true;

    for (const edge of graph.incoming.get(key) ?? []) stack.push(refKey(edge.from));
  }
  return false;
}

export function moduleHasAnyRole(mod: OmlModule): boolean {
  return mod.roles.length > 0 || mod.screens.some((s) => s.roles.length > 0);
}
