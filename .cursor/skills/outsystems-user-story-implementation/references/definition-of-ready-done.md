# Definition of Ready and Definition of Done

The checklists behind Gate A (ready to plan) and Gate C (accepted). They merge the official OutSystems lists ("Test automation in the delivery lifecycle"), the Synobsys community standard and this skill's rules. A project's own DoR/DoD wins where it is stricter; record differences as decisions.

## 1. Definition of Ready — Gate A (`RQC-08`)
A story is ready to plan when every line is true or explicitly waived by the product owner.

| # | Item | Rule |
|---|---|---|
| R1 | Written as "As a <role>, I want <capability>, so that <benefit>" | `RQA-05` |
| R2 | Meets INVEST; oversize stories split (SPIDR) | `RQV-07` |
| R3 | Prioritized (MoSCoW or the project scale) | `RQC-08` |
| R4 | Mapped to a step of the business process and its domain; impact on the previous/next steps known | `RQA-02`, `RQV-02` |
| R5 | Business context and value clear | `RQA-05` |
| R6 | Business rules listed, each with examples that satisfy and break it | `RQA-08`, `RQA-17` |
| R7 | Business objects (entities) named in the glossary terms | `RQA-10`, `RQV-08` |
| R8 | Acceptance criteria in Given/When/Then, business language, functional **and** non-functional | `RQA-14`, `RQA-15` |
| R9 | Mock-up / prototype reviewed when the UI changes | `RQA-13` |
| R10 | Validated by the business (open Blocker/Major questions answered) | `RQC-03` |
| R11 | Test scenarios and their level captured; meaningful **fictional** test data available | `RQP-11`, `RQT-11`, `RQA-18` |
| R12 | Existing tests and screens possibly impacted identified for review | `RQP-05`, `RQT-10` |
| R13 | No external dependency blocks completion (or it has an owner and date) | `RQA-16` |
| R14 | Estimated and fits one iteration | `RQP-09` |

## 2. Definition of Done — Gate C

### 2.1 Task done
- Built to the companion standards; named, described, in the right folder.
- Read back and validated; published **without broken references**; no new warnings (hidden warnings only with approval, documented in the element).
- Developer-tested (component level where planned).
- Peer-reviewed (human or a second review pass against `references/review-checklist.md` and the companion checklists).

### 2.2 Story done (`RQT-07`, `RQD-01`…`RQD-07`)
| # | Item | Rule |
|---|---|---|
| D1 | All tasks done; traceability matrix complete | `RQI-10`, `RQP-07` |
| D2 | Every criterion in accepted scope Pass with evidence; Changed/Dropped items need scope decisions, and unresolved criteria keep Gate C false | `RQT-07` |
| D3 | Planned automated tests (e.g. BDDFramework) written and passing; impacted existing tests updated and passing; no regression | `RQT-10` |
| D4 | Negative, role-journey, data-effect and language tests done | `RQT-03`…`RQT-06` |
| D5 | No new Code Quality (formerly AI Mentor Studio) (Code Quality) findings; no new unexplained Service Studio/TrueChange warnings | `RQD-06` |
| D6 | Usability and performance checked to the level the story's NFRs require | `RQA-14` |
| D7 | Configuration, deployment and DevOps notes updated (site properties per environment, timers, Light BPT, roles, data migration) | `RQD-02`, `RQD-06` |
| D8 | Demonstrated to the PO/business; feedback recorded | `RQD-07` |
| D9 | Acceptance report written; manual steps and follow-ups listed | `RQD-01`…`RQD-05` |

### 2.3 Iteration done (for the team, not the agent alone)
All stories done; deployed to the test environment via LifeTime and passed system tests; deployment and configuration changes documented and communicated (`OPS-01`, `OPS-05`, `OPS-06`).

## 3. How the agent uses these lists
- Put the DoR table in the implementation plan (status per row) before asking for Gate B; put the DoD table in the acceptance report.
- Encode `priority` and the `dod` object in `traceability.json` so `scripts/check-traceability.mjs` can check them.
- A waived row needs who waived it and why — never silently skip one.
