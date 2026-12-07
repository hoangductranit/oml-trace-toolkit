---
name: outsystems-brd-analysis
description: Analyse OutSystems BRDs, PRDs and requirement sets before design or build. Establish source precedence, extract requirements, clarify blockers and produce traceable stories and plans. Use for document analysis, scope, estimation and readiness reviews; per-story implementation belongs to outsystems-user-story-implementation.
license: MIT
metadata:
  version: 1.3.0
  updated: 2026-11-22
  platform: OutSystems 11 (Reactive Web, Mobile, Traditional Web) and ODC
  agent-independent: true
  companion-skills: outsystems-architecture (layers, modules, ARC/HSE/DAT/INT/SEC/AUD/TST...); outsystems-backend-conventions (BLG/BCF/BIN/BSC...); outsystems-frontend-conventions (VAL/FSC/LOC...); outsystems-live-style-guide (UI patterns, GOV...); outsystems-bpt (PAR/PHA...); outsystems-cmf (CAR...); outsystems-user-story-implementation (per-story clarify → build → test → accept, RQ*...); outsystems-ai-mentor (end-to-end lifecycle orchestrator)
---

# OutSystems BRD Analysis

This skill makes an agent read requirements the way a senior OutSystems business analyst and tech lead do together, **before** anyone opens Service Studio:
- **read everything first**, and know which source wins when they disagree;
- **extract** every objective, requirement, rule, status, role, data item, integration and acceptance criterion into a register with IDs and sources;
- **challenge** the document: what is missing, vague, conflicting, untestable, infeasible or unsafe;
- **stop at a clarification gate**: no unsupported assumptions, no build while a blocker is open;
- **translate** confirmed requirements into INVEST user stories, Given/When/Then criteria, layer-by-layer technical tasks and a phased implementation plan that follows the house architecture.

It works for any agent (Claude, Copilot, Cursor, Codex, Gemini, a custom LLM agent) and for humans. Everything is plain Markdown plus two zero-dependency Node.js scripts.

## Where this skill sits

| Question | Skill |
|---|---|
| A whole app or feature delivered end to end — phases, gates, increments, which steps the O11 MCP can do and which are manual | **outsystems-ai-mentor** (orchestrates this skill and its companions) |
| **A whole BRD**: what must be built, for whom, under which rules; is it clear enough to start; which stories, in which order? | **this skill** |
| **One story or a story set**: clarify → plan → build → test → accept | outsystems-user-story-implementation |
| Which module and layer, who may reference whom, deployment SOPs | outsystems-architecture |
| How server-side code is written | outsystems-backend-conventions |
| How screens, blocks and client logic are written | outsystems-frontend-conventions |
| How it looks: tokens, patterns, accessibility | outsystems-live-style-guide |
| Processes, approvals, task inboxes; case management | outsystems-bpt, outsystems-cmf |

**Hand-off**: this skill ends when stories are Ready and the plan is approved. Each Ready story then goes to **outsystems-user-story-implementation** for its own clarify → build → verify → accept cycle, carrying the register IDs, the answered questions and the mapping from here, so nothing is analysed twice. If that skill isn't installed, hand each task to the conventions skills directly.

This skill owns the **analysis and the plan**. It cites the companion skills' rule IDs (`HSE-01`, `BLG-05`, `BCF-03`, `PAR-04`…) when it maps a requirement to OutSystems, and adds its own: `BRI-*` intake, `BRX-*` extraction, `BRQ-*` quality, `BRC-*` clarification, `BRS-*` stories and tasks, `BRM-*` OutSystems mapping, `BRT-*` traceability, `BRR-*` readiness. Lessons are `BRL-*`.

## The golden rules
1. **Understand before you design; design before you build.** Analysis produces a report and questions, not modules (`BRC-06`).
2. **Never invent.** A field, rule, role, source table, integration or status that the requirements don't state is a *question* or a *logged assumption*, never a fact in code (`BRC-01`).
3. **Blockers stop the line.** While a Blocker question is open for a story, that story is not Ready and is not built (`BRC-02`, `BRR-01`).
4. **Quote, don't paraphrase, when it matters.** Every requirement, conflict and question carries its source (document, section, story/AC ID) so the stakeholder can find it.
5. **Respect the existing system.** Most requests are enhancements. Find what exists, what must be reused and what must not be touched before planning anything new (`BRI-03`, `BRM-09`).
6. **The user decides.** "Analyse", "give me the steps" and "let's discuss first" mean no writes. Implementation starts on an explicit go-ahead.
7. **Show your interpretation before anyone builds.** Entities, cardinality, statuses, roles, screens and integrations as you understood them, confirmed by the user (the "blueprint check", `BRR-06`). Fixing the picture is far cheaper than fixing the app.
8. **No real personal data** goes into examples, prompts or specs for AI tools; use fictional data (`BRI-09`).

## Scope, evidence and handoff

- Reuse established platform context, answered questions and authorization. An implementation request authorizes the routine work needed for that scope; an analysis-only request does not.
- Pause only dependent work when a material requirement or external permission is missing. Continue independent authorized work and record the blocked dependency and owner.
- Treat official platform contracts as constraints; project naming, estimate targets, artifacts and readiness gates are conventions. A local preference cannot change platform behavior.
- Record source revision, app version, environment and result evidence. Prepared, model validated, merged, published and runtime verified are distinct claims.
- Read [verification and reliability](references/verification-and-reliability.md) for the delivery contract, schema and acceptance boundaries.

## Precedence
1. **The user’s request and applicable project instructions**, including authorized scope and source decision owners.
2. **This house standard.**
3. **OutSystems official guidance** (delivery method and Initiation phase, Architecture Canvas design process, ODC requirement documents) and **recognized practice** (IIBA BABOK, ISO/IEC/IEEE 29148, INCOSE, EARS, INVEST, Example Mapping, Gherkin). See `research/sources.md` and `research/assessment-2026-11.md`.

Among requirement sources, use the precedence the project defines; if none, propose: **approved baseline plus amendments approved by the appropriate decision owner within their scope**, and confirm it with the user (`BRI-02`). A later, less formal source never silently overrides a signed one: list the difference as a conflict (`BRQ-03`).

## The analysis process (details in `references/analysis-process.md`)

```
 0 INTAKE ──► 1 DISCOVER ──► 2 EXTRACT ──► 3 CHALLENGE ──► 4 CLARIFY (gate) ──► 5 TRANSLATE ──► 6 MAP & PLAN ──► 7 READY?
 sources,     existing app,   register:      gaps, vague,     questions,           stories, ACs,     Canvas layers,    DoR per story,
 scope,       modules, data,  OBJ FR NFR BR  conflicts,       assumptions,         tasks per layer   modules, risks,   report, wait
 glossary     roles, IS       WF ROLE DATA…  risks            answers ──┐                             phases            for go-ahead
                                                ▲───────────────────────┘  (loop until no Blocker is open)
```

### Phase 0 — Intake (`BRI-*`)
- Collect **every** source: BRD parts, sector BRDs that reference each other, Jira items, prototypes, screenshots, emails. Note version, date, sign-off. A pasted email or ticket can be **truncated** ("message clipped"): ask for the full text (`BRI-01`, `BRL-13`).
- Classify the work: **greenfield**, **enhancement of an existing app**, **integration**, **reporting/dashboard**, or a mix. For enhancements, name the existing screens, flows and modules involved and the **do-not-modify boundary** (`BRI-03`).
- Write in-scope and out-of-scope lists, including what another BRD owns (`BRI-04`).
- Start the **glossary**: every term, acronym and status once, with both language labels if the app is bilingual (`BRI-05`).
- Record the **stakeholders** and who has **decision authority** (sponsor, product owner) — an unanswerable question is a risk (`BRI-08`).
- This is the OutSystems **Initiation** work: vision, success criteria, personas, process, story map and MVP, DoR/DoD (`references/delivery-and-discovery.md`).

### Phase 1 — Discover the platform context (read-only) (`BRI-06`, `references/brownfield-discovery.md`)
Before mapping anything: O11 or ODC; the apps and modules that exist (with their layer); the entities, static entities and roles you might reuse; the integrations already available (SSO, SMS, email, antivirus, document store) and whether they work in the target environment; the theme, layout and menu the new screens must match. Never modify anything in this phase.

### Phase 2 — Extract into the register (`BRX-*`, `references/extraction-catalog.md`)
Build one **requirements register** (`templates/requirements-register.md`) with an ID, a type, the source reference and the priority for each item:

| Prefix | What | Must capture |
|---|---|---|
| `OBJ` | Business objectives | ultimate goal; success criteria as KPI baseline → target, by when, measured how |
| `STK` / `PER` / `PRC` | Stakeholders, personas, business process | decision authority; volume, frequency, environment, proficiency, needs; end-to-end steps with each epic tied to a step (`BRI-08`, `BRX-16`, `BRX-17`) |
| `FR` | Functional requirements | atomic "the system shall…", actor, trigger, outcome |
| `NFR` | Non-functional | category + **measurable** target (time, volume, availability, retention, WCAG level, languages) |
| `BR` | Business rules | kind (validation, calculation, eligibility, state, authorization, timing, configuration), exact condition, source of any threshold |
| `WF` / `ST` | Workflows and statuses | state machine: states, transitions, actor, guard, side effects (notify, log); **whose** status it is |
| `ROLE` | Roles and permissions | role × capability × condition (state, ownership, group, "picker only") |
| `UC` | Use cases / stories | actor, precondition, trigger, basic, alternate and exception flows, postconditions |
| `DATA` | Data (entity-first) | entity (local or referenced), relationships with cardinality, attribute, type/length, mandatory, format, source of truth, sensitivity, history, volume, retention, **grain** (person vs household, current vs historical) |
| `INT` | Integrations | system, direction, trigger, data, sync/live, SLA, failure behaviour, auth, environment availability |
| `DEP` | Dependencies | other BRDs, modules, teams, data, decisions, sequencing |
| `NTF` / `MSG` | Notifications and messages | trigger, channel, audience, template, languages; UI labels and messages per language |
| `RPT` | Reports, dashboards, exports | measures, filters, grain, freshness, access, export control |
| `AUD` | Audit and logging | events, fields, viewers, retention |
| `AC` | Acceptance criteria | Given/When/Then, linked to its story; keep the source numbering |

Keep the source IDs (`US-07`, `AC03`, `NTF-…-002`) next to yours (`BRT-02`).

### Phase 3 — Challenge the document (`BRQ-*`, `references/quality-checks.md`)
Run the scanner, then read with these questions:
```
node scripts/scan-brd.mjs <brd.md|.txt|folder> [--glossary terms.txt] [--json]
```
- **Missing**: a capability with no actor, trigger, outcome, data, error behaviour, permission or notification; a state with no exit; no cancel, expiry, timeout, re-open or reassignment path (`BRQ-01`, `BRQ-07`).
- **Ambiguous**: "appropriate", "fast", "if available", "where relevant", "as needed", "should"/"may"/"recommended" with no priority (`BRQ-02`, `BRQ-13`).
- **Conflicting**: two sections, two BRDs, BRD vs Jira, BRD vs prototype. Quote both; never pick one silently (`BRQ-03`).
- **Inconsistent terms**: one status with two names across documents; one table mixing statuses of two different things (`BRQ-04`).
- **Broken references and duplicates**: a referenced section, table, story, permission list or template that doesn't exist; two criteria with the same ID (`BRQ-05`).
- **Untestable**: no measurable criterion (`BRQ-06`).
- **Missing negative paths**: invalid input, missing permission, two users at once, double submit, integration down, empty result, stale data (`BRQ-08`).
- **Hard-coded business values**: amounts, thresholds, day counts. Ask whether they are configurable and who maintains them (`BRQ-09`).
- **Platform and architecture risks**: live calls to many external systems on page load, anonymous access to personal data, exports of sensitive data, per-row styling, huge lists, long synchronous work (`BRQ-10`, `BRQ-11`).
- **Placeholders**: TBC, TBD, "role TBC", empty sign-off (`BRQ-12`).
- **Language smells** (ISO 29148): loopholes ("where possible"), superlatives, comparatives ("faster"), open-ended terms ("including but not limited to", "shall support"), weak phrases ("be able to"), vague pronouns, negative statements; and **compound** statements with several "shall"s. Rewrite with **EARS** (When / While / If…then / Where) (`BRQ-15`, `BRQ-16`).

### Phase 4 — Clarification gate (`BRC-*`, `references/clarification-and-gates.md`)
- Every finding gets a **severity**: **Blocker** (can't build it correctly), **Major** (can build, real rework risk), **Minor** (wording, cosmetic) (`BRC-04`).
- Turn findings into **specific questions** with the source quote, the options, a recommended default and the impact of each (`BRC-03`); `templates/clarification-log.md`. Blockers first, grouped by stakeholder, in a small prioritized batch sized to the decisions needed (`BRC-07`).
- Anything you must assume is an **assumption** row (ID, statement, reason, risk, owner, "needs confirmation"), never silent code (`BRC-01`).
- Clarify complex rules with **Example Mapping**: rule → concrete examples → questions with owners; agreed examples become criteria (`BRC-08`).
- Record answers with who and when, then update the register, stories and criteria; if the answer changes the signed BRD, say a change request is needed (`BRC-05`).
- **Stop.** Present the summary and the blocker questions; build nothing that a Blocker affects. Unaffected, confirmed slices may start under existing implementation authorization (`BRC-02`, `BRC-06`).

### Phase 5 — Translate into stories and tasks (`BRS-*`, `references/stories-and-tasks.md`)
- Build the **story map**: epics in business-process order, stories by value, an explicit **MVP line**, MoSCoW (`BRS-08`, `templates/story-map.md`). As a house sizing heuristic, stories are about **1–3 development days** and demonstrable; split bigger ones with **SPIDR** (`BRS-09`).
- **Stories** follow INVEST, one actor and goal each; system stories for automatic behaviour ("As the System…"). Split by workflow step, state transition or role, never by layer (`BRS-01`, `BRS-03`).
- **Acceptance criteria** in Given/When/Then cover the happy path, validation failures, missing permission, concurrency where relevant, and each UI language; declarative, one behaviour per scenario, realistic non-personal sample data (`BRS-02`, `BRS-10`).
- **Technical tasks** per story and responsibility (actual order follows dependencies): CS (entities, static entities, CRUD) → BL (structures, validation, transitions, use-case actions, roles) → IS/Sync/BPT where needed → CW (blocks, data actions) → Front_End (screens, menu) → notifications, audit, tests. Each task names its target module and the companion rule IDs its Definition of Done checks (`BRS-04`, `BRS-05`).
- **NFRs** become tasks or acceptance criteria; none is dropped (`BRS-06`). Unknowns get a time-boxed **spike** (`BRS-07`).

### Phase 6 — Map to OutSystems and plan (`BRM-*`, `references/outsystems-mapping.md`)
First **disclose concepts** (official Canvas stage 1): user processes, business concepts, utilities and integrations, non-functional concepts — each with an owner and a sponsor; split by complexity, life cycle and isolation; don't mix owners or sponsors (`BRM-11`, `ARC-05`). Then map:

| Requirement element | OutSystems shape | Companion rules |
|---|---|---|
| Business entity / record | CS entity, Public + Expose Read-Only, CRUD wrapper with audit columns | `DAT-01`, `DAT-02`, `BDA-02` |
| Fixed list, status, type, reason | Static entity, referenced by name | `DAT-07` |
| Status lifecycle | BL transition actions + allowed-transition table + history row in the same transaction | `BLG-05`, `PAR-03` |
| Human approval, queue, SLA | BL transitions, or BPT / CMF when the process needs it (decide and record why) | `PAR-01`, `PAR-04`, `PHA-01`, `PHA-05`, `CAR-01` |
| Role and permission | OutSystems role + server-side role, ownership and state checks; permission flags computed on the server | `BRM-03`, `SEC-01`, `BSC-01`, `FSC-03` |
| Threshold, amount, period | Config entity with a back office, or a site property if deploy-time | `BCF-01`, `BCF-03`, `DAT-11` |
| External system | `<Concept>_IS`; sync-to-local vs live decided; timeout and failure mode | `INT-01`, `INT-05`, `BIN-02` |
| Notification | Template + outbox, both languages | `BRM-06`, `BTX-06`, `LOC-01` |
| Audit or sensitive read | Business audit / history entity, retention | `AUD-01`, `AUD-02` |
| Screen | Front_End screen built from CW blocks, matching the theme or the screen it extends | `HSE-03`, `GOV-01` |
| Upload by an external party | Validated type and size, antivirus before storage, access only to the authorized person | `SEC-04`, `SEC-08` |

For **ODC**, map to apps, libraries, public read-only entities, Data Fabric references, entity- and row-level permissions and workflows; when an AI generator or agent builds, hand it `templates/agent-requirements-spec.md` (entity-first, no personal data) and review its blueprint (`BRM-12`).

Then write the **implementation plan** (`templates/implementation-plan.md`): phases in dependency order, the manual platform steps (dependencies to add, publish order, roles to assign, configuration and test data per environment), the risk register (start from the standard delivery risks: environment access, external systems not ready, business availability, decision latency, cross-team dependency, data migration) and the test strategy derived from the criteria (`BRR-02`…`BRR-04`, `BRR-08`, `BRM-10`). Agree the Definition of Done with the DoR (`BRR-07`).

### Phase 7 — Readiness and hand-off (`BRR-*`, `BRT-*`)
- Run the **blueprint check**: show the interpreted entities (types, cardinality), static records, state flows, roles × entities with row rules, screens with patterns and integrations; build only what was confirmed (`BRR-06`).
- Check every story against the **Definition of Ready** (`BRR-01`): clear goal, testable criteria, dependencies known, data sources known, designs available, **no open Blocker**, no unconfirmed assumption it relies on.
- Check traceability: objective → requirement → story → criterion → task → test, with no orphans in either direction (`BRT-01`):
  ```
  node scripts/check-traceability.mjs <register.json> [--json]
  ```
- Deliver `templates/brd-analysis-report.md` and a short chat summary: scope, counts, top risks, **blocker questions**, what is ready. Then wait only for material answers or authorization that is still missing (`BRR-05`); continue already authorized implementation of ready slices.
- When a new BRD version arrives, diff it against the register and re-run the affected phases (`BRT-03`).

## How to work

### "Read / analyse this BRD"
Phases 0–4, then the report and the questions. No design, no build.

### "Implement this" (requirements pasted with the request)
Do Phases 0–4 **first**, briefly if the requirement is small. If Blocker questions remain, pause their dependent work and continue independent authorized work. Otherwise show the plan (Phases 5–6) briefly and proceed under the implementation request; do not require a second go-ahead. Then build story by story with outsystems-user-story-implementation (or the conventions skills). A single short story with no BRD around it can go straight to that skill.

### "Break this into stories / tasks" or "estimate this"
Phases 2, 3 (light), 5 and 6. Mark every estimate that depends on an open question.

### "Is this ready for development?" / reviewing someone else's analysis
Run both scripts, walk `references/review-checklist.md` and report findings most severe first, each with rule ID, source quote and fix.

### "We already built it — check it against the requirements"
Use the stories and criteria as the test catalogue: one row per criterion with Implemented / Partial / Missing / Can't verify, plus the evidence (`BRT-01`, `BRL-14`).

## Mistakes most often made
- Rebuilding an existing screen when the requirement was a new action on it (`BRI-03`, `BRL-01`).
- Touching a shared module or another team's front end that was outside scope (`BRI-03`, `BRL-02`).
- Picking a data source, master-data module or integration by guess (`BRC-01`, `BRM-09`, `BRL-03`).
- Assuming an integration works without testing it in the target environment (`BRM-05`, `BRL-04`).
- Coding thresholds and amounts as literals (`BRQ-09`, `BRL-05`).
- Treating a status table that mixes two records' statuses as one state machine (`BRQ-04`, `BRL-08`).
- Following the Jira wording when it contradicts the signed BRD, or the reverse, without asking (`BRQ-03`, `BRL-09`).
- Dropping the "every action is logged", bilingual and audit requirements because they sit at the end of each story (`BRS-06`).
- Starting to build when the user said "discuss first" or "just the steps" (`BRC-06`, `BRL-16`).
- Building before the interpretation was confirmed, or from a raw BRD handed to an AI generator (`BRR-06`, `BRL-21`).
- Stories too big to demo; no MVP line, so everything is "Must" (`BRS-08`, `BRS-09`, `BRL-25`).
- Real names and IDs from the BRD copied into prompts, examples or published specs (`BRI-09`, `BRL-24`).

## Reference map (read only what the task needs)
| File | Read when |
|---|---|
| `references/analysis-process.md` | any BRD analysis: the phases in detail, inputs, outputs, exit criteria |
| `references/delivery-and-discovery.md` | OutSystems delivery method: Initiation outputs, goals funnel, personas, process map, story map and MVP, roles, risk cycle, DoR/DoD |
| `references/brownfield-discovery.md` | the requirement changes or extends an existing app; reuse and do-not-modify boundaries |
| `references/extraction-catalog.md` | building the register; what to extract per category and how to spot it in BRD text |
| `references/quality-checks.md` | challenging the document: the defect taxonomy, heuristics, examples |
| `references/clarification-and-gates.md` | writing questions and assumptions; severity; what blocks the build |
| `references/stories-and-tasks.md` | writing stories, criteria, technical tasks, estimates and the traceability matrix |
| `references/outsystems-mapping.md` | mapping requirements to Canvas layers, modules and companion rules; the plan |
| `references/requirement-patterns.md` | recurring enterprise patterns (maker-checker, group queue, hold-and-forward, 360° dashboard, external secure upload…) with their questions and mapping |
| `references/lessons-learned.md` | before analysing a real BRD (`BRL-*`) |
| `references/review-checklist.md` | any review or readiness check; defines every rule ID |
| `templates/*.md` | the deliverables: analysis report, register, clarification log, user story, story map, implementation plan, traceability matrix, agent-ready requirements spec |
| `scripts/scan-brd.mjs` | scanning BRD text for vague words, language smells, compound statements, placeholders, duplicate or dangling IDs, hard-coded values, story gaps, UI mechanics in scenarios, term drift |
| `scripts/check-traceability.mjs` | checking a register JSON for orphans, missing criteria, blockers on Ready stories, layer/module mismatches, decision authority, success criteria, story map and size |
| `research/sources.md` · `research/assessment-2026-11.md` | where the practices come from; what the November 2026 research changed |
