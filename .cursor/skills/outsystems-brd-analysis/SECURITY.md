# Security policy

This repository contains guidance (Markdown) and small zero-dependency Node.js scripts. It has no runtime service.

## Reporting
- **Confidential data committed by mistake** (client names, real BRD text, personal data, internal URLs, credentials): report it privately right away through a GitHub **Security Advisory** (Security → Report a vulnerability). Don't open a public issue that repeats the data. Maintainers will remove it and rewrite history if needed.
- **A rule that would lead to an insecure or privacy-violating analysis** (for example, advice that lets sensitive data flow to an AI tool, or that skips access-control or audit questions): open a Security Advisory or an issue labelled `security`, with the rule ID and the source.
- **A vulnerability in the scripts** (`scripts/*.mjs`): report it privately through a Security Advisory.

The scripts only read local files (BRD text, register JSON) and print a report. They make no network calls and run nothing external.

## Handling real requirements safely
The skill tells agents never to put real personal data into examples, prompts or specs for AI tools (`BRI-09`). When you use it on a real BRD, keep the BRD and the analysis outputs in your private workspace, not in this repository.

## Scope
OutSystems platform vulnerabilities are **out of scope**. Report them to OutSystems through their official support and security channels.
