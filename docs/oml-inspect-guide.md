# OML Inspect tool: how-to guide (ODC and OutSystems 11)

This guide answers the five questions in the "Re-sharing Issac's OML Inspect tool" item. It covers OutSystems 11 (O11) and OutSystems Developer Cloud (ODC).

**Status:** Issac's tool source was not available when this guide was written. Answers marked **[To confirm]** are general guidance and must be checked against the tool's README or code before sharing with the team.

## Platform basics

| | OutSystems 11 (O11) | ODC |
|---|---|---|
| Desktop IDE | Service Studio | ODC Studio (web) |
| Module format | `.oml` files | ODC application and library models |
| AI/automation entry point | In-process Service Studio MCP server, which changes the open module through the Model API | ODC MCP server |

## 1. Configure and run the tool on a laptop

**O11**
1. Install Service Studio matching your platform version.
2. Clone or copy the tool's project into a local folder.
3. Open the tool's `.oml` module in Service Studio and publish it to your local or working environment.
4. **[To confirm]** Any extra prerequisites (for example, .NET or Node) listed in the tool's README.

**ODC**
1. Open ODC Studio for your tenant in the browser.
2. Import or open the tool's app or library from the tenant.
3. Run it from ODC Studio's preview, or publish it to the environment you use.
4. **[To confirm]** Whether the tool also needs a local companion process.

## 2. Log in to the working environment

- **O11:** Add the environment's URL and credentials in Service Studio (Environment and Server settings). Access depends on your LifeTime or platform-server permissions.
- **ODC:** Sign in to the ODC portal with your tenant account. The tool uses the same tenant login.
- **[To confirm]** Which environment or tenant the tool expects by default, and whether it needs a service account instead of a personal login.

## 3. Get the OMLs with zero tokens and get all OMLs

- **O11:** Export or read the `.oml` files of the module directly from the local Service Studio project or the environment, without calling any AI or API service. This uses no tokens.
- **ODC:** Use ODC Studio's app export or the tenant's app and library listing to get the model definitions, again without an AI call.
- **[To confirm]** The exact command or button the tool uses to fetch all OMLs in one pass, and whether any step calls an external API that consumes tokens.

## 4. Use the tool to trace a coding flow

1. Pick the entry point, such as a screen, action, or server action.
2. Run the tool's trace on it. It follows the calls, entities, and integrations it reaches.
3. Read the output in the order the flow executes, then check any missing or external calls by hand.
- **[To confirm]** The trace command and output format in Issac's tool.

## 5. Integrate Claude Code into the tool

Claude Code can drive the tool through the platform's MCP server.

- **O11:** Use the Service Studio MCP server, which exposes the `applyModelApiCode` tool. Claude Code calls it to read or change the open module. Register the server in Claude Code's MCP settings, then call the tool from the trace or inspect workflow.
- **ODC:** Register the ODC MCP server in Claude Code's MCP settings, then use its tools to list apps and read their definitions for the trace.
- **[To confirm]** Whether Issac's tool already exposes an MCP or CLI entry point Claude Code can call directly. If it does, use that instead of the raw platform server.

## Open gaps

- Issac's tool location and source (repo, ODC app, or O11 module) are not known yet.
- Each **[To confirm]** item needs Issac's README or code.
- The bonus items (reshaping the tool to support both O11 and ODC, and a new AI tool) are not covered here and need a separate plan before any OutSystems work starts.
