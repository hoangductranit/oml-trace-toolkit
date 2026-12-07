# Test cases — <story set>

> Phase 6 artifact (RQT-01…09). Expected results come from the ACs and the analysis card, not from the build.

## Test run context (RQT-01)
| Item | Value |
|---|---|
| Environment / URL | |
| Modules and published versions/times | |
| Cache cleared | yes, <time> |
| Test users per role | role → user (signed in by the user) |
| Test data | records used; shared records changed (approved by …) |
| Non-production overrides | test recipient …, sandbox endpoint … |

## Cases
| TC | AC / rule | Type | Level | Automated | Role / user | Data (fictional) | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|---|---|---|---|
| TC-01 | US-01 AC1 | Happy | | | | | | | | Pass/Fail/Blocked/Not tested | |
| TC-02 | US-01 AC2 | Validation | | | | | | | | | |
| TC-03 | BR-03 | Role (no permission) | | | | | | not visible; server refuses | | | |
| TC-04 | — | Another user's record | | | | | | | | | |
| TC-05 | — | Wrong state | | | | | | | | | |
| TC-06 | — | Double submit | | | | | | | | | |
| TC-07 | — | Integration failure | | | | | | | | | |
| TC-08 | AC-lang | Language / RTL | | | | | | | | | |
| TC-09 | — | Journey: return to entry point | | | | | | | | | |

Types: Happy · Validation · Role · Ownership · State · Concurrency · Integration · Data effect · Language/RTL · Journey · Regression.

## Data checks after actions (RQT-05)
| After TC | Status | History rows | Audit columns | Notifications | Side effects | Logs clean |
|---|---|---|---|---|---|---|

## Defects (RQT-08)
| D | TC | Sev | Observed | Expected | Cause | Fix (element) | Re-test | Regression |
|---|---|---|---|---|---|---|---|---|
