# Sources (research pass, November 2026)

Evidence level: **Official** = OutSystems documentation or product pages · **Standard** = published standard or method by its author · **Community** = OutSystems community standards, forum, practitioner blogs · **Research** = peer-reviewed or preprint studies. Re-verify platform facts (versions, Beta status) before quoting them: they change between releases.

## Official — OutSystems documentation (public Markdown in GitHub `OutSystems/docs-product`, `src/…`)
| Topic | Page | Used for |
|---|---|---|
| OutSystems MCP (O11) capabilities | `agentic-development/capabilities.md` | read scope (data model, logic, screens, roles, timers, site settings…), writes, validation reads |
| Understand a module | `agentic-development/understand-a-module.md` | as-is analysis, dependency map, "AI-generated interpretation — verify in Service Studio", consumer modules outside the map, specification drafts |
| Prompt blueprints | `agentic-development/prompt-blueprints.md` | architecture overview, tech-debt report, onboarding summary (read-only) |
| Security and data handling | `agentic-development/security-data-handling.md` | no PII in prompts or module content; agent reads site-property defaults even when Is Secret; Write permissions (Compare and Merge default); audit records; agent inherits developer's access |
| Get started / overview / terminology | `agentic-development/get-started.md`, `outsystems-mcp-overview.md`, `agentic-development-terminology.md` | Service Studio 11.55.91+; official "OutSystems skill for O11" (repo `OutSystems/outsystems11-mcp`); reads GA, writes Beta + notice; connection approval |
| O11 vs ODC MCP | `agentic-development/compare-o11-odc.md` | ODC: Mentor changes the model; agent restates and waits for confirmation before publish/deploy/rollback |
| Test automation in the delivery lifecycle | `testing-apps/test-automation-in-delivery-lifecycle.md` | three amigos in refinement; Given-When-Then in business language, no IF/OR, split when too many scenarios; official DoR and DoD lists |
| Develop for testability | `testing-apps/develop-test.md` | anti-patterns: UI-only validation, business logic in UI, unsupported cross-domain references, same API consumed in several modules; widget naming for UI tests; tests mapped to Canvas layers |
| Testing guidelines / strategy | `testing-apps/automated-testing/testing-guidelines.md`, `strategy.md` | test levels (component, integration/API, UI, performance, security, smoke in runbook); which tests to automate (risk × value × cost × history score); test data management (idempotent setup/teardown, master-data bootstrap, avoid prod clones, mocking services with an environment kill switch) |
| BDDFramework | `testing-apps/testing-bdd-framework.md` | component tests for server and client actions with Gherkin-like test suites |
| Mentor (ODC) | outsystems.com product updates "mentor-ga", "odc-next-gen-mentor"; blog "app-dev-mentor" | generation from requirement documents (PDF/DOCX; images and tables ignored at release); conversational clarifying questions |
| OutSystems 11 MCP product update | outsystems.com/product-updates/outsystems-11-mcp | reads GA, writes Beta |

## Community — OutSystems
| Source | Used for |
|---|---|
| Synobsys standards (`synobsys/synobsys.github.io`): `standards/DefinitionOfReady.md`, `DefinitionOfDone.md`, `UserStoryTemplate.md`, `CodeReviewChecklist.md`, `adr/ADR-004` (BDD framework), `adr/ADR-008` (common glossary), `delivery-methodology/roles-and-responsibilities.md` | DoR (INVEST, process step, rules, business objects, mock-ups, GWT, no external dependencies, prioritized); DoD (BDD tests pass, no new Discovery findings, no new Code Quality (formerly AI Mentor Studio) debt, no Service Studio warnings unless approved and documented, DevOps configuration updated); story template (business language, real sample data, impact on previous/next process steps, NFRs, "resolution"); ubiquitous-language glossary |
| OutSystems Ideas 15580 "control where the Service Studio MCP server may be used per environment" | the agent inherits all developer permissions; no LifeTime-level control yet |
| itnext.io "OutSystems Agent Experience: first hands-on with O11 and ODC MCPs" (via search snippets; site blocks automated reads) | name the platform in each request; review proposed changes in Compare and Merge |
| OutSystems forum: "Bring your favorite AI coding tools to OutSystems", "ODC agent toolkit", "Kiro or Claude Code" threads | adoption context only |

## Standards and methods
| Source | Used for |
|---|---|
| Matt Wynne, "Introducing Example Mapping" (cucumber.io blog) and practitioner guides | rules → examples → questions; ~30-minute sessions; every open question has an owner |
| Mike Cohn, SPIDR (Mountain Goat Software) | splitting by Spike, Path, Interface, Data, Rules |
| Agile Alliance glossary (INVEST, DoR, DoD, GWT) | definitions |
| Gherkin practice (Cucumber guides, Automation Panda, SmartBear) | declarative business language; one scenario = one behaviour; independent scenarios |
| Mavin et al., EARS (RE'09) | requirement templates: ubiquitous, WHEN (event), WHILE (state), IF … THEN (unwanted behaviour), WHERE (optional feature) |
| ISO/IEC/IEEE 29148:2018 (secondary summaries) | quality characteristics: necessary, appropriate, unambiguous, complete, singular, feasible, verifiable, correct, conforming; traceability |
| Agent Skills open standard (agentskills.io; Anthropic, Dec 2025) | SKILL.md frontmatter, progressive disclosure, SKILL.md < 500 lines / ~5k tokens, `references/`, `scripts/` |
| Spec-driven development (Martin Fowler's "Understanding SDD: Kiro, spec-kit and Tessl"; GitHub Spec Kit) | requirements → design → tasks files as the agent's durable source of truth |

## Research
| Source | Finding used |
|---|---|
| Ambig-SWE (arXiv 2502.13069, ICLR 2026) | agents proceed without asking unless told to and struggle to tell under-specified from well-specified tasks; actionable questions drive the gain |
| ClarEval (arXiv 2603.00187) | strong coders are weak communicators; ambiguous terminology is the hardest case |
| "Asking What Matters" (arXiv 2604.14624) | more questions plateau or hurt; question quality beats quantity |
| SciTePress 2025 systematic review of user-story quality | ambiguity and missing detail are the most common story defects |

## Eight-skill delivery review — 2026-11-22

- Official: [OutSystems testing guidelines](https://success.outsystems.com/documentation/11/testing_apps/outsystems_testing_guidelines/); [develop for testability](https://success.outsystems.com/documentation/11/testing_apps/develop_for_testability/); [ODC UI testing](https://success.outsystems.com/documentation/outsystems_developer_cloud/testing_apps/web_ui_testing/).
- Standard: [Scrum Guide](https://scrumguides.org/scrum-guide.html); W3C [status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html), [redundant entry](https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html) and [accessible authentication](https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html) where UI criteria apply.
- Engineering recommendations and generalized project observations: source/app baselines, historical identity, complete consumer imports, action-specific fields, mock/live consistency and honest blocked-work reporting. See `references/verification-and-reliability.md`; these recommendations are distinguished from platform facts.

## Added in v1.2.0
| Source | Used for |
|---|---|
| OutSystems/outsystems-mcp, official ODC skill `outsystems` (commit a9d7161, 2026-11-11) | ask which platform before any call when both MCP servers are connected (`RQI-13`) |
| maiurnarendra/outsystems-ai-skills v0.14.1 (MIT): code-review, debugging | two-axis Standards/Spec review, AC verdicts, pre-existing debt, verdict rules (`RQT-12`); diagnose-before-fix pointer (paraphrased) |


## November 2026 cross-skill review (v1.3.0)
- OutSystems product updates: O11 MCP (read GA / write Beta), Traditional-to-Reactive conversion (GA), Performance Analytics for Reactive and Mobile (Beta, linked to Code Quality), OutSystems UI 3.0 (GA, 10 Nov 2026) — https://www.outsystems.com/product-updates
- OutSystems/outsystems11-mcp official skill (contract 2; design notes on edit sessions, timeouts, approvals) — https://github.com/OutSystems/outsystems11-mcp
- Generalized lessons from agent-driven O11 projects (Model API pitfalls, CSS deploy verification); no client details.
