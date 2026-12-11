"use client";

import { useState } from "react";
import { KeyRound, Loader2, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LAYER_CLASS } from "./lib";
import { useHubData } from "./use-hub-data";

interface Attribute {
  name: string;
  dataType: string;
  length?: number;
  isMandatory?: boolean;
  isIdentifier?: boolean;
  isSensitive?: boolean;
  description?: string;
}

interface EntityRow {
  module: string;
  platform: string;
  layer: string;
  name: string;
  isStatic?: boolean;
  isPublic: boolean;
  exposeReadOnly?: boolean;
  description?: string;
  volume?: string;
  attributes: Attribute[];
  indexes: { name: string; attributes: string[]; isUnique?: boolean }[];
  foreignKeys: { attribute: string; targetEntity: string; deleteRule: string }[];
  ops: Record<string, number>;
  touches: { module: string; element: string; op: string; line?: number }[];
}

interface Link {
  from: string;
  fromModule: string;
  attribute: string;
  to: string;
  toModule?: string;
  deleteRule: string;
  external: boolean;
}

const DELETE_RULE_CLASS: Record<string, string> = {
  Protect: "bg-emerald-500/15 text-emerald-700 ring-emerald-500/30 dark:text-emerald-300",
  Delete: "bg-red-600/15 text-red-700 ring-red-600/30 dark:text-red-300",
  Ignore: "bg-amber-500/15 text-amber-700 ring-amber-500/30 dark:text-amber-300",
};

export function DataTab({ onOpenElement }: { onOpenElement: (target: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  const { data, error } = useHubData<{ entities: EntityRow[]; links: Link[] }>("/api/hub/entities");

  if (error) return <Card><CardContent className="text-destructive py-6 text-sm">{error}</CardContent></Card>;
  if (!data) {
    return (
      <Card>
        <CardContent className="text-muted-foreground flex items-center gap-2 py-10 text-sm">
          <Loader2 className="size-4 animate-spin" /> Reading the data model…
        </CardContent>
      </Card>
    );
  }

  const entity = data.entities.find((candidate) => candidate.name === selected) ?? data.entities[0];
  const incoming = data.links.filter((link) => link.to === entity?.name);
  const outgoing = data.links.filter((link) => link.from === entity?.name);

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Entities</CardTitle>
          <CardDescription>{data.entities.length} across every module read</CardDescription>
        </CardHeader>
        <CardContent className="space-y-1">
          {data.entities.map((row) => (
            <button
              key={`${row.module}.${row.name}`}
              type="button"
              onClick={() => setSelected(row.name)}
              className={`block w-full rounded-md px-2 py-1.5 text-left text-sm transition-colors ${
                entity?.name === row.name ? "bg-accent" : "hover:bg-accent/50"
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">{row.name}</span>
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] ring-1 ring-inset ${LAYER_CLASS[row.layer] ?? LAYER_CLASS.Unknown}`}
                >
                  {row.layer}
                </span>
              </span>
              <span className="text-muted-foreground text-xs">
                {row.module} · {row.attributes.length} attributes
              </span>
            </button>
          ))}
        </CardContent>
      </Card>

      {entity ? (
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    {entity.module}.{entity.name}
                  </CardTitle>
                  <CardDescription>
                    {entity.description ?? "No description on the entity."}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {entity.isStatic ? <Badge variant="outline">static</Badge> : null}
                  {entity.isPublic ? (
                    <Badge variant={entity.exposeReadOnly ? "secondary" : "destructive"}>
                      {entity.exposeReadOnly ? "public, read only" : "public, writable"}
                    </Badge>
                  ) : (
                    <Badge variant="outline">module-private</Badge>
                  )}
                  {entity.volume ? <Badge variant="outline">{entity.volume} volume</Badge> : null}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-muted-foreground text-left text-xs uppercase tracking-wide">
                    <tr>
                      <th className="py-1 pr-4 font-medium">Attribute</th>
                      <th className="py-1 pr-4 font-medium">Type</th>
                      <th className="py-1 pr-4 font-medium">Rules</th>
                      <th className="py-1 font-medium">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {entity.attributes.map((attribute) => {
                      const fk = entity.foreignKeys.find((key) => key.attribute === attribute.name);
                      const indexed = entity.indexes.some((index) => index.attributes.includes(attribute.name));
                      return (
                        <tr key={attribute.name}>
                          <td className="py-1.5 pr-4 font-medium">
                            <span className="flex items-center gap-1.5">
                              {attribute.isIdentifier ? <KeyRound className="text-muted-foreground size-3.5" /> : null}
                              {attribute.name}
                              {attribute.isSensitive ? (
                                <span title="sensitive, personal data">
                                  <ShieldAlert className="size-3.5 text-amber-600" />
                                </span>
                              ) : null}
                            </span>
                          </td>
                          <td className="text-muted-foreground py-1.5 pr-4">
                            {attribute.dataType}
                            {attribute.length ? `(${attribute.length})` : ""}
                          </td>
                          <td className="py-1.5 pr-4">
                            <span className="flex flex-wrap gap-1">
                              {attribute.isMandatory ? <Badge variant="outline">mandatory</Badge> : null}
                              {fk ? (
                                <span
                                  className={`rounded-full px-1.5 py-0.5 text-[10px] ring-1 ring-inset ${DELETE_RULE_CLASS[fk.deleteRule] ?? ""}`}
                                >
                                  → {fk.targetEntity} · {fk.deleteRule}
                                </span>
                              ) : null}
                              {indexed ? <Badge variant="secondary">indexed</Badge> : null}
                            </span>
                          </td>
                          <td className="text-muted-foreground py-1.5">{attribute.description ?? ""}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">References</CardTitle>
                <CardDescription>
                  Delete rules decide what a delete takes with it, so they are shown both ways.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div>
                  <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                    This entity points at
                  </p>
                  {outgoing.length === 0 ? (
                    <p className="text-muted-foreground pt-1">Nothing.</p>
                  ) : (
                    <ul className="space-y-1 pt-1">
                      {outgoing.map((link) => (
                        <li key={`${link.attribute}-${link.to}`}>
                          <button type="button" onClick={() => setSelected(link.to)} className="hover:underline">
                            {link.attribute} → {link.to}
                          </button>
                          <span
                            className={`ml-2 rounded-full px-1.5 py-0.5 text-[10px] ring-1 ring-inset ${DELETE_RULE_CLASS[link.deleteRule] ?? ""}`}
                          >
                            {link.deleteRule}
                          </span>
                          {link.external ? <span className="text-muted-foreground"> · module not synced</span> : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                    Points at this entity
                  </p>
                  {incoming.length === 0 ? (
                    <p className="text-muted-foreground pt-1">Nothing in the cache.</p>
                  ) : (
                    <ul className="space-y-1 pt-1">
                      {incoming.map((link) => (
                        <li key={`${link.fromModule}-${link.from}-${link.attribute}`}>
                          <button type="button" onClick={() => setSelected(link.from)} className="hover:underline">
                            {link.fromModule}.{link.from}.{link.attribute}
                          </button>
                          <span
                            className={`ml-2 rounded-full px-1.5 py-0.5 text-[10px] ring-1 ring-inset ${DELETE_RULE_CLASS[link.deleteRule] ?? ""}`}
                          >
                            {link.deleteRule}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">Who touches it</CardTitle>
                <CardDescription>
                  {Object.entries(entity.ops)
                    .map(([op, count]) => `${count} ${op.toLowerCase()}`)
                    .join(", ") || "nothing in the cache reads or writes it"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">
                  {entity.touches.map((touch, index) => (
                    <li key={`${touch.module}.${touch.element}-${index}`} className="flex items-baseline justify-between gap-2 py-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenElement(`${touch.module}.${touch.element}`)}
                        className="hover:underline text-left underline-offset-4"
                      >
                        <span className="text-muted-foreground">{touch.module}.</span>
                        {touch.element}
                      </button>
                      <span className="text-muted-foreground shrink-0 font-mono text-xs">
                        {touch.op}
                        {touch.line ? ` · line ${touch.line}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
