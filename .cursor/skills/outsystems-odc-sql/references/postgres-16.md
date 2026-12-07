# PostgreSQL 13 to 16 changes that show up in ODC SQL

Source: OutSystems, "Upgrade to PostgreSQL 16". The runtime database was documented on PostgreSQL 13 and upgraded toward PostgreSQL 16. The engine is still Aurora PostgreSQL. These are the behavior changes OutSystems called out for application SQL.

## EXTRACT returns a longer fraction

`EXTRACT(EPOCH FROM {Entity}.[Timestamp]) / 3600` has 9 decimal places on 13 and 12 on 16.

Keep the old scale:

```sql
SELECT EXTRACT(EPOCH FROM {Entity}.[Timestamp])::double precision / 3600
```

Keep the new scale:

```sql
SELECT EXTRACT(EPOCH FROM {Entity}.[Timestamp])::numeric / 3600
```

## var_samp of NaN

`var_samp` of a numeric `NaN` returns `NaN` on 13 and `NULL` on 16. Use `COALESCE` only when the screen still needs the `NaN` text. Do not use it to turn real SQL `NULL`s into `NaN`.

## Newline-sensitive regex

With flag `n`, `\W` and `\D` now match a newline, so a replacement can join two lines. Exclude the newline yourself:

```sql
regexp_replace(text, '[^\w\n]', '-', 'gn')
regexp_replace(text, '[^\d\n]', '-', 'gn')
```

## Backreferences drop boundaries

`\1` is the captured text only. It no longer implies `\y` or `\M` from the group. Write the boundary again: `\1\y` or `\1\M`.

## Invalid character ranges

`[0-\w]` fails on 13 and on 16 with SQL state `2201B` (`invalid regular expression: invalid character range`). Match the shorthand without a range, `[0\w]`. To match a hyphen as a character, put it last: `[\wz-]`.
