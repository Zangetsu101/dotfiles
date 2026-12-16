(function () {
  const COURSE_MANIFEST = {
    lessons: [
      { id: "0001-example", label: "01 · Example", href: "./0001-example.html" }
    ],
    references: []
  };

  function createLink(href, label, isCurrent) {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = label;
    if (isCurrent) link.setAttribute("aria-current", "page");
    return link;
  }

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
      listEl.appendChild(createLink(item.href, item.label, item.id === currentId));
    });

    COURSE_MANIFEST.references.forEach((ref) => {
      listEl.appendChild(createLink(ref.href, ref.label, false));
    });

    const stepEl = document.createElement("div");
    stepEl.className = "course-nav-links";

    if (currentIndex > 0) {
      stepEl.appendChild(createLink(lessons[currentIndex - 1].href, "← Prev", false));
    }

    if (currentIndex >= 0 && currentIndex < lessons.length - 1) {
      stepEl.appendChild(createLink(lessons[currentIndex + 1].href, "Next →", false));
    }

    host.replaceChildren(listEl, stepEl);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountNav);
  } else {
    mountNav();
  }
})();
