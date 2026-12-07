# Acceptance report — <story set>

> Phase 7 artifact (RQT-07, RQD-01…05). Gate C passes only when accepted scope is verified and required work/DoD are complete. Fail, Blocked and Not tested remain unfinished; a report can be complete with Gate C false.

**Gate C status**: PASSED / NOT PASSED — <one line why>
**Date** · **Environment** · **Published versions**

## 1. Summary
Stories: … · Scope sentence: … · Overall: n of m ACs Pass.

## 2. Acceptance-criteria matrix
| Story | AC | Status | Test cases | Evidence | Notes / owner |
|---|---|---|---|---|---|
| US-01 | AC1 | Pass | TC-01 | screenshot 1, query 1 | |
| US-01 | AC3 | Blocked | TC-05 | — | waiting for <manual step>, owner <user> |

`node scripts/check-traceability.mjs traceability.json --phase accept` → <result>

## 2a. Definition of Done (RQD-06, RQD-07)
| # | Item | Status / evidence |
|---|---|---|
| D1 | All tasks done; traceability complete | |
| D2 | Every AC Pass with evidence (or accepted exception) | |
| D3 | Planned automated tests pass; impacted tests updated; no regression | |
| D4 | Negative, journey, data and language tests done | |
| D5 | No new Code Quality (formerly AI Mentor Studio) findings; no unexplained warnings; published without broken references | |
| D6 | Usability / performance per NFRs | |
| D7 | Configuration and deployment notes updated | |
| D8 | Demonstrated to PO / business; feedback | |
| D9 | Peer review done | |

## 3. What was built
| Layer | Module | New / changed elements |
|---|---|---|
Changes to existing/shared modules (with approval reference): …
Changes made by the AI agent (from the MCP host session log; merged via Compare and Merge / auto): …

## 4. Defects
| D | Summary | Fix | Status |
|---|---|---|---|

## 5. Decisions and deviations (RQD-04)
| ID | Decision | Approved by | Date |
|---|---|---|---|

## 6. Open items
| Item | Type (question / blocked / follow-up) | Owner | Next step |
|---|---|---|---|

## 7. Manual steps for you (RQD-02)
1. Publish in this order: …
2. Add dependency … in … (element …), then publish ….
3. Translations: enter the strings in the table below (EN → AR).
4. Secret values to enter: … (where).
5. Roles to assign: … to ….
6. Configuration per environment: … (dev value / test / prod).
7. Before go-live clear: test-recipient override …, dev URLs ….

## 8. Test data created (RQD-03)
| Record | Where | Clean up? |
|---|---|---|

## 9. Follow-up story candidates (RQD-05)
- …

## Delivery trace and tested baseline

- Source revision/locator; requirement, story and criterion IDs:
- Target app/module version, environment, role, locale and data-provider mode:
- Expected versus observed result and evidence reference (including test time):
- Evidence stage: prepared / model validated / merged / published / runtime verified:
- Changed source/contracts since last test; affected checks to rerun:
- Outstanding dependent work, owner and next action; scope decisions:
