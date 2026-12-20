import test from "node:test";
import assert from "node:assert/strict";
import { start, resume, decide } from "../dist/session.js";
import { guidance } from "../dist/review.js";
for (const [sample, value] of [
  ["basic", "NO"],
  ["code", "YES"],
])
  test("live " + sample, async () => {
    assert.ok(
      process.env.OPENAI_API_KEY && process.env.SKILLCHECK_ALLOW_REMOTE === "1",
      "Require API key and remote opt-in",
    );
    assert.ok(guidance().length);
    const id = start("tests/fixtures/" + sample);
    const r = await resume(id);
    try {
      assert.equal(r.ai.status, "DONE", r.ai.gaps.join(","));
      assert.equal(r.executable.value, value);
      assert.equal(
        r.cloudflare.status,
        value === "NO" ? "SKIPPED_NO_CODE" : "DONE",
      );
    } finally {
      await decide(id, r.snapshotSha256, false);
    }
  });
