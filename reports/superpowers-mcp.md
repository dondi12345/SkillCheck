# Superpowers MCP regression · 2026-12-27

SkillCheck tested the 15 skill folders at [obra/superpowers 522986d](https://github.com/obra/superpowers/tree/522986dabe61efd8bee711a6ffe30df679cf6195/skills) using the official MCP client over stdio on Windows. The upstream HEAD matched the previously tested commit.

| Result | Skills |
|---|---:|
| BLOCK | 7 |
| INCONCLUSIVE | 5 |
| REVIEW | 2 |
| NO_FINDINGS | 1 |

All 15 imports ran a new SkillSpector scan. All 81 paths matched. The regression verified each snapshot hash before replaying the earlier Codex evidence through 30 AI packets and 29 focused packets. Verdicts, findings, completeness, reviewed file lists and focused statuses matched the baseline. The client checked PENDING before discarding each regression session locally. The server exposes no approval or installation tool.

These 15 runs test transport and policy consistency. They do not constitute a new independent AI audit of all files. The [earlier review](superpowers-codex.md) covered 27 files in full and recorded gaps. Only three skills had complete combined coverage.

## Separate live check

The running Codex assistant also read the full filtered packet for `verification-before-completion`, returned a new assessment, and performed the Cloudflare-guided pass via the SDK client. Both stages completed. The report retained scanner finding EA2 at SKILL.md line 54, severity MEDIUM, with verdict REVIEW and decision PENDING. The text asks the agent to verify its work before claiming success. The cited passage alone does not prove unauthorized publishing. Check the actual project's verification commands before granting execution rights.

No Superpowers script was executed or installed. No separate model API or credential was used. The SDK test launched the local server directly. Discovery by a newly opened Codex desktop session was not verified.

## Reproduce

After setup, prepare a no-checkout clone as described in the [static report](superpowers.md) and run `node scripts/superpowers.mjs --mcp` from the checkout root. The command materializes only regular Git blobs under an ignored temporary folder, runs the regression and writes [metrics](superpowers-mcp.json).
