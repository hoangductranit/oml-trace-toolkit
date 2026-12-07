# Clarification and gates

The gate is the point of this skill: an agent that builds from an unclear requirement produces confident, wrong software that someone must later find and undo. Asking costs minutes; rework costs days.

## 1. Severity
| Severity | Meaning | Effect on the build |
|---|---|---|
| **Blocker** | Without the answer we can't build it correctly, or we'd build something unsafe (wrong starting point, unknown actor or rule, conflicting sources, unknown data source, security gap) | Affected stories are not Ready and are not built |
| **Major** | We can build, but a wrong guess means real rework (label sets, optional sections, notification channels, edge flows) | May proceed only with a logged assumption the user accepts |
| **Minor** | Wording, cosmetic, can be adjusted late | Proceed; collect for the next round |

Defaults: conflicts (`BRQ-03`), missing actor/trigger/outcome (`BRQ-01`), security gaps (`BRQ-11`) and unknown starting point for an enhancement (`BRI-03`) are Blockers.

## 2. Writing a good question (`BRC-03`)
A good question can be answered in one line, by the right person, without re-reading the BRD.

```
Q-07 [Blocker] [Owner: Applications Director] [Affects: ST-04, ST-05]
Source: BRD §4 US-05 "Applications supervisor (role TBC)"; Permissions table "Role TBC".
Question: Who can force-release a request picked by another member?
Options:
  A) Any member of the Application Section Head group     – no new role
  B) A new "Applications Supervisor" role (recommended)   – one role to create and assign
  C) Only the Director                                    – uses an existing role
Impact: decides a role, a permission check and the notification audience (NTF-…-004).
Default if no answer by <date>: none — the story stays out of the sprint.
```
Rules: quote the source; offer options; recommend one with the reason; state the impact; never ask "please clarify section 4".

**Bad** → **good**
- "What about errors?" → "If the SMS gateway rejects the message, should the request stay 'Sent' with a retry, or go to 'Failed' with a resend button?"
- "Is the dashboard secure?" → "Which roles may see the Health section? Proposed: Director and above only; others see 'Restricted'."
- "Please confirm the statuses." → "The BRD says 'Pending'; the backlog item says 'Waiting for the open case'. Which label is shown (English and Arabic)?"

## 3. Assumptions (`BRC-01`)
When work must continue around a gap, log the assumption; never bury it in code.
```
A-03 | Statement: Rejected requests are final (no reopen) | Why: BRD §4.3 says "Rejected is final" for one sector only
     | Risk if wrong: a reopen flow + status + permission later | Owner: BA lead | Status: Needs confirmation | Affects: ST-08
```
- An unconfirmed assumption that a story relies on keeps that story **not Ready** if the assumption is Blocker-level.
- "NOT FOUND" for a data source is an assumption with a mock behind a switch, never a guessed column.
- Never assume an integration, environment, role or data source works because it exists by name.

## 4. The gate (`BRC-02`, `BRC-06`)
Before any design or build:
1. Report delivered (summary + Blocker questions).
2. For each story you intend to build: no open Blocker; no unconfirmed Blocker-level assumption.
3. The user said to proceed (an explicit go-ahead, or an earlier instruction "proceed without asking").

Partial start: confirmed, unaffected slices (for example the static entities and the data model that every answer keeps) may start **only if the user agrees**. Say which slices and why they are safe.

When the user says **"discuss first"**, **"don't start"**, **"give me the steps without details"**: deliver analysis or a short step list only. No writes, no publishes (`BRL-16`).

## 5. Running clarification rounds (`BRC-07`)
- Group by stakeholder (business owner, sector heads, data owner, integration owner, security), Blockers first, about 15 questions per round.
- Use the clarification log template; keep IDs stable across rounds.
- Record answers with who, when and the exact decision (`BRC-05`). Update the register, stories, criteria and plan in the same pass. If an answer changes a signed BRD, note that a change request is needed.
- Re-run the quality checks on changed items: answers often expose new gaps.
- Every question has an owner who can decide (`BRI-08`). A question only the sponsor can answer goes to the sponsor, not to the BA.

## 5a. Example Mapping for complex rules (`BRC-08`)
Rules that look clear in prose (eligibility, holds, deductions, routing) usually hide edge cases. Map them before asking open questions:
```
STORY      Hold an approved request while the household has an open case
  RULE     Hold only while the open case is in a hold status
    EX     open case "Pending home visit"  → request becomes Pending
    EX     open case "Under review"        → request goes to the queue
    EX     no open case                    → request goes to the queue
  RULE     Forward automatically when the open case leaves the hold statuses
    EX     "Pending home visit" → "Under review"   → forwarded, owner notified
    ?      open case cancelled instead of moving on → ? (Q-11, owner: BA lead)
    ?      two open cases at once                   → ? (Q-12)
```
- One rule per line; at least one concrete example per rule, written with realistic, non-personal data.
- Red flags: a rule with no examples (not understood), many questions (not Ready), many rules (split the story).
- Agreed examples become Given/When/Then criteria; questions go to the clarification log with an owner.
- Run it with three perspectives — business, development, test ("three amigos") — time-boxed to about 30 minutes per story.

## 6. Definition of Ready (per story) (`BRR-01`)
The project's own DoR wins; otherwise use this default (see also `references/delivery-and-discovery.md` §9).
- [ ] Self-explanatory title and 3-liner; goal and actor clear; INVEST
- [ ] Tied to an epic and a business-process step; impact on the previous and next steps stated
- [ ] Business rules, business objects, use case and UI reference (mock-up or screen to match) referenced
- [ ] Small enough: about 1–3 development days and demonstrable; otherwise split
- [ ] Sized and prioritized (MoSCoW); inside or outside the MVP line known
- [ ] Acceptance criteria testable, including negative, permission and language cases, with realistic non-personal sample data
- [ ] Business rules and statuses for this story confirmed
- [ ] Data sources known (no NOT FOUND without an agreed mock)
- [ ] Integrations it needs verified in the target environment, or a spike planned first
- [ ] UI reference available (wireframe, prototype or existing screen to match)
- [ ] Dependencies resolved or stubbed with agreement
- [ ] No open Blocker question; no unconfirmed Blocker assumption
- [ ] Mapped to layers and modules; tasks listed
- [ ] The interpreted model for this story was shown and confirmed (`BRR-06`)

## 7. The blueprint check (`BRR-06`)
Before anything is built — by a developer, by you, or by an AI generator such as ODC Mentor — show the user how you interpreted the requirements, in this order, and resolve only unconfirmed material choices; reuse prior decisions and authorization:
1. **Entities** with attributes and data types; which are local and which are reused or referenced from another app or system.
2. **Relationships** with cardinality (one-to-many, many-to-many) and delete behaviour.
3. **Static entities** with their records (statuses, types, reasons) in every UI language.
4. **State flows**: one transition table per record type.
5. **Roles × entities**: Full / Edit / View plus row-level conditions (ownership, assignment, state).
6. **Screens** with their UI pattern (table, master-detail, form, dashboard with named counters and charts) and who sees them.
7. **Integrations**: system, direction, sync or live.
Fixing this picture is far cheaper than fixing a built app. Scale the review to the impact: a one-attribute change needs a glance; a change spanning entities, roles and workflows needs a full walk-through.
