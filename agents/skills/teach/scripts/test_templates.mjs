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

function clipboardPreamble({ clipboardMode = "mock", execCopyMode = "false", breakStorage = false } = {}) {
  const preamble = [];
  if (breakStorage) {
    preamble.push(`
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get() { throw new DOMException("Blocked", "SecurityError"); }
      });
    `);
  }
  if (clipboardMode === "undefined") {
    preamble.push(`
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: undefined
      });
    `);
  } else if (clipboardMode === "reject") {
    preamble.push(`
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error("Clipboard denied")) }
      });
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

  if (execCopyMode === "throw") {
    preamble.push(`document.execCommand = () => { throw new Error("execCommand failed"); };`);
  } else if (execCopyMode === "true") {
    preamble.push(`document.execCommand = () => true;`);
  } else {
    preamble.push(`document.execCommand = () => false;`);
  }

  return preamble.join("\n");
}

function practiceFixtureHtml(
  lessonId,
  {
    breakStorage = false,
    clipboardMode = "mock",
    execCopyMode = "false",
    includeLessonRoot = true,
    omitTitle = false,
    includeFallback = true,
    emptyItems = false,
    minimalMarkup = false,
    loadScripts = true,
    includeNav = false
  } = {}
) {
  const rootAttrs = includeLessonRoot
    ? ` data-lesson-id="${lessonId}"` + (omitTitle ? "" : ' data-lesson-title="01 · Test Lesson"')
    : "";

  const navMarkup = includeNav ? "<nav data-course-nav></nav>" : "";
  const fallbackMarkup = includeFallback
    ? '<textarea class="copy-fallback" data-copy-fallback></textarea>'
    : "";

  let itemsMarkup = "";
  if (minimalMarkup) {
    itemsMarkup = `
      <article data-drill-item data-answer="Pod">
        <button type="button" class="option-btn" data-choice="Pod">Pod</button>
        <button type="button" class="option-btn" data-choice="Service" data-why="Service routes traffic.">Service</button>
        <div class="practice-feedback" data-feedback></div>
      </article>
      <article data-drill-item data-answer="PVC">
        <button type="button" class="option-btn" data-choice="PVC">PVC</button>
        <button type="button" class="option-btn" data-choice="Node">Node</button>
        <div class="practice-feedback" data-feedback></div>
      </article>
      <article data-question>
        <button type="button" class="option-btn" data-correct="true">Right answer</button>
        <button type="button" class="option-btn" data-correct="false">Wrong answer</button>
        <div class="practice-feedback" data-feedback></div>
      </article>
    `;
  } else if (!emptyItems) {
    itemsMarkup = `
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
    `;
  }

  const scriptsMarkup = loadScripts ? '<script src="/practice.js"></script>' : "";

  return `<!doctype html>
<html>
  <head>
    <link rel="stylesheet" href="/lesson.css" />
    <script>${clipboardPreamble({ clipboardMode, execCopyMode, breakStorage })}</script>
  </head>
  <body>
    <main${rootAttrs}>
      ${navMarkup}
      ${itemsMarkup}
      <section class="results-bar">
        <strong data-score-pill></strong>
        <textarea data-results-note></textarea>
        <button type="button" data-copy-results>Copy</button>
        <button type="button" data-reset-lesson>Reset</button>
        <span data-copy-status></span>
        ${fallbackMarkup}
      </section>
    </main>
    ${scriptsMarkup}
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
      const id = url.searchParams.has("id") ? url.searchParams.get("id") : "0001-test";
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(
        practiceFixtureHtml(id, {
          breakStorage: url.searchParams.get("storage") === "throw",
          clipboardMode: url.searchParams.get("clipboard") || "mock",
          execCopyMode: url.searchParams.get("execCopy") || "false",
          includeLessonRoot: url.searchParams.get("root") !== "0",
          omitTitle: url.searchParams.get("omitTitle") === "1",
          includeFallback: url.searchParams.get("fallback") !== "0",
          emptyItems: url.searchParams.get("empty") === "1",
          minimalMarkup: url.searchParams.get("minimal") === "1",
          loadScripts: url.searchParams.get("scripts") !== "0",
          includeNav: url.searchParams.get("nav") === "1"
        })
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
  await Promise.allSettled([
    browser ? browser.close() : Promise.resolve(),
    server ? new Promise((resolve) => server.close(resolve)) : Promise.resolve()
  ]);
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
        buttonClasses: Array.from(document.querySelectorAll(".option-btn")).map((b) => ({
          disabled: b.disabled,
          classes: Array.from(b.classList)
        })),
        feedbacks: Array.from(document.querySelectorAll("[data-feedback]")).map((f) => ({
          text: f.textContent,
          classes: Array.from(f.classList)
        })),
        status: document.querySelector("[data-copy-status]").textContent
      };
    })()`);

    assert.equal(afterReset.score, "Score: 0/3 (0/3 answered)");
    assert.equal(afterReset.note, "");
    assert.deepEqual(afterReset.buttonClasses, [
      { disabled: false, classes: ["option-btn"] },
      { disabled: false, classes: ["option-btn"] },
      { disabled: false, classes: ["option-btn"] },
      { disabled: false, classes: ["option-btn"] },
      { disabled: false, classes: ["option-btn"] },
      { disabled: false, classes: ["option-btn"] },
      { disabled: false, classes: ["option-btn"] },
      { disabled: false, classes: ["option-btn"] }
    ]);
    assert.deepEqual(afterReset.feedbacks, [
      { text: "", classes: ["practice-feedback"] },
      { text: "", classes: ["practice-feedback"] },
      { text: "", classes: ["practice-feedback"] }
    ]);
    assert.equal(afterReset.status, "Progress reset.");

    await page.reload();
    const afterResetReload = await page.eval(`({
      score: document.querySelector("[data-score-pill]").textContent,
      note: document.querySelector("[data-results-note]").value
    })`);
    assert.deepEqual(afterResetReload, {
      score: "Score: 0/3 (0/3 answered)",
      note: ""
    });
  });

  test("formats partial unanswered count, zero-item summary, whitespace-only note trimming, and Missed: none.", async () => {
    await page.goto(`${baseUrl}/practice?id=lesson-summary`);

    const partial = await page.eval(`(async () => {
      document.querySelector('[data-choice="Pod"]').click();
      const note = document.querySelector("[data-results-note]");
      note.value = "   \\n  ";
      note.dispatchEvent(new Event("input"));
      document.querySelector("[data-copy-results]").click();
      await Promise.resolve();
      return {
        drillFeedback: document.querySelector("[data-drill-item] [data-feedback]").textContent,
        drillFeedbackClasses: Array.from(document.querySelector("[data-drill-item] [data-feedback]").classList),
        copied: window.__copiedText
      };
    })()`);

    assert.deepEqual(page.exceptions, []);
    assert.equal(partial.drillFeedback, "Correct — Pods run containers.");
    assert.deepEqual(partial.drillFeedbackClasses, ["practice-feedback", "is-visible", "is-good"]);
    assert.equal(
      partial.copied,
      "Lesson 01 · Test Lesson results: 1/3 correct (1/3 answered).\nUnanswered: 2 item(s)."
    );

    const perfect = await page.eval(`(async () => {
      document.querySelector('[data-q-id="q1"] [data-correct="true"]').click();
      document.querySelector('[data-q-id="q2"] [data-correct=""]').click();
      document.querySelector("[data-copy-results]").click();
      await Promise.resolve();
      return window.__copiedText;
    })()`);

    assert.equal(
      perfect,
      "Lesson 01 · Test Lesson results: 3/3 correct (3/3 answered).\nMissed: none."
    );

    await page.goto(`${baseUrl}/practice?id=lesson-empty&empty=1`);
    const emptyCopied = await page.eval(`(async () => {
      document.querySelector("[data-copy-results]").click();
      await Promise.resolve();
      return window.__copiedText;
    })()`);

    assert.deepEqual(page.exceptions, []);
    assert.equal(
      emptyCopied,
      "Lesson 01 · Test Lesson results: 0/0 correct (0/0 answered).\nUnanswered: 0 item(s)."
    );
  });

  test("falls back to pathname for empty data-lesson-id and omitted data-lesson-title", async () => {
    await page.goto(`${baseUrl}/practice?id=&omitTitle=1`);

    await page.eval(`document.querySelector('[data-choice="Pod"]').click()`);
    await page.reload();

    const state = await page.eval(`(async () => {
      document.querySelector("[data-copy-results]").click();
      await Promise.resolve();
      return {
        score: document.querySelector("[data-score-pill]").textContent,
        copied: window.__copiedText
      };
    })()`);

    assert.deepEqual(page.exceptions, []);
    assert.equal(state.score, "Score: 1/3 (1/3 answered)");
    assert.equal(
      state.copied,
      "Lesson /practice results: 1/3 correct (1/3 answered).\nUnanswered: 2 item(s)."
    );
  });

  test("applies default item labels, default feedback strings, and drill data-why overrides", async () => {
    await page.goto(`${baseUrl}/practice?id=lesson-minimal&minimal=1`);

    const state = await page.eval(`(async () => {
      const drills = document.querySelectorAll("[data-drill-item]");
      drills[0].querySelector('[data-choice="Service"]').click();
      drills[1].querySelector('[data-choice="Node"]').click();
      document.querySelector('[data-question] [data-correct="false"]').click();
      document.querySelector("[data-copy-results]").click();
      await Promise.resolve();
      return {
        drill1Feedback: drills[0].querySelector("[data-feedback]").textContent,
        drill2Feedback: drills[1].querySelector("[data-feedback]").textContent,
        quizFeedback: document.querySelector("[data-question] [data-feedback]").textContent,
        copied: window.__copiedText
      };
    })()`);

    assert.deepEqual(page.exceptions, []);
    assert.equal(state.drill1Feedback, "Not quite — Service routes traffic.");
    assert.equal(state.drill2Feedback, "Not quite — Review the explanation above.");
    assert.equal(state.quizFeedback, "Not quite — Check the highlighted option.");
    assert.equal(
      state.copied,
      'Lesson 01 · Test Lesson results: 0/3 correct (3/3 answered).\n' +
        'Missed:\n' +
        '- Drill 1: picked "Service"\n' +
        '- Drill 2: picked "Node"\n' +
        '- Q1: picked "Wrong answer"'
    );

    const rightFeedback = await page.eval(`(() => {
      document.querySelector("[data-reset-lesson]").click();
      const drills = document.querySelectorAll("[data-drill-item]");
      drills[0].querySelector('[data-choice="Pod"]').click();
      document.querySelector('[data-question] [data-correct="true"]').click();
      return {
        drill1Feedback: drills[0].querySelector("[data-feedback]").textContent,
        quizFeedback: document.querySelector("[data-question] [data-feedback]").textContent
      };
    })()`);

    assert.deepEqual(rightFeedback, {
      drill1Feedback: "Correct — Correct.",
      quizFeedback: "Correct — Correct."
    });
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

  test("handles clipboard fallback success, undefined clipboard, throwing execCommand, and missing fallback textarea", async () => {
    const cases = [
      {
        query: "?id=copy-exec-ok&clipboard=reject&execCopy=true",
        expectedStatus: "Copied! Paste into chat to continue.",
        expectedFallbackVisible: true
      },
      {
        query: "?id=copy-no-api&clipboard=undefined&execCopy=false",
        expectedStatus: "Clipboard blocked here — text selected below, press Ctrl/Cmd+C.",
        expectedFallbackVisible: true
      },
      {
        query: "?id=copy-exec-throw&clipboard=reject&execCopy=throw",
        expectedStatus: "Clipboard blocked here — text selected below, press Ctrl/Cmd+C.",
        expectedFallbackVisible: true
      },
      {
        query: "?id=copy-no-fallback&clipboard=reject&fallback=0",
        expectedStatus: "Clipboard blocked here — text selected below, press Ctrl/Cmd+C.",
        expectedFallbackVisible: null
      }
    ];

    for (const c of cases) {
      await page.goto(`${baseUrl}/practice${c.query}`);
      const result = await page.eval(`(async () => {
        document.querySelector("[data-copy-results]").click();
        await Promise.resolve();
        await Promise.resolve();
        const fallback = document.querySelector("[data-copy-fallback]");
        return {
          status: document.querySelector("[data-copy-status]").textContent,
          fallbackVisible: fallback ? fallback.classList.contains("is-visible") : null
        };
      })()`);

      assert.deepEqual(page.exceptions, []);
      assert.deepEqual(result, {
        status: c.expectedStatus,
        fallbackVisible: c.expectedFallbackVisible
      });
    }
  });

  test("no-ops without [data-lesson-id] and recovers from corrupted, incomplete, non-object, and stale stored state", async () => {
    await page.goto(`${baseUrl}/practice?root=0`);
    assert.deepEqual(page.exceptions, []);
    assert.equal(await page.eval(`document.querySelector("[data-score-pill]").textContent`), "");

    const cases = [
      {
        raw: "{not-valid-json",
        expectedScore: "Score: 0/3 (0/3 answered)",
        expectedNote: "",
        expectedScoreAfterQ1: "Score: 1/3 (1/3 answered)"
      },
      {
        raw: '{"note":"saved note"}',
        expectedScore: "Score: 0/3 (0/3 answered)",
        expectedNote: "saved note",
        expectedScoreAfterQ1: "Score: 1/3 (1/3 answered)"
      },
      {
        raw: '{"answers":"bad","note":"kept"}',
        expectedScore: "Score: 0/3 (0/3 answered)",
        expectedNote: "kept",
        expectedScoreAfterQ1: "Score: 1/3 (1/3 answered)"
      },
      {
        raw: '{"answers":{"d1":{"value":"DeletedChoice","correct":false,"chosenText":"DeletedChoice"}},"note":""}',
        expectedScore: "Score: 0/3 (1/3 answered)",
        expectedNote: "",
        expectedScoreAfterQ1: "Score: 1/3 (2/3 answered)"
      }
    ];

    for (const c of cases) {
      await page.goto(`${baseUrl}/blank`);
      await page.eval(`localStorage.clear()`);
      await page.goto(`${baseUrl}/practice?id=lesson-recover`);
      await page.eval(`(() => {
        document.querySelector('[data-choice="Pod"]').click();
        const key = localStorage.key(0);
        localStorage.setItem(key, ${JSON.stringify(c.raw)});
      })()`);

      await page.reload();
      const recovered = await page.eval(`(() => {
        const score = document.querySelector("[data-score-pill]").textContent;
        const note = document.querySelector("[data-results-note]").value;
        document.querySelector('[data-q-id="q1"] [data-correct="true"]').click();
        const scoreAfterQ1 = document.querySelector("[data-score-pill]").textContent;
        return { score, note, scoreAfterQ1 };
      })()`);

      assert.deepEqual(page.exceptions, []);
      assert.deepEqual(recovered, {
        score: c.expectedScore,
        note: c.expectedNote,
        scoreAfterQ1: c.expectedScoreAfterQ1
      });
    }
  });

  test("initializes both nav.js and practice.js when injected after document load", async () => {
    await page.goto(`${baseUrl}/practice?id=0002-middle&nav=1&scripts=0`);

    const initialized = await page.eval(`(async () => {
      const loadScript = (src) => new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = src;
        s.onload = resolve;
        s.onerror = reject;
        document.body.appendChild(s);
      });
      await Promise.all([loadScript("/nav-multi.js"), loadScript("/practice.js")]);
      return {
        readyState: document.readyState,
        navCount: document.querySelectorAll("[data-course-nav] a").length,
        score: document.querySelector("[data-score-pill]").textContent
      };
    })()`);

    assert.deepEqual(page.exceptions, []);
    assert.deepEqual(initialized, {
      readyState: "complete",
      navCount: 6,
      score: "Score: 0/3 (0/3 answered)"
    });
  });
});
