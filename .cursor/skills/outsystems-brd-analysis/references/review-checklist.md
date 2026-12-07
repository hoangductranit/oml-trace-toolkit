# Review checklist — rule IDs

Every rule this skill enforces, with a severity. Use it to review an analysis (yours or someone else's) and to decide whether a story is ready. Severities: **Blocker** (the build would be wrong or unsafe), **Major** (likely rework), **Minor** (quality). Tags: `[scan]` = `scripts/scan-brd.mjs` detects it, `[trace]` = `scripts/check-traceability.mjs` detects it.

Rule IDs are stable. New rules get new numbers; retired numbers are never reused.

## BRI — Intake and scope
| ID | Severity | Rule | Fix |
|---|---|---|---|
| BRI-01 | Blocker | Every source was read in full before analysis (all BRD parts, cross-referenced BRDs, backlog items, prototypes, attachments); truncated pastes were noticed `[scan]` | Ask for the missing or full source; list sources with version and date |
| BRI-02 | Major | Record approved baseline and scoped amendments; resolve source conflicts through the authorized decision owner. | Propose an order and confirm it |
| BRI-03 | Blocker | The work is classified (greenfield, enhancement, integration, reporting); for enhancements the touched screens, flows and modules and the do-not-modify boundary are named | Run brownfield discovery; ask what must stay untouched |
| BRI-04 | Major | In-scope and out-of-scope lists exist, including items owned by another BRD or team | Write both lists; cite the other BRD |
| BRI-05 | Major | A glossary defines every domain term, acronym and status once, with each UI language's label | Build it from the terminology section and the text |
| BRI-06 | Major | Platform context was discovered read-only before mapping (O11/ODC, apps, modules and layers, reusable entities, roles, integrations, theme) | Inventory first; no writes |
| BRI-07 | Minor | Document owner, version and sign-off status are recorded; an unsigned document is treated as a draft | Note it in the report; ask who approves |
| BRI-08 | Major | A stakeholder register names the sponsor, the product owner with decision authority, key users and SMEs, the IT architect and the data and integration owners; who decides and who signs off is explicit `[trace]` | Ask who decides; record a missing decision-maker as a risk |
| BRI-09 | Major | Requirements, examples and prompts given to AI tools (Mentor, MCP agents, this skill) contain no real personal data; examples use placeholder data | Replace with fictional data before sharing |
| BRI-10 | Major | Tables, images and diagrams in source documents are transcribed to text (status lists, field tables, rule tables, flow steps) before analysis or before feeding an AI generator such as Mentor, which ignored images and tables at release; the extracted baseline is compared with the original | Transcribe each table and diagram; compare counts of statuses, fields and rules with the source |

## BRX — Extraction
| ID | Severity | Rule | Fix |
|---|---|---|---|
| BRX-01 | Major | Business objectives are recorded as measurable outcomes and linked to requirements `[trace]` | Ask "how will we know it worked?" |
| BRX-02 | Major | Functional requirements are atomic, uniquely identified and carry a source reference | Split compound statements; add IDs and § |
| BRX-03 | Major | Non-functional requirements are extracted per category with measurable targets, or flagged as missing | Use the NFR category list; ask for numbers |
| BRX-04 | Major | Business rules are separated from flows and classified (validation, calculation, eligibility, state, authorization, timing, configuration) | Move rules into BR rows; keep the exact condition |
| BRX-05 | Major | Each workflow is a state machine: states, transitions, actor, guard, side effects; each status belongs to one record type | Draw the transition table; split mixed status lists |
| BRX-06 | Major | A role × capability matrix exists with conditions (state, ownership, group membership, holder) and segregation of duties | Build it from flows and permission sections |
| BRX-07 | Major | Use cases have actor, preconditions, trigger, basic, alternate and exception flows, postconditions | Fill the gaps or raise questions |
| BRX-08 | Major | Data requirements list attributes with type, length, mandatory, format, source of truth, sensitivity, history, volume, retention and grain | Build the data dictionary; mark unknown sources NOT FOUND |
| BRX-09 | Major | Integrations list system, direction, trigger, data, sync or live, SLA, failure behaviour, authentication, owner and environment availability | Fill the integration table; ask the owner |
| BRX-10 | Major | Dependencies on other BRDs, modules, teams, data and decisions are listed with sequencing | Add DEP rows; agree stubs for unbuilt parts |
| BRX-11 | Major | Every story has acceptance criteria in Given/When/Then; source numbering is kept `[trace]` | Write or complete the criteria |
| BRX-12 | Minor | Notifications are catalogued (ID, trigger, channel, audience, template, languages) and UI texts are captured per language | Build the catalogue and label list |
| BRX-13 | Minor | Reports, dashboards and exports state measures, filters, grain, freshness, access and export control | Ask for each missing item |
| BRX-14 | Major | Audit and logging requirements state which events, which fields, who may view them and retention | Collect every "logging" line into AUD rows |
| BRX-15 | Minor | UI references (wireframe, prototype, existing screen to copy) are recorded with what is binding | Ask which elements are binding |
| BRX-16 | Major | Personas or user groups are described per role: volume, frequency of use, environment (device, place, channel), proficiency, needs framed as outcomes, business goals | Ask; derive NFRs and UI choices from them |
| BRX-17 | Major | The main business process is mapped end to end (lanes per persona, steps, decisions, exits) and every epic is tied to a process step; hidden scope found this way is logged | Draw the process; ask about steps no story covers |

## BRQ — Quality of the requirements
| ID | Severity | Rule | Fix |
|---|---|---|---|
| BRQ-01 | Blocker | Missing information is logged: a capability without actor, trigger, outcome, data, error behaviour, permission or notification | Raise a question per gap |
| BRQ-02 | Major | Vague terms are flagged with a proposed precise rewording `[scan]` | Propose the measurable version |
| BRQ-03 | Blocker | Conflicts between sections, documents, backlog and prototype are listed with both quotes and sources; none is resolved silently | Ask which wins; record the answer |
| BRQ-04 | Major | Terminology is consistent: one name per concept, one concept per name; status lists don't mix record types `[scan]` | Normalize in the glossary; confirm with the owner |
| BRQ-05 | Major | References resolve and IDs are unique (sections, tables, stories, criteria, notifications, templates, permission lists) `[scan]` | Ask for the missing item; renumber in the register only |
| BRQ-06 | Major | Each requirement is testable (a measurable acceptance criterion exists) `[scan]` | Write or request the criterion |
| BRQ-07 | Major | State models are complete: every state has an exit, every transition an actor, no unreachable states; cancel, expiry, timeout, re-open and reassignment are addressed | Complete the table; ask about each missing path |
| BRQ-08 | Major | Negative paths are specified: invalid input, missing permission, concurrent users, double submit, integration down, empty results, stale data `[scan]` | Add exception flows and criteria |
| BRQ-09 | Major | Hard-coded business values (amounts, thresholds, periods, counts) are questioned for configurability and ownership `[scan]` | Ask; plan a config entity by default |
| BRQ-10 | Major | Platform and architecture risks are flagged (live calls to many systems on load, long synchronous work, unbounded lists, features the platform or tooling can't do directly) | Propose the standard alternative |
| BRQ-11 | Blocker | Security and privacy gaps are flagged: sensitive data without access rule, masking, audit, retention or export control; anonymous or external access to personal data | Ask; apply the security defaults |
| BRQ-12 | Minor | Placeholders are listed (TBC, TBD, "role TBC", empty sign-off, XXX) `[scan]` | Turn each into a question |
| BRQ-13 | Major | Priority is explicit (MoSCoW); "should", "may", "recommended" and optional items are confirmed as in or out; prescribed solutions are separated from needs `[scan]` | Ask for priority; record design hints as hints |
| BRQ-14 | Major | Data availability is confirmed: "if available" sources, historical data, migration and data quality | Ask the data owner; plan migration |
| BRQ-15 | Major | Requirement language is free of ISO 29148 smells: loopholes, superlatives, comparatives, open-ended terms, weak phrases, vague pronouns; negative statements are rephrased where possible `[scan]` | Rewrite with an EARS pattern and a measurable value |
| BRQ-16 | Major | Each requirement is singular: one behaviour per statement, not several "shall"s joined together `[scan]` | Split into atomic requirements |

## BRC — Clarification and gates
| ID | Severity | Rule | Fix |
|---|---|---|---|
| BRC-01 | Blocker | No unsupported assumptions: each assumption is logged with ID, reason, risk, owner and "needs confirmation"; none is built as fact `[trace]` | Log it; ask |
| BRC-02 | Blocker | No design or build for a story while a Blocker question affecting it is open; unaffected slices start only with the user's agreement `[trace]` | Stop; ask; re-plan |
| BRC-03 | Major | Questions are specific, quote the source, offer options with a recommended default and state the impact | Rewrite the question |
| BRC-04 | Major | Every finding and question has a severity (Blocker, Major, Minor) `[trace]` | Classify it |
| BRC-05 | Major | Answers are recorded (who, when, decision) and propagated to the register, stories and criteria; BRD-changing answers raise a change request | Update all artefacts |
| BRC-06 | Blocker | Analysis-only requests remain analysis-only; reuse implementation authorization and pause only work dependent on unresolved blockers. | Deliver the analysis and wait |
| BRC-07 | Minor | Questions are batched by stakeholder and topic, Blockers first, in a small prioritized batch sized to the decisions needed | Regroup |
| BRC-08 | Minor | Complex rules are clarified by Example Mapping: each rule gets concrete examples and open questions with owners; agreed examples become acceptance criteria | Run the rule → examples → questions exercise |

## BRS — Stories and tasks
| ID | Severity | Rule | Fix |
|---|---|---|---|
| BRS-01 | Major | Stories follow INVEST with one actor and goal ("As a… I want… so that…"); system stories for automatic behaviour | Rewrite or split |
| BRS-02 | Major | Criteria cover happy path, validation failure, missing permission, concurrency where relevant and each UI language `[trace]` | Add the missing criteria |
| BRS-03 | Major | Stories are split by workflow step, transition or role, not by technical layer | Re-split |
| BRS-04 | Major | Technical tasks are per layer in the house order (CS → BL → IS/Sync/BPT → CW → Front_End → notifications, audit, tests), each traced to a story and naming its target module `[trace]` | Add the tasks; name the module |
| BRS-05 | Minor | Each task's Definition of Done cites the companion checks (rule IDs, linters, platform verification) | Add the DoD line |
| BRS-06 | Major | Every NFR becomes a task or an acceptance criterion `[trace]` | Trace it |
| BRS-07 | Minor | Stories have a size and risk; unknowns get a time-boxed spike | Add estimate or spike |
| BRS-08 | Major | A story map orders epics by business-process step and stories by value inside each epic, with an explicit MVP or release line and MoSCoW priorities `[trace]` | Build the map; agree the MVP line |
| BRS-09 | Major | Stories are small yet valuable: about 1–3 development days and demonstrable to a user; larger ones are split with SPIDR (spike, path, interface, data, rule) `[trace]` | Split; add a spike for unknowns |
| BRS-10 | Minor | Acceptance criteria are declarative, one behaviour per scenario, in business language, with realistic (non-personal) sample data rather than UI mechanics `[scan]` | Rewrite the scenario |

## BRM — Mapping to OutSystems
| ID | Severity | Rule | Fix |
|---|---|---|---|
| BRM-01 | Major | Every requirement maps to a Canvas layer and module following the house chain (`HSE-01`, `ARC-01`) `[trace]` | Map it; check the suffix |
| BRM-02 | Major | Statuses map to a static entity, a BL transition table and a history entity; the workflow mechanism (BL transitions, BPT, CMF, timer) is chosen with a recorded reason (`BLG-05`, `PAR-01`) | Decide and record |
| BRM-03 | Major | Roles map to OutSystems roles plus server-side role, ownership and state checks (`SEC-01`, `BSC-01`, `FSC-03`) | Add the checks to the BL tasks |
| BRM-04 | Major | Configurable values map to a config entity or site property, never literals (`BCF-01`, `BCF-03`) | Add a config task |
| BRM-05 | Major | Integrations map to an `_IS` per system with a sync-or-live decision, timeout and failure mode; existence and testability in the target environment are verified before the plan depends on them (`INT-01`, `INT-05`, `BIN-02`) | Add a verification spike |
| BRM-06 | Minor | Notifications map to templates and an outbox in every UI language (`BTX-06`, `LOC-01`) | Add the tasks |
| BRM-07 | Major | Audit requirements, including audit of sensitive reads and exports, map to a business audit or history store with retention (`AUD-01`, `AUD-02`) | Add the tasks |
| BRM-08 | Minor | Screens follow the style guide and, for enhancements, the existing theme, layout and menu; one screen per role profile where data differs (`GOV-01`, `SEC-13`) | Record the UI reference |
| BRM-09 | Major | Existing entities, modules, blocks and integrations are reused before new ones are planned; do-not-modify boundaries are respected | Record reuse decisions |
| BRM-10 | Minor | Manual platform steps are planned: dependencies to add, publish order, roles to assign, configuration and test data per environment | Add them to the plan |
| BRM-11 | Major | Before choosing modules, register items are disclosed as Canvas concepts (user processes, business concepts, utilities and integrations, non-functional concepts) with an owner and a sponsor each; granularity follows complexity, life-cycle independence and service isolation (`ARC-05`) | Group the register into concepts; split by owner or sponsor |
| BRM-12 | Major | ODC targets map to apps and libraries, local vs Data Fabric referenced entities, entity-level and row-level permissions and workflows; when an AI agent builds, the input is a structured, entity-first requirement spec | Write `templates/agent-requirements-spec.md` |
| BRM-13 | Major | The proposed role ↔ screen map is complete: every screen names at least one defined role, every role is used by a screen or use case, entities are listed, and unstated relationships or integration details are flagged | Walk the map both ways; list gaps as questions |

## BRT — Traceability
| ID | Severity | Rule | Fix |
|---|---|---|---|
| BRT-01 | Major | Objective → requirement → story → criterion → task → test with no orphans either way `[trace]` | Link or remove |
| BRT-02 | Minor | Source IDs are kept next to internal IDs | Add the source column |
| BRT-03 | Major | A new BRD version is diffed against the register and affected items re-analysed | Diff; update; re-ask |

## BRR — Readiness and plan
| ID | Severity | Rule | Fix |
|---|---|---|---|
| BRR-01 | Major | Each story meets the Definition of Ready before build (clear, testable, dependencies and data sources known, designs available, no open Blocker, no unconfirmed assumption) `[trace]` | Hold the story |
| BRR-02 | Major | The implementation plan is phased in dependency order with the manual platform steps | Write the plan |
| BRR-03 | Major | A risk register lists likelihood, impact, mitigation and owner | Add it |
| BRR-04 | Major | The test strategy derives from the criteria and includes negative security tests and each UI language (`TST-01`, `TST-02`) | Write the scenario list |
| BRR-05 | Minor | Deliver the readiness report; wait only for missing material answers or authority, continuing ready work already authorized. | Report blockers and continue independent authorized work |
| BRR-06 | Blocker | Review the interpreted blueprint at the scale of the change; confirm unresolved material choices and reuse previously accepted ones. | Present it; build only what was confirmed |
| BRR-07 | Major | The Definition of Done and the story life cycle are agreed alongside the Definition of Ready (quality gates, who accepts) | Agree them before the first build |
| BRR-08 | Major | The risk register covers the standard delivery risks (environment and tool access, external systems not ready, business availability and decision latency, cross-team dependencies, data migration) and is reviewed every round (identify, assess, plan, act, track) | Add the missing categories; review per round |
| BRR-09 | Minor | When the plan covers a whole application or several delivery increments, the hand-off goes to **outsystems-ai-mentor** with the baseline, glossary, answered questions, role ↔ screen map and phased plan; single stories go to outsystems-user-story-implementation | Hand-off note lists the receiving skill and artifacts |

## Evidence and handoff

| ID | Severity | Rule | How to check |
|---|---|---|---|
| BRE-01 | Major | Reject empty readiness registers, malformed collections and missing/duplicate criterion IDs. | Trace checker and negative fixtures. |
| BRE-02 | Major | Give blockers an affected scope; close questions and assumptions with recorded answers/decisions. | Trace checker; verify the decision owner. |
| BRE-03 | Major | Track approved baseline revisions and scoped amendments without silently ranking away a valid change. | Manual source comparison. |
| BRE-04 | Major | Handoff stable IDs, data grain, decisions, NFRs and verification dependencies to the story skill. | Manual delivery-contract review. |
