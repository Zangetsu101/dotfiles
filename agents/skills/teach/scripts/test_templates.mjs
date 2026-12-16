#!/usr/bin/env node

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = path.resolve(SCRIPTS_DIR, "..", "templates");
const NAV_JS = fs.readFileSync(path.join(TEMPLATES_DIR, "nav.js"), "utf8");
const PRACTICE_JS = fs.readFileSync(path.join(TEMPLATES_DIR, "practice.js"), "utf8");
const LESSON_CSS = fs.readFileSync(path.join(TEMPLATES_DIR, "lesson.css"), "utf8");

const MULTI_LESSON_NAV_JS = NAV_JS.replace(
  /const COURSE_MANIFEST = \{[\s\S]*?\n  \};/,
  `const COURSE_MANIFEST = {
    lessons: [
      { id: "0001-first", label: "01 · First", href: "./0001-first.html" },
      { id: "0002-middle", label: "02 · Middle", href: "./0002-middle.html" },
      { id: "0003-last", label: "03 · Last", href: "./0003-last.html" }
    ],
    references: [
      { label: "Cheatsheet", href: "../reference/cheatsheet.html" }
    ]
  };`
);

function navFixtureHtml(lessonId, includeNav = true) {
  const navMarkup = includeNav ? "<nav data-course-nav></nav>" : "";
  const rootAttr = lessonId ? ` data-lesson-id="${lessonId}"` : "";
  return `<!doctype html>
<html>
  <body>
    <main${rootAttr}>${navMarkup}</main>
    <script src="/nav-multi.js"></script>
  </body>
</html>`;
}

function practiceFixtureHtml(
  lessonId,
  { breakStorage = false, rejectClipboard = false, execCopyResult = false, includeLessonRoot = true } = {}
) {
  const preamble = [];
  if (breakStorage) {
    preamble.push(`
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get() { throw new DOMException("Blocked", "SecurityError"); }
      });
    `);
  }
  if (rejectClipboard) {
    preamble.push(`
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error("Clipboard denied")) }
      });
      document.execCommand = () => ${execCopyResult ? "true" : "false"};
    `);
  } else {
    preamble.push(`
      window.__copiedText = "";
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: (text) => {
            window.__copiedText = text;
            return Promise.resolve();
          }
        }
      });
    `);
  }

  const rootAttrs = includeLessonRoot
    ? ` data-lesson-id="${lessonId}" data-lesson-title="01 · Test Lesson"`
    : "";

  return `<!doctype html>
<html>
  <head>
    <link rel="stylesheet" href="/lesson.css" />
    <script>${preamble.join("\n")}</script>
  </head>
  <body>
    <main${rootAttrs}>
      <div data-drill>
        <article
          data-drill-item
          data-item-id="d1"
          data-item-label="Drill 1"
          data-answer="Pod"
          data-explain-right="Pods run containers."
          data-explain-wrong="Pick Pod for container execution."
        >
          <button type="button" class="option-btn" data-choice="Pod">Pod</button>
          <button type="button" class="option-btn" data-choice="Service">Service</button>
          <button type="button" class="option-btn" data-choice="Ingress">Ingress</button>
          <div class="practice-feedback" data-feedback></div>
        </article>
      </div>
      <div data-quiz>
        <article data-question data-q-id="q1" data-q-label="Q1">
          <button type="button" class="option-btn" data-correct="true" data-why="Services keep a stable ClusterIP.">
            <span class="option-letter">A.</span>
            Stable virtual IP
          </button>
          <button type="button" class="option-btn" data-correct="false" data-why="Pods get ephemeral IPs.">
            <span class="option-letter">B.</span>
            Ephemeral pod address
          </button>
          <button type="button" class="option-btn" data-correct="false" data-why="ConfigMaps store data.">
            <span class="option-letter">C.</span>
            Key-value config store
          </button>
          <div class="practice-feedback" data-feedback></div>
        </article>
        <article data-question data-q-id="q2" data-q-label="Q2">
          <button type="button" class="option-btn" data-correct="" data-why="Boolean attribute counts as true.">
            <span class="option-letter">A.</span>
            Boolean true option
          </button>
          <button type="button" class="option-btn" data-correct="false" data-why="Not this distractor.">
            <span class="option-letter">B.</span>
            False distractor option
          </button>
          <div class="practice-feedback" data-feedback></div>
        </article>
      </div>
      <section class="results-bar">
        <strong data-score-pill></strong>
        <textarea data-results-note></textarea>
        <button type="button" data-copy-results>Copy</button>
        <button type="button" data-reset-lesson>Reset</button>
        <span data-copy-status></span>
        <textarea class="copy-fallback" data-copy-fallback></textarea>
      </section>
    </main>
    <script src="/practice.js"></script>
  </body>
</html>`;
}

class CdpSession {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.exceptions = [];

    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id) {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(msg.error.message));
        else entry.resolve(msg.result);
        return;
      }
      if (msg.method === "Runtime.exceptionThrown") {
        this.exceptions.push(msg.params.exceptionDetails.text);
      }
      const handlers = this.listeners.get(msg.method);
      if (handlers) {
        handlers.splice(0).forEach((resolve) => resolve(msg.params));
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  once(method) {
    return new Promise((resolve) => {
      const list = this.listeners.get(method) || [];
      list.push(resolve);
      this.listeners.set(method, list);
    });
  }

  async goto(url) {
    this.exceptions = [];
    const loaded = this.once("Page.loadEventFired");
    await this.send("Page.navigate", { url });
    await loaded;
  }

  async reload() {
    this.exceptions = [];
    const loaded = this.once("Page.loadEventFired");
    await this.send("Page.reload", {});
    await loaded;
  }

  async eval(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text);
    }
    return res.result.value;
  }
}

async function launchBrowser() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "teach-test-chrome-"));
  const proc = spawn(
    "chromium",
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      `--user-data-dir=${userDataDir}`,
      "--remote-debugging-port=0",
      "about:blank"
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  const wsBrowserUrl = await new Promise((resolve, reject) => {
    let stderr = "";
    const timer = setTimeout(() => reject(new Error(`Chromium startup timeout: ${stderr}`)), 10000);
    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Chromium exited early (${code}): ${stderr}`));
    });
  });

  const port = new URL(wsBrowserUrl).port;
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
  const pageTarget = targets.find((t) => t.type === "page");
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });

  const session = new CdpSession(ws);
  await Promise.all([session.send("Page.enable"), session.send("Runtime.enable")]);
  return {
    session,
    async close() {
      ws.close();
      proc.kill("SIGKILL");
      await new Promise((resolve) => proc.once("exit", resolve));
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  };
}

let server;
let baseUrl;
let browser;
let page;

before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/blank") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end("<!doctype html><html><body></body></html>");
      return;
    }
    if (url.pathname === "/nav-multi.js") {
      res.writeHead(200, { "content-type": "application/javascript; charset=utf-8" });
      res.end(MULTI_LESSON_NAV_JS);
      return;
    }
    if (url.pathname === "/practice.js") {
      res.writeHead(200, { "content-type": "application/javascript; charset=utf-8" });
      res.end(PRACTICE_JS);
      return;
    }
    if (url.pathname === "/lesson.css") {
      res.writeHead(200, { "content-type": "text/css; charset=utf-8" });
      res.end(LESSON_CSS);
      return;
    }
    if (url.pathname === "/nav") {
      const id = url.searchParams.get("id") || "";
      const includeNav = url.searchParams.get("nav") !== "0";
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(navFixtureHtml(id, includeNav));
      return;
    }
    if (url.pathname === "/practice") {
      const id = url.searchParams.get("id") || "0001-test";
      const breakStorage = url.searchParams.get("storage") === "throw";
      const rejectClipboard = url.searchParams.get("clipboard") === "reject";
      const execCopyResult = url.searchParams.get("execCopy") === "true";
      const includeLessonRoot = url.searchParams.get("root") !== "0";
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(
        practiceFixtureHtml(id, { breakStorage, rejectClipboard, execCopyResult, includeLessonRoot })
      );
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });

  const listenPromise = new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  [, browser] = await Promise.all([listenPromise, launchBrowser()]);
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  page = browser.session;
});

beforeEach(async () => {
  await page.goto(`${baseUrl}/blank`);
  await page.eval(`localStorage.clear()`);
});

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
});

describe("templates/nav.js", () => {
  test("renders links, aria-current, and prev/next across first, middle, last, unmatched, and missing lesson-id", async () => {
    const cases = [
      {
        query: "?id=0001-first",
        expectedList: [
          { label: "01 · First", href: "./0001-first.html", current: "page" },
          { label: "02 · Middle", href: "./0002-middle.html", current: null },
          { label: "03 · Last", href: "./0003-last.html", current: null },
          { label: "Cheatsheet", href: "../reference/cheatsheet.html", current: null }
        ],
        expectedSteps: [{ label: "Next →", href: "./0002-middle.html", current: null }]
      },
      {
        query: "?id=0002-middle",
        expectedList: [
          { label: "01 · First", href: "./0001-first.html", current: null },
          { label: "02 · Middle", href: "./0002-middle.html", current: "page" },
          { label: "03 · Last", href: "./0003-last.html", current: null },
          { label: "Cheatsheet", href: "../reference/cheatsheet.html", current: null }
        ],
        expectedSteps: [
          { label: "← Prev", href: "./0001-first.html", current: null },
          { label: "Next →", href: "./0003-last.html", current: null }
        ]
      },
      {
        query: "?id=0003-last",
        expectedList: [
          { label: "01 · First", href: "./0001-first.html", current: null },
          { label: "02 · Middle", href: "./0002-middle.html", current: null },
          { label: "03 · Last", href: "./0003-last.html", current: "page" },
          { label: "Cheatsheet", href: "../reference/cheatsheet.html", current: null }
        ],
        expectedSteps: [{ label: "← Prev", href: "./0002-middle.html", current: null }]
      },
      {
        query: "?id=9999-missing",
        expectedList: [
          { label: "01 · First", href: "./0001-first.html", current: null },
          { label: "02 · Middle", href: "./0002-middle.html", current: null },
          { label: "03 · Last", href: "./0003-last.html", current: null },
          { label: "Cheatsheet", href: "../reference/cheatsheet.html", current: null }
        ],
        expectedSteps: []
      },
      {
        query: "",
        expectedList: [
          { label: "01 · First", href: "./0001-first.html", current: null },
          { label: "02 · Middle", href: "./0002-middle.html", current: null },
          { label: "03 · Last", href: "./0003-last.html", current: null },
          { label: "Cheatsheet", href: "../reference/cheatsheet.html", current: null }
        ],
        expectedSteps: []
      }
    ];

    for (const c of cases) {
      await page.goto(`${baseUrl}/nav${c.query}`);
      const rendered = await page.eval(`(() => {
        const groups = Array.from(document.querySelectorAll("[data-course-nav] > .course-nav-links"));
        const toLinks = (el) => Array.from(el.querySelectorAll("a")).map((a) => ({
          label: a.textContent,
          href: a.getAttribute("href"),
          current: a.getAttribute("aria-current")
        }));
        return {
          list: toLinks(groups[0]),
          steps: toLinks(groups[1])
        };
      })()`);

      assert.deepEqual(page.exceptions, []);
      assert.deepEqual(rendered.list, c.expectedList);
      assert.deepEqual(rendered.steps, c.expectedSteps);
    }
  });

  test("no-ops cleanly when [data-course-nav] is absent", async () => {
    await page.goto(`${baseUrl}/nav?id=0001-first&nav=0`);
    const navCount = await page.eval(`document.querySelectorAll("a").length`);
    assert.deepEqual(page.exceptions, []);
    assert.equal(navCount, 0);
  });
});

describe("templates/practice.js", () => {
  test("scores drills and quizzes (true and boolean attributes), restores DOM state across reload, copies results, and clears storage on reset", async () => {
    await page.goto(`${baseUrl}/practice?id=lesson-persist`);

    const beforeCopy = await page.eval(`(async () => {
      document.querySelector("[data-copy-results]").click();
      await Promise.resolve();
      return {
        score: document.querySelector("[data-score-pill]").textContent,
        copied: window.__copiedText
      };
    })()`);

    assert.equal(beforeCopy.score, "Score: 0/3 (0/3 answered)");
    assert.equal(
      beforeCopy.copied,
      "Lesson 01 · Test Lesson results: 0/3 correct (0/3 answered).\nUnanswered: 3 item(s)."
    );

    const afterClicks = await page.eval(`(() => {
      document.querySelector('[data-choice="Service"]').click();
      document.querySelector('[data-q-id="q1"] [data-correct="true"]').click();
      document.querySelector('[data-q-id="q2"] [data-correct=""]').click();
      const note = document.querySelector("[data-results-note]");
      note.value = "Clarify Pod vs Service";
      note.dispatchEvent(new Event("input"));
      return {
        score: document.querySelector("[data-score-pill]").textContent,
        drillFeedback: document.querySelector("[data-drill-item] [data-feedback]").textContent,
        drillFeedbackClasses: Array.from(document.querySelector("[data-drill-item] [data-feedback]").classList),
        q1Feedback: document.querySelector('[data-q-id="q1"] [data-feedback]').textContent,
        q1FeedbackClasses: Array.from(document.querySelector('[data-q-id="q1"] [data-feedback]').classList),
        q2Feedback: document.querySelector('[data-q-id="q2"] [data-feedback]').textContent,
        drillWrongBtnClasses: Array.from(document.querySelector('[data-choice="Service"]').classList),
        drillRightBtnClasses: Array.from(document.querySelector('[data-choice="Pod"]').classList),
        drillDimmedBtnClasses: Array.from(document.querySelector('[data-choice="Ingress"]').classList),
        q1RightBtnClasses: Array.from(document.querySelector('[data-q-id="q1"] [data-correct="true"]').classList),
        q1DimmedBtnClasses: Array.from(document.querySelectorAll('[data-q-id="q1"] [data-correct="false"]')[0].classList),
        allDisabled: Array.from(document.querySelectorAll(".option-btn")).every((b) => b.disabled)
      };
    })()`);

    assert.deepEqual(page.exceptions, []);
    assert.equal(afterClicks.score, "Score: 2/3 (3/3 answered)");
    assert.equal(afterClicks.drillFeedback, "Not quite — Pick Pod for container execution.");
    assert.deepEqual(afterClicks.drillFeedbackClasses, ["practice-feedback", "is-visible", "is-bad"]);
    assert.equal(afterClicks.q1Feedback, "Correct — Services keep a stable ClusterIP.");
    assert.deepEqual(afterClicks.q1FeedbackClasses, ["practice-feedback", "is-visible", "is-good"]);
    assert.equal(afterClicks.q2Feedback, "Correct — Boolean attribute counts as true.");
    assert.deepEqual(afterClicks.drillWrongBtnClasses, ["option-btn", "is-wrong"]);
    assert.deepEqual(afterClicks.drillRightBtnClasses, ["option-btn", "is-correct"]);
    assert.deepEqual(afterClicks.drillDimmedBtnClasses, ["option-btn", "is-dimmed"]);
    assert.deepEqual(afterClicks.q1RightBtnClasses, ["option-btn", "is-correct"]);
    assert.deepEqual(afterClicks.q1DimmedBtnClasses, ["option-btn", "is-dimmed"]);
    assert.equal(afterClicks.allDisabled, true);

    await page.reload();
    const afterReload = await page.eval(`(async () => {
      document.querySelector("[data-copy-results]").click();
      await Promise.resolve();
      return {
        score: document.querySelector("[data-score-pill]").textContent,
        note: document.querySelector("[data-results-note]").value,
        copied: window.__copiedText,
        status: document.querySelector("[data-copy-status]").textContent,
        allDisabled: Array.from(document.querySelectorAll(".option-btn")).every((b) => b.disabled),
        drillWrongBtnClasses: Array.from(document.querySelector('[data-choice="Service"]').classList),
        drillRightBtnClasses: Array.from(document.querySelector('[data-choice="Pod"]').classList),
        drillDimmedBtnClasses: Array.from(document.querySelector('[data-choice="Ingress"]').classList),
        drillFeedback: document.querySelector("[data-drill-item] [data-feedback]").textContent,
        drillFeedbackClasses: Array.from(document.querySelector("[data-drill-item] [data-feedback]").classList)
      };
    })()`);

    assert.equal(afterReload.score, "Score: 2/3 (3/3 answered)");
    assert.equal(afterReload.note, "Clarify Pod vs Service");
    assert.equal(afterReload.allDisabled, true);
    assert.deepEqual(afterReload.drillWrongBtnClasses, ["option-btn", "is-wrong"]);
    assert.deepEqual(afterReload.drillRightBtnClasses, ["option-btn", "is-correct"]);
    assert.deepEqual(afterReload.drillDimmedBtnClasses, ["option-btn", "is-dimmed"]);
    assert.equal(afterReload.drillFeedback, "Not quite — Pick Pod for container execution.");
    assert.deepEqual(afterReload.drillFeedbackClasses, ["practice-feedback", "is-visible", "is-bad"]);
    assert.equal(
      afterReload.copied,
      'Lesson 01 · Test Lesson results: 2/3 correct (3/3 answered).\n' +
        'Missed:\n' +
        '- Drill 1: picked "Service"\n' +
        'Questions / notes: Clarify Pod vs Service'
    );
    assert.equal(afterReload.status, "Copied! Paste into chat to continue.");

    const afterReset = await page.eval(`(() => {
      document.querySelector("[data-reset-lesson]").click();
      return {
        score: document.querySelector("[data-score-pill]").textContent,
        note: document.querySelector("[data-results-note]").value,
        anyDisabled: Array.from(document.querySelectorAll(".option-btn")).some((b) => b.disabled),
        anyFeedbackVisible: Array.from(document.querySelectorAll("[data-feedback]")).some((f) =>
          f.classList.contains("is-visible")
        ),
        status: document.querySelector("[data-copy-status]").textContent
      };
    })()`);

    assert.equal(afterReset.score, "Score: 0/3 (0/3 answered)");
    assert.equal(afterReset.note, "");
    assert.equal(afterReset.anyDisabled, false);
    assert.equal(afterReset.anyFeedbackVisible, false);
    assert.equal(afterReset.status, "Progress reset.");

    await page.reload();
    assert.equal(
      await page.eval(`document.querySelector("[data-score-pill]").textContent`),
      "Score: 0/3 (0/3 answered)"
    );
  });

  test("reports Missed: none. and drill-right feedback when all items are answered correctly", async () => {
    await page.goto(`${baseUrl}/practice?id=lesson-perfect`);

    const perfect = await page.eval(`(async () => {
      document.querySelector('[data-choice="Pod"]').click();
      document.querySelector('[data-q-id="q1"] [data-correct="true"]').click();
      document.querySelector('[data-q-id="q2"] [data-correct=""]').click();
      document.querySelector("[data-copy-results]").click();
      await Promise.resolve();
      return {
        drillFeedback: document.querySelector("[data-drill-item] [data-feedback]").textContent,
        drillFeedbackClasses: Array.from(document.querySelector("[data-drill-item] [data-feedback]").classList),
        copied: window.__copiedText
      };
    })()`);

    assert.deepEqual(page.exceptions, []);
    assert.equal(perfect.drillFeedback, "Correct — Pods run containers.");
    assert.deepEqual(perfect.drillFeedbackClasses, ["practice-feedback", "is-visible", "is-good"]);
    assert.equal(
      perfect.copied,
      "Lesson 01 · Test Lesson results: 3/3 correct (3/3 answered).\nMissed: none."
    );
  });

  test("handles throwing localStorage, clipboard fallback selection, quiz-wrong feedback, and reset clearing fallback", async () => {
    await page.goto(`${baseUrl}/practice?id=lesson-sandbox&storage=throw&clipboard=reject`);

    const state = await page.eval(`(async () => {
      document.querySelector('[data-choice="Pod"]').click();
      document.querySelectorAll('[data-q-id="q1"] [data-correct="false"]')[0].click();
      document.querySelector("[data-copy-results]").click();
      await Promise.resolve();
      await Promise.resolve();
      const fallback = document.querySelector("[data-copy-fallback]");
      return {
        score: document.querySelector("[data-score-pill]").textContent,
        q1Feedback: document.querySelector('[data-q-id="q1"] [data-feedback]').textContent,
        q1FeedbackClasses: Array.from(document.querySelector('[data-q-id="q1"] [data-feedback]').classList),
        fallbackVisible: fallback.classList.contains("is-visible"),
        fallbackValue: fallback.value,
        selectionStart: fallback.selectionStart,
        selectionEnd: fallback.selectionEnd,
        status: document.querySelector("[data-copy-status]").textContent
      };
    })()`);

    const expectedSummary =
      'Lesson 01 · Test Lesson results: 1/3 correct (2/3 answered).\n' +
      'Missed:\n' +
      '- Q1: picked "Ephemeral pod address"';

    assert.deepEqual(page.exceptions, []);
    assert.equal(state.score, "Score: 1/3 (2/3 answered)");
    assert.equal(state.q1Feedback, "Not quite — Pods get ephemeral IPs.");
    assert.deepEqual(state.q1FeedbackClasses, ["practice-feedback", "is-visible", "is-bad"]);
    assert.equal(state.fallbackVisible, true);
    assert.equal(state.fallbackValue, expectedSummary);
    assert.equal(state.selectionStart, 0);
    assert.equal(state.selectionEnd, expectedSummary.length);
    assert.equal(state.status, "Clipboard blocked here — text selected below, press Ctrl/Cmd+C.");

    const afterReset = await page.eval(`(() => {
      document.querySelector("[data-reset-lesson]").click();
      const fallback = document.querySelector("[data-copy-fallback]");
      return {
        score: document.querySelector("[data-score-pill]").textContent,
        fallbackVisible: fallback.classList.contains("is-visible"),
        fallbackValue: fallback.value,
        status: document.querySelector("[data-copy-status]").textContent
      };
    })()`);

    assert.deepEqual(page.exceptions, []);
    assert.equal(afterReset.score, "Score: 0/3 (0/3 answered)");
    assert.equal(afterReset.fallbackVisible, false);
    assert.equal(afterReset.fallbackValue, "");
    assert.equal(afterReset.status, "Progress reset.");
  });

  test("reports copied status when clipboard rejects but execCommand copy succeeds", async () => {
    await page.goto(`${baseUrl}/practice?id=lesson-execcopy&clipboard=reject&execCopy=true`);

    const state = await page.eval(`(async () => {
      document.querySelector("[data-copy-results]").click();
      await Promise.resolve();
      await Promise.resolve();
      const fallback = document.querySelector("[data-copy-fallback]");
      return {
        fallbackVisible: fallback.classList.contains("is-visible"),
        fallbackValue: fallback.value,
        status: document.querySelector("[data-copy-status]").textContent
      };
    })()`);

    assert.deepEqual(page.exceptions, []);
    assert.equal(state.fallbackVisible, true);
    assert.equal(
      state.fallbackValue,
      "Lesson 01 · Test Lesson results: 0/3 correct (0/3 answered).\nUnanswered: 3 item(s)."
    );
    assert.equal(state.status, "Copied! Paste into chat to continue.");
  });

  test("no-ops without [data-lesson-id] and recovers from corrupted or incomplete localStorage payloads", async () => {
    await page.goto(`${baseUrl}/practice?root=0`);
    assert.deepEqual(page.exceptions, []);
    assert.equal(await page.eval(`document.querySelector("[data-score-pill]").textContent`), "");

    for (const rawPayload of ["{not-valid-json", '{"note":"saved note"}']) {
      await page.goto(`${baseUrl}/blank`);
      await page.eval(
        `localStorage.setItem("teach::lesson-corrupt", ${JSON.stringify(rawPayload)})`
      );
      await page.goto(`${baseUrl}/practice?id=lesson-corrupt`);
      assert.deepEqual(page.exceptions, []);
      assert.equal(
        await page.eval(`document.querySelector("[data-score-pill]").textContent`),
        "Score: 0/3 (0/3 answered)"
      );
    }
  });
});
