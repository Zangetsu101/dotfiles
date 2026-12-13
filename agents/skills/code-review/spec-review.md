# Spec review

Review the diff against the supplied spec, within the supplied scope. Treat the scope as the full set of requirements.

Read the complete spec and inspect the complete diff. Read the reviewed version of each file as the access instructions say. Trace each requirement in the scope to the changed implementation, and trace each material changed behavior back to a requirement in the scope.

## Output

Report these three sections, in this order. Write `none found` under a section that has no findings.

1. **Missing**: requirements that are missing or only partly implemented.
2. **Scope creep**: behavior that the diff adds and the scope does not request.
3. **Incorrect**: requirements that appear implemented but whose implementation is incorrect.

Quote the relevant spec line for every finding and identify the corresponding file and hunk. Return only the report, under 400 words.
