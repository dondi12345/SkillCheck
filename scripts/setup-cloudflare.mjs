import fs from "node:fs";
import path from "node:path";
import { check, digest, root } from "../dist/intake.js";
import { commit, guidance } from "../dist/review.js";
const url =
  "https://raw.githubusercontent.com/cloudflare/security-audit-skill/" +
  commit +
  "/skills/security-audit/SKILL.md";
const response = await fetch(url, {
  redirect: "error",
  signal: AbortSignal.timeout(30000),
});
check(response.ok, "DOWNLOAD_FAILED");
const content = await response.text();
check(
  digest(content) ===
    "aaa50f472a339eb6ee810d9f7e6fb695f93c0c33bb426b816e2de62dc1445165",
  "CHECKSUM_MISMATCH",
);
fs.mkdirSync(path.join(root, ".local"), { recursive: true });
fs.writeFileSync(path.join(root, ".local/cloudflare.md"), content);
check(guidance().length > 0, "MISSING_GUIDANCE");
console.log("Cloudflare focused guidance", commit);
