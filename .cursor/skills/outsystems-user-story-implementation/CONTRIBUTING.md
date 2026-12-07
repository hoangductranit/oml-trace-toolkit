# Contributing

Thanks for helping improve **outsystems-user-story-implementation**. This repository is an agent skill: Markdown that AI agents (and people) read to analyse, plan, build, test and accept OutSystems user stories. Every change must stay **accurate, sourced, agent-independent and concise**.

## Ways to contribute
- **Propose a rule**: open a "Rule proposal" issue with the problem, the rule, the phase, the severity and a source.
- **Report a wrong or outdated rule**: open a "Bug / inaccuracy" issue and link the source that contradicts it. OutSystems MCP, Mentor and ODC change quickly — say which version you checked.
- **Add a lesson learned**: a real mistake from a real story delivery, written as *what happened → rule*, with no client, project or personal details.
- **Add a story pattern**: a recurring story shape (`references/story-patterns.md`) with the questions to ask, the design it maps to and the tests it needs.
- **Improve tooling**: the story linter (`scripts/check-story.mjs`), the traceability checker (`scripts/check-traceability.mjs`), the consistency checker or the CI workflows.

## Content rules
1. **Cite sources.** New rules need a source in `research/sources.md`, marked Official (OutSystems), Community, Standard/method, or Research. Official OutSystems sources win when they disagree; record the disagreement.
2. **Label uncertainty.** Platform facts you couldn't confirm (versions, Beta status, limits) say "reported" or "verify on your version".
3. **Paraphrase, don't copy.** Summarize documentation in your own words; short quotes only.
4. **No confidential data.** No client or project names, internal hostnames, URLs of private systems, credentials, tokens, phone numbers, national IDs, e-mail addresses or screenshots of private systems. Examples use fictional data and neutral names (`Request_BL`, `Applicant A`, `user@example.com`).
5. **Explain the reason.** One sentence of *why* beats an all-caps MUST.
6. **Agent-independent.** Plain Markdown and zero-dependency Node.js scripts. Tool-specific wording belongs in `adapters/` (or in `references/agentic-delivery.md` for OutSystems MCP).
7. **Stay in scope.** This skill owns the *process and the evidence*. How a layer is written belongs to the companion skills (architecture, backend, frontend, style guide, BPT, CMF); whole-BRD analysis to `outsystems-brd-analysis`. Cite their rule IDs instead of restating them.
8. **Keep SKILL.md small** (under ~250 lines, well under the Agent Skills limit of 500). Details go in `references/`.

## Rule IDs
- Every rule lives in `references/review-checklist.md` as `| ID | Severity | Rule | How to check |`. Lessons live in `references/lessons-learned.md` as `**RLL-nn …**`.
- Groups follow the workflow: `RQA` analysis · `RQV` validation · `RQC` clarification · `RQP` planning · `RQI` implementation · `RQT` testing · `RQD` done & handover · `RLL` lessons.
- **IDs are stable.** Never renumber or reuse an ID. New rules take the next free number in their group. To retire a rule, keep the row and mark it *Deprecated*.
- Severity: **Blocker** (the work can't pass the next gate), **Major** (fix before acceptance), **Minor** (fix or record).
- `scripts/check_skill.mjs` verifies that every cited ID exists; companion IDs are verified when the companion skills sit next to this folder.

## Script changes
- Node.js 16+ and the standard library only. Scripts read local files and make no network calls.
- Every new check needs an example in `scripts/examples/` (the worked example in `examples/` must stay clean) and an expectation in `scripts/test.mjs`.

## Before you open a pull request
```
node scripts/check_skill.mjs    # frontmatter, links, rule IDs, privacy hygiene
node scripts/test.mjs           # both scripts against the examples
```
- Optional private-name scan: put client or project names that must never appear in a git-ignored `.private-names` file (one per line), or set `PRIVATE_NAMES=name1,name2`.
- Update `CHANGELOG.md`. Bump `metadata.version` in `SKILL.md` and `package.json` for releases (semantic versioning: new rules or checks = minor, wording fixes = patch, a changed meaning of existing IDs = major).
- If you changed `adapters/core-rules.md`, copy the block between the BEGIN/END markers into `adapters/AGENTS.md`, `adapters/copilot-instructions.md` and `adapters/cursor/outsystems-user-story-implementation.mdc`.

## Releases (maintainers)
1. Bump the version in `SKILL.md` and `package.json`; add `## <version> — <date>` to `CHANGELOG.md`.
2. Merge to `main`, then tag `v<version>` and push the tag. The release workflow re-runs the checks, verifies the tag matches SKILL.md and the changelog, and attaches the packaged zip.

## Code of conduct
By participating you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

New evidence and handoff rules use the `RQE` prefix. Keep positive and negative traceability fixtures, exit-code checks and documented schema behavior aligned. A passing fixture is not live application evidence.
