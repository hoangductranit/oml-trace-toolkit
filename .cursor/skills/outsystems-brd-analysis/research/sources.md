# Sources

Where the practices in this skill come from. Re-verify before quoting a standard's exact wording.

## Recognized practice
- **IIBA, BABOK Guide v3** — elicitation and collaboration, requirements analysis and design definition, requirements life-cycle management (traceability, prioritization, change). Basis for the phases, the register and traceability (`BRT-*`).
- **ISO/IEC/IEEE 29148:2018**, Requirements engineering — characteristics of good requirements (necessary, appropriate, unambiguous, complete, singular, feasible, verifiable, correct, conforming) and of requirement sets (complete, consistent, feasible, comprehensible, able to be validated). Basis for `BRQ-*`.
- **INVEST** (Bill Wake, 2003) — Independent, Negotiable, Valuable, Estimable, Small, Testable. Basis for `BRS-01`.
- **Given/When/Then** (Behaviour-Driven Development, Gherkin) — acceptance criteria format. Basis for `BRX-11`, `BRS-02`; matches the BDDFramework test practice cited by the architecture skill (`TST-01`).
- **MoSCoW prioritization** (DSDM) — Must, Should, Could, Won't this time. Basis for `BRQ-13`.
- **Definition of Ready** (Scrum community practice) — basis for `BRR-01`.
- **Requirements smells** (Femmer et al., "Rapid quality assurance with Requirements Smells", 2017) — automatic detection of the ISO 29148 language criteria: subjective language, ambiguous adverbs/adjectives, loopholes, open-ended terms, superlatives, comparatives, negative statements, vague pronouns, incomplete references. Basis for `BRQ-15`.
- **NASA ARM** (Automated Requirement Measurement) indicators — weak phrases, options, continuances. Basis for the scanner's weak-phrase list.
- **INCOSE Guide to Writing Requirements** v4 (2023) — characteristics incl. *singular*. Basis for `BRQ-16`.
- **EARS** (Mavin et al., RE'09) — ubiquitous, event-driven, state-driven, unwanted-behaviour and optional-feature templates for rewrites.
- **Example Mapping** (Matt Wynne, Cucumber, 2015) — rules, examples, questions; three amigos. Basis for `BRC-08`.
- **SPIDR** (Mike Cohn) — spikes, paths, interfaces, data, rules. Basis for `BRS-09`.
- **User Story Mapping** (Jeff Patton) — backbone by activity, slices by release. Basis for `BRS-08`.
- **Gherkin practice** (Cucumber docs, CucumberStudio best practices, community guides) — declarative style, one behaviour per scenario, business language. Basis for `BRS-10`.
- **Ambiguity word lists** used in requirements reviews (weak words and vague terms, e.g. "appropriate", "as needed", "if applicable") — basis for the scanner's `BRQ-02` and `BRQ-13` lists.

## OutSystems (official)
- **Project Delivery Playbook** (OutSystems, June 2023) — phases (Setup, Initiation, sprints, Solution Release, Post-production), Initiation events and outputs (Vision Document, sprint plan, Sprint 1 stories, DoR/DoD), roles (PO decision authority, BA, QA, Tech Lead), story life cycle, risk examples. Public copy mirrored by Synobsys: https://synobsys.github.io/delivery-methodology/OutSystemDeliveryPlaybook.pdf
- **Navigating the Initiation Phase** (OutSystems partner webinar, November 2023) — goals funnel, success criteria as KPIs, personas, "users come first / be visual / see the forest", business process modelling, Architecture Canvas sketch, user story mapping, MVP line, MoSCoW, story size (about 1 day, at most 2–3) and "think demo", story structure, risk cycle and examples. Mirror: https://synobsys.github.io/delivery-methodology/NavigatingTheInitiationPhase.pdf
- **Architecture Canvas** design guide (O11 docs, `OutSystems/docs-product`: app-architecture/design-architecture) — two stages (identify concepts: user processes, business concepts, utilities and integration; define modules), concept granularity (complexity, life-cycle independence, service isolation), validation rules, app composition rules (don't mix owners or sponsors), DDD vertical/horizontal domains, "from architecture to development".
- **ODC agentic development** (ODC docs, `OutSystems/docs-odc`: eap/agentic-development) — requirement documents for Mentor (structure, data types, static entities with records, entity- and row-level permissions, screens with patterns, integrations; include/avoid list incl. no PII), the blueprint review step, effective prompts (entity-first, decomposition, pattern vocabulary), review checks and "match oversight to impact", known limitations (changes reported but not applied).
- OutSystems community forums: "What should I inventory before building a new functionality?" and "Things required from client/customer to start a project" (checklists for goal, data, mock-ups, environments, key users).
- Synobsys OutSystems standards (community): Definition of Ready, Definition of Done, user story template — https://synobsys.github.io/standards/DefinitionOfReady.html

## OutSystems (companion skills)
- The companion skills and their research files: outsystems-architecture (Architecture Canvas, Platform Best Practices, Code Quality patterns), outsystems-backend-conventions, outsystems-frontend-conventions, outsystems-live-style-guide, outsystems-bpt, outsystems-cmf, outsystems-user-story-implementation. This skill cites their rule IDs instead of restating them.
- OutSystems official documentation (public Markdown in the `OutSystems/docs-product` repository) for platform behaviour referenced through the companion skills.

## Project experience (generalized)
- Story-card BRDs from enterprise and government OutSystems 11 programmes: two-sector change-request flows with group queues, hold-and-forward rules and notification catalogues; a maker-checker removal-from-block-list flow; an executive 360° dashboard over many internal and external sources; an external secure file request with SMS links, national SSO and antivirus scanning; their backlog items and build sessions. Patterns P-01…P-10 and lessons BRL-01…20 come from these. Names, values and organizations are removed or replaced.

## Eight-skill delivery review — 2026-11-22

- Official: [OutSystems testing guidelines](https://success.outsystems.com/documentation/11/testing_apps/outsystems_testing_guidelines/); [develop for testability](https://success.outsystems.com/documentation/11/testing_apps/develop_for_testability/); [ODC UI testing](https://success.outsystems.com/documentation/outsystems_developer_cloud/testing_apps/web_ui_testing/).
- Standard: [Scrum Guide](https://scrumguides.org/scrum-guide.html); W3C [status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html), [redundant entry](https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html) and [accessible authentication](https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html) where UI criteria apply.
- Engineering recommendations and generalized project observations: source/app baselines, historical identity, complete consumer imports, action-specific fields, mock/live consistency and honest blocked-work reporting. See `references/verification-and-reliability.md`; these recommendations are distinguished from platform facts.


## November 2026 cross-skill review (v1.3.0)
- OutSystems product updates: O11 MCP (read GA / write Beta), Traditional-to-Reactive conversion (GA), Performance Analytics for Reactive and Mobile (Beta, linked to Code Quality), OutSystems UI 3.0 (GA, 10 Nov 2026) — https://www.outsystems.com/product-updates
- OutSystems/outsystems11-mcp official skill (contract 2; design notes on edit sessions, timeouts, approvals) — https://github.com/OutSystems/outsystems11-mcp
- Generalized lessons from agent-driven O11 projects (Model API pitfalls, CSS deploy verification); no client details.
