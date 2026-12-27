import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { root, check, trustedPath, within, store } from "./intake.js";
import { start, resume } from "./session.js";
import { errorCode, clean } from "./policy.js";

export const githubRoot = path.join(root, ".local", "github");
const oid = z.string().regex(/^[0-9a-f]{40}$/);
const treeSchema = z.object({
  truncated: z.literal(false),
  tree: z.array(
    z.object({
      path: z.string(),
      type: z.string(),
      mode: z.string(),
      size: z.number().int().nonnegative().optional(),
      sha: oid,
    }),
  ),
});
type Blob = { file: string; sha: string; size: number; executable: boolean };
type Job = {
  prefix: string;
  name: string;
  files: Blob[];
  sessionId?: string;
  error?: string;
};
type Batch = {
  batchId: string;
  repo: string;
  commit: string;
  expiresAt: number;
  jobs: Job[];
};
export function repository(url: string) {
  const match =
    /^https:\/\/github\.com\/([a-zA-Z0-9][a-zA-Z0-9-]{0,38})\/([a-zA-Z0-9_.-]{1,104})\/?$/.exec(
      url.trim(),
    );
  check(match, "INVALID_GITHUB_URL");
  const repo = match[2]!.replace(/\.git$/i, "");
  check(repo.length <= 100 && !/^\.*$/.test(repo), "INVALID_GITHUB_URL");
  return match[1] + "/" + repo;
}
function safe(file: string) {
  return file
    .split("/")
    .every(
      (p) =>
        p &&
        !/[\\:*?"<>|\p{Cc}\p{Cf}]/u.test(p) &&
        !/[. ]$/.test(p) &&
        !/^(\.git|\.codex|\.agents|\.claude|con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(
          p,
        ),
    );
}
export function discover(raw: unknown): Job[] {
  const parsed = treeSchema.safeParse(raw);
  check(parsed.success, "INCOMPLETE_TREE");
  const tree = parsed.data.tree;
  const roots = tree
    .filter((t) => /(^|\/)SKILL\.md$/.test(t.path))
    .map((t) => t.path.slice(0, -8));
  check(roots.length, "NO_SKILLS");
  check(roots.length <= 50, "TOO_MANY_SKILLS");
  let total = 0,
    count = 0;
  return roots.sort().map((prefix) => {
    const files: Blob[] = [];
    const seen = new Set<string>();
    let bytes = 0;
    const job: Job = { prefix, name: clean(prefix.slice(0, -1) || "."), files };
    try {
      check(
        !roots.some((other) => other !== prefix && other.startsWith(prefix)),
        "NESTED_SKILL",
      );
      for (const entry of tree) {
        if (!entry.path.startsWith(prefix) || entry.type === "tree") continue;
        const file = entry.path.slice(prefix.length);
        const key = file.normalize("NFC").toLowerCase();
        check(
          safe(file) && file.split("/").length <= 13 && !seen.has(key),
          "INVALID_PATH",
        );
        seen.add(key);
        check(
          entry.type === "blob" &&
            ["100644", "100755"].includes(entry.mode) &&
            entry.size !== undefined,
          "UNSUPPORTED_ENTRY",
        );
        check(
          entry.size <= 1000000 &&
            (bytes += entry.size) <= 5 * 1024 ** 2 &&
            files.length < 200,
          "SIZE_LIMIT",
        );
        files.push({
          file,
          sha: entry.sha,
          size: entry.size,
          executable: entry.mode === "100755",
        });
      }
      check(
        files.some((f) => f.file === "SKILL.md"),
        "MISSING_SKILL",
      );
    } catch (e) {
      job.error = errorCode(e);
      job.files = [];
    }
    total += bytes;
    count += files.length;
    check(count <= 1000 && total <= 25 * 1024 ** 2, "REPOSITORY_LIMIT");
    return job;
  });
}
function save(home: string, b: Batch) {
  const temp = path.join(home, randomUUID() + ".tmp");
  fs.writeFileSync(temp, JSON.stringify(b), { flag: "wx", mode: 0o600 });
  fs.renameSync(temp, path.join(home, "batch.json"));
}
export function verifyBlob(content: Buffer, file: Blob) {
  const hash = createHash("sha1")
    .update("blob " + content.length + "\0")
    .update(content)
    .digest("hex");
  check(content.length === file.size && hash === file.sha, "BLOB_MISMATCH");
  check(
    !content
      .subarray(0, 50)
      .toString()
      .startsWith("version https://git-lfs.github.com/spec/"),
    "LFS_POINTER",
  );
}
// A temporary bare repository never checks out target files or runs their hooks.
async function git(
  home: string,
  args: string[],
  signal: AbortSignal,
  limit = 10000000,
) {
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    HOME: home,
    USERPROFILE: home,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
    GIT_ALLOW_PROTOCOL: "https",
    GIT_TERMINAL_PROMPT: "0",
    GIT_NO_REPLACE_OBJECTS: "1",
    GIT_CEILING_DIRECTORIES: home,
  };
  const flags = [
    "-c",
    "credential.helper=",
    "-c",
    "http.followRedirects=false",
    "-c",
    "core.hooksPath=" + path.join(home, "disabled-hooks"),
    "-c",
    "fetch.fsckObjects=true",
    "-c",
    "transfer.fsckObjects=true",
    "-c",
    "fetch.unpackLimit=1",
  ];
  try {
    const result = await promisify(execFile)("git", [...flags, ...args], {
      cwd: home,
      env,
      signal,
      windowsHide: true,
      timeout: 60000,
      maxBuffer: limit,
      encoding: "buffer",
    });
    return result.stdout;
  } catch (err) {
    throw Error(
      (err as NodeJS.ErrnoException).code === "ENOENT"
        ? "GIT_REQUIRED"
        : "PUBLIC_GIT_FAILED",
    );
  }
}
export async function begin(url: string, signal: AbortSignal) {
  const repo = repository(url);
  fs.mkdirSync(githubRoot, { recursive: true, mode: 0o700 });
  const batchId = randomUUID(),
    home = path.join(trustedPath(githubRoot), batchId);
  fs.mkdirSync(home, { mode: 0o700 });
  const cache = path.join(home, "objects.git");
  try {
    const timer = new AbortController();
    const opts = AbortSignal.any([
      signal,
      timer.signal,
      AbortSignal.timeout(85000),
    ]);
    const monitor = setInterval(() => {
      const packs = path.join(cache, "objects", "pack");
      try {
        if (
          fs
            .readdirSync(packs)
            .reduce((n, f) => n + fs.statSync(path.join(packs, f)).size, 0) >
          64 * 1024 ** 2
        )
          timer.abort();
      } catch {
        /* Git creates and renames packfiles during fetch. */
      }
    }, 150);
    try {
      await git(home, ["init", "--bare", "--template=", cache], opts);
      await git(
        home,
        [
          "-C",
          cache,
          "fetch",
          "--no-tags",
          "--no-recurse-submodules",
          "--depth=1",
          "https://github.com/" + repo + ".git",
          "HEAD",
        ],
        opts,
      );
    } finally {
      clearInterval(monitor);
    }
    const packs = path.join(cache, "objects", "pack");
    check(
      fs
        .readdirSync(packs)
        .reduce((n, f) => n + fs.statSync(path.join(packs, f)).size, 0) <=
        64 * 1024 ** 2,
      "PACK_LIMIT",
    );
    const commit = oid.parse(
      (await git(home, ["-C", cache, "rev-parse", "FETCH_HEAD^{commit}"], opts))
        .toString()
        .trim(),
    );
    const data = await git(
      home,
      ["-C", cache, "ls-tree", "-rlz", commit],
      opts,
    );
    const tree = new TextDecoder("utf-8", { fatal: true })
      .decode(data)
      .split("\0")
      .filter(Boolean)
      .map((row) => {
        const m = /^(\d+) (\w+) ([a-f0-9]{40}) +(\d+|-)\t([\s\S]+)$/.exec(row);
        check(m, "INVALID_TREE");
        return {
          mode: m[1],
          type: m[2],
          sha: m[3],
          size: m[4] === "-" ? undefined : Number(m[4]),
          path: m[5],
        };
      });
    const jobs = discover({ tree, truncated: false });
    const b = { batchId, repo, commit, jobs, expiresAt: Date.now() + 86400000 };
    save(home, b);
    return {
      batchId,
      repo,
      commit,
      total: jobs.length,
      scope: "Only discovered SKILL.md directories",
      nextAction: "skillcheck_next",
    };
  } catch (err) {
    fs.rmSync(home, { recursive: true, force: true });
    throw err;
  }
}

async function materialize(home: string, job: Job, signal: AbortSignal) {
  const dir = fs.mkdtempSync(path.join(home, "input-"));
  const opts = AbortSignal.any([signal, AbortSignal.timeout(35000)]);
  try {
    for (let i = 0; i < job.files.length; i += 6) {
      const files = job.files.slice(i, i + 6);
      const buffers = await Promise.all(
        files.map(async (f) => {
          const bytes = await git(
            home,
            [
              "-C",
              path.join(home, "objects.git"),
              "cat-file",
              "blob",
              oid.parse(f.sha),
            ],
            opts,
            1000001,
          );
          verifyBlob(bytes, f);
          return bytes;
        }),
      );
      for (const [n, file] of files.entries()) {
        const target = path.join(dir, file.file);
        check(within(dir, target), "INVALID_PATH");
        fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
        fs.writeFileSync(target, buffers[n]!, {
          flag: "wx",
          mode: file.executable ? 0o700 : 0o600,
        });
      }
    }
    return start(dir);
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}
export async function next(
  batchId: string,
  signal: AbortSignal,
  summary = false,
) {
  check(z.uuid().safeParse(batchId).success, "INVALID_BATCH");
  const home = trustedPath(path.join(githubRoot, batchId));
  const lock = path.join(home, "busy");
  fs.mkdirSync(lock);
  try {
    const b = JSON.parse(
      fs.readFileSync(path.join(home, "batch.json"), "utf8"),
    ) as Batch;
    check(b.batchId === batchId && Date.now() < b.expiresAt, "EXPIRED_BATCH");
    const info = {
      batchId,
      repo: b.repo,
      commit: b.commit,
      total: b.jobs.length,
    };
    const rows: Array<{
      name: string;
      verdict: string;
      complete: boolean;
      error?: string;
      [key: string]: unknown;
    }> = [];
    const pending = b.jobs.findIndex((j) => !j.sessionId && !j.error);
    for (const [index, job] of b.jobs.entries()) {
      if (!summary && pending >= 0 && index !== pending) continue;
      if (!summary && !job.sessionId && !job.error) {
        try {
          job.sessionId = await materialize(home, job, signal);
          save(home, b);
          const result = await resume(job.sessionId, undefined, { signal });
          return {
            ...info,
            index: index + 1,
            name: job.name,
            sessionId: job.sessionId,
            staticVerdict:
              "preliminaryVerdict" in result
                ? result.preliminaryVerdict
                : "verdict" in result
                  ? result.verdict
                  : "INCONCLUSIVE",
            nextAction: "skillcheck_next",
          };
        } catch (e) {
          job.error = errorCode(e);
          save(home, b);
          return {
            ...info,
            index: index + 1,
            name: job.name,
            error: job.error,
            nextAction: "skillcheck_next",
          };
        }
      }
      if (!job.sessionId || job.error) {
        rows.push({
          name: job.name,
          error: job.error ?? "NOT_SCANNED",
          verdict: "INCONCLUSIVE",
          complete: false,
        });
        continue;
      }
      const id = z.uuid().parse(job.sessionId);
      const state = JSON.parse(
        fs.readFileSync(path.join(store, id, "state.json"), "utf8"),
      );
      if (state.state === "CLOSED") {
        rows.push({
          name: job.name,
          error: "SESSION_CLOSED",
          verdict: "INCONCLUSIVE",
          complete: false,
        });
        continue;
      }
      check(state.source && within(home, state.source), "INVALID_BATCH_SOURCE");
      if (state.state !== "PENDING") {
        if (!summary) {
          if (state.state === "QUARANTINED") {
            await resume(id, undefined, { signal });
            return { ...info, nextAction: "skillcheck_next" };
          }
          return {
            ...info,
            name: job.name,
            sessionId: id,
            nextAction: "skillcheck_packet",
            state: "AWAITING_CODEX",
          };
        }
        rows.push({
          name: job.name,
          sessionId: id,
          staticVerdict: state.scan?.verdict,
          verdict: state.scan?.verdict === "BLOCK" ? "BLOCK" : "INCONCLUSIVE",
          complete: false,
          error: "REVIEW_PENDING",
        });
        continue;
      }
      try {
        const r = await resume(id);
        check("verdict" in r, "SESSION_CLOSED");
        const gaps = [...r.coverage.gaps, ...r.reviewGaps]
          .map((g) => g.reason)
          .concat(r.ai.gaps, r.cloudflare.gaps);
        rows.push({
          name: job.name,
          sessionId: id,
          verdict: r.verdict,
          complete: r.complete,
          files: r.coverage.totalFiles,
          read: r.ai.filesReviewed.length,
          focused: r.cloudflare.status,
          gaps: [...new Set(gaps)].slice(0, 3),
          findings: r.findings.length,
          top: r.findings
            .slice(0, 2)
            .map((f) => ({
              rule: f.ruleId,
              file: f.file,
              line: f.line,
              severity: f.severity,
            })),
        });
      } catch (e) {
        rows.push({
          name: job.name,
          error: errorCode(e),
          verdict: "INCONCLUSIVE",
          complete: false,
        });
      }
    }
    const counts = Object.fromEntries(
      ["BLOCK", "INCONCLUSIVE", "REVIEW", "NO_FINDINGS"].map((v) => [
        v,
        rows.filter((r) => r.verdict === v).length,
      ]),
    );
    return {
      ...info,
      scope: "SKILL.md directories only",
      counts,
      complete: rows.every((r) => r.complete),
      rows,
      nextAction: rows.some(
        (r) => r.error === "NOT_SCANNED" || r.error === "REVIEW_PENDING",
      )
        ? "skillcheck_next"
        : "REPORT",
    };
  } finally {
    fs.rmdirSync(lock);
  }
}
export function expireBatches() {
  if (!fs.existsSync(githubRoot)) return;
  for (const id of fs.readdirSync(trustedPath(githubRoot))) {
    if (!z.uuid().safeParse(id).success) continue;
    const home = trustedPath(path.join(githubRoot, id));
    if (fs.existsSync(path.join(home, "busy"))) continue;
    const file = path.join(home, "batch.json");
    if (
      fs.existsSync(file) &&
      JSON.parse(fs.readFileSync(file, "utf8")).expiresAt <= Date.now()
    )
      fs.rmSync(home, { recursive: true, force: true });
  }
}
