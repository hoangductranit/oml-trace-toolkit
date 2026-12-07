# From story to design and tasks (Phase 4)

How story elements become OutSystems elements, tasks and a traceability matrix. Module placement and dependency rules come from the architecture skill; naming from the backend and frontend skills.

## 1. Mapping table

| Story element | OutSystems element (layer) | Companion rules |
|---|---|---|
| Business object ("request", "template") | Entity in `_CS` (Public, Expose Read-Only) + `<Entity>_CreateOrUpdate` wrapper; audit columns; `IsDeleted` if soft delete | `BDA-01`, `BDA-02`, `BDA-06` |
| File content | 1-to-1 `<Entity>Content` entity or external storage reference; never on the main entity | `PERF-06` |
| List users maintain (reasons, types) | Normal entity with `LabelEN/LabelAR`, `IsActive`, `SortOrder` (`_CS`) + admin use cases (`_BL`) | `RLL-03` |
| Fixed list only developers change | Static Entity (`_CS`) | — |
| Status | Status entity/static + transition table; status attribute on the object | `BLG-05` |
| Business rule / validation | `<Concept>_Validate<What>` in `_BL`; mirrored on the client for UX only | `BLG-04`, `VAL-02`, `VAL-03` |
| User action ("approve", "submit") | Public use-case action `<Concept>_<Verb>` in `_BL` → private `_Logic` | `BLG-01`, `BLG-03` |
| Actor / permission | Role(s) in `_BL`; server check in each use case; `Can*` flags; screen roles | `SEC-01`, `FSC-03`, `SEC-07` |
| "As the System" step | Synchronous step in the use case, Timer in `_Sync`, Light BPT/BPT, CMF, outbox | `PDS-01`, `BAS-05` |
| Integration | `<Concept>_IS` wrapper; normalized Structures and exceptions | `BIN-01`, `INT-02` |
| Notification | Template + send after commit (outbox or post-commit) via `_IS` | `BTX-06`, `BIN-08` |
| Audit trail | `<Entity>History` written in the same transaction; history block | `BLG-05`, `AUD-01` |
| DTO shown on a screen | Structure in `_BL` (`<Concept>Detail`, `<Concept>Summary`) | `BSC-10` |
| Page section (business part) | Block in `_CW` with parameters and events; data action → one BL call | `UI-01`, `FET-04` |
| Screen | Screen in `_Front_End` on the shared layout, custom roles, title | `LAY-01`, `UI-06` |
| Menu entry | Layout menu item filtered by role | `FSC-07` |
| Labels, statuses, messages | Translatable texts; data labels translated from the server | `LOC-01`, `LOC-02`, `TXT-01` |
| Confirmation | Confirmation pattern/component stating the consequence | `FDB-04` |
| Config value (limits, URLs) | Site property (read-only at runtime) or config entity; secrets `Is Secret` | `BCF-02`, `SEC-03` |

## 2. State machine first (`RQP-03`)
Before entities or screens, write for the whole story set:
```
Status          | Visible to         | Terminal
Draft           | Owner              | no
PendingApproval | Owner, Approvers   | no
Returned        | Owner, Approvers   | no
Approved        | all                | yes
Rejected        | all                | yes

From → To                    | Action (BL)          | Actor          | Guard                       | Side effects                         | History code
Draft → PendingApproval      | Request_Submit       | Owner          | valid, no open duplicate    | number, assign group, NTF-001        | Submitted
PendingApproval → Approved   | Request_Approve      | Holder approver| holder = me, not owner      | call existing <UnblockAction>, NTF-3 | Approved
PendingApproval → Returned   | Request_SendBack     | Holder approver| comment required            | NTF-002 to owner                     | SentBack
Returned → PendingApproval   | Request_Resubmit     | Owner          | valid                       | back to current assignee             | Resubmitted
```
Every AC that mentions a status must be explainable from this table. Two stories that describe the same transition differently are a Conflict (`RQV-02`).

## 3. Impact analysis (`RQP-05`)
List: modules changed (new vs existing), elements changed in existing modules, consumers that need refresh/republish, data migration, roles to create/assign, configuration per environment, deployment order (CS / IS / BL / CW / Front_End (ordered by dependencies); shared modules first). Record which existing/shared modules are covered by the request; obtain authorization only for missing or expanded scope.

## 4. Task breakdown (`RQP-06`)
Task = one element or one cohesive change, testable on its own. Template row:
`T-nn | Layer | Module | Element(s) | Story/AC | Depends on | Done check`
Example:
```
T-01 | CS  | Feature_CS  | Entity Request + CreateOrUpdate, indexes        | US-01 AC3        | —         | read back; TrueChange clean
T-02 | CS  | Feature_CS  | Entity RequestHistory + wrapper                 | US-01 AC4        | T-01      | read back
T-05 | BL  | Feature_BL  | Request_Submit + _ValidateSubmit + _Logic       | US-01 AC2, AC3   | T-01..04  | unit run: valid, missing reason, no role
T-09 | CW  | Feature_CW  | RequestForm block (events Submitted/Cancelled)  | US-01 AC1, AC2   | T-05      | renders; inline validation
T-12 | FE  | Feature_FE  | Screen RequestRemoveBlock(SubjectId)            | US-01 AC1        | T-09      | opens from entry point; role check
T-14 | X   | Legacy_CW   | Drop RowAction block into list (manual steps)   | US-01 AC1        | T-11      | button per state; legacy actions unchanged
```
Order by the actual dependency graph: contract/data/integration producers before their consumers, then wiring, configuration and translations as required.

## 5. Traceability matrix (`RQP-07`, `RQP-11`)
Keep it as JSON (`templates/traceability.json`) so `scripts/check-traceability.mjs` can check it; a Markdown table in the plan is the human view. Each test carries its level (component, api, ui, manual, nfr) and whether it is automated.
```
AC          | Tasks        | Elements                                   | Tests (level)                 | Result
US-01 AC2   | T-05, T-09   | Request_ValidateSubmit; RequestForm        | TC-03 (component, auto), TC-04 (ui) | Pass (2026-11-19, screenshot 3)
```

## 6. Estimation (`RQP-09`)
Estimate per task group (data, logic, integration, UI, tests) with a confidence. Raise the estimate for: open Major questions, legacy/shared module changes, untested integrations, translations, multiple roles to test, migration. State what would make it smaller.

## 7. Plan presentation (`RQP-08`)
First message: scope sentence, 5–10 short steps, the questions still open, what you need from the user (dependencies, approvals, test users), and any authorization still missing. If implementation is already authorized, proceed with the stated plan. Details go in the plan file.
