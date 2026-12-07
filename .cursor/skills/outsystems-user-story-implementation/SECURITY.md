# Security policy

This repository contains guidance (Markdown) and small zero-dependency Node.js scripts. It has no runtime service.

## Reporting
- **Guidance that would lead to insecure delivery** (for example, a step that would put personal data or secrets into an AI agent's prompt, skip a server-side authorization check, or let an agent publish without review): open a GitHub **Security Advisory** (Security → Report a vulnerability) or an issue labelled `security`, with the rule ID and the source.
- **A vulnerability in the scripts** (`scripts/*.mjs`): report it privately through a Security Advisory. Don't open a public issue.
- **Confidential data committed by mistake** (client names, personal data, credentials): report it privately right away. Maintainers will remove it and rewrite history if needed.

The scripts only read local files (story text, traceability JSON) and print a report. They make no network calls and run nothing external.

## Scope
OutSystems platform and OutSystems MCP vulnerabilities are **out of scope**. Report them to OutSystems through their official support and security channels.
