# Recurring requirement patterns

Enterprise OutSystems BRDs repeat a handful of patterns. Recognizing one tells you which questions to ask and how it usually maps. Each pattern: signals → questions → typical mapping. Generalized from real government and enterprise projects; no client data.

## P-01 Maker-checker approval with send back
**Signals**: "requires two-step approval", "submit for approval", "Approve / Reject / Send back for more information", "resubmit".
**Ask**
- Statuses of the **request** vs statuses of the **subject record** (they are two state machines).
- Which actions need a mandatory reason or comment? Is there a reason list (static) or free text?
- What does the subject record look like while pending (still blocked? locked for other changes?)
- Can the maker cancel or edit while pending? After send back? Is "Rejected" final? Can a new request be raised after rejection?
- Who exactly is the checker (one person, a role, an org-chart position, a group)? What if absent?
- Segregation of duties: may the maker also approve?
- Notifications per transition; what the history shows.
- Effect of approval on other modules (e.g. the subject becomes eligible; a downstream case is created).
**Map**: request entity + status static entity + transition table + history (`BLG-05`); approve/reject/send back/resubmit use-case actions with holder and role checks (`BSC-01`); outbox notifications (`BTX-06`); BPT only if SLAs or escalations exist (`PAR-01`).

## P-02 Group queue with pick, release and force-release
**Signals**: "assigned to the group, not a person", "Assign to me", "Release to group", "only the holder decides", "others see it read-only", "first pick wins", "force release".
**Ask**: who is in the group and where membership is maintained; queue filters (All / Unassigned / Mine); what happens to a picked request when the holder leaves; who may force-release (often "role TBC"); is there an SLA or auto-release.
**Map**: holder attribute on the request; pick with optimistic check or row lock (`BTX-04`, `PHA-05`); server check "only the holder decides"; force-release with mandatory reason and notification; queue = paged BL query (`BLG-10`).

## P-03 Hold and forward on a dependent case
**Signals**: "held as Pending while the other case is open in status X", "forwarded automatically when the status changes", "no expiry".
**Ask**: the exact hold statuses and non-hold statuses; who raises the change event and from which module; what if the event is missed or fails; who can see held items (often only the originating sector); does a held item ever expire; what if the other case is cancelled.
**Map**: hold check in the approval use case; a callback or event from the other module's transition action (preferred) or a sweeper timer (`BAS-01`); retry on failure; trail entries; cross-team dependency recorded (`BRX-10`).

## P-04 Read-only 360° / executive dashboard
**Signals**: "single view", "360", "management-level picture", long field lists per section, "read-only", tabs, KPI strip, alerts, "last refresh", "data source transparency", "audit every search".
**Ask**
- The **search keys** and their validation (formats, partial search allowed?).
- For **every field**: the source of truth and join path; mark `NOT FOUND` when unknown.
- **Grain**: person-level vs household/group-level values; current vs historical; which version is authoritative.
- **Freshness**: synchronized copy vs live call, per source; what the user sees when a source is stale or down.
- **Access per section** (health, wealth, income, compliance) and masking.
- **Audit**: search, section access, export — which fields.
- Alerts: the exact rule and threshold per alert, and whether thresholds are configurable.
- Performance target for the first view; progressive loading.
**Map**: source mapping document first; BL read models over local synchronized data (`INT-05`); per-section BL actions with role checks; CW blocks (KPI tile, section card, source stamp, timeline, alert list); audit entities for searches, sections and exports (`AUD-01`); config entity for alert thresholds (`BCF-03`); mock provider behind a switch for `NOT FOUND` sources.

## P-05 External party secure upload by link
**Signals**: "send a link by SMS", "the person logs in with the national identity provider", "verify the identity matches the request", "download the template, fill it, upload it back", "only PDF and images", "antivirus scan before accepting".
**Ask**: link lifetime and single-use or not; what happens on identity mismatch; allowed types and maximum size; antivirus service availability and its failure behaviour (reject vs retry vs quarantine); whether templates are filled by the person outside the system (usually yes — the system does not pre-fill); statuses (Pending, Sent, Authenticated, Scanning, Uploaded, Rejected); resend; staff view and download permissions; retention of files.
**Map**: request + token (random, expiring) + file entity separate from content (`BDA-10` in the backend skill); SSO via the existing identity integration, verified in the target environment; validation + antivirus before storing content (`SEC-04`); anonymous-reachable actions re-validate everything (`SEC-08`); SMS through the one working gateway with a test-recipient override empty in production.

## P-06 Configurable thresholds and traffic lights
**Signals**: "green / amber / red", "within permitted period", "approaching limit", "thresholds should come from configurable business rules".
**Ask**: each threshold value, unit and boundary (≤ or <); who changes it; does a change apply retroactively; audit of changes.
**Map**: config entity + protected back office + cached read (`BCF-03`); classification function in BL; never literals (`BRQ-09`).

## P-07 Bilingual texts and notification catalogue
**Signals**: "Translation" lines per story, Arabic and English labels, "all labels, statuses, messages and emails appear in the user's language (right-to-left)", notification IDs and template IDs.
**Ask**: missing translations; placeholders in texts and their source; email vs SMS vs in-app per notification; sender and reply-to; what happens when a recipient has no email.
**Map**: translatable UI texts (`LOC-01`), statuses translated from the server (`LOC-02`), template entity with both languages, outbox + sender timer, RTL checks in the style guide.

## P-08 Auto-created downstream record with back-link
**Signals**: "on approval, the system creates the case", "submitted by: System", "not pre-filled", "show the request link inside the created case", "show the case status back on the request".
**Ask**: which fields are copied (often none); which module owns creation (call its public action, don't write its tables); how status changes flow back; read-only access for downstream reviewers.
**Map**: call the owning module's BL use-case action (`ARC-14`, `PAR-05`); store the link on both sides; status mirror updated by an event or callback; dependency on the other module listed (`BRX-10`).

## P-09 Enhancement of an existing screen
**Signals**: "Currently…", "rename X to Y", "add a button", a URL of a live screen, "same UI/theme/layout as…", "don't create a new application".
**Ask**: the brownfield questions (`references/brownfield-discovery.md` §5).
**Map**: reuse the screen's module or the agreed new front end; keep the old action until retirement is confirmed; never modify the do-not-touch modules; copy the menu rather than editing a shared portal when told so.

## P-10 Inline back-office (CRUD) screens
**Signals**: "manage templates / reasons / types", "add, edit, view inline without separate screens", "confirmation before delete".
**Ask**: who may manage; soft or hard delete; can an item in use be deleted or deactivated; audit fields shown (created by/on, updated by/on); file attachments and their validation.
**Map**: config or reference entity in CS; BL use-case actions with role checks; CW inline-table block; confirmation dialogs; audit columns (`DAT-02`).
