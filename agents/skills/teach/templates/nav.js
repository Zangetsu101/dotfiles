/* Starter course navigation bar mounted on [data-course-nav].
 * Update COURSE_MANIFEST whenever a lesson or reference sheet is added.
 */
(function () {
  const COURSE_MANIFEST = {
    lessons: [
      { id: "0001-example", label: "01 · Example", href: "./0001-example.html" }
    ],
    references: [
      /* { label: "Quick reference", href: "../reference/cheatsheet.html" } */
    ]
  };

  function mountNav() {
    const host = document.querySelector("[data-course-nav]");
    if (!host) return;

    const lessonRoot = document.querySelector("[data-lesson-id]");
    const currentId = lessonRoot ? lessonRoot.getAttribute("data-lesson-id") : "";
    const lessons = COURSE_MANIFEST.lessons;
    const currentIndex = lessons.findIndex((item) => item.id === currentId);

    const listEl = document.createElement("div");
    listEl.className = "course-nav-links";

    lessons.forEach((item) => {
      const link = document.createElement("a");
      link.href = item.href;
      link.textContent = item.label;
      if (item.id === currentId) link.setAttribute("aria-current", "page");
      listEl.appendChild(link);
    });

    COURSE_MANIFEST.references.forEach((ref) => {
      const link = document.createElement("a");
      link.href = ref.href;
      link.textContent = ref.label;
      listEl.appendChild(link);
    });

    const stepEl = document.createElement("div");
    stepEl.className = "course-nav-links";

    if (currentIndex > 0) {
      const prev = document.createElement("a");
      prev.href = lessons[currentIndex - 1].href;
      prev.textContent = "← Prev";
      stepEl.appendChild(prev);
    }

    if (currentIndex >= 0 && currentIndex < lessons.length - 1) {
      const next = document.createElement("a");
      next.href = lessons[currentIndex + 1].href;
      next.textContent = "Next →";
      stepEl.appendChild(next);
    }

    host.replaceChildren(listEl, stepEl);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountNav);
  } else {
    mountNav();
  }
})();
