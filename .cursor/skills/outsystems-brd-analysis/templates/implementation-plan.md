# Implementation plan — <Feature / BRD name>

Based on analysis round <n> (<date>). Stories not Ready are listed but not scheduled.

## 1. Architecture summary (`BRM-01`)
| Module | Layer | New / existing | Owner | Purpose in this feature |
|---|---|---|---|---|
| <App>_CS | Core (CS) | existing | | |
| <App>_BL | Core (BL) | existing | | |
| <App>_CW | Core (CW) | new | | |
| <App>_Front_End | End-User | existing | | |
| <Concept>_IS | Foundation | existing | | |
Do-not-modify: <modules / screens>.

## 1a. Definition of Ready / Done (`BRR-07`)
DoR: <project link or skill default>. DoD: <project link or skill default>. Accepted by: <PO>.

## 2. Decisions (ADR lines)
| # | Decision | Options considered | Reason | Rule |
|---|---|---|---|---|
| D-01 | Workflow via BL transitions (no BPT) | BL / BPT / CMF | 2 human steps, no SLA timers | `BRM-02`, `PAR-01` |
| D-02 | External data synced nightly, shown with last-verified date | live / sync | 8 sources, availability | `INT-05` |

## 3. Phases (`BRR-02`)
| Phase | Stories / tasks | Modules | Manual platform steps (`BRM-10`) | Exit criteria |
|---|---|---|---|---|
| 0 Spikes | INT verification, data source mapping | — | test accounts, network access | each integration proven or mocked |
| 1 Data | T-… | CS | publish CS | entities, statics, config, roles exist; read back |
| 2 Logic | T-… | BL | add BL→CS dependency; publish | use cases pass negative tests |
| 3 Integrations / async | T-… | IS, Sync | site properties per env | timeouts, failures handled |
| 4 UI | T-… | CW, FE | add FE→CW dependency; assign roles to testers | screens match UI reference |
| 5 Cross-cutting | T-… | BL, Lib | templates loaded | notifications, audit, translations |
| 6 Verification | scenarios TS-… | — | test data per env | all criteria pass; companion checklists clean |

## 4. Risks (`BRR-03`, `BRR-08`)
Start from the standard catalogue: environment access, external systems not ready, business availability, decision latency, cross-team dependency, data migration, scope growth.
| Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|

## 5. Test strategy (`BRR-04`)
| Scenario | Story / AC | Type (happy, negative, permission, concurrency, integration, language, performance) | Data needed |
|---|---|---|---|

## 6. Not scheduled (blocked)
| Story | Blocked by | Needed from |
|---|---|---|
