# Extraction catalog: what to pull out of a BRD and how to spot it

One section per register type. Each gives what to capture, where it hides in typical enterprise BRDs, and the questions to raise when it is missing. IDs: use the project's scheme if it has one; otherwise the prefixes below with two digits (`FR-07`). Always keep the source ID (`US-04`, `AC03`) in a separate column (`BRT-02`).

## Typical BRD shapes
- **Narrative BRD**: objective, scope, numbered sections, field lists, "the system shall/should…" sentences, a rules section at the end.
- **Story-card BRD**: per story a table with Summary, Actors, Preconditions, Trigger, Basic Flow, Alternate Flow, Business Rules, Validation Rules, Exception Handling, SMS & Email content, Logging, Translation, Acceptance Criteria; then roles and permissions, notification catalogue, glossary, revision history and sign-off.
- **Backlog items** (Jira, Azure DevOps): summary, description, criteria; often a newer wording of a BRD story.
- **Prototype or wireframe**: screens, fields, labels, sample data. Binding for layout only if someone says so.
- **Informal**: emails, chat, a pasted message in another language. Treat as lowest precedence until confirmed.

The card fields map directly to register types: Business Rules → `BR`, Validation Rules → `BR` (validation), Exception Handling → `UC` exception flow + `BRQ-08`, SMS & Email → `NTF`, Logging → `AUD`, Translation → `MSG`, Acceptance Criteria → `AC`.

## OBJ — Business objectives (`BRX-01`)
- Capture: outcome, measure, owner. Use the goals funnel (`references/delivery-and-discovery.md` §3): ultimate goal in 1–2 sentences, then success criteria as KPI baseline → target, by when, measured how. "Reduce manual follow-up of held requests to zero", "management understands a case within seconds".
- Hides in: introduction, "Business Objective", "so that…" clauses.
- Ask when missing: "How will we know this worked? Which measure, which target?"

## FR — Functional requirements (`BRX-02`)
- Capture one behaviour per row: actor, trigger, behaviour, outcome. Split "The system shall validate the ID and show the profile and log the search" into three.
- Hides in: "shall", "must", "will", numbered flow steps, field lists ("Display: …" = a read requirement per field group), button lists, tabs.
- Field lists: one FR per group ("Show the contact card with: …") plus DATA rows per field.

## NFR — Non-functional requirements (`BRX-03`)
Check every category, even if the BRD is silent (silence = question for the important ones):
| Category | Measurable form |
|---|---|
| Performance | "first summary ≤ 5 s at p95 with N concurrent users" |
| Volume and growth | records per year, concurrent users, file sizes |
| Availability and degradation | "if source X is down, the rest of the page still loads" |
| Security and privacy | roles, masking, sensitive sections, export control |
| Audit and retention | which events, how long kept, who reads them |
| Accessibility | WCAG 2.2 AA (house default) |
| Localization | languages, RTL, date/number formats, translated statuses |
| Usability | number of clicks, defaults, progressive loading |
| Compatibility | browsers, mobile, offline |
| Operability | monitoring, kill switches, configuration owners |

## BR — Business rules (`BRX-04`)
Classify each rule:
| Kind | Example | Usually maps to |
|---|---|---|
| Validation | "reason is mandatory", "only PDF and images" | client + server validation (`VAL-03`) |
| Calculation | "net benefit = total − deductions" | BL function or action |
| Eligibility / decision | "approve only if…" | BL decision logic, tested |
| State constraint | "rejected is final", "applicant remains blocked while pending" | transition table (`BLG-05`) |
| Authorization | "only the picker decides", "QC sees read-only" | server checks (`BSC-01`) |
| Timing / SLA | "no expiry", "forward when the other case's status changes" | timer, event, SLA (`BAS-01`, `PHA-*`) |
| Configuration | "thresholds from configurable rules" | config entity (`BCF-03`) |
Keep the **exact condition** and any literal values. A literal value raises `BRQ-09`.

## WF / ST — Workflows and statuses (`BRX-05`)
Build a transition table per record type:
| From | Action / event | Actor | Guard | To | Side effects |
|---|---|---|---|---|---|
| Pending Director Approval | Approve | Director | holds the request | Approved | applicant status changes; history; notification |
Rules:
- **One table per record type.** A status table that lists both the request's statuses and the applicant's statuses is two state machines (`BRQ-04`, `BRL-08`).
- Separate **business status** (stored, shown) from **process state** (who holds it, queue position).
- Every state: how do we leave it? Every transition: who or what triggers it? Look for cancel, withdraw, expiry, timeout, re-open, reassign, send back and resubmit (`BRQ-07`).
- Automatic transitions ("when the other case's status changes") need a trigger mechanism and a failure behaviour (`BRX-10`).

## ROLE — Roles and permissions (`BRX-06`)
Matrix: capability × role with ✔ / ✖ / conditional and the condition. Conditions to look for: state ("only while pending"), ownership ("the creator"), holder ("picker only"), group ("assigned to the group, not a person"), organization ("direct section head"), data sensitivity ("health section only for authorized roles"). Note segregation of duties (creator ≠ approver). "Role TBC" is a question (`BRQ-12`).

## UC — Use cases (`BRX-07`)
Actor (primary, secondary), preconditions, trigger, basic flow (numbered), alternate flows, exception flows, postconditions. If the BRD gives only a happy path, the missing alternate and exception flows are findings (`BRQ-08`).

## DATA — Data requirements (`BRX-08`)
Data dictionary row (entity-first: entities, then relationships with **cardinality**, then everything else): entity / concept, local or referenced, attribute, type (Identifier, Text, Integer, Decimal, Currency, Boolean, Date, DateTime, Email, Phone, Binary, User), length, mandatory, format and validation, default, source of truth (own entity, existing entity, external system), sensitivity (personal, financial, health), history (current only / versioned), **grain** (per person vs per household, per application vs per version), volume, retention.
- Field lists in "Display:" sections are read requirements: each field needs a source. Unknown source → `NOT FOUND` + question, never an invented column (`BRL-11`).
- "Where available", "if applicable" on a field → `BRQ-14`.
- Mixed grain (individual vs household amounts) must be explicit (`BRL-12`).

## INT — Integrations (`BRX-09`)
System, purpose, direction, trigger, data in/out, sync (copy locally) or live call, frequency, SLA and timeout, failure behaviour shown to the user, authentication, owner, environment availability (dev/test/prod), test data. "Use the existing integration if available" means: verify it exists and works, and plan a spike if unknown (`BRM-05`).

## DEP — Dependencies (`BRX-10`)
On other BRDs ("see the other sector's BRD, story 10"), on modules not built yet, on other teams, on data migration, on decisions. For each: what is needed, by when, and the stub or mock if it isn't ready.

## NTF / MSG — Notifications and texts (`BRX-12`)
Notification catalogue: ID, name, trigger, channel (email, SMS, in-app), audience, to/cc, template ID, languages. Texts: every button, label, banner, status, validation message and confirmation, with each language. Placeholders in texts (`{name}`, `[Requester Name]`) are data requirements.

## RPT — Reports, dashboards, exports (`BRX-13`)
Measures and their formulas, dimensions and filters, grain, freshness ("last refresh"), drill-downs, access per role, export formats and who may export, audit of views and exports.

## AUD — Audit and logging (`BRX-14`)
Collect every "Logging" line: event, actor, fields (request #, old/new status, comment, page), viewers, retention. Sensitive **reads** (searches, section views, exports) are audit requirements too.

## AC — Acceptance criteria (`BRX-11`)
Keep the source numbering; normalize to Given/When/Then; link to the story. Flag duplicates (two `AC04`s in one document), criteria that test nothing observable, and stories with only happy-path criteria.

## STK — Stakeholders and decisions (`BRI-08`)
Sponsor, product owner (with decision authority), key users and SMEs per sector, IT architect, data owners, integration owners, security/privacy officer, QA. Hides in: sign-off tables, "approved by", RACI tables, "the Director decides". Ask when missing: "Who decides when two sectors disagree?" A missing decision-maker is a risk (`BRR-08`).

## PER — Personas and user groups (`BRX-16`)
Per role: how many users, how often, where and on what device, proficiency, languages, accessibility needs, needs as outcomes, what they are measured on. Hides in: actor lists, "management", "case managers", "citizens", volume statements. Personas feed NFRs (volume, devices, performance), UI patterns and story value. Use fictional names only (`BRI-09`).

## PRC — Business process (`BRX-17`)
End-to-end process with lanes per persona and system, steps, decisions and exits. Hides in: numbered flows spread across stories, "Step 1 / Step 2" sections, status tables, hand-offs between sectors. Build it even when the BRD has none: walking it reveals uncovered steps (hidden scope) and double coverage (conflicts). Tie every epic to a step.

## UI references (`BRX-15`)
Wireframe or prototype ID, existing screen to match, which elements are binding (layout, fields, labels, colours), and recommended UI changes written in the BRD ("rename X to Y") — these are requirements.
