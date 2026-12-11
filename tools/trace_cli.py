#!/usr/bin/env python3
"""Query the OML Trace Hub cache straight from Python, with no dependencies.

This exists for AI coding agents and for scripts. It reads the same SQLite file
the web hub and the Node CLI use, so a question costs a few milliseconds and no
tokens at all. Output is JSON by default, which is what an agent wants; pass
--text for something a person can read.

    python3 tools/trace_cli.py overview
    python3 tools/trace_cli.py search "expand inline"
    python3 tools/trace_cli.py entity-touch Claim
    python3 tools/trace_cli.py find-references DeleteClaim
    python3 tools/trace_cli.py findings --severity Critical --category SQL
    python3 tools/trace_cli.py code --lang javascript --module Claims_UI
    python3 tools/trace_cli.py gaps

The audit itself (and the issue investigator) live in the TypeScript engine, so
run `npm run hub -- analyze` or `npm run hub -- investigate "..."` for those; this
tool reads what they stored.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import sys
from pathlib import Path
from typing import Any

DEFAULT_DIR = ".oml-hub"
DB_NAME = "trace-hub.db"


def db_path(explicit: str | None) -> Path:
    if explicit:
        return Path(explicit)
    env = os.environ.get("TRACE_HUB_DB")
    if env:
        return Path(env)
    base = os.environ.get("TRACE_HUB_DIR", DEFAULT_DIR)
    here = Path(__file__).resolve().parent.parent
    candidate = Path(base)
    if not candidate.is_absolute():
        candidate = here / candidate
    return candidate / DB_NAME


def connect(explicit: str | None) -> sqlite3.Connection:
    path = db_path(explicit)
    if not path.exists():
        sys.exit(
            f"No cache at {path}.\n"
            "Fill it first: `npm run seed` for the demo portfolio, "
            "`npm run hub -- import <file>`, or `npm run hub -- sync <connection>`."
        )
    conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def active_portfolio(conn: sqlite3.Connection, explicit: str | None) -> str:
    if explicit:
        return explicit
    row = conn.execute("SELECT value FROM hub_meta WHERE key = 'active_portfolio'").fetchone()
    if row and row["value"]:
        return str(row["value"])
    row = conn.execute("SELECT id FROM portfolios ORDER BY created_at LIMIT 1").fetchone()
    if not row:
        sys.exit("The cache holds no portfolio yet.")
    return str(row["id"])


def rows_to_dicts(rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    return [{k: r[k] for k in r.keys()} for r in rows]


def has_fts5(conn: sqlite3.Connection) -> bool:
    try:
        conn.execute("SELECT count(*) FROM search_fts WHERE search_fts MATCH 'a*'").fetchone()
        return True
    except sqlite3.Error:
        return False


def fts_query(raw: str) -> str:
    terms = [t for t in re.findall(r"[A-Za-z0-9_.]{2,}", raw)]
    if not terms:
        return ""
    return " OR ".join(f'"{t}"*' for t in terms)


# ------------------------------------------------------------------ commands


def cmd_overview(conn: sqlite3.Connection, args: argparse.Namespace) -> Any:
    pid = active_portfolio(conn, args.portfolio)
    portfolio = conn.execute("SELECT * FROM portfolios WHERE id = ?", (pid,)).fetchone()

    def count(sql: str, *params: Any) -> int:
        return int(conn.execute(sql, (pid, *params)).fetchone()[0])

    return {
        "portfolio": {k: portfolio[k] for k in portfolio.keys()} if portfolio else None,
        "modules": rows_to_dicts(
            conn.execute(
                "SELECT name, platform, layer, kind, source_kind AS sourceKind, revision "
                "FROM modules WHERE portfolio_id = ? ORDER BY name",
                (pid,),
            ).fetchall()
        ),
        "counts": {
            "modules": count("SELECT COUNT(*) FROM modules WHERE portfolio_id = ?"),
            "screens": count("SELECT COUNT(*) FROM elements WHERE portfolio_id = ? AND kind = 'Screen'"),
            "actions": count("SELECT COUNT(*) FROM elements WHERE portfolio_id = ? AND kind = 'Action'"),
            "entities": count("SELECT COUNT(*) FROM entities WHERE portfolio_id = ?"),
            "nodes": count("SELECT COUNT(*) FROM nodes WHERE portfolio_id = ?"),
            "findings": count("SELECT COUNT(*) FROM findings WHERE portfolio_id = ?"),
            "extractionGaps": count("SELECT COUNT(*) FROM extraction_gaps WHERE portfolio_id = ?"),
        },
        "findingsBySeverity": rows_to_dicts(
            conn.execute(
                "SELECT severity, COUNT(*) AS count FROM findings WHERE portfolio_id = ? GROUP BY severity",
                (pid,),
            ).fetchall()
        ),
        "aiTokensUsed": 0,
    }


def cmd_search(conn: sqlite3.Connection, args: argparse.Namespace) -> Any:
    pid = active_portfolio(conn, args.portfolio)
    query = " ".join(args.terms)

    if has_fts5(conn):
        match = fts_query(query)
        if not match:
            return []
        rows = conn.execute(
            "SELECT kind, module, element, node, line, title, "
            "       bm25(search_fts) AS rank, "
            "       snippet(search_fts, 0, '[', ']', ' … ', 18) AS excerpt "
            "  FROM search_fts "
            " WHERE search_fts MATCH ? AND portfolio_id = ? "
            " ORDER BY rank LIMIT ?",
            (match, pid, args.limit),
        ).fetchall()
        return rows_to_dicts(rows)

    # Some Python builds ship a SQLite without FTS5; fall back to a scan so the
    # tool still answers rather than failing.
    like = f"%{query}%"
    rows = conn.execute(
        "SELECT kind, module, element, node, line, title, 0 AS rank, substr(text, 1, 240) AS excerpt "
        "  FROM search_fts WHERE portfolio_id = ? AND text LIKE ? LIMIT ?",
        (pid, like, args.limit),
    ).fetchall()
    return rows_to_dicts(rows)


def cmd_entity_touch(conn: sqlite3.Connection, args: argparse.Namespace) -> Any:
    pid = active_portfolio(conn, args.portfolio)
    rows = conn.execute(
        "SELECT o.module, o.element, o.node_id AS node, o.op, n.line, n.label "
        "  FROM entity_ops o "
        "  LEFT JOIN nodes n ON n.portfolio_id = o.portfolio_id AND n.module = o.module "
        "       AND n.element = o.element AND n.node_id = o.node_id "
        " WHERE o.portfolio_id = ? AND LOWER(o.entity) = LOWER(?) "
        " ORDER BY o.module, o.element, n.line",
        (pid, args.entity),
    ).fetchall()
    return rows_to_dicts(rows)


def cmd_find_references(conn: sqlite3.Connection, args: argparse.Namespace) -> Any:
    pid = active_portfolio(conn, args.portfolio)
    name = args.name
    callers = conn.execute(
        "SELECT module, element, node_id AS node, line, label, call_module AS target_module, "
        "       call_action AS target_action "
        "  FROM nodes WHERE portfolio_id = ? AND LOWER(call_action) = LOWER(?) "
        " ORDER BY module, element, line",
        (pid, name),
    ).fetchall()
    declarations = conn.execute(
        "SELECT module, name AS element, kind, is_public AS isPublic "
        "  FROM elements WHERE portfolio_id = ? AND LOWER(name) = LOWER(?)",
        (pid, name),
    ).fetchall()
    entity_ops = conn.execute(
        "SELECT module, element, node_id AS node, op FROM entity_ops "
        " WHERE portfolio_id = ? AND LOWER(entity) = LOWER(?)",
        (pid, name),
    ).fetchall()
    foreign_keys = conn.execute(
        "SELECT module, entity, attribute, target_entity AS targetEntity, delete_rule AS deleteRule "
        "  FROM foreign_keys WHERE portfolio_id = ? AND LOWER(target_entity) = LOWER(?)",
        (pid, name),
    ).fetchall()
    return {
        "callers": rows_to_dicts(callers),
        "declarations": rows_to_dicts(declarations),
        "entityOps": rows_to_dicts(entity_ops),
        "foreignKeysPointingHere": rows_to_dicts(foreign_keys),
    }


def cmd_findings(conn: sqlite3.Connection, args: argparse.Namespace) -> Any:
    pid = active_portfolio(conn, args.portfolio)
    sql = (
        "SELECT rule_id AS ruleId, category, severity, title, detail, remediation, "
        "       module, element, node, line, snippet "
        "  FROM findings WHERE portfolio_id = ?"
    )
    params: list[Any] = [pid]
    if args.severity:
        sql += " AND LOWER(severity) = LOWER(?)"
        params.append(args.severity)
    if args.category:
        sql += " AND LOWER(category) = LOWER(?)"
        params.append(args.category)
    if args.module:
        sql += " AND LOWER(module) = LOWER(?)"
        params.append(args.module)
    if args.rule:
        sql += " AND LOWER(rule_id) = LOWER(?)"
        params.append(args.rule)
    sql += (
        " ORDER BY CASE severity WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 "
        "          WHEN 'Medium' THEN 2 ELSE 3 END, module, element, line LIMIT ?"
    )
    params.append(args.limit)
    return rows_to_dicts(conn.execute(sql, params).fetchall())


def cmd_code(conn: sqlite3.Connection, args: argparse.Namespace) -> Any:
    pid = active_portfolio(conn, args.portfolio)
    sql = (
        "SELECT module, name, lang, owner, owner_kind AS ownerKind, element_name AS element, "
        "       node_id AS node, extracted, reason, line_count AS lineCount"
        + (", code" if args.with_code else "")
        + "  FROM code_fragments WHERE portfolio_id = ?"
    )
    params: list[Any] = [pid]
    if args.lang:
        sql += " AND lang = ?"
        params.append(args.lang)
    if args.module:
        sql += " AND LOWER(module) = LOWER(?)"
        params.append(args.module)
    sql += " ORDER BY module, lang, name LIMIT ?"
    params.append(args.limit)
    return rows_to_dicts(conn.execute(sql, params).fetchall())


def cmd_gaps(conn: sqlite3.Connection, args: argparse.Namespace) -> Any:
    pid = active_portfolio(conn, args.portfolio)
    gaps = conn.execute(
        "SELECT module, area, reason, remedy FROM extraction_gaps WHERE portfolio_id = ? ORDER BY module",
        (pid,),
    ).fetchall()
    sources = conn.execute(
        "SELECT module_name AS module, revision, digest, source_kind AS sourceKind, synced_at AS syncedAt "
        "  FROM sync_state WHERE portfolio_id = ? ORDER BY module",
        (pid,),
    ).fetchall()
    return {"gaps": rows_to_dicts(gaps), "sources": rows_to_dicts(sources)}


def cmd_modules(conn: sqlite3.Connection, args: argparse.Namespace) -> Any:
    pid = active_portfolio(conn, args.portfolio)
    modules = conn.execute(
        "SELECT name, display_name AS displayName, platform, kind, layer, app, revision, "
        "       source_kind AS sourceKind, size_bytes AS sizeBytes "
        "  FROM modules WHERE portfolio_id = ? ORDER BY name",
        (pid,),
    ).fetchall()
    deps = conn.execute(
        "SELECT consumer, producer, kind, elements FROM module_deps WHERE portfolio_id = ? ORDER BY consumer",
        (pid,),
    ).fetchall()
    return {"modules": rows_to_dicts(modules), "dependencies": rows_to_dicts(deps)}


# --------------------------------------------------------------------- main


def print_text(value: Any) -> None:
    if isinstance(value, list):
        for item in value:
            if isinstance(item, dict):
                print("  ".join(f"{k}={v}" for k, v in item.items() if v not in (None, "")))
            else:
                print(item)
        return
    if isinstance(value, dict):
        for key, item in value.items():
            print(f"[{key}]")
            print_text(item)
        return
    print(value)


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="trace_cli.py",
        description="Read the OML Trace Hub cache. No network, no tokens.",
    )
    # These are shared by every subcommand and go after it, as in
    # `trace_cli.py findings --severity Critical --text`.
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--db", help="path to trace-hub.db")
    common.add_argument("--portfolio", help="portfolio id (defaults to the active one)")
    common.add_argument("--text", action="store_true", help="human-readable output instead of JSON")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("overview", help="what the cache holds", parents=[common])
    sub.add_parser("modules", help="modules and their declared references", parents=[common])

    p = sub.add_parser(
        "search", parents=[common], help="full-text search over logic, SQL, CSS and JavaScript"
    )
    p.add_argument("terms", nargs="+")
    p.add_argument("--limit", type=int, default=20)

    p = sub.add_parser(
        "entity-touch", parents=[common], help="every read, create, update and delete of an entity"
    )
    p.add_argument("entity")

    p = sub.add_parser("find-references", parents=[common], help="callers, declarations and foreign keys for a name")
    p.add_argument("name")

    p = sub.add_parser("findings", parents=[common], help="stored audit findings")
    p.add_argument("--severity")
    p.add_argument("--category")
    p.add_argument("--module")
    p.add_argument("--rule")
    p.add_argument("--limit", type=int, default=50)

    p = sub.add_parser("code", parents=[common], help="extracted SQL, CSS, JavaScript and extension code")
    p.add_argument("--lang", choices=["sql", "css", "javascript", "csharp"])
    p.add_argument("--module")
    p.add_argument("--with-code", action="store_true")
    p.add_argument("--limit", type=int, default=50)

    sub.add_parser("gaps", parents=[common], help="what could not be read, and where each module came from")

    args = parser.parse_args()
    handlers = {
        "overview": cmd_overview,
        "modules": cmd_modules,
        "search": cmd_search,
        "entity-touch": cmd_entity_touch,
        "find-references": cmd_find_references,
        "findings": cmd_findings,
        "code": cmd_code,
        "gaps": cmd_gaps,
    }

    conn = connect(args.db)
    try:
        result = handlers[args.command](conn, args)
    finally:
        conn.close()

    if args.text:
        print_text(result)
    else:
        print(json.dumps(result, indent=2, default=str))


if __name__ == "__main__":
    main()
