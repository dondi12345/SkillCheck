import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { store } from "../dist/intake.js";
import path from "node:path";
function cli(cmd, id, status, body) {
  const r = spawnSync(
    process.execPath,
    ["dist/cli.js", cmd, id, "--format", "json"],
    {
      env: { SystemRoot: process.env.SystemRoot },
      input: body ? JSON.stringify(body) : "",
      encoding: "utf8",
    },
  );
  assert.equal(r.status, status, r.stdout + r.stderr);
  return JSON.parse(r.stdout);
}
function answer(p) {
  const { sessionId, snapshotSha256, packetId, stage } = p;
  return {
    sessionId,
    snapshotSha256,
    packetId,
    stage,
    parts: p.packet.parts.map((x) => x.id),
    purpose: "Kiểm thử",
    basis: "SKILL.md dòng 5",
    executable: "NO",
    gaps: [],
    findings: [],
  };
}
for (const fixture of ["basic", "code", "review"])
  test("CLI handoff " + fixture, () => {
    const initial = cli("import", "tests/fixtures/" + fixture, 4);
    const id = initial.sessionId;
    assert.equal(initial.packet, undefined);
    assert.equal(initial.state, "AWAITING_CODEX");
    const p = cli("packet", id, 4);
    assert.equal(p.packetId, initial.packetId);
    const a = answer(p);
    for (const bad of [
      { sessionId: "wrong" },
      { stage: "cloudflare" },
      { packetId: "bad" },
      { snapshotSha256: "wrong" },
      { parts: [] },
      { decision: "APPROVED" },
    ]) {
      assert.equal(
        cli("submit", id, 3, { ...a, ...bad }).verdict,
        "INCONCLUSIVE",
      );
      assert.equal(cli("resume", id, 4).packetId, p.packetId);
    }
    let r = cli(
      "submit",
      id,
      fixture === "code" ? 4 : fixture === "review" ? 2 : 0,
      a,
    );
    if (fixture === "code") {
      assert.equal(r.stage, "cloudflare");
      assert.notEqual(r.packetId, p.packetId);
      cli("submit", id, 3, a);
      r = cli("submit", id, 0, answer(cli("packet", id, 4)));
      assert.equal(r.cloudflare.status, "DONE");
    }
    assert.equal(r.ai.model, "codex-current-session");
    assert.equal(r.decision, "PENDING");
    assert.equal(r.state, "PENDING");
    assert.equal(r.verdict, fixture === "review" ? "BLOCK" : "NO_FINDINGS");
    cli("submit", id, 3, a);
    const file = path.join(store, id, "state.json");
    assert.equal(JSON.parse(fs.readFileSync(file)).answers, undefined);
  });
test("incomplete read never passes", () => {
  const id = cli("import", "tests/fixtures/basic", 4).sessionId;
  const a = answer(cli("packet", id, 4));
  const r = cli("submit", id, 3, {
    ...a,
    parts: [],
    gaps: ["Không đọc được toàn bộ"],
  });
  assert.equal(r.ai.status, "PARTIAL");
  assert.equal(r.nextAction, "REJECT_OR_RESCAN");
  assert.deepEqual(r.ai.filesReviewed, []);
});
test("multiple packets survive restart and reject stale data", (t) => {
  const dir = fs.mkdtempSync(".local/multi-");
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  fs.copyFileSync("tests/fixtures/basic/SKILL.md", path.join(dir, "SKILL.md"));
  for (let n = 0; n < 5; n++)
    fs.writeFileSync(path.join(dir, n + ".md"), "A plain document.");
  const id = cli("import", dir, 4).sessionId;
  const first = cli("packet", id, 4);
  const next = cli("submit", id, 4, answer(first));
  assert.notEqual(first.packetId, next.packetId);
  assert.equal(next.stage, "ai");
  cli("submit", id, 3, answer(first));
  const second = cli("packet", id, 4);
  assert.equal(second.packetId, next.packetId);
  const r = cli("submit", id, 0, answer(second));
  assert.equal(r.ai.filesReviewed.length, 6);
  assert.equal(r.ai.basis.length, 2);
});
