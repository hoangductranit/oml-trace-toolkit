# BRD analysis report — <Feature / BRD name>

| Item | Value |
|---|---|
| Analysed by | <agent / person> |
| Date | <YYYY-MM-DD> |
| Analysis round | <1 / 2 / …> |
| Overall readiness | <Not ready — N Blockers open / Partially ready / Ready> |

## 1. Summary (5 lines max)
- **What is asked**: <one sentence>
- **Work type**: <greenfield / enhancement of X / integration / dashboard / mix>
- **Size**: <N requirements, N stories, N integrations>
- **Findings**: <N Blocker, N Major, N Minor>
- **Ready now**: <stories that can start, or "none until Q-01…Q-05 are answered">

## 2. Sources and precedence (`BRI-01`, `BRI-02`, `BRI-07`)
| # | Source | Type | Version / date | Signed off | Complete? |
|---|---|---|---|---|---|
| S1 | | BRD | | | |
| S2 | | Backlog items | | — | |
| S3 | | Prototype | | — | |
Precedence (confirmed / proposed): <S1 > S2 > S3>

## 3. Scope (`BRI-03`, `BRI-04`)
**In scope**: …
**Out of scope**: …
**Owned by another BRD / team**: …
**Existing system touchpoints** (enhancement): starting screen/flow, modules touched, reuse list.
**Do-not-modify boundary**: …

## 4. Vision, objectives and success criteria (`BRX-01`)
**Ultimate goal**: <1–2 sentences: the change this app supports>
| ID | Objective | KPI | Baseline → target, by when | Measured how / by whom | Linked requirements |
|---|---|---|---|---|---|

## 4a. Stakeholders and decisions (`BRI-08`)
| Role | Name / group (fictional in shared copies) | Decides on | Availability |
|---|---|---|---|

## 4b. Personas and the business process (`BRX-16`, `BRX-17`)
Personas (volume, frequency, environment, proficiency, needs, goals) and the end-to-end process with lanes; uncovered steps listed as hidden scope.

## 4c. Concepts (`BRM-11`)
| Concept | Kind (user process / business concept / integration / non-functional) | Owner | Sponsor |
|---|---|---|---|

## 5. Requirements overview
Full register in `requirements-register.md` (or JSON). Counts by type:
| OBJ | FR | NFR | BR | WF | ROLE | DATA | INT | DEP | NTF | RPT | AUD | AC |
|---|---|---|---|---|---|---|---|---|---|---|---|---|

## 6. Workflows and statuses (`BRX-05`)
Per record type, the transition table:
| From | Action / event | Actor | Guard | To | Side effects |
|---|---|---|---|---|---|

## 7. Roles and permissions (`BRX-06`)
| Capability | Role A | Role B | Role C | System |
|---|---|---|---|---|
Legend: ✔ allowed · ✖ not allowed · ◐ conditional (state the condition)

## 8. Data and integrations (`BRX-08`, `BRX-09`)
Key entities and sources; `NOT FOUND` items; integrations with sync/live decision and environment status.

## 9. Findings (`BRQ-*`)
| ID | Rule | Severity | Finding | Quote and source | Proposed resolution | Question |
|---|---|---|---|---|---|---|
| F-01 | BRQ-03 | Blocker | | "" (S1 §4.2) vs "" (S2 KEY-123) | | Q-01 |

## 10. Questions and assumptions (`BRC-*`)
See `clarification-log.md`. **Blockers to answer before build:**
1. Q-01 …
2. Q-02 …

## 11. Stories and story map (`BRS-*`)
Story map with the MVP line: `story-map.md`.
| Story | Source ID | Title | Actor | Priority | Size | Ready? | Blocked by |
|---|---|---|---|---|---|---|---|

## 12. OutSystems mapping and plan (`BRM-*`, `BRR-02`)
Summary of modules and layers; workflow mechanism decision (ADR); phases; manual platform steps. Full plan in `implementation-plan.md`.

## 13. Risks (`BRR-03`)
| Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|

## 14. Traceability check (`BRT-01`)
Output of `node scripts/check-traceability.mjs register.json`: <OK / N errors>.

## 14a. Blueprint check (`BRR-06`)
Interpreted entities (types, cardinality), static records, state flows, roles × entities (row rules), screens with patterns, integrations — confirmed by <who, when> / pending.

## 15. Next step
<"Waiting for answers to Q-01…Q-05" / "Ready to start Phase 1 on your go-ahead">

## Delivery trace and tested baseline

- Source revision/locator; requirement, story and criterion IDs:
- Target app/module version, environment, role, locale and data-provider mode:
- Expected versus observed result and evidence reference (including test time):
- Evidence stage: prepared / model validated / merged / published / runtime verified:
- Changed source/contracts since last test; affected checks to rerun:
- Outstanding dependent work, owner and next action; scope decisions:
