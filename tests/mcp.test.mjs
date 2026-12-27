import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { connect } from "../scripts/mcp-client.mjs";
import { decide } from "../dist/session.js";
const fixtures = path.resolve("tests/fixtures");
const dir = (name) => ({ directory: path.join(fixtures, name) });
function answer(p) {
  const { sessionId, snapshotSha256, packetId, stage, packet } = p;
  return {
    sessionId,
    snapshotSha256,
    packetId,
    stage,
    parts: packet.parts.map((x) => x.id),
    purpose: "Fixture",
    basis: "SKILL.md line 5",
    executable: "NO",
    gaps: [],
    findings: [],
  };
}
test("MCP advertises only seven tools and rejects paths outside its roots", async (t) => {
  const s = await connect([fixtures]);
  t.after(() => s.close());
  const { tools } = await s.client.listTools();
  assert.deepEqual(tools.map((x) => x.name).sort(), [
    "skillcheck_github",
    "skillcheck_import",
    "skillcheck_next",
    "skillcheck_packet",
    "skillcheck_resume",
    "skillcheck_scan",
    "skillcheck_submit",
  ]);
  for (const directory of [
    "../basic",
    path.resolve("."),
    path.resolve("tests/fixtures-extra"),
    path.resolve(".local/sessions"),
  ]) {
    await assert.rejects(s.call("scan", { directory }), /OUTSIDE_ROOT/);
  }
  await assert.rejects(
    s.call("scan", { ...dir("basic"), scannerPath: "untrusted" }),
  );
  const r = await s.call("scan", dir("review"));
  assert.equal(r.verdict, "BLOCK");
  assert.equal(r.sessionId, undefined);
});
test("MCP resumes across restarts, binds answers and protects out-of-scope sessions", async (t) => {
  const first = await connect([fixtures]);
  const initial = await first
    .call("import", dir("code"))
    .finally(() => first.close());
  const { sessionId, snapshotSha256 } = initial;
  assert.equal(initial.state, "AWAITING_CODEX");
  assert.equal(initial.packet, undefined);
  const restricted = await connect([dir("basic").directory]);
  await assert.rejects(
    restricted.call("packet", { sessionId }),
    /OUTSIDE_ROOT/,
  );
  await restricted.close();
  const s = await connect([fixtures]);
  t.after(() => s.close());
  const p = await s.call("packet", { sessionId });
  const a = answer(p);
  const slice = await s.call("packet", { sessionId, partId: "2" });
  assert.deepEqual(slice.partIds, ["1", "2"]);
  assert.equal(slice.packetId, p.packetId);
  assert.deepEqual(slice.packet.parts, [p.packet.parts[1]]);
  await assert.rejects(
    s.call("packet", { sessionId, partId: "99" }),
    /UNKNOWN_PART/,
  );
  assert.equal(p.stage, "ai");
  for (const invalid of [
    { packetId: "wrong" },
    { snapshotSha256: "wrong" },
    { parts: [] },
    { decision: "APPROVED" },
    { stage: "cloudflare" },
  ]) {
    await assert.rejects(s.call("submit", { ...a, ...invalid }));
  }
  const next = await s.call("submit", a);
  assert.equal(next.stage, "cloudflare");
  await assert.rejects(s.call("submit", a), /REVIEW_MISMATCH/);
  const focused = await s.call("packet", { sessionId });
  assert.match(focused.focus, /boundary/);
  const report = await s.call("submit", answer(focused));
  assert.equal(report.verdict, "NO_FINDINGS");
  assert.equal(report.decision, "PENDING");
  assert.deepEqual(await s.call("resume", { sessionId }), report);
  await assert.rejects(s.call("submit", answer(focused)), /WRONG_STAGE/);
  await decide(sessionId, snapshotSha256, false);
});
test("MCP text review skips focused stage and cannot hide HIGH evidence", async (t) => {
  const s = await connect([fixtures]);
  t.after(() => s.close());
  for (const sample of ["basic", "review"]) {
    const { sessionId, snapshotSha256 } = await s.call("import", dir(sample));
    const p = await s.call("packet", { sessionId });
    const r = await s.call("submit", answer(p));
    assert.equal(r.cloudflare.status, "SKIPPED_NO_CODE");
    assert.equal(r.verdict, sample === "basic" ? "NO_FINDINGS" : "BLOCK");
    await decide(sessionId, snapshotSha256, false);
  }
});

test("GitHub batch handoff resumes pending skills and fails closed on unsupported entries", async (t) => {
  const { randomUUID } = await import("node:crypto");
  const fs = await import("node:fs");
  const { githubRoot } = await import("../dist/github.js");
  const { start } = await import("../dist/session.js");
  const batchId = randomUUID();
  const home = path.join(githubRoot, batchId);
  const source = path.join(home, "input-fixture");
  fs.mkdirSync(source, { recursive: true });
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  fs.copyFileSync(
    path.join(fixtures, "basic", "SKILL.md"),
    path.join(source, "SKILL.md"),
  );
  const sessionId = start(source);
  fs.writeFileSync(
    path.join(home, "batch.json"),
    JSON.stringify({
      batchId,
      repo: "test/example",
      commit: "a".repeat(40),
      expiresAt: Date.now() + 60000,
      jobs: [
        { name: "demo", sessionId },
        { name: "unreadable", error: "UNSUPPORTED_ENTRY" },
      ],
    }),
  );
  const m = await connect([]);
  t.after(() => m.close());
  await assert.rejects(
    m.call("github", { url: "file:///tmp/demo" }),
    /INVALID_GITHUB_URL/,
  );
  assert.equal(
    (await m.call("next", { batchId, summary: true })).counts.INCONCLUSIVE,
    2,
  );
  assert.equal(
    (await m.call("next", { batchId })).nextAction,
    "skillcheck_next",
  );
  assert.equal(
    (await m.call("next", { batchId })).nextAction,
    "skillcheck_packet",
  );
  const p = await m.call("packet", { sessionId });
  const result = await m.call("submit", answer(p));
  assert.equal(result.decision, "PENDING");
  const summary = await m.call("next", { batchId });
  assert.equal(summary.nextAction, "REPORT");
  assert.equal(summary.counts.NO_FINDINGS, 1);
  assert.equal(summary.counts.INCONCLUSIVE, 1);
  assert.equal(summary.complete, false);
  await decide(sessionId, p.snapshotSha256, false);
});
