# Stories, acceptance criteria, technical tasks and traceability

## 1. User stories (`BRS-01`, `BRS-03`)
Format: **As a** <role>, **I want** <capability>, **so that** <business value>. Use the BRD's roles verbatim.

INVEST check: **I**ndependent (can be built and shown alone, or the dependency is explicit), **N**egotiable, **V**aluable (a role sees a result), **E**stimable, **S**mall (1–3 dev days), **T**estable.

Official OutSystems story structure: **3-liner and context** (goal and business goal) · **mock-up or activity flow** (pins the story in the bigger picture; hand-drawn is fine) · **acceptance criteria** · **examples and seed data**. Add the epic and process step it belongs to and its impact on the previous and next steps.

**System stories** for automatic behaviour: "As the System, I want to hold a request while the household has an open case in a hold status, so that the downstream team never receives two changes at once." Give them an actor (System), a trigger and criteria like any story.

**How to split** (good → bad):
| Split by | Example | Verdict |
|---|---|---|
| Workflow step / transition | Submit request · Approve · Reject · Send back · Resubmit | good |
| Role | Requester's list · Approver's queue · Read-only viewer | good |
| Variant / rule | Request type A · type B · type C | good |
| Happy vs exception | Upload clean file · Reject infected file | good when the exception is large |
| Technical layer | "Create entities" · "Create BL" · "Create screen" | bad — these are tasks, not stories |

A story-card BRD already gives stories; normalize them, don't rewrite the business wording.

**Size** (`BRS-09`): about one development day, at most two to three, and still worth showing in a demo ("think demo"). For a bigger story, try the **SPIDR** splits in order:
| Split | Ask | Example |
|---|---|---|
| **S**pike | Is an unknown making it big? Pull out a time-boxed investigation | "Verify the antivirus service from Test" before "Upload a file" |
| **P**ath | Are there alternative paths? One story each | Approve · Reject · Send back |
| **I**nterface | Different channels, devices or UI richness? | Web first, mobile later; basic list, then filters |
| **D**ata | Can a first version handle a subset of data? | One request type first; one language first only if the user agrees |
| **R**ule | Can a rule be relaxed in the first story and added in the next? | Submit without the duplicate check, then "Block duplicates" |

**Story map** (`BRS-08`): place every story under its epic, epics in business-process order, stories by value, and draw the MVP line (`references/delivery-and-discovery.md` §6, `templates/story-map.md`).

## 2. Acceptance criteria (`BRS-02`, `BRS-10`)
Given/When/Then, one behaviour per scenario, observable outcome.

**Style** (`BRS-10`):
- **Declarative, not imperative**: describe intent and outcome in business language, not clicks and fields. "When I submit the request without a reason" survives a UI redesign; "When I click the blue Submit button in the footer" does not. Keep exact labels in the texts list (`MSG`), not in the steps.
- **One behaviour per scenario**: if a scenario needs several When/Then pairs, it is several scenarios.
- **Realistic sample data**, never real personal data (`BRI-09`): "a household with 5 members and an open case in Pending home visit".
- **Link** to the neighbouring stories and process steps when the outcome feeds them ("…and the request appears in the Application Section Head queue (ST-07)").
```
AC-03 Send back requires a comment          (source: AC06)
Given a request is "Pending Director Approval" and I am the Director
When I choose "Send back for more information" without a comment
Then the action is refused with "Add a comment to send the request back."
And the request status and holder do not change
```
Per story, cover:
- [ ] Happy path
- [ ] Each validation rule (mandatory, format, type, size)
- [ ] Missing permission (other role, not the holder, not the owner)
- [ ] State guard (action on a record in the wrong status)
- [ ] Concurrency where two users can act (first wins, the other sees read-only)
- [ ] External failure (integration down, antivirus rejects, identity mismatch)
- [ ] Each UI language, including RTL, for labels, statuses, messages and notifications
- [ ] Audit: the history shows action, user, date-time, comment, old and new status

## 3. Technical tasks (`BRS-04`, `BRS-05`)
Break each story into tasks in the house order, bottom-up. Each task names the **target module**, the **element**, and the **Definition of Done** with companion rule IDs.

| # | Layer / module | Typical tasks | DoD cites |
|---|---|---|---|
| 1 | `<App>_CS` | entities, static entities (statuses, reasons, types), CRUD wrappers, indexes, history entity | `DAT-01`, `DAT-02`, `DAT-06`, `DAT-07` |
| 2 | `<App>_BL` | Structures, `_Validate…`, transition actions + allowed-transition table, use-case actions (thin public + `_Logic`), role and ownership checks, config reads, audit writes | `BLG-01`, `BLG-04`, `BLG-05`, `BSC-01`, `BCF-03` |
| 3 | `<Concept>_IS` / `_Sync` / BPT | wrappers with timeout and error mapping; sync timers; process or CMF configuration | `INT-01`, `BIN-02`, `BAS-01`, `PAR-04` |
| 4 | `<App>_CW` | blocks (list, form, decision panel, history timeline, status pill), data actions calling BL | `HSE-03`, `BLK-01` |
| 5 | `<App>_Front_End` | screens, menu entries, role-based visibility, navigation | `FSC-02`, `SEC-07` |
| 6 | Cross-cutting | notification templates + outbox, translations, audit views, configuration back office | `LOC-01`, `AUD-01` |
| 7 | Test | scenario list from criteria; negative security tests; BDD tests for critical BL | `TST-01`, `TST-02` |
| 8 | Manual platform steps | dependencies, publish order, role assignment, site properties and config per environment, test data | `OPS-05` |

Task line format:
```
T-12 | ST-04 | BL | RequestFlow_BL | Request_Approve (+ _Logic): holder check, transition Pending→Approved, history, outbox NTF-002 | DoD: BLG-01, BLG-05, BSC-01, BTX-06; verified on platform
```

## 4. NFRs into work (`BRS-06`)
| NFR | Becomes |
|---|---|
| "Summary ≤ 5 s" | performance criterion on the story + task: local synced data, indexes, progressive loading |
| "Every search is audited" | criterion on each search story + audit entity task |
| "Arabic and English" | criterion per story + translation task |
| "Thresholds configurable" | config entity + back-office task + criterion "change takes effect without deploy" |
| "Sensitive sections by role" | permission criteria + server-side check tasks |

## 5. Sizing and spikes (`BRS-07`)
- Size with the team's scale (points or T-shirt). Flag every estimate that depends on an open question.
- **Spike** (time-boxed, produces knowledge not features) for: an integration not yet verified, an unknown data source, a platform capability you're unsure of, a performance question.

## 6. Traceability matrix (`BRT-01`, `BRT-02`)
| OBJ | Requirement | Source ID | Story | AC | Tasks | Test | Status |
|---|---|---|---|---|---|---|---|
| OBJ-01 | FR-07 | US-05 | ST-04 | AC-01…AC-05 | T-10…T-15 | TS-20…TS-26 | Ready |

No orphan requirement (every Must FR/BR/NFR has a story or task), no orphan story (every story traces to a requirement), no orphan task. Keep the register in JSON for larger BRDs and run `scripts/check-traceability.mjs`.

## 7. Using stories as the test catalogue
When the user pastes many stories and says "try these and fix what fails", the stories **are** the acceptance test suite: one row per criterion with result and evidence, then the fix list (`BRL-14`).
