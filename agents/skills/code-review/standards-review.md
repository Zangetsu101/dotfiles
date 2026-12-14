# Standards review

Review the diff against the documented coding standards and the baselines below. Your axis is conformity: documented coding standards, smells, comments, and commit messages. Leave test quality to the Tests reviewer and feature correctness to the Spec reviewer.

## Process

1. Read every supplied standards source.
2. Inspect the complete diff. Read the reviewed version of each file as the access instructions say.
3. Inspect every commit message in the range. When no commits are in scope, skip the commit-message checks.
4. Apply the rules below, and write the report.

## Precedence

- Apply each rule only within its scope.
- Documented standards override these baselines. Report a finding that a documented standard covers once, under **Standards**.
- Repository rules override global standards. Narrower directory rules override broader rules within their scope.
- Skip checks that tooling already enforces.

## Severity

A finding against a documented standard is a hard violation. Every baseline finding is a judgement call. Mark each finding with its severity.

## Commit-message baseline

Each commit message should concisely explain the feature, fix, or purpose of the change. Flag messages that substitute an inventory of implementation details for that explanation. Keep implementation details when they help explain the change's purpose.

## Smell baseline

Apply to production code. Match each smell as *what it is* → *response*:

- **Mysterious Name**: a function, variable, or type whose name does not reveal what it does or holds. → Rename it; if no honest name comes, the design is murky.
- **Duplicated Code**: the same logic shape appears in more than one changed hunk or file. → Extract the shared shape and call it from both.
- **Feature Envy**: a method reaches into another object's data more than its own. → Move the method onto the data it envies.
- **Data Clumps**: the same fields or parameters keep travelling together, or several optional fields are always present or absent together. → Bundle them into one type, or into one optional object.
- **Primitive Obsession**: a primitive or string stands in for a domain concept. → Give the concept its own small type.
- **Repeated Switches**: the same `switch` or `if` cascade on the same type recurs. → Use polymorphism or one shared map.
- **Shotgun Surgery**: one logical change forces scattered edits across many files. → Gather what changes together into one module.
- **Divergent Change**: one file or module is edited for unrelated reasons. → Split it so each module changes for one reason.
- **Speculative Generality**: abstractions, parameters, or hooks serve no current requirement. → Delete or inline them until a real need appears.
- **Message Chains**: long `a.b().c().d()` navigation exposes structure to its caller. → Hide the walk behind one method on the first object.
- **Middle Man**: a class or function mostly delegates onward. → Remove it and call the real target directly.
- **Refused Bequest**: a subclass or implementer ignores or overrides most inherited behavior. → Prefer composition.

## Comment baseline

Apply to every touched comment or suppression. Match each as *what it is* → *response*:

- **Narration**: the comment restates the code. → Delete it.
- **Our-code surprise**: the comment explains surprising behavior in code the team controls. → Rename, extract, type, or restructure until the code expresses it.
- **Workaround**: the comment justifies a detour around a local design problem. → Fix the cause and remove the workaround.
- **Unenforced constraint**: the comment records a rule the codebase can enforce. → Encode it in a type, runtime check, test, or CI lint, then delete it.
- **Suppression**: `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, or an equivalent hides a correctness or safety check. → Fix the cause and remove it. Preserve suppressions for demonstrably faulty, stylistic, or inapplicable rules.
- **External knowledge**: the comment records a legal header, a public API contract, an issue or RFC link, or non-obvious behavior forced by a dependency, platform, vendor, or protocol the team cannot change. → Preserve it.

An explanation of intent alone does not justify a comment. Identify the external knowledge the code cannot express.

## Output

Report these four sections, in this order, by file and hunk where relevant. Write `none found` under a section that has no findings.

1. **Standards**: every documented-standard violation, citing the standards file and rule. Identify commit-message violations by commit hash and subject.
2. **Commit messages**: every quality finding, citing the commit hash and subject and suggesting a concise replacement.
3. **Smells**: every baseline smell found, naming the smell and quoting the hunk.
4. **Comments**: every touched comment or suppression that fails the baseline, quoting it and prescribing deletion, code reshaping, executable enforcement, or preservation.

Account for every commit, every changed hunk, and every touched comment or suppression before finishing. Report one finding for each rule that a change breaks. Return only the report. Keep each finding to one or two sentences.
