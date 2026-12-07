# Agentic delivery: rules for AI agents working on OutSystems stories

What changes when the analyst/developer is an AI agent (Claude Code, Copilot, Cursor, Codex, Kiro, a custom agent) working through OutSystems MCP or by advising a human. Facts are from the official OutSystems MCP documentation unless marked *community*; re-verify versions and Beta status before quoting them (`research/sources.md`).

## 1. The tool landscape
| | O11 | ODC |
|---|---|---|
| Server | Service Studio MCP server on the developer's machine (loopback only), Service Studio 11.55.91+ | OutSystems-hosted MCP server for the tenant, ODC identity |
| Scope | The module open in Service Studio (+ signatures of referenced elements) | The tenant and the full app lifecycle |
| Who changes the model | The agent, via C# Model API code run on a copy of the module | Mentor (OutSystems AI) on the agent's behalf |
| Review | **Compare and Merge**, per the developer's *Write permissions* setting | Installed ODC lifecycle/tools and existing operation authorization |
| Status | Verify the installed release and current official contract | per ODC release notes |

- Install the **official OutSystems skill for O11** (repo `OutSystems/outsystems11-mcp`) for the Model API contract and tool sequencing; this skill sits above it (process), the house skills beside it (standards).
- **Name the platform** (O11 or ODC) in each request; reuse established platform context; clarify only when both targets remain plausible (`RQI-12`). When both the O11 and ODC MCP servers are connected and neither the request nor the established context names the platform, ask which one before any OutSystems call, read-only included (`RQI-13`).

## 2. Using reads for analysis (Phases 0–2)
Reads are safe and leave the module unchanged. Use them to establish the as-is (`RQA-02`, `RQV-03`, `RQP-05`):
- **Module overview**: "Walk me through what this module does and how it's structured" — entities, actions, screens.
- **Dependency map**: "What does this module depend on, and which screens and actions use <element>?" — the map covers the **open module only**; consumers of a public element are outside it, so open each consumer module for impact analysis.
- **Element reads**: an action's full flow, a screen's widgets and actions, roles, site settings, timers, locales, integrations.
- **Validation reads**: errors/warnings before and after your change.
- **Tech-debt / security review** as a baseline before touching a legacy module.
- Answers are **AI-generated interpretations**: confirm the facts a design depends on (an action's side effects, a role check, a status value) by reading the element itself or in Service Studio before planning on them.
- The agent reads elements of referenced modules by **signature only**; to see their logic, the user must open that module.

## 3. Data protection (`RQA-18`, `RQI-08`)
- Everything the agent reads or is given goes to its model provider. **No PII** in prompts, pasted stories, test data or module default values: real names, national IDs, phone numbers, e-mails, addresses. Replace with placeholders (`<Applicant A>`, `784-XXXX-XXXXXXX-X`) or fictional data before analysis.
- The agent **reads site-property default values, even when *Is Secret* = Yes**. Keep secret defaults empty in the module and set values per environment in Service Center.
- The agent never types passwords, copies secrets between modules, or logs tokens; the user signs in and enters secret values.
- When a story, screenshot or log the user shares contains personal data, say so, work from a redacted copy, and don't repeat the data back.

## 4. Change control (`RQI-12`)

- Establish O11/ODC from the task and prior context, and use the installed official skill/tool contract. Recheck when the platform or environment changes.
- Treat Compare and Merge modes, Beta notices, access permissions and deployment operations as version-dependent capabilities; verify the current documentation instead of assuming this reference is the product contract.
- Work within the user's authorized scope and environment. Reuse an existing publish/deploy instruction; ask only for missing authority, an expanded scope or an action the user explicitly reserved.
- Read back the current model before a dependent change. After concurrent edits or a stale session, refresh and reconcile; do not assume that a successful tool response means the intended version was merged or published.
- Record source/model/application revisions and observed validation, merge, publish and runtime outcomes separately. Preserve a small change inventory with evidence appropriate to the available tools.
- Primary contracts: [OutSystems O11 MCP](https://github.com/OutSystems/outsystems11-mcp) and [OutSystems ODC MCP](https://github.com/OutSystems/outsystems-mcp); checked 2026-11-22. The user story skill owns delivery process, not MCP implementation.

## 5. ODC Mentor and generation from documents
- Mentor can generate an app from a requirements document (PDF/DOCX). At release, **images and tables in the document were ignored**: convert tables (statuses, rules, field lists) to text before upload.
- Treat generated entities, roles and flows as a **draft**: compare them with the Story Analysis Card and the glossary, then fix names, statuses, rules and security by the house standards. Workflows may need to be built by hand.
- Mentor asks clarifying questions conversationally; answers still go into the clarification log (`RQC-07`).

## 6. Asking good questions (research-backed)
- Agents tend to proceed without asking and struggle to tell an under-specified story from a complete one: run the linter and the card **before** deciding the story is clear (`RQA-04`).
- Question **quality beats quantity**: ask only what changes the design or the tests (Blockers/Majors), each closed, with a recommendation; decide Minors by recorded assumption (`RQC-04`, `RQC-06`).
- **Ambiguous terminology** is where agents fail most: build the glossary first and ask about every term used two ways (`RQV-08`).

## 7. The spec pack: hand-off between agents and sessions (`RQP-10`)
Keep one folder per story set, e.g. `docs/stories/<epic-id>/` (or the project's equivalent), as the single source of truth:
```
README.md                  status line: phase, gate states, next step, owner
glossary.md                ubiquitous language EN/AR
story-<id>-card.md         Story Analysis Card per story
clarification-log.md       questions, answers, assumptions, decisions, risks
implementation-plan.md     design, DoR table, tasks
traceability.json          checked by scripts/check-traceability.mjs
test-cases.md              cases, results, defects
acceptance-report.md       Gate C, DoD table, manual steps
```
Any agent (or person) resuming the work reads `README.md` and the files, not the old chat. Update them as you go; never keep the only copy of a decision in a conversation. Keep personal data out of the pack (`RQA-18`).

## 8. Multi-agent set-ups
When one agent analyses and others build or test (subagents, parallel sessions):
- Give each worker the spec-pack path and its task IDs, not a retold summary.
- One writer per module at a time; two agents never change the same module concurrently (pending changes get dropped).
- The verifying agent tests against the criteria and expected results in the pack, not against the builder's report.
