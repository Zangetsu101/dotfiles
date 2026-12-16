# Shared Lesson Assets

Use the files in `./assets/` by default. When setting up `./assets/` for a new workspace or adding a quiz, drill, or nav bar, you can copy and adapt the opt-in starter files in `<skill-dir>/templates/` (or build your own components following the invariants below):

- `templates/lesson.css` — starter stylesheet.
- `templates/nav.js` — starter course navigation script.
- `templates/practice.js` — starter quiz and drill runtime.
- `templates/lesson.html` — starter lesson markup (update `./` asset links to `../assets/` in `./lessons/`).

When a lesson adds a new component that a second lesson can reuse, put it in `./assets/` and link it. For coding and technical topics, add a zero-dependency syntax highlighter in `./assets/`.

## Invariants

Verify every applicable invariant below before finishing an asset, lesson CSS, or quiz, drill, or nav bar edit:

- **Inline-frame sizing**: let content set the height directly on the host background. Inline frames reject `vh` and `height: 100%` on `html` and `body`.
- **Host theme and dark-mode contrast**: use dark-mode-first Tufte typography with host CSS variable fallbacks (such as `var(--background, #141413)`, `var(--foreground, #e8e6e3)`, `var(--border, #2e2d2a)`), mix accent text toward `--foreground` with `color-mix(...)`, keep `@media print` light styles, and set headers in sentence or title case.
- **Course navigation**: mount on `[data-course-nav]` (hidden automatically by `bundle-lesson.py` in inline frames) and render prev/next, lesson, and reference links from one manifest.
- **Quizzes and drills**: style all options identically, annotate multiple-choice questions with `[data-quiz]`/`[data-question]`/`[data-correct]` and drills with `[data-drill]`/`[data-drill-item data-answer]`/`[data-choice]` for `check-lesson.py`, persist progress in `localStorage` keyed by lesson ID/path with a Reset control, and provide a **Copy results for chat** control with an optional note field and auto-select fallback when clipboard copy fails.
