# Agent-ready requirements spec — <App name>

Use this when an AI generator or coding agent builds from the analysis (ODC Mentor from a requirement document, an OutSystems MCP agent, or any agent using the companion skills) (`BRM-12`). It is a pre-decomposed, entity-first version of the confirmed register — not the raw BRD.

Rules for this file:
- Only **confirmed** requirements; no open Blocker items (`BRC-02`).
- **No personal data**: fictional names and values only (`BRI-09`).
- Plain lists, not complex tables; no screenshots; no code.
- Precise wording; no "user-friendly", "intuitive", "fast" (`BRQ-02`, `BRQ-15`).

## 1. App overview (required)
<1–2 paragraphs: the business problem, the ultimate goal, the key users (personas), what is out of scope.>

## 2. General settings (optional)
- Theme: <theme name available in the tenant / existing app to match>
- Languages: <English, Arabic (RTL)>; default language: <…>
- Accessibility: WCAG 2.2 AA
- Platform: <O11 Reactive / ODC app>; existing apps to reuse: <…>

## 3. Data model (required)
```
Entity: Request
This entity is stored locally.
- Id: Identifier, primary key
- RequestNumber: Text (20), unique, generated as REQ-YYYY-NNNNN
- StatusId: Identifier, foreign key to RequestStatus (static)
- ApplicantId: Identifier, foreign key to Applicant (referenced from <app or connection>)
- Reason: Text (500), mandatory on submit
- CreatedOn: DateTime; CreatedBy: User Identifier
Relationships:
- An Applicant can have many Requests (one-to-many)
- A Request has many RequestHistory rows (one-to-many, delete: protect)
```
```
Static entity: RequestStatus
Purpose: lifecycle of a removal request
Records: PendingDirectorApproval, ReturnedForInformation, Approved, Rejected
Labels: Pending Director approval | <label in language 2>; …
```

## 4. Roles and permissions (required)
```
Role: SectionHead
- Request: Edit access — only requests they created (row rule: CreatedBy = current user)
- Applicant: View access
Role: Director
- Request: Edit access — only requests in PendingDirectorApproval
```

## 5. State flows
```
Request: PendingDirectorApproval --Approve (Director)--> Approved   [applicant becomes EligibleToReapply; history; notify requester]
Request: PendingDirectorApproval --Reject (Director, comment required)--> Rejected
Request: PendingDirectorApproval --Send back (Director, comment required)--> ReturnedForInformation
Request: ReturnedForInformation --Resubmit (SectionHead)--> PendingDirectorApproval
```

## 6. Main features and screens (required)
- Requests list (table): columns …; filters …; visible to SectionHead (own) and Director (all pending)
- Request detail (master-detail): history timeline; actions Approve / Reject / Send back for the Director only
- Dashboard: Pending requests as a counter; Requests by status as a donut chart

## 7. Business rules and validations
- BR-01: A request cannot be submitted without a reason. Message: "Select a reason." | <language 2>
- BR-02: …

## 8. External integrations (optional)
- <System>: direction, sync or live, data, failure behaviour. (ODC: the Data Fabric connection must exist before generation.)

## 9. Non-functional requirements
- Performance, audit, retention, notifications, languages — each with a measurable target.

## 10. After generation — review checks
Entities, types and cardinality · static records · roles and row rules · screen patterns · aggregates return the intended data · rules incl. edge cases and exceptions · workflow routing. Verify every change was really applied.
