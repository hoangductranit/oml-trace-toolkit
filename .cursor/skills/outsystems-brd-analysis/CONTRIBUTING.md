# Contributing

Thanks for helping improve **outsystems-brd-analysis**. This repository is an agent skill: Markdown that AI agents (and people) read to analyse business requirements before OutSystems design and build. Every change must stay **accurate, sourced, agent-independent and concise**.

## Ways to contribute
- **Propose a rule**: open a "Rule proposal" issue with the problem, the rule, the severity and a source.
- **Report a wrong or outdated rule**: open a "Bug / inaccuracy" issue and link the source that contradicts it.
- **Add a lesson learned**: a real analysis mistake from a real project, written as *problem → cause → rule*, with no client or personal details.
- **Add a requirement pattern**: a recurring enterprise requirement shape with its signals, questions and OutSystems mapping (`references/requirement-patterns.md`).
- **Improve tooling**: the BRD scanner (`scripts/scan-brd.mjs`), the traceability checker (`scripts/check-traceability.mjs`), the consistency checker or the CI workflows.

## Content rules
1. **Cite sources.** Every new rule needs a source in `research/sources.md`: official OutSystems material, a recognized standard (ISO/IEC/IEEE 29148, BABOK, INCOSE…), community practice, or a generalized project lesson. Official sources win when they disagree; record the disagreement.
2. **Paraphrase, don't copy.** Summarize sources in your own words; short quotes only.
3. **No confidential data. This matters more here than anywhere.** BRDs are full of client names, organization names, people, national IDs, amounts and internal URLs. Never commit real BRD text, real sample records, client or organization names, internal hostnames, credentials or screenshots of private systems. Generalize: "a social-benefits platform", "a block list", "a change request". Use fictional examples (`Vendor_CS`, "Procurement Director").
4. **Explain the reason.** Agents follow rules better when they know *why*. One sentence of reasoning beats an all-caps MUST.
5. **Agent-independent.** Plain Markdown and zero-dependency Node.js scripts. Tool-specific wording belongs only in `adapters/`.
6. **Stay in scope.** This skill owns analysis and planning. Module placement belongs to **outsystems-architecture**, how code is written to the conventions skills, per-story delivery to **outsystems-user-story-implementation**. Cite their rule IDs instead of restating them.
7. **Keep SKILL.md small** (under ~250 lines). Details go in `references/`; SKILL.md points to them.

## Rule IDs
- Every enforceable rule lives in `references/review-checklist.md` as `| ID | Severity | Rule | Fix |`. Lessons live in `references/lessons-learned.md` as `**BRL-nn …**`.
- **IDs are stable.** Never renumber or reuse an ID. New rules take the next free number in their group (`BRI`, `BRX`, `BRQ`, `BRC`, `BRS`, `BRM`, `BRT`, `BRR`). To retire a rule, keep the row and mark it *Deprecated*.
- Severity: **Blocker** (the build would be wrong or unsafe), **Major** (likely rework), **Minor** (quality).
- If a script checks the rule, tag it `[scan]` (BRD scanner) or `[trace]` (traceability checker).
- Cited companion-skill IDs are validated against the ranges in `scripts/check_skill.mjs`. Update those ranges when a companion skill adds IDs.

## Script changes
- Scripts use Node.js 16+ and the standard library only. They read local files and make no network calls.
- Regular expressions must not use nested quantifiers on repeated characters (a "____" divider line once made the scanner hang); `scripts/test.mjs` has a performance guard.
- Every new check needs a case in `scripts/examples/` (good examples stay clean; bad examples trigger it) and an expectation in `scripts/test.mjs`. Example BRDs are synthetic; never paste real ones.

## Before you open a pull request
```
npm test     # node scripts/check_skill.mjs && node scripts/test.mjs
```
- `check_skill.mjs` validates frontmatter, links, rule IDs, adapters and hygiene, and fails on e-mail addresses, IP addresses, local user paths and credential-like strings. To also screen private names, list them in a git-ignored `.private-names` file (one per line) or the `PRIVATE_NAMES` environment variable.
- Update `CHANGELOG.md`. Bump `metadata.version` in `SKILL.md` and `version` in `package.json` together for releases (new rules or checks = minor, wording fixes = patch, a changed meaning of existing IDs = major).
- If you changed `adapters/core-rules.md`, copy the same block (between the BEGIN/END markers) into `adapters/AGENTS.md`, `adapters/copilot-instructions.md` and `adapters/cursor/outsystems-brd-analysis.mdc`. The checker fails if they differ.

## Releases (maintainers)
1. Bump the version in `SKILL.md` and `package.json`, and add `## <version> — <date>` to `CHANGELOG.md`.
2. Merge to `main`, then tag `v<version>` and push the tag. The release workflow re-runs the checks, verifies the tag matches SKILL.md, package.json and the changelog, and attaches the packaged zip.

## Code of conduct
By participating you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

New evidence and handoff rules use the `BRE` prefix. Keep positive and negative traceability fixtures, exit-code checks and documented schema behavior aligned. A passing fixture is not live application evidence.
