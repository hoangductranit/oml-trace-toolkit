# OutSystems BRD Analysis

[![CI](https://github.com/MohamedReda2015/outsystems-brd-analysis/actions/workflows/ci.yml/badge.svg)](https://github.com/MohamedReda2015/outsystems-brd-analysis/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![OutSystems 11 and ODC](https://img.shields.io/badge/OutSystems-O11%20%7C%20ODC-red)
![Agent independent](https://img.shields.io/badge/agents-Claude%20%7C%20Copilot%20%7C%20Cursor%20%7C%20Codex%20%7C%20any-6f42c1)

**An agent skill that makes AI agents, and people, fully understand a Business Requirements Document before anyone designs or builds an OutSystems application.**

Give it a BRD, a PRD, a set of user stories, backlog items, emails or a prototype. It reads every source, builds a requirements register, challenges the document for gaps, ambiguities, conflicts and risks, stops at a **clarification gate** instead of guessing, and then turns the confirmed requirements into user stories, Given/When/Then acceptance criteria, layer-by-layer technical tasks and a phased implementation plan on the **3-layer Architecture Canvas** and the **Front_End → CW → BL → CS** module chain.

It follows the official OutSystems delivery method (the Initiation phase: vision, success criteria, personas, business process, story map and MVP, Definition of Ready and Done), the Architecture Canvas design process, ODC's guidance for requirement documents given to AI generators, and requirements-engineering standards (ISO/IEC/IEEE 29148, INCOSE, EARS). Every rule has a stable ID and a severity. Two zero-dependency Node.js scripts scan BRD text and check traceability.

It is plain Markdown, so it works with Claude (Code, Desktop, API), GitHub Copilot, Cursor, Codex, Gemini CLI, Aider, or your own LLM agents.

---

## Contents
- [Why](#why)
- [What you get](#what-you-get)
- [Install](#install)
- [Use it](#use-it)
- [The process](#the-process)
- [Repository layout](#repository-layout)
- [Scripts](#scripts)
- [Rule IDs and severities](#rule-ids-and-severities)
- [Sources and research](#sources-and-research)
- [Companion skills](#companion-skills)
- [Versioning and releases](#versioning-and-releases)
- [Contributing](#contributing)
- [Disclaimer](#disclaimer)
- [License](#license)

## Why
AI agents are fast and confident. Given a requirement, they start building, and they fill every gap with a plausible guess: a field, a status, a role, a data source, an integration that "should" work. On real projects the costliest mistakes were analysis mistakes, not coding mistakes:
- an existing screen rebuilt when the requirement was one new button on it;
- a shared module changed that the request never mentioned;
- the wrong master-data entity chosen by name;
- a status table that mixed the statuses of two different records;
- the backlog wording followed when it contradicted the signed BRD;
- business amounts coded as literals that changed in the next policy update.

This skill turns those lessons into a repeatable process with a hard rule: **no unsupported assumptions, and no build while a Blocker question is open.**

## What you get
| Area | Highlights |
|---|---|
| Intake and scope | Every source read in full (truncated pastes detected), source precedence, greenfield vs enhancement, do-not-modify boundaries, stakeholders and decision authority, glossary |
| Discovery | Read-only inventory of the existing app: modules and layers, reusable entities, roles, integrations that really work in the target environment, theme to match |
| Extraction | One register with IDs and sources: goals and success criteria, personas, business process, FR, measurable NFRs, classified business rules, one state machine per record type, role × capability matrix, entity-first data dictionary with cardinality and grain, integrations, dependencies, notifications and texts per language, reports, audit, acceptance criteria |
| Quality | Missing, vague, conflicting, inconsistent, broken references, duplicate IDs, untestable, incomplete state models, missing negative paths, hard-coded values, platform and security risks, ISO 29148 language smells, compound statements, EARS rewrites |
| Clarification gate | Blocker / Major / Minor severity, specific questions with options and a recommended default, logged assumptions, Example Mapping for complex rules, Definition of Ready |
| Stories and tasks | Story map with an MVP line, INVEST stories of 1–3 dev days (SPIDR splitting), declarative Given/When/Then, dependency-ordered tasks across CS, IS/Sync/BPT, BL, CW and Front_End with target modules and Definition of Done |
| OutSystems mapping | Canvas concept disclosure with owners and sponsors, statuses → static entity + transition table + history, roles → server-side checks, thresholds → config, integrations → `_IS`, BPT vs CMF vs BL decision, ODC apps/libraries and entity- and row-level permissions |
| AI generators | An entity-first, privacy-safe requirements spec for ODC Mentor or MCP agents, and a "blueprint check" of the interpreted model before anything is built |
| Patterns and lessons | Ten recurring enterprise patterns (maker-checker, group queues, hold-and-forward, 360° dashboards, external secure upload…) and 26 lessons learned |
| Tooling | BRD scanner, traceability checker, eight templates, adapters for other agents, evals |

## Install
The repository root **is** the skill: `SKILL.md` sits at the top level.

**Claude Code**, for all projects:
```bash
git clone https://github.com/MohamedReda2015/outsystems-brd-analysis ~/.claude/skills/outsystems-brd-analysis
```
```powershell
git clone https://github.com/MohamedReda2015/outsystems-brd-analysis "$HOME\.claude\skills\outsystems-brd-analysis"
```
For one project only, clone it into `<repo>/.claude/skills/outsystems-brd-analysis`. The skill triggers automatically from its description.

**Claude.ai / Claude Desktop**: download `outsystems-brd-analysis-vX.Y.Z.zip` from [Releases](https://github.com/MohamedReda2015/outsystems-brd-analysis/releases) and upload it under *Settings → Capabilities → Skills*.

**Claude API / Agent SDK**: upload it as a custom Skill, or put `SKILL.md` in the system prompt and give the agent read access to `references/` and `templates/`.

**Agents that read AGENTS.md** (Codex, Gemini CLI, Jules, Aider, custom agents): append [`adapters/AGENTS.md`](adapters/AGENTS.md) to your project's `AGENTS.md` and keep this folder next to it.

**Cursor**: copy [`adapters/cursor/outsystems-brd-analysis.mdc`](adapters/cursor/outsystems-brd-analysis.mdc) to `.cursor/rules/`.

**GitHub Copilot**: copy [`adapters/copilot-instructions.md`](adapters/copilot-instructions.md) to `.github/copilot-instructions.md`.

**Multi-agent setups**: give the analyst agent `SKILL.md` and the references; give reviewer agents [`references/review-checklist.md`](references/review-checklist.md) and the two scripts.

## Use it
Example prompts:
- "Read this BRD and tell me what's missing before we start."
- "Here are 40 user stories from Jira. Build the story map, draw the MVP line and break the stories into tasks per module."
- "Is this ready for development?"
- "Implement this requirement." (with a pasted spec) — the skill analyses and asks first, then hands Ready stories to the build.
- "Turn our BRD into a requirement document for ODC Mentor."
- "We already built it. Check it against the acceptance criteria."

What you get back: an analysis report, a requirements register, a clarification log with Blocker questions first, a story map, user stories with criteria and tasks, an implementation plan with risks and manual platform steps, and a traceability matrix — then the agent waits only for unresolved material answers or missing implementation authority.

## The process
```
 0 INTAKE ─► 1 DISCOVER ─► 2 EXTRACT ─► 3 CHALLENGE ─► 4 CLARIFY (gate) ─► 5 TRANSLATE ─► 6 MAP & PLAN ─► 7 READY?
 sources,    existing app   register     gaps, smells,   questions,          story map,     concepts,       blueprint check,
 scope,      (read-only)    with IDs     conflicts,      assumptions,        stories, ACs,  Canvas layers,  DoR, traceability,
 stakeholders                            risks           answers ──┐         tasks          plan, risks     report, wait
                                            ▲──────────────────────┘  (loop until no Blocker is open)
```
Details in [`SKILL.md`](SKILL.md) and [`references/analysis-process.md`](references/analysis-process.md).

## Repository layout
```
SKILL.md                         entry point: golden rules, process, mapping, how to work
references/
  analysis-process.md            the eight phases: inputs, steps, outputs, exit criteria
  delivery-and-discovery.md      OutSystems delivery method: Initiation, goals, personas, story map, roles, risks, DoR/DoD
  brownfield-discovery.md        analysing changes to an existing app; reuse and do-not-modify boundaries
  extraction-catalog.md          what to extract per register type and how to spot it in BRD text
  quality-checks.md              defect taxonomy, language smells, EARS rewrite patterns
  clarification-and-gates.md     questions, assumptions, severity, Example Mapping, DoR, blueprint check
  stories-and-tasks.md           stories, SPIDR, criteria style, technical tasks, traceability
  outsystems-mapping.md          concepts → Canvas layers and modules, ODC mapping, plan, risks, tests
  requirement-patterns.md        ten recurring enterprise requirement patterns
  lessons-learned.md             BRL-01…26
  review-checklist.md            every rule ID with its severity
templates/                       analysis report, register, clarification log, user story, story map,
                                 implementation plan, traceability matrix, agent-ready requirements spec
scripts/
  scan-brd.mjs                   BRD text scanner
  check-traceability.mjs         register JSON checker
  check_skill.mjs                consistency + privacy check of this repository
  test.mjs                       regression tests (examples in scripts/examples/)
adapters/                        AGENTS.md, Cursor rule, Copilot instructions (one shared core-rules block)
evals/evals.json                 behaviour evals
research/                        sources and the November 2026 assessment
```

## Scripts
Node.js 16 or later, no packages, no network calls.
```bash
# Scan BRD text (export Word/PDF to .txt or .md first)
node scripts/scan-brd.mjs <file-or-folder> [--glossary terms.txt] [--json] [--no-info]

# Check a requirements register (shape in templates/requirements-register.md)
node scripts/check-traceability.mjs <register.json> [--json]

# Repository checks
npm test          # = node scripts/check_skill.mjs && node scripts/test.mjs
```
**scan-brd** reports truncated sources, placeholders (TBC/TBD), vague terms (English and Arabic), weak modality, loopholes, superlatives, comparatives, open-ended terms, weak phrases, vague pronouns, negative and compound statements, hard-coded amounts and durations, unquantified NFRs, dangling IDs and section references, gaps in table numbering, duplicate or colliding acceptance-criteria IDs, stories without criteria or negative cases, UI mechanics in scenario steps, and near-duplicate status names. It is a net, not a judge: review every finding.

**check-traceability** reports orphan requirements, stories and tasks, uncovered NFRs, stories without criteria or tasks, Ready stories with open Blockers or unconfirmed Blocker assumptions, unknown layers and module/layer mismatches, missing decision authority, objectives without success criteria, stories outside the story map and stories over three days.

Exit code 1 means at least one error-level finding, so both scripts can gate a pipeline.

## Rule IDs and severities
Rules live in [`references/review-checklist.md`](references/review-checklist.md). Severity: **Blocker** (the build would be wrong or unsafe), **Major** (likely rework), **Minor** (quality).

| Prefix | Area | Rules |
|---|---|---|
| BRI | Intake and scope | 9 |
| BRX | Extraction | 17 |
| BRQ | Quality of the requirements | 16 |
| BRC | Clarification and gates | 8 |
| BRS | Stories and tasks | 10 |
| BRM | Mapping to OutSystems | 12 |
| BRT | Traceability | 3 |
| BRR | Readiness and plan | 8 |
| BRL | Lessons learned | 26 |

IDs are stable: new rules get new numbers, and retired numbers are never reused. Companion-skill IDs (`HSE-01`, `BLG-05`, `PAR-01`…) are cited, never redefined.

## Sources and research
Every practice is traced to a source in [`research/sources.md`](research/sources.md): official OutSystems material (Project Delivery Playbook, Initiation-phase guidance, Architecture Canvas design guide, ODC agentic-development documentation), standards and recognized practice (IIBA BABOK, ISO/IEC/IEEE 29148, INCOSE, EARS, INVEST, Example Mapping, SPIDR, story mapping, Gherkin), community standards, and generalized lessons from enterprise and government OutSystems programmes. [`research/assessment-2026-11.md`](research/assessment-2026-11.md) records what the last research pass changed and what is still open.

## Companion skills
This skill owns the analysis and the plan. The companions own how things are built:
| Skill | Owns |
|---|---|
| [outsystems-user-story-implementation](https://github.com/MohamedReda2015/outsystems-user-story-implementation) | per-story clarify → build → verify → accept, after this skill's hand-off |
| [outsystems-architecture](https://github.com/MohamedReda2015/outsystems-architecture) | layers, modules, dependency rules, deployment SOPs |
| [outsystems-backend-conventions](https://github.com/MohamedReda2015/outsystems-backend-conventions) | server-side logic, data, integrations, async, security |
| [outsystems-frontend-conventions](https://github.com/MohamedReda2015/outsystems-frontend-conventions) | screens, blocks, client logic, forms |
| [outsystems-live-style-guide](https://github.com/MohamedReda2015/outsystems-live-style-guide) | UI/UX, tokens, patterns, accessibility |
| [outsystems-bpt](https://github.com/MohamedReda2015/outsystems-bpt) · [outsystems-cmf](https://github.com/MohamedReda2015/outsystems-cmf) | processes, approvals, task inboxes; case management |
The skill works on its own; installing the companions lets an agent go from analysis to a standards-compliant build.

## Versioning and releases
Semantic versioning: new rules or checks = minor, wording fixes = patch, a changed meaning of existing IDs = major. See [`CHANGELOG.md`](CHANGELOG.md). Pushing a tag `vX.Y.Z` runs the checks and publishes a release with the packaged zip.

## Contributing
Rule proposals, corrections with sources, new lessons learned and tooling improvements are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Never include client names, real BRD content or personal data.

## Disclaimer
This is an independent community resource. It is **not affiliated with, endorsed by or supported by OutSystems**. OutSystems, Service Studio, ODC and Mentor are trademarks of OutSystems. The guidance is provided as is; verify platform behaviour against the official documentation for your version. See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

## License
[MIT](LICENSE)
