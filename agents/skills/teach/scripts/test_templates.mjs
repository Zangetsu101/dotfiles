#!/usr/bin/env node

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { after, before, describe, test } from "node:test";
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
  const navMarkup = includeNav ? '<nav data-course-nav></nav>' : "";
  const rootAttr = lessonId ? ` data-lesson-id="${lessonId}"` : "";
  return `<!doctype html>
<html>
  <body>
    <main${rootAttr}>${navMarkup}</main>
    <script src="/nav-multi.js"></script>
  </body>
</html>`;
}

function practiceFixtureHtml(lessonId, { breakStorage = false, rejectClipboard = false } = {}) {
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
      document.execCommand = () => false;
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

  return `<!doctype html>
<html>
  <head>
    <link rel="stylesheet" href="/lesson.css" />
    <script>${preamble.join("\n")}</script>
  </head>
  <body>
    <main data-lesson-id="${lessonId}" data-lesson-title="01 · Test Lesson">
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
          <div class="practice-feedback" data-feedback></div>
        </article>
      </div>
      <div data-quiz>
        <article data-question data-q-id="q1" data-q-label="Q1">
          <button type="button" class="option-btn" data-correct="" data-why="Boolean attribute counts as true.">
            <span class="option-letter">A.</span>
            Stable virtual IP
          </button>
          <button type="button" class="option-btn" data-correct="false" data-why="Pods get ephemeral IPs.">
            <span class="option-letter">B.</span>
            Ephemeral pod address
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
  const proc = spawn(
    "chromium",
    ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", "about:blank"],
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
  await session.send("Page.enable");
  await session.send("Runtime.enable");
  return {
    session,
    async close() {
      ws.close();
      proc.kill("SIGKILL");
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
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(practiceFixtureHtml(id, { breakStorage, rejectClipboard }));
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  browser = await launchBrowser();
  page = browser.session;
});

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
});

describe("templates/nav.js", () => {
  test("renders links, aria-current, and prev/next across first, middle, last, and unmatched boundaries", async () => {
    const cases = [
      {
        id: "0001-first",
        currentHref: "./0001-first.html",
        stepLinks: [{ label: "Next →", href: "./0002-middle.html" }]
      },
      {
        id: "0002-middle",
        currentHref: "./0002-middle.html",
        stepLinks: [
          { label: "← Prev", href: "./0001-first.html" },
          { label: "Next →", href: "./0003-last.html" }
        ]
      },
      {
        id: "0003-last",
        currentHref: "./0003-last.html",
        stepLinks: [{ label: "← Prev", href: "./0002-middle.html" }]
      },
      {
        id: "9999-missing",
        currentHref: null,
        stepLinks: []
      }
    ];

    for (const c of cases) {
      await page.goto(`${baseUrl}/nav?id=${c.id}`);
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
      assert.deepEqual(
        rendered.list.map((l) => [l.label, l.href]),
        [
          ["01 · First", "./0001-first.html"],
          ["02 · Middle", "./0002-middle.html"],
          ["03 · Last", "./0003-last.html"],
          ["Cheatsheet", "../reference/cheatsheet.html"]
        ]
      );
      const currentLinks = rendered.list.filter((l) => l.current === "page").map((l) => l.href);
      assert.deepEqual(currentLinks, c.currentHref ? [c.currentHref] : []);
      assert.deepEqual(
        rendered.steps.map((l) => ({ label: l.label, href: l.href })),
        c.stepLinks
      );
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
  test("scores drills and quizzes (including boolean data-correct), persists across reload, copies results, and resets", async () => {
    await page.goto(`${baseUrl}/practice?id=lesson-persist`);
    await page.eval(`localStorage.clear()`);
    await page.reload();

    assert.equal(
      await page.eval(`document.querySelector("[data-score-pill]").textContent`),
      "Score: 0/2 (0/2 answered)"
    );

    const afterClicks = await page.eval(`(() => {
      document.querySelector('[data-choice="Service"]').click();
      document.querySelector('[data-question] [data-correct=""]').click();
      const note = document.querySelector("[data-results-note]");
      note.value = "Clarify Pod vs Service";
      note.dispatchEvent(new Event("input"));
      return {
        score: document.querySelector("[data-score-pill]").textContent,
        drillFeedback: document.querySelector("[data-drill-item] [data-feedback]").textContent,
        quizFeedback: document.querySelector("[data-question] [data-feedback]").textContent,
        wrongBtnClasses: Array.from(document.querySelector('[data-choice="Service"]').classList),
        rightBtnClasses: Array.from(document.querySelector('[data-choice="Pod"]').classList),
        allDisabled: Array.from(document.querySelectorAll(".option-btn")).every((b) => b.disabled)
      };
    })()`);

    assert.deepEqual(page.exceptions, []);
    assert.equal(afterClicks.score, "Score: 1/2 (2/2 answered)");
    assert.equal(afterClicks.drillFeedback, "Not quite — Pick Pod for container execution.");
    assert.equal(afterClicks.quizFeedback, "Correct — Boolean attribute counts as true.");
    assert.ok(afterClicks.wrongBtnClasses.includes("is-wrong"));
    assert.ok(afterClicks.rightBtnClasses.includes("is-correct"));
    assert.equal(afterClicks.allDisabled, true);

    await page.reload();
    const afterReload = await page.eval(`(async () => {
      document.querySelector("[data-copy-results]").click();
      await Promise.resolve();
      return {
        score: document.querySelector("[data-score-pill]").textContent,
        note: document.querySelector("[data-results-note]").value,
        copied: window.__copiedText,
        status: document.querySelector("[data-copy-status]").textContent
      };
    })()`);

    assert.equal(afterReload.score, "Score: 1/2 (2/2 answered)");
    assert.equal(afterReload.note, "Clarify Pod vs Service");
    assert.equal(
      afterReload.copied,
      'Lesson 01 · Test Lesson results: 1/2 correct (2/2 answered).\n' +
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

    assert.equal(afterReset.score, "Score: 0/2 (0/2 answered)");
    assert.equal(afterReset.note, "");
    assert.equal(afterReset.anyDisabled, false);
    assert.equal(afterReset.anyFeedbackVisible, false);
    assert.equal(afterReset.status, "Progress reset.");
  });

  test("degrades gracefully with throwing localStorage and reveals fallback summary stripping option letters when clipboard fails", async () => {
    await page.goto(`${baseUrl}/practice?id=lesson-sandbox&storage=throw&clipboard=reject`);

    const state = await page.eval(`(async () => {
      document.querySelector('[data-choice="Pod"]').click();
      document.querySelector('[data-question] [data-correct="false"]').click();
      document.querySelector("[data-copy-results]").click();
      await Promise.resolve();
      await Promise.resolve();
      const fallback = document.querySelector("[data-copy-fallback]");
      return {
        score: document.querySelector("[data-score-pill]").textContent,
        fallbackVisible: fallback.classList.contains("is-visible"),
        fallbackValue: fallback.value,
        status: document.querySelector("[data-copy-status]").textContent
      };
    })()`);

    assert.deepEqual(page.exceptions, []);
    assert.equal(state.score, "Score: 1/2 (2/2 answered)");
    assert.equal(state.fallbackVisible, true);
    assert.equal(
      state.fallbackValue,
      'Lesson 01 · Test Lesson results: 1/2 correct (2/2 answered).\n' +
        'Missed:\n' +
        '- Q1: picked "Ephemeral pod address"'
    );
    assert.equal(state.status, "Clipboard blocked here — text selected below, press Ctrl/Cmd+C.");
  });
});
