import fs from "node:fs";
import path from "node:path";
import { root, check, trustedPath } from "../dist/intake.js";
const config = path.join(root, ".codex", "config.toml");
const inbox = path.join(root, ".local", "imports");
fs.mkdirSync(inbox, { recursive: true, mode: 0o700 });
fs.mkdirSync(path.dirname(config), { recursive: true, mode: 0o700 });
trustedPath(path.dirname(config));
const roots = [
  inbox,
  path.join(root, "tests", "fixtures"),
  ...process.argv.slice(2),
].map((p) => {
  check(
    path.isAbsolute(p) &&
      fs.statSync(p).isDirectory() &&
      path.resolve(p) !== path.dirname(path.resolve(p)),
    "INVALID_ROOT",
  );
  return trustedPath(p);
});
const args = [path.join(root, "dist", "mcp.js"), ...new Set(roots)];
const block = [
  "[mcp_servers.skillcheck]",
  "command = " + JSON.stringify(process.execPath),
  "args = " + JSON.stringify(args),
  "tool_timeout_sec = 150",
  "startup_timeout_sec = 30",
  "",
].join("\n");
if (fs.existsSync(config)) {
  check(
    fs.lstatSync(config).isFile() && fs.statSync(config).nlink === 1,
    "INVALID_CONFIG",
  );
  const existing = fs.readFileSync(config, "utf8");
  if (existing.includes(block)) {
    console.log("SkillCheck MCP already configured.");
    process.exitCode = 0;
  } else if (existing.includes("mcp_servers.skillcheck")) {
    console.error(
      "Existing SkillCheck settings preserved. Merge manually:\n" + block,
    );
    process.exitCode = 1;
  } else fs.appendFileSync(config, "\n" + block);
} else fs.writeFileSync(config, block, { flag: "wx", mode: 0o600 });
console.log("Project MCP configuration:", config);
