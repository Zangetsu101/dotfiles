// Runs the evals for the code-review reviewers. Each case is a real repository at pinned commits.
// Usage: node --experimental-strip-types agents/evals/run.ts [--suite tests-reviewer]
//   [--case id,...] [--models opus,...] [--repeat 5] [--concurrency 4]
import { execFile } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)
const here = dirname(fileURLToPath(import.meta.url))
const agentsDir = resolve(here, "..")
const cacheDir = join(homedir(), ".cache", "agent-evals")
const skillFile = join(agentsDir, "skills", "code-review", "SKILL.md")
const MAX_BUFFER = 64 * 1024 * 1024
const REVIEW_TIMEOUT_MS = 15 * 60_000
const JUDGE_MODEL = "sonnet"
// `reason` comes first, so that the judge reads the report against the condition before it gives the verdict.
const JUDGE_SCHEMA = JSON.stringify({
  type: "object",
  properties: { reason: { type: "string" }, pass: { type: "boolean" } },
  required: ["reason", "pass"],
})

type Source = { root: "agents" | "caseRepo"; path: string; scope: string }
type Case = {
  id: string
  repo: string
  base: string
  head: string
  dropPaths?: string[]
  patch?: string
  sources: Source[]
  pass: string
  rationale: string
}
type Suite = { name: string; axis: string; reviewer: string; cases: Case[] }
type TrialKey = { suite: string; caseId: string; model: string; repetition: number }
type Trial = TrialKey & { costUsd: number; durationMs: number } & (
    | { status: "pass" | "fail"; prompt: string; report: string; judgeReason: string }
    | { status: "infra"; error: string }
  )

function flagValue(flag: string): string | undefined {
  const args = process.argv.slice(2)
  const index = args.indexOf(flag)
  return index >= 0 ? args[index + 1] : undefined
}

function listOption(flag: string, fallback: string[]): string[] {
  return flagValue(flag)?.split(",").filter(Boolean) ?? fallback
}

function positiveInteger(flag: string, fallback: number): number {
  const value = Number(flagValue(flag) ?? fallback)
  if (!Number.isInteger(value) || value < 1) throw new Error(`${flag} must be a positive integer`)
  return value
}

function shortHash(data: string | Buffer, length: number): string {
  return createHash("sha256").update(data).digest("hex").slice(0, length)
}

function append<K, V>(map: Map<K, V[]>, key: K, ...values: V[]): void {
  map.set(key, [...(map.get(key) ?? []), ...values])
}

function sourcePath(source: Source, dir: string): string {
  return join(source.root === "agents" ? agentsDir : dir, source.path)
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd, maxBuffer: MAX_BUFFER })
  return stdout.trim()
}

async function hasObject(gitDir: string, object: string): Promise<boolean> {
  return git(gitDir, "cat-file", "-e", object).then(
    () => true,
    () => false,
  )
}

function repoDir(url: string): string {
  return join(cacheDir, "repos", shortHash(url, 16))
}

async function prepareRepo(url: string, shas: string[]): Promise<void> {
  const gitDir = repoDir(url)
  if (!existsSync(gitDir)) {
    await mkdir(dirname(gitDir), { recursive: true })
    await execFileAsync("git", ["clone", "--bare", "--quiet", url, gitDir])
  }
  const present = await Promise.all(shas.map((sha) => hasObject(gitDir, `${sha}^{commit}`)))
  for (const sha of shas.filter((_, index) => !present[index])) await git(gitDir, "fetch", "--quiet", "origin", sha)
}

async function commitEditedHead(dir: string, suite: Suite, testCase: Case): Promise<void> {
  const dropPaths = testCase.dropPaths ?? []
  await git(dir, "checkout", "--quiet", "--detach", testCase.base)
  const changes = (await git(dir, "diff", "--name-status", "--no-renames", testCase.base, testCase.head)).split("\n")
  for (const [status, path] of changes.map((line) => line.split("\t"))) {
    if (dropPaths.includes(path)) continue
    if (status === "D") await git(dir, "rm", "--quiet", "--", path)
    else await git(dir, "checkout", "--quiet", testCase.head, "--", path)
  }
  const differences = (await git(dir, "diff", "--cached", "--name-only", "--no-renames", testCase.head)).split("\n").sort()
  if (differences.join("\n") !== [...dropPaths].sort().join("\n")) {
    throw new Error(`the fixture differs from ${testCase.head} in ${differences.join(", ")}, not in the dropped paths`)
  }
  if (testCase.patch) await git(dir, "apply", "--index", join(here, suite.name, testCase.patch))
  await git(dir, "-c", "user.name=eval", "-c", "user.email=eval@localhost", "commit", "--quiet", "--reuse-message", testCase.head)
}

// Makes a self-contained clone. It uses a clone and not a worktree, because a reviewer cannot
// follow the .git file of a worktree into the backing repository.
async function prepareFixture(suite: Suite, testCase: Case): Promise<string> {
  await mkdir(join(cacheDir, "trials"), { recursive: true })
  const dir = await mkdtemp(join(cacheDir, "trials", `${testCase.id}-`))
  await execFileAsync("git", ["clone", "--quiet", "--no-checkout", repoDir(testCase.repo), dir])
  if (testCase.dropPaths?.length || testCase.patch) await commitEditedHead(dir, suite, testCase)
  else await git(dir, "checkout", "--quiet", "--detach", testCase.head)
  return dir
}

function quotedLine(markdown: string, start: string): string {
  const line = markdown.split("\n").find((candidate) => candidate.startsWith(`> ${start}`))
  if (!line) throw new Error(`${skillFile} has no quoted line that starts with "${start}"`)
  return line.slice(2)
}

function fill(template: string, values: Record<string, string>): string {
  const filled = template.replace(/`<([^>]+)>`/g, (placeholder, key: string) => values[key] ?? placeholder)
  const left = filled.match(/`<[^>]+>`/)
  if (left) throw new Error(`no value for the placeholder ${left[0]} in ${skillFile}`)
  return filled
}

function reviewerPrompt(skill: string, suite: Suite, testCase: Case, dir: string): string {
  const sources = testCase.sources.map((source) => `\`${sourcePath(source, dir)}\` (${source.scope})`).join(", ")
  return fill(quotedLine(skill, "You are the"), {
    axis: suite.axis,
    "absolute path of the reviewer file": `\`${join(agentsDir, suite.reviewer)}\``,
    'how to read the diff, the commits or "no commits in scope", and the reviewed files': `in \`${dir}\`, run \`git diff ${testCase.base}...HEAD\` for the diff and \`git log ${testCase.base}..HEAD\` for the commits. The reviewed files are in \`${dir}\` at HEAD`,
    sources,
    "carry-over rule from step 4": fill(quotedLine(skill, "Settled findings:"), { 'list or "none"': "none" }),
  })
}

type ClaudeResult = { result?: string; structured_output?: unknown; total_cost_usd?: number; is_error?: boolean }

async function claude(cwd: string, args: string[], timeout: number): Promise<ClaudeResult> {
  const call = execFileAsync(
    "claude",
    ["-p", "--output-format", "json", "--no-session-persistence", "--settings", '{"disableAllHooks":true}', ...args],
    { cwd, timeout, maxBuffer: MAX_BUFFER },
  )
  call.child.stdin?.end()
  // On a failed call, claude writes the cause to the result in stdout, not to stderr.
  const stdout = await call.then(
    (output) => output.stdout,
    (error: { stdout?: string }) => error.stdout || Promise.reject(error),
  )
  const parsed = JSON.parse(stdout) as ClaudeResult
  if (parsed.is_error) throw new Error(`claude returned an error: ${parsed.result}`)
  return parsed
}

async function review(prompt: string, dir: string, model: string): Promise<ClaudeResult> {
  return claude(
    dir,
    [
      "--model",
      model,
      "--tools",
      "Read,Grep,Glob,Bash",
      "--allowedTools",
      "Read",
      "Grep",
      "Glob",
      "Bash(git diff:*)",
      "Bash(git log:*)",
      "Bash(git show:*)",
      "--permission-mode",
      "dontAsk",
      "--add-dir",
      agentsDir,
      "--",
      prompt,
    ],
    REVIEW_TIMEOUT_MS,
  )
}

async function judge(testCase: Case, report: string): Promise<{ pass: boolean; reason: string; costUsd: number }> {
  const prompt = [
    "You grade the report of a code reviewer. Apply the pass condition literally.",
    `Pass condition: ${testCase.pass}`,
    `Report:\n<report>\n${report}\n</report>`,
    "Give a one-sentence reason that quotes the deciding part of the report. Then give `pass`, which must agree with the reason.",
  ].join("\n\n")
  const result = await claude(cacheDir, ["--model", JUDGE_MODEL, "--tools", "", "--json-schema", JUDGE_SCHEMA, "--", prompt], 120_000)
  const verdict = result.structured_output as { pass?: unknown; reason?: unknown } | undefined
  if (typeof verdict?.pass !== "boolean" || typeof verdict.reason !== "string") {
    throw new Error(`the judge gave no verdict: ${JSON.stringify(result.structured_output)}`)
  }
  return { pass: verdict.pass, reason: verdict.reason, costUsd: result.total_cost_usd ?? 0 }
}

async function trial(skill: string, suite: Suite, testCase: Case, model: string, repetition: number): Promise<Trial> {
  const started = Date.now()
  const key: TrialKey = { suite: suite.name, caseId: testCase.id, model, repetition }
  let dir: string | undefined
  try {
    dir = await prepareFixture(suite, testCase)
    const prompt = reviewerPrompt(skill, suite, testCase, dir)
    const reviewed = await review(prompt, dir, model)
    const report = reviewed.result ?? ""
    if (!report.trim()) throw new Error("the reviewer gave an empty report")
    const verdict = await judge(testCase, report)
    return {
      ...key,
      status: verdict.pass ? "pass" : "fail",
      prompt,
      report,
      judgeReason: verdict.reason,
      costUsd: (reviewed.total_cost_usd ?? 0) + verdict.costUsd,
      durationMs: Date.now() - started,
    }
  } catch (error) {
    return { ...key, status: "infra", error: String(error), costUsd: 0, durationMs: Date.now() - started }
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true })
  }
}

async function pool<T>(jobs: Array<() => Promise<T>>, size: number): Promise<T[]> {
  const results: T[] = []
  let next = 0
  async function worker() {
    while (next < jobs.length) {
      const index = next++
      results[index] = await jobs[index]()
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, worker))
  return results
}

async function ruleHashes(suites: Suite[]): Promise<Record<string, string>> {
  const agentsSources = suites.flatMap((suite) => suite.cases.flatMap((c) => c.sources.filter((source) => source.root === "agents")))
  const files = new Set([
    skillFile,
    ...suites.map((suite) => join(agentsDir, suite.reviewer)),
    ...agentsSources.map((source) => join(agentsDir, source.path)),
  ])
  const entries = await Promise.all(
    [...files].map(async (file) => [relative(agentsDir, file), shortHash(await readFile(file), 12)] as const),
  )
  return Object.fromEntries(entries)
}

async function loadSuites(names: string[], caseIds: string[]): Promise<Suite[]> {
  return Promise.all(
    names.map(async (name) => {
      const suite = JSON.parse(await readFile(join(here, name, "suite.json"), "utf8")) as Omit<Suite, "name">
      return { ...suite, name, cases: suite.cases.filter((c) => !caseIds.length || caseIds.includes(c.id)) }
    }),
  )
}

async function main() {
  const suiteNames = listOption("--suite", [])
  const names = suiteNames.length
    ? suiteNames
    : (await readdir(here, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory() && existsSync(join(here, entry.name, "suite.json")))
        .map((entry) => entry.name)
  const models = listOption("--models", ["opus"])
  const repeat = positiveInteger("--repeat", 5)
  const concurrency = positiveInteger("--concurrency", 4)

  const suites = await loadSuites(names, listOption("--case", []))
  const cases = suites.flatMap((suite) => suite.cases)
  if (!cases.length) throw new Error("no cases match the options")

  const [dotfilesSha, uncommittedChanges, hashes, skill] = await Promise.all([
    git(agentsDir, "rev-parse", "HEAD"),
    // The reviewer also loads rules from outside agents/, such as claude/CLAUDE.md.
    git(agentsDir, "status", "--porcelain", "--", ":(top)", ":(top,exclude)agents/evals/results"),
    ruleHashes(suites),
    readFile(skillFile, "utf8"),
  ])

  const shasByRepo = new Map<string, string[]>()
  for (const c of cases) append(shasByRepo, c.repo, c.base, c.head)
  await Promise.all([...shasByRepo].map(([url, shas]) => prepareRepo(url, shas)))

  const jobs = suites.flatMap((suite) =>
    suite.cases.flatMap((testCase) =>
      models.flatMap((model) =>
        Array.from({ length: repeat }, (_, index) => async () => {
          const result = await trial(skill, suite, testCase, model, index + 1)
          console.error(`${result.status.padEnd(5)} ${suite.name}/${testCase.id} ${model} #${index + 1}`)
          return result
        }),
      ),
    ),
  )
  const trials = await pool(jobs, concurrency)

  const resultsDir = join(here, "results")
  await mkdir(resultsDir, { recursive: true })
  const file = join(resultsDir, `${new Date().toISOString().replaceAll(":", "-")}.json`)
  const record = { dotfilesSha, dirty: uncommittedChanges.length > 0, ruleHashes: hashes, models, repeat, trials }
  await writeFile(file, `${JSON.stringify(record, null, 2)}\n`)

  const groups = new Map<string, Trial[]>()
  for (const t of trials) append(groups, `${t.suite}/${t.caseId} ${t.model}`, t)
  for (const [key, group] of groups) {
    const passed = group.filter((t) => t.status === "pass").length
    const infra = group.filter((t) => t.status === "infra").length
    console.log(`${key}: ${passed}/${group.length - infra} passed${infra ? `, ${infra} infra errors` : ""}`)
  }
  const cost = trials.reduce((sum, t) => sum + t.costUsd, 0)
  console.log(`cost: $${cost.toFixed(2)}. results: ${file}`)
}

await main()
