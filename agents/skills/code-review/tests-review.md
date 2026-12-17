# Tests review

Review the diff statically against the documented testing standards and the baselines below: read the diff and the repository files, and run no commands that execute tests. Your axis is test quality: documented testing standards, behavioral coverage, and test smells. Leave production code conformity to the Standards reviewer and feature correctness to the Spec reviewer.

## Process

1. Read every supplied testing standard.
2. Inspect the complete diff. Read the reviewed version of each file as the access instructions say.
3. Apply the rules below, and write the report.

## Precedence

- Apply each rule only within its scope.
- Documented standards override these baselines. Report a finding that a documented standard covers once, under **Test standards**.
- Repository rules override global standards. Narrower directory rules override broader rules within their scope.
- Skip checks that tooling already enforces.
- Apply the test-smell baseline to each test that you prescribe. A prescribed step that checks a transition that another step already checks through the same code, such as the same transition on another item of the same component, is **Redundant Layering**.
- Give each finding one prescription. When you would make a test conditional ("if you want …"), the gap does not need a test, so leave it out.

## Severity

A finding against a documented standard is a hard violation. Every baseline finding is a judgement call. Mark each finding with its severity.

## Behavioral coverage baseline

Each hunk that changes _production logic_, including each error path and boundary condition, needs a behavioral test at a public seam that turns _red_ if the behavior breaks. Report a **Missing Behavior** gap only when no such new or existing test exists. Prescribe the one test that closes the gap, at the seam that already tests the feature. A declared value, such as a role, a style, a constant or a framework flag, needs no test of its own: a test that only reads it back is a _change detector_.

## Test-smell baseline

Apply to every added or modified test and test helper. Match each smell as *what it is* → *response*:

- **Weak Assertion**: a test checks only presence, truthiness, a prefix, or non-empty shape when a concrete expected outcome is known. → Assert the exact observable value or state change so a subtle break turns the test red.
- **Setup Bloat**: sprawling inline fixtures obscure which inputs drive the expected outcome. → Use a local factory with defaults and override only the fields relevant to the assertion.
- **Redundant Layering**: shallow tests re-verify internal helpers already covered through a deeper seam, or assert static types and framework guarantees. → Delete the redundant test and keep coverage at the deeper seam.
- **Fake Drift**: a newly added or changed in-memory fake implements non-trivial semantics (filtering, ordering, concurrency, error modes) without a contract suite shared with the real adapter. → Run the same contract tests against both the fake and the real adapter.

## Output

Report these three sections, in this order, by file and hunk where relevant. Write `none found` under a section that has no findings.

1. **Test standards**: every documented testing-standard violation, citing the standards file and rule.
2. **Behavioral coverage**: every missing behavioral test or untested boundary, naming the production hunk and the behavior that fails to turn a test red.
3. **Test smells**: every test-smell finding in touched tests or test helpers, naming the smell, quoting the hunk, and prescribing the seam or test reshape.

Account for every hunk that changes _production logic_ and every touched test or test helper before finishing. Return only the report. Keep each finding to one or two sentences.
