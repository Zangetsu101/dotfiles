(function () {
  function readStore(key) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function writeStore(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {
      /* Inline frames block storage; state stays in memory. */
    }
  }

  function storageWorks() {
    try {
      const probe = "teach::probe";
      window.localStorage.setItem(probe, "1");
      window.localStorage.removeItem(probe);
      return true;
    } catch (_) {
      return false;
    }
  }

  function clearStore(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (_) {}
  }

  function cleanOptionText(btn) {
    const clone = btn.cloneNode(true);
    clone
      .querySelectorAll(".option-letter, .quiz-letter, [data-option-label]")
      .forEach((node) => node.remove());
    return clone.textContent.replace(/\s+/g, " ").trim();
  }

  function initPractice() {
    const root = document.querySelector("[data-lesson-id]");
    if (!root) return;

    const lessonId = root.getAttribute("data-lesson-id") || window.location.pathname;
    const lessonTitle = root.getAttribute("data-lesson-title") || lessonId;
    const storageKey = "teach::" + lessonId;

    const state = readStore(storageKey) || { answers: {}, note: "" };
    if (!state.answers || typeof state.answers !== "object") state.answers = {};

    const items = [];

    root.querySelectorAll("[data-drill-item]").forEach((el, idx) => {
      const answer = (el.getAttribute("data-answer") || "").trim();
      const explainRight = el.getAttribute("data-explain-right") || "Correct.";
      const explainWrong = el.getAttribute("data-explain-wrong") || "Review the explanation above.";

      items.push({
        id: el.getAttribute("data-item-id") || "drill-" + (idx + 1),
        label: el.getAttribute("data-item-label") || "Drill " + (idx + 1),
        buttons: Array.from(el.querySelectorAll("[data-choice]")),
        feedback: el.querySelector("[data-feedback]"),
        valueOf(btn) {
          return (btn.getAttribute("data-choice") || "").trim();
        },
        isCorrect(btn) {
          return (btn.getAttribute("data-choice") || "").trim() === answer;
        },
        feedbackFor(ok, btn) {
          return btn.getAttribute("data-why") || (ok ? explainRight : explainWrong);
        }
      });
    });

    root.querySelectorAll("[data-question]").forEach((el, idx) => {
      items.push({
        id: el.getAttribute("data-q-id") || "quiz-" + (idx + 1),
        label: el.getAttribute("data-q-label") || "Q" + (idx + 1),
        buttons: Array.from(el.querySelectorAll("[data-correct]")),
        feedback: el.querySelector("[data-feedback]"),
        valueOf(_btn, index) {
          return String(index);
        },
        isCorrect(btn) {
          const val = (btn.getAttribute("data-correct") || "").trim().toLowerCase();
          return val === "true" || val === "";
        },
        feedbackFor(ok, btn) {
          return btn.getAttribute("data-why") || (ok ? "Correct." : "Check the highlighted option.");
        }
      });
    });

    const scoreEl = root.querySelector("[data-score-pill]");
    const noteEl = root.querySelector("[data-results-note]");
    const copyBtn = root.querySelector("[data-copy-results]");
    const resetBtn = root.querySelector("[data-reset-lesson]");
    const statusEl = root.querySelector("[data-copy-status]");
    const storageNoteEl = root.querySelector("[data-storage-note]");
    if (storageNoteEl) storageNoteEl.hidden = storageWorks();
    const fallbackEl = root.querySelector("[data-copy-fallback]");

    function tallyProgress() {
      const total = items.length;
      let answered = 0;
      let correct = 0;
      const missed = [];

      items.forEach((item) => {
        const record = state.answers[item.id];
        if (!record) return;
        answered += 1;
        if (record.correct) {
          correct += 1;
        } else {
          missed.push(`- ${item.label}: picked "${record.chosenText}"`);
        }
      });

      return { total, answered, correct, missed };
    }

    function updateSummary() {
      if (!scoreEl) return;
      const { total, answered, correct } = tallyProgress();
      scoreEl.textContent = `Score: ${correct}/${total} (${answered}/${total} answered)`;
    }

    function applySelection(item, selectedVal, persist) {
      let chosenBtn = null;
      let chosenCorrect = false;

      item.buttons.forEach((btn, idx) => {
        const val = item.valueOf(btn, idx);
        const correct = item.isCorrect(btn);
        btn.disabled = true;
        btn.classList.remove("is-correct", "is-wrong", "is-dimmed");

        if (val === selectedVal) {
          chosenBtn = btn;
          chosenCorrect = correct;
          btn.classList.add(correct ? "is-correct" : "is-wrong");
        } else if (correct) {
          btn.classList.add("is-correct");
        } else {
          btn.classList.add("is-dimmed");
        }
      });

      if (chosenBtn && item.feedback) {
        const prefix = chosenCorrect ? "Correct — " : "Not quite — ";
        item.feedback.textContent = prefix + item.feedbackFor(chosenCorrect, chosenBtn);
        item.feedback.classList.remove("is-good", "is-bad");
        item.feedback.classList.add("is-visible", chosenCorrect ? "is-good" : "is-bad");
      }

      if (persist && chosenBtn) {
        state.answers[item.id] = {
          value: selectedVal,
          correct: chosenCorrect,
          chosenText: cleanOptionText(chosenBtn)
        };
        writeStore(storageKey, state);
      }
      updateSummary();
    }

    items.forEach((item) => {
      item.buttons.forEach((btn, idx) => {
        btn.addEventListener("click", () => {
          applySelection(item, item.valueOf(btn, idx), true);
        });
      });
      if (state.answers[item.id]) {
        applySelection(item, state.answers[item.id].value, false);
      }
    });

    if (noteEl) {
      noteEl.value = state.note || "";
      noteEl.addEventListener("input", () => {
        state.note = noteEl.value;
        writeStore(storageKey, state);
      });
    }

    function buildSummary() {
      const { total, answered, correct, missed } = tallyProgress();

      const lines = [
        `Lesson ${lessonTitle} results: ${correct}/${total} correct (${answered}/${total} answered).`
      ];
      if (missed.length > 0) {
        lines.push("Missed:", ...missed);
      } else if (answered === total && total > 0) {
        lines.push("Missed: none.");
      } else {
        lines.push(`Unanswered: ${total - answered} item(s).`);
      }

      const note = (noteEl ? noteEl.value : state.note || "").trim();
      if (note) lines.push("Questions / notes: " + note);
      return lines.join("\n");
    }

    if (copyBtn) {
      copyBtn.addEventListener("click", async () => {
        const summary = buildSummary();
        let copied = false;

        if (navigator.clipboard && navigator.clipboard.writeText) {
          try {
            await navigator.clipboard.writeText(summary);
            copied = true;
          } catch (_) {
            copied = false;
          }
        }

        if (!copied && fallbackEl) {
          fallbackEl.value = summary;
          fallbackEl.classList.add("is-visible");
          fallbackEl.focus();
          fallbackEl.select();
          try {
            copied = document.execCommand("copy");
          } catch (_) {
            copied = false;
          }
        }

        if (statusEl) {
          statusEl.textContent = copied
            ? "Copied! Paste into chat to continue."
            : "Clipboard blocked here — text selected below, press Ctrl/Cmd+C.";
        }
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.answers = {};
        state.note = "";
        clearStore(storageKey);

        items.forEach((item) => {
          item.buttons.forEach((btn) => {
            btn.disabled = false;
            btn.classList.remove("is-correct", "is-wrong", "is-dimmed");
          });
          if (item.feedback) {
            item.feedback.textContent = "";
            item.feedback.classList.remove("is-visible", "is-good", "is-bad");
          }
        });

        if (noteEl) noteEl.value = "";
        if (fallbackEl) {
          fallbackEl.value = "";
          fallbackEl.classList.remove("is-visible");
        }
        if (statusEl) statusEl.textContent = "Progress reset.";
        updateSummary();
      });
    }

    updateSummary();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPractice);
  } else {
    initPractice();
  }
})();
