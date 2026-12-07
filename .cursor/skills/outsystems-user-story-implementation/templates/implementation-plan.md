# Implementation plan — <story set>

> Phase 4 artifact (RQP-01…09). Show the **short steps** to the user first; build within the implementation authorization recorded at Gate B.

**Gate B status**: WAITING / APPROVED (date, by whom, any limits: "CS and BL only", "don't publish")

## 1. Scope sentence
Add … to …; new modules/screens …; no change to ….

## 2. Short steps (what the user sees first)
1. CS: …
2. BL: …
3. IS: …
4. CW: …
5. Front_End: …
6. Wire into existing screen …
7. Test as each role; report.
**Needed from you**: dependencies …, approval to change …, test users …, secret values ….

## 2a. Definition of Ready (RQC-08)
| # | Item | Status (yes / no / waived by …) |
|---|---|---|
| R1 | Story form (As a / I want / so that) | |
| R2 | INVEST; split if oversize (SPIDR) | |
| R3 | Prioritized | |
| R4 | Business-process step and neighbours known | |
| R5 | Business value clear | |
| R6 | Rules with examples | |
| R7 | Business objects in glossary terms | |
| R8 | GWT criteria, functional and non-functional | |
| R9 | Mock-up reviewed (if UI) | |
| R10 | Blocker/Major questions answered | |
| R11 | Test scenarios, levels and fictional test data | |
| R12 | Impacted existing tests/screens identified | |
| R13 | No blocking external dependency | |
| R14 | Estimated; fits one iteration | |

## 3. Design by layer (RQP-01, RQP-02)
| Layer | Module (new/existing) | Elements | Reused | Companion rules |
|---|---|---|---|---|
| CS | | | | BDA-01, BDA-02 |
| BL | | | | BLG-01, BLG-05, SEC-01 |
| IS | | | | BIN-01, BIN-02 |
| CW | | | | UI-01, FET-03 |
| Front_End | | | | LAY-01, SEC-07 |

## 4. State machine (RQP-03)
(status table + transition table — see `references/story-to-design.md` §2)

## 5. "System" steps (RQP-04)
| Step | Mechanism | Why |
|---|---|---|

## 6. Impact on existing / shared modules (RQP-05)
| Module | Owner | Change | Consumers affected | Approval |
|---|---|---|---|---|

## 7. Tasks (RQP-06)
| Task | Layer | Module | Element(s) | Story / AC | Depends on | Done check | Status |
|---|---|---|---|---|---|---|---|
| T-01 | CS | | | | — | | todo |

## 7a. Test strategy (RQP-11)
| AC / rule | Level (component / api / ui / manual / nfr) | Automated? (BDDFramework, script, no) | Test data (fictional; setup/teardown) | Mocks |
|---|---|---|---|---|

## 8. Traceability (RQP-07)
Maintained in `traceability.json`; checked with `node scripts/check-traceability.mjs traceability.json --phase plan`.

## 8a. Agent change control (RQI-12)
Platform: O11 / ODC · Write permissions: Compare and Merge (default) / other (why) · Environment: Development only · Publish by: user / agent with confirmation · Spec-pack folder: `docs/stories/<epic>/`

## 9. Configuration and manual steps (known now)
| Item | Per environment? | Who sets | Value / source |
|---|---|---|---|

## 10. Estimate and risks (RQP-09)
| Group | Estimate | Confidence | Risks / what would reduce it |
|---|---|---|---|
