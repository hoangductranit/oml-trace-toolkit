# Requirements register — <Feature / BRD name>

One row per atomic item. Keep the source ID next to the register ID (`BRT-02`). Status: `Draft` → `Question` (open question attached) → `Confirmed`. Priority: MoSCoW (Must / Should / Could / Won't this time).

For larger BRDs keep the register as JSON (shape at the end) and run `scripts/check-traceability.mjs`.

## Register
| ID | Type | Statement | Source (doc §, ID) | Priority | Status | Stories | Notes / question |
|---|---|---|---|---|---|---|---|
| OBJ-01 | OBJ | | | Must | Confirmed | | |
| FR-01 | FR | The system shall … | S1 §4.1 US-01 | Must | Draft | ST-01 | |
| NFR-01 | NFR | Performance: … ≤ … s at p95 | S1 §39 | Must | Question | ST-03 | Q-04 |
| BR-01 | BR (state) | … | S1 US-08 Business Rules | Must | Confirmed | ST-06 | |
| DATA-01 | DATA | <Entity.Attribute>, type, length, mandatory, source, sensitivity, grain | | Must | Draft | | NOT FOUND → Q-06 |
| INT-01 | INT | <System>: direction, trigger, sync/live, timeout, failure behaviour, env status | | Must | Question | | spike |
| DEP-01 | DEP | Needs <module / BRD / team> to … | | Must | Draft | | |
| NTF-01 | NTF | <ID> trigger, channel, audience, template, languages | | Should | Draft | | |
| AUD-01 | AUD | Event, actor, fields, viewers, retention | | Must | Draft | | |

## Glossary (`BRI-05`)
| Term | Definition | Label (language 1) | Label (language 2) | Synonyms to avoid |
|---|---|---|---|---|

## Data dictionary (`BRX-08`)
| Entity / concept | Attribute | Type | Length | Mandatory | Format / validation | Source of truth | Sensitivity | History | Grain |
|---|---|---|---|---|---|---|---|---|---|

## Integrations (`BRX-09`)
| ID | System | Purpose | Direction | Trigger | Data | Sync / live | Timeout / SLA | Failure behaviour | Auth | Env availability | Owner |
|---|---|---|---|---|---|---|---|---|---|---|---|

## Notifications and texts (`BRX-12`)
| ID | Name | Trigger | Channel | Audience | Template | Languages |
|---|---|---|---|---|---|---|

## JSON shape (for `scripts/check-traceability.mjs`)
```json
{
  "objectives":   [{ "id": "OBJ-01", "statement": "...", "successCriteria": "KPI baseline -> target, by when" }],
  "stakeholders": [{ "role": "Product Owner", "decisionAuthority": true }],
  "requirements": [{ "id": "FR-01", "type": "FR", "priority": "Must", "source": "S1 §4.1 US-01", "objectives": ["OBJ-01"] }],
  "stories":      [{ "id": "ST-01", "sourceId": "US-01", "requirements": ["FR-01"], "status": "draft", "epic": "EP-01", "sizeDays": 2,
                     "acceptanceCriteria": [{ "id": "AC-01", "kind": "happy" }, { "id": "AC-02", "kind": "negative" }],
                     "hasWrite": true }],
  "tasks":        [{ "id": "T-01", "story": "ST-01", "layer": "CS", "module": "Request_CS" }],
  "questions":    [{ "id": "Q-01", "severity": "Blocker", "status": "open", "affects": ["ST-01"] }],
  "assumptions":  [{ "id": "A-01", "severity": "Major", "status": "unconfirmed", "affects": ["ST-01"] }]
}
```
`kind` values: `happy`, `negative`, `permission`, `concurrency`, `localization`, `audit`, `performance`. `layer` values: `CS`, `BL`, `CW`, `FE`, `IS`, `Sync`, `API`, `BPT`, `Lib`, `Config`, `Test`, `Manual`. Story `status`: `draft`, `ready`, `in-progress`, `done`. Optional story fields `epic` (story map, `BRS-08`) and `sizeDays` (warned above 3, `BRS-09`). `stakeholders[].decisionAuthority` marks who can decide (`BRI-08`); `objectives[].successCriteria` holds the KPI target (`BRX-01`).
