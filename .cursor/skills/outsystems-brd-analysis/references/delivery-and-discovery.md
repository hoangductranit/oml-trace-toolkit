# Delivery and discovery: how OutSystems projects understand requirements

This file adapts the official OutSystems delivery method (Project Delivery Playbook; Initiation-phase guidance for partners) to BRD analysis. A BRD rarely contains everything Initiation produces; this file tells you what to look for, what to build from the BRD, and what to ask for when it is missing. Sources: `research/sources.md`.

## 1. Where analysis sits in the delivery method
```
Setup → INITIATION (1–2+ wks) → Sprints (2–3 wks each) → Solution Release → Post-production → Closure
            │                        │
            │  shared understanding   │  per sprint: shape next sprint (refine, define, size)
            │  before planning        │  → build current → accept previous
```
- **Initiation** = this skill's Phases 0–7 for the whole BRD. Rule of thumb from the method: about **one week of Initiation per four sprints**.
- **Every sprint** repeats a smaller loop: refine the next stories to Ready (the Definition of Ready is the gate), build, demo, accept. Run Phases 2–5 of this skill on each newly arrived story or change; hand Ready stories to outsystems-user-story-implementation.

## 2. Initiation outputs and how to derive them from a BRD
| Initiation output | What it contains | From the BRD | If missing |
|---|---|---|---|
| Vision document | ultimate goal, drivers, success criteria, personas, business process, mock-ups, high-level architecture, epics and stories, NFRs | objective, scope, process and story sections | draft it from the register; ask the sponsor to confirm |
| High-level sprint plan | phases, MVP, demo dates | rarely present | derive from the story map (§5) |
| Sprint 1 stories | Ready stories with criteria | story cards | run the gate on the top of the MVP |
| Delivery practice | ceremonies, roles, story life cycle | almost never present | agree DoR/DoD (`BRR-07`) |
| Risk list | risks with cause, impact, mitigation, owner | sometimes "assumptions/constraints" | start from the standard catalogue (§8) |

## 3. Goals funnel (`BRX-01`)
```
Company strategic goals → tactical goals → ULTIMATE GOAL (1–2 sentences: the change the app supports, not the app)
   → SUCCESS CRITERIA (quantified KPIs: baseline → target, by when, measured how) → epics → user stories
```
- A success criterion names a KPI, its current value, the target and the measurement method ("manual follow-ups of held requests: 30/week → 0 within 3 months, from the request trail").
- Success criteria are checked after go-live; record who measures them.
- If the BRD only has a feature list, ask: "Which business number should change, and by how much?"

## 4. Users come first: personas (`BRX-16`)
Per persona or role:
| Field | Questions |
|---|---|
| Identification | role/title; realistic but fictional name for the team (no real people — `BRI-09`) |
| Background | work environment, main constraints, channel (desk, phone, field, citizen at home) |
| Characteristics | how many users, how often they use it, proficiency, devices, languages, accessibility needs |
| Needs | outcomes, not features ("clear picture of availability", "register while on the phone") |
| Business goals | how their work creates value; what they are measured on |

Personas drive NFRs (volume → performance; device → responsive or mobile; proficiency → UX), screen patterns and story value. The user needs must explain every backlog item: a story no persona needs is a scope question.

## 5. Be visual: the business process (`BRX-17`)
- Model the **main business process** with one lane per persona/system: steps, decisions, exits (including "not available", "cancelled"). Many BRDs describe steps per story but never end to end.
- Walk the process and mark each step with the stories that cover it. **Uncovered steps are hidden scope**; steps covered twice are conflicts or duplicates.
- Mock-ups or an activity flow per story pin the story in the bigger picture; hand-drawn is enough.
- Sketch a first **Architecture Canvas** of concepts (user processes, business concepts, integrations, NFR concepts such as audit, theme, notifications) — see `references/outsystems-mapping.md` §0.

## 6. See the forest: the story map and the MVP (`BRS-08`, `BRS-09`)
```
Process steps →   Epic A          Epic B         Epic C         Epic D
                  ┌─────────┐     ┌────────┐     ┌────────┐     ┌────────┐
 value  ▲         │ US A1   │     │ US B1  │     │ US C1  │     │ US D1  │
        │         │ US A2   │     │ US B2  │     │ US C2  │ ─ ─ ─ MVP line ─ ─
        │         │ US A3 ─ ─ ─ ─ │ ...    │     │ US C3  │     │ ...    │
        ▼         └─────────┘     └────────┘     └────────┘     └────────┘
```
- Epics follow the process order; inside an epic, stories are ordered by precedence and value.
- Value questions: how important for the ultimate goal? how many users? how often? how risky? Then MoSCoW.
- The **MVP line** crosses every epic: the smallest set that delivers working software end to end (a skateboard before a car, not a wheel).
- Story size: ideally about **one development day, at most two to three**. Stop splitting when the story would still be worth showing in a demo. Split with **SPIDR**: Spike, Path, Interface, Data, Rule (`references/stories-and-tasks.md` §1).
- Story structure (official): 3-liner and context (goal and business goal) · mock-up or activity flow · acceptance criteria (the journey step by step in business language; testable; reveal hidden assumptions; link to other stories) · examples and seed data.

## 7. Roles and decisions (`BRI-08`)
| Role | In analysis |
|---|---|
| Business sponsor | vision, scope priority, final decisions on conflicts that change scope |
| Product owner | **delegated decision authority**; owns priorities and acceptance. If features or data depend on another team, expect delays — record the dependency |
| Business analyst / key users / SMEs | processes, stories, criteria; answer most clarification questions |
| IT manager / architect | integrations, data migration, cross-team dependencies, environments |
| QA | test cases from the criteria |
| Tech lead | architecture, NFRs, sizing, feasibility |
A question with no owner who can decide is itself a risk (`BRR-08`).

## 8. Risk management (`BRR-03`, `BRR-08`)
Cycle per round: **identify** (initiation, story mapping, refinement) → **assess** (likelihood, impact) → **plan** (mitigation, owner) → **act** → **track** (status, burndown).
Standard catalogue to check every BRD against:
| Risk | Typical cause | Mitigation |
|---|---|---|
| No access to environments or tools | VPN, accounts, licences not ready | request access in Setup; block dates in the plan |
| External systems not ready | API not built, no test endpoint, no test data | spike early; contract-first; mock behind a switch |
| Business availability | PO, sponsor or SMEs unavailable for questions, decisions, UAT | agree availability up front; time-box answers |
| Decision latency | PO without authority; several sponsors | name the decision-maker; escalate path |
| Cross-team dependency | another team's module, data or release | agree interface and date; stub |
| Data migration | historic data, quality, mapping unknown | profile data early; migration stories |
| Scope growth | hidden scope from the process walk | story map + MVP line; change control |

## 9. Definition of Ready and Definition of Done (`BRR-01`, `BRR-07`)
Agree both at the start; the project's own wins over the defaults here.
- **Ready** (default, merged with common OutSystems practice): self-explanatory title and 3-liner; INVEST; tied to a process step and epic; business rules, business objects, use case and mock-up referenced; Given/When/Then criteria covering the story; fits the size limit; no external dependency blocking it; sized and prioritized; no open Blocker; the interpreted model confirmed (`BRR-06`).
- **Done** (default): every criterion passes with evidence for every role and language; companion-skill checklists clean; code reviewed; tests updated; no new TrueChange warnings; PO accepted. Per-story delivery details are in outsystems-user-story-implementation.
