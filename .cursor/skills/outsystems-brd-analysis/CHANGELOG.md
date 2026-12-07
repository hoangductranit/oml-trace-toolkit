# Changelog

## Unreleased — cross-skill delivery review (2026-11-22)

- Connected requirements, domain implementation and runtime evidence through stable IDs and versioned handoffs.
- Added domain acceptance guidance, template evidence fields and sourced review checks.
- Hardened traceability validation and corrected approval, source-precedence and completion guidance; added regression fixtures.


All notable changes to this skill. Rule IDs are stable: new rules get new numbers, retired rules are never reused.

## 1.3.0 — 2026-11-22
Cross-skill review: recent OutSystems changes (Convert to Reactive GA, Performance Analytics Beta, OutSystems UI 3.0 GA, Code Quality as the current name of AI Mentor Studio, O11 MCP contract 2 and governance) and lessons from agent-driven projects.
- New rules: `BRI-10`, `BRM-13`, `BRR-09`.
- Companion table adds **outsystems-ai-mentor** for end-to-end delivery.

## 1.2.0 — 2026-11-22
Prepared for public release on GitHub. No rule changes.
- README rewritten for public use: badges, why, what you get, install for Claude Code / Claude.ai / API / AGENTS.md readers / Cursor / Copilot / multi-agent, example prompts, process, layout, scripts, rule groups with counts, sources, companion skills, versioning, disclaimer.
- Added CONTRIBUTING (with strict rules against committing real BRD content), CODE_OF_CONDUCT, SECURITY, THIRD_PARTY_NOTICES, issue templates (inaccuracy, rule proposal), PR template.
- Added CI (Node 16/20/22: consistency check, script tests, clean examples, evals JSON, packaging smoke test) and a tag-driven release workflow that checks SKILL.md, package.json and CHANGELOG versions and attaches the packaged zip.
- `.gitignore` keeps real requirements and analysis outputs (`local/`, `work/`, `*.local.*`, Office and PDF files) and the private-name list out of the repository; `.gitattributes` keeps repository plumbing out of the release zip.
- `check_skill.mjs` now also checks the public-repository files, the `.private-names` ignore rule, README relative links and the package.json version.
- Privacy scan: no client names, personal data, local paths or credentials.

## 1.1.0 — 2026-11-22
Research update against official OutSystems material (Project Delivery Playbook, Initiation-phase guidance, Architecture Canvas design guide, ODC agentic-development docs), requirements-engineering standards (ISO/IEC/IEEE 29148 smells, INCOSE, EARS, NASA ARM) and community practice (Example Mapping, SPIDR, story mapping, Gherkin, Synobsys DoR). Details in `research/assessment-2026-11.md`.
- **New rules (15)**: BRI-08 stakeholders and decision authority, BRI-09 no personal data in inputs to AI tools, BRX-16 personas, BRX-17 business process map, BRQ-15 language smells, BRQ-16 compound requirements, BRC-08 Example Mapping, BRS-08 story map and MVP line, BRS-09 story size and SPIDR, BRS-10 declarative criteria, BRM-11 Canvas concept disclosure, BRM-12 ODC and agent-ready specs, BRR-06 blueprint check, BRR-07 Definition of Done, BRR-08 standard delivery risks. 83 rules; existing IDs unchanged.
- **New reference**: `delivery-and-discovery.md` (Initiation outputs, goals funnel, personas, process, story map, roles, risk cycle, DoR/DoD).
- **Updated references**: quality checks (smells, EARS patterns), clarification and gates (Example Mapping, extended DoR, blueprint check), stories and tasks (SPIDR, story size, Gherkin style), OutSystems mapping (concept disclosure, ODC mapping, agent specs, risk catalogue), extraction catalog (stakeholders, personas, process, entity-first data), analysis process.
- **New templates**: `story-map.md`, `agent-requirements-spec.md`; report, story, register and plan templates extended.
- **Lessons**: BRL-21…26 (official and community sources).
- **Scripts**: `scan-brd.mjs` detects loopholes, superlatives, comparatives, open-ended terms, weak phrases, vague pronouns, negative statements, compound statements and UI mechanics in scenario steps; `check-traceability.mjs` checks decision authority, success criteria, story-map coverage and story size. 28 tests.

## 1.0.0 — 2026-11-22
First release.
- Eight-phase process: intake, read-only discovery, extraction, challenge, clarification gate, stories and tasks, OutSystems mapping and plan, readiness and hand-off.
- 68 rules in eight groups: BRI (intake), BRX (extraction), BRQ (quality), BRC (clarification), BRS (stories and tasks), BRM (mapping), BRT (traceability), BRR (readiness). Prefixes chosen not to collide with the sibling skills (outsystems-user-story-implementation uses RQ* and RLL).
- References: analysis process, brownfield discovery, extraction catalog, quality checks, clarification and gates, stories and tasks, OutSystems mapping, ten recurring requirement patterns, lessons BRL-01…20, review checklist.
- Templates: analysis report, requirements register (Markdown and JSON shape), clarification log, user story, implementation plan, traceability matrix.
- Scripts (Node 16+, no packages): `scan-brd.mjs` (vague terms, placeholders, truncated sources, dangling references, missing sections, table gaps, duplicate and colliding criterion IDs, hard-coded values, unquantified NFRs, stories without criteria or negative cases, status-name drift), `check-traceability.mjs` (orphans, missing criteria and tasks, uncovered NFRs, Blockers on Ready stories, layer/module mismatches), `check_skill.mjs`, `test.mjs`.
- Lessons generalized from real enterprise BRDs (approval workflows, cross-sector change requests, an executive 360° dashboard, an external secure file request). The scanner was calibrated on those documents locally; none of their content is included.
- Hand-off to outsystems-user-story-implementation for per-story delivery.
