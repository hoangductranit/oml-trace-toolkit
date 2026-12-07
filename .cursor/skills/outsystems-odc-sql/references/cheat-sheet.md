# ODC SQL cheat sheet

Internal entities only. Aurora PostgreSQL inside the SQL node. Placeholders stay `{Entity}` and `[Attribute]`.

## Read

```sql
SELECT {Order}.[Id], {Order}.[Number], {Customer}.[Name]
FROM {Order}
INNER JOIN {Customer} ON {Customer}.[Id] = {Order}.[CustomerId]
WHERE {Order}.[StatusId] = @StatusId
  AND caseaccent_normalize({Customer}.[Name] collate "default")
      LIKE caseaccent_normalize(@NamePattern)
ORDER BY {Order}.[CreatedOn] DESC
LIMIT @MaxRows
```

`@NamePattern` is a normal parameter, for example `%tan%`. Do not Expand Inline it.

## Search that used to be LIKE

This fails on ODC text columns:

```sql
WHERE {Org}.[Name] LIKE '%asd%'
```

This is the supported form:

```sql
WHERE caseaccent_normalize({Org}.[Name] collate "default")
      LIKE caseaccent_normalize('%asd%')
```

Same wrapper for `SIMILAR TO` and for the subject of `regexp_replace`.

## Write

```sql
INSERT INTO {Product} ([Name], [Price])
VALUES (@Name, @Price)
```

```sql
UPDATE {Product}
SET [Name] = @Name
WHERE {Product}.[Id] = @ProductId
```

```sql
DELETE FROM {Product}
WHERE {Product}.[Id] = @ProductId
```

One row target in the `WHERE`. A missing `WHERE` updates or deletes the whole entity.

## Time, text, random row

```sql
WHERE {Slot}.[StartTime]::time > '11:01:41'
```

```sql
WHERE {Org}.[Name] = 'First' || 'Last'
```

```sql
SELECT {Org}.*
FROM {Org}
ORDER BY RANDOM()
LIMIT 1
```

## External ANSI-92

Use this dialect as soon as one entity comes from a connection. Qualify every column.

```sql
UPDATE {Customer}
SET {Customer}.[Name] = @Name
WHERE {Customer}.[Id] = @CustomerId
```

```sql
CALL "connectionId"."actionName" ("param1" = @Param1);
```

Several statements need the same connection. Only the last statement returns rows. An external `INSERT`, `UPDATE`, `DELETE`, or `CALL` in Test Query commits immediately.

Unquoted names are uppercased. `[id]` and `id` are different identifiers.
