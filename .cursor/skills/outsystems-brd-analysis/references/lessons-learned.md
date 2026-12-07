# Requirements lessons learned (BRL)

Collected from enterprise OutSystems 11 Reactive projects (approval workflows, case requests between sectors, executive 360° dashboards, external secure file exchange, government e-services). Names are generalized; no client data. Each lesson: problem → cause → rule. Add new lessons at the end with the next number; never renumber.

## Scope and starting point
- **BRL-01 An existing list was rebuilt.** The requirement added a "request removal" action to an existing list; the agent planned a new list screen and menu entry. The user: "you misunderstood — it starts from the button." *Cause*: the enhancement signals ("Currently…", the live screen URL, "rename the button") were read as background. *Rule*: classify the work first; for an enhancement, name the starting screen and action and confirm it (`BRI-03`).
- **BRL-02 A shared front end was changed.** Work touched another team's front-end module that the request never mentioned; the user had to say "don't change anything there". *Rule*: write the do-not-modify boundary in the analysis and in every nearby task; clone a menu rather than edit a shared portal when asked (`BRI-03`, `BRM-09`).
- **BRL-03 The wrong master-data module was used.** Two person entities existed; the agent picked one by name. The user named the other. *Rule*: when two candidates exist, it is a Blocker question (`BRC-01`, `BRM-09`).
- **BRL-04 "Use the existing integration" was taken as "it works".** The SSO route through a shared connector, the SMS gateway and the antivirus service each needed investigation; only one SMS gateway actually delivered. The BRD itself said not to assume any integration works without testing. *Rule*: verify every integration in the target environment in a spike before the plan depends on it (`BRM-05`).

## Rules and data
- **BRL-05 Business constants were coded as literals.** A deduction amount and a minimum floor from the BRD were hard-coded; they changed in the next policy update. *Rule*: question every amount, threshold and period; default to a config entity (`BRQ-09`, `BRM-04`).
- **BRL-06 A dependency on an unbuilt module was hidden.** An approval path had to create a request in a module that did not exist yet; it was stubbed late. *Rule*: list cross-module dependencies in the analysis, agree the stub and its status, and tell the user (`BRX-10`).
- **BRL-11 Fields with unknown sources were nearly invented.** A dashboard listed ~200 fields from many systems; some had no known table. *Rule*: produce a source mapping first; mark unknown sources `NOT FOUND`, keep a mock behind a switch, resolve before release (`BRX-08`, `BRQ-14`).
- **BRL-12 Household totals were shown as personal amounts.** The same dashboard mixed person-level and household-level money values. *Rule*: record the grain of every measure and show it in the UI (`BRX-08`, `BRX-13`).

## Document defects found in real BRDs
- **BRL-07 Duplicate criterion IDs.** Two stories in one document both had an "AC04" with different meanings; test results were filed against the wrong one. *Rule*: keep source IDs, but give register IDs that are unique; report duplicates (`BRQ-05`).
- **BRL-08 One status table, two state machines.** A table listed the request's statuses and the applicant's statuses together. *Rule*: one transition table per record type (`BRX-05`, `BRQ-04`).
- **BRL-09 BRD and backlog disagreed.** The signed BRD named a status "Pending"; the backlog item named it "Waiting for the open case"; the BRD said email, the backlog said email and in-app. *Rule*: compare sources item by item and ask which wins (`BRQ-03`, `BRI-02`).
- **BRL-10 References to things that did not exist.** "See the Permission List section" (absent), a missing table number, "role TBC". *Rule*: resolve every reference and placeholder or raise it (`BRQ-05`, `BRQ-12`).
- **BRL-13 A pasted requirement was truncated.** Requirements pasted from webmail ended in "[Message clipped]"; the remaining stories were missed. *Rule*: check each source is complete before analysing (`BRI-01`).

## Validation and UI
- **BRL-14 82 stories were the real test suite.** A large set of pasted stories with "try these and fix what fails" was best handled as an acceptance catalogue (one row per criterion, result, evidence), which exposed backend gaps and UI blocked by dependencies. *Rule*: trace criteria to evidence (`BRT-01`).
- **BRL-15 The UI ignored the wireframe.** A list screen built from defaults was rejected; the user expected the wireframe and the UX of an existing screen. *Rule*: record the binding UI reference before building (`BRX-15`, `BRM-08`).
- **BRL-17 Recommended label changes were requirements.** "Rename Remove Block to Request to Remove Block; rename Confirm to Submit for Approval" sat under "Recommended UI change" and was nearly skipped. *Rule*: UI renames and messages in a BRD are requirements with both languages (`BRX-12`).

## Working with the user
- **BRL-16 Building started during "discuss first".** The user said "let's discuss first, don't execute" and "give me the steps without details"; any write at that point is unwanted. *Rule*: analysis and plan only until an explicit go-ahead (`BRC-06`).
- **BRL-18 Manual platform steps surfaced late.** Dependencies that automation could not add, publish order and role assignment blocked progress repeatedly ("done" was said before the dependency was really applied). *Rule*: list manual steps in the plan per phase, and verify them before continuing (`BRM-10`).

## Security and audit
- **BRL-19 Sensitive reads were not in the original plan.** A management dashboard required auditing every search, section viewed and export; the first plan audited writes only. *Rule*: treat reads of sensitive data as audit events when the BRD says so (`BRX-14`, `BRM-07`).
- **BRL-20 Template access was broader than intended.** A template attached to a request had to be downloadable only by the verified external person, not by anyone with the link. *Rule*: for every file or link, state who may access it and how that is verified (`BRQ-11`).

## From official guidance and community practice (research, November 2026)
These come from OutSystems delivery material, ODC documentation and requirements-engineering practice (see `research/sources.md`), not from our own projects.
- **BRL-21 Fixing the interpretation is cheaper than fixing the app.** ODC's app generator shows a blueprint (entities, relationships, roles, screens, state flows) for review before it generates anything, because correcting a wrong interpretation afterwards costs far more. *Rule*: show the interpreted model and get a yes before any build, whoever builds (`BRR-06`).
- **BRL-22 A product owner without authority stalls delivery.** The official delivery playbook warns that a PO who must defer decisions, or features and data owned by another team, cause delays. *Rule*: record who decides each question and log decision latency as a risk (`BRI-08`, `BRR-08`).
- **BRL-23 External systems weren't ready.** A recurring delivery risk: the API to integrate with doesn't exist yet or has no test endpoint, leading to rework. *Rule*: verify every integration in a spike in the first sprint; mock behind a switch until it is proven (`BRM-05`, `BRR-08`).
- **BRL-24 Real personal data in requirement documents and prompts.** ODC's guidance says requirement documents and prompts given to the AI must use placeholder data. Real BRDs often carry sample records with real names or IDs. *Rule*: replace them with fictional data before passing anything to an AI tool or into a published artefact (`BRI-09`).
- **BRL-25 Stories too big to demo delayed feedback.** Official guidance sizes stories at about one development day, at most two to three, and asks "would you show it in a demo?". Bigger stories hid problems until late in the sprint. *Rule*: split with SPIDR until each story is small and demonstrable (`BRS-09`).
- **BRL-26 Prose rules hid edge cases.** Rules that read clearly ("hold while the open case is in a hold status") broke on examples nobody wrote down (the open case is cancelled; two open cases). *Rule*: map each complex rule to concrete examples and questions before writing criteria (`BRC-08`).
