# Shared Lesson Assets

Use the files in `./assets/` by default. If `./assets/` has no stylesheet, nav, or practice runtime, copy `lesson.css`, `nav.js`, and `practice.js` from `<skill-dir>/templates/` into `./assets/`. Start Lesson 01 from `<skill-dir>/templates/lesson.html`.

When a lesson adds a component that a second lesson can use, put it in `./assets/` and link it. For coding and technical topics, add a syntax highlighter with no dependencies to `./assets/`.

## Invariants

The templates satisfy these rules. Before you finish a change to `./assets/*`, lesson CSS, or practice markup, verify each rule that applies:

- **Inline-frame sizing**: let the content set the height, directly on the host background. Inline frames reject `vh` and `height: 100%` on `html` and `body`.
- **Host theme**: use dark-mode-first Tufte typography with host CSS variable fallbacks, for example `var(--background, #141413)`. Keep light styles under `@media print`.
- **Contrast**: mix accent and info text toward `--foreground`, for example `color-mix(in srgb, var(--primary, #6ea8fe) 55%, var(--foreground, #e8e6e3))`.
- **Casing**: set labels, kickers, and headers in sentence case or title case.
- **Course navigation**: mount the nav on `[data-course-nav]`. Render the prev/next, lesson, and reference links from one manifest.
- **Practice annotations**: give all options the same style. Mark quizzes with `[data-quiz]`, `[data-question]`, and `[data-correct]`. Mark drills with `[data-drill]`, `[data-drill-item data-answer]`, and `[data-choice]`. `check-lesson.py` checks only annotated items.
- **Results**: store progress in `localStorage` by lesson ID, with a Reset control. Inline frames block `localStorage`, so show a notice there that answers are not saved. **Copy results for chat** copies the score, each missed item with the learner's pick, and an optional note. If the copy fails, the control selects the text.
