# Mapping requirements to OutSystems

Analysis ends with a plan a developer can follow. This file maps register types to OutSystems elements on the 3-layer Canvas and the house chain, and lists the decisions the plan must record. Module placement rules are owned by **outsystems-architecture**; how elements are written is owned by the conventions skills. Cite their IDs; don't restate them.

## 0. Disclose concepts first (`BRM-11`)
The official Architecture Canvas method has two stages: **identify concepts**, then **define modules**. Do stage 1 from the register before naming any module:
| Concept kind | From the register | Example |
|---|---|---|
| User processes | UC, WF, screens per persona | "Request removal from block list", "Executive 360 search" |
| Business concepts | DATA (owned), BR, ST | "Removal request", "Household", "Deduction" |
| Utilities and integrations | INT, shared services | "National SSO", "SMS gateway", "Antivirus", "Document store" |
| Non-functional concepts | NFR, AUD, MSG | "Audit trail", "Notifications", "Theme", "Translations" |
For each concept record the **owner** (team) and the **sponsor** (line of business). Then decide granularity:
- split when a concept is too **complex** for one module, needs an **independent life cycle** (different pace, sponsor or team) or needs **service isolation** (an integration pattern);
- don't mix owners or sponsors in one app (`ARC-05`); a concept another team owns is consumed through its public contract;
- for large landscapes, group concepts into vertical (line-of-business) and horizontal (shared core) domains, each owned by one team.
Only then map concepts to modules (§1–§2). Iterate: answers in later rounds often reveal new concepts.

## 1. The target shape
```
END-USER   <App>_Front_End     screens per role profile, menu, navigation          (frontend conventions, style guide)
CORE       <App>_CW            blocks + data actions calling BL                     (HSE-03)
           <App>_BL            structures, validation, transitions, use cases,     (BLG-*, BSC-*)
                               roles, config reads, audit writes, processes
           <App>_CS            entities, static entities, CRUD, history            (DAT-*, BDA-*)
           <Concept>_Sync      timers, sync of external data                        (BAS-*)
           <Concept>_API       exposed REST                                         (BIN-07)
FOUNDATION <Concept>_IS        consumed REST/SOAP wrappers                          (INT-*, BIN-*)
           <Name>_Lib          agnostic helpers (audit, formatting, files)
```
For an enhancement, map onto the **existing** modules first (`BRM-09`); propose a new module only when the architecture skill's rules require it (new concept, different owner, different release cadence).

## 2. Register type → element
| Register | OutSystems element(s) | Module | Rules |
|---|---|---|---|
| DATA (owned) | Entity + CRUD wrapper + indexes; history entity for audited changes | CS | `DAT-01`, `DAT-02`, `DAT-06` |
| DATA (lists, statuses, reasons, types) | Static entity (`Label`, `Order`, translations) | CS | `DAT-07` |
| DATA (external, displayed) | Synced local table + "last synchronized" or live `_IS` call (decide) | Sync / IS | `INT-05` |
| DATA (other team's) | Their public Service Action or API; never their tables | — | `ARC-14` |
| FR (read) | BL read action returning a purpose-built Structure, paged | BL | `BLG-10`, `DAT-04` |
| FR (write) | Use-case action per business verb (`Request_Submit`, `Request_Approve`) | BL | `BLG-01`, `BLG-03` |
| BR validation | `_Validate…` in BL + client validation for UX | BL, CW | `BLG-04`, `VAL-03` |
| BR calculation / eligibility | BL action or function, unit-tested | BL | `BLG-06`, `TST-01` |
| BR configuration | Config entity + back office (runtime) or site property (deploy-time) | CS/BL | `BCF-01`, `BCF-03`, `DAT-11` |
| WF / ST | Static status entity + allowed-transition table + transition actions + history row in one transaction | CS + BL | `BLG-05`, `BTX-01` |
| ROLE | OutSystems roles; server checks in every BL entry point; `CanX` flags computed on the server | BL (+ FE visibility) | `SEC-01`, `BSC-01`, `FSC-01`, `FSC-03` |
| INT | `<Concept>_IS` per external system; timeout; normalized errors; config per environment | IS | `INT-01`…`INT-03`, `BIN-02`, `BIN-03` |
| NTF | Template entity (both languages) + outbox written in the business transaction + sender timer | CS/BL/Sync | `BTX-06`, `BAS-02` |
| AUD | Business audit (centralized audit library or history entity); async if heavy; retention | Lib/CS/BL | `AUD-01`, `AUD-02` |
| RPT / dashboard | BL aggregation actions over local data; progressive loading; role-gated sections; audited views and exports | BL/CW/FE | `PERF-*`, `AUD-01` |
| MSG / labels | Translatable texts; statuses translated from the server | FE/CW, BL | `LOC-01`, `LOC-02` |
| UI reference | Screen from CW blocks; theme and patterns from the style guide | FE | `HSE-03`, `GOV-01` |

## 3. Decisions the plan must record
### Workflow mechanism (`BRM-02`)
| Situation | Choose | Rule |
|---|---|---|
| Few states, one or two human steps, no SLA timers, no parallel paths | BL transition actions + status entity + history; a task list is a filtered query | `BLG-05` |
| Long-running, waits for events, timers and escalations, human tasks with inbox | BPT (or Light BPT for one event per record) | `PAR-01`, `PAR-04`, `PHA-*` |
| Case-centric with many activity types, SLAs, delegation, timeline, configurable definitions | CMF | `CAR-01` and the CMF skill |
| Scheduled or batch work | Timer | `BAS-01` |
Record the choice and the reason in the plan as an ADR line.

### Group queues and picking
"Assigned to a group, a member picks it, others see read-only, first pick wins, supervisor force-releases": holder attribute + optimistic or locked pick + server check that only the holder decides (`PHA-05`, `BTX-04`).

### Cross-module triggers
"Forward automatically when the other case's status changes": decide **who** raises the event (the other module's transition action calls yours, an entity event, a polling timer) and the failure behaviour (retry on next change, timer sweep). Record the dependency on the other module's owner (`BRX-10`).

### External data on screens
Default for dashboards over many sources: synchronize into local read models, show source and last-verified date per value, and degrade gracefully per section when a source is stale or missing (`INT-05`, `BRL-11`).

### External users
External parties (citizens, suppliers) reaching the app through an SMS or email link: identity verification against the request's person, link expiry, upload validation and antivirus before storage, access to templates and files only for that person (`SEC-04`, `SEC-08`, `SEC-09`).

### ODC targets and AI generators (`BRM-12`)
ODC has no modules or Service Actions in the O11 sense; map the same concepts to:
| O11 shape | ODC shape |
|---|---|
| `_CS` entities, read-only public | entities in the owning app, exposed as **public read-only**; consumers reference them (or Data Fabric connections for external sources: **local vs referenced** is an explicit decision) |
| `_BL` / `_IS` reusable logic | **libraries** (stateless, no entities) or service actions in the owning app |
| Front_End modules | apps with screens; one app per owner/sponsor |
| Roles + server checks | app roles with **entity-level access (Full / Edit / View)** plus **row-level rules** (ownership, assignment, state), still enforced on the server |
| BPT / timers | ODC **workflows** (human activities, decisions, waits), events and timers |
| Site properties | ODC **settings** |
When an AI generator builds the first version (ODC Mentor from Portal, an MCP agent), feed it a structured, **entity-first** spec, not the raw BRD: `templates/agent-requirements-spec.md` — app overview; settings (theme, localization, accessibility); data model with data types, relationships and cardinality, static entities with records; roles with entity-level and row-level access; screens with named patterns (table, master-detail, card list, dashboard with named counters and chart types); integrations; business rules and state flows. Leave out personal data, code, screenshots and complex tables. Review the generator's blueprint with the checks in `references/clarification-and-gates.md` §7 before generating, and verify each applied change afterwards: generators can report a change that wasn't applied.

## 4. The implementation plan (`BRR-02`)
Phase order (adapt per BRD):
1. **Discovery spikes**: integrations, data sources, unclear platform capabilities.
2. **Foundation data**: CS entities, static entities, history, config entities, roles.
3. **Business logic**: validation, transitions, use-case actions, permission flags, audit writes.
4. **Integrations and async**: `_IS`, sync timers, outbox and notification sender, processes.
5. **UI**: CW blocks, Front_End screens, menu, translations.
6. **Cross-cutting**: audit views, config back office, exports.
7. **Verification**: scenario run from the criteria (happy, negative, permission, language), fixes, review against companion checklists.

For each phase list: stories covered, modules touched, manual steps (`BRM-10`: add dependency X→Y in Service Studio, publish CS before BL, assign roles to test users, set site properties per environment, load test data), and exit criteria.

## 5. Risk register (`BRR-03`, `BRR-08`)
Start from the standard catalogue in `references/delivery-and-discovery.md` §8 (environment access, external systems not ready, business availability, decision latency, cross-team dependency, data migration, scope growth), then add BRD-specific risks.
| Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|
| External registry not reachable from the dev environment | Medium | High | spike in week 1; mock behind a switch | Integration owner |
| Status names still disputed between BRD and backlog | High | Medium | static entity labels from translations; confirm before UI | BA lead |

## 6. Test strategy (`BRR-04`)
Scenario list generated from the criteria, grouped by story; add negative security tests (other role, another user's record, tampered input), concurrency tests (two pickers), integration failure tests, and each UI language. Critical BL rules (eligibility, calculations, transitions) get automated BDD tests (`TST-01`).
