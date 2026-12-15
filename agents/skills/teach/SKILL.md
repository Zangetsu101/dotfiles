---
name: teach
source: https://github.com/mattpocock/skills/tree/main/skills/productivity/teach
description: Teach the user a new skill or concept, within this workspace.
disable-model-invocation: true
argument-hint: "What would you like to learn about?"
---

Workspace paths (`./lessons/`, `./assets/`, `MISSION.md`, and the others) resolve from the current directory. `*-FORMAT.md`, `ASSETS.md`, and `scripts/*.py` resolve from the directory of this skill (`<skill-dir>`).

## Session Start

- **Mission**: if `MISSION.md` is missing or empty, or the user cannot say why they want to learn the topic, interview the user about the concrete real-world outcome that they want. Then write `MISSION.md` using [MISSION-FORMAT.md](./MISSION-FORMAT.md). Do this before you write Lesson 01.
- **Resources**: if `RESOURCES.md` has few entries, find high-trust primary sources for the topic first. Record them using [RESOURCES-FORMAT.md](./RESOURCES-FORMAT.md). Ground lessons in these sources, not in your parametric memory.

## Per-Lesson Loop

Do these steps in order for every lesson:

1. **Record prior results**: write `./learning-records/000N-<dash-case-name>.md` using [LEARNING-RECORD-FORMAT.md](./LEARNING-RECORD-FORMAT.md) when the user did one of these:
   - demonstrated understanding
   - corrected a misconception
   - disclosed prior knowledge
   - shifted the mission. Confirm the new mission with the user before you update `MISSION.md`.

   Skip this step if there is no new evidence.
2. **Promote terms**: add every demonstrated concept to `GLOSSARY.md` using [GLOSSARY-FORMAT.md](./GLOSSARY-FORMAT.md). Skip this step if the user demonstrated no new concept.
3. **Pick the next win**: if the user did not name a topic, read `./learning-records/` and `MISSION.md`. Pick the highest-leverage next step in the user's zone of proximal development.
4. **Verify primary docs**: check every fact, API, and current stable version that the lesson will cite against primary sources. Add new sources to `RESOURCES.md`.
5. **Author**: read `NOTES.md` and apply its preferences. Write `./lessons/000N-<dash-case-name>.html` from the components in `./assets/*`. Read [ASSETS.md](./ASSETS.md) when you create or change a file in `./assets/`, or when you write CSS in the lesson. Add the compressed, printable takeaways to `./reference/*.html`. The step is done when these are true:
   - The new lesson is in the shared nav manifest.
   - The lesson has the shared nav, one recommended primary source to read or watch, and a short prompt that asks the user to send results or questions back.
6. **Validate**: run `python3 <skill-dir>/scripts/check-lesson.py ./lessons/000N-<dash-case-name>.html`. Fix every reported issue until the script exits `0`.
7. **Bundle and deliver**: if `html_preview` and `html_render` are available, deliver the lesson inline:
   1. Run `python3 <skill-dir>/scripts/bundle-lesson.py ./lessons/000N-<dash-case-name>.html`. The script prints the `path` of a self-contained HTML file.
   2. Call `html_preview` with that `path` and `appearance: "dark"`. Fix each layout, contrast, or clipping defect in the PNG, then preview again. Continue until the PNG has no defects.
   3. Call `html_render` with that `path`, a `title`, and `height` set to `min(contentHeight, 2000)`. `contentHeight` comes from `html_preview`.
   4. Link the workspace lesson file in your reply. The user opens it in a browser to move between lessons.

   If these tools are not available, open `./lessons/000N-<dash-case-name>.html` with a CLI open command. For one portable file, bundle with `--mode standalone`.

## Workspace

- `MISSION.md`: the concrete reason that the user is learning this topic.
- `GLOSSARY.md`: the canonical terms for the workspace. Use them in all lessons, reference sheets, and learning records.
- `RESOURCES.md`: curated primary sources (knowledge) and practitioner communities (wisdom).
- `NOTES.md`: user preferences (pacing, format, depth, style, delivery, communities) and working notes.
- `./learning-records/`: decision-grade evidence of what the user understands.
- `./lessons/`: interactive lessons. Each lesson is the single source of truth and links `./assets/*`.
- `./reference/*.html`: compressed, printable quick-reference sheets. The user comes back to these after the lessons.
- `./assets/*`: shared course components (stylesheets, nav, quiz widgets, simulators, highlighters).

## Pedagogy and Lesson Design

- **Storage strength over fluency**: build long-term retention with _desirable difficulty_ in practice: retrieval practice, spacing, and interleaving (for skills only). Fit the mix of knowledge and skills to the mission.
- **Knowledge then practice**: teach only the knowledge that the skill needs. Remove _extraneous difficulty_ from the knowledge part so working memory stays on the concept. Cite `RESOURCES.md` sources inline. Then give interactive practice at once (quizzes, drills, simulators, playgrounds, or guided real-world steps) with tight feedback.
- **Lesson scope**: make each lesson _beautiful_, with clean Tufte-inspired typography and layout. Keep it short enough for working memory, and focus it on one tangible win.
- **Rosetta Stone**: when the mission involves reading real-world codebases, add a compact callout that lists major version renames.
- **Quiz and drill parity**: give all options the same style. Annotate multiple-choice questions with `data-question` and `data-correct="true"|"false"`. Annotate drills with `data-drill-item data-answer="..."` and `data-choice="..."`. `check-lesson.py` then checks word counts, character lengths, and answer slots.
- **Wisdom**: when a question needs practitioner wisdom, answer it directly. Then point the user to a high-reputation community, unless `NOTES.md` records that the user opted out.
