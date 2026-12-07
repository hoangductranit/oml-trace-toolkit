# OutSystems User Story Analysis & Implementation

[![CI](https://github.com/MohamedReda2015/outsystems-user-story-implementation/actions/workflows/ci.yml/badge.svg)](https://github.com/MohamedReda2015/outsystems-user-story-implementation/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![OutSystems 11 and ODC](https://img.shields.io/badge/OutSystems-O11%20%7C%20ODC-red)
![Agent independent](https://img.shields.io/badge/agents-Claude%20%7C%20Copilot%20%7C%20Cursor%20%7C%20Codex%20%7C%20Kiro%20%7C%20any-6f42c1)

**An agent skill that makes AI coding agents, and people, deliver OutSystems user stories the way a senior OutSystems tech lead does: understand the business first, ask instead of inventing, plan in layers, build by the standards, and prove every acceptance criterion.**

It takes one user story, an epic or a whole story set (Jira, Azure DevOps, a BRD section, a pasted document) through a **gated workflow**: three gates stop an agent from designing an unready story, building without approval, or calling a story done without evidence. It follows the official OutSystems guidance (Definition of Ready / Done, testing guidelines, develop-for-testability, OutSystems MCP security and data handling) and established practice (three amigos and Example Mapping, Given-When-Then, EARS, SPIDR, ISO/IEC/IEEE 29148, spec-driven development).

It is plain Markdown plus two zero-dependency Node.js scripts, so it works with Claude (Code, Desktop, API), GitHub Copilot, Cursor, Codex, Gemini CLI, Kiro, Aider, or your own LLM agents.

```
 0 Intake ─► 1 Understand ─► 2 Validate ─► 3 Clarify ══A══► 4 Plan ══B══► 5 Build ─► 6 Verify ─► 7 Accept ══C══► Done
                                                  ready            approved                              done
```

---

## Contents
- [What you get](#what-you-get)
- [Install](#install)
- [Use it](#use-it)
- [Repository layout](#repository-layout)
- [Scripts](#scripts)
- [Rule IDs and severities](#rule-ids-and-severities)
- [Sources and research](#sources-and-research)
- [Companion skills](#companion-skills)
- [Versioning and releases](#versioning-and-releases)
- [Contributing](#contributing)
- [Disclaimer](#disclaimer)
- [License](#license)

## What you get
| Phase | Highlights |
|---|---|
| 0 Intake | Source inventory; the as-is and the exact entry point in the running app; a one-sentence scope; platform context; read-only module overview and dependency map via OutSystems MCP; personal data removed from inputs |
| 1 Understand | A Story Analysis Card: objective, priority, process step, actors → roles, flows, business rules (EARS) with examples, statuses and visibility, data sources, integrations, notifications, audit, labels in both languages, NFRs, Given/When/Then criteria |
| 2 Validate | Traceability to the BRD/PRD; one glossary and one state machine across the story set; hand-offs between stories and teams; assumptions checked in the running app; findings classified by type and severity |
| 3 Clarify — **Gate A** | Three amigos / Example Mapping; one batched list of actionable, closed questions with recommendations; the cross-cutting checklist; no invented business data; **Definition of Ready** |
| 4 Plan — **Gate B** | Design by layer (CS / IS / BL / CW / Front_End (ordered by dependencies)); reuse first; approved changes to shared modules; ordered tasks; test level and automation per criterion; AC → task → element → test traceability; short steps first, build only on "go" |
| 5 Build | Layer by layer by the companion standards; read back and validate every change; prove integrations with real calls; build for testability; agent change control (installed tool contracts, authorized environment and existing publish authority) |
| 6 Verify | One test per criterion plus the negative set; every role's full journey; data effects; languages and RTL; BDDFramework component tests and regression; fictional test data and mocks |
| 7 Accept — **Gate C** | Acceptance report: criteria matrix with evidence, **Definition of Done**, defects, decisions, manual steps, follow-ups |

Plus **12 OutSystems story patterns** (submission, maker-checker with send back, group queue, system hold, list with tabs, lookup admin, audit trail, notification, external upload via secure link, enhancement of an existing screen, cross-module banner, role-permission configuration) and **30 lessons learned** from real deliveries.

## Install

| Agent | How |
|---|---|
| **Claude Code** | Copy the folder to `~/.claude/skills/outsystems-user-story-implementation/` (personal) or `.claude/skills/` in a project. Claude loads it when a story task comes up. |
| **Claude.ai / Claude Desktop** | Download the release zip and upload it under Settings → Capabilities → Skills. |
| **Claude API (Agent Skills)** | Upload the folder as a custom skill and reference it in the container configuration. |
| **Codex, Gemini CLI, Jules, Aider, Kiro and other AGENTS.md readers** | Copy `adapters/AGENTS.md` into the project's `AGENTS.md` and keep this folder in the repository so the agent can open the references. |
| **Cursor** | Copy `adapters/cursor/outsystems-user-story-implementation.mdc` to `.cursor/rules/`. |
| **GitHub Copilot** | Copy `adapters/copilot-instructions.md` to `.github/copilot-instructions.md`. |
| **Custom / multi-agent** | Put `adapters/core-rules.md` in the system prompt and give the agent file access to `references/` and `templates/`. Share the spec-pack folder between agents (`references/agentic-delivery.md` §7–8). |

```bash
git clone https://github.com/MohamedReda2015/outsystems-user-story-implementation.git
cp -r outsystems-user-story-implementation ~/.claude/skills/
```

## Use it
Example prompts:
- "Analyse US-14 and tell me what's missing before we estimate."
- "Here are the six stories of the approval epic and the BRD. Plan the implementation."
- "Build US-03 in our app." — the agent still analyses, asks and shows the plan first.
- "Run Example Mapping on this story with me."
- "Is US-03 done? Write the acceptance report."

What a run produces (the **spec pack**, one folder per story set, e.g. `docs/stories/<epic>/`):
`README.md` (status) · `glossary.md` · `story-<id>-card.md` · `clarification-log.md` · `implementation-plan.md` · `traceability.json` · `test-cases.md` · `acceptance-report.md`. Templates are in `templates/`; a complete anonymized example is in `examples/remove-block-approval/`.

## Repository layout
```
SKILL.md                      entry point: workflow, gates, rules most often broken, reference map
references/
  analysis-process.md         intake, reading technique, extraction, AC quality, EARS, SPIDR, ISO 29148, Example Mapping
  requirements-validation.md  BRD/PRD, sibling stories, running app; hand-off from outsystems-brd-analysis
  definition-of-ready-done.md Gate A / Gate C checklists
  agentic-delivery.md         OutSystems MCP (O11/ODC), Mentor, PII and secrets, change control, spec pack, multi-agent
  story-patterns.md           12 OutSystems story patterns
  story-to-design.md          story elements → OutSystems elements, state machine, tasks, traceability
  implementation-guide.md     layer-by-layer build, legacy screens, localization, testability
  testing-and-acceptance.md   test levels, negative set, journeys, data, i18n, test data, mocks, regression, acceptance
  lessons-learned.md          RLL-01…30
  review-checklist.md         every rule ID with severity and how to check it
templates/                    story card, clarification log, glossary, plan, test cases, acceptance report,
                              traceability.json, spec-pack README
scripts/                      check-story.mjs, check-traceability.mjs, test.mjs, check_skill.mjs, examples/
examples/remove-block-approval/  worked example (story, walkthrough, traceability)
adapters/                     core-rules.md, AGENTS.md, copilot-instructions.md, cursor/*.mdc
research/                     sources.md, assessment-2026-11.md
evals/evals.json              evaluation prompts with expectations
```

## Scripts
Node.js 16+; no dependencies; no network calls.

```bash
# Lint story text: sections, story form, Given/When/Then, branching or UI-scripted criteria,
# vague words, TBCs, missing negative/role/language criteria, oversize stories, personal data
node scripts/check-story.mjs <story.md|story.txt|folder> [--json] [--strict]

# Check a traceability file for a phase: gates, coverage, priority, test levels, results, Definition of Done
node scripts/check-traceability.mjs <traceability.json> [--phase plan|build|accept] [--json]

# Maintainers
node scripts/test.mjs          # regression tests for both scripts
node scripts/check_skill.mjs   # frontmatter, links, rule IDs, privacy hygiene
```
Exit code `0` = no errors, `1` = errors (warnings too with `--strict`), `2` = usage error.

## Rule IDs and severities
| Group | Phase | Rules |
|---|---|---|
| `RQA` | Analysis | 18 |
| `RQV` | Validation | 8 |
| `RQC` | Clarification, Definition of Ready | 8 |
| `RQP` | Planning | 11 |
| `RQI` | Implementation, agent change control | 12 |
| `RQT` | Testing and acceptance | 11 |
| `RQD` | Done and handover, Definition of Done | 7 |
| `RLL` | Lessons learned | 30 |

Severities: **Blocker** (can't pass the next gate) · **Major** (fix before acceptance) · **Minor** (fix or record). IDs are stable and never reused. Companion rule IDs (`BLG-05`, `FET-03`, `SEC-01`…) are cited, not redefined.

## Sources and research
Each rule is traceable to its origin in `research/sources.md`, labelled **Official** (OutSystems documentation and product pages), **Community** (OutSystems community standards, forum, practitioners), **Standard/method** (Example Mapping, SPIDR, EARS, ISO/IEC/IEEE 29148, Agent Skills) or **Research** (2026 studies on coding agents and clarifying questions). `research/assessment-2026-11.md` records what was checked, the gaps found and what changed.

## Companion skills
This skill owns the **process and the evidence**; the companions own **how each layer is written**:
| Skill | Role |
|---|---|
| [OutSystems skill for O11](https://github.com/OutSystems/outsystems11-mcp) (official) | Service Studio MCP tools and Model API |
| [outsystems-architecture](https://github.com/MohamedReda2015/outsystems-architecture) | layers, modules, dependencies, SOPs |
| [outsystems-backend-conventions](https://github.com/MohamedReda2015/outsystems-backend-conventions) | BL, CS, IS, SQL, timers, server security |
| [outsystems-frontend-conventions](https://github.com/MohamedReda2015/outsystems-frontend-conventions) | screens, blocks, client logic, forms |
| [outsystems-live-style-guide](https://github.com/MohamedReda2015/outsystems-live-style-guide) | UI, patterns, accessibility, RTL |
| [outsystems-bpt](https://github.com/MohamedReda2015/outsystems-bpt) · [outsystems-cmf](https://github.com/MohamedReda2015/outsystems-cmf) | processes, approvals, case management |
| outsystems-brd-analysis | whole-BRD analysis; hands Ready stories to this skill |

Each works on its own; together they cover a story from the BRD to production. When the companions sit next to this folder, `check_skill.mjs` verifies every cited companion rule ID.

## Versioning and releases
Semantic versioning: new rules or checks = minor, wording fixes = patch, a changed meaning of existing IDs = major. See [CHANGELOG.md](CHANGELOG.md). Each `v*` tag publishes a release with the packaged skill zip.

## Contributing
Issues and pull requests are welcome: corrections with a source, new rules, story patterns, lessons from real projects (anonymized), and script improvements. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Security-relevant reports: [SECURITY.md](SECURITY.md).

## Disclaimer
This is an independent community resource. It is **not affiliated with, endorsed by or supported by OutSystems**. OutSystems, Service Studio, ODC, Mentor and related names are trademarks of OutSystems ([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)). Platform facts — especially OutSystems MCP and Mentor features, which change quickly — are dated in `research/`; verify them on your version. The guidance does not replace your organization's own policies, security review or legal advice.

## License
[MIT](LICENSE)
