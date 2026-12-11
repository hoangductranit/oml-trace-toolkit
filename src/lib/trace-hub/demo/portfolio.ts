import type { OmlModule, Portfolio } from "../types";

/**
 * A small portfolio that stands in for a real sync, so the hub opens with data
 * and the test suite has a fixture with known defects.
 *
 * It is an O11 four-layer application (`_UI`, `_CW`, `_CS`, `_IS`) plus an ODC
 * app that reuses the same data, and it deliberately carries the defects the
 * analyzer is meant to catch: layer violations and a reference cycle, an inline
 * expanded SQL parameter, unbounded aggregates inside loops, a foreign key with
 * no index, an anonymous screen that writes, a secret in a setting, `eval` and
 * `innerHTML` in embedded JavaScript, and `!important` with hard-coded colours in
 * CSS. One module is imported from an encrypted `.oml`, which is what an
 * extraction gap looks like in practice.
 */

const claimsUi: OmlModule = {
  key: "demo-claims-ui",
  name: "Claims_UI",
  displayName: "Claims UI",
  platform: "O11",
  kind: "Reactive",
  app: "Claims Management",
  layer: "EndUser",
  description: "Agent-facing claim screens.",
  revision: 48,
  digest: "demo-ui-48",
  lastModifiedBy: "ana.ferreira",
  lastModifiedAt: "2026-11-28T09:14:00Z",
  sourceKind: "demo",
  sizeBytes: 1_482_000,
  extractionGaps: [],
  dependencies: [
    { module: "Claims_CW", elements: ["SubmitClaim", "GetClaimDashboard"], kind: "Action" },
    // EndUser reaching straight into a Core entity: the layer violation.
    { module: "Claims_CS", elements: ["Claim", "Claimant"], kind: "Entity" },
    { module: "Claims_IS", elements: ["CreditScore_Get"], kind: "Action" },
  ],
  entities: [],
  structures: [
    {
      name: "ClaimRow",
      isPublic: false,
      attributes: [
        { name: "Id", dataType: "Long Integer" },
        { name: "Reference", dataType: "Text" },
        { name: "ClaimantName", dataType: "Text" },
        { name: "Amount", dataType: "Decimal" },
      ],
    },
  ],
  screens: [
    {
      name: "ClaimList",
      kind: "Screen",
      flow: "MainFlow",
      description: "Open claims for the signed-in agent.",
      roles: [],
      anonymous: true,
      writesData: true,
      hasEmptyState: false,
      hasLoadingState: false,
      hasErrorHandling: false,
      widgets: [
        { name: "SearchInput", kind: "Input", bindsTo: "SearchKeyword" },
        {
          name: "ClaimTable",
          kind: "Table",
          inlineStyle: "margin-top: 12px; color: #1f2d3d;",
          cssClasses: ["claims-table"],
        },
        { name: "DeleteButton", kind: "Button", cssClasses: ["btn", "btn-danger"] },
      ],
      aggregates: [
        {
          name: "GetClaims",
          sources: ["Claim", "Claimant", "ClaimStatus", "Branch", "Adjuster", "Policy"],
          joins: ["Claim.ClaimantId = Claimant.Id", "Claim.StatusId = ClaimStatus.Id"],
          filters: ["Claim.IsArchived = False"],
        },
      ],
      actions: ["OnSearch", "OnDeleteClaim"],
    },
    {
      name: "ClaimDetail",
      kind: "Screen",
      flow: "MainFlow",
      description: "Single claim, with the claimant's details.",
      roles: ["ClaimsAgent"],
      anonymous: false,
      hasEmptyState: true,
      hasLoadingState: true,
      hasErrorHandling: false,
      widgets: [
        { name: "AmountInput", kind: "Input", bindsTo: "Claim.Amount", isMandatory: false },
        { name: "SsnLabel", kind: "Text", bindsTo: "Claimant.SSN" },
        { name: "SaveButton", kind: "Button", inlineStyle: "background:#0d6efd;font-size:14px" },
      ],
      aggregates: [
        {
          name: "GetClaimById",
          sources: ["Claim"],
          filters: ["Claim.Id = ClaimId"],
          maxRecords: 1,
        },
      ],
      actions: ["OnSave"],
    },
    {
      name: "Login",
      kind: "Screen",
      flow: "Common",
      description: "Sign-in page.",
      roles: [],
      anonymous: true,
      isPublicByDesign: true,
      hasErrorHandling: true,
      widgets: [{ name: "UsernameInput", kind: "Input", isMandatory: true }],
      aggregates: [],
      actions: ["DoLogin"],
    },
  ],
  actions: [
    {
      name: "OnSearch",
      kind: "ScreenAction",
      isPublic: false,
      owner: "ClaimList",
      parameters: [],
      variables: [{ name: "Keyword", dataType: "Text" }],
      nodes: [
        { id: "ui-search-start", kind: "Start", label: "Start", line: 1, targets: ["ui-search-refresh"] },
        {
          id: "ui-search-refresh",
          kind: "Aggregate",
          label: "Refresh GetClaims",
          line: 2,
          targets: ["ui-search-end"],
          aggregate: { name: "GetClaims", sources: ["Claim", "Claimant"] },
          entityOps: [
            { entity: "Claim", entityModule: "Claims_CS", op: "Read" },
            { entity: "Claimant", entityModule: "Claims_CS", op: "Read" },
          ],
        },
        { id: "ui-search-end", kind: "End", label: "End", line: 3, targets: [] },
      ],
    },
    {
      name: "OnDeleteClaim",
      kind: "ScreenAction",
      isPublic: false,
      owner: "ClaimList",
      parameters: [{ name: "ClaimId", dataType: "Claim Identifier", direction: "In", isMandatory: true }],
      variables: [],
      nodes: [
        { id: "ui-del-start", kind: "Start", label: "Start", line: 1, targets: ["ui-del-delete"] },
        {
          id: "ui-del-delete",
          kind: "ExecuteAction",
          label: "DeleteClaim",
          line: 2,
          targets: ["ui-del-end"],
          // No role check anywhere on this path, and the screen is anonymous.
          call: { module: "Claims_CS", action: "DeleteClaim" },
          entityOps: [{ entity: "Claim", entityModule: "Claims_CS", op: "Delete" }],
        },
        { id: "ui-del-end", kind: "End", label: "End", line: 3, targets: [] },
      ],
    },
    {
      name: "OnSave",
      kind: "ScreenAction",
      isPublic: false,
      owner: "ClaimDetail",
      parameters: [],
      variables: [],
      nodes: [
        { id: "ui-save-start", kind: "Start", label: "Start", line: 1, targets: ["ui-save-if"] },
        {
          id: "ui-save-if",
          kind: "If",
          label: "Amount > 0?",
          line: 2,
          targets: ["ui-save-submit", "ui-save-end"],
        },
        {
          id: "ui-save-submit",
          kind: "ExecuteAction",
          label: "SubmitClaim",
          line: 3,
          targets: ["ui-save-js"],
          call: { module: "Claims_CW", action: "SubmitClaim" },
        },
        {
          id: "ui-save-js",
          kind: "JavaScript",
          label: "RenderReceipt",
          line: 4,
          targets: ["ui-save-end"],
          script: {
            name: "RenderReceipt",
            extracted: true,
            code: `var receipt = $parameters.ReceiptHtml;
// Writes server data straight into the DOM, and runs a formatter from the payload.
document.getElementById("receipt").innerHTML = receipt;
eval($parameters.FormatterScript);
console.log("receipt rendered", $parameters);
$(".claims-table").show();`,
          },
        },
        { id: "ui-save-end", kind: "End", label: "End", line: 5, targets: [] },
      ],
    },
    {
      name: "DoLogin",
      kind: "ScreenAction",
      isPublic: false,
      owner: "Login",
      parameters: [],
      variables: [],
      nodes: [
        { id: "ui-login-start", kind: "Start", label: "Start", line: 1, targets: ["ui-login-handler"] },
        {
          id: "ui-login-handler",
          kind: "ExceptionHandler",
          label: "All Exceptions",
          line: 2,
          targets: ["ui-login-end"],
        },
        { id: "ui-login-end", kind: "End", label: "End", line: 3, targets: [] },
      ],
    },
  ],
  roles: [{ name: "ClaimsAgent", isPublic: true }, { name: "ClaimsSupervisor", isPublic: true }],
  restEndpoints: [],
  settings: [{ name: "ClaimListPageSize", value: "50" }],
  codeFragments: [
    {
      name: "Claims_UI.css",
      lang: "css",
      owner: "ClaimsTheme",
      ownerKind: "Theme",
      extracted: true,
      code: `.claims-table {
  color: #1f2d3d !important;
  font-size: 13px;
  width: 1180px;
}
#receipt {
  background: #ffffff;
  border: 1px solid #cccccc !important;
}
.btn-danger {
  background: #ff0000 !important;
  color: #fff;
}
.claims-table td { padding: 4px }`,
    },
    {
      name: "ClaimList.js",
      lang: "javascript",
      owner: "ClaimList",
      ownerKind: "Screen",
      extracted: true,
      code: `// Required script for the claim list.
var CLAIMS_API_KEY = "sk_live_7f3a9c21d84b4e5f";
function pollClaims() {
  setInterval(function () {
    fetch("/ClaimsAPI/rest/Claims/All?key=" + CLAIMS_API_KEY)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        for (var i = 0; i < data.length; i++) {
          document.querySelector("#claims").innerHTML += "<tr><td>" + data[i].Reference + "</td></tr>";
        }
      });
  }, 1000);
}
pollClaims();`,
    },
  ],
  hasGlobalExceptionHandler: false,
};

const claimsCw: OmlModule = {
  key: "demo-claims-cw",
  name: "Claims_CW",
  displayName: "Claims Core Widgets / Orchestration",
  platform: "O11",
  kind: "Service",
  app: "Claims Management",
  layer: "Orchestration",
  description: "Claim submission orchestration.",
  revision: 31,
  digest: "demo-cw-31",
  lastModifiedBy: "ana.ferreira",
  lastModifiedAt: "2026-11-27T16:02:00Z",
  sourceKind: "demo",
  sizeBytes: 640_000,
  extractionGaps: [],
  dependencies: [
    { module: "Claims_CS", elements: ["Claim", "CreateClaim", "GetClaimTotals"], kind: "Mixed" },
    { module: "Claims_IS", elements: ["CreditScore_Get"], kind: "Action" },
  ],
  entities: [],
  structures: [],
  screens: [],
  actions: [
    {
      name: "SubmitClaim",
      kind: "Server",
      isPublic: true,
      description: "Validates and stores a claim, then scores the claimant.",
      parameters: [
        { name: "ClaimantId", dataType: "Claimant Identifier", direction: "In", isMandatory: true },
        { name: "Amount", dataType: "Decimal", direction: "In", isMandatory: true },
        { name: "ClaimId", dataType: "Claim Identifier", direction: "Out" },
      ],
      variables: [{ name: "Score", dataType: "Integer" }],
      nodes: [
        { id: "cw-sub-start", kind: "Start", label: "Start", line: 1, targets: ["cw-sub-create"] },
        {
          id: "cw-sub-create",
          kind: "ExecuteAction",
          label: "CreateClaim",
          line: 2,
          targets: ["cw-sub-rest"],
          call: { module: "Claims_CS", action: "CreateClaim" },
          entityOps: [{ entity: "Claim", entityModule: "Claims_CS", op: "Create" }],
        },
        {
          id: "cw-sub-rest",
          kind: "RestCall",
          label: "CreditScore_Get",
          line: 3,
          targets: ["cw-sub-update"],
          rest: { endpoint: "CreditScore_Get", method: "GET", isExposed: false },
        },
        {
          id: "cw-sub-update",
          kind: "ExecuteAction",
          label: "UpdateClaimScore",
          line: 4,
          targets: ["cw-sub-end"],
          call: { module: "Claims_CS", action: "UpdateClaim" },
          entityOps: [{ entity: "Claim", entityModule: "Claims_CS", op: "Update" }],
        },
        { id: "cw-sub-end", kind: "End", label: "End", line: 5, targets: [] },
      ],
    },
    {
      name: "GetClaimDashboard",
      kind: "Server",
      isPublic: true,
      description: "Totals per claimant for the agent dashboard.",
      parameters: [{ name: "Totals", dataType: "ClaimTotal List", direction: "Out" }],
      variables: [{ name: "Claimants", dataType: "Claimant List" }],
      nodes: [
        { id: "cw-dash-start", kind: "Start", label: "Start", line: 1, targets: ["cw-dash-list"] },
        {
          id: "cw-dash-list",
          kind: "Aggregate",
          label: "GetClaimants",
          line: 2,
          targets: ["cw-dash-loop"],
          // No MaxRecords and no filter: the whole table comes back.
          aggregate: { name: "GetClaimants", sources: ["Claimant"], filters: [] },
          entityOps: [{ entity: "Claimant", entityModule: "Claims_CS", op: "Read" }],
        },
        {
          id: "cw-dash-loop",
          kind: "ForEach",
          label: "For each claimant",
          line: 3,
          targets: ["cw-dash-query"],
        },
        {
          id: "cw-dash-query",
          kind: "Aggregate",
          label: "GetTotalForClaimant",
          line: 4,
          parentId: "cw-dash-loop",
          targets: ["cw-dash-loop"],
          // A query inside the loop: one round trip per claimant.
          aggregate: {
            name: "GetTotalForClaimant",
            sources: ["Claim"],
            filters: ["Claim.ClaimantId = CurrentClaimant.Id"],
          },
          entityOps: [{ entity: "Claim", entityModule: "Claims_CS", op: "Read" }],
        },
        { id: "cw-dash-end", kind: "End", label: "End", line: 5, targets: [] },
      ],
    },
    {
      name: "ArchiveOldClaims",
      kind: "Timer",
      isPublic: false,
      description: "Nightly archive of settled claims.",
      schedule: "Every day at 02:00",
      timeoutMinutes: 20,
      parameters: [],
      variables: [],
      nodes: [
        { id: "cw-arch-start", kind: "Start", label: "Start", line: 1, targets: ["cw-arch-sql"] },
        {
          id: "cw-arch-sql",
          kind: "SQL",
          label: "ArchiveSettled",
          line: 2,
          targets: ["cw-arch-end"],
          sql: {
            name: "ArchiveSettled",
            query: `UPDATE {Claim}
SET {Claim}.[IsArchived] = 1
WHERE {Claim}.[SettledOn] < @CutOff`,
            parameters: ["CutOff"],
          },
          entityOps: [{ entity: "Claim", entityModule: "Claims_CS", op: "Update" }],
        },
        // No CommitTransaction and no exception handler on a long-running timer.
        { id: "cw-arch-end", kind: "End", label: "End", line: 3, targets: [] },
      ],
    },
  ],
  roles: [],
  restEndpoints: [],
  settings: [{ name: "DashboardCacheMinutes", value: "0" }],
  codeFragments: [],
  hasGlobalExceptionHandler: false,
};

const claimsCs: OmlModule = {
  key: "demo-claims-cs",
  name: "Claims_CS",
  displayName: "Claims Core Services",
  platform: "O11",
  kind: "Service",
  app: "Claims Management",
  layer: "Core",
  description: "Claim data model and CRUD.",
  revision: 77,
  digest: "demo-cs-77",
  lastModifiedBy: "miguel.sousa",
  lastModifiedAt: "2026-12-02T11:45:00Z",
  sourceKind: "oml-binary",
  sourcePath: "imports/Claims_CS.oml",
  sizeBytes: 2_310_400,
  extractionGaps: [
    {
      area: "screen widget tree",
      reason:
        "the module was imported from an encrypted .oml, so widget-level detail could not be read",
      remedy:
        "Sync Claims_CS through Service Studio's MCP server to add widgets, or ignore this gap if the module has no UI.",
    },
  ],
  dependencies: [
    // Core pointing back up at Orchestration: the cycle.
    { module: "Claims_CW", elements: ["GetClaimDashboard"], kind: "Action" },
  ],
  entities: [
    {
      name: "Claim",
      isPublic: true,
      exposeReadOnly: false,
      description: "One insurance claim.",
      volume: "large",
      attributes: [
        { name: "Id", dataType: "Long Integer", isIdentifier: true, isMandatory: true },
        { name: "Reference", dataType: "Text", length: 20, isMandatory: true },
        { name: "ClaimantId", dataType: "Claimant Identifier", isMandatory: true },
        { name: "StatusId", dataType: "ClaimStatus Identifier", isMandatory: true },
        { name: "Amount", dataType: "Decimal", isMandatory: true },
        { name: "Notes", dataType: "Text", length: 4000 },
        { name: "IsArchived", dataType: "Boolean", isMandatory: true },
        { name: "SettledOn", dataType: "Date Time" },
      ],
      indexes: [{ name: "OSIDX_CLAIM_REFERENCE", attributes: ["Reference"], isUnique: true }],
      foreignKeys: [
        // No index on either key, and the claimant key ignores deletes.
        { attribute: "ClaimantId", targetEntity: "Claimant", deleteRule: "Ignore" },
        { attribute: "StatusId", targetEntity: "ClaimStatus", deleteRule: "Protect" },
      ],
    },
    {
      name: "Claimant",
      isPublic: true,
      exposeReadOnly: false,
      description: "Person who filed a claim.",
      volume: "medium",
      attributes: [
        { name: "Id", dataType: "Long Integer", isIdentifier: true, isMandatory: true },
        { name: "Name", dataType: "Text", length: 200, isMandatory: true },
        { name: "Email", dataType: "Email", length: 250 },
        { name: "SSN", dataType: "Text", length: 11, isSensitive: true },
        { name: "DateOfBirth", dataType: "Date", isSensitive: true },
      ],
      indexes: [],
      foreignKeys: [],
    },
    {
      name: "ClaimStatus",
      isPublic: true,
      isStatic: true,
      exposeReadOnly: true,
      description: "Claim lifecycle statuses.",
      volume: "small",
      attributes: [
        { name: "Id", dataType: "Integer", isIdentifier: true, isMandatory: true },
        { name: "Label", dataType: "Text", length: 50, isMandatory: true },
        { name: "IsFinal", dataType: "Boolean", isMandatory: true },
      ],
      indexes: [],
      foreignKeys: [],
    },
    {
      name: "ClaimAudit",
      isPublic: false,
      description: "Who changed what on a claim.",
      volume: "large",
      attributes: [
        { name: "Id", dataType: "Long Integer", isIdentifier: true, isMandatory: true },
        { name: "ClaimId", dataType: "Claim Identifier", isMandatory: true },
        { name: "ChangedBy", dataType: "Text", length: 100 },
        { name: "ChangedOn", dataType: "Date Time", isMandatory: true },
      ],
      indexes: [],
      foreignKeys: [{ attribute: "ClaimId", targetEntity: "Claim", deleteRule: "Delete" }],
    },
  ],
  structures: [
    {
      name: "ClaimTotal",
      isPublic: true,
      attributes: [
        { name: "ClaimantId", dataType: "Claimant Identifier" },
        { name: "Total", dataType: "Decimal" },
      ],
    },
  ],
  screens: [],
  actions: [
    {
      name: "CreateClaim",
      kind: "Server",
      isPublic: true,
      parameters: [
        { name: "Claim", dataType: "Claim", direction: "In", isMandatory: true },
        { name: "ClaimId", dataType: "Claim Identifier", direction: "Out" },
      ],
      variables: [],
      nodes: [
        { id: "cs-create-start", kind: "Start", label: "Start", line: 1, targets: ["cs-create-create"] },
        {
          id: "cs-create-create",
          kind: "Assign",
          label: "CreateOrUpdateClaim",
          line: 2,
          targets: ["cs-create-audit"],
          entityOps: [{ entity: "Claim", op: "Create" }],
        },
        {
          id: "cs-create-audit",
          kind: "Assign",
          label: "CreateClaimAudit",
          line: 3,
          targets: ["cs-create-end"],
          entityOps: [{ entity: "ClaimAudit", op: "Create" }],
        },
        { id: "cs-create-end", kind: "End", label: "End", line: 4, targets: [] },
      ],
    },
    {
      name: "UpdateClaim",
      kind: "Server",
      isPublic: true,
      parameters: [{ name: "Claim", dataType: "Claim", direction: "In", isMandatory: true }],
      variables: [],
      nodes: [
        { id: "cs-upd-start", kind: "Start", label: "Start", line: 1, targets: ["cs-upd-update"] },
        {
          id: "cs-upd-update",
          kind: "Assign",
          label: "UpdateClaim",
          line: 2,
          targets: ["cs-upd-end"],
          entityOps: [{ entity: "Claim", op: "Update" }],
        },
        { id: "cs-upd-end", kind: "End", label: "End", line: 3, targets: [] },
      ],
    },
    {
      name: "DeleteClaim",
      kind: "Server",
      isPublic: true,
      description: "Hard delete, used by the claim list.",
      parameters: [{ name: "ClaimId", dataType: "Claim Identifier", direction: "In", isMandatory: true }],
      variables: [],
      nodes: [
        { id: "cs-del-start", kind: "Start", label: "Start", line: 1, targets: ["cs-del-sql"] },
        {
          id: "cs-del-sql",
          kind: "SQL",
          label: "PurgeClaim",
          line: 2,
          targets: ["cs-del-end"],
          sql: {
            name: "PurgeClaim",
            // Expand Inline on a filter, so the value is concatenated into the statement.
            query: `DELETE FROM {Claim} WHERE {Claim}.[Id] = @ClaimId AND @ExtraFilter`,
            parameters: ["ClaimId", "ExtraFilter"],
            expandInline: ["ExtraFilter"],
          },
          entityOps: [{ entity: "Claim", op: "Delete" }],
        },
        { id: "cs-del-end", kind: "End", label: "End", line: 3, targets: [] },
      ],
    },
    {
      name: "SearchClaims",
      kind: "Server",
      isPublic: true,
      description: "Keyword search over claims and claimants.",
      parameters: [
        { name: "Keyword", dataType: "Text", direction: "In" },
        { name: "Claims", dataType: "Claim List", direction: "Out" },
      ],
      variables: [],
      nodes: [
        { id: "cs-search-start", kind: "Start", label: "Start", line: 1, targets: ["cs-search-sql"] },
        {
          id: "cs-search-sql",
          kind: "SQL",
          label: "SearchClaimsSql",
          line: 2,
          targets: ["cs-search-end"],
          sql: {
            name: "SearchClaimsSql",
            // SELECT *, a leading-wildcard LIKE, no row cap, and a literal join predicate.
            query: `SELECT *
FROM {Claim}, {Claimant}
WHERE {Claim}.[ClaimantId] = {Claimant}.[Id]
  AND (UPPER({Claimant}.[Name]) LIKE '%' + UPPER(@Keyword) + '%'
       OR {Claim}.[Notes] LIKE '%' + @Keyword + '%')
ORDER BY {Claim}.[SettledOn] DESC`,
            parameters: ["Keyword"],
            outputEntities: ["Claim", "Claimant"],
          },
          entityOps: [
            { entity: "Claim", op: "Read" },
            { entity: "Claimant", op: "Read" },
          ],
        },
        { id: "cs-search-end", kind: "End", label: "End", line: 3, targets: [] },
      ],
    },
    {
      name: "GetClaimTotals",
      kind: "Server",
      isPublic: true,
      parameters: [{ name: "Totals", dataType: "ClaimTotal List", direction: "Out" }],
      variables: [],
      nodes: [
        { id: "cs-tot-start", kind: "Start", label: "Start", line: 1, targets: ["cs-tot-sql"] },
        {
          id: "cs-tot-sql",
          kind: "SQL",
          label: "SumByClaimant",
          line: 2,
          targets: ["cs-tot-end"],
          sql: {
            name: "SumByClaimant",
            query: `SELECT {Claim}.[ClaimantId], SUM({Claim}.[Amount]) AS Total
FROM {Claim}
WHERE {Claim}.[IsArchived] = 0
GROUP BY {Claim}.[ClaimantId]`,
            parameters: [],
            maxRecords: 500,
          },
          entityOps: [{ entity: "Claim", op: "Read" }],
        },
        { id: "cs-tot-end", kind: "End", label: "End", line: 3, targets: [] },
      ],
    },
    {
      name: "GetUnusedHelper",
      kind: "Server",
      isPublic: true,
      description: "Left over from the 2024 migration.",
      parameters: [],
      variables: [],
      nodes: [
        { id: "cs-help-start", kind: "Start", label: "Start", line: 1, targets: ["cs-help-end"] },
        { id: "cs-help-end", kind: "End", label: "End", line: 2, targets: [] },
      ],
    },
  ],
  roles: [],
  restEndpoints: [],
  settings: [],
  codeFragments: [],
  hasGlobalExceptionHandler: true,
};

const claimsIs: OmlModule = {
  key: "demo-claims-is",
  name: "Claims_IS",
  displayName: "Claims Integration Services",
  platform: "O11",
  kind: "Service",
  app: "Claims Management",
  layer: "Foundation",
  description: "Credit scoring and payout integrations.",
  revision: 19,
  digest: "demo-is-19",
  lastModifiedBy: "miguel.sousa",
  lastModifiedAt: "2026-10-30T08:20:00Z",
  sourceKind: "demo",
  sizeBytes: 388_000,
  extractionGaps: [],
  dependencies: [],
  entities: [],
  structures: [
    {
      name: "CreditScoreResponse",
      isPublic: true,
      attributes: [
        { name: "Score", dataType: "Integer" },
        { name: "Band", dataType: "Text" },
      ],
    },
  ],
  screens: [],
  actions: [
    {
      name: "CreditScore_Get",
      kind: "Server",
      isPublic: true,
      description: "Calls the bureau's scoring endpoint.",
      parameters: [
        { name: "ClaimantId", dataType: "Claimant Identifier", direction: "In", isMandatory: true },
        { name: "Score", dataType: "Integer", direction: "Out" },
      ],
      variables: [],
      nodes: [
        { id: "is-cs-start", kind: "Start", label: "Start", line: 1, targets: ["is-cs-rest"] },
        {
          id: "is-cs-rest",
          kind: "RestCall",
          label: "GET /score",
          line: 2,
          targets: ["is-cs-end"],
          rest: { endpoint: "CreditBureau/score", method: "GET", isExposed: false },
        },
        // No exception handler: a bureau outage becomes a runtime error for the agent.
        { id: "is-cs-end", kind: "End", label: "End", line: 3, targets: [] },
      ],
    },
  ],
  roles: [],
  restEndpoints: [
    {
      name: "ClaimsAPI.AllClaims",
      method: "GET",
      path: "/Claims/All",
      isExposed: true,
      requiresAuthentication: false,
      description: "Used by the claim list poller.",
    },
    {
      name: "ClaimsAPI.UpdateClaim",
      method: "POST",
      path: "/Claims/{Id}",
      isExposed: true,
      requiresAuthentication: false,
    },
    {
      name: "CreditBureau.Score",
      method: "GET",
      path: "/score",
      isExposed: false,
      requiresAuthentication: true,
    },
  ],
  settings: [
    { name: "CreditBureauBaseUrl", value: "https://scores.example.com/v2" },
    // A live-looking credential sitting in a Site Property.
    { name: "CreditBureauApiKey", value: "AKIA3HV7QZJ2X4EXAMPLE", isSecret: false },
    { name: "CreditBureauTimeoutSeconds", value: "0" },
  ],
  codeFragments: [
    {
      name: "PayoutExtension.cs",
      lang: "csharp",
      owner: "PayoutExtension",
      ownerKind: "Module",
      extracted: true,
      code: `public string BuildPayoutCommand(string account, decimal amount) {
    // String-built command, and the connection string is in the code.
    var conn = "Server=prod-sql;User Id=sa;Password=Payouts!2024;";
    return "exec sp_Payout '" + account + "', " + amount;
}`,
    },
  ],
  hasGlobalExceptionHandler: false,
};

const claimsPortalOdc: OmlModule = {
  key: "demo-odc-claims-portal",
  name: "ClaimsPortal",
  displayName: "Claims Portal (ODC)",
  platform: "ODC",
  kind: "ODCApp",
  app: "Claims Portal",
  // ODC has no Architecture Canvas: an asset is an app or a library.
  layer: "App",
  description: "Claimant self-service portal on ODC.",
  revision: 12,
  digest: "demo-odc-12",
  lastModifiedBy: "sara.lim",
  lastModifiedAt: "2026-12-05T13:31:00Z",
  sourceKind: "demo",
  sizeBytes: 912_000,
  extractionGaps: [
    {
      area: "server action flows",
      reason:
        "ODC source code was read from the Asset Repository API, which does not expose node-level logic for service actions",
      remedy:
        "Open the app in ODC Studio, or re-sync once the hub's ODC connector can read the action bodies, to trace inside these actions.",
    },
  ],
  dependencies: [
    // ODC cannot consume an O11 module: this reference cannot be real.
    { module: "Claims_CS", elements: ["Claim"], kind: "Entity" },
    { module: "ClaimsShared_LIB", elements: ["FormatReference"], kind: "Action" },
  ],
  entities: [
    {
      name: "PortalClaim",
      isPublic: true,
      exposeReadOnly: true,
      description: "Claim copy the portal reads.",
      volume: "large",
      attributes: [
        { name: "Id", dataType: "Long Integer", isIdentifier: true, isMandatory: true },
        { name: "Reference", dataType: "Text", length: 20, isMandatory: true },
        { name: "ClaimantEmail", dataType: "Email", length: 250, isSensitive: true },
        { name: "Amount", dataType: "Decimal", isMandatory: true },
        { name: "StatusLabel", dataType: "Text", length: 50 },
      ],
      indexes: [],
      foreignKeys: [{ attribute: "ClaimantId", targetEntity: "Claimant", deleteRule: "Ignore" }],
    },
  ],
  structures: [],
  screens: [
    {
      name: "MyClaims",
      kind: "Screen",
      flow: "PortalFlow",
      description: "Claims belonging to the signed-in claimant.",
      roles: [],
      anonymous: true,
      writesData: true,
      hasEmptyState: false,
      hasLoadingState: true,
      hasErrorHandling: false,
      widgets: [
        { name: "ClaimList", kind: "List", cssClasses: ["portal-list"] },
        { name: "UploadButton", kind: "Button", inlineStyle: "color:#198754" },
      ],
      aggregates: [{ name: "GetMyClaims", sources: ["PortalClaim"], filters: [] }],
      actions: ["OnUpload"],
    },
    {
      name: "ClaimUpload",
      kind: "Screen",
      flow: "PortalFlow",
      roles: ["Claimant"],
      anonymous: false,
      hasEmptyState: true,
      hasLoadingState: true,
      hasErrorHandling: true,
      widgets: [{ name: "FileUpload", kind: "Upload", isMandatory: true }],
      aggregates: [],
      actions: ["OnSubmitUpload"],
    },
  ],
  actions: [
    {
      name: "OnUpload",
      kind: "ScreenAction",
      isPublic: false,
      owner: "MyClaims",
      parameters: [],
      variables: [],
      nodes: [
        { id: "odc-up-start", kind: "Start", label: "Start", line: 1, targets: ["odc-up-js"] },
        {
          id: "odc-up-js",
          kind: "JavaScript",
          label: "UploadToStorage",
          line: 2,
          targets: ["odc-up-dest"],
          script: {
            name: "UploadToStorage",
            extracted: true,
            code: `const token = localStorage.getItem("portal_token");
// No catch, and the response is injected as markup.
fetch("/rest/Upload", { method: "POST", headers: { Authorization: token }, body: $parameters.File })
  .then(res => res.text())
  .then(html => { document.querySelector("#result").innerHTML = html; });
window.claimDebug = { token: token, file: $parameters.File };`,
          },
        },
        {
          id: "odc-up-dest",
          kind: "Destination",
          label: "ClaimUpload",
          line: 3,
          targets: [],
        },
      ],
    },
    {
      name: "OnSubmitUpload",
      kind: "ScreenAction",
      isPublic: false,
      owner: "ClaimUpload",
      parameters: [],
      variables: [],
      nodes: [
        { id: "odc-sub-start", kind: "Start", label: "Start", line: 1, targets: ["odc-sub-call"] },
        {
          id: "odc-sub-call",
          kind: "ExecuteAction",
          label: "StoreUpload",
          line: 2,
          targets: ["odc-sub-handler"],
          call: { action: "StoreUpload" },
          entityOps: [{ entity: "PortalClaim", op: "Update" }],
        },
        {
          id: "odc-sub-handler",
          kind: "ExceptionHandler",
          label: "All Exceptions",
          line: 3,
          targets: ["odc-sub-end"],
        },
        { id: "odc-sub-end", kind: "End", label: "End", line: 4, targets: [] },
      ],
    },
    {
      name: "StoreUpload",
      kind: "Server",
      isPublic: false,
      parameters: [{ name: "File", dataType: "Binary Data", direction: "In", isMandatory: true }],
      variables: [],
      nodes: [
        { id: "odc-store-start", kind: "Start", label: "Start", line: 1, targets: ["odc-store-sql"] },
        {
          id: "odc-store-sql",
          kind: "SQL",
          label: "TouchClaim",
          line: 2,
          targets: ["odc-store-end"],
          sql: {
            name: "TouchClaim",
            // Aurora PostgreSQL on ODC: GETDATE/ISNULL and square brackets are T-SQL.
            query: `UPDATE {PortalClaim}
SET [UpdatedOn] = GETDATE(), [StatusLabel] = ISNULL(@Status, 'Received')
WHERE [Id] = @ClaimId`,
            parameters: ["Status", "ClaimId"],
          },
          entityOps: [{ entity: "PortalClaim", op: "Update" }],
        },
        { id: "odc-store-end", kind: "End", label: "End", line: 3, targets: [] },
      ],
    },
  ],
  roles: [{ name: "Claimant", isPublic: true }],
  restEndpoints: [
    {
      name: "PortalAPI.Upload",
      method: "POST",
      path: "/rest/Upload",
      isExposed: true,
      requiresAuthentication: false,
    },
  ],
  settings: [
    { name: "StorageBucket", value: "claims-portal-uploads" },
    { name: "PortalSessionToken", isSecret: true },
  ],
  codeFragments: [
    {
      name: "portal.css",
      lang: "css",
      owner: "PortalTheme",
      ownerKind: "Theme",
      extracted: true,
      code: `.portal-list {
  display: flex !important;
  gap: 8px;
  color: #198754;
  width: 980px;
}
.portal-list .item { font-size: 12px; margin-left: -4px }
div > span > a { text-decoration: none !important; }`,
    },
    {
      name: "portal-boot.js",
      lang: "javascript",
      owner: "ClaimsPortal",
      ownerKind: "Module",
      extracted: false,
      reason:
        "the ODC Asset Repository returned the script as a minified bundle, so the hub kept the reference but not readable source",
    },
  ],
  hasGlobalExceptionHandler: false,
};

/**
 * The ODC library the portal already references, so the ODC side of the demo
 * shows the dependency ODC is built around: an app consuming a library, which is
 * strong on purpose.
 */
const claimsSharedLib: OmlModule = {
  key: "demo-odc-claims-shared",
  name: "ClaimsShared_LIB",
  displayName: "Claims Shared (ODC library)",
  platform: "ODC",
  kind: "ODCLibrary",
  app: "Claims Shared",
  layer: "Library",
  description: "Reference data and formatting shared by the ODC claims apps.",
  revision: 7,
  digest: "demo-odc-lib-7",
  sourceKind: "demo",
  sizeBytes: 141_000,
  extractionGaps: [],
  dependencies: [],
  entities: [
    {
      name: "ClaimReference",
      isPublic: true,
      isStatic: true,
      exposeReadOnly: true,
      attributes: [
        { name: "Id", dataType: "Long Integer", isIdentifier: true, isMandatory: true },
        { name: "Code", dataType: "Text", length: 20, isMandatory: true },
        { name: "Label", dataType: "Text", length: 100 },
      ],
      indexes: [{ name: "IX_Code", attributes: ["Code"], isUnique: true }],
      foreignKeys: [],
    },
  ],
  structures: [],
  screens: [],
  actions: [
    {
      name: "FormatReference",
      kind: "Server",
      isPublic: true,
      isFunction: true,
      parameters: [
        { name: "Code", dataType: "Text", direction: "In", isMandatory: true },
        { name: "Formatted", dataType: "Text", direction: "Out" },
      ],
      variables: [],
      nodes: [
        { id: "lib-fmt-start", kind: "Start", label: "Start", line: 1, targets: ["lib-fmt-assign"] },
        { id: "lib-fmt-assign", kind: "Assign", label: "Formatted", line: 2, targets: ["lib-fmt-end"] },
        { id: "lib-fmt-end", kind: "End", label: "End", line: 3, targets: [] },
      ],
    },
  ],
  roles: [],
  restEndpoints: [],
  settings: [],
  codeFragments: [],
  hasGlobalExceptionHandler: true,
};

/**
 * A second ODC app, which does both things the ODC rules care about: it consumes
 * the shared library, and it reaches straight into the other app's entity. The
 * first is the intended strong dependency; the second is the coupling two apps
 * are supposed to avoid.
 */
const adjusterWorkbenchOdc: OmlModule = {
  key: "demo-odc-adjuster-workbench",
  name: "AdjusterWorkbench",
  displayName: "Adjuster Workbench (ODC)",
  platform: "ODC",
  kind: "ODCApp",
  app: "Adjuster Workbench",
  layer: "App",
  description: "Where adjusters work the claims the portal takes in.",
  revision: 4,
  digest: "demo-odc-wb-4",
  lastModifiedBy: "dinh.tran",
  lastModifiedAt: "2026-12-08T02:14:00Z",
  sourceKind: "demo",
  sizeBytes: 388_000,
  extractionGaps: [],
  dependencies: [
    { module: "ClaimsShared_LIB", elements: ["ClaimReference", "FormatReference"], kind: "Mixed" },
    { module: "ClaimsPortal", elements: ["PortalClaim"], kind: "Entity" },
  ],
  entities: [],
  structures: [],
  screens: [
    {
      name: "Workbench",
      kind: "Screen",
      flow: "MainFlow",
      roles: ["Adjuster"],
      widgets: [
        { name: "ClaimTable", kind: "Table", bindsTo: "GetPortalClaims.List" },
        { name: "RefreshButton", kind: "Button" },
      ],
      aggregates: [
        {
          name: "GetPortalClaims",
          sources: ["PortalClaim"],
          filters: ["PortalClaim.StatusLabel <> \"Closed\""],
          maxRecords: 50,
        },
      ],
      actions: ["Reassign"],
      hasEmptyState: true,
      hasLoadingState: true,
      hasErrorHandling: true,
      writesData: true,
    },
  ],
  actions: [
    {
      name: "Reassign",
      kind: "ScreenAction",
      isPublic: false,
      owner: "Workbench",
      parameters: [{ name: "ClaimId", dataType: "Long Integer", direction: "In", isMandatory: true }],
      variables: [],
      nodes: [
        { id: "wb-re-start", kind: "Start", label: "Start", line: 1, targets: ["wb-re-update"] },
        {
          id: "wb-re-update",
          kind: "Assign",
          label: "Set adjuster",
          line: 2,
          targets: ["wb-re-end"],
          entityOps: [{ entity: "PortalClaim", entityModule: "ClaimsPortal", op: "Update" }],
        },
        { id: "wb-re-end", kind: "End", label: "End", line: 3, targets: [] },
      ],
    },
  ],
  roles: [{ name: "Adjuster", isPublic: false }],
  restEndpoints: [],
  settings: [],
  codeFragments: [],
  hasGlobalExceptionHandler: true,
};

export const DEMO_PORTFOLIO_ID = "demo";

export function demoModules(): OmlModule[] {
  return JSON.parse(
    JSON.stringify([
      claimsUi,
      claimsCw,
      claimsCs,
      claimsIs,
      claimsPortalOdc,
      claimsSharedLib,
      adjusterWorkbenchOdc,
    ]),
  ) as OmlModule[];
}

export function demoPortfolio(): Portfolio {
  return {
    id: DEMO_PORTFOLIO_ID,
    name: "Claims demo (O11 + ODC)",
    syncedAt: new Date("2026-12-06T07:00:00Z").toISOString(),
    environment: { platform: "O11", host: "demo.outsystemsenterprise.com", stage: "Development" },
    modules: demoModules(),
  };
}
