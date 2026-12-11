# OML Trace Hub

A local inspector for OutSystems applications, for OutSystems 11 and OutSystems Developer Cloud. You
connect it to an environment once, or drop module files on it, and from then on every question is
answered from a local SQLite cache. **No part of the model is ever sent to an AI model, so every
analysis in this tool costs zero tokens.**

It does three things:

1. **Reads your modules** — logic flows, entities, screens, actions, roles, REST endpoints, SQL
   queries, aggregates, CSS, and the JavaScript inside modules — into one cross-module model.
2. **Audits them** with 106 deterministic rules across architecture, logic, SQL, CSS, JavaScript,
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
| Audit findings | All 106 rules' output, filterable by severity, area and module, each with the code and the fix |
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

Add a connection once, from the Sync tab or the CLI. The connection itself stores hosts and ids only.

```bash
# No key, no secret: sign in as yourself in the browser.
npm run hub -- connect --kind odc-mcp --host mytenant.outsystems.dev --label "ODC"
npm run hub -- signin odc-mcp           # opens your tenant's login page
npm run hub -- signin odc-mcp --status  # whether it is still signed in

# Or an API client, when you want the published source package.
npm run hub -- connect --kind odc --host mytenant.outsystems.dev --label "ODC development"
npm run hub -- credentials odc          # type the client id and secret, not echoed
npm run hub -- credentials odc --show   # where each one is coming from

npm run hub -- connect --kind o11-service-studio --label "Service Studio"
npm run hub -- sync                     # delta: only modules whose revision moved
npm run hub -- sync --full
```

### Choosing what a sync reads

A sync does not have to swallow a tenant. **Sync** lists the environment first — names, kinds and
keys, with none of the contents — and reads nothing until you pick:

```bash
npm run hub -- sync odc-mcp --list              # what is there, read nothing
npm run hub -- sync odc-mcp --only KidStart     # that app, plus what it references
npm run hub -- sync odc-mcp --only KidStart --no-deps   # only that app
npm run hub -- sync odc-mcp --only Claims_ --match substring
```

A picked name means that name: asking for `KidStart` does not drag in `KidStartBilling` and
`KidStartCore` as well. Pass `--match substring` when you do want a prefix like `Claims_`, which is
also what a connection's saved `include` list can hold.

**Also read what they reference** is on by default, and it is the half that matters. An app read
without its libraries has every real reference pointing at something the cache has never heard of, so
the graph fills with unresolved edges and the architecture rules judge a module whose producers are
missing. The sync follows each chosen asset's references outward, up to three rounds, and stops as
soon as a round finds nothing new. Anything still referenced but unread — a platform library such as
`OutSystemsUI` that the environment's listing does not offer by name — is reported as a warning
rather than left to look like a mistake in your code.

Service Center is the exception: its endpoint can only be asked for a module by name, so it has no
listing to show and the picker asks you to type the names instead.

### When a sync comes back thin

An ODC app that syncs with no screens, no entities and no libraries is almost never an app with
nothing in it. The tenant's MCP endpoint names its own tools, and the hub can only call the ones it
recognises: one tenant exposes a typed lookup per element kind, another a single lookup that takes
the kind as an argument, and the parameters differ too — `app` here, `app_key` there.

So the hub reads each tool's own schema and sends only the parameters that tool declares, falls back
to a single generic lookup when there is no typed one, and when a part still comes back empty it
names the call that produced it: `KidStart: no screens. context_screens(app=KidStart, owned_only=false)
answered an object with keys data, paging`. An empty module is a claim about your app, and it only
gets made with the evidence attached.

To see the whole picture before syncing, ask the connection what it offers:

```bash
npm run hub -- tools <connection>          # the catalog, and what the hub matched to what
```

The picker has the same view behind **What does this tenant offer?**. Libraries and related apps are
followed from what each app reports referencing, so a tenant with no references lookup, or one that
has not indexed the app yet, says so rather than quietly syncing one app alone.

### Reading the module you have open in Service Studio (OutSystems 11)

This is the deepest read an OutSystems 11 module has, and the only one that needs no credential at
all. Studio holds the live model of what you are editing and will answer questions about it over an
MCP server it runs in-process, on your own machine:

```bash
npm run hub -- connect --kind o11-service-studio --host 41820 --label "Service Studio"
npm run hub -- tools service-studio                 # the reads it offers, and what it has open
npm run hub -- sync service-studio --only TestMobile_CS
```

Three things have to be true, and the hub says which one is missing rather than reporting an empty
module. **Studio's MCP server does not start on its own** — you start it, and it listens on 41820,
walking forward when that port is busy, which is why the connection takes a port or an address.
**Studio asks you to approve the hub** the first time, naming it; that approval is what mints the
session token, and the hub keeps the token owner-only in `.oml-hub/studio-tokens.json` so a second
command does not put the dialog up again. And **the hub runs on the machine Studio runs on**, since
the server is bound to loopback.

What comes back is the module's entities with their attributes, structures, its own actions with
their signatures, screens and blocks, roles, settings, references — and the JavaScript and
stylesheets it carries, which is what makes the JavaScript and CSS rules run on an O11 module at all:
the `.oml` is encrypted, so no file import can reach them. Action **flow nodes** are the one thing
this catalog does not answer with as structure, and every module read this way records that as a gap,
so the rules that need a node say nothing rather than guessing.

Which reads exist depends on the Studio build, so the hub reads its catalog first and calls only what
is there; `hub tools` and **What does this Studio offer?** in the picker show both the catalog and the
tabs it has open, and a read this build does not have is reported by name.

### Reading the app you have open in ODC Studio

When ODC Studio is open in front of you, the tenant is not the only copy of that app: Studio keeps
the model it is editing on your own disk. The `odc-studio` connector reads that copy, so the hub sees
the app as it is now, including edits that were never published, and calls nothing over the network:

```bash
npm run hub -- connect --kind odc-studio --label "ODC Studio"
npm run hub -- sync odc-studio --list            # what Studio has open, and what you exported
npm run hub -- sync odc-studio --only KidStart
```

**Check which Studio you have open first.** The two look alike and read completely differently. If
its tabs are modules inside an application (`TestMobile_CS (TestMobile)`), the status bar says
*1-Click Publish* and *TrueChange*, or `Integrations` holds SOAP and SAP, that is Service Studio for
OutSystems 11 — use the connector above, not this one. ODC Studio has apps rather than modules, and
no module-in-application tab.

This is not an MCP connection. ODC Studio, unlike OutSystems 11's Service Studio, runs no local MCP
server, so there is nothing to talk to and no port to open — what exists is the file. Studio's
AutoSave copy of each open app lives under `%LOCALAPPDATA%\OutSystems\ODC Studio\AutoSave` on
Windows and `~/Library/Application Support/OutSystems/ODC Studio` on macOS, as a `.bak` that is an
`.oml` in all but name, and the hub also picks up `.oml` files you exported from Studio yourself. Each
listed app says which it is, when it was last written, and the path it came from.

Two limits are worth knowing before you rely on it. **AutoSave exists only while the app is open** —
Studio deletes its copy on close, so the listing is empty with nothing open, and the error names
every folder it looked in rather than leaving you guessing. And the hub reads the machine it runs on:
on a server or a cloud agent, point **Folder** at a directory you exported into, or pass `--path`,
since the Studio on your laptop is not visible from there.

What comes out is whatever the file carries. An ODC `.oml` that the hub can decompress reads as a
normal module — entities, screens, actions and their references. One that is sealed is reported as a
gap with the container probe's measurement next to it, never as an app with nothing in it.

### Which environment it reads from

The same app is a different thing in Development and in Production, so the picker asks which
environment to read before it lists anything, and re-lists when you change it — Production usually
holds older revisions, and sometimes fewer apps:

```bash
npm run hub -- sync odc --list                      # environments, then the default one's assets
npm run hub -- sync odc --list --env Production     # what Production holds right now
npm run hub -- sync odc --env Production --only KidStart
```

The choice is remembered on the connection, and the environment is recorded on the cached portfolio,
so the overview says which stage the findings came from rather than leaving you to remember. Two
environments in different asset portfolios can share a name, so they are labelled the way the
platform labels them: `Development (Finance)`.

Three connectors genuinely cannot narrow this way. The ODC MCP connector reads the tenant's own
indexes, which describe the model rather than a deployment, and Service Studio and ODC Studio read
what is open in front of you; all three still show the environments they can see, with the dropdown
disabled and the reason given, instead of offering a choice that would quietly change nothing.

A file is the other case. Nothing inside an `.oml` or a package says which environment it was
exported from, so the import card has an **exported from** box: whatever you type is recorded as
your word, in those words, and nothing is inferred when you leave it empty.

| Connector | What it reads | What it needs |
| --- | --- | --- |
| `odc-mcp` | Apps, entities with attributes, screens, actions with signatures, structures, roles and references, from an ODC tenant's own read-only indexes | Nothing. You sign in through your browser |
| `odc-studio` | The app ODC Studio has open on this machine, unpublished edits included, from Studio's own AutoSave copy or an `.oml` you exported | Nothing, and no network. ODC Studio on the machine the hub runs on |
| `o11-service-studio` | The deepest read available for O11: the module open in Service Studio — entities, actions, screens, roles, references, and its JavaScript and CSS — through its in-process MCP server | Service Studio on the machine the hub runs on, with its MCP server started and the hub approved. No token |
| `o11-lifetime` | Applications, environments, versions and module source for a whole O11 infrastructure | `LIFETIME_TOKEN` (a LifeTime service account token with Download Source Code) |
| `o11-service-center` | Module binaries from one O11 environment | `SERVICE_CENTER_USER`, `SERVICE_CENTER_PASSWORD` |
| `odc` | Deployed assets and their source from an ODC tenant, through the Portfolio and Asset Repository APIs | `ODC_CLIENT_ID`, `ODC_CLIENT_SECRET` (an API client with Asset management permission) |

### Signing in with no key and no secret

An ODC tenant's own MCP endpoint, `https://<tenant>/mcp`, authenticates a **person**, and it hands
out clients to anyone who asks: it answers an unauthenticated call with its authorization server,
that server registers the hub on the spot (RFC 7591, no client secret), and the hub sends you to
your tenant's normal login page with PKCE. You sign in as yourself. Nothing is typed into the hub,
and there is no key or secret in existence to leak or rotate.

What comes back is an access token and a refresh token. The hub keeps them in `.oml-hub/oauth.json`,
owner-only and outside the repository, and renews the access token itself before each sync — which
is what makes "connect once" literal rather than aspirational. **Sign out** deletes both.

One detail worth knowing before you start: that authorization server accepts **only an `http`
loopback callback** — `http://127.0.0.1:<port>/…`, never an https address. The token is meant for the
machine that signed in. So:

- **The hub runs on the machine you browse from** (the normal case): the login tab comes back to the
  hub by itself and the connection turns green. Nothing else to do.
- **The hub runs somewhere else** (a server, a container, a cloud agent) **and your browser does
  not**: the login tab cannot reach that loopback port, so it fails to load. That page's address
  carries the code. Copy the whole address and paste it into **Address you landed on**, or run
  `hub signin <connection> --paste`. The code is single-use and short-lived; the refresh token that
  comes out of it is what lasts.

What those indexes do **not** carry is the inside of an action: no flow nodes, no SQL text, no
JavaScript or CSS. Every module read this way says exactly that as an extraction gap, and no rule
that needs a flow pretends to have seen one. For that depth, add the `odc` API-client connection,
which downloads the published source package, or drop the package on the hub. Reading over MCP calls
only the tenant's typed, read-only lookups — never Mentor, never a model — so a sync still costs zero
AI tokens.

### Where a credential comes from, for the connectors that need one

The other APIs authenticate as a service, not as a person, so they have no browser sign-in to cache.
ODC's source-code APIs authenticate
as an **API client** (Organization settings → API clients, with the Asset management permission),
LifeTime takes a **service-account token**, and Service Center takes a **user and password**. Service
Studio needs nothing at all, because it is already signed in to your environment and its MCP server
runs on your own machine — which is also why it gives the deepest read.

For those, the hub asks you to paste the value once, and then keeps it:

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

A dropped file is read as an **ODC asset**, and the hub says which of the four shapes it is: an app
(web), an app (mobile), an agentic app, a library or a mobile library. It decides from the file
itself — the platform version in the container header, ODC-only markers such as `ODCStudio`,
`AgentDefinition` and `AIModelConnection`, the asset type an ODC package records, and only then the
module's name — and it prints the evidence next to the verdict, so a wrong guess is visible rather
than silent. When nothing in the file names a platform, the verdict is "cannot tell", never ODC on
hope.

A file that reads as a traditional OutSystems 11 module is refused, and so is one whose platform
cannot be proved. That is not a rule for its own sake: an O11 `.oml` is encrypted, so importing it
buys a shell and no screens, flows, queries or JavaScript, while Service Studio's MCP server reads
the same module properly and needs no credential. The refusal names the module, the evidence and
that alternative. To take it anyway, as a shell with its gaps recorded, set *These files are* to
*OutSystems 11 modules* in the Sync tab, or pass `--platform O11` to `hub import`. A hub snapshot is
the hub's own model and is never refused.

Only a marker that one platform has and the other cannot settles which platform a file came from.
A version in the 11.x series is not one: ODC's OML descends from the same model series, and so does
the word `eSpace` that opens every OML of either platform — judging on those is how an ODC asset ends
up labelled "traditional". So the hub decides on OutSystems 11-only markers (Service Center, LifeTime,
RichWidgets, `WebScreen`) or ODC-only markers (`outsystems.dev`, ODC Studio, `AgentDefinition`,
`LowCodeLibrary`), reports the version and the shared names as supporting evidence, and when neither
side is proved says exactly that — "I cannot prove it" rather than "it is OutSystems 11". An
encrypted `.oml` usually falls in that case, whichever platform it is from.

You can settle it yourself. **These files are** in the import card takes `ODC assets` or
`OutSystems 11 modules`, and your word wins over the file, with both the declaration and what the file
would have said on its own recorded as the verdict's evidence. `hub import <file> --platform ODC` does
the same from a terminal, and `hub inspect <file>` says what a file is, and why, without importing it:
container, version in the header, how many fragments could be read, and the markers the verdict rests
on.

One honest limit on dropped files: a modern `.oml` has an encrypted model, not merely a compressed
one. The hub reads the container, recovers any fragment that is only compressed, and reports the rest
as an extraction gap, so an encrypted module lands in the cache as a shell — name, size, platform
version, digest — and no rule ever pretends it read the logic. For screens, action flows, SQL and
JavaScript, use a connection: Service Studio's MCP server for O11, or the ODC APIs for a tenant.

### When a file reads as empty

"Encrypted" used to be an assertion. Now it is a measurement, because the two mistakes look identical
from the outside: a model nobody can read without the platform's key, and a container layout this
reader simply did not know. The reader tries zlib, gzip, **raw deflate** at every plausible offset
(the .NET `DeflateStream` the platform tooling uses writes a header-less stream, which a scan for
magic bytes cannot find), an embedded zip, and base64 runs. What it reports back is the evidence:
how many offsets were swept, the payload's entropy in bits per byte, and whether its length is a
multiple of 16.

When nothing readable comes out, an upload also runs the container probe, and its verdict lands under
**What happened** in the Sync tab. Run it yourself on any file with

```bash
python3 tools/oml_probe.py KidStart.oml        # or: npm run hub -- probe KidStart.oml
python3 tools/oml_probe.py KidStart.oml --json --carve /tmp/streams
```

It is read-only, offline and needs nothing but Python 3. It reports the container header and version,
payload entropy and distinct byte count, 16-byte alignment and repeated-block count (identical blocks
are a sign of ECB, which CBC and CTR do not produce), every stream that expands under zlib, raw
deflate, gzip, bzip2, lzma or zip with its method and offset, the names stored in the clear, and then
one of three verdicts:

- **readable** — a stream carried a model root, and its method and offset are printed. That is a
  reader gap, not an encrypted file: the reader can be taught the layout, and the import then comes in
  with its model. Send the probe output.
- **encrypted** — the payload measures above 7.5 bits of entropy per byte, which is indistinguishable
  from random, and no stream carried a model root. No language helps: without the platform's key the
  bytes cannot be read in Python, in TypeScript or anywhere else. Use a connection.
- **structured but unread** — low entropy and nothing expanded, so the bytes are a layout rather than
  ciphertext and worth looking at with `--carve`.

Two deliberate conservatisms keep the report honest. A stream only counts as the model when it carries
an XML root inside text, because a few megabytes of ciphertext will inflate into readable-looking
noise at some stray offset. And inside a random-looking payload, short printable runs are coincidence
rather than names, so the bar for reporting a name rises with the entropy. A full sweep of a large
file is bounded for time; `--deep` lifts the bound, and an upload probes files up to 3 MB and points
larger ones at the command line.

An import is reversible. The Sync tab lists every module that came from a file, and **Remove** takes
that module out with everything read from it: elements, flow nodes, entities, code fragments,
extraction gaps, findings and search rows, after which the audit is re-run on what is left. The
uploaded file itself was never written to disk, so nothing else of it remains. `hub remove <module>`
and `hub remove --imported` do the same from a terminal. A reference from another module to a removed
one is left alone on purpose: the dependency is still real, and the graph shows it as unresolved.

Imported files get a portfolio of their own rather than joining the demo one, so removing them leaves
nothing of yours behind. What removal does leave is everything else that was cached — the demo
portfolio, an earlier sync — and since the overview, findings, architecture, flows and data model all
read that same cache, they keep having something to show. When you want the hub genuinely empty,
**Clear everything** in the Sync tab (or `hub clear --yes`) drops every portfolio with every module,
finding, flow, entity, code fragment and search row, and records that you did it so the demo
portfolio is not seeded back on the next page load. Your connections and sign-ins are kept, since
they are not cache; **Load the demo portfolio** (or `hub seed`) brings the sample data back.

## Two platforms, two architecture models

The audit judges each platform by the model that platform actually has, and never by the other's.

**OutSystems 11 follows the Architecture Canvas.** A module belongs to a layer — end-user,
orchestration, core, foundation, plus library and theme as support roles — and a module may only
consume modules below it. The layer rules (`ARCH001`, `ARCH003`, `ARCH004`, `ARCH007`, `ARCH010`,
`ARCH013`) run on O11 modules only.

**ODC has no Canvas. It has apps and libraries**, and the coupling rules follow from what each one
is:

| Reference | Coupling | What the audit says |
| --- | --- | --- |
| App → library | **Strong, by design** | Nothing. This is how reuse is meant to happen in ODC. `ODC003` notes the cost once several apps share a library's *entities*: they are all bound to that data model, so a breaking change republishes all of them |
| App → app | **Must stay loose** | `ODC001`. Two apps are separate deployable units; a direct element reference ties their releases together. Share through a library, or integrate over an exposed REST API or an event |
| Library → app | **Never** | `ODC002`. It inverts what a library is for, and neither asset can be published on its own |

So an ODC asset is never asked which layer it is in, is never told its name should end in `_CS`, and
never collects a Canvas finding. Its role comes from its kind — app (web), app (mobile), agentic app,
library, mobile library — and nothing else. The dependency graph follows the same split: a red arrow
means wrong *for that platform*, which is up the canvas on O11 and app-to-app on ODC, while an ODC
app consuming a library is drawn plain.

The rules that hold on both platforms stay on both: reference cycles, a reference that crosses O11
and ODC, a publicly writable entity, a module doing too much, an orphan, the same entity owned twice.

## What the audit looks for

106 rules, every one of them a pattern over the local model, with a stable id you can cite in a review:

- **Architecture, OutSystems 11 (ARCH)** — the Architecture Canvas: upward references, entities
  outside their layer, screens in a service module, a foundation module that depends on business
  logic, and the module whose name says nothing about its layer.
- **Architecture, ODC (ODC)** — ODC's own model, apps and libraries: an app consuming another app's
  elements, a library that depends on an app, a library's data model shared across several apps, an
  app with no screens that is really a library, a mobile library consumed by something that is not a
  mobile app.
- **Architecture, both (ARCH)** — reference cycles, references that cross O11 and ODC, publicly
  writable entities, god modules, orphans, duplicate entity homes.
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
files ───────┼──► parsers ──► one cross-module model ──► SQLite + FTS5 cache ──┬──► audit (106 rules)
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
npm test          # 198 tests: parsers, container probe, tenant lookups, Service Studio and ODC Studio reads, sync scope and environment, cache, graph, audit, investigator, sign-in, CLI
npm run build
```

The cache and any imported files stay out of git (`.oml-hub/`, `uploads/`). Set `TRACE_HUB_DIR` to
put the cache somewhere else, which is what the tests do.
