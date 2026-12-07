# ST-<nn> <Title>

| Field | Detail |
|---|---|
| Source ID | <US-xx / KEY-123> |
| Epic / process step | <Epic> · <process step>; impact on previous and next steps |
| Story | **As a** <role>, **I want** <capability>, **so that** <value>. |
| Actors | Primary: … · Secondary: … |
| Priority / size | <Must> · <1–3 dev days; inside / outside the MVP line> |
| Preconditions | • … |
| Trigger | • … |
| Basic flow | 1. … 2. … |
| Alternate flows | A1 … |
| Exception flows | E1 integration down → … · E2 concurrent action → … |
| Business rules | BR-xx, BR-yy (state, validation, authorization…) |
| Validation rules | • field — rule — message (lang 1 / lang 2) |
| Status transitions | <From> —<action, actor>→ <To> |
| Permissions | who may see / act, under which condition |
| Notifications | NTF-xx (channel, audience) |
| Logging / audit | event, fields |
| Texts | label (lang 1) \| label (lang 2) |
| UI reference | mock-up / activity flow / existing screen; binding elements |
| Examples / seed data | realistic, non-personal sample records the criteria use |
| Dependencies | DEP-xx |
| Open questions | Q-xx (Blocker?) |
| Ready? | <Yes / No — reason> |

## Acceptance criteria
```
AC-01 <title>                                  (source: ACxx)
Given …
When …
Then …
```
Declarative, one behaviour per scenario, business language (`BRS-10`).
- [ ] happy path · [ ] validation · [ ] permission · [ ] state guard · [ ] concurrency · [ ] external failure · [ ] languages · [ ] audit

## Technical tasks
| Task | Layer | Module | Element / work | Definition of Done |
|---|---|---|---|---|
| T-01 | CS | <App>_CS | | `DAT-01`, `DAT-07` |
| T-02 | BL | <App>_BL | | `BLG-01`, `BLG-05`, `BSC-01` |
| T-03 | CW | <App>_CW | | `HSE-03` |
| T-04 | FE | <App>_Front_End | | `FSC-02` |
| T-05 | Test | — | scenarios from AC-01…AC-0n | `TST-02` |
