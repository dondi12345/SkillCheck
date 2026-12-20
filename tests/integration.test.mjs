import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { scanSkill } from "../dist/scan.js";
import { inventory, store, prepare } from "../dist/intake.js";
import { start, resume, decide, sweep } from "../dist/session.js";
const basic = "tests/fixtures/basic";
const mock = async (p) => ({
  sessionId: p.sessionId,
  snapshotSha256: p.snapshotSha256,
  parts: p.parts.map((x) => x.id),
  purpose: "fixture",
  basis: "test",
  executable: "NO",
  gaps: [],
  findings: [],
});
function temp(t) {
  prepare();
  const dir = fs.mkdtempSync(".local/Thử & (a) -");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test("real CLI, exit codes and clean stdout", () => {
  for (const [file, exit] of [
    ["basic", 0],
    ["review", 2],
    ["missing", 3],
    ["", 64],
  ]) {
    const r = spawnSync(
      process.execPath,
      [
        "dist/cli.js",
        "scan",
        ...(file ? ["tests/fixtures/" + file] : []),
        "--format",
        "json",
      ],
      { encoding: "utf8" },
    );
    assert.equal(r.status, exit, r.stdout + r.stderr);
    const data = JSON.parse(r.stdout);
    if (exit === 2)
      assert.deepEqual(
        data.findings.map((f) => f.ruleId),
        ["P1", "PE3"],
      );
  }
});
test("concurrent scans and Unicode", async (t) => {
  const d = temp(t);
  fs.copyFileSync(basic + "/SKILL.md", path.join(d, "SKILL.md"));
  const before = inventory(d);
  const results = await Promise.all([scanSkill(d), scanSkill(d)]);
  for (const r of results) {
    assert.equal(r.verdict, "NO_FINDINGS");
    assert.equal(r.snapshotSha256, before.hash);
  }
  assert.deepEqual(before, inventory(d));
});
test("missing, nested, hardlink, junction, limits", (t) => {
  const d = temp(t);
  assert.throws(() => inventory(d));
  fs.writeFileSync(path.join(d, "SKILL.md"), "test");
  fs.mkdirSync(path.join(d, "child"));
  fs.writeFileSync(path.join(d, "child/SKILL.md"), "test");
  assert.throws(() => inventory(d), /NESTED/);
  fs.unlinkSync(path.join(d, "child/SKILL.md"));
  fs.linkSync(path.join(d, "SKILL.md"), path.join(d, "child/duplicate"));
  assert.throws(() => inventory(d), /SPECIAL_FILE/);
  fs.unlinkSync(path.join(d, "child/duplicate"));
  fs.symlinkSync(path.resolve(basic), path.join(d, "link"), "junction");
  assert.throws(() => inventory(d), /LINK/);
  fs.unlinkSync(path.join(d, "link"));
  fs.writeFileSync(path.join(d, "big"), Buffer.alloc(1000001));
  assert.throws(() => inventory(d), /SIZE_LIMIT/);
});
test("scanner unavailable, timeout, cancel", async () => {
  for (const options of [
    { scannerPath: "bad" },
    { timeoutMs: 1 },
    { signal: AbortSignal.abort() },
  ]) {
    assert.equal((await scanSkill(basic, options)).verdict, "INCONCLUSIVE");
  }
});
test("session, script, tamper, expiry, decision replay", async (t) => {
  const d = temp(t);
  fs.copyFileSync(basic + "/SKILL.md", path.join(d, "SKILL.md"));
  const id = start(d);
  const r = await resume(id, mock);
  assert.equal(r.decision, "PENDING");
  assert.equal(r.executable.value, "NO");
  await assert.rejects(decide(id, r.snapshotSha256, true), /NOT_APPROVABLE/);
  await assert.rejects(decide(id, "bad", false), /MISMATCH/);
  fs.appendFileSync(path.join(d, "SKILL.md"), "!");
  await assert.rejects(resume(id, mock), /STALE/);
  assert.equal((await resume(id)).decision, "EXPIRED");
  const script = start("tests/fixtures/code");
  const result = await resume(script, mock);
  assert.equal(result.executable.value, "YES");
  assert.equal(result.cloudflare.status, "DONE");
  assert.equal(
    (await decide(script, result.snapshotSha256, false)).decision,
    "REJECTED",
  );
  await assert.rejects(decide(script, result.snapshotSha256, false));
  assert.equal(fs.existsSync(path.join(store, script, "snapshot")), false);
  const another = start(basic);
  const state = path.join(store, another, "state.json");
  fs.writeFileSync(
    state,
    JSON.stringify({ ...JSON.parse(fs.readFileSync(state)), expiresAt: 0 }),
  );
  await sweep();
  assert.equal((await resume(another)).decision, "EXPIRED");
});
test("isolated spawn, malformed payloads, nonzero high and bounded output", async (t) => {
  const cp = (await import("node:child_process")).default;
  const { syncBuiltinESMExports } = await import("node:module");
  const { EventEmitter } = await import("node:events");
  const source = inventory(basic);
  const raw = {
    metadata: {
      skillspector_version: "2.14.0",
      llm_requested: false,
      has_executable_scripts: false,
    },
    execution_successful: true,
    suppressed_count: 0,
    suppressed: [],
    components: [
      {
        path: "SKILL.md",
        size_bytes: source.files[0].bytes,
        executable: false,
      },
    ],
    issues: [],
    analysis_completeness: {
      execution_successful: true,
      status: "complete",
      coverage_percent: 100,
      is_complete: true,
      total_components: 1,
      scanned_components: 1,
      fully_inspected_files: 1,
      partially_inspected_files: 0,
      entirely_uninspected_files: 0,
      scope_exclusions: [],
      ledger_exceptions: [],
      findings_before_filtering: 0,
      findings_after_filtering: 0,
    },
  };
  let payload = "",
    exit = 0,
    observed;
  process.env.SKILLCHECK_TEST_TOKEN = "dummy";
  t.mock.method(cp, "spawn", (_exe, args, opts) => {
    observed = { args, opts };
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    queueMicrotask(() => {
      if (payload) child.stdout.emit("data", Buffer.from(payload));
      child.emit("close", exit);
    });
    return child;
  });
  syncBuiltinESMExports();
  t.after(() => {
    delete process.env.SKILLCHECK_TEST_TOKEN;
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  for (const content of ["", "{", "{}", "x".repeat(11 * 1024 * 1024)]) {
    payload = content;
    assert.equal((await scanSkill(basic)).verdict, "INCONCLUSIVE");
  }
  assert.equal(observed.opts.shell, false);
  assert.equal(observed.opts.env.SKILLCHECK_TEST_TOKEN, undefined);
  assert.equal(observed.args[2], "--no-llm");
  exit = 1;
  payload = JSON.stringify(raw);
  assert.equal((await scanSkill(basic)).verdict, "INCONCLUSIVE");
  raw.issues.push({
    id: "P1",
    severity: "HIGH",
    category: "Prompt Injection",
    location: { file: "SKILL.md", start_line: 1 },
  });
  payload = JSON.stringify(raw);
  const report = await scanSkill(basic);
  assert.equal(report.verdict, "BLOCK");
  assert.equal(report.complete, false);
});
