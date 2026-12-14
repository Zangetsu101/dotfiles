---
name: teach
source: https://github.com/mattpocock/skills/tree/main/skills/productivity/teach
description: Teach the user a new skill or concept, within this workspace.
disable-model-invocation: true
argument-hint: "What would you like to learn about?"
---

The user has asked you to teach them something. This is a stateful request - they intend to learn the topic over multiple sessions.

## Per-Lesson Loop

Run this loop for every lesson (after `MISSION.md` is established):

1. **Record prior results**: write a learning record in `./learning-records/` for demonstrated understanding, corrected misconceptions, or mission shifts.
2. **Promote terms**: add demonstrated concepts to `GLOSSARY.md` (following [GLOSSARY-FORMAT.md](./GLOSSARY-FORMAT.md)).
3. **Verify primary docs**: confirm facts and current stable versions in primary sources and update `RESOURCES.md`.
4. **Author & sync**: write `./lessons/000N-<dash-case-name>.html` reusing `./assets/*`, update `./reference/*.html` with compressed takeaways, and keep shared prev/next navigation in sync.
5. **Validate**: run `check-lesson.py` and fix every reported issue until it exits `0` (see [Delivery, Validation & Bundling](#delivery-validation--bundling)).
6. **Bundle & deliver**: bundle the lesson, inspect `html_preview`, and deliver with `html_render` (or open via CLI when inline rendering is unavailable).

## Teaching Workspace

Treat the current directory as a teaching workspace. Workspace paths (`./lessons/`, `./assets/`, `GLOSSARY.md`, and the rest) resolve from the directory `/teach` was run in; `*-FORMAT.md` links and `scripts/*.py` resolve from this skill's directory (`<skill-dir>`).

- `MISSION.md`: Captures the _reason_ the user is interested in the topic, grounding all teaching. Use [MISSION-FORMAT.md](./MISSION-FORMAT.md).
- `GLOSSARY.md`: The canonical terminology for this workspace; adhere to it across all lessons, exercises, and learning records. Use [GLOSSARY-FORMAT.md](./GLOSSARY-FORMAT.md).
- `./reference/*.html`: Compressed, printable quick-reference sheets (syntax, algorithms, poses, routines). Lessons are rarely revisited; reference sheets are. Keep terminology aligned with `GLOSSARY.md`.
- `RESOURCES.md`: Curated high-trust sources for knowledge and communities for wisdom. Use [RESOURCES-FORMAT.md](./RESOURCES-FORMAT.md).
- `./learning-records/*.md`: Decision-grade records of what the user has demonstrated, used to calculate the zone of proximal development. Titled `0001-<dash-case-name>.md`, incrementing each time. Use [LEARNING-RECORD-FORMAT.md](./LEARNING-RECORD-FORMAT.md).
- `./lessons/*.html`: Tightly-scoped interactive lessons tied to the mission (`0001-<dash-case-name>.html`), the primary unit of teaching.
- `./assets/*`: Reusable **components** shared across lessons. See [Assets](#assets).
- `NOTES.md`: Scratchpad for user preferences (pacing, format, depth, delivery quirks) and working notes; consult it when designing each lesson.

## Philosophy

To learn at a deep level, the user needs three things:

- **Knowledge**, captured from high-quality, high-trust resources
- **Skills**, acquired through highly-relevant interactive lessons devised by you, based on the knowledge
- **Wisdom**, which comes from interacting with other learners and practitioners

Before `RESOURCES.md` is well-populated, focus on finding high-quality primary resources to ground the topic. Never trust your parametric knowledge.

Some topics lean more toward skills than knowledge (yoga vs. theoretical physics); calibrate the mix to the mission.

### Fluency vs Storage Strength

Split between two types of learning:

- **Fluency strength**: in-the-moment retrieval of knowledge
- **Storage strength**: long-term retention of knowledge

Fluency can create an illusory sense of mastery; storage strength is the real goal. Build long-term retention through desirable difficulty:

- Using retrieval practice (recall from memory)
- Spacing (distributing practice over time)
- Interleaving (mixing related topics in practice - for skills practice only)

## Lessons

A lesson is the unit in which knowledge and skills reach the user: one HTML file saved to `./lessons/0001-<dash-case-name>.html` (incrementing each time), authored as the single source of truth and linking shared `./assets/*`. Shape each lesson's structure and interactive format to fit the topic.

Keep each lesson **beautiful** (clean, readable Tufte-inspired typography and layout), short enough to stay within working memory, and focused on a single tangible win inside the user's zone of proximal development.

Each lesson includes:
- Shared navigation linking previous/next lessons and reference documents (see [Assets](#assets)).
- One recommended primary source to read or watch.
- A brief prompt reminding the user to send results or follow-up questions back to the agent.

### Delivery, Validation & Bundling

- **Validate**: run `python3 <skill-dir>/scripts/check-lesson.py ./lessons/000N-<dash-case-name>.html` (see `--help` for flags). Fix every failure until it exits `0`. It checks local links, `#id` anchors, and `<pre>` code width on every lesson; annotate multiple-choice questions with `data-question` + `data-correct="true"|"false"` (and drills with `data-drill-item data-answer="..."` + `data-choice="..."`) so it verifies word-count parity and answer-slot balance automatically.
- **Inline-first delivery**: when `html_preview` and `html_render` are available, deliver lessons inline by default:
  1. Run `python3 <skill-dir>/scripts/bundle-lesson.py ./lessons/000N-<dash-case-name>.html`, which inlines local CSS/JS, rewrites local media paths, applies a minimal transparent frame reset (plus `./assets/inline.css` if present), and prints a self-contained HTML `path`.
  2. Call `html_preview` with `path` and `appearance: "dark"` to inspect the rendered PNG for layout, contrast, or clipping issues.
  3. Call `html_render` with that same `path`, a `title`, and `height` set to `min(contentHeight, 2000)` from `html_preview`.
- **Local GUI fallback**: when inline HTML rendering tools are unavailable, open `./lessons/000N-<dash-case-name>.html` via a CLI open command (or bundle with `--mode standalone` for a portable single file).

## Assets

Lessons are built from reusable **components** stored in `./assets/`: stylesheets, navigation, quiz widgets, simulators, diagram helpers, and anything else a second lesson could reuse.

Reuse is the default. Before authoring a lesson, read `./assets/` and build from existing components. When a lesson needs a new reusable piece, add it to `./assets/` and link it so every lesson shares one consistent course architecture.

Recommended shared components as the workspace earns them:
- **Shared stylesheet**: dark-mode-first, Tufte-inspired styling (clean light styling under `@media print`). Prefer host CSS variables with dark standalone fallbacks (e.g. `var(--background, #141413)`, `var(--foreground, #e8e6e3)`, `var(--border, #2e2d2a)`) or an optional `./assets/inline.css` override so lessons adapt natively to both inline frames and standalone browser tabs without fixed outer cards or `vh` heights. Mix accent/info text tokens toward `--foreground` (e.g. `color-mix(in srgb, var(--primary, #6ea8fe) 50%, var(--foreground, #e8e6e3))`) for dark-mode legibility, and set labels, kickers, and headers in sentence or title case.
- **Shared auto-rendered nav bar** (e.g. `./assets/nav.js`): renders prev/next, lesson, and reference links from one list so adding a new lesson updates navigation across older lessons automatically.
- **When using in-browser quizzes/drills**: persist state in `localStorage` keyed by lesson ID/path (cleared by Reset) so reloads preserve progress, and include a one-click **Copy results for chat** summary (with an optional note/question field and auto-select fallback) reporting scores and missed items.
- **For coding/technical topics**: add a zero-dependency syntax highlighter in `./assets/`.

## The Mission

Every lesson ties back to the mission - the concrete reason the user is learning this topic.

If the user is unclear about the mission or `MISSION.md` is empty, interview them on why they want to learn this before authoring Lesson 01.

Missions evolve as skills grow. Confirm with the user before changing the mission, then update `MISSION.md` and write a learning record.

## Zone Of Proximal Development

Each lesson should challenge the user "just enough." When the user does not name an exact topic, pick the next lesson by reading `./learning-records/`, aligning with `MISSION.md`, and choosing the highest-leverage next step in their zone of proximal development.

## Knowledge

Design each lesson around the skill the user is acquiring, including only the knowledge required for that skill. Teach the knowledge first, then reinforce it immediately with interactive practice.

Ground claims in trusted sources tracked in `RESOURCES.md`, and link citations inline inside lessons. For knowledge acquisition, remove extraneous difficulty so working memory stays focused on understanding.

**Version hygiene**: for fast-moving tools and libraries, verify the current stable version in primary docs before authoring. When the mission involves reading real-world codebases, include a compact **Rosetta Stone** callout noting major version renames so the learner recognizes both current and older code.

## Skills

Skills build durability and flexibility through effortful retrieval. Deliver skill practice via whatever interactive format best fits the topic — quizzes, drills, simulators, visual playgrounds, or guided real-world steps (such as yoga poses) — paired with a tight, immediate feedback loop.

When writing multiple-choice quizzes, match option word counts and lengths closely, vary which slot holds the correct answer across questions, and style all options identically so formatting and order give no clue to the answer.

## Acquiring Wisdom

Wisdom comes from real-world interaction outside the learning environment. When a question calls for wisdom, answer directly and point the user toward a high-reputation **community** (forum, subreddit, local group, or class) where they can test their skills with practitioners. Respect the user's preference if they opt out of communities.
