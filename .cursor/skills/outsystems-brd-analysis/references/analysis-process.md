# The BRD analysis process

Eight phases, each with inputs, steps, outputs and an exit criterion. Small requirements (one story) go through all phases in minutes; a 40-story BRD may take a full analysis round plus one or two clarification rounds. Never skip Phase 4.

```
0 Intake → 1 Discover → 2 Extract → 3 Challenge → 4 Clarify ⇄ (answers) → 5 Translate → 6 Map & plan → 7 Ready & hand off
```

## Phase 0 — Intake

**Input**: whatever the user gave: BRD files (Word, PDF, Markdown, pasted text), sector BRDs, backlog items, prototypes, screenshots, emails, meeting notes.

**Steps**
1. **List the sources** in the report: title, type, version, date, author, sign-off, location. For pasted text note "pasted on <date>".
2. **Check completeness of each source**:
   - Pasted emails and tickets are often truncated ("[Message clipped]", "View entire message", "…"). Ask for the full text (`BRI-01`, `BRL-13`).
   - Table of contents vs body: a section, table or appendix listed in the contents but absent from the body is a gap (`BRQ-05`).
   - Attachments named but not provided (prototype, templates, permission list).
3. **Precedence**: use the project's rule; otherwise propose *approved baseline plus scoped approved amendments; then resolve backlog/prototype/notes conflicts by decision authority* and confirm (`BRI-02`).
4. **Classify the work** (`BRI-03`):
   | Type | Signals in the text | Consequence |
   |---|---|---|
   | Greenfield | "new system", "build an app for…", no existing screens named | full architecture from the architecture skill |
   | Enhancement | "currently…", "the system shall be enhanced", "rename the button", a URL of an existing screen, "same UI as…" | brownfield discovery; do-not-modify boundary; reuse first |
   | Integration | "receive from", "send to", "sync", external system names | `_IS` design, environment verification spike |
   | Reporting / dashboard | "view", "dashboard", "360", "KPI", "export", "read-only" | source mapping, freshness, sensitive-read audit |
   Most real work is a mix: say which parts are which.
5. **Scope lists** (`BRI-04`): in scope, out of scope, owned elsewhere ("creating the request is in the other sector's BRD"), deferred ("low priority", "phase 2", "out of scope for now").
6. **Stakeholders** (`BRI-08`): sponsor, product owner with decision authority, key users, SMEs, IT architect, data and integration owners.
7. **Privacy of inputs** (`BRI-09`): before quoting the BRD to any AI tool or in a shared artefact, replace real names, IDs and contact data with fictional ones.
8. **Glossary** (`BRI-05`): start from the terminology section; add every capitalized term, acronym and status found in the text. Record each UI language label (for bilingual apps both labels are often already in the BRD's translation lines).

**Output**: sources table, classification, scope lists, glossary draft.
**Exit**: every source is complete or has a question raised; scope is written down.

## Phase 1 — Discover the platform context (read-only)

Details in `references/brownfield-discovery.md`.

**Steps**: platform and version; apps and modules with their layer; entities, static entities and roles you might reuse; integrations that exist and whether they work in the target environment; theme, layout, menu and the screen to match; naming style in force; open questions for the module owners.

**Rules**: no writes, no publishes, no "quick fixes". If a tool is needed (Service Studio MCP, Discovery, LifeTime), use its read operations only.

**Output**: context inventory and a reuse list (what exists and fits, what exists and must not be touched, what is missing).
**Exit**: you can name, for each requirement area, where it would live and what it would reuse — or you have a question.

## Phase 2 — Extract into the register

Details in `references/extraction-catalog.md`; template `templates/requirements-register.md`.

**Steps**
1. Walk the document **section by section**; do not skim. For story-card BRDs walk each card field by field (Summary, Actors, Preconditions, Trigger, Basic Flow, Alternate Flow, Business Rules, Validation Rules, Exception Handling, Notifications, Logging, Translation, Acceptance Criteria).
2. Create one register row per atomic item with type, ID, source reference, priority and status (`Draft`, `Question`, `Confirmed`).
3. Build the cross-cutting views as you go: goals funnel and success criteria, personas, the end-to-end business process, state machines, role matrix, data dictionary (entity-first, with cardinality), integration table, notification catalogue, audit list, label list (`references/delivery-and-discovery.md`).
4. Keep the source IDs next to yours (`BRT-02`).

**Output**: register + cross-cutting views.
**Exit**: every sentence of the BRD that states a need is in the register, or is explicitly marked as context.

## Phase 3 — Challenge the document

Details and heuristics in `references/quality-checks.md`.

**Steps**
1. Run `node scripts/scan-brd.mjs <source>`; review every finding (the scanner is a net, not a judge).
2. Read the cross-cutting views for structural defects: incomplete state machines, roles without capabilities, capabilities without roles, data without source, integrations without failure behaviour.
3. Compare sources against each other (BRD vs backlog vs prototype vs other BRD).
4. Compare requirements against the platform context and the house standards (feasibility, architecture, security).
5. Log each defect as a finding with category, severity, quote, source and a proposed resolution.

**Output**: findings list.
**Exit**: every register row has been looked at through the quality lens.

## Phase 4 — Clarify (the gate)

Details in `references/clarification-and-gates.md`; template `templates/clarification-log.md`.

**Steps**
1. Turn findings into questions (Blocker, Major, Minor) and assumptions.
2. Present them, Blockers first, with the summary of the analysis.
3. **Stop and wait.** Do not design or build what a Blocker affects.
4. When answers arrive: record them, update the register, close findings, and re-run Phase 3 on what changed (answers often create new questions).

**Exit**: no Blocker open for the stories you plan to build, and the user has said to proceed.

## Phase 5 — Translate into stories and tasks

Details in `references/stories-and-tasks.md`; template `templates/user-story.md`.

**Steps**: build the story map (epics by process step, stories by value, MVP line), write or normalize stories (INVEST, one actor, 1–3 dev days, split with SPIDR), complete the acceptance criteria (Example Mapping for complex rules), add system stories, convert NFRs into tasks or criteria, break each story into layer tasks with target modules, size them, add spikes for unknowns.

**Output**: story list with criteria and tasks.
**Exit**: every Must requirement is covered by a story; every story has criteria and tasks.

## Phase 6 — Map to OutSystems and plan

Details in `references/outsystems-mapping.md`; template `templates/implementation-plan.md`.

**Steps**: disclose Canvas concepts with owners and sponsors (`BRM-11`); for ODC or AI generators prepare the agent-ready spec (`BRM-12`); map each requirement and task to layer, module and element type; decide the workflow mechanism; list reuse; order the work by dependency; list manual platform steps; write the risk register and the test strategy.

**Output**: implementation plan.
**Exit**: a developer (human or agent) could start the first phase without asking what to build or where.

## Phase 7 — Ready and hand off

**Steps**
1. Blueprint check: the interpreted model confirmed by the user (`BRR-06`).
1. Definition of Ready per story (`BRR-01`); DoD agreed (`BRR-07`).
2. `node scripts/check-traceability.mjs register.json` (`BRT-01`).
3. Write `templates/brd-analysis-report.md`.
4. Post a short summary in chat: what the BRD asks for in three lines; counts (requirements, stories, findings by severity); top 3 risks; the Blocker questions; which stories are ready.
5. Wait only for unresolved material answers or missing implementation authority (`BRR-05`, `BRC-06`).

## Re-entry: a new BRD version or a changed answer
Diff the new version against the register (added, changed, removed items), mark affected stories as not ready, re-run Phases 3–7 on them, and tell the user what changed in the plan (`BRT-03`).

## Sizing the effort
| Requirement size | Depth |
|---|---|
| One story or a small change | All phases, in the chat reply: a few lines each; questions inline |
| One epic (3–10 stories) | Register + findings + questions in Markdown files; plan in one page |
| Full BRD (10+ stories, several sectors) | All templates; register as JSON for the checker; clarification in rounds |
