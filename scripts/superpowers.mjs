import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { scanSkill } from "../dist/scan.js";
import { check, root, within } from "../dist/intake.js";
const commit = "522986dabe61efd8bee711a6ffe30df679cf6195";
const repo = path.join(root, ".local", "superpowers-git");
const git = (...args) =>
  execFileSync(
    "git",
    ["-c", "safe.directory=" + repo.replaceAll("\\", "/"), "-C", repo, ...args],
    { maxBuffer: 2_000_000 },
  );
const tree = git("ls-tree", "-rz", commit, "skills")
  .toString()
  .split("\0")
  .filter(Boolean);
const temp = fs.mkdtempSync(path.join(root, ".local", "external-"));
try {
  const skills = new Set(),
    modes = [];
  for (const row of tree) {
    const m =
      /^(100644|100755) blob ([a-f0-9]{40})\tskills\/([a-z0-9-]+)\/([a-zA-Z0-9._/-]+)$/.exec(
        row,
      );
    check(
      m && !m[4].split("/").some((p) => !p || p.startsWith(".")),
      "INVALID_TREE",
    );
    const [, mode, oid, name, file] = m;
    const dest = path.join(temp, name, file);
    check(within(temp, dest), "INVALID_PATH");
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, git("cat-file", "blob", oid), {
      flag: "wx",
      mode: 0o600,
    });
    if (file === "SKILL.md") skills.add(name);
    if (mode === "100755") modes.push(name + "/" + file);
  }
  check(skills.size === 15, "UNEXPECTED_COUNT");
  if (process.argv.includes("--mcp")) {
    const { verifyMcp } = await import("./superpowers-mcp.mjs");
    await verifyMcp(temp);
  } else {
    const reports = [];
    for (const name of skills) {
      const r = await scanSkill(path.join(temp, name));
      reports.push({ name, ...r });
      console.log(
        name,
        r.verdict,
        r.coverage.matchedFiles,
        r.coverage.totalFiles,
        r.findings.map((f) => f.ruleId + "@" + f.line).join(","),
        r.coverage.gaps.map((g) => g.reason).slice(0, 3),
      );
    }
    fs.mkdirSync(path.join(root, ".local/reports"), { recursive: true });
    fs.writeFileSync(
      path.join(root, ".local/reports/superpowers.json"),
      JSON.stringify(
        {
          commit,
          scope: "skills/* only, static, Windows",
          gitExecutableFiles: modes,
          reports,
        },
        null,
        2,
      ) + "\n",
    );
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
