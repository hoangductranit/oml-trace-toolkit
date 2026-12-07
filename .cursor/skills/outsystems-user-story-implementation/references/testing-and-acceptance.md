# Testing and acceptance (Phases 6–7)

How to prove a story is done, fix what isn't, and hand it over. Test-case template: `templates/test-cases.md`; final report: `templates/acceptance-report.md`.

## 1. Preconditions for testing (`RQT-01`)
- List per module: merged? published? version/time. Test only published code.
- Clear the browser cache / hard reload before each pass (`RLL-20`).
- Test users for every role in the story, signed in by the user (the agent never types passwords).
- Test data: dedicated records; note any shared records you will change and ask first if the change is irreversible or visible to others (`RQT-09`).
- Integrations reachable; non-production overrides (test recipient, sandbox endpoints) set and noted.

## 2. Test levels and automation (`RQP-11`, `RQT-10`)
Choose the level per criterion when planning, following the testing pyramid mapped to the Canvas (official OutSystems testing guidelines):

| Level | What it proves | OutSystems target | Tool |
|---|---|---|---|
| Component (unit) | a business rule, validation, transition, calculation | public BL actions (server); client actions | **BDDFramework** (server) / BDDFramework Client-Side, Gherkin scenarios from the ACs, in a separate test app (`TST-01`, `TST-04`) |
| Integration / API | a wrapper or exposed API honours its contract and failure modes | `_IS` actions, `_API` endpoints | BDDFramework, Postman/Newman or similar, with mocks |
| UI journey (E2E) | a role's path across screens | Front_End screens | manual, or Selenium/Playwright-style scripts for critical journeys only |
| Non-functional | performance, security, accessibility | the running app | load tool, security scan, accessibility checker |
| Smoke | the release works in PRE/PRD | key screens and integrations | runbook steps |

Rules first at component level: a rule tested only through the UI is expensive and brittle (official anti-patterns "validations at the UI level only", "business logic at the UI level"). Decide what to **automate** by risk (usage × impact), value, cost and defect history; automate regression-critical rules and journeys, keep one-off checks manual. In legacy apps that aren't testable, test the critical journeys at UI level and plan refactoring.

## 2b. Deriving test cases (`RQT-02`)
Each AC → at least one test case:
```
TC-03  (US-01 AC2 — Mandatory removal reason)
Role: Section Head (user: <test user A>)    Data: applicant in Awaiting Reapplication
Steps: open entry list → "Request to Remove Block" → leave Reason empty → "Submit for Approval"
Expected: submit blocked; inline message "<text EN/AR>" beside Reason; no request row created
Evidence: screenshot; query shows 0 new rows
```
Expected results come from the AC's Then and from the analysis card (messages, statuses, history texts) — never from what the build does.

## 3. The standard negative set (`RQT-03`)
For every write action in the story:

| Case | Expected |
|---|---|
| User without the role | action not visible; direct call refused by server |
| Another user's record (change id in URL/input) | refused / not found; nothing leaked |
| Wrong state (decide twice, edit after approval) | refused with a clear message; no change |
| Invalid / missing input | field messages; server re-validates (bypass the client to check when possible) |
| Double click / two tabs | one effect only |
| Concurrent edit or pick | one wins, the other gets a conflict/read-only view |
| Integration failure / timeout | story's failure behaviour; data consistent; retry possible |
| Deep link to a detail screen | loads by id; handles not found / not allowed |
| Back / cancel | no partial save; list keeps filters |

## 4. Role journeys (`RQT-04`)
Walk each actor end to end with their real user: start at the entry point → do the action → see the result → return where they came from. Then the next actor picks it up. Record each step. Typical breaks: no access to the return screen (`RLL-13`), panel visible to a role that can't act (`RLL-14`), menu entry for the wrong role.

## 5. Data checks (`RQT-05`)
After each action: status and assignee; history/trail entry (text, actor, time, comment, from/to); audit columns; notification records/sent messages; side effects in other modules ran exactly once; nothing written when the action failed; no tokens or personal data in integration/error logs (`RLL-23`).

## 6. Localization (`RQT-06`)
Switch language: labels, statuses (from data), messages, confirmations, notifications, history texts; RTL layout (alignment, icons, timeline, tables); dates/numbers. Missing translations are defects or manual steps with the string list.

## 7. Defects (`RQT-08`)
`D-nn | TC | Severity | Observed | Expected | Cause | Fix (element) | Re-test result | Regression run`. Fix the cause, re-test the failing case, then re-run every AC that touches the changed element. Defects caused by unclear requirements go back to the clarification log. Diagnose before fixing: exact symptom, evidence, one falsifiable hypothesis at a time, reproduction in Development (the architecture skill's debugging guide, `OPS-09`).

## 7b. Code review: Standards and Spec, kept apart (`RQT-12`)
Before Gate C, review the code changed for the story along two **independent** axes (adapted from a community review method; paraphrased):
| Axis | Question | Inputs |
|---|---|---|
| **Standards** | Is it built the way the house builds OutSystems code? | the changed elements and the companion checklists only — **not** the story |
| **Spec** | Does it do what the story asks, no more and no less? | the changed elements and the story/ACs |
- **Scope**: OutSystems has no diff. Build the scope from the elements the user names, then the plan and the traceability matrix; never guess. Write the scope (module → elements) at the top of the review.
- **Spec verdict per AC**: **Met** (cite element › node), **Partly met**, **Not found**, **Needs testing** (UI behaviour, timing, environment data — give steps). Never mark Met because a name suggests it: read the flow. Also report **out-of-scope changes** and **risks the spec implies** (missing validation, role checks, empty or not-found cases).
- **Standards findings** cite element › node, the rule ID and a concrete fix. Mark findings unrelated to the story as **(pre-existing?)** and recommend a separate technical-debt item.
- **Verdict**: **Blocked** — any Blocker finding, any TrueChange error, or any AC Not found; **Needs changes** — any Major finding or Partly met AC; **Ready** — only Minor findings and Needs-testing items (still listed for testing). Pre-existing findings count only when Blocker.
- With sub-agents, run the axes in parallel; otherwise do Standards first, write it down, then Spec. The review is read-only: fixes come after the report, only those the user picks.

## 8. AC status values (`RQT-07`)
- **Pass** — run in the published app; evidence recorded.
- **Fail** — run, didn't meet the AC; defect id.
- **Blocked** — couldn't run (missing access, integration down, manual step pending); owner and next step.
- **Not tested** — not run; reason.
- **Changed** — AC changed by an agreed decision (`D-nn`); test the new version.
Never mark Pass from the model, from memory, or from a different environment.

## 8b. Measured NFRs (`RQT-13`)
Performance and responsiveness criteria pass only with a number measured against the stated target: Performance Analytics (Beta, manual activation; client, network and server breakdowns and APDEX scores for Reactive and Mobile, linked to Code Quality) where enabled, otherwise browser Performance/Network timings and screen-request logs. Record the environment, data volume and the number.

## 9. Test data (`RQT-11`, `RQA-18`)
- **Fictional** data only in test cases, prompts and the spec pack; never copy real people's names, IDs, phones or e-mails from production or shared environments.
- **Master data** (statuses, lookups, configuration) by an idempotent bootstrap/ensure action; **test-specific data** created in setup and removed in teardown, so each test can run again. Time-dependent data that can't be created is searched in setup ("best effort") and the test fails clearly if it isn't found.
- Avoid production database clones (sanitization, LifeTime re-registration, lead time); if one is unavoidable, it must be sanitized first.
- List any shared record the test changes; ask before irreversible changes (`RQT-09`).

## 10. Mocking integrations
External systems in tests go through the `_IS` wrapper's **mock point**: a domain mocking module (or wrapper logic) that returns test responses when mocking is on, with a site property that **disables mocking entirely** in production. Plan which tests use the real sandbox (to prove the integration, `RQI-05`) and which use mocks (to test failure paths repeatably).

## 11. Regression
Identify existing tests and screens the change may affect during planning (DoR R12); re-run them and the ACs that touch changed elements before acceptance (`RQT-10`). Platform impact analysis (TrueChange, LifeTime) catches broken references, not changed behaviour.

## 12. Acceptance and handover (`RQD-01`…`RQD-07`)
Check the Definition of Done (`references/definition-of-ready-done.md` §2) and put its table in the report.
The acceptance report contains:
1. Summary: story IDs, scope sentence, overall status.
2. AC matrix with status and evidence.
3. What was built: modules and elements by layer (and what changed in existing/shared modules).
4. Defects and fixes.
5. Decisions and deviations (with who approved).
6. Open questions and Blocked items with owners.
7. **Manual steps** for the user: publish order, dependencies to add, translations (string table), secret values, roles to assign, config values per environment, test overrides to clear before go-live (`RLL-24`).
8. Test data created (and whether to clean it).
9. Follow-up story candidates.
Run `node scripts/check-traceability.mjs <file> --phase accept` and include its result.
