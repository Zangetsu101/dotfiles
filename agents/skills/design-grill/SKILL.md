---
name: design-grill
description: Refine UI designs through interactive HTML variations and follow-up questions. Use when iterating on a UI screen with visual mockups.
---

# Design Grill

1. Inspect the relevant screen and extract its layout, spacing, typography, and theme tokens into a reusable base shell (or choose a baseline if none exist). Assemble each round from that shared shell.
2. Follow [grilling](../grilling/SKILL.md) for the interview. Present each design question as a standalone, self-contained HTML file with 2–3 structurally distinct variations behind a switcher bar, using in-memory state only.
3. Ask one decision per round: vary only the decision under discussion while keeping settled screens and other choices unchanged. Keep viewports scrollable so all content is reachable, and wire and verify every interactive control referenced in the question before showing the round.
4. Carry each answer into the next round. Move from broad directions to details, support combinations of options, and settle the current branch before moving to the next screen.
5. Finish when the design tree is settled and remaining questions are answered or explicitly deferred. Save the round files, final HTML prototype, and `decisions.md` (settled choices and deferred items) under `<local-notes-folder>/<topic>/` when the repo has a local notes folder configured, or a temporary directory otherwise, and link the final prototype.

When the grill reaches loading, error, retry, or transition states for a React screen, load [suspense-screen-design](../suspense-screen-design/SKILL.md) for that round and surface its unresolved product choices as interactive states in the prototype.
