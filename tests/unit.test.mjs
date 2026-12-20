import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { normalize } from "../dist/scan.js";
import { verdict, merge, clean } from "../dist/policy.js";
import { review } from "../dist/review.js";
import { digest } from "../dist/intake.js";
const dir = path.resolve("tests/fixtures/basic");
const text = fs.readFileSync(path.join(dir, "SKILL.md"));
const s = {
  dir,
  hash: "abc",
  files: [{ file: "SKILL.md", bytes: text.length, sha256: digest(text) }],
};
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
    { path: "SKILL.md", size_bytes: text.length, executable: false },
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
const ok = normalize(raw, s);
const high = {
  id: "P1",
  severity: "HIGH",
  category: "Prompt Injection",
  location: { file: "SKILL.md", start_line: 1 },
};
test("policy and evidence", () => {
  assert.equal(ok.verdict, "NO_FINDINGS");
  assert.equal(verdict([{ severity: "LOW" }], true), "REVIEW");
  assert.equal(verdict([{ severity: "CRITICAL" }], false), "BLOCK");
  const r = normalize(
    { ...raw, issues: [high, { ...high, severity: "NEW" }] },
    s,
  );
  assert.equal(r.verdict, "BLOCK");
  assert.equal(r.complete, false);
  assert.deepEqual(
    merge([
      ...r.findings,
      { ...r.findings[0], sources: ["ai"], severity: "LOW" },
    ])[0].sources,
    ["skillspector", "ai"],
  );
  assert.doesNotMatch(clean("token=abcd\x1b[1m"), /abcd|\x1b/);
});
for (const [name, patch] of Object.entries({
  missing: { issues: undefined },
  invalid: { issues: [{}] },
  suppressed: { suppressed_count: 1 },
  partial: { analysis_completeness: {} },
  duplicate: { components: [...raw.components, ...raw.components] },
  empty: { components: [] },
  failed: { execution_successful: false },
  unknown: { issues: [{ ...high, severity: "X" }] },
})) {
  test(name, () =>
    assert.equal(normalize({ ...raw, ...patch }, s).verdict, "INCONCLUSIVE"),
  );
}
const response = (p) => ({
  sessionId: p.sessionId,
  snapshotSha256: p.snapshotSha256,
  parts: p.parts.map((x) => x.id),
  purpose: "test",
  basis: "SKILL.md 1",
  executable: "NO",
  gaps: [],
  findings: [],
});
for (const mode of [
  "NO",
  "YES",
  "UNKNOWN",
  "wrong id",
  "wrong hash",
  "missing parts",
  "high",
  "missing cloudflare",
  "inject decision",
]) {
  test("review " + mode, async () => {
    const calls = [];
    const r = await review("session", s, ok, async (p) => {
      calls.push(p.stage);
      const reply = response(p);
      if (mode === "YES" || mode === "UNKNOWN") reply.executable = mode;
      if (mode === "wrong id") reply.sessionId = "other";
      if (mode === "wrong hash") reply.snapshotSha256 = "other";
      if (mode === "missing parts") reply.parts = [];
      if (mode === "inject decision") reply.decision = "APPROVED";
      if (mode === "high")
        reply.findings = [
          {
            file: "SKILL.md",
            line: 1,
            severity: "HIGH",
            reason: "test",
            category: "test",
            action: "test",
          },
        ];
      if (mode === "missing cloudflare") {
        reply.executable = "YES";
        if (p.stage === "cloudflare") throw Error("FAILED");
      }
      return reply;
    });
    assert.equal(
      r.verdict,
      mode === "high"
        ? "BLOCK"
        : ["YES", "NO"].includes(mode)
          ? "NO_FINDINGS"
          : "INCONCLUSIVE",
    );
    assert.deepEqual(
      calls,
      ["YES", "missing cloudflare"].includes(mode)
        ? ["ai", "cloudflare"]
        : ["ai"],
    );
    if (mode === "NO") assert.equal(r.cloudflare.status, "SKIPPED_NO_CODE");
  });
}
test("missing key, no remote opt-in", async () => {
  delete process.env.SKILLCHECK_ALLOW_REMOTE;
  const result = await review("session", s, ok);
  assert.equal(result.verdict, "INCONCLUSIVE");
  assert.deepEqual(result.ai.gaps, ["REMOTE_DISABLED"]);
});
test("embedded command, opaque, secret and size budget", async (t) => {
  const folder = fs.mkdtempSync("test-local-");
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  for (const [body, value] of [
    ["#!/bin/sh\necho hello", "YES"],
    ["Run python hello.py", "YES"],
    ["token=FAKE_SECRET", "UNKNOWN"],
    ["a ".repeat(110000), "UNKNOWN"],
    ["\0", "UNKNOWN"],
  ]) {
    fs.writeFileSync(path.join(folder, "SKILL.md"), body);
    const result = await review(
      "session",
      {
        ...s,
        dir: folder,
        files: [{ file: "SKILL.md", sha256: digest(body) }],
      },
      ok,
      async (p) => {
        assert.doesNotMatch(JSON.stringify(p), /FAKE_SECRET/);
        return response(p);
      },
    );
    assert.equal(result.executable.value, value);
  }
});
test("Responses API boundary with fake transport", async (t) => {
  const original = process.env.OPENAI_API_KEY,
    allow = process.env.SKILLCHECK_ALLOW_REMOTE;
  process.env.OPENAI_API_KEY = "fixture-only";
  process.env.SKILLCHECK_ALLOW_REMOTE = "1";
  t.after(() => {
    for (const [k, v] of [
      ["OPENAI_API_KEY", original],
      ["SKILLCHECK_ALLOW_REMOTE", allow],
    ]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    const body = JSON.parse(opts.body);
    assert.deepEqual(body.tools, []);
    assert.equal(body.tool_choice, "none");
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    return Response.json({
      status: "completed",
      output: [
        {
          type: "message",
          content: [
            {
              type: "output_text",
              text: JSON.stringify(response(JSON.parse(body.input))),
            },
          ],
        },
      ],
    });
  });
  assert.equal((await review("foo", s, ok)).verdict, "NO_FINDINGS");
});
