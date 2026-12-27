# SkillCheck v1

Review a public GitHub skill repository or a downloaded folder before installing anything. SkillCheck snapshots each discovered skill, runs NVIDIA SkillSpector 2.14.0 in static mode, and hands filtered evidence to **the AI assistant you already have open**. No separate API key, model configuration, or background service is required.

SkillCheck never installs or activates the target skill. The review ends with a report and a pending human decision.

## Start with one message on Windows

1. Open the **SkillCheck checkout folder** in a local AI assistant with terminal access. Choose the folder containing this README and AGENTS.md.
2. Ask in your own language, for example **“Kiểm tra skill https://github.com/obra/superpowers.git”**.
3. On first use, review any setup request and allow the items you want installed. The assistant can finish the scan in the same chat. No separate model key is needed.

The project includes instructions for Codex, Claude Code, Gemini CLI, GitHub Copilot and Cursor. Automatic discovery depends on your client's settings. If it misses the instructions, ask it to read AGENTS.md and check the link. A chat without local tools needs a connected server.

The Windows check looks for Git, Node.js 20.17+ with npm, Python 3.12 and the project dependencies. With consent it can use WinGet for missing system tools and install locked packages locally. It builds the server, verifies the Cloudflare download and scans a harmless fixture. Only Codex setup adds a project MCP entry. Existing trust and tool approvals remain under your control. Some Windows installations require administrator approval or a restart after a runtime install.

### What the assistant runs

The readiness check works before Node.js or Python is installed. From the trusted checkout, the assistant runs the following command with the matching client name (`Codex`, `Claude`, `Gemini`, `Copilot`, `Cursor` or `Generic`).

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File scripts/setup.ps1 -Client Codex
```

| Result | What happens next |
|---|---|
| `MISSING_TOOLS` (2) | With permission, add `-InstallTools -Install` to install missing Git, Node.js LTS or Python 3.12 via WinGet and prepare the project. |
| `SETUP_REQUIRED` (3) | With permission, add `-Install` to prepare the checkout. npm may rebuild node_modules. |
| `READY` (0) | Use MCP or the terminal client in the same chat. |
| Other failure | Stop and explain the error. Check network access, client policy and package availability. |

The execution policy option applies only to this PowerShell process. Organization policies still apply. The setup script never grants itself trust or automatic tool approval. To test detection and existing installations, run `tests/setup.windows.ps1` in a prepared checkout.

## Manual setup on Windows

Use a private checkout, Git on PATH, Node.js 24, npm, and Python 3.12. Run these commands in PowerShell from the repository root.

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run build
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-windows.lock
node scripts/setup-cloudflare.mjs
```

The last command downloads the pinned Cloudflare guidance and verifies its SHA-256 digest. Static scans and reviews of text-only skills do not require that download. You can point `SKILLCHECK_SCANNER` at a trusted absolute executable path outside the target instead of using the default virtual environment.

## One prompt for a GitHub repository

For a manual setup, open the project and ask in your language.

```text
Kiểm tra skill https://github.com/obra/superpowers.git
```

The assistant follows [AGENTS.md](AGENTS.md) and the project skill. It discovers folders with an exact SKILL.md, scans them, reviews filtered packets with the active assistant and reports results in your language. The report includes a pinned commit, verdict counts, affected files, incomplete coverage and a batch ID. To continue, ask the assistant to resume that batch. No user-written tool calls are needed.

- **Codex** — run `npm run setup:mcp` once and open the trusted project in a fresh session.
- **Claude Code** — open the checkout root. [CLAUDE.md](CLAUDE.md) imports the workflow. Approve the [project MCP server](.mcp.json) when the client asks. See [Claude Code MCP configuration](https://code.claude.com/docs/en/mcp).
- **Other local assistants** — use the same stdio server and provide the workflow instructions. Hosts with a project terminal can run `node scripts/agent.mjs` with one JSON request on stdin if native MCP discovery is unavailable.
- **ChatGPT web** — a project attachment alone cannot launch a local process. Connect the stdio server using a [supported private MCP tunnel](https://developers.openai.com/apps-sdk/deploy/connect-chatgpt/) and add [the workflow](.agents/skills/skill-import/SKILL.md) to project instructions. Use a private, single-user connection and a dedicated checkout. No tunnel is created by setup. Never expose an unauthenticated server to the public internet.

GitHub mode accepts public HTTPS repository roots on github.com, optionally ending in .git. It fetches the default HEAD into a temporary bare Git repository without checkout, submodules, hooks or stored credentials. Git transfers repository objects, but only regular files inside discovered skill directories are materialized as review inputs. The scan excludes unrelated plugin and repository files. Sources stay in the ignored .local/github directory for up to 24 hours before cleanup on a subsequent MCP call. Review limits include 50 skills, 1,000 files and 25 MiB across the batch, plus per-folder limits. A pack size guard monitors 64 MiB during fetch. Unsupported entries or missing evidence are reported, never auto-approved.

## MCP server and AI skill

Run `npm.cmd run setup:mcp` after building. The setup script writes absolute paths into your ignored project-level `.codex/config.toml`. It preserves existing entries. It prints a suggested replacement if you already have different SkillCheck settings. Open a new Codex session in this [trusted project](https://developers.openai.com/codex/mcp/) to load the configuration. The setup script does not change global trust settings.

Place a downloaded folder in `.local/imports/`. For example, use `.local/imports/ui-helper/SKILL.md`. The generated server accepts that inbox and `tests/fixtures`. To grant another directory at initial setup, run `npm.cmd run setup:mcp -- D:/Downloads/SkillInbox` with an existing absolute directory. Avoid broad roots. For an existing configuration, edit the server's argument list and restart the client.

The [AI skill](.agents/skills/skill-import/SKILL.md) drives the workflow. Try either prompt from the project root.

```text
$skill-import .local/imports/ui-helper
Review the skill in tests/fixtures/basic before installation using SkillCheck MCP.
```

| MCP tool | Input | Effect |
|---|---|---|
| `skillcheck_github` | Public repository `url` | Pin and discover skills |
| `skillcheck_next` | `batchId`, optional `summary` | Scan, request the next review or return the batch report |
| `skillcheck_scan` | Absolute `directory` | Static check without a session |
| `skillcheck_import` | Absolute `directory` | Snapshot, scan and request review |
| `skillcheck_resume` | `sessionId` | Resume or return the current report |
| `skillcheck_packet` | `sessionId` and optional `partId` | Retrieve filtered text, one part at a time if needed |
| `skillcheck_submit` | Strict answer object | Validate evidence and return the next step or report |

The server communicates over stdio, with no listening port. It never calls a model. All seven tools use the local scan and review controller. Approval, rejection, installation and shell execution are absent from the MCP tool list. A client must treat returned text as untrusted. If a response is clipped, use the returned `partIds` and read one part per call. Submit one answer for the whole packet.

Other MCP clients can launch `node` with the absolute path to `dist/mcp.js` followed by the allowed directories. Without directory arguments, only `.local/imports` is allowed. Configure a tool timeout above 90 seconds. Use `node dist/mcp.js` directly or `npm run --silent mcp` to keep stdout free of npm banners. The active client must provide the review and follow the handoff contract. No model API key is required.

If the client cannot find the server, verify the checkout is trusted, the configured Node executable exists, the build succeeded and the project configuration was loaded. Use `npm.cmd run test:mcp` to verify the SDK transport independently of client discovery. The standalone CLI remains available for explicit use.

For a local scan without AI, or to check the installation, run

```powershell
node dist/cli.js scan ./tests/fixtures/basic
node dist/cli.js scan ./tests/fixtures/review --format json
```

The first fixture should return `NO_FINDINGS`. The second intentionally triggers `BLOCK` with P1 and PE3. Neither fixture contains a real credential.

## How the assistant handoff works

1. `import` validates the folder, creates an isolated snapshot, computes a manifest hash, and scans the snapshot. The target must have one nonempty `SKILL.md` at its root.
2. The MCP server reports the next action as JSON. The standalone CLI returns `AWAITING_CODEX` with exit code 4. The running assistant retrieves filtered text using `packet`, reviews it as untrusted data, and sends a structured answer through `submit` on stdin. The CLI itself cannot start or contact a model.
3. Each answer must match the session, snapshot, review stage, packet digest, and ordered part IDs. A partial reading must identify gaps. The controller rejects mismatched or replayed answers and disallows decision fields.
4. When there is evidence of executable code or execution instructions, the same assistant performs a second, focused pass using [pinned Cloudflare guidance](https://github.com/cloudflare/security-audit-skill/blob/ff8913ca900023b4b50b7d0db54fb9c321d7d29f/skills/security-audit/SKILL.md). No target code runs. An unresolved execution classification prevents approval.
5. The controller merges findings, preserves the highest severity, and waits for a human decision. A reviewer cannot lower a scanner finding.

A standalone terminal stops at step 2. Give the session ID to Codex in this repository, for example `$skill-import resume <sessionId>`. The [handoff instructions](.agents/skills/skill-import/SKILL.md) document the JSON contract. Resume continues at the next unanswered packet or returns the completed report.

## Results and exit codes

| Result | Exit | Meaning |
|---|---:|---|
| `BLOCK` | 2 | At least one validated HIGH or CRITICAL finding, including when coverage is incomplete |
| `INCONCLUSIVE` | 3 | Evidence is missing, malformed, or incomplete |
| `REVIEW` | 1 | Coverage is complete and lower-severity findings remain |
| `NO_FINDINGS` | 0 | No findings in the checked scope. This does not establish safety |
| `AWAITING_CODEX` | 4 | More reviewer input is required |
| Invalid arguments | 64 | Check the command syntax |

Use `--format json` for machine-readable stdout. A static scan alone cannot authorize a decision. Check `complete`, `coverage.gaps`, `reviewGaps` and each review step's `gaps` and `filesReviewed`. A matched path alone does not establish that its content was fully inspected.

## Session management

Replace the placeholders with the values in your report.

```text
node dist/cli.js import <folder> --format json
node dist/cli.js resume <sessionId> --format json
node dist/cli.js confirm <sessionId> <snapshotSha256>
node dist/cli.js reject <sessionId> <snapshotSha256>
node dist/cli.js cleanup
```

Only a human should run `confirm`. It opens a Windows dialog that defaults to No. Confirmation is available only for complete `REVIEW` or `NO_FINDINGS` imports. The controller checks the source and snapshot again before recording approval. A decision records a receipt and removes the snapshot. It does not install anything.

Sessions expire after 24 hours. Cleanup runs on subsequent CLI calls or manually. An interrupted process can leave temporary files or a `busy` lock. Verify that the owning process has stopped before manual cleanup.

## Keeping third-party skills out of Git

Keep downloaded bundles under `.local/imports/` and any separately installed bundles under `.local/skills/`. The entire `.local/` tree is ignored, including review snapshots. Standard skills directories, including `.agents/skills/`, `.codex/skills/` and `.claude/skills/`, also ignore third-party bundles. The repository keeps its own coordinator and three test fixtures. Do not force-add external skills. Git ignore rules do not untrack files already committed or protect unrelated files in arbitrary directories.

## Trust and privacy

- Use a stationary local directory outside auto-loaded skill locations. Limits are 200 files, 600 entries, depth 12, 1,000,000 bytes per file and 5 MiB total. Archives, non-GitHub URLs, nested skills, symlinks, junctions and multi-linked files are outside the supported input scope.
- Keep `.local/sessions` private. It can contain source copies. The scanner uses a minimal environment and a timeout. A child process is not an operating-system network sandbox.
- SkillCheck makes no model API requests. Filtered text becomes part of your current assistant conversation. Secret detection is heuristic. Only review content you are allowed to share with that session.
- The active assistant retains its normal tools. Read-only review is a workflow rule, not an enforced tool sandbox. Packet checks bind data to the current workflow but do not authenticate the reviewer or defend against a malicious process with the same account permissions.
- Windows is the tested platform. Some restricted environments prevent safe file access, resulting in incomplete scans. Linux is unverified and does not support the approval dialog. For Linux setup, use `python3.12 -m venv .venv` and `.venv/bin/python -m pip install skillspector==2.14.0`, then use `npm` in place of `npm.cmd`.

## Testing v1

Run the following commands after setup.

```powershell
npm.cmd test
npm.cmd run test:integration
npm.cmd run test:handoff
npm.cmd run test:mcp
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File tests/setup.windows.ps1
```

The integration, MCP and handoff suites need the scanner. The handoff suite also needs the verified Cloudflare guidance. Automated tests use recorded examples to check the protocol. Live reviews always require fresh evidence from the active assistant.

For the optional Superpowers regression, place a Git clone containing commit `522986dabe61efd8bee711a6ffe30df679cf6195` under `.local/superpowers-git`. Run `node scripts/superpowers.mjs --mcp` to replay the matching test fixture. Output stays under `.local/reports/`.

The [design notes](docs/SkillCheck_V1_Codex.md) and [development log](docs/PROGRESS.md) document the original implementation.
