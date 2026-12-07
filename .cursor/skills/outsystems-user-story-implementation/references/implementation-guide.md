# Implementation guide (Phase 5)

Layer-by-layer build steps for a story. This file says *what to do in which order and what to check*; *how* each element is written is in the companion skills (rule IDs cited). Read `references/lessons-learned.md` first.

## 0. Before the first change
- Gate B passed (`RQP-08`); plan and traceability matrix exist.
- References/dependencies needed by the first tasks are present (`RQI-04`). If the user must add them, list the exact producer module and elements, then verify.
- You know how to read back each element type you will create (tool, Service Studio, export) (`RQI-03`).
- You know which modules you may change. Shared/legacy modules: only with approval (`RQP-05`).

## 1. CS — data
1. Folders first (`Entities`, `CRUD`, `Lookups`, `Bootstrap`) (`BNM-04`).
2. Entities: Public + Expose Read-Only; names from the glossary; types and lengths from the analysis card; mandatory per rules; delete rules thought through; indexes for filters, sorts, joins and "only one" rules (`BDA-01`, `BDA-07`).
3. Audit columns and soft delete as agreed in clarification; the CRUD wrapper sets them, callers don't (`BDA-02`).
4. Lookups users maintain → entity with bilingual labels + `IsActive` (`RLL-03`); fixed lists → Static Entity.
5. Binary content in a separate entity or external storage (`PERF-06`).
6. Changes to shared entities: only the approved attributes; non-mandatory; no renames (`RQP-05`).
7. Seed data: idempotent `Ensure…` actions (`RQI-07`).
Check: read back every entity and wrapper; validation messages clean.

## 2. BL — logic
1. Structures for every input and output the UI needs (`BSC-10`); reuse `ActionResult` and user exceptions if they exist (`RQP-02`).
2. Roles (or permission config) as designed; server checks in every public action (`SEC-01`, `BSC-01`).
3. For each transition/use case: public thin action → `_Validate…` (authorization → existence → state → input → cross-record) → private `_Logic` (writes + history in one transaction) → map to Structure (`BLG-01`, `BLG-04`, `BLG-05`).
4. Concurrency: optimistic check on edits, row lock or conditional update for pick/claim and sequences (`BTX-04`).
5. Side effects "as today": call the existing action (`RQI-06`); check its transaction behaviour (a Service Action commits on its own — `BTX-01`).
6. Notifications and external calls after commit or via outbox (`BTX-06`); commit before hand-off to processes/events (`BTX-07`).
7. "System" steps: timers/BPT per the plan (`BAS-01`, `PDS-01`).
8. Read operations bounded, filtered by the current user on the server, soft-deleted rows excluded (`BDA-05`, `BDA-06`, `FSC-04`).
Check: read back; run each use case with valid input, invalid input, missing role, wrong state (a test screen in a test module, BDD tests, or the UI once built) (`TST-01`, `TST-02`).

## 3. IS — integrations
1. Prove the target operation with a real call first and record request/response shape, environment, credentials owner (`RQI-05`, `RLL-08`).
2. Reuse an existing `_IS` if present; otherwise wrapper canvas: validate → authenticate → map in → call (explicit timeout) → normalize errors → map out (`BIN-01`, `BIN-02`, `BIN-04`).
3. Config per environment; secrets `Is Secret` / existing secure store, entered by the user (`BIN-03`, `RQI-08`).
4. Logging level and redaction (`BIN-06`, `RLL-23`).
Check: success, provider error, timeout, wrong credentials — each gives the user-facing behaviour from the story.

## 4. CW — blocks
1. One block per business part of the page (summary, form, details, attachments, history, decision) with parameters (ids, simple filters) and events (`Submitted`, `Cancelled`, `Decided`) (`UI-01`, `UI-02`, `BLK-*`).
2. Data actions: one BL call each, `Get<What>`, no user id input (`FET-04`, `SEC-09`); Only on demand for secondary data (`FET-02`).
3. States: loading, empty (gated on `IsDataFetched`), error with retry, populated (`FET-03`, `FDB-01`).
4. Forms: working-copy Structure, built-in + `Validate<Form>`, messages beside fields, server errors mapped from `ActionResult.Errors` (`VAL-01`…`VAL-07`, `FRM-02`).
5. Actions: confirmation for destructive/irreversible steps with the agreed texts, Button Loading, double-submit guard, success/error feedback (`FDB-04`, `FRM-04`, `ERR-05`).
6. Visibility from server-computed `Can*` flags; hidden, not just disabled (`FSC-02`, `FSC-03`).
7. Theme classes only, existing patterns, RTL-safe CSS (`UI-04`, `TXT-02`).
Check: render each block in each state; read back.

## 5. Front_End — screens and navigation
1. Screens as placeholders on the shared/reference layout (the one the user named); one H1; breadcrumbs per standard (`LAY-01`…`LAY-03`).
2. Custom roles on every screen; Anonymous only for designed external flows with full server re-validation (`SEC-07`, `SEC-08`).
3. Navigation: Destinations, ids as inputs, deep links handle not-found/not-allowed, return to the entry point the actor can access (`NAV-01`, `NAV-05`, `RLL-13`).
4. Menu entries as agreed, filtered by role (`FSC-07`, `LAY-06`).
5. Global exception handler set (`ERR-06`).

## 6. Cross-module wiring and legacy screens (P10/P11)
- Put the new behaviour in your own modules; the legacy module only hosts a block (`RQP-05`).
- If the tool can't change the legacy module, hand over: dependency to add (module + element), where to drop it (screen/block, next to which widget), parameter bindings (exact expressions), publish order, how to verify (`RQI-09`).

## 7. Localization
Locales created; all texts translatable; statuses/lookups translated from data; messages with placeholders, no concatenation (`LOC-01`, `LOC-02`, `TXT-01`). If translations must be typed manually, deliver the string table EN/AR (`RLL-25`).

## 8. While building
- Update task status and the element names in the traceability matrix (`RQI-10`).
- New information that changes scope → back to Phase 3 for that item; don't absorb it silently (`RQD-05`).
- Keep a short log: what changed, where, validation result, merged/published.

## 9. Build for testability (`RQI-11`)
- Business rules and validations live in BL actions that can be called and tested without the UI (official anti-patterns 1–2).
- Each external API is consumed through **one** wrapper with a mock point; no module calls the API directly (anti-pattern 4).
- Cross-domain data through Service Actions or public read-only entities, as the architecture skill allows; know which one, because it decides how tests set up data (anti-pattern 3).
- Interactive widgets (inputs, buttons, links) get meaningful **names**; when the same block appears twice on a screen, wrap each in a container with its own name — UI test scripts depend on it.

## 10. Working through the Service Studio MCP / Model API
Agent-specific rules (platform context, installed write/merge behavior, PII and secret defaults, ODC Mentor, spec pack): `references/agentic-delivery.md`. Model API contract: the official OutSystems skill for O11.
(Detailed API facts live in the architecture skill's `references/service-studio-mcp.md` there and the backend skill's lessons.)
- Read the existing element that already does something similar before writing a new one; copy its pattern (`BLL-13`).
- Dry-run (probe) large changes; merge only when validation has no errors; end and restart edit sessions to see new references.
- Large modules may time out: split changes, or deliver manual steps (`BLL-18`, `RLL-17`).
- Publishing can be the user's job; say exactly which modules, in which order (`RLL-18`).
- Never type passwords or secrets; the user signs in and enters secret values.
