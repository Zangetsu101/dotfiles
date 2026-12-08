# Skill mechanics

Skill-specific rules for [`writing-for-agents`](SKILL.md): invocation choice, splitting by invocation, and router skills.

## Invocation

Two choices, trading context load against cognitive load:

- **Model-invoked**: omit `disable-model-invocation` and write a model-facing `description` carrying trigger branches (following the pointer rules in `SKILL.md`). Always-loaded context load in exchange for autonomous discovery by the agent and invocation by other skills. User invocation still works: adding a description never removes manual reach. An all-reference model-invoked skill can also serve as shared reference that other skills invoke.
- **User-invoked**: set `disable-model-invocation: true` and write a one-line human-facing `description` with trigger lists stripped. Zero context load, paid in cognitive load (the user must remember it exists). Only manual invocation can fire it; neither the agent nor other skills can invoke it.

Choose model-invocation only when the agent or another skill must reach the skill autonomously. If it only fires manually, make it user-invoked.

**Shared reference between user-invoked skills**: because neither can invoke the other, place shared reference in a plain file outside the skill system and point both skills at it.

## Splitting by invocation

Split off a separate model-invoked skill only when it has a distinct leading word the user uses in prompts, or when another skill must invoke it independently. The split adds a permanent always-loaded description, so independent reach must earn that context load.

## Router skills

When user-invoked skills multiply past what the user can remember, add a **router skill**: one user-invoked skill that lists the others and when to use each, reducing cognitive load to one name. It can only recommend them, never invoke them directly.
