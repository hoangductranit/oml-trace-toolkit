# Assessment of v1.0.0 against official standards and community practice (November 2026)

Scope: the `outsystems-user-story-implementation` skill v1.0.0 (SKILL.md, references, templates, scripts, adapters). Sources: `research/sources.md`. Result: v1.1.0.

## 1. What v1.0.0 already matched
| Practice | Source | v1.0.0 |
|---|---|---|
| Understand before building; clarify instead of assuming | Official DoR ("conversations have happened…"), research on agent clarification | Gates A/B, RQC rules |
| Given-When-Then acceptance criteria | Official ("Top-notch acceptance criteria"), Synobsys DoR | RQA-15, linter |
| INVEST, split oversize stories | Official DoR, Synobsys | RQV-07 (no technique) |
| Business rules, business objects, mock-ups referenced | Synobsys DoR/template | Story Analysis Card |
| Validation on the server, logic out of the UI | Official testability anti-patterns 1–2 | Delegated to companions (`VAL-03`, `BLG-06`) |
| Single wrapper per external API | Official anti-pattern 4 | `BIN-01` via companion |
| Verify, don't trust "done from memory" | Official: MCP answers are AI interpretations to verify | RQI-03 |
| Secrets not handled by the agent | Official security page | RQI-08 (incomplete, see G9) |

## 2. Gaps and issues found
| # | Gap / issue | Evidence | Severity | Change in v1.1.0 |
|---|---|---|---|---|
| G1 | No explicit **Definition of Ready / Done**; gates did not include priority, business-process step, test data, impacted existing tests, fits-a-sprint, warnings/Code Quality (formerly AI Mentor Studio)/peer review, DevOps config | Official DoR/DoD lists; Synobsys DoD | Major | `references/definition-of-ready-done.md`; rules RQC-08, RQD-06, RQD-07; DoR/DoD sections in plan and acceptance templates; traceability `priority` + `dod` checks |
| G2 | Clarification was agent → user only; no **three amigos / Example Mapping** structure; rules had no concrete examples | Official three-amigos guidance; Example Mapping | Major | RQA-17 (each rule has a positive and a negative example); analysis-process §5.4; card section "Rules and examples" |
| G3 | AC style rules incomplete: business language (declarative), **no IF/OR inside a scenario**, real sample data, one behaviour per scenario | Official; Gherkin practice; Synobsys template | Major | analysis-process §4.2 rewritten; linter warns on IF/OR/otherwise in a criterion and on UI-mechanics wording; RQA-15 text extended |
| G4 | No **splitting technique** | SPIDR; official "a few too many scenarios → split" | Minor | analysis-process §4.4 (SPIDR); linter info when a story has > 8 criteria |
| G5 | No requirement-quality yardstick beyond INVEST | ISO/IEC/IEEE 29148 | Minor | analysis-process §4.5; RQV-07 extended |
| G6 | "System" requirements and rules had no precise notation; ambiguous terminology is where agents fail most | EARS; ClarEval | Minor | EARS templates for rules and system behaviour (§3.3); glossary rule RQV-08 (ubiquitous language, both languages) |
| G7 | Question budget: v1.0.0 encouraged asking "all" questions; research shows quantity hurts and quality wins | Ambig-SWE, "Asking What Matters" | Minor | RQC-04 text: ask Blockers and Majors, decide Minors by recorded assumption; each question must be actionable and change the design |
| G8 | **Test strategy** was mostly manual E2E; no test levels mapped to the Canvas, no automation decision, no BDDFramework, no test-data management, no mocking, no regression of impacted tests | Official testing guidelines, strategy, BDDFramework; Synobsys ADR-004 | Major | testing-and-acceptance §§2a, 10–12; rules RQP-11, RQT-10, RQT-11; traceability tests get `level` and `automated` |
| G9 | Agent-specific safety not covered: **PII in prompts**, site-property **default values readable by the agent even when Is Secret**, Write-permissions mode, Beta notice for writes, agent inherits developer permissions, ODC confirmation before publish/deploy, platform named in each request | Official security/data-handling, compare-o11-odc, overview; OutSystems Idea 15580; practitioner write-up | Blocker | `references/agentic-delivery.md`; rules RQA-18 (sanitize inputs), RQI-12 (change control); RQI-08 extended (empty secret defaults); linter flags e-mails, phone and ID-like numbers in story text |
| G10 | As-is analysis did not use the **official read capabilities** (module overview, dependency map, validation reads) nor note their limits (consumer modules outside the map; interpretations to verify) | Official understand-a-module, prompt blueprints | Major | Phase 0 steps and RQV-03/RQP-05 guidance; agentic-delivery §2 |
| G11 | Artifacts lived "in files" but no **spec-pack** convention, so another agent could not resume a story reliably | Spec-driven development (Kiro, Spec Kit); multi-agent compatibility goal | Major | RQP-10 (persisted spec pack, single source of truth, resumable hand-off); folder convention in SKILL.md |
| G12 | **Develop for testability** missing from build: meaningful widget names, rules testable at core level, mocking points | Official develop-for-testability | Minor | RQI-11; implementation-guide §10 |
| G13 | No guidance when **ODC Mentor** is used to generate from requirement documents | Official Mentor pages | Minor | agentic-delivery §5 (images/tables ignored at release → convert to text; review generated model against the card) |
| G14 | Official **OutSystems skill for O11** not referenced for Model API work | Official get-started | Minor | SKILL.md companion list + agentic-delivery §1 |
| G15 | Script gaps: no PII check, no IF/OR check, no criteria-count check; traceability ignores priority, test level, DoD | — | Minor | scripts extended; tests extended |
| G16 | `check_skill.mjs` didn't check links into `research/` | — | Minor | path check extended |

## 3. Recommendations beyond the skill (for teams using it)
1. Set the Service Studio **Write permissions** to the default *Manual review in Compare and Merge* as a team standard; allow auto-merge only in personal sandboxes.
2. Keep site-property **defaults empty** for secrets; set values per environment in Service Center.
3. Run refinement as a short **three-amigos / Example Mapping** session (PO/BA, developer, QA — or the agent playing developer and QA roles with the human as PO), time-boxed to ~30 minutes per story.
4. Adopt **BDDFramework** test modules for BL use cases with Gherkin scenarios taken from the ACs; keep UI tests for critical journeys only.
5. Add "no new AI Mentor Studio findings, no unexplained Service Studio warnings" to the team DoD.
6. Keep a **project glossary** (EN/AR) and use its terms for entity, status and role names.
7. Until LifeTime offers per-environment MCP control, restrict agent sessions to Development by policy.

## 4. Not changed (by design)
- Rule IDs from v1.0.0 keep their numbers; new rules are appended.
- Layer-specific "how" stays in the companion skills.
- Gates stay at three; DoR is Gate A's checklist, DoD is Gate C's.
