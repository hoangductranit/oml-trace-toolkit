# OML Trace Hub

A local inspector for OutSystems applications, for OutSystems 11 and OutSystems Developer Cloud. You
connect it to an environment once, or drop module files on it, and from then on every question is
answered from a local SQLite cache. **No part of the model is ever sent to an AI model, so every
analysis in this tool costs zero tokens.**

It does three things:

1. **Reads your modules** — logic flows, entities, screens, actions, roles, REST endpoints, SQL
   queries, aggregates, CSS, and the JavaScript inside modules — into one cross-module model.
2. **Audits them** with 101 deterministic rules across architecture, logic, SQL, CSS, JavaScript,
   security, and the things people usually forget (empty states, indexes, audit trails,
   descriptions).
3. **Investigates an issue you describe in plain words.** You say what users report; it ranks the
   places in the model that can produce that symptom, traces the path through the modules that
   reaches each one, and states the assumptions behind each answer and how to confirm them.

What it never does is guess past something it could not read. An encrypted `.oml`, an ODC action body
the API does not expose, a minified script — each becomes a recorded gap that the audit, the
investigator and the UI all report, so you always know how much of the answer the hub is sure about.

## Run it

```bash
npm install
npm run seed     # loads a 5-module demo portfolio so the hub opens with data
npm run dev      # http://127.0.0.1:4398
```

On Windows, `Start.bat` does the same three steps; on macOS and Linux, `./start.sh`.

The demo portfolio is a deliberately defective claims application spanning four O11 modules and one
ODC app, so every rule category has something to show: a reference cycle, an upward layer reference,
an `Expand Inline` SQL parameter, a query inside a loop, anonymous screens that write data, an API
key in client script, `!important` in a theme, T-SQL written against ODC's PostgreSQL, and two
modules the hub could only read in part.

## The web hub

| Tab | What it answers |
| --- | --- |
| Investigate an issue | "Users say deleting a claim also deletes the claimant" → ranked causes, each with its cross-module path, its assumptions and how to verify it |
| Overview | What the cache holds, findings by severity and area, what could not be read, and what this analysis would have cost as a prompt |
| Audit findings | All 101 rules' output, filterable by severity, area and module, each with the code and the fix |
| Architecture | Module dependencies drawn by layer, with upward references and cycles marked, plus the share of the model and the risk each module carries |
| Flows | Any screen, block or action: its flow step by step, an inspector for the selected step (SQL, aggregate, JavaScript, entity operations, role checks), and every entry point that reaches it |
| Data model | Entities, attributes, indexes, foreign keys with their delete rules, and every read and write of each entity across modules |
| Sync & import | Connect an environment, or drop files on it |

## The command line

The same engine, for scripting and for AI agents that should read facts instead of being handed a
model.

```bash
npm run hub -- status
npm run hub -- analyze --category SQL
npm run hub -- investigate "the claim list takes 40 seconds to open and times out on the dashboard"
npm run hub -- trace Claims_CS.DeleteClaim
npm run hub -- entity-touch Claimant
npm run hub -- find-references DeleteClaim
npm run hub -- search "expand inline"
npm run hub -- gaps
npm run hub -- rules
npm run hub -- import ./exports/Claims_CS.oml ./exports/ClaimsApp.oap
npm run hub -- remove Claims_CS          # or --imported for every file import
npm run hub -- export --out snapshot.json
```

`--json` on any read command gives machine-readable output. `tools/trace_cli.py` reads the same cache
from Python with nothing but the standard library, for agents that should not pay Node's start-up
cost:

```bash
python3 tools/trace_cli.py overview
python3 tools/trace_cli.py search innerHTML --text
python3 tools/trace_cli.py findings --severity Critical
```

## Connecting an environment

Add a connection once, from the Sync tab or the CLI, then type its credential once. The connection
itself stores hosts and ids only.

```bash
npm run hub -- connect --kind odc --host mytenant.outsystems.dev --label "ODC development"
npm run hub -- credentials odc          # type the client id and secret, not echoed
npm run hub -- credentials odc --show   # where each one is coming from
npm run hub -- connect --kind o11-service-studio --label "Service Studio"
npm run hub -- sync                     # delta: only modules whose revision moved
npm run hub -- sync --full
```

| Connector | What it reads | What it needs |
| --- | --- | --- |
| `o11-service-studio` | The deepest read available for O11: the module open in Service Studio, through its in-process MCP server | Service Studio running locally with its MCP server started. No token |
| `o11-lifetime` | Applications, environments, versions and module source for a whole O11 infrastructure | `LIFETIME_TOKEN` (a LifeTime service account token with Download Source Code) |
| `o11-service-center` | Module binaries from one O11 environment | `SERVICE_CENTER_USER`, `SERVICE_CENTER_PASSWORD` |
| `odc` | Deployed assets and their source from an ODC tenant, through the Portfolio and Asset Repository APIs | `ODC_CLIENT_ID`, `ODC_CLIENT_SECRET` (an API client with Asset management permission) |

### Where the credential comes from

None of these APIs has an interactive browser sign-in to cache. ODC's source-code APIs authenticate
as an **API client** (Organization settings → API clients, with the Asset management permission),
LifeTime takes a **service-account token**, and Service Center takes a **user and password**. Service
Studio needs nothing at all, because it is already signed in to your environment and its MCP server
runs on your own machine — which is also why it gives the deepest read.

So the hub asks you to paste the value once, and then keeps it:

1. **Typed into the hub.** The Credentials panel on a connection, or `hub credentials <connection>`.
   Values go to `.oml-hub/credentials.json`, written owner-only (0600) beside the cache and outside
   the repository, the way a CLI keeps its own credentials. **Forget stored credentials** deletes
   them.
2. **From the environment.** Export `ODC_CLIENT_ID` and friends in the shell that starts the hub, or
   in Cloud Agents add them under **Cloud Agents → Secrets** in the Cursor Dashboard. An environment
   variable always wins over a stored value, so a shared machine can keep every secret out of files.

`.oml-hub/connections.json` never holds a credential, and the web API never sends a stored value back
to the page. Where the hub itself runs on a shared or cloud machine, prefer the environment path:
a typed credential is stored on whichever machine serves the page.

Offline is a first-class path. If you cannot open a port to an environment, export the modules and
import the files: `.oml` module exports, `.oap`/`.osp` application packages, generated source zips,
model XML, or a snapshot another hub exported.

One honest limit on dropped files: a modern `.oml` has an encrypted model, not merely a compressed
one. The hub reads the container, recovers any fragment that is only compressed, and reports the rest
as an extraction gap, so an encrypted module lands in the cache as a shell — name, size, platform
version, digest — and no rule ever pretends it read the logic. For screens, action flows, SQL and
JavaScript, use a connection: Service Studio's MCP server for O11, or the ODC APIs for a tenant.

An import is reversible. The Sync tab lists every module that came from a file, and **Remove** takes
that module out with everything read from it: elements, flow nodes, entities, code fragments,
extraction gaps, findings and search rows, after which the audit is re-run on what is left. The
uploaded file itself was never written to disk, so nothing else of it remains. `hub remove <module>`
and `hub remove --imported` do the same from a terminal. A reference from another module to a removed
one is left alone on purpose: the dependency is still real, and the graph shows it as unresolved.

## What the audit looks for

101 rules, every one of them a pattern over the local model, with a stable id you can cite in a review:

- **Architecture (ARCH)** — upward references, reference cycles, cross-platform references, entities
  outside their layer, publicly writable entities, god modules, orphans, duplicate entity homes.
- **Logic (LOG)** — queries inside loops, missing record limits, absent exception handling,
  uncommitted timers, unreachable and dead-end flows, client-side writes, unused public logic.
- **SQL** — `Expand Inline` injection, concatenated parameters, `SELECT *`, leading-wildcard `LIKE`,
  implicit joins, missing limits, and T-SQL written against ODC, which runs Aurora PostgreSQL.
- **CSS** — `!important`, hard-coded colours instead of theme tokens, fixed pixel widths, inline
  styles, specificity wars, `!important` on layout, RTL-hostile properties.
- **JavaScript (JS)** — `eval`, markup written straight into the DOM, credentials in client script,
  jQuery against OutSystems-managed DOM, timers never cleared, promises without a catch.
- **Security (SEC)** — anonymous screens that write, exposed REST without authentication, clear-text
  credentials, deletes reachable with no role check on any path, personal data on screen.
- **What I missed (MISS)** — missing empty, loading and error states, undocumented public elements,
  foreign keys without indexes, no audit trail, no unique business key, unfiltered screen aggregates.
- **Extraction (EXT)** — everything the hub could not read, and what to do about it.

## How it works

```
connectors ──┐
files ───────┼──► parsers ──► one cross-module model ──► SQLite + FTS5 cache ──┬──► audit (101 rules)
             │                 (entities, flows, code)      (.oml-hub/)        ├──► investigator
             └── snapshots                                                     ├──► web hub
                                                                               └──► CLI (Node, Python)
```

The cache is the whole trick. Reading an environment is the only step that touches a network, and a
refresh only re-reads modules whose revision moved. Everything after that — the audit, the search,
the tracing, the investigation — runs over the local database, which is why it is instant, works on a
plane, and costs nothing.

## Development

```bash
npm run typecheck
npm run lint
npm test          # 74 tests: parsers, cache, graph, audit, investigator, both CLIs
npm run build
```

The cache and any imported files stay out of git (`.oml-hub/`, `uploads/`). Set `TRACE_HUB_DIR` to
put the cache somewhere else, which is what the tests do.
