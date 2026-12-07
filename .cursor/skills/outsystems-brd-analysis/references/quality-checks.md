# Quality checks: finding what is missing, vague, conflicting or risky

A requirement is good when it is **necessary, unambiguous, complete, singular, consistent, feasible, verifiable, traceable** and **correct** (ISO/IEC/IEEE 29148 and INCOSE characteristics). A requirement set is good when it is complete, consistent, feasible and comprehensible as a whole. Each check below has a rule ID, how to detect it, a real-style example (generalized) and the resolution.

Log every defect as a finding: `F-nn | rule | severity | quote | source | proposed resolution | question ID`.

## BRQ-01 Missing information (Blocker by default)
**Detect**: for each FR/UC ask the seven questions: *who* (actor), *when* (trigger), *what* (outcome), *with what data*, *what if it fails*, *who may*, *who is told*. Any blank is a gap.
**Examples**
- "The request is assigned to the Director" — which Director if there are several? What if none is configured?
- "Supporting documents, if applicable" — who uploads them, when, which types, size?
- "Applicable roles: supervisor (role TBC)".
**Resolve**: one question per gap; propose a default.

## BRQ-02 Vague terms
**Detect**: `scripts/scan-brd.mjs` flags words such as *appropriate, user-friendly, fast, quickly, easy, flexible, efficient, adequate, as needed, as appropriate, if applicable, where applicable, if available, where relevant, etc., and/or, some, various, normally, usually, prominent, clear, minimal*.
**Example**: "Show prominent but appropriately controlled indicators" → which roles see them, what "prominent" means on the layout.
**Resolve**: propose a precise rewording ("visible to roles X and Y as a red badge in the header") and confirm.

## BRQ-03 Conflicts (Blocker by default)
**Detect**: compare the same item across sections, sector BRDs, backlog items and the prototype: statuses, channels, roles, counts, field lists, button labels, rules.
**Examples**
- BRD: held requests show status "Pending"; backlog item: "Waiting for the open case".
- BRD: notification by email; backlog item: email and in-app.
- Section 4 says the request has no expiry; section 7 lists an "Expired" tab.
**Resolve**: quote both, name the sources, ask which wins; record the decision and update the losing source through the owner (`BRL-09`).

## BRQ-04 Terminology drift
**Detect**: the scanner reports status-like names that are near-duplicates; build the glossary and look for synonyms (request / application / case; holder / picker / assignee) and homonyms (one word for two things).
**Examples**
- A status table mixing the request's statuses (Pending Approval, Approved, Rejected) with the applicant's statuses (Awaiting Reapplication, Eligible to Reapply) (`BRL-08`).
- "Application" meaning both the business application (the case) and the software application.
**Resolve**: one term per concept in the glossary; split mixed tables into one state machine per record type; confirm.

## BRQ-05 Broken references and duplicate IDs
**Detect**: scanner (IDs referenced but never defined, duplicate criterion IDs inside a document, table numbers that skip); contents vs body.
**Examples**
- "Screen-level permissions are listed in the Permission List section" — no such section.
- Criteria AC04 "Audit trail" in one story and AC04 "Director approves" in the next, in one document.
- Notification `…-007` referenced from the other sector's BRD, which isn't provided.
**Resolve**: ask for the missing item; renumber only in your register (keep the source ID column).

## BRQ-06 Untestable
**Detect**: no criterion; criterion with no observable result ("the system works correctly"); unquantified NFR ("should load quickly").
**Resolve**: write a Given/When/Then with an observable outcome; ask for numbers.

## BRQ-07 Incomplete state model
**Detect**: from the transition table — states with no exit, transitions with no actor, unreachable states, no path for cancel, withdraw, expiry, timeout, re-open, reassignment, send back, resubmit; side effects (history, notification) missing on some transitions.
**Example**: "A pending request has no expiry" — then what if the blocking case is never closed? Who can see and act on stuck requests?
**Resolve**: complete the table and ask about each missing path.

## BRQ-08 Missing negative paths
**Detect**: the scanner warns when a story's criteria contain no negative wording; check per story: invalid input, missing permission, a record changed by someone else meanwhile, two users acting at once ("first pick wins"), double submit, integration down or slow, empty search result, stale external data, file rejected by antivirus, identity mismatch.
**Resolve**: add exception flows and negative criteria; this is where most production defects come from.

## BRQ-09 Hard-coded business values
**Detect**: scanner flags currency amounts, percentages and durations in rules ("deduct 2,500 a month but never below 800", "within 30 days").
**Resolve**: ask whether the value is configurable, who changes it, whether changes apply to in-flight records, and whether history must keep the value used. Default plan: config entity with a back office (`BCF-03`, `BRL-05`).

## BRQ-10 Platform and architecture risks
**Detect**: compare with the companion skills.
| Requirement smell | Risk | Standard alternative |
|---|---|---|
| A page shows data from many external systems live | slow page, one outage breaks it | sync into local tables, show "last synchronized" (`INT-05`, `BRL-11`) |
| Long processing on a button click | timeouts | timer or process with progress (`BAS-01`) |
| "Show all records" | unbounded lists | server paging, filters (`BLG-10`) |
| Two-step approval with queues, SLAs, reassignment | home-made workflow grows complex | BL transitions vs BPT vs CMF decision (`PAR-01`) |
| Export to Excel of sensitive data | data leak, audit gap | role-gated export, audited, columns limited |
| Per-row coloured status with dynamic CSS | tooling or pattern limits | static style classes mapped from status (style guide) |
| Anonymous page receiving files or personal data | attack surface | identity verification, validation, antivirus (`SEC-04`, `SEC-08`) |
**Resolve**: raise as a design question with the alternative.

## BRQ-11 Security and privacy gaps (Blocker by default)
**Detect**: personal, financial or health data; external users; exports; links sent by SMS or email; "any authorized user".
**Questions**: who may see each section; what is masked; which reads are audited; how long data is kept; does a link expire; is the identity of the external person checked against the request; who may download a template or a file.
**Resolve**: apply house defaults (server-side checks, masking, audit of sensitive reads) and confirm the specifics.

## BRQ-12 Placeholders
**Detect**: scanner — TBC, TBD, TBA, XXX, "???", "to be confirmed", "role TBC", empty sign-off rows, "[Message clipped]".
**Resolve**: each becomes a question; a placeholder inside a rule or role is usually a Blocker.

## BRQ-13 Priority and solution-in-requirement
**Detect**: scanner flags weak modality (*should, may, might, could, recommended, optional, nice to have, low priority, I recommend*). Also look for prescribed solutions ("create a table X with columns…", "use a popup") inside needs.
**Resolve**: ask for MoSCoW priority of each weak item; record prescriptions as design hints that the architecture may adapt, and say when you deviate.

## BRQ-14 Data availability
**Detect**: "if available", "where available", "if exists", historical data mentioned with no source, new fields on existing records, data from a system not yet integrated.
**Resolve**: confirm the source and its quality with the data owner; plan migration for existing records; mark unknown sources `NOT FOUND` and keep a mock behind a switch until resolved.

## BRQ-15 Language smells (ISO/IEC/IEEE 29148 requirement-language criteria)
**Detect**: the scanner reports each family with its own message; most are cheap to fix by rewriting with EARS (below).
| Smell | Examples | Why it hurts | Rewrite |
|---|---|---|---|
| Loophole | "as far as possible", "where possible", "if feasible", "to the extent" | anyone can claim compliance | state the condition, or drop the qualifier |
| Superlative | "best", "fastest", "most efficient", "optimal" | not verifiable | a target value |
| Comparative | "faster than today", "more secure", "better", "improved" | no baseline | baseline → target |
| Open-ended | "including but not limited to", "and so on", "among others", "support X" | scope is unbounded | the complete list, or the exact behaviour |
| Weak phrase (NASA ARM) | "be able to", "capable of", "effective", "as required", "easy to" | describes capability, not behaviour | "the system shall …" |
| Vague pronoun | "it shall…", "this must…", "they will…" at the start of a requirement | unclear referent | name the subject |
| Negative statement | "shall not", "must never" | untestable unless bounded | state what the system does instead, or bound it ("rejects with message X") |
**Resolve**: propose the rewrite in the finding; confirm it with the owner when meaning could change.

## BRQ-16 Compound requirements (INCOSE "singular")
**Detect**: scanner flags statements with more than one "shall"/"must". Also watch "and"/"or" joining two behaviours ("shall validate the ID and notify the owner").
**Resolve**: split into atomic requirements, each with its own ID, priority and criterion; keep the source reference on each.

## EARS: patterns for rewriting
| Pattern | Template | Example |
|---|---|---|
| Ubiquitous | The \<system\> shall \<response\>. | The system shall record every status change in the request history. |
| Event-driven | When \<trigger\>, the \<system\> shall \<response\>. | When the Director approves a request, the system shall set its status to Approved. |
| State-driven | While \<state\>, the \<system\> shall \<response\>. | While a request is Pending, the system shall keep the applicant blocked. |
| Unwanted behaviour | If \<unwanted condition\>, then the \<system\> shall \<response\>. | If the antivirus scan fails, then the system shall reject the file and show "The file could not be accepted." |
| Optional feature | Where \<feature is included\>, the \<system\> shall \<response\>. | Where a template is attached, the system shall show a Download Template action. |
Rules of thumb: zero or more preconditions, at most one trigger, one system, one or more responses; combine keywords for complex cases ("While …, when …, the system shall …"). Use EARS for the register statement; keep the BRD wording in the source column.

## Cross-document checks (multi-sector BRDs)
When several BRDs describe one flow (sector A creates, sector B approves):
- Hand-off points match: the status at which A hands over equals the status at which B picks up.
- Notifications referenced across documents exist in one of the catalogues.
- Roles named in one document exist in the other's matrix.
- The same screen is not specified twice with different fields.
