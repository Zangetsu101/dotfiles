# Shared Lesson Assets

Use the files in `./assets/` by default. When a lesson adds a component that a second lesson can use, put it in `./assets/` and link it. Then all lessons share one course architecture.

## Styles

These rules apply to `./assets/lesson.css`, to the optional `./assets/inline.css` override, and to CSS inside a lesson.

- Make the styles dark-mode-first, with Tufte-inspired typography and layout. Add clean light styles under `@media print`.
- Use host CSS variables with dark standalone fallbacks, for example `var(--background, #141413)`, `var(--foreground, #e8e6e3)`, and `var(--border, #2e2d2a)`. Then lessons fit both inline frames and standalone browser tabs.
- Let the content set the height, and put the content directly on the host background. Inline frames reject `vh` and `height: 100%` on `html` and `body`.
- Mix accent and info text colors toward `--foreground` so that they are legible in dark mode, for example `color-mix(in srgb, var(--primary, #6ea8fe) 50%, var(--foreground, #e8e6e3))`.
- Set labels, kickers, and headers in sentence case or title case.

## Components

- **Nav bar** (`./assets/nav.js`):
  - Mount the nav on an element with the `data-course-nav` attribute.
  - Render the prev/next, lesson, and reference links from one manifest. Then a new lesson updates the nav in all older lessons.
  - `bundle-lesson.py` hides `[data-course-nav]` in inline frames, because the frame cannot open sibling files. Standalone browser tabs show the nav.
- **Quizzes and drills**:
  - Keep the state in `localStorage` with the lesson ID or path as the key. A Reset control clears it. Then a reload keeps the progress.
  - Add a one-click **Copy results for chat** button. It copies the scores and the missed items, with an optional field for a note or question. If the copy fails, it selects the text.
- **Syntax highlighter** (coding and technical topics): add a highlighter with no dependencies to `./assets/`.
