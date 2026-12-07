# Changelog

All notable changes to this skill. Rule IDs are stable: new rules get new numbers, retired rules are never reused.

## 1.3.0 — 2026-11-22
Cross-skill review: recent OutSystems changes (Convert to Reactive GA, Performance Analytics Beta, OutSystems UI 3.0 GA, Code Quality as the current name of AI Mentor Studio, O11 MCP contract 2 and governance) and lessons from agent-driven projects.
- New rules: `RQD-08`, `RQT-13`.
- SKILL.md points to the shared Service Studio MCP reference (architecture `OPS-10`) with this domain's MCP pitfalls.
- Companion table adds **outsystems-ai-mentor** for end-to-end delivery.
- "AI Mentor Studio" now named Code Quality (formerly AI Mentor Studio) in 11 file(s).

## 1.2.0 — 2026-11-22
Ideas adopted after reviewing the official OutSystems ODC MCP skills and a third-party skills collection (maiurnarendra/outsystems-ai-skills, MIT; paraphrased).
- `RQT-12`: two-axis code review (Standards vs Spec) with AC verdicts, out-of-scope changes, pre-existing debt kept apart and verdict rules — `testing-and-acceptance.md` §7b.
- `RQI-13`: ask which platform before any OutSystems call when both the O11 and ODC MCP servers are connected.
- Defects: diagnose before fixing, citing the architecture skill's debugging method (`OPS-09`).
- Adapters updated.

### Also in this release: cross-skill delivery review (2026-11-22)
- Connected requirements, domain implementation and runtime evidence through stable IDs and versioned handoffs.
- Added domain acceptance guidance, template evidence fields and sourced review checks.
- Hardened traceability validation and corrected approval, source-precedence and completion guidance; added regression fixtures.

## 1.1.1 — 2026-11-22
Prepared for public release on GitHub. No rule changes.
- README rewritten for public use: badges, what you get per phase, install per agent, example prompts, spec pack, layout, scripts, rule groups, sources, companion skills, versioning, disclaimer.
- Added CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, THIRD_PARTY_NOTICES, issue forms (inaccuracy, rule proposal), PR template.
- Added CI (consistency check, script tests, clean worked example, evals JSON, packaging smoke test) and a tag-driven release workflow that publishes the packaged zip.
- Privacy scan: no client or project names, personal data, local paths or credentials.

## 1.1.0 — 2026-11-22
Research update: official OutSystems documentation (OutSystems MCP / agentic development, testing guidelines, develop-for-testability, test automation in the delivery lifecycle, BDDFramework, Mentor), OutSystems community standards (Synobsys DoR/DoD/story template/ADRs, forum and Ideas), Example Mapping, SPIDR, Gherkin practice, EARS, ISO/IEC/IEEE 29148, the Agent Skills standard, spec-driven development, and 2026 studies on agent clarification. Details: `research/assessment-2026-11.md`; sources: `research/sources.md`.
- **New references**: `definition-of-ready-done.md` (Gate A/C checklists), `agentic-delivery.md` (MCP O11/ODC reads and writes, PII and secret defaults, change control, Mentor, question budget, spec pack, multi-agent hand-off).
- **New rules**: RQA-17 (examples per rule), RQA-18 (sanitized agent inputs), RQV-08 (glossary), RQC-08 (Definition of Ready), RQP-10 (spec pack), RQP-11 (test strategy per AC), RQI-11 (testability), RQI-12 (agent change control), RQT-10 (automated component tests + regression), RQT-11 (test data and mocks), RQD-06 (technical DoD), RQD-07 (demo / business acceptance). Reworded: RQA-15, RQV-07, RQC-04.
- **Lessons**: RLL-28…30 (community/vendor-reported).
- **Process**: Example Mapping / three amigos in Phase 3; EARS for rules; SPIDR splitting; ISO 29148 quality check; hand-off from `outsystems-brd-analysis`; official OutSystems skill for O11 named for Model API work.
- **Templates**: card (priority, process step, rules with examples, test level, glossary), plan (DoR table, test strategy, agent change control), acceptance report (DoD table, agent change list), test cases (level, automated), traceability (priority, test level, automated, specPack, dod); new `glossary.md` and `spec-pack-readme.md`.
- **Scripts**: `check-story.mjs` flags branching (IF/OR) criteria, UI-scripted criteria, oversize stories and personal data; `check-traceability.mjs` checks priority, test levels, automation decisions, spec pack and the Definition of Done; `check_skill.mjs` cross-checks `outsystems-brd-analysis` IDs and `research/` links; tests 17 → 20.

## 1.0.0 — 2026-11-22
First release.
- **Workflow**: 7 phases (Intake, Understand, Validate, Clarify, Plan, Build, Verify, Accept) with 3 gates (clarified, approved to build, accepted).
- **Rules**: RQA-01…16 (analysis), RQV-01…07 (validation), RQC-01…07 (clarification), RQP-01…09 (planning), RQI-01…10 (implementation), RQT-01…09 (testing), RQD-01…05 (done and handover).
- **Lessons**: RLL-01…27 from real OutSystems story deliveries (anonymized).
- **References**: analysis process, requirements validation (incl. a compact whole-BRD pass), 12 OutSystems story patterns, story-to-design mapping, layer-by-layer implementation guide, testing and acceptance.
- **Templates**: story analysis card, clarification log, implementation plan, test cases, acceptance report, traceability JSON.
- **Scripts**: `check-story.mjs` (story linter), `check-traceability.mjs` (plan/build/accept checks), `test.mjs`, `check_skill.mjs` (frontmatter, links, rule IDs incl. companion cross-check, privacy scan).
- **Adapters**: AGENTS.md, Copilot instructions, Cursor rule.
- **Example**: anonymized maker-checker story set with walkthrough and traceability.
