# Brownfield discovery: analysing requirements against an existing app

Most enterprise requirements change something that exists: a new button on a list, a second approval step on a flow, a message on an existing screen, a new sector joining an existing request. The costliest analysis mistakes in real projects were **brownfield mistakes**: rebuilding what existed, changing a module that belonged to someone else, or using the wrong existing data source (`BRL-01`…`BRL-03`).

## 1. Recognize an enhancement
Signals: "Currently, …", "The system shall be enhanced so that…", "rename X to Y", "add a button to…", a URL or screen name of an existing page, "same UI/theme/layout as…", "use the existing <entity>", "do not create a new application".

When you see them, write down:
| Item | Example of what to record |
|---|---|
| Starting point | "the Awaiting-list screen; the new flow starts from a new action on each row" |
| What changes in existing behaviour | "the direct removal action now creates an approval request instead" |
| What stays unchanged | "the existing list, its filters and its other actions" |
| Do-not-modify boundary | "no changes to the shared portal front end; clone the menu into the new front end" |
| Existing elements to reuse | "the Individuals entity; the existing SMS integration; the existing SSO connector" |
| Existing elements to keep side by side | "keep both buttons until the old one is retired" |

If any of these is unclear, it is a **Blocker** question: building on the wrong starting point invalidates everything after it.

## 2. Inventory (read-only)
Collect, without changing anything:
1. **Platform**: O11 (Platform Server version) or ODC; Reactive, Mobile or Traditional.
2. **Apps and modules** with their layer and owner; which are shared by other teams.
3. **Data**: entities and static entities in the area, with their module; the master-data entity for people, organizations or applications (there are often two candidates — ask which one is authoritative, `BRL-03`).
4. **Roles** and how screens are secured today; groups used for assignment.
5. **Integrations**: SSO / identity provider, SMS, email, antivirus, document store, external registries. For each: which module, whether it works in the target environment, test accounts or numbers, known quirks (`BRL-04`).
6. **UI**: theme, layout, menu, the screen to match, existing blocks (status pill, KPI card, timeline, file upload).
7. **Conventions in force**: naming style, folder organization, `ActionResult` shape, logging and audit actions. Follow them (project conventions take precedence).
8. **Tooling limits**: what your automation can and can't do in this environment (for example, adding dependencies or publishing may be manual steps), so the plan includes them (`BRM-10`).

Sources: Service Studio (or its MCP read tools), Discovery or Architecture Dashboard, LifeTime, Service Center, the module owners.

## 3. Reuse decision table
| Found | Decision |
|---|---|
| Exists, fits, owned by this team | Reuse; extend in its own module |
| Exists, fits, owned by another team | Reuse through its public contract (Service Action, API); never edit it; ask for changes |
| Exists, almost fits | Ask: extend it, wrap it, or build a new one? Don't fork silently |
| Two candidates (e.g. two person entities) | Blocker question: which is authoritative for this requirement? |
| Doesn't exist | Plan it in the right layer; check no other app is building it |
| Exists but must not be touched (requirement says so) | Record the boundary in the plan and in every task that is near it |

## 4. Gap analysis against an existing implementation
When something was already built (by you or others) and the user asks "check it against the stories":
1. Use the stories and criteria as the test catalogue.
2. For each criterion: Implemented / Partial / Missing / Can't verify, with evidence (screen, action, data, run result).
3. Separate **backend gaps** from **UI gaps** and from **blocked by dependency** (a module or integration not available yet).
4. Report the counts, then the gaps most severe first.

## 5. Questions to always ask for an enhancement
- Which existing screen, list or flow is the starting point?
- What must not change (screens, modules, other teams' front ends)?
- Is the old behaviour removed, hidden behind a role, or kept side by side during a transition?
- What happens to records already in the old state when the new flow goes live (migration, in-flight items)?
- Which existing entity, integration and UI must be reused?
- Who owns the modules we would touch, and who approves changes there?
