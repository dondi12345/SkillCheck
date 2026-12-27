// Regression only. Replay recorded evidence after checking the exact snapshot.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { connect } from "./mcp-client.mjs";
import { root } from "../dist/intake.js";
import { decide } from "../dist/session.js";
const baseline = JSON.parse(
  fs.readFileSync(path.join(root, "tests/fixtures/superpowers-codex.json"), "utf8"),
);
export async function verifyMcp(dir) {
  const mcp = await connect([dir]);
  const rows = [];
  try {
    for (const prior of baseline.reports) {
      const directory = path.join(dir, prior.name);
      let result = await mcp.call("import", { directory });
      assert.equal(result.snapshotSha256, prior.snapshotSha256);
      const { sessionId, snapshotSha256 } = result;
      const counts = { ai: 0, cloudflare: 0 };
      while (result.state === "AWAITING_CODEX") {
        const { packet, packetId, stage } = await mcp.call("packet", {
          sessionId,
        });
        assert.equal(packetId, result.packetId);
        const step = prior[stage],
          index = counts[stage]++;
        assert.ok(index < step.basis.length);
        const parts = packet.parts
          .filter((p) =>
            step.ranges.some(
              (r) =>
                r.id === p.id &&
                r.file === p.file &&
                r.startLine === p.startLine,
            ),
          )
          .map((p) => p.id);
        const findings = step.findings
          .filter((f) =>
            packet.parts.some(
              (p) =>
                p.file === f.file &&
                f.line >= p.startLine &&
                f.line < p.startLine + p.text.split("\n").length,
            ),
          )
          .map(({ ruleId, sources, ...f }) => f);
        result = await mcp.call("submit", {
          sessionId,
          snapshotSha256,
          packetId,
          stage,
          parts,
          findings,
          purpose: step.purpose,
          basis: step.basis[index],
          executable: step.signals[index],
          gaps:
            parts.length === packet.parts.length
              ? []
              : ["Incomplete reading in recorded review"],
        });
      }
      assert.equal(result.state, "PENDING");
      assert.equal(result.decision, "PENDING");
      assert.equal(result.verdict, prior.verdict);
      assert.equal(result.complete, prior.complete);
      assert.deepEqual(result.findings, prior.findings);
      assert.deepEqual(result.ai.filesReviewed, prior.ai.filesReviewed);
      assert.equal(result.cloudflare.status, prior.cloudflare.status);
      rows.push({
        name: prior.name,
        files: result.coverage.totalFiles,
        matched: result.coverage.matchedFiles,
        verdict: result.verdict,
        complete: result.complete,
        packets: counts,
      });
      console.log(prior.name, result.verdict, counts);
      // Discard only this synthetic regression session outside the server.
      await decide(sessionId, snapshotSha256, false);
    }
    assert.equal(rows.length, 15);
    fs.mkdirSync(path.join(root, ".local/reports"), { recursive: true });
    fs.writeFileSync(
      path.join(root, ".local/reports/superpowers-mcp.json"),
      JSON.stringify(
        {
          commit: baseline.commit,
          method:
            "Fresh static scans over MCP stdio with replay of matching recorded Codex evidence. No new independent AI audit.",
          rows,
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    await mcp.close();
  }
}
