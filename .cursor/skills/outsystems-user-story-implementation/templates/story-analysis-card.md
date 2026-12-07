# Story Analysis Card — <US-ID> <title>

> Phase 1 artifact. Fill every section; write `Not stated` or `TBC (Q-nn)` instead of guessing. Rule IDs: `references/review-checklist.md`.
> **No real personal data** in this file: replace names, IDs, phones and e-mails with placeholders (RQA-18).

## 0. Intake
| Item | Value |
|---|---|
| Sources (with version/date) | story <link/ID>, BRD §…, prototype …, siblings …, user messages … |
| Missing sources referenced | … |
| Upstream analysis | BRD register IDs / outsystems-brd-analysis log entries reused (or "none") |
| Priority | Must / Should / Could / Won't (or project scale) |
| Business process step | <process> → step <n>; previous step …; next step … |
| Change type | New feature / Enhancement of existing screen / Behaviour change / Integration / Data |
| Entry point (as-is) | <module>.<screen> (<URL>), block …, action … |
| Scope sentence | Add … to …; new screens only for …; no change to … |
| What must keep working | … |
| Platform | O11 <version> / ODC · app … · modules: _CS … _BL … _CW … _Front_End … _IS … |
| Reference layout / theme | "same as screen …" |
| Locales | en-US, ar-AE (RTL) |
| Shared modules (approval needed) | … |
| Test users per role | role → user (provided by …) |

## 1. Objective (RQA-05)
- **Story**: As a <actor>, I want <capability>, so that <outcome>.
- **In my words**: …
- **Success looks like**: …

## 2. Actors and roles (RQA-06)
| Actor | Platform role / group | Person or group assignment | Can | Cannot |
|---|---|---|---|---|

## 3. Preconditions and trigger
- Preconditions: …
- Trigger: …

## 4. Flows (RQA-07)
**Basic flow**
1. …
**Alternative flows**
- A1 (at step n): …
**Exception flows**
- E1: … → system behaviour …
**Cancel / Back / timeout / double submit**: …

## 5. Business rules and examples (RQA-08, RQA-17)
| ID | Rule (testable; EARS where it helps: When / While / If…then / Where) | Kind | Enforced where | Example that satisfies | Example that breaks | Source |
|---|---|---|---|---|---|---|
| BR-01 | | authorization / state / validation / calculation / assignment / visibility / timing | BL `<Action>` | | | |

## 6. Validation rules
| Field | Rule | Message EN | Message AR | Client | Server |
|---|---|---|---|---|---|

## 7. Statuses and transitions (RQA-09)
| Status EN | Status AR | Meaning | Visible to | Terminal |
|---|---|---|---|---|

| From → To | Action | Actor | Guard | Side effects | History text |
|---|---|---|---|---|---|

## 8. Data (RQA-10)
| Field / label | Source (entity.attribute / integration / computed / input) | Type | Mandatory | Editable by | Notes |
|---|---|---|---|---|---|
- Entities written: …
- Lookups and who maintains them: …
- Attachments (types, max size, AV, storage, who downloads): …
- Retention / soft delete: …

## 9. Integrations (RQA-11)
| System | Operation | Direction | Sync/async | Failure behaviour | Test env | Proven? |
|---|---|---|---|---|---|---|

## 10. Notifications and audit (RQA-12)
| ID | Trigger | Recipient | Channel | Text EN | Text AR |
|---|---|---|---|---|---|

| Trail entry | Actor | Fields | Shown where | Order |
|---|---|---|---|---|

## 11. UI and localization (RQA-13)
| Screen / block | New/existing | Elements (exact labels EN/AR) | Visible to | Prototype ref |
|---|---|---|---|---|
- Confirmations (title / text / buttons): …
- States (loading / empty / error): …
- RTL notes: …

## 12. NFRs (RQA-14)
Security · privacy/masking · volumes · response time · availability · accessibility · retention — value or "default: …".

## 13. Acceptance criteria (RQA-15)
Business language, one behaviour each, no IF/OR inside a scenario, fictional sample data (RQA-15).

| AC | Given | When | Then | Source (story / BRD ID) | Status | Test level |
|---|---|---|---|---|---|---|
| AC1 | | | | story | Given | component / api / ui / manual / nfr |
| AC-P1 | (proposed negative/role/language case) | | | agent | Proposed | |

## 14. Dependencies (RQA-16)
| Dependency | Owner | Needed by | Status |
|---|---|---|---|

## 15. Glossary terms used (RQV-08)
Terms from `glossary.md` used in this story; new terms added: …

## 16. Findings → clarification log
Q-ids raised from this card: …
