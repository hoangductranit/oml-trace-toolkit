# Clarification log — <epic / story set>

> Phase 2–3 artifact (RQV-05, RQC-01…07). Gate A passes when no Blocker is open and every Major is answered or covered by an accepted assumption.

**Gate A status**: OPEN / PASSED (date, by whom)

## Questions and findings
| ID | Type | Sev | Story / AC / section | Question (closed where possible) | Options | Recommendation | Impact if unanswered | Answer | Answered by / date | Written back to |
|---|---|---|---|---|---|---|---|---|---|---|
| Q-01 | Gap | Blocker | US-01 BR-02 | Who receives a resubmitted request after reassignment? | A: reviewer who returned it · B: current assignee | B | can't design assignment | | | card §7, AC3 |
| Q-02 | Ambiguity | Major | | | | | | | | |

Types: Gap · Ambiguity · Conflict · Assumption · Risk · Dependency · Out of scope. Severity: Blocker · Major · Minor.

## Assumptions (Minor only, shown to the user before build — RQC-06)
| ID | Assumption | Why safe | Accepted by / date | Revisit at acceptance |
|---|---|---|---|---|

## Decisions (RQV-04, RQD-04)
| ID | Conflict / choice | Decision | Rule or person | Date |
|---|---|---|---|---|

## Risks
| ID | Risk | Likelihood | Impact | Mitigation (task/test) | Owner |
|---|---|---|---|---|---|

## Message to the user (batch — RQC-04)
> Lead with blockers. Group by topic. Each question with its recommendation, so the user can answer "agree except Q-4".

**Blocking (need answers before I design):**
1. Q-01 — … Recommend …
**Important (affect data/permissions):**
2. …
**Cross-cutting confirmations:** audit columns · soft delete · confirmation texts · loading states · languages · lookup ownership · role visibility
