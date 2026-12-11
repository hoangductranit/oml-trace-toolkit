import type {
  ActionEl,
  ActionKind,
  CodeFragment,
  DeleteRule,
  Entity,
  FlowNode,
  FlowNodeKind,
  OmlModule,
  RestEndpoint,
  ScreenEl,
  Structure,
} from "../types";
import { childText, findElements, type XmlNode } from "./xml";

/**
 * Builds the canonical model out of recovered OML / OutDoc XML fragments.
 *
 * The fragment schema is internal to OutSystems and differs across platform
 * versions, so each concept accepts several tag and attribute spellings. Anything
 * unrecognised is left out rather than approximated, and the caller reports the
 * shortfall as an extraction gap.
 */
export interface NamedFragment {
  name: string;
  xml: string;
}

const TRUE_VALUES = new Set(["true", "yes", "1"]);

function attr(node: XmlNode, ...names: string[]): string | undefined {
  for (const name of names) {
    for (const key of Object.keys(node.attrs)) {
      if (key.toLowerCase() === name.toLowerCase()) return node.attrs[key];
    }
  }
  return undefined;
}

function flag(node: XmlNode, ...names: string[]): boolean | undefined {
  const raw = attr(node, ...names);
  if (raw === undefined) return undefined;
  return TRUE_VALUES.has(raw.toLowerCase());
}

function collect(fragments: NamedFragment[], ...tags: string[]): XmlNode[] {
  const out: XmlNode[] = [];
  for (const fragment of fragments) {
    for (const tag of tags) out.push(...findElements(fragment.xml, tag));
  }
  return out;
}

const NODE_KIND_BY_TAG: Record<string, FlowNodeKind> = {
  start: "Start",
  startnode: "Start",
  end: "End",
  endnode: "End",
  assign: "Assign",
  assignnode: "Assign",
  if: "If",
  ifnode: "If",
  switch: "Switch",
  switchnode: "Switch",
  foreach: "ForEach",
  foreachnode: "ForEach",
  cyclenode: "ForEach",
  aggregate: "Aggregate",
  simplequery: "Aggregate",
  querynode: "Aggregate",
  sql: "SQL",
  sqlnode: "SQL",
  advancedquery: "SQL",
  javascript: "JavaScript",
  javascriptnode: "JavaScript",
  executeaction: "ExecuteAction",
  executeactionnode: "ExecuteAction",
  exceptionhandler: "ExceptionHandler",
  exceptionhandlernode: "ExceptionHandler",
  raiseerror: "RaiseError",
  raiseerrornode: "RaiseError",
  committransaction: "CommitTransaction",
  restcall: "RestCall",
  destination: "Destination",
  comment: "Comment",
};

function nodeKind(tagOrType: string | undefined): FlowNodeKind | undefined {
  if (!tagOrType) return undefined;
  return NODE_KIND_BY_TAG[tagOrType.toLowerCase().replace(/[\s_-]/g, "")];
}

function parseDeleteRule(raw: string | undefined): DeleteRule {
  const value = (raw ?? "").toLowerCase();
  if (value.startsWith("del") || value === "cascade") return "Delete";
  if (value.startsWith("ign") || value === "none") return "Ignore";
  return "Protect";
}

function parseEntities(fragments: NamedFragment[]): Entity[] {
  const nodes = collect(fragments, "Entity", "ServerEntity", "StaticEntity");
  return nodes
    .map((node): Entity | undefined => {
      const name = attr(node, "Name", "EntityName");
      if (!name) return undefined;

      const attributes = findElements(node.inner, "Attribute")
        .concat(findElements(node.inner, "EntityAttribute"))
        .map((a) => ({
          name: attr(a, "Name") ?? "",
          dataType: attr(a, "DataType", "Type") ?? "Text",
          isMandatory: flag(a, "IsMandatory", "Mandatory") ?? false,
          length: Number(attr(a, "Length") ?? "") || undefined,
          isIdentifier: flag(a, "IsIdentifier") ?? false,
        }))
        .filter((a) => a.name);

      const indexes = findElements(node.inner, "Index")
        .concat(findElements(node.inner, "EntityIndex"))
        .map((i) => ({
          name: attr(i, "Name") ?? "",
          attributes: (attr(i, "Attributes", "AttributeNames") ?? "")
            .split(/[,;|]/)
            .map((s) => s.trim())
            .filter(Boolean)
            .concat(
              findElements(i.inner, "IndexAttribute")
                .map((ia) => attr(ia, "Name", "Attribute") ?? "")
                .filter(Boolean),
            ),
          isUnique: flag(i, "IsUnique", "Unique") ?? false,
        }));

      const foreignKeys = attributes
        .filter((a) => /identifier/i.test(a.dataType) && /_?id$/i.test(a.name))
        .map((a) => {
          const raw = findElements(node.inner, "Attribute").find(
            (x) => (attr(x, "Name") ?? "").toLowerCase() === a.name.toLowerCase(),
          );
          const target =
            attr(raw ?? node, "TargetEntity", "ReferencedEntity") ??
            a.name.replace(/_?id$/i, "");
          return {
            attribute: a.name,
            targetEntity: target,
            targetModule: attr(raw ?? node, "TargetModule", "ReferencedModule") ?? undefined,
            deleteRule: parseDeleteRule(attr(raw ?? node, "DeleteRule")),
          };
        });

      return {
        name,
        isPublic: flag(node, "IsPublic", "Public") ?? false,
        isStatic: node.tag.toLowerCase() === "staticentity" || (flag(node, "IsStatic") ?? false),
        exposeReadOnly: flag(node, "ExposeReadOnly"),
        description: attr(node, "Description"),
        attributes,
        indexes,
        foreignKeys,
      };
    })
    .filter((e): e is Entity => Boolean(e));
}

function parseStructures(fragments: NamedFragment[]): Structure[] {
  return collect(fragments, "Structure")
    .map((node) => ({
      name: attr(node, "Name") ?? "",
      isPublic: flag(node, "IsPublic") ?? false,
      description: attr(node, "Description"),
      attributes: findElements(node.inner, "Attribute").map((a) => ({
        name: attr(a, "Name") ?? "",
        dataType: attr(a, "DataType", "Type") ?? "Text",
      })),
    }))
    .filter((s) => s.name);
}

function parseFlowNodes(actionXml: string): FlowNode[] {
  const nodes: FlowNode[] = [];
  let line = 1;

  // Generic `<Node Type="If">` form.
  for (const node of findElements(actionXml, "Node")) {
    const kind = nodeKind(attr(node, "Type", "Kind", "NodeType"));
    if (!kind) continue;
    nodes.push(makeNode(node, kind, line++));
  }

  // Typed-tag form (`<SqlNode>`, `<JavaScriptNode>`, ...).
  for (const [tag, kind] of Object.entries(NODE_KIND_BY_TAG)) {
    for (const node of findElements(actionXml, tag)) {
      if (node.tag.toLowerCase() === "node") continue;
      nodes.push(makeNode(node, kind, line++));
    }
  }

  // Chain nodes in document order when the fragment declares no explicit targets.
  for (let i = 0; i < nodes.length - 1; i++) {
    if (nodes[i].targets.length === 0) nodes[i].targets = [nodes[i + 1].id];
  }
  return nodes;
}

function makeNode(node: XmlNode, kind: FlowNodeKind, line: number): FlowNode {
  const name = attr(node, "Name", "Label") ?? kind;
  const id = attr(node, "Key", "Id") ?? `${kind}-${line}`;
  const targets = (attr(node, "Targets", "Target", "NextNode") ?? "")
    .split(/[,;|]/)
    .map((s) => s.trim())
    .filter(Boolean);

  const flow: FlowNode = { id, kind, label: name, line, targets };

  if (kind === "SQL") {
    const query = childText(node.inner, "Query") ?? childText(node.inner, "Sql") ?? "";
    flow.sql = {
      name,
      query,
      parameters: findElements(node.inner, "Parameter")
        .map((p) => attr(p, "Name") ?? "")
        .filter(Boolean),
      expandInline: findElements(node.inner, "Parameter")
        .filter((p) => flag(p, "ExpandInline") === true)
        .map((p) => attr(p, "Name") ?? "")
        .filter(Boolean),
      maxRecords: Number(attr(node, "MaxRecords") ?? "") || undefined,
    };
  }
  if (kind === "JavaScript") {
    const code = childText(node.inner, "Code") ?? childText(node.inner, "Script") ?? undefined;
    flow.script = { name, code, extracted: Boolean(code) };
  }
  if (kind === "Aggregate") {
    flow.aggregate = {
      name,
      sources: findElements(node.inner, "Source")
        .concat(findElements(node.inner, "EntitySource"))
        .map((s) => attr(s, "Entity", "Name") ?? "")
        .filter(Boolean),
      filters: findElements(node.inner, "Filter")
        .map((f) => childText(f.inner, "Expression") ?? attr(f, "Expression") ?? "")
        .filter(Boolean),
      maxRecords: Number(attr(node, "MaxRecords") ?? "") || undefined,
    };
  }
  if (kind === "ExecuteAction") {
    const target = attr(node, "Action", "ActionName", "TargetAction");
    if (target) {
      const [maybeModule, maybeAction] = target.includes(".") ? target.split(".") : [undefined, target];
      flow.call = { module: maybeModule, action: maybeAction ?? target };
    }
  }
  return flow;
}

function parseActions(fragments: NamedFragment[]): ActionEl[] {
  const nodes = collect(
    fragments,
    "UserAction",
    "ServerAction",
    "ClientAction",
    "ServiceAction",
    "ScreenAction",
    "DataAction",
    "Action",
  );

  return nodes
    .map((node): ActionEl | undefined => {
      const name = attr(node, "Name");
      if (!name) return undefined;
      const tag = node.tag.toLowerCase();
      const kindAttr = (attr(node, "Kind", "ActionKind") ?? "").toLowerCase();

      let kind: ActionKind = "Server";
      if (tag.includes("client") || kindAttr.includes("client")) kind = "Client";
      else if (tag.includes("service") || kindAttr.includes("service")) kind = "Service";
      else if (tag.includes("screen") || kindAttr.includes("screen")) kind = "ScreenAction";
      else if (tag.includes("data") || kindAttr.includes("data")) kind = "DataAction";

      return {
        name,
        kind,
        isPublic: flag(node, "IsPublic", "Public") ?? false,
        owner: attr(node, "Owner", "Screen", "Folder"),
        description: attr(node, "Description"),
        isFunction: flag(node, "IsFunction") ?? false,
        parameters: findElements(node.inner, "Parameter")
          .concat(findElements(node.inner, "InputParameter"))
          .map((p) => ({
            name: attr(p, "Name") ?? "",
            dataType: attr(p, "DataType", "Type") ?? "Text",
            direction: /out/i.test(attr(p, "Direction", "Kind") ?? "In") ? ("Out" as const) : ("In" as const),
            isMandatory: flag(p, "IsMandatory") ?? false,
          }))
          .filter((p) => p.name),
        variables: findElements(node.inner, "LocalVariable")
          .map((v) => ({ name: attr(v, "Name") ?? "", dataType: attr(v, "DataType", "Type") ?? "Text" }))
          .filter((v) => v.name),
        nodes: parseFlowNodes(node.inner),
      };
    })
    .filter((a): a is ActionEl => Boolean(a));
}

function parseScreens(fragments: NamedFragment[]): ScreenEl[] {
  const screenNodes = collect(fragments, "WebScreen", "MobileScreen", "Screen");
  const blockNodes = collect(fragments, "WebBlock", "MobileBlock", "Block", "WebBlockDefinition");

  const toScreen = (node: XmlNode, kind: "Screen" | "Block"): ScreenEl | undefined => {
    const name = attr(node, "Name");
    if (!name) return undefined;
    const roles = (attr(node, "Roles", "RoleNames") ?? "")
      .split(/[,;|]/)
      .map((r) => r.trim())
      .filter(Boolean)
      .concat(
        findElements(node.inner, "Role")
          .map((r) => attr(r, "Name") ?? "")
          .filter(Boolean),
      );
    const anonymous =
      flag(node, "AnonymousAccess", "IsAnonymous") ??
      roles.some((r) => r.toLowerCase() === "anonymous");

    return {
      name,
      kind,
      flow: attr(node, "Flow", "FlowName"),
      description: attr(node, "Description"),
      isPublic: flag(node, "IsPublic") ?? false,
      roles,
      anonymous,
      widgets: findElements(node.inner, "Widget")
        .map((w) => ({
          name: attr(w, "Name") ?? "",
          kind: attr(w, "Type", "Kind") ?? "Widget",
          inlineStyle: attr(w, "Style", "InlineStyle"),
          isMandatory: flag(w, "IsMandatory"),
          cssClasses: (attr(w, "Class", "ExtendedClass") ?? "").split(/\s+/).filter(Boolean),
        }))
        .filter((w) => w.name),
      aggregates: findElements(node.inner, "Aggregate")
        .concat(findElements(node.inner, "ScreenAggregate"))
        .map((a) => ({
          name: attr(a, "Name") ?? "",
          sources: findElements(a.inner, "Source")
            .map((s) => attr(s, "Entity", "Name") ?? "")
            .filter(Boolean),
          maxRecords: Number(attr(a, "MaxRecords") ?? "") || undefined,
        }))
        .filter((a) => a.name),
      actions: findElements(node.inner, "ScreenAction")
        .map((a) => attr(a, "Name") ?? "")
        .filter(Boolean),
    };
  };

  return [
    ...screenNodes.map((n) => toScreen(n, "Screen")),
    ...blockNodes.map((n) => toScreen(n, "Block")),
  ].filter((s): s is ScreenEl => Boolean(s));
}

function parseRest(fragments: NamedFragment[]): RestEndpoint[] {
  const out: RestEndpoint[] = [];
  for (const api of collect(fragments, "RestApi", "ExposedRestApi", "ConsumedRestApi", "RestService")) {
    const isExposed = !/consumed/i.test(api.tag) && (flag(api, "IsExposed") ?? !/consumer/i.test(api.tag));
    const methods = findElements(api.inner, "RestMethod").concat(findElements(api.inner, "Method"));
    const apiName = attr(api, "Name") ?? "Rest";
    if (methods.length === 0) {
      out.push({
        name: apiName,
        method: attr(api, "HttpMethod", "Method") ?? "GET",
        path: attr(api, "Path", "Url") ?? "/",
        isExposed,
        requiresAuthentication: flag(api, "RequiresAuthentication", "Authentication"),
      });
      continue;
    }
    for (const method of methods) {
      out.push({
        name: `${apiName}.${attr(method, "Name") ?? "Method"}`,
        method: attr(method, "HttpMethod", "Method") ?? "GET",
        path: attr(method, "Path", "Url") ?? "/",
        isExposed,
        requiresAuthentication: flag(method, "RequiresAuthentication", "Authentication"),
      });
    }
  }
  return out;
}

function parseCodeFragments(fragments: NamedFragment[], moduleName: string): CodeFragment[] {
  const out: CodeFragment[] = [];

  for (const sheet of collect(fragments, "StyleSheet", "Theme", "CssFile")) {
    const css = childText(sheet.inner, "Style") ?? childText(sheet.inner, "Css") ?? sheet.inner.trim();
    if (!css || css.startsWith("<")) continue;
    out.push({
      name: attr(sheet, "Name") ?? `${moduleName}.css`,
      lang: "css",
      owner: attr(sheet, "Owner", "Name") ?? moduleName,
      ownerKind: /theme/i.test(sheet.tag) ? "Theme" : "Module",
      code: css,
      extracted: true,
    });
  }

  for (const script of collect(fragments, "Script", "JavaScriptFile", "RequiredScript")) {
    const code = childText(script.inner, "Code") ?? script.inner.trim();
    if (!code || code.startsWith("<")) continue;
    out.push({
      name: attr(script, "Name") ?? `${moduleName}.js`,
      lang: "javascript",
      owner: attr(script, "Owner", "Name") ?? moduleName,
      ownerKind: /required/i.test(script.tag) ? "Required" : "Module",
      code,
      extracted: true,
    });
  }

  return out;
}

function parseDependencies(fragments: NamedFragment[]): OmlModule["dependencies"] {
  const map = new Map<string, Set<string>>();
  for (const ref of collect(fragments, "Reference", "Dependency", "ProducerModule")) {
    const producer = attr(ref, "Module", "Producer", "ProducerName", "Name");
    if (!producer) continue;
    const set = map.get(producer) ?? new Set<string>();
    for (const el of findElements(ref.inner, "Element")) {
      const name = attr(el, "Name");
      if (name) set.add(name);
    }
    map.set(producer, set);
  }
  return [...map.entries()].map(([module, elements]) => ({
    module,
    elements: [...elements],
    kind: "Mixed" as const,
  }));
}

/** Fills a module shell with everything the fragments actually declared. */
export function buildModuleFromFragments(base: OmlModule, fragments: NamedFragment[]): OmlModule {
  const entities = parseEntities(fragments);
  const actions = parseActions(fragments);
  const screens = parseScreens(fragments);

  const nodeFragments: CodeFragment[] = [];
  for (const action of actions) {
    for (const node of action.nodes) {
      if (node.kind === "SQL" && node.sql?.query) {
        nodeFragments.push({
          name: `${action.name}/${node.sql.name}`,
          lang: "sql",
          owner: action.name,
          ownerKind: "Action",
          elementName: action.name,
          nodeId: node.id,
          code: node.sql.query,
          extracted: true,
        });
      }
      if (node.kind === "JavaScript") {
        nodeFragments.push({
          name: `${action.name}/${node.script?.name ?? node.label}`,
          lang: "javascript",
          owner: action.name,
          ownerKind: "Action",
          elementName: action.name,
          nodeId: node.id,
          code: node.script?.code,
          extracted: Boolean(node.script?.code),
          reason: node.script?.code
            ? undefined
            : "the JavaScript node was found but its code fragment could not be read",
        });
      }
    }
  }

  return {
    ...base,
    entities,
    structures: parseStructures(fragments),
    screens,
    actions,
    roles: collect(fragments, "Role")
      .map((r) => ({ name: attr(r, "Name") ?? "", isPublic: flag(r, "IsPublic") ?? false }))
      .filter((r) => r.name),
    restEndpoints: parseRest(fragments),
    settings: collect(fragments, "SiteProperty", "Setting")
      .map((s) => ({
        name: attr(s, "Name") ?? "",
        value: flag(s, "IsSecret") ? undefined : attr(s, "DefaultValue", "Value"),
        isSecret: flag(s, "IsSecret") ?? false,
      }))
      .filter((s) => s.name),
    codeFragments: [...parseCodeFragments(fragments, base.name), ...nodeFragments],
    dependencies: parseDependencies(fragments),
  };
}
