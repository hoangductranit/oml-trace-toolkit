---
name: outsystems-user-story-implementation
description: Analyse, plan, implement and verify OutSystems user stories in O11 or ODC. Reuse BRD decisions, coordinate domain skills and track criteria to versioned test evidence. Use for individual stories, story sets and delivery reviews; whole-document analysis belongs to outsystems-brd-analysis.
license: MIT
metadata:
  version: 1.3.0
  updated: 2026-11-22
  platform: OutSystems 11 (Reactive Web, Mobile, Traditional Web) and ODC
  agent-independent: true
  companion-skills: outsystems-architecture (layers, modules, ARC/SEC/TST...); outsystems-backend-conventions (BL/CS/IS, BLG/BTX/BDA/BIN...); outsystems-frontend-conventions (screens, blocks, FET/VAL/ERR...); outsystems-live-style-guide (UI, FRM/FDB/TXT...); outsystems-bpt and outsystems-cmf (workflows, approvals, case management); outsystems-brd-analysis (whole-BRD analysis; hands Ready stories to this skill); official OutSystems skill for O11 (Model API, repo OutSystems/outsystems11-mcp); outsystems-ai-mentor (end-to-end lifecycle orchestrator)
---

# OutSystems User Story Analysis & Implementation

This skill makes an agent work the way a senior OutSystems tech lead does when a story lands on the board:
- **it understands the business before it touches Service Studio**: why the story exists, who does what, what changes in the data, and how "done" will be proven;
- **it checks the story** against the BRD/PRD, the sibling stories and the running app, and it **asks** instead of inventing;
- **it plans in layers** (CS / IS / BL / CW / Front_End (ordered by dependencies)) with one traceable task list;
- **it builds by the house standards** (the companion skills own the *how*);
- **it proves every acceptance criterion** in the running app, for every role, and reports what it saw.

It works for any agent (Claude, Copilot, Cursor, Codex, Gemini, a custom LLM agent) and for humans. Everything is plain Markdown plus two zero-dependency Node.js scripts.

## Where this skill sits

| Question | Skill |
|---|---|
| A whole app or feature delivered end to end — phases, gates, increments, which steps the O11 MCP can do and which are manual | **outsystems-ai-mentor** (orchestrates this skill and its companions) |
| A whole BRD/PRD: scope, epics, NFRs, story writing | **outsystems-brd-analysis** (when installed); otherwise `references/requirements-validation.md` here |
| **One story or a story set: understand → clarify → plan → build → test → accept** | **this skill** |
| Which module and layer; dependency rules; deployment SOPs | outsystems-architecture |
| How server code is written (BL, CS, IS, SQL, timers) | outsystems-backend-conventions |
| How screens, blocks, client logic and forms are written | outsystems-frontend-conventions |
| How it looks: theme, patterns, forms, feedback, RTL | outsystems-live-style-guide |
| Approval workflows, task inboxes; case management | outsystems-bpt; outsystems-cmf |
| How an agent calls the Service Studio MCP tools and writes Model API code | the official **OutSystems skill for O11** |

This skill owns the **process and the evidence**. It never redefines a companion rule: it cites it (`BLG-03`, `FET-03`, `SEC-01`…). Its own rules are `RQA-*` (analysis), `RQV-*` (validation), `RQC-*` (clarification), `RQP-*` (planning), `RQI-*` (implementation), `RQT-*` (testing and acceptance), `RQD-*` (done and handover); lessons are `RLL-*`. All are defined in `references/review-checklist.md`.

## Scope, evidence and handoff

- Reuse established platform context, answered questions and authorization. An implementation request authorizes the routine work needed for that scope; an analysis-only request does not.
- Pause only dependent work when a material requirement or external permission is missing. Continue independent authorized work and record the blocked dependency and owner.
- Treat official platform contracts as constraints; project naming, estimate targets, artifacts and readiness gates are conventions. A local preference cannot change platform behavior.
- Record source revision, app version, environment and result evidence. Prepared, model validated, merged, published and runtime verified are distinct claims.
- Agent work through the Service Studio MCP follows the shared MCP reference in outsystems-architecture (its `service-studio-mcp` reference, rule `OPS-10`): confirm the environment with the user (the MCP can't report it) and stay in Development; one writer per module and a fresh edit session after any human edit or partial merge; read back every write and lay out its flows before merging; keep an agent change log; publish only on an explicit yes. The acceptance report lists the agent change log (`RQD-08`).
- Read [verification and reliability](references/verification-and-reliability.md) for the delivery contract, schema and acceptance boundaries.

## Precedence
1. **What the user says in this conversation** and the project's own conventions (AGENTS.md, blueprint). Say when you follow them over this skill.
2. **The approved BRD/PRD and the story text.** The story wins over the prototype for behaviour; the prototype wins for layout, *unless* the user says otherwise. Record every such call (`RQV-04`).
3. **This house standard and the companion skills.**
4. **OutSystems official guidance.**

Security, data-integrity and transaction rules from the companions are never relaxed silently: flag the conflict and ask.

## The workflow: seven phases, three gates

```
 0 Intake ─► 1 Understand ─► 2 Validate ─► 3 Clarify ══GATE A══► 4 Plan ══GATE B══► 5 Build ─► 6 Verify ─► 7 Accept ══GATE C══► Done
   sources     story card     BRD, siblings   questions      design, tasks,   approval   CS→BL→IS→   AC tests,   report,
   as-is app   (RQA)          running app     log (RQC)      traceability     to build   CW→FE       roles, i18n handover
                              (RQV)                          (RQP)                       (RQI)       (RQT)       (RQD)
```

- **Gate A — clarified and ready** (`RQC-03`, `RQC-08`): no open **Blocker** question; every **Major** answered or covered by an assumption the user accepted in writing; the **Definition of Ready** holds (`references/definition-of-ready-done.md`).
- **Gate B — authorized to build** (`RQP-08`): record the existing request or decision that authorizes this scope; ask only if that authorization is missing or scope expands. Analysis-only instructions remain analysis-only.
- **Gate C — accepted and done** (`RQT-07`, `RQD-01`, `RQD-06`): accepted criteria pass with evidence, scope changes have recorded decisions, and required tasks, manual steps and DoD are complete. Explained failures or untested criteria still keep Gate C false.

**Spec pack** (`RQP-10`): keep every artifact in one folder (e.g. `docs/stories/<epic>/`: README status, glossary, cards, clarification log, plan, `traceability.json`, test cases, acceptance report — `templates/spec-pack-readme.md`). It is the single source of truth any agent or person resumes from; chats are not.

**Agent safety** (`references/agentic-delivery.md`): use the installed O11/ODC tool contract and authorized environment, keep sensitive data out of reusable artifacts, and respect explicit user-owned publish/dependency steps. Reuse existing authorization (`RQI-12`); do not invent blanket Beta or Development-only platform restrictions. When both the O11 and ODC MCP servers are connected and neither the request nor the established context names the platform, ask which one before any OutSystems call, read-only included (`RQI-13`).

Small, unambiguous stories still pass through every phase; the artifacts are just short. Never skip a gate because the story "looks simple" (`RLL-01`).

### Phase 0 — Intake (before reading in depth)
1. **Collect every source**: story text, attached BRD/PRD, prototype/wireframe, Jira fields (epic link, sprint, priority, labels, linked issues), sibling stories, glossary, notification catalog, the user's own messages. List what you have and what is referenced but missing (`RQA-01`).
2. **Find the as-is**: is this a **new feature**, an **enhancement of an existing screen/flow**, or a **change to existing behaviour**? Open the running app and the existing modules *read-only* and name the entry point (screen, block, action) the story starts from (`RQA-02`, `RLL-01`).
3. **Establish the platform context**: O11 or ODC; app and module names; existing layer modules (`_CS`, `_BL`, `_CW`, `_Front_End`, `_IS`); theme and layout to reuse; locales; roles; shared modules you may *not* change without approval (`RQA-03`). With OutSystems MCP, use the read-only module overview and dependency map; verify what the design depends on, and open consumer modules yourself — they are outside the map (`references/agentic-delivery.md` §2).
4. **Sanitize inputs** (`RQA-18`): replace real names, IDs, phones and e-mails in pasted stories, screenshots and test data with placeholders before analysis.
5. **Reuse upstream analysis**: if `outsystems-brd-analysis` ran, import its glossary, register IDs and answered questions; never re-ask (`references/requirements-validation.md` §6).

### Phase 1 — Understand: fill the Story Analysis Card
Use `templates/story-analysis-card.md`. Read the story **three times**: once for the goal, once for the flows, once for every noun, verb, number and quoted label. Fill every section; write `Not stated` instead of guessing (`RQA-04`).

| Extract | Ask yourself |
|---|---|
| **Business objective** | Why does the business want this? What goes wrong today? How will they know it worked? (`RQA-05`) |
| **Actors and roles** | Primary/secondary actor; role, group or person; "the System" (a timer, event, process); who must *not* do it (`RQA-06`) |
| **Preconditions & trigger** | Which state must the record be in? What exactly starts the flow? |
| **Flows** | Basic flow numbered; alternative flows; exception flows; what happens on cancel, back, timeout, double click (`RQA-07`) |
| **Business rules** | Each rule as one testable sentence with an ID (`BR-01`…), EARS form where it helps (When / While / If…then / Where); where it is enforced (server!); one example that satisfies and one that breaks it (`RQA-08`, `RQA-17`) |
| **Validation rules** | Field, rule, message (both languages), client + server (`RQA-08`) |
| **Statuses & transitions** | Every status named; from → to, by whom, on which action; who *sees* each status (`RQA-09`) |
| **Data** | Entities read and written; new attributes; source of every displayed field; lookups and who maintains them; attachments; retention (`RQA-10`) |
| **Integrations** | System, operation, direction, sync/async, failure behaviour, test environment availability (`RQA-11`) |
| **Notifications** | ID, trigger, recipient, channel, template text in each language (`RQA-12`) |
| **Audit & logging** | What is recorded (who, what, when, comment, from/to status), where it is shown (`RQA-12`) |
| **UI** | Screens/blocks touched, entry point, buttons and their exact labels, confirmations, empty/loading/error states, prototype reference (`RQA-13`) |
| **Localization** | Languages, RTL, translated labels/statuses/messages/notifications (`RQA-13`) |
| **NFRs** | Security, performance, volumes, availability, accessibility, data privacy (`RQA-14`) |
| **Acceptance criteria** | Given/When/Then in business language, one behaviour each, no IF/OR inside a scenario, fictional sample data; add the missing negative, role and language cases as *proposed* ACs (`RQA-15`) |
| **Priority & process step** | MoSCoW (or project scale); the business-process step and its neighbours (`RQC-08`) |
| **Dependencies** | Other stories, teams, environments, data, decisions (`RQA-16`) |

Run the linter on the story text to catch missing sections and vague words:
```
node scripts/check-story.mjs <story.md|story.txt|folder> [--json] [--strict]
```

### Phase 2 — Validate: BRD/PRD, siblings, running app
Details in `references/requirements-validation.md`.
- **Trace to the source** (`RQV-01`): each flow step, rule and AC points to a BRD/PRD section, a sibling story or the user's message. Anything with no source is either a gap or scope creep.
- **Check consistency across the story set** (`RQV-02`): one name per status, role, button and notification ID; one owner per state transition; hand-offs between stories (story A's end state = story B's precondition), including stories in *another* team's BRD.
- **Check against the running app** (`RQV-03`): the as-is matches what the story assumes (fields exist, statuses exist, roles exist, the existing action does what the story says).
- **Classify each finding** (`RQV-05`): Gap · Ambiguity · Conflict · Assumption · Risk · Dependency · Out of scope — with severity **Blocker / Major / Minor**.
- **Profile the real data** where the story depends on it (duplicates, formats, missing values) (`RQV-06`, `RLL-12`).
- **One glossary** (EN/AR) for the set; every term used two ways is a Conflict (`RQV-08`, `templates/glossary.md`).
- **Quality yardstick**: INVEST and ISO 29148 (necessary, unambiguous, singular, feasible, verifiable…); split oversize stories with SPIDR (`RQV-07`).

### Phase 3 — Clarify (Gate A)
Use `templates/clarification-log.md` (`RQC-01`).
- Run it as a **three-amigos / Example Mapping** pass: rules → examples → questions, ~30 minutes per story; you play developer and tester, the user is the business voice (`references/analysis-process.md` §5.4).
- One question per row, closed where possible ("A or B?"), with **your recommendation**, the impact of each answer and the story/section it blocks (`RQC-02`).
- Ask **Blocker and Major questions in one batch**, grouped by topic; only questions that change the design or the tests — quality beats quantity; don't drip-feed (`RQC-04`).
- Resolve the **cross-cutting questions** from existing evidence first, and ask only material questions still unanswered (`references/analysis-process.md` §6): who maintains each lookup; audit fields and soft delete; confirmation dialogs; loading states; languages; which roles see what; what happens to records already in flight; reassignment while returned; notifications and their text.
- **Never invent business data**: unknown field sources, statuses, messages and rules are marked `TBC` and listed, never filled with plausible values (`RQC-05`, `BLL-05`).
- Log low-impact implementation assumptions; a material business assumption needs the appropriate decision owner. Never use an assumption to hide a security or data-integrity blocker (`RQC-06`).

### Phase 4 — Plan (Gate B)
Use `templates/implementation-plan.md`; mapping rules in `references/story-to-design.md`; reusable designs in `references/story-patterns.md`.
1. **Design by layer** (`RQP-01`): CS entities/attributes/lookups/CRUD → BL Structures, use-case actions, validation, transitions, roles, exceptions → IS wrappers → CW blocks and data actions → Front_End screens and menu. Reuse before creating (`RQP-02`).
2. **Model the state machine once** for the whole story set: statuses, transitions, actor per transition, side effects, history row (`RQP-03`, `BLG-05`).
3. **Pick the async mechanism** for every "the System…" step (timer, Light BPT, BPT, CMF, outbox) with the BPT skill's decision table (`RQP-04`, `PDS-01`).
4. **Impact on existing modules** (`RQP-05`): list every shared or legacy module you must touch and why; reuse authorization for in-scope modules; confirm only an expansion of scope; keep existing behaviour unless the story removes it (`RLL-05`).
5. **Break down into tasks** (`RQP-06`): one task = one element or one cohesive change, with layer, module, story/AC IDs and a done check. Order bottom-up and by dependency.
6. **Plan the tests** (`RQP-11`): level per AC (component on BL with BDDFramework, API, UI journey, manual, NFR), automation decision, fictional test data with setup/teardown, mocks for integrations.
7. **Build the traceability matrix** (`RQP-07`): every AC → tasks → OutSystems elements → test cases. Check it:
   ```
   node scripts/check-traceability.mjs <traceability.json> [--phase plan|build|accept] [--json]
   ```
8. **Present the plan as short steps first** with the DoR table, then the detail on request; continue if implementation is already authorized; otherwise obtain the missing go-ahead (`RQP-08`, `RLL-02`).

### Phase 5 — Build
Details in `references/implementation-guide.md`. Build in dependency order and follow the companion skill for each responsibility (`RQI-01`):
1. **CS** — entities (Public, Expose Read-Only), audit columns, soft delete, lookups as entities when users maintain them (`RLL-03`), CRUD wrappers, indexes (`BDA-01`, `BDA-02`, `DAT-*`).
2. **BL** — Structures, `ActionResult`, user exceptions, use-case actions: authorize → validate → `_Logic` → map; transitions with history in the same transaction; roles; notifications after commit (`BLG-01`…`BLG-05`, `BTX-01`, `BTX-06`, `SEC-01`, `SEC-09`).
3. **IS** — wrappers with timeouts, normalized errors, config per environment; **prove every integration with a real call** before building on it (`BIN-01`, `BIN-02`, `RQI-05`, `RLL-08`).
4. **CW** — one block per business part of the page, data actions calling BL, loading/empty/error states, server-computed `Can*` flags (`FET-03`, `FSC-03`, `UI-01`).
5. **Front_End** — screens as placeholders on the existing layout, roles on every screen, menu entries, navigation back to the entry point (`LAY-01`, `UI-06`, `SEC-07`).
6. **Cross-cutting** — translations, confirmations for destructive/irreversible actions, double-submit guard, audit trail screen, notifications (`FDB-04`, `FRM-04`, `TXT-01`).

Rules while building:
- **Stay inside the story** (`RQI-02`): no unrelated refactors, no new app unless planned, no edits to shared modules without approval.
- **Read back what you changed** (`RQI-03`, `BLL-01`): after each change, re-read the element and the validation messages; fix all errors and warnings you introduced.
- **Verify references before building on them** (`RQI-04`, `RLL-16`): a dependency the user "added" may not be applied.
- **Reuse existing domain logic** for side effects the story describes as "the same as today" — call the existing action, don't re-implement it (`RQI-06`, `RLL-06`).
- **Seed data is code**: statuses and lookups that must exist are created by an idempotent ensure action and verified (`RQI-07`, `RLL-07`).
- **Secrets are never copied or typed by the agent**: find the existing config; the user enters secret values (`RQI-08`, `BSC-03`).
- When the tool cannot change a module, **deliver the piece and exact manual steps** instead of a workaround (`RQI-09`, `RLL-17`).
- **Build for testability** (`RQI-11`): rules testable at BL level without the UI, one wrapper per API with a mock point, named interactive widgets.
- **Agent change control** (`RQI-12`): platform established, installed tool contract verified, environment and operations authorized.
- Keep the task list and traceability matrix **current** as you go (`RQI-10`).

### Phase 6 — Verify
Details in `references/testing-and-acceptance.md`; test cases from `templates/test-cases.md`.
1. **Publish state first** (`RQT-01`): state what is merged vs published; test only published code, after a cache-clearing reload (`RLL-20`).
2. **One test per AC** written from its Given/When/Then, plus the negative set (`RQT-02`, `RQT-03`): missing role, another user's record, wrong state, invalid input, double submit, integration failure, deep link, Back.
3. **Walk every actor's full journey** with real test users of each role, including the return to the entry point (`RQT-04`, `RLL-13`).
4. **Check data, not just screens** (`RQT-05`): status, history rows, audit columns, notifications sent, nothing written on failure.
5. **Language and RTL** pass when the story has localization (`RQT-06`).
6. **Fix → re-test → regress**: every defect gets an ID, a fix and a re-test; re-run the ACs it touches (`RQT-08`).
7. **Ask before irreversible test steps** on shared environments (approving real records, sending real messages) (`RQT-09`, `RLL-26`).
8. **Automate what the plan says** — BL rules as BDDFramework component tests — and re-run the existing tests the change touches (`RQT-10`); test data is fictional and cleaned up (`RQT-11`).

### Phase 7 — Accept and hand over (Gate C)
Write `templates/acceptance-report.md` (`RQD-01`…`RQD-07`) with the **Definition of Done** table (published without broken references, no new warnings or Code Quality (formerly AI Mentor Studio) findings, regression, peer review, configuration notes, demo): AC matrix with Pass/Fail/Blocked/Not tested and evidence; defects and fixes; deviations and decisions; open questions; **manual steps the user must do** (publish, dependencies, translations, secrets, role assignment, config values per environment); test data created; follow-ups. Run `check-traceability.mjs --phase accept`. Say "done" only when Gate C holds.

## Rules most often broken
- Building before understanding the as-is; rebuilding what only needed a button (`RQA-02`, `RLL-01`).
- Starting work the user only asked to be planned (`RQP-08`).
- Plausible invented values for unknown fields, statuses or messages (`RQC-05`).
- Static entities for lists the business must edit; lookups with one language (`RLL-03`).
- "Done" without testing every role, the negative cases and the return path (`RQT-03`, `RQT-04`).
- Integrations assumed to work; one gateway tested, another used (`RQI-05`).
- Cross-cutting requirements (audit, soft delete, confirmations, loading, i18n) discovered after build (`RQC-04`, `RLL-11`).
- Statuses with different names in two stories; hand-off between stories never checked (`RQV-02`).
- Server checks missing because the button was hidden (`FSC-01`, `SEC-01`).
- Report says "implemented" for ACs never run (`RQT-07`).
- Real names, IDs or phone numbers pasted into prompts or left as default values; secrets in site-property defaults the agent can read (`RQA-18`, `RQI-08`).
- Acceptance criteria that script clicks or hide two branches behind "if … or …" (`RQA-15`).
- Rules tested only through the UI; no component tests for BL rules (`RQT-10`, `RQI-11`).

## Reference map (read only what the task needs)
| File | Read when |
|---|---|
| `references/analysis-process.md` | Phases 0–3 in depth: reading technique, extraction checklists, story quality (INVEST, AC quality), NFR and cross-cutting questions |
| `references/requirements-validation.md` | checking a story against a BRD/PRD, sibling stories and the running app; gap/conflict/risk register; analysing a whole BRD without the BRD skill |
| `references/story-patterns.md` | the story is a submission, approval/send-back, group queue, system hold, list/tabs, lookup admin, audit trail, notification, external upload, enhancement of an existing screen or cross-module banner |
| `references/story-to-design.md` | mapping story elements to OutSystems elements, task breakdown, ordering, estimation, impact analysis |
| `references/implementation-guide.md` | Phase 5: layer-by-layer build steps with companion rule IDs; working in existing/legacy apps; Service Studio MCP tips |
| `references/testing-and-acceptance.md` | Phases 6–7: AC → test cases, negative/role/i18n tests, evidence, defects, acceptance and handover |
| `references/definition-of-ready-done.md` | Gate A and Gate C checklists (official OutSystems + community DoR/DoD) |
| `references/agentic-delivery.md` | an AI agent works through OutSystems MCP (O11/ODC) or Mentor: reads for as-is analysis, PII and secrets, change control, spec pack, multi-agent hand-off |
| `references/lessons-learned.md` | before any real analysis or build (`RLL-*`) |
| `references/review-checklist.md` | rule definitions (all IDs); reviewing someone else's analysis, plan or delivery |
| `templates/story-analysis-card.md` · `templates/clarification-log.md` · `templates/glossary.md` · `templates/implementation-plan.md` · `templates/test-cases.md` · `templates/acceptance-report.md` · `templates/traceability.json` · `templates/spec-pack-readme.md` | the artifacts of each phase and the spec-pack index |
| `scripts/check-story.mjs` | linting story text: sections, story form, Given/When/Then, branching or UI-scripted criteria, vague words, TBCs, missing negative/role/language ACs, oversize stories, personal data |
| `scripts/check-traceability.mjs` | checking a traceability JSON for the plan, build or accept phase: gates, coverage, priority, test levels, results, Definition of Done |
| `research/sources.md` · `research/assessment-2026-11.md` | where the rules come from (official vs community vs research) and what the November 2026 research changed |
| `examples/` | a worked end-to-end example (anonymized maker-checker story) |

## Output style
- Talk to the user in their language; keep business terms and labels exactly as the story writes them (both languages when given).
- Lead with what you understood and what blocks you; put long artifacts in files.
- Cite story IDs, AC IDs and rule IDs; never claim a test you didn't run.
