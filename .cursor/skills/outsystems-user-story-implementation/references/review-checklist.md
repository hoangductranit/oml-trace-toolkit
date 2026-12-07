# Review checklist — rule definitions

Every rule of this skill is defined here, once. IDs are stable: new rules get new numbers, retired numbers are never reused.
Severity: **Blocker** (stop: the work can't go to the next gate), **Major** (fix before acceptance), **Minor** (fix or record).
"How to check" says where the evidence comes from: *artifact* (analysis card, log, plan, matrix, report), *model* (Service Studio / MCP read-back), *app* (the running app), *script*.

Use it three ways: as the agent's self-check at each gate; to review someone else's analysis, plan or delivery; to write findings (`ID — evidence — fix`).

## RQA — Analysis (Phases 0–1)

| ID | Severity | Rule | How to check |
|---|---|---|---|
| RQA-01 | Major | All sources are collected and listed (story, BRD/PRD section, prototype, Jira fields, siblings, glossary, notification catalog, user messages); referenced-but-missing sources are listed as gaps | artifact |
| RQA-02 | Blocker | The as-is is established before design: new feature vs enhancement vs behaviour change, and the exact entry point (screen, block, action) in the running app | artifact, app, model |
| RQA-03 | Major | Platform context recorded: O11/ODC, app and layer modules, theme/layout to reuse, locales, roles, shared modules that need approval | artifact, model |
| RQA-04 | Major | The Story Analysis Card is complete; unknowns are written `Not stated` / `TBC`, never guessed | artifact |
| RQA-05 | Major | The business objective and the measurable outcome are stated in one or two sentences | artifact |
| RQA-06 | Major | Actors are mapped to platform roles or groups (or "System" to a timer/event/process); who must *not* perform the action is stated | artifact |
| RQA-07 | Major | Basic, alternative and exception flows are numbered; cancel, back, timeout and double-submit behaviour is known | artifact |
| RQA-08 | Blocker | Every business and validation rule is one testable sentence with an ID, its message text and its enforcement point (server always) | artifact |
| RQA-09 | Blocker | Every status and transition is listed (from, to, actor, action, side effects) together with who can see each status | artifact |
| RQA-10 | Major | Data needs are explicit: entities read/written, new attributes, the source of every displayed field, lookups and who maintains them, attachments, retention | artifact |
| RQA-11 | Major | Each integration has system, operation, direction, sync/async, failure behaviour and a reachable test environment | artifact |
| RQA-12 | Major | Notifications (ID, trigger, recipient, channel, text per language) and audit entries (who, what, when, comment, from/to status, where shown) are listed | artifact |
| RQA-13 | Major | UI scope is explicit: screens/blocks touched, exact button labels, confirmations, states, prototype mapping, localization and RTL | artifact |
| RQA-14 | Major | NFRs are captured or explicitly defaulted: security, privacy, performance and volumes, availability, accessibility | artifact |
| RQA-15 | Blocker | Acceptance criteria are numbered, atomic, testable Given/When/Then in business language (what, not which clicks), one behaviour each, no IF/OR inside a scenario, realistic sample data; missing negative, role and language cases are proposed for confirmation | artifact, script |
| RQA-16 | Minor | Dependencies on other stories, teams, environments, data and decisions are listed with owners | artifact |
| RQA-17 | Major | Every business rule has at least one concrete example that satisfies it and one that breaks it (Example Mapping: rules → examples → questions) | artifact |
| RQA-18 | Blocker | Inputs given to an AI agent are sanitized: no real personal data (names, IDs, phones, e-mails) or secrets in prompts, story text, test data or module default values; placeholders or fictional data instead | artifact, script, model |

## RQV — Validation against sources (Phase 2)

| ID | Severity | Rule | How to check |
|---|---|---|---|
| RQV-01 | Major | Each flow step, rule and AC traces to a BRD/PRD section, sibling story or user message; untraced items are flagged as gap or scope creep | artifact |
| RQV-02 | Major | The story set is consistent: one name per status, role, button and notification; one owner per transition; each hand-off (end state of A = precondition of B) checked, across BRDs and teams | artifact |
| RQV-03 | Major | The story's assumptions about the running app (fields, statuses, roles, existing actions and their behaviour) are verified read-only | model, app |
| RQV-04 | Major | Conflicts between story, BRD, prototype and user instructions are recorded with the rule used to decide (precedence) or escalated | artifact |
| RQV-05 | Major | Findings are classified (Gap, Ambiguity, Conflict, Assumption, Risk, Dependency, Out of scope) with severity and impact | artifact |
| RQV-06 | Minor | Real data the story depends on is profiled (duplicates, formats, nulls, volumes) when access allows | app, model |
| RQV-07 | Minor | Story quality is assessed (INVEST; ISO 29148: necessary, unambiguous, complete, singular, feasible, verifiable, correct); oversize or multi-goal stories get a proposed split (SPIDR) | artifact, script |
| RQV-08 | Major | One glossary (ubiquitous language, both languages) for the story set; its terms are used for entity, status, role, button and message names | artifact |

## RQC — Clarification (Phase 3, Gate A)

| ID | Severity | Rule | How to check |
|---|---|---|---|
| RQC-01 | Major | Open points live in one clarification log with ID, severity, question, options, recommendation, impact, blocked items, answer, date, source | artifact |
| RQC-02 | Minor | Questions are closed where possible ("A or B?"), carry a recommendation and say what each answer changes | artifact |
| RQC-03 | Blocker | Gate A: no open Blocker; every Major answered or covered by a written assumption the user accepted | artifact |
| RQC-04 | Major | Questions are asked in one grouped batch, limited to Blockers and Majors that change the design or the tests, including the cross-cutting checklist (lookups ownership, audit, soft delete, confirmations, loading, languages, visibility per role, in-flight records, reassignment, notifications); Minors are decided by recorded assumption | artifact |
| RQC-05 | Blocker | No invented business data: unknown sources, statuses, messages, numbers or rules stay `TBC` until answered | artifact, model |
| RQC-06 | Major | Record assumptions and decision owners; resolve material business uncertainty before its dependent implementation. | artifact |
| RQC-07 | Minor | Answers are written back into the analysis card, ACs and plan (the log is not the only place the answer lives) | artifact |
| RQC-08 | Major | The Definition of Ready holds before planning: story form, INVEST, priority, business-process step, rules with examples, GWT criteria (functional and non-functional), mock-up when UI changes, test data identified, impacted existing tests identified, no blocking external dependency, fits an iteration | artifact, script |

## RQP — Planning (Phase 4, Gate B)

| ID | Severity | Rule | How to check |
|---|---|---|---|
| RQP-01 | Major | The design is laid out by layer and module (CS, BL, IS, CW, Front_End; Sync/API/BPT if needed) following the architecture skill | artifact |
| RQP-02 | Major | Reuse is checked first: existing entities, statuses, structures, `ActionResult`, exceptions, logging, integrations, blocks, layout, menu | artifact, model |
| RQP-03 | Blocker | One state machine for the story set: statuses, transitions, actor, guard, side effects, history row; no transition owned by two stories differently | artifact |
| RQP-04 | Major | Each "System" step has a chosen mechanism (synchronous, timer, Light BPT, BPT, CMF, outbox, event) with the reason | artifact |
| RQP-05 | Blocker | Impact on existing/shared modules is listed and covered by existing or newly obtained authorization; existing behaviour is kept unless the story removes it | artifact |
| RQP-06 | Major | Tasks are small, ordered bottom-up by dependency, each with layer, module, element, story/AC IDs and a done check | artifact |
| RQP-07 | Blocker | Traceability: every AC maps to at least one task, one element and one test case | script |
| RQP-08 | Blocker | Record implementation authorization already provided; obtain it only if missing or the requested scope expands. | artifact |
| RQP-09 | Minor | Estimates and risks are stated per task group when asked; unknowns raise the estimate, not the optimism | artifact |
| RQP-10 | Major | The analysis artifacts are saved as files in one agreed spec-pack folder (card, log, glossary, plan, traceability, tests, report) and are the single source of truth another agent or person can resume from | artifact |
| RQP-11 | Major | Each criterion has a test level (component/BL, API, UI journey, manual) and an automation decision; test data and mocks for integrations are planned | artifact, script |

## RQI — Implementation (Phase 5)

| ID | Severity | Rule | How to check |
|---|---|---|---|
| RQI-01 | Major | Build bottom-up (CS / IS / BL / CW / Front_End (ordered by dependencies)) and follow the companion skill for each layer | model |
| RQI-02 | Major | Stay in scope: no unrelated refactors, no new app or module outside the plan, no change to shared modules without approval | model, artifact |
| RQI-03 | Blocker | Every change is read back and validated (TrueChange/validation messages) before moving on; no "done" from memory | model |
| RQI-04 | Major | Dependencies/references are verified present before code that needs them is written | model |
| RQI-05 | Blocker | Every integration is proven with a real call in the target environment before the story depends on it; the result is recorded | app, artifact |
| RQI-06 | Major | Side effects described as "as today" reuse the existing action rather than re-implementing it | model |
| RQI-07 | Major | Required seed data (statuses, lookups, config) is created by an idempotent action and verified to exist | model, app |
| RQI-08 | Blocker | Secrets are never copied, typed or logged by the agent; existing secure config is reused and the user enters secret values | artifact, model |
| RQI-09 | Major | When a module can't be changed by the tool, the agent delivers the part plus exact manual steps; no risky workaround | artifact |
| RQI-10 | Minor | Task list and traceability matrix are updated as tasks finish (element names filled in) | artifact |
| RQI-11 | Minor | Built for testability: business rules testable at BL level without the UI, one wrapper per external API with a mock point, meaningful names on interactive widgets | model |
| RQI-12 | Blocker | Verify installed platform/tool contracts and the authorized environment; respect user-reserved operations and existing authorization. | artifact, model |
| RQI-13 | Major | When both the O11 (Service Studio) and ODC MCP servers are connected and the request names neither platform, the agent asks which platform before **any** OutSystems call, read-only included | artifact |

## RQT — Testing and acceptance (Phase 6)

| ID | Severity | Rule | How to check |
|---|---|---|---|
| RQT-01 | Major | The merged/published state is stated; tests run on published code after a cache-clearing reload | artifact, app |
| RQT-02 | Blocker | Every AC has at least one test case derived from its Given/When/Then, run in the running app | artifact, app |
| RQT-03 | Major | Negative tests run: missing role, another user's record, wrong state, invalid input, double submit, integration failure, deep link | app |
| RQT-04 | Major | Each actor's full journey is walked with a real user of that role, including navigation back to the entry point | app |
| RQT-05 | Major | Data effects are checked: status, history/audit rows, audit columns, notifications, nothing written on failure | app, model |
| RQT-06 | Major | Localization stories are tested in every language, including RTL layout and translated statuses/messages/notifications | app |
| RQT-07 | Blocker | Report every criterion result with evidence/reason; keep acceptance false for unresolved accepted scope. | artifact, script |
| RQT-08 | Major | Defects get an ID, fix, re-test and regression of the ACs they touch | artifact |
| RQT-09 | Major | Irreversible or outward-facing test steps on shared environments (approving real records, real messages) are confirmed with the user first | artifact |
| RQT-10 | Major | Business rules of the story have automated component tests (e.g. BDDFramework) where the plan says so, and existing tests touched by the change are re-run | app, artifact |
| RQT-11 | Major | Test data is fictional, created by idempotent setup and removed by teardown (or listed); integrations use mocks or sandboxes switched off in production | artifact, app |
| RQT-12 | Major | The code review before acceptance runs two independent axes: **Standards** (code against the companion checklists, without the story) and **Spec** (each AC as Met / Partly met / Not found / Needs testing, citing element › node); out-of-scope changes are reported and pre-existing debt is separated from the change; verdict Blocked / Needs changes / Ready | artifact, model |
| RQT-13 | Major | Performance and responsiveness criteria are verified with measurements (Performance Analytics where enabled, browser timings, request logs) against the stated target, never by inspection | app, artifact |

## RQD — Done and handover (Phase 7)

| ID | Severity | Rule | How to check |
|---|---|---|---|
| RQD-01 | Major | An acceptance report exists: AC matrix, evidence, defects, deviations, decisions, open items | artifact |
| RQD-02 | Major | Manual steps left to the user are listed exactly (publish, dependencies, translations, secrets, roles, config values per environment) | artifact |
| RQD-03 | Minor | Test data created during verification is listed (and cleaned when agreed) | artifact |
| RQD-04 | Minor | Deviations from the story or standards are recorded as decisions (ADR-style) with who approved them | artifact |
| RQD-05 | Minor | Follow-ups found during the work are written as new story candidates, not silently built | artifact |
| RQD-06 | Major | Technical Definition of Done: published without broken references; no new Service Studio/TrueChange warnings unless approved and documented; no new Code Quality (formerly AI Mentor Studio) findings; peer review done; configuration and deployment notes updated | model, artifact |
| RQD-07 | Minor | The story is demonstrated to the product owner/business and their acceptance (or feedback) is recorded | artifact |
| RQD-08 | Major | When an agent changed modules through the Service Studio MCP, the acceptance report lists its change log (date, module, change, merged and published versions), because the platform credits those changes to the developer | artifact |

## Evidence and handoff

| ID | Severity | Rule | How to check |
|---|---|---|---|
| RQE-01 | Major | Reject malformed collections, missing/duplicate IDs and cyclic task dependencies before trusting trace coverage. | Trace checker and negative fixtures. |
| RQE-02 | Major | Keep Gate C false while accepted criteria, required tasks, manual steps or DoD remain incomplete. | Trace checker; inspect real delivery evidence. |
| RQE-03 | Major | Tie passing tests and completion claims to evidence and the tested source/app/environment baseline. | Trace checker verifies declarations; reviewer verifies evidence. |
| RQE-04 | Major | Record answers and scope-change decisions; reuse authorization and block only dependent work. | Trace checker plus manual scope review. |
