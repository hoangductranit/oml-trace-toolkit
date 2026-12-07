# Research assessment — November 2026

Research pass on v1.0.0 against official OutSystems material, requirements-engineering standards and community practice. It lists what was found, how the skill compared, and what v1.1.0 changed. Sources are in `research/sources.md`.

## 1. What the sources say

### Official OutSystems — delivery method (Project Delivery Playbook, June 2023; Initiation-phase partner webinar, November 2023)
- Phases: Setup → **Initiation** (1–2+ weeks; about one week per four sprints) → iterative sprints (2–3 weeks) → Solution Release (about one week per five sprints) → Post-production → Closure.
- Initiation exists so that every stakeholder shares one understanding of the goals **before** detailed planning. Its key results: a **Vision Document** (ultimate goal and drivers, success criteria, personas, business process, mock-ups, high-level architecture, epics and user stories, NFRs), a high-level sprint plan, Sprint 1 stories, delivery-practice alignment, an agreed **Definition of Ready and Definition of Done**, and a kick-off.
- Goals funnel: company strategic goals → tactical goals → one-sentence **vision / ultimate goal** (the change, not the app description) → **success criteria** (quantified KPIs) → epics → user stories.
- "Users come first": **personas** (identification, background, characteristics such as volume, frequency, proficiency, user needs framed as outcomes, business goals); user needs derive every backlog item.
- "Be visual": model the main **business process** (swimlanes per persona) to find hidden scope; mock-ups ground stories in the user journey; sketch the **Architecture Canvas** early (integration services, NFR concepts such as audit and theme, plugins).
- "See the forest": **user story mapping** — epics ordered by process step, stories ordered by value inside each epic, an explicit **MVP line**; prioritize by importance to the goal, number of users, frequency and risk, then MoSCoW.
- Stories are "small yet valuable": ideally one day and no more than two to three days of development; stop splitting when you would still **show it in a demo**. Structure: 3-liner and context, mock-up or activity flow, acceptance criteria (step by step, business language, testable, reveal hidden assumptions, link to other stories), examples and seed data.
- Every epic is mapped to a business-process step; business and IT dependencies are identified during story definition; technical design checks how each story fits the existing solution while meeting NFRs.
- Roles: the **Product Owner must have decision-making authority**; dependencies on another team's features or data cause delays. The Business Analyst breaks processes into stories with acceptance criteria; QA derives test cases from the criteria; the Tech Lead owns NFRs, integrations and architecture.
- Risk management is a continuous cycle (identify, assess, plan, act, track). Typical risks: no access to environments and tools, **external systems not ready to integrate** (API rework), **low business availability** for validation, decisions and UAT.

### Official OutSystems — architecture
- The Architecture Canvas is used in two stages: **identify concepts** (user processes, business concepts, utilities and integration — covering functional, non-functional and integration needs), then **define modules**. The design is iterative.
- Concept granularity depends on complexity, the need for independent life cycles, and service isolation.
- App composition rules: layer modules and apps correctly; **don't mix owners; don't mix sponsors** (lines of business).
- DDD in OutSystems: decompose by macro process and line of business into vertical and horizontal domains, each owned by one team, with light, stable service interfaces.
- The official "from architecture to development" guide asks developers to understand the business requirements and the goal and scope of each module before building.

### Official OutSystems — ODC agentic development (Mentor, OutSystems MCP)
- Recommended **requirement document** structure: app overview (required), general settings (theme, localization, accessibility), **data model** with data types, relationships and cardinality, static entities with their records (required), **roles and permissions** with entity-level (Full/Edit/View) and row-level rules (required), main features and screens with named UI patterns (required), external integrations (Data Fabric connections must exist).
- **Entity-first thinking**: data model → relationships → screens, roles and behaviours. Use pattern vocabulary (table, master-detail, card list, dashboard, counter, chart types).
- **Avoid**: personal data (use placeholder data), implementation code, screenshots (not processed), complex tables, vague terms such as "user-friendly" or "intuitive".
- The **blueprint** shows the AI's interpretation (entities, relationships, roles, screens, state flows) for review before generation; fixing a blueprint is cheaper than fixing a generated app.
- Review checks: entity attributes and types, relationship cardinality, screen patterns, aggregate results, entity-level authorization, business-rule edge cases and exception handling, workflow routing, grounding of AI features. **Match oversight to impact**: a change that spans many elements needs closer review.
- Known limitation: the agent sometimes reports a change as applied when it was not, so verify.

### Requirements engineering standards and community practice
- **ISO/IEC/IEEE 29148** language criteria, operationalized as **requirements smells** (Femmer et al.): subjective language, ambiguous adverbs and adjectives, loopholes ("as far as possible"), open-ended or non-verifiable terms, superlatives, comparatives, negative statements, vague pronouns, incomplete references.
- **NASA ARM** indicators: weak phrases ("adequate", "as appropriate", "be able to", "capable of", "effective", "easy to", "timely"), options, continuances.
- **INCOSE Guide to Writing Requirements** (v4, 2023): characteristics such as necessary, unambiguous, complete, **singular**, feasible, verifiable, correct, conforming; rules linked to them.
- **EARS**: five patterns (ubiquitous, event-driven "When", state-driven "While", unwanted behaviour "If … then", optional feature "Where") to rewrite vague requirements.
- **Example Mapping** (Cucumber): story → rules → concrete examples → questions with owners; a time-boxed three-amigos session; examples become scenarios.
- **SPIDR** splitting (Cohn): Spikes, Paths, Interfaces, Data, Rules.
- **Gherkin practice**: declarative over imperative, one behaviour per scenario, business language, scenarios that survive UI changes.
- Synobsys OutSystems standards: a Definition of Ready (process description, use case, business rules, business objects, mock-ups referenced; Given/When/Then; fits a sprint; no external dependencies; estimated; prioritized); a story template that maps each story to a process step and domain, uses realistic sample data and states the impact on the previous and next process steps.

## 2. Gap assessment of v1.0.0

| Area | v1.0.0 | Gap | v1.1.0 change |
|---|---|---|---|
| Vision and success criteria | `OBJ` with a measure | no goals funnel, no baseline/target, no post-go-live check | goals funnel and success-criteria guidance in `delivery-and-discovery.md`; template section |
| Stakeholders and decisions | sign-off only (`BRI-07`) | no decision authority, no stakeholder map | `BRI-08` stakeholder register with decision authority; checker |
| Privacy of inputs to AI tools | client names screened in the skill | nothing about personal data in BRDs given to agents | `BRI-09` |
| Personas and user groups | roles only | no volume, frequency, proficiency, environment, needs | `BRX-16` |
| Business process map | flows per story | no end-to-end process; epics not tied to process steps | `BRX-17`, `BRS-08` |
| Story map and MVP | stories list | no story map, value ordering or MVP line | `BRS-08`, `templates/story-map.md` |
| Story size | "fits a sprint" | official guidance is 1–3 dev days and demoable | `BRS-09`; checker warns over 3 days |
| Criteria style | Given/When/Then | no declarative / one-behaviour guidance; no seed data | `BRS-10`; scanner flags UI-mechanic steps (info) |
| Requirement language | vague words, weak modality | missing ISO 29148 smells (loopholes, superlatives, comparatives, open-ended, vague pronouns, negatives), weak phrases, compound statements | `BRQ-15`, `BRQ-16`; scanner; EARS rewrite patterns |
| Clarifying complex rules | questions and assumptions | no Example Mapping | `BRC-08` |
| Concept disclosure (Canvas stage 1) | jumped from requirement to module | official two-stage design; owners and sponsors per concept | `BRM-11` |
| ODC and agentic development | brief mentions | no ODC mapping, no agent-ready spec, no blueprint review | `BRM-12`, `templates/agent-requirements-spec.md` |
| Interpretation check before build | report + plan | the "blueprint" review of entities, cardinality, roles, screens, state flows wasn't explicit | `BRR-06` |
| Definition of Done | DoR only | DoD and story lifecycle agreed at the start | `BRR-07` |
| Delivery risks | risk register | no standard risk catalogue or review cycle | `BRR-08` with the official categories |

## 3. What was kept
- The eight-phase process, the clarification gate, the rule IDs of v1.0.0 (unchanged meaning), the brownfield focus and all lessons. The official material confirms them (shared understanding before planning; fixing interpretation early is cheaper; requirement docs should avoid vague terms).

## 4. Open items
- The INCOSE GtWR rule numbers (R1…) were not cited: the full guide wasn't retrievable; only characteristics are used.
- OutSystems Partner Knowledge Base pages (Vision Document template, Requirements Gathering & Solution Mapping, Experience Design checklist) require a partner login; their content was not reviewed beyond the public slides.
- Re-check the ODC requirement-document guidance when Mentor leaves early access; its structure may change.
