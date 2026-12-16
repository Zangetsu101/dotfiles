# Shared Lesson Assets

Use the files in `./assets/` by default. When setting up `./assets/` for a new workspace or adding a quiz, drill, or nav bar, you can copy and adapt the opt-in starter files in `<skill-dir>/templates/` (or build your own components following the invariants below):

- `templates/lesson.css` — dark-mode-first Tufte base stylesheet with print styles and uniform option styles.
- `templates/nav.js` — manifest-driven `[data-course-nav]` renderer (hidden automatically in inline bundles).
- `templates/practice.js` — `[data-quiz]` and `[data-drill]` runtime with `localStorage` persistence, Reset, and **Copy results for chat** (with auto-select fallback).
- `templates/lesson.html` — starter lesson markup matching `check-lesson.py` and `bundle-lesson.py` (update `./` asset links to `../assets/` in `./lessons/`).

When a lesson adds a new component that a second lesson can reuse, put it in `./assets/` and link it. For coding and technical topics, add a zero-dependency syntax highlighter in `./assets/`.

## Invariants to preserve when customizing

- **Inline-frame sizing**: let content set the height directly on the host background. Inline frames reject `vh` and `height: 100%` on `html` and `body`.
- **Host theme and dark-mode contrast**: use host CSS variables with dark standalone fallbacks (such as `var(--background, #141413)`, `var(--foreground, #e8e6e3)`, `var(--border, #2e2d2a)`), and mix accent text toward `--foreground` with `color-mix(...)`. Keep `@media print` light styles and sentence- or title-case headers.
- **Validator and bundler hooks**: keep `[data-course-nav]` on the nav mount, `[data-quiz]`/`[data-question]`/`[data-correct]` on multiple-choice questions, and `[data-drill]`/`[data-drill-item data-answer]`/`[data-choice]` on drills.
