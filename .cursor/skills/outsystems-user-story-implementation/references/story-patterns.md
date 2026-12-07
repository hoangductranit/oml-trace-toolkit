# OutSystems story patterns

Recurring story shapes from real projects, with the questions to ask, the design they map to and the tests they need. Use a pattern as a starting point; the story and the user's answers decide. Layer names follow the house chain `Front_End → CW → BL → CS` (+ `_IS`, `_Sync`).

Contents: P1 Submit a request · P2 Maker-checker approval with send back · P3 Group queue (pick, release, force release) · P4 System hold and auto-forward · P5 List with status tabs and filters · P6 Lookup/config administration · P7 Audit trail / history · P8 Notification · P9 External user via secure link (identity + upload) · P10 Enhance an existing screen · P11 Informational banner in another module · P12 Role-permission configuration.

---

## P1 — Submit a request (draft → submitted)
*"As a Case Manager, I want to create and submit a request so that it is reviewed."*

**Ask**: draft allowed? who can edit/cancel a draft? mandatory fields and messages? attachments (types, size, AV)? request number format? duplicates (one open request per subject)? what is checked at submit vs save? assignment target (person, group, rule)?
**Design**
- CS: `<Req>` (Number, SubjectId, StatusId, ReasonId, Justification, Created/Updated By/On, IsDeleted), `<Req>Attachment` (+ `<Req>AttachmentContent` or blob reference), `<Req>History`, `Sequence` for numbers (`BLL-14`), unique index for "one open per subject".
- BL: `<Req>_SaveDraft`, `<Req>_Submit` (authorize → `<Req>_ValidateSubmit` → `_Logic`: number, status, assignment, history, then notification after commit), `<Req>_Cancel`; `ActionResult` with field errors.
- CW: `<Req>Form` block (working-copy Structure, `Validate<Form>`), `<Req>Attachments` block; events `Submitted`, `Cancelled`.
- Front_End: screen hosting the blocks; confirmation before submit; Button Loading.
**Test**: mandatory-field AC (client + server), double submit, duplicate open request, attachment wrong type/oversize/infected, another user's draft, number uniqueness, history row, notification.

## P2 — Maker-checker approval with send back and resubmit
*"As a Director, I want to approve, reject or send back requests so that removal is controlled."*

**Ask**: comment mandatory for which decisions? who receives a sent-back request (owner? current assignee? after reassignment — `RLL-21`)? can a returned request be cancelled? resubmit keeps the number? approval side effects (call which existing action — `RLL-06`)? segregation of duties (maker ≠ checker)? one level or several? SLA/escalation?
**Design**
- Transition table: `Pending Approval → Approved | Rejected | Returned`, `Returned → Pending Approval (resubmit)`; each transition = one BL use case (`<Req>_Approve`, `_Reject`, `_SendBack`, `_Resubmit`) with state guard, role + ownership check, mandatory comment, history row, side effect, all in one transaction; notifications after commit (`BLG-05`, `BTX-01`, `BTX-06`).
- If tasks/inboxes, SLAs or escalation are needed → BPT or CMF skill (`PDS-01`).
- CW: `<Req>Decision` block shown only when `CanDecide` (server-computed); comment required per decision; `<Req>Details`, `<Req>History` blocks read-only.
**Test**: each decision with and without comment; wrong state (decide twice, decide a returned one); non-decider sees no panel and gets refused by the server; maker tries to approve own request; resubmit returns to the right person; side effect executed exactly once; history complete and ordered.

## P3 — Group queue: pick, release, force release
*"As an Application Section Head, I want to pick a request so that only one person decides."*

**Ask**: tabs/filters (All / Unassigned / Mine)? who can force-release (permission name)? reason mandatory? notification on force release? does picking change status or only holder?
**Design**: holder is an attribute (`HeldBy`, `HeldOn`), not a status; pick = conditional update "where HeldBy is null" or `Get<Req>ForUpdate` so the first pick wins (`BTX-04`); `Can*` flags from holder + role; history rows "Picked", "Released", "Force-released (reason, previous holder)".
**Test**: two users pick at the same time (one wins, the other sees read-only with holder name); release; force release without permission (refused) and with reason; decision buttons only for holder.

## P4 — System hold and auto-forward on an external status change
*"As the System, I want to hold a request while the household has an open case in a hold status, and forward it when that status changes."*

**Ask**: which statuses hold? which event signals the change (entity update, integration callback, nightly check)? latency acceptable? what if reading the status fails? who sees "Pending" (`RLL-22`)? expiry?
**Design**: decision at the commit of the triggering action (synchronous check) + a mechanism for the later change: **Light BPT / entity event** when the status lives in your entities, **timer with checkpoint** when polling another system, **outbox** for outgoing effects (`RQP-04`, `BAS-05`). Idempotent forward action (`BTX-05`); history rows for hold and forward; visibility rule in the list query (server).
**Test**: hold vs no-hold statuses; status change forwards exactly once; failure leaves it pending and logs; hidden from the queue that must not see it.

## P5 — List with status tabs, counts, search and filters
**Ask**: tabs and which statuses each covers per role; counts include what? columns and sources; filters (exact or partial match?); default sort; page size; who sees which rows (sector, owner, group)?
**Design**: one BL `<Req>_Search(Filter, Paging)` returning a page + total + tab counts in one call; row-level filter on the server from `GetUserId()` (`FSC-04`, `SEC-09`); no `Users` in screen aggregates; indexes on filter columns (`BDA-07`). CW: `<Req>List` block with filter state, paging, loading/empty/error (`FET-03`, `FET-05`, `LST-01`…`LST-04`).
**Test**: each role sees only its rows/tabs; counts match the list; filters; paging; empty vs no-results; Back keeps filters (`NAV-03`).

## P6 — Lookup / configuration administration
*"As an admin, I want to add, edit and deactivate removal reasons (Arabic and English)."*

**Ask**: who maintains it (role)? deactivate vs delete (in use?)? ordering? inline table edit or form? uniqueness? confirmation texts?
**Design**: normal entity with `LabelEN`, `LabelAR`, `IsActive`, `SortOrder`, audit columns (`RLL-03`); BL `Save`/`Deactivate` with role check and uniqueness; consumers read active rows, history keeps the id; admin screen role-protected and in the menu only for that role (`FSC-07`).
**Test**: add/edit/deactivate; duplicate name; in-use record can't be hard-deleted; non-admin refused; both languages displayed per locale.

## P7 — Audit trail / history
**Ask**: which actions create entries; entry texts (both languages); fields (who, when, comment, from/to status, attachments); ordering; who can see; retention.
**Design**: `<Req>History` (RequestId, ActionCode, ActionBy, ActionOn, Comment, FromStatusId, ToStatusId) written in the same transaction as the change (`BLG-05`); action codes as a lookup with labels; `<Req>History` block ordered by `ActionOn desc` in the aggregate (`RLL-19`). Technical audit via the architecture skill's audit pattern (`AUD-01`).
**Test**: every action writes exactly one entry; failed action writes none; ordering; labels per language.

## P8 — Notification (email / SMS / in-app)
**Ask**: ID, trigger, recipients (person, group members, role), channel, text per language with placeholders, link target, failure behaviour (block the action or not), test-recipient override in non-production.
**Design**: BL builds the message from a template; sending after commit via outbox + timer or a post-commit call; `_IS` wrapper for the gateway with timeouts; status per message (Pending, Sent, Failed, attempts) (`BIN-08`, `BAS-02`); no tokens or personal data in logs (`RLL-23`).
**Test**: real delivery in the target environment (`RQI-05`); failure path; language; recipient resolution for groups; no duplicate on retry.

## P9 — External user via secure link (identity check + upload)
*"As an individual, I want to open the SMS link, log in with the national digital identity and upload the requested file."*

**Ask**: link validity; one-time or reusable; identity provider and the attribute to match (e.g. national ID); what the page shows before login (nothing!); allowed file types/size; antivirus; template download; what happens on mismatch, expiry, cancellation; retry upload.
**Design**: random unguessable token (no ids in URL), expiry, status machine (Sent → Authenticated → Scanning → Uploaded/Rejected/Expired/Cancelled); anonymous screens re-validate every input (`SEC-08`); identity matched on the server; real file-type check (magic bytes) + AV scan before storing (`SEC-04`); quarantine; session token after login; existing IdP config reused, secrets entered by the user (`RQI-08`).
**Test**: invalid/expired/cancelled link; identity mismatch; wrong type disguised by extension; infected test file (EICAR); oversize; clean upload; download only by the authorized person.

## P10 — Enhance an existing screen (entry point in a legacy module)
*"Add a 'Request to Remove Block' button to the existing list; it opens the new screens."*

**Ask**: exact placement (per prototype); keep the old button (`RLL-05`)? button label changes by state? which roles see it? where do users return after the action, and do they have access there (`RLL-13`)?
**Design**: put the new logic in your own modules; expose a small CW block (e.g. `<Feature>RowAction(SubjectId)`) that computes state and permissions on the server and navigates; the legacy module only hosts the block (minimal change, explicit approval) (`RQP-05`). If the tool can't edit the legacy module, deliver drop-in steps (`RQI-09`).
**Test**: legacy behaviour unchanged (regression); each state shows the right button; roles; navigation back.

## P11 — Informational banner in another module's screen
*"As an Assessor, I want to see a notice that the applicant was removed from the block list, with the requester's name."*

**Ask**: matching rule (same applicant across applications — by which key?); message text both languages with placeholders; informational only (never blocks); when it stops showing.
**Design**: BL `Get<Notice>(SubjectId)` returns `ShouldShow` + texts (translated server-side); CW block renders nothing when not applicable; placed in the host screen with minimal change.
**Test**: shown after approval only; correct name; not shown otherwise; doesn't block the flow; both languages.

## P12 — Role-permission configuration
*"Configure which role can submit and which can decide."*

**Ask**: granularity (per action, per sector)? default when unconfigured (deny!)? who administers? does it replace platform roles or complement them?
**Design**: config entity (RoleId, CanSubmit, CanDecide, IsActive); BL `<Feature>_CheckPermission(Action)` using `GetUserId()` × user roles/groups × config; deny by default; `Can*` flags to the UI; config screen role-protected.
**Test**: unconfigured user denied; each permission alone; removing a role takes effect; UI hides and server refuses.
