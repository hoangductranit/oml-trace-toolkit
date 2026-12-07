> Synthetic worked example. Its IDs, results and evidence strings illustrate the format; they are not proof of a live deployment or test run.

# Walkthrough — Remove Block Approval (abridged)

How the skill's phases played out on `story.md`. Real project, anonymized; module prefix `RBA`.

## Phase 0 — Intake
- Sources: two stories, a 5-screen HTML prototype, the user's messages. Missing: the notification catalog (no notifications are named — asked in Q-06).
- **As-is**: enhancement. Entry point = existing list screen `AwaitingReapplicationList` (legacy Front_End) whose rows come from a block in a large legacy CW module; the row's "Remove Block" opens a side sheet that calls an existing BL action `Applicant_SetReapplyBlock`.
- **Scope sentence**: "Add a state-dependent row button to the existing list; new screens only for submit, director review, resubmit and the admin lookups; the old button stays."
- Platform: O11 Reactive; new modules `RBA_CS`, `RBA_BL`, `RBA_CW`, `RBA_Front_End`; layout copied from an existing screen the user named; locales en-US and ar-AE.

## Phase 1 — Card highlights
- Two state machines: the **request** (Pending Director Approval, Returned for More Information, Approved, Rejected) and the **applicant block** (Awaiting Reapplication → Eligible to Reapply only on Approve).
- BR-03 keeps the old button (the agent's first plan replaced it — `RLL-05`).
- Proposed ACs: US-02 AC-P1 "maker cannot approve own request" (segregation of duties) — the user declined it (same person never holds both roles), recorded as decision D-02.

## Phase 2–3 — Findings and questions (excerpt)
| ID | Type | Sev | Question | Recommendation | Answer |
|---|---|---|---|---|---|
| Q-01 | Ambiguity | Blocker | Rebuild the list in the new module, or add a button to the existing list? | Button on existing list | Button; "you understood it wrong" corrected the first plan (`RLL-01`) |
| Q-02 | Gap | Major | Reasons: static list or editable by the business? Languages? | Entity + admin screen, EN/AR | Entity + screen; statuses too (`RLL-03`) |
| Q-03 | Gap | Major | Where does the request status live? | New module | Shared request module, linked to the core request (`RLL-04`) |
| Q-04 | Gap | Major | Who may submit/decide — platform roles or configurable? | Configurable, deny by default | Config screen (pattern P12) |
| Q-05 | Gap | Major | Attachments storage? | Reuse existing blob storage pattern | Reuse |
| Q-06 | Gap | Minor | Notifications? | None in this release | None |

Gate A passed after the user answered Q-01…Q-05.

## Phase 4 — Plan (short steps shown first)
1. Shared CS: status entity + link attribute (approval given). 2. `RBA_CS`: request, history, attachment, reason, role-config entities + CRUD. 3. `RBA_BL`: structures, permission check, submit / approve / reject / send back / resubmit use cases (approve calls the existing unblock action — `RQI-06`), ensure-statuses action. 4. `RBA_CW`: blocks per page part + row-action block. 5. `RBA_Front_End`: four screens + admin screens on the copied layout. 6. Drop the row-action block into the legacy list (manual — the tool couldn't open that module, `RLL-17`). 7. Test as each role.

## Phase 5 — Build notes
- A "When Published" seeding timer never ran → replaced by an idempotent ensure action (`RLL-07`).
- References the user "added" were missing twice → verified before each step (`RLL-16`).
- History "newest first" used a list-sort node that didn't sort → aggregate sort; caught by AC4 test (`RLL-19`).

## Phase 6 — Verification (excerpt)
| TC | AC | Role | Result | Note |
|---|---|---|---|---|
| TC-01 | US-01 AC1 | Section Head | Pass | |
| TC-02 | US-01 AC2 | Section Head | Pass | inline message, nothing saved |
| TC-03 | US-01 AC3 | Section Head | Pass | RBR-2026-00001 created |
| TC-07 | US-02 AC3 | Director | Pass | comment required shown |
| TC-09 | journey | Section Head | **Fail → fixed** | redirect to the legacy list showed "Invalid permissions" (`RLL-13`) |
| TC-10 | US-02 AC5 | Section Head | **Fail → fixed** | decision panel visible to non-deciders (`RLL-14`) |
| TC-05 | US-02 AC1 | Director | Pass after approval | the user confirmed approving a test applicant first (`RQT-09`) |

## Phase 7 — Handover (excerpt)
Manual steps: publish order (shared CS → RBA_CS → RBA_BL → RBA_CW → RBA_Front_End → legacy CW → legacy Front_End); add dependency and drop the row-action block into the legacy list block with two parameter bindings; enter Arabic translations (string table attached); assign the submit/decide roles in the config screen; add the four missing removal reasons.
