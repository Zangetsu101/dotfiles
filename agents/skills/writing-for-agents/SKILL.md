---
name: writing-for-agents
source: https://github.com/mattpocock/skills/tree/main/skills/productivity/writing-for-agents
description: Use before creating, editing, or reviewing a skill, AGENTS.md, CLAUDE.md, tool metadata, a document they point to, or a brief for a subagent or thread.
---

When working on a skill, read [`SKILL-MECHANICS.md`](SKILL-MECHANICS.md) for invocation choice, splitting by invocation, and router skills.

For a brief to a subagent or thread, the child starts cold. State the goal, a checkable completion criterion, and only the facts that the child cannot look up.

## Context pointers

A **context pointer** sits in the agent's context, names out-of-context material, and states when to load it (a skill `description`, a tool description, a line in `AGENTS.md`). The pointer's wording, not its target, governs whether and how reliably the agent reaches the material. If a must-have target fails to fire, sharpen the pointer first; inline the material only if sharpening fails.

A pointer states what the material is and lists the distinct **branches** (cases taking different paths) that trigger it. Because always-loaded pointers cost on every turn, prune them harder than the body:

- **Front-load the leading word**: the pointer is where triggering happens.
- **One trigger per branch.** Collapse synonyms that rename the same case; keep only genuinely distinct branches.
- **Cut identity** the name or body already carries.

## The two loads

Every document and pointer spends one of two budgets:

- **Context load**: always-loaded material (`AGENTS.md`, skill and tool descriptions) spending tokens and attention every turn whether or not it fires.
- **Cognitive load**: what the user must remember exists and when to invoke it. Spend it where human judgment matters; remove it where it does not.

Pointer-reached material trades full context load for one pointer line. Material with no pointer rides entirely on cognitive load.

## Information hierarchy

Documents combine **steps** (ordered actions) and **reference** (rules or facts consulted on demand; flat peer-sets are fine). Place each piece on the hierarchy by how immediately the agent needs it:

1. **In-file steps**: what the agent does, in order.
2. **In-file reference**: rules that every branch needs.
3. **Disclosed reference**: a separate file (sibling or external) behind a context pointer, loaded only when its branch fires.

**Progressive disclosure** moves reference out of the main file and behind a context pointer. Use branching as the test: inline what every branch needs, and disclose what only some branches reach. In step-based documents, inlining branch-only reference buries the steps and turns following them into a coin-flip.

**Co-location** is the within-file companion: keep a concept's definition, rules, and caveats under one heading rather than scattered across sections. (Duplication repeats one meaning in two places; scattering fragments one meaning across many.)

**Sprawl** happens when a file grows too long even with live, unique lines, thinning attention across the whole document. Cure it by disclosing reference behind pointers and splitting by branch or sequence. Each split adds a pointer or a name to remember, so split only when the cut earns that load.

## Steps and completion criteria

Every step ends on a **completion criterion** with two levers:

- **Clarity**: can the agent distinguish done from not-done? Vague bounds (`"understanding reached"`) invite **premature completion** because visible later steps pull attention forward. Defend in order: sharpen the bound first; only if it is irreducibly fuzzy *and* rushing is observed, split the sequence across a real context boundary (a handoff or subagent; an inline call leaves later steps in context). Keep sequences that rely on this boundary split.
- **Demand**: `"every modified model accounted for"` forces thorough investigation where `"produce a change list"` does not. Demand applies to flat reference too (`"every rule applied"` gives an all-reference document an exhaustiveness bar).

## Leading words

A **leading word** is a compact concept already in the model's pretraining (`_lesson_`, `_fog of war_`, `_tracer bullets_`). Repeated as a token, not a sentence, it recruits existing priors and anchors execution in the body. In a pointer, it anchors invocation: when the same word appears in the user's prompts, docs, and code, the agent links that shared language to the material. Prefer pretrained words over coined jargon, which pays definition tokens without recruiting priors.

_Hunt_ for repeated multi-word phrases and collapse each into a single token. Assume that every document has restatements to find:

- `"fast, deterministic, low-overhead"` → `_tight_` (a _tight_ loop)
- `"a repro test you trust"` → `_red_` (the test fails _red_ on the bug or it doesn't; turns a fuzzy gate into a binary observable state)

## Positive phrasing

State the target behavior (`"write one-line comments"`) rather than prohibiting the unwanted one. Prohibitions drag the forbidden behavior into context and make it more available, not less. Use a prohibition only for a hard guardrail that cannot be stated positively, and pair it with the positive target.

## Pruning

- **Single source of truth**: keep each meaning in one authoritative place. Duplication costs tokens, creates drift, and inflates a rule's prominence past its rank. (Leading words repeat a token, never the full meaning.)
- **Environment as source of truth**: treat the workspace (`package.json`, configs, directory layout, `--help`) as authoritative. A doc that restates it is a cache; only cache what a quick lookup cannot reveal (unwritten conventions, rationale, gotchas).
- **Relevance**: delete lines that do not bear on the task (exposition, stale facts, or branches that belong behind a pointer).
- **No-ops**: test sentence by sentence: does this change behavior versus the model's default? Delete failing sentences outright rather than trimming words. Apply the same test to leading words: replace weak ones (`_be thorough_`) with stronger ones (`_relentless_`).

## Completion bar

Before finishing a create, edit, or review pass, verify every applicable item:

- Every context pointer front-loads its leading word, lists distinct branches, and cuts redundant identity.
- Branch-only reference is disclosed behind a pointer; related definitions, rules, and caveats are co-located under one heading.
- Every step or reference set carries a checkable, demanding completion criterion.
- Repeated multi-word phrases are collapsed into leading words; rules state the positive target.
- No duplicated meanings, stale environment caches, exposition, or no-op sentences remain.
- For a skill, the invocation choice matches who must reach it.
