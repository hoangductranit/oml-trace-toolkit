import { hubDb, jsonError, portfolioOrThrow } from "@/lib/trace-hub/server";
import { entityTouch } from "@/lib/trace-hub/db/queries";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const db = hubDb();
    const portfolio = portfolioOrThrow(db, params.get("portfolio") ?? undefined);

    const entities = portfolio.modules.flatMap((mod) =>
      mod.entities.map((entity) => {
        const touches = entityTouch(db, entity.name, portfolio.id);
        const ops: Record<string, number> = {};
        for (const touch of touches) ops[touch.op] = (ops[touch.op] ?? 0) + 1;
        return {
          module: mod.name,
          platform: mod.platform,
          layer: mod.layer,
          name: entity.name,
          isStatic: entity.isStatic,
          isPublic: entity.isPublic,
          exposeReadOnly: entity.exposeReadOnly,
          description: entity.description,
          attributes: entity.attributes,
          indexes: entity.indexes,
          foreignKeys: entity.foreignKeys,
          volume: entity.volume,
          ops,
          touches,
        };
      }),
    );

    const byName = new Map(entities.map((entity) => [entity.name.toLowerCase(), entity]));
    const links = entities.flatMap((entity) =>
      entity.foreignKeys.map((fk) => ({
        fromModule: entity.module,
        from: entity.name,
        attribute: fk.attribute,
        to: fk.targetEntity,
        toModule: byName.get(fk.targetEntity.toLowerCase())?.module,
        deleteRule: fk.deleteRule,
        targetModule: fk.targetModule,
        /** A reference into a module the hub has not read yet. */
        external: !byName.has(fk.targetEntity.toLowerCase()),
      })),
    );

    return Response.json({ entities, links });
  } catch (error) {
    return jsonError(error, 404);
  }
}
