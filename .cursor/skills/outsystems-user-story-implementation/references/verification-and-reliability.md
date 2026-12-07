# Story verification and reliable acceptance

## Carry the analysis forward

Consume the BRD register, source revision, decisions, glossary and affected-story blockers before asking questions. Keep criterion IDs scoped by story and task/test IDs unique within the trace file. Record the target app/environment and current dependency contracts. Reuse the user's existing authorization; a gate records whether requirements and authority are sufficient, not whether the user repeated the same approval.

Follow the actual producer/consumer graph when implementing and publishing. The CS/BL/IS/CW/FE sequence is a responsibility map; integration producers may precede BL consumers. Apply O11 or ODC mechanisms only after verifying the platform and installed tool contracts. Respect user-reserved publish/dependency steps and continue independent work.

## Evidence ledger (RQE-02, RQE-03)

For each test record expected versus observed result, environment, application version, role, locale, provider/mock mode, time and evidence reference. Record `baseline.sourceRevision`, `baseline.applicationVersion` and `baseline.environment` for a completion claim. If a suite spans versions, split its baselines rather than implying one shared run.

Keep prepared, model validated, merged, published and runtime verified separate. A clean model, a created action, a screenshot of an old deployment or a passing mock is not evidence for an untested live workflow. Observe asynchronous durable outcomes with bounded waiting; report pending or unknown outcomes without replaying non-idempotent commands.

Gate C passes only for accepted scope whose criteria pass with evidence and whose required tasks, manual steps and Definition of Done are complete. Fail, Blocked and Not tested remain unfinished even when an owner explains them. A scope change requires a decision reference and updated criteria/tests; dropping an item does not silently make the original scope complete. A complete verification report can legitimately leave Gate C false.

## Trace schema and checker limits (RQE-01, RQE-04)

Collections are arrays of objects; link/dependency fields are arrays of nonempty string IDs. Question status is `open`, `answered` or `assumed`; answered items need an answer. Gates use actual booleans. Criteria use `Given`, `Proposed`, `Confirmed` or `Dropped`; a Dropped criterion or Changed result needs `decision`. Preserve task dependency order and reject cycles.

At acceptance, passing tests need their own `evidence` reference. `manualSteps` may contain pending text during planning; a passed Gate C requires completed objects with `status: "done"` and `evidence`. All standard DoD fields must be true for that completion claim. For a project-specific DoD, document the mapping before running the checker; do not mark unavailable checks true just to pass.

Exit 2 means malformed input, 1 means detected errors, and 0 means no covered errors for the requested phase. The script checks assertions and references, not the existence/truth of linked evidence or authorization. Never fabricate evidence to satisfy it. The worked example is explicitly synthetic and must not be reused as a real test report.

## Acceptance cases drawn from prior work

- An authorized supervisor can enter the reason required by a reassignment/force-release operation, even without general edit permission; the server checks current action/state rights.
- Historical relationships use the application-time snapshot. Consumer imports include all attributes needed for the real query.
- Switching from mock to live data refreshes all dependent blocks and rejects late responses from the previous subject/provider.
- A browser session expiring or a user-reserved publish step blocks the affected runtime checks, while independent authorized repairs continue.

## Research basis

[OutSystems testability](https://success.outsystems.com/documentation/11/testing_apps/develop_for_testability/) supports testing logic and APIs at appropriate boundaries; [O11 testing guidelines](https://success.outsystems.com/documentation/11/testing_apps/outsystems_testing_guidelines/) and [ODC UI testing](https://success.outsystems.com/documentation/outsystems_developer_cloud/testing_apps/web_ui_testing/) support combining test levels according to risk. [Scrum's Definition of Done](https://scrumguides.org/scrum-guide.html) concerns completed product quality. The evidence ledger, gate encoding and scenario choices are house conventions, not new OutSystems guarantees. Reviewed 2026-11-22.
