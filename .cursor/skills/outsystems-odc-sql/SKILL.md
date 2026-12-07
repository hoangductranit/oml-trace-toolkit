---
name: outsystems-odc-sql
description: "OutSystems Developer Cloud SQL on Aurora PostgreSQL. Use for any ODC SQL node, Advanced Query, aggregate that should become SQL, LIKE or CIAI search, LIMIT, INSERT, UPDATE, DELETE, CTE, window function, SQL timeout, nondeterministic collation error, Expand Inline, EncodeSql, Test Query mismatch, external PostgreSQL or Data Fabric SQL, or an O11 SQL Server or Oracle query being rewritten for ODC. Not for OutSystems 11 Service Studio SQL, which targets SQL Server or Oracle."
---

# ODC SQL (Aurora PostgreSQL)

Read this before writing or fixing SQL in an OutSystems Developer Cloud app. The runtime database for ODC apps is Aurora PostgreSQL. A SQL node does not always speak PostgreSQL: ODC Studio picks the dialect from the entities in the query, and you cannot override that choice.

Official sources, checked December 2026, are listed in [references/sources.md](references/sources.md). Syntax that bites people is in [references/cheat-sheet.md](references/cheat-sheet.md). Read the cheat sheet before you propose a query.

## Which dialect

| Entities in the SQL node | Dialect | What to write |
| --- | --- | --- |
| Only entities created in ODC Studio | Aurora PostgreSQL | PostgreSQL functions, `LIMIT`, `||`, `::type`, `{Entity}.*` |
| Any external entity, or a mix of internal and external | ANSI-92 | Portable statements. ODC parses them and generates the external dialect. Salesforce and SAP SQL are experimental. |

Entity names go in `{Entity}`. Attribute names go in `[Attribute]`. Qualify attributes as `{Entity}.[Attribute]` on external queries so a rename in ODC Portal still maps to the real column. In ANSI-92, an unquoted identifier is uppercased: `subquery.id` becomes `SUBQUERY.ID`, and `subquery.[id]` does not match it. Quote with `[ ]` or `" "`.

## Prefer an aggregate

Use an aggregate for a filter, a sort, a join, or a simple group. Use a SQL node only when the aggregate cannot express it:

- window functions, recursive CTEs, or a subquery the aggregate editor cannot build
- a dynamic `IN` list that is too large for aggregate filters
- a bulk insert, update, or delete
- a stored procedure or function on an external database (`CALL`)

Do not seed sample data with SQL `INSERT`. Use the generated `Create<Entity>` actions.

## Shape of a safe query

- Put values in query parameters (`@Name`). Leave **Expand Inline** off. Prepared statements are the default protection.
- Turn Expand Inline on only when the value must be a SQL fragment, never for a user-typed value. Encode string literals with `EncodeSql`. Do not `EncodeSql` a whole `WHERE` or a comma-joined `IN` list. Do not hand-escape with `Replace`.
- The output structure attributes match the `SELECT` list in order, count, and type. A mismatch is a runtime error, not a design-time error.
- List the columns you need. `SELECT {Entity}.*` fetches every attribute. SQL nodes do not trim columns the way aggregates do.
- Put `LIMIT` in the SQL text. The SQL node's **Max. Records** only limits what the test UI shows. It does not limit the rows Aurora fetches. That is the "Unlimited records in SQL query" finding.
- Do not put a SQL node inside a loop. One query, then iterate the result in memory.
- Do not use `COMMIT` on internal entities. ODC rejects it and protects internal data during Test Query.

## Case and accent

Text columns ODC creates use a non-deterministic collation.

- `=`, `<>`, `>`, `>=`, `<`, `<=` are case- and accent-insensitive. That is the normal ODC comparison.
- `LIKE`, `SIMILAR TO`, and regular expressions are not. They fail at runtime with `nondeterministic collations, in which these operators are not supported`.
- Wrap both sides: `caseaccent_normalize({Org}.[Name] collate "default") LIKE caseaccent_normalize('%asd%')`. Keep `collate "default"` on the column. A literal pattern can omit it.

## O11 SQL that must change

| O11 (SQL Server) | ODC internal entity (Aurora PostgreSQL) |
| --- | --- |
| `SELECT TOP 10 * FROM {Organization}` | `SELECT {Organization}.* FROM {Organization} LIMIT 10` |
| `'First' + 'Last'` | `'First' \|\| 'Last'` |
| `ORDER BY NEWID()` | `ORDER BY RANDOM()` |
| `{Time}.[Time] > '11:01:41'` | `{Time}.[Time]::time > '11:01:41'` |
| `INSERT INTO {Product} ({Product}.[Name]) VALUES ('abc')` | `INSERT INTO {Product}([Name]) VALUES ('abc')` |
| `SET {Products}.[Name] = 'abc'` | `SET [Name] = 'abc'` |

Do not paste this PostgreSQL into an OutSystems 11 module. O11 SQL is SQL Server or Oracle. The O11 skill says the same thing.

## External and mashup queries

ODC does not send ANSI-92 text straight to the external server. It normalizes the query and pushes down filters, sorts, calculations, aggregates, and joins that stay on one system. Joins across systems run inside ODC. Filter and limit before that join, or the mashup cost check fails when QA or Production has more rows than Development.

- `SELECT`, `WITH`, `INSERT`, `UPDATE`, `UPSERT`, `DELETE`, and `CALL` are the supported statements.
- Several statements separated by `;` must use the same connection. They run in one `READ COMMITTED` transaction when the source supports transactions (PostgreSQL does; Salesforce and SAP OData do not). Only the last statement's result comes back. The transaction commits when the last statement succeeds, before rows are fetched.
- `UPDATE` and `DELETE` with no `WHERE` change every row. ANSI-92 `UPDATE` does not allow a subquery in `WHERE`. Qualify every assigned attribute, and assign each attribute once.
- Test Query on an external `INSERT`, `UPDATE`, `DELETE`, or `CALL` commits immediately. Internal entities are protected.
- Test Query uses a different path from the published app. Trust it for logic. Recheck a heavy query in the target stage with real volumes.
- An external PostgreSQL connection that overwrites nulls with defaults mishandles empty text for Time, wide numeric and decimal, float, XML, JSON, UUID, and enum. Set an explicit default such as `00:00:00` or `0`.
- ODC entities have one identifier. On an external table with a composite key, Update and Delete entity actions use only that one identifier and can change the wrong rows. For SQL, put every key column in the `WHERE`.

## PostgreSQL 13 to 16

ODC documented the runtime database on PostgreSQL 13, with an upgrade to PostgreSQL 16. Aurora is the engine either way. If a query used to work and now returns a different number, null, or regex match, check [references/postgres-16.md](references/postgres-16.md) before rewriting the business logic.

- `EXTRACT(EPOCH ...)` returns more decimal places on 16. Cast to `double precision` to keep the old scale, or to `numeric` to keep the new one.
- `var_samp` of a `NaN` numeric is `NaN` on 13 and `NULL` on 16. `COALESCE` it only when the caller still needs `NaN`.
- With the regex `n` flag, `\W` and `\D` now match newlines. Use `[^\w\n]` or `[^\d\n]`.
- A backreference no longer keeps `\y` or `\M`. Repeat the boundary after the backreference: `\1\y`.
- `[0-\w]` is an invalid range on both versions (`2201B`). Write `[0\w]`, or put a literal hyphen at the end: `[\wz-]`.

## Indexes

Index attributes used in filters, sorts, and joins. A composite index follows the same column order as the query. Prefer high-cardinality columns (dates, short text) over booleans. Extra indexes slow inserts and updates. ODC has no composite primary key; a unique index is the alternate key.

## When you change an app

A SQL fix is still an ODC edit. Follow the workspace rule: name the tenant and the app, give the plan, and wait for a yes before a Mentor turn. Do not publish unless the user asks. After the change is applied, give the ODC Studio comparison link once.
