# Analysis process (Phases 0–3)

How to read, understand and clarify a user story before any design. Rule IDs refer to `references/review-checklist.md`.

## 1. Intake (Phase 0)

### 1.1 Source inventory (`RQA-01`)
List every source with its version/date. Typical set:

| Source | What it gives you | Watch for |
|---|---|---|
| Story text (Jira/DevOps/BRD section) | summary, flows, rules, ACs | edits after sprint start; comments that change scope |
| BRD / PRD | objectives, scope, glossary, roles matrix, notification catalog, NFRs | version mismatch with the story |
| Prototype / wireframe (HTML, Figma, image) | layout, labels, states | prototypes show the happy path only; labels may differ from the story |
| Sibling stories (same epic, other sectors) | hand-offs, shared statuses | different names for the same thing |
| Glossary / terminology table | exact business terms, both languages | terms used in the story but not defined |
| Notification catalog (`NTF-…`) | recipients, channels, texts | IDs cited in the story but missing in the catalog |
| Roles & permissions section | who may do what | roles named differently from platform roles |
| The user's own messages | decisions, corrections | these override documents (Precedence) |
| The running app and its modules | the as-is | behaviour that differs from what the BRD describes |

Referenced-but-missing items ("see BRD §5", "NTF-007", "prototype reference") go straight into the clarification log as Gaps.

### 1.2 The as-is (`RQA-02`)
Answer before anything else:
- **Type of change**: new feature · enhancement of an existing screen/flow · change of existing behaviour · data fix · integration.
- **Entry point**: the screen (and block, and action) where the user starts today, with its URL. Open it read-only.
- **What stays**: existing buttons, flows and data that must keep working (ask if the story implies replacement — `RLL-05`).
- **Scope sentence**: "Add `<what>` to `<existing screen>`; new screens only for `<these>`; no change to `<this>`." Say it back to the user when there is any doubt.

### 1.3 Platform context (`RQA-03`)
O11 or ODC (and Platform Server version when features depend on it) · the app and its modules by layer · theme and layout to reuse (name a reference screen: "same layout as screen X") · locales · existing roles and groups · shared/legacy modules that are owned by others · environments and test users per role.

## 2. Reading technique (Phase 1)

Read the story three times:
1. **Goal pass** — read only summary, description and ACs. Write the objective in your words (one sentence) and the "so that" outcome.
2. **Flow pass** — trace preconditions → trigger → each numbered step → end state. Draw the state changes. Note every branch word: *if, otherwise, when, unless, only, except, until*.
3. **Detail pass** — mark every noun (data), verb (action/transition), number (limit, duration, size, count), quoted label (button, status, message), and role. Each goes to a section of the card.

Then **read the ACs against the flows**: every flow step with an observable result should have an AC; every AC should map to a flow step. Mismatches are gaps.

## 3. Extraction checklists

### 3.1 Actors (`RQA-06`)
For each actor: business name · platform role/group · person vs group assignment · can view / can act · cannot do (segregation of duties: requester ≠ approver) · how a test user of that role is obtained. "The System" → which trigger (user action commit, timer, entity event, external status change) — design chooses the mechanism (`RQP-04`).

### 3.2 Flows (`RQA-07`)
Basic flow + for each step ask: *What if the user cancels? goes Back? double-clicks? the record changed meanwhile? the integration fails or times out? the user lacks permission? the record is in another state?* Each answer is an alternative/exception flow or a question.

### 3.3 Rules (`RQA-08`)
Write each as `BR-nn: <subject> <must/cannot> <condition>` — one rule per line, testable. Classify: authorization · state guard · data validation · calculation · assignment · visibility · timing/SLA. Validation rules get the field, rule, message EN/AR, and "client + server".

For rules and "the System" behaviour, the **EARS** templates remove most ambiguity (one trigger, one system, one response):

| Pattern | Template | Example |
|---|---|---|
| Ubiquitous | The <system> shall <response> | The system shall keep the request number unchanged on resubmission. |
| Event-driven | **When** <trigger>, the <system> shall <response> | When the Director approves a request, the system shall remove the applicant's block. |
| State-driven | **While** <state>, the <system> shall <response> | While a request is Pending Director Approval, the system shall keep the applicant blocked. |
| Unwanted behaviour | **If** <condition>, **then** the <system> shall <response> | If the SMS gateway does not answer within 10 s, then the system shall keep the request in "SMS failed" and allow resend. |
| Optional feature | **Where** <feature is present>, the <system> shall <response> | Where a template is attached, the system shall offer "Download template". |

Give every rule **examples** (`RQA-17`): at least one case that satisfies it and one that breaks it, with concrete values ("reason empty → blocked", "reason = 'Block applied in error' → accepted"). Examples become acceptance criteria and test data.

### 3.4 Statuses (`RQA-09`)
Build the table: `Status (EN/AR) | meaning | who sees it | entered by (action, actor) | leaves by (action, actor) | terminal?`. Then the transition list. Look for: statuses mentioned only in one AC, statuses that are really sub-states (assignment, picked), statuses seen by one audience only (`RLL-22`), and the status of related records (e.g. the applicant's block status vs the request status — two machines).

### 3.5 Data (`RQA-10`)
For each field shown or captured: label · source (entity.attribute, integration, computed, user input) · type/length · mandatory · editable by whom · bilingual? Unknown source = `TBC` (never a plausible guess — `RQC-05`). For lists: who maintains them (`RLL-03`). For files: types, size, antivirus, storage location, who can download.

### 3.6 Integrations (`RQA-11`)
System · operation · direction · trigger · sync/async · timeout expectation · failure behaviour the user sees · retry/compensation · test environment and test data · existing wrapper module to reuse.

### 3.7 Notifications, audit, logging (`RQA-12`)
Notification: ID · trigger · recipient (person/group/role) · channel (email, SMS, in-app, push) · text per language with placeholders · sent after commit. Audit/trail: entry text per action · fields (who, what, when, comment, from/to status) · where displayed · ordering (newest first?). Technical logging: what, without secrets/personal data.

### 3.8 UI and localization (`RQA-13`)
Screens/blocks touched · new vs existing · exact labels for buttons, statuses, banners, confirmations (both languages) · empty/loading/error states · role-based visibility of each action · RTL · prototype element → screen element mapping.

### 3.9 NFRs (`RQA-14`)
If not stated, record the default you'll apply and ask only where it matters: authorization on server; personal data masking; expected volumes (rows per year, concurrent users); response time for list/search; file sizes; retention; accessibility (WCAG 2.2 AA target); availability of integrations; audit/compliance.

## 4. Story quality

### 4.1 INVEST check (`RQV-07`)
Independent · Negotiable · Valuable · Estimable · Small · Testable. If a story has two goals ("submit **and** approve"), several actors with separate journeys, or more than ~8 ACs across distinct flows, propose a split along actor or state boundaries.

### 4.2 Acceptance-criteria quality (`RQA-15`)
Good AC (official OutSystems "top-notch acceptance criteria" + Gherkin practice):
- **One behaviour per scenario**: Given (state + actor) / When (one action) / Then (observable results: status, message, data, notification); chain with *And*.
- **Business language, declarative**: say *what* happens, not which buttons are clicked or which widget is used — the scenario stays valid when the UI is refactored. Exact labels belong in the UI section of the card, not in every step.
- **No IF / OR inside a scenario**: a condition means a second scenario.
- **Realistic sample data** (fictional): "Given an applicant blocked on 2026-03-01 for 'Income above threshold'".
- **Functional and non-functional**: response time, volumes, accessibility or security criteria are ACs too when they matter.
- **Too many scenarios** (more than ~8 across different flows) → split the story (§4.4).

Weak signs and fixes:

| Weak sign | Fix |
|---|---|
| "should work correctly", "user-friendly", "fast" | ask for the observable result or the number |
| several Whens in one AC | split |
| Then without observable result | name status/message/record/notification |
| no negative AC for a mandatory field or a permission | propose: "Given … without reason, When submit, Then blocked with message …" |
| no role AC | propose: "Given I'm not <role>, When I open…, Then I don't see <action>" |
| localization stated but no language AC | propose the standard language AC |
| AC references an ID (NTF, BR) that isn't defined | gap |

| "If … then … otherwise …" or "… or …" in one scenario | one scenario per branch |
| "click", "button", "field", "page" in every step | describe the behaviour; keep labels in the UI section |

Proposed ACs are marked **Proposed** until the user confirms them.

### 4.4 Splitting oversize stories — SPIDR (`RQV-07`)
Split along one axis at a time, keeping each piece valuable and testable:
- **Spike** — a time-boxed investigation when the team can't estimate (e.g. "prove the identity-provider callback on dev").
- **Paths** — different routes through the flow (approve / reject / send back as separate stories).
- **Interfaces** — channel or UI variant (staff screen first, citizen mobile page next; plain list first, filters later).
- **Data** — a subset of data types or values first (PDF only, then images; one request type, then the others).
- **Rules** — relax a rule first, add it later (no duplicate check in story 1, duplicate check in story 2) — only when the business accepts the interim behaviour.

### 4.5 Requirement quality characteristics (ISO/IEC/IEEE 29148)
Check each requirement (rule, AC) for: **necessary** (removing it leaves a gap) · **appropriate** (right level of detail) · **unambiguous** (one reading; glossary terms) · **complete** · **singular** (one requirement, no "and/or") · **feasible** (on this platform and environment) · **verifiable** (a test can prove it) · **correct** · **conforming** (to the project's templates). Traceability to source is `RQV-01`.

### 4.3 Vague-word list
*etc., and/or, appropriate, relevant, as needed, if applicable, user-friendly, fast, quickly, easy, flexible, some, several, many, normally, usually, should (when "must" is meant), TBC, TBD, N/A without reason, similar to, same as before* — each needs a concrete replacement or a question. `scripts/check-story.mjs` flags them.

## 5. Clarification (Phase 3)

### 5.1 Severity
- **Blocker** — can't design or can't test without it (unknown status flow, unknown role, unknown source of a mandatory field, conflicting rules, unknown target of a side effect).
- **Major** — changes data model, permissions, integration or many screens (lookup maintained by whom, audit scope, notification recipients).
- **Minor** — cosmetic or easily changed later (label wording, column order, icon).

### 5.2 Writing questions (`RQC-02`)
Bad: "What should happen with returned requests?"
Good: "Q-07 (Major, US-13 AC3) — When a returned request is resubmitted after the Director reassigned it, does it go to (A) the reviewer who returned it, or (B) the current assignee? **Recommend B** — matches the reassignment rule in US-08. A needs a 'returned by' field."

### 5.3 Batching and question budget (`RQC-04`)
One message, grouped by topic (Flow · Data · Roles · Integrations · UI/Texts · Cross-cutting), Blockers first, each with a recommendation so the user can answer "agree with all recommendations except Q-4".
Studies of coding agents show that they tend to skip questions, and that **more questions don't help — actionable ones do**. So: ask every Blocker and Major that changes the design or the tests; don't ask what the code, the running app or the BRD already answers; turn Minors into recorded assumptions (`RQC-06`). Ambiguous terms are the most common miss — check each against the glossary (`RQV-08`).

### 5.4 Three amigos / Example Mapping
OutSystems recommends defining acceptance criteria together — business (PO/BA), development and testing ("three amigos") — during refinement, not during the sprint. When the agent works alone with a user, it plays developer and tester and the user is the business voice. Run it as **Example Mapping**, time-boxed (~30 minutes per story):
```
STORY  US-01 Request to remove a block
  RULE  BR-01 Reason is mandatory
     EXAMPLE  no reason → submit blocked, message beside the field
     EXAMPLE  reason "Block applied in error" → request created
  RULE  BR-02 One open request per applicant
     EXAMPLE  open request exists → "Request to Remove Block" hidden; direct call refused
  QUESTION  Q-03 Can a returned request be cancelled? (owner: PO)
```
Many rules or many questions → the story is too big or not ready. Every question gets an owner. Rules become `BR-nn`, examples become ACs and test data, questions go to the clarification log.

## 6. Cross-cutting checklist (ask once per story set)

1. Who maintains each list (reasons, types, statuses)? Bilingual labels? Deactivate vs delete?
2. Audit columns on new entities (created/modified by/on) and a business trail — which actions, which fields, where shown?
3. Delete = soft delete? Who may delete? Confirmation text?
4. Confirmation dialogs: which actions, exact title/text/buttons in both languages; existing confirmation component to reuse?
5. Loading, empty and error states for each data area; double-submit protection.
6. Languages and RTL; who provides translations; dates/numbers format.
7. Visibility per role: which statuses, buttons, menu entries, fields (masking?) each role sees.
8. Records already in flight when this goes live (migration, default status).
9. Reassignment, delegation, absence (force release) — who, with what permission.
10. Notifications: IDs, recipients, channels, texts, and what happens if sending fails (block the action or not?).
11. Attachments: allowed types, max size, antivirus, storage, who can download.
12. Layout/menu: which reference screen to copy; new menu entries or entry from an existing screen?
13. Environments and test users per role; test data that can be changed safely.
14. Per-environment configuration (URLs, recipients, limits) and who sets secret values.
