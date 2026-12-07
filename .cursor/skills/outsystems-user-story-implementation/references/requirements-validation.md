# Requirements validation (Phase 2)

How to check a story against its BRD/PRD, its sibling stories and the running app, and how to record what you find. If the `outsystems-brd-analysis` skill is installed, use it for whole-document analysis and come back here per story; otherwise §6 gives a compact whole-BRD pass.

## 1. Traceability to source (`RQV-01`)
Make a three-column list: `Story element (flow step / BR / AC) | Source (BRD §x.y, sibling US-nn, user message dd-mm) | Note`.
- No source → **Gap** (the story says more than the BRD: confirm or drop) or **Scope creep** (agent-added: drop unless the user wants it).
- BRD item in scope with no story element → **Gap** (missing behaviour or missing AC).
- Different values (limits, labels, recipients) → **Conflict**.

## 2. Consistency across the story set (`RQV-02`)
Build one **glossary table** for the set and fill it from every story:

| Kind | Name EN | Name AR | Defined in | Used in | Mismatch? |
|---|---|---|---|---|---|
| Status | Pending Director Approval | … | US-01 | US-02, US-03 | — |
| Button | Request to Remove Block | … | US-01 | prototype says "Remove Block" | Conflict → BRD "Recommended UI change" wins |
| Notification | NTF-…-002 | | catalog | US-13 | — |
| Role | Section Head group | | §5 | | platform role name? |

Then check **hand-offs**: for each pair of stories where one ends and the other starts, the end state of A equals the precondition of B (status name, assignee, data present). Cross-team and cross-BRD hand-offs are the most likely to break (`RLL-15`).

Check **one owner per transition**: the same from→to change must not be described differently in two stories (different side effects, different notifications).

## 3. Against the running app (`RQV-03`)
Read-only checks, recorded with evidence (module.element or URL):
- entities/attributes the story shows exist, with the expected meaning and data;
- statuses/lookups exist (values, both languages);
- roles/groups exist and test users have them;
- the existing action the story reuses ("as today") does what the story says — read its flow;
- the entry screen, its layout, its roles and its current buttons;
- integrations: wrapper module, operations, last successful calls in logs.

Mismatch → finding (often **Assumption** made by the BRD author).

## 4. Conflicts and precedence (`RQV-04`)
Default precedence (unless the user says otherwise): user's decision in this conversation > approved BRD/PRD > story text > prototype (for behaviour); prototype > story for layout. Record each decision: `D-nn: <conflict> → <decision> (<rule or person>, <date>)`. Escalate (ask) when the conflict touches security, data, money, legal text or another team's scope.

## 5. Findings register (`RQV-05`)
One register, shared with the clarification log (`templates/clarification-log.md`):

| Type | Meaning | Typical action |
|---|---|---|
| Gap | needed information missing | question |
| Ambiguity | more than one reasonable reading | closed question with options |
| Conflict | two sources disagree | decision by precedence or question |
| Assumption | something believed true but not confirmed | confirm (Major) or record (Minor) |
| Risk | might go wrong (data quality, integration, volume, permission) | mitigation in plan; test case |
| Dependency | needs another story/team/environment/decision | owner + date |
| Out of scope | asked or implied but not in this story | new story candidate |

Severity: Blocker / Major / Minor (`references/analysis-process.md` §5.1).

### Typical risks in OutSystems stories
- Shared module owned by another team must change (approval, regression, deployment order).
- Very large legacy modules that tools can't edit (manual drop-in) (`RLL-17`).
- Integration not reachable from the dev environment, or test data unavailable.
- Status/role names used by other apps (renaming breaks them).
- Data quality (duplicates, formats) (`RLL-12`).
- Records in flight at go-live.
- Translations and per-environment configuration left to manual steps.

## 6. When `outsystems-brd-analysis` already ran
That skill hands over Ready stories with their requirement-register IDs, the answered clarification log, the OutSystems mapping and a traceability matrix. Then:
- **Reuse, don't redo**: import its glossary, answered questions and decisions into the spec pack (`RQP-10`); never re-ask an answered question — cite its ID (`BRC-*`/`Q-*`).
- **Still do per-story work**: the Story Analysis Card at story depth (examples per rule, exact labels, negative ACs), the as-is check of the exact entry point, and the DoR (`RQC-08`) — the BRD pass works at document depth.
- **Trace upward**: each AC keeps the register ID it came from (`RQV-01`); a new finding that changes the BRD goes back to its register and log, not only into this story.

## 7. Compact whole-BRD pass (when no BRD skill is installed)
1. **Objectives & scope**: in-scope/out-of-scope lists; success measures.
2. **Actors & roles matrix** → platform roles.
3. **Epics → stories** list with IDs; missing stories for in-scope features.
4. **Glossary** consolidated (both languages).
5. **State machines** per business object across all stories.
6. **Notification catalog** vs references in stories.
7. **NFRs** (security, performance, availability, retention, accessibility, localization).
8. **Integrations** list with owners and environments.
9. **Data**: new entities, changes to shared entities, migration.
10. **Findings register** (§5) and one batched question list.
Then continue per story with Phase 1 of this skill.
