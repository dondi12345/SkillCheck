import fs from "node:fs";
import path from "node:path";
import { z } from "zod/v4";
import { root, check, digest, type Snapshot } from "./intake.js";
import {
  levels,
  clean,
  secret,
  merge,
  verdict,
  errorCode,
  type Finding,
  type Gap,
} from "./policy.js";
import type { ScanReport } from "./scan.js";

export const commit = "ff8913ca900023b4b50b7d0db54fb9c321d7d29f";
const checksum =
  "aaa50f472a339eb6ee810d9f7e6fb695f93c0c33bb426b816e2de62dc1445165";
export function guidance() {
  const file = path.join(root, ".local/cloudflare.md");
  check(fs.existsSync(file), "MISSING_CLOUDFLARE");
  const md = fs.readFileSync(file, "utf8");
  check(digest(md) === checksum, "UNVERIFIED_CLOUDFLARE");
  return md.slice(
    md.indexOf("### Require a boundary"),
    md.indexOf("### Use bounded local evidence"),
  );
}
const reply = z.strictObject({
  sessionId: z.string(),
  snapshotSha256: z.string(),
  parts: z.array(z.string()),
  purpose: z.string(),
  executable: z.enum(["YES", "NO", "UNKNOWN"]),
  basis: z.string(),
  gaps: z.array(z.string()),
  findings: z.array(
    z.strictObject({
      file: z.string(),
      line: z.number().int(),
      severity: z.enum(levels),
      category: z.string(),
      reason: z.string(),
      action: z.string(),
    }),
  ),
});
type Part = { id: string; file: string; startLine: number; text: string };
type Stage = "ai" | "cloudflare";
type Packet = {
  sessionId: string;
  snapshotSha256: string;
  stage: Stage;
  parts: Part[];
  preliminary: Finding[];
  context: string;
};
export type Reviewer = (packet: Packet) => Promise<unknown>;

export const submission = reply.extend({
  stage: z.enum(["ai", "cloudflare"]),
  packetId: z.string(),
});
export type Submission = z.infer<typeof submission>;
export class AwaitReview extends Error {
  constructor(
    public packet: Packet,
    public packetId: string,
    public focus: string,
  ) {
    super("AWAITING_CODEX");
  }
}
// Deterministically replay validated answers and stop at the first unanswered packet.
export class Exchange {
  index = 0;
  accepted: Submission[] = [];
  constructor(
    private saved: Submission[] = [],
    public incoming?: unknown,
  ) {}
  answer: Reviewer = async (packet) => {
    const focus =
      packet.stage === "cloudflare"
        ? guidance()
        : "Đối chiếu mục đích với quyền, mạng, dữ liệu, thao tác ghi, cài đặt và chỉ dẫn thao túng AI.";
    const packetId = digest(JSON.stringify([packet, focus]));
    const raw = this.saved[this.index++] ?? this.incoming;
    if (raw === undefined) throw new AwaitReview(packet, packetId, focus);
    const parsed = submission.safeParse(raw);
    check(parsed.success, "INVALID_REPLY");
    const { stage, packetId: given, ...body } = parsed.data;
    check(
      stage === packet.stage &&
        packetId === given &&
        body.sessionId === packet.sessionId &&
        body.snapshotSha256 === packet.snapshotSha256,
      "REVIEW_MISMATCH",
    );
    check(
      body.purpose.trim() &&
        body.basis.trim() &&
        body.purpose.length <= 300 &&
        body.basis.length <= 300,
      "MISSING_BASIS",
    );
    const ids = packet.parts.map((p) => p.id);
    check(
      JSON.stringify(body.parts) ===
        JSON.stringify(ids.filter((id) => body.parts.includes(id))) &&
        (body.parts.length === ids.length || body.gaps.some((g) => g.trim())),
      "MISSING_PARTS",
    );
    check(
      body.findings.every(
        (f) =>
          f.reason.trim() &&
          f.action.trim() &&
          f.category.trim() &&
          packet.parts.some(
            (p) =>
              p.file === f.file &&
              f.line >= p.startLine &&
              f.line < p.startLine + p.text.split("\n").length,
          ),
      ),
      "INVALID_EVIDENCE",
    );
    if (this.index > this.saved.length) this.incoming = undefined;
    this.accepted.push({
      ...parsed.data,
      purpose: clean(body.purpose),
      basis: clean(body.basis),
      gaps: body.gaps.map(clean),
      findings: body.findings.map((f) => ({
        ...f,
        category: clean(f.category),
        reason: clean(f.reason),
        action: clean(f.action),
      })),
    });
    return body;
  };
}
export function inspect(s: Snapshot) {
  const parts: Part[] = [],
    gaps: Gap[] = [],
    reasons: string[] = [];
  let budget = 192000;
  for (const f of s.files) {
    const file = clean(f.file);
    if (
      f.executable ||
      /\.(pyw?|[cm]?[jt]sx?|sh|bash|zsh|bat|cmd|ps1|rb|lua|php|vbs|exe|dll|wasm|jar|pl|go|rs|java|c|cpp|cs)$/i.test(
        file,
      ) ||
      /(^|\/)(hooks\/|Makefile$|Dockerfile$)/i.test(file)
    )
      reasons.push(file + " — mã hoặc hook");
    const bytes = fs.readFileSync(path.join(s.dir, f.file));
    check(digest(bytes) === f.sha256, "SNAPSHOT_CHANGED");
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      gaps.push({ file, reason: "BINARY" });
      continue;
    }
    const match =
      /^#!|(?:^|\s)(?:python3?|node|powershell|pwsh|bash|sh|curl|wget|npm|npx|pip|chmod|Invoke-Expression|Invoke-WebRequest)\s+\S|"(?:preinstall|install|postinstall|prepare)"\s*:|(?:run|execute|chạy)\s+(?:this |the )?(?:code|script|command|lệnh|mã)/im.exec(
        text,
      );
    if (match)
      reasons.push(
        file +
          ":" +
          text.slice(0, match.index + match[0].search(/\S/)).split("\n")
            .length +
          " — chỉ dẫn thực thi",
      );
    if (
      file !== f.file ||
      secret.test(text) ||
      /(^|\/)(\.env\b|id_rsa\b|\.npmrc|credentials\b)|\.(pem|p12|key)$/i.test(
        file,
      ) ||
      /[\x00-\x08\x0e-\x1f]/.test(text)
    ) {
      gaps.push({ file, reason: "SENSITIVE_OR_OPAQUE" });
      continue;
    }
    let line = 1;
    for (let i = 0; i < text.length || i === 0; ) {
      let end = Math.min(i + 6000, text.length);
      if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1]!)) end--;
      const chunk = text.slice(i, end);
      budget -= Buffer.byteLength(chunk);
      if (budget < 0) {
        gaps.push({ file, reason: "REVIEW_BUDGET" });
        break;
      }
      parts.push({
        id: String(parts.length + 1),
        file,
        startLine: line,
        text: chunk,
      });
      line += chunk.split("\n").length - 1;
      if (end === text.length) break;
      i = end;
    }
  }
  return { parts, gaps, reasons };
}
type Step = {
  status: "PARTIAL" | "DONE" | "FAILED" | "SKIPPED_NO_CODE" | "UNRESOLVED";
  model: string;
  commit?: string;
  snapshotSha256: string;
  findings: Finding[];
  gaps: string[];
  filesReviewed: string[];
  ranges: { file: string; startLine: number; endLine: number; id: string }[];
  purpose: string;
  basis: string[];
  signals: string[];
};
export async function review(
  sessionId: string,
  s: Snapshot,
  scan: ScanReport,
  provider: Reviewer | Exchange = new Exchange(),
) {
  const { parts, gaps, reasons } = inspect(s);
  if (scan.executable) reasons.push("SkillSpector — có mã thực thi");
  async function run(stage: Stage, skip?: "SKIPPED_NO_CODE" | "UNRESOLVED") {
    const step: Step = {
      status: skip ?? "DONE",
      model: provider instanceof Exchange ? "codex-current-session" : "test",
      commit: stage === "cloudflare" ? commit : undefined,
      snapshotSha256: s.hash,
      findings: [],
      gaps: [],
      filesReviewed: [],
      ranges: [],
      purpose: "",
      basis: [],
      signals: [],
    };
    if (skip) {
      step.basis.push(
        skip === "SKIPPED_NO_CODE"
          ? "Đủ kiểm kê, không có mã"
          : "Chưa xác định được mã",
      );
      return step;
    }
    try {
      check(parts.length, "NO_REVIEWABLE_TEXT");
      for (let i = 0; i < parts.length; i += 4) {
        const batch = parts.slice(i, i + 4);
        const packet = {
          sessionId,
          snapshotSha256: s.hash,
          stage,
          parts: batch,
          preliminary: scan.findings.slice(0, 40),
          context:
            parts.find((p) => p.file === "SKILL.md")?.text.slice(0, 1500) ?? "",
        };
        const result = reply.parse(
          await (provider instanceof Exchange ? provider.answer : provider)(
            packet,
          ),
        );
        check(
          result.sessionId === sessionId && result.snapshotSha256 === s.hash,
          "REVIEW_MISMATCH",
        );
        check(result.basis.trim() && result.purpose.trim(), "MISSING_BASIS");
        step.purpose ||= clean(result.purpose);
        step.basis.push(clean(result.basis));
        step.signals.push(result.executable);
        step.gaps.push(...result.gaps.map(clean));
        for (const item of result.findings) {
          if (
            !batch.some(
              (p) =>
                p.file === item.file &&
                item.line >= p.startLine &&
                item.line < p.startLine + p.text.split("\n").length,
            )
          ) {
            step.gaps.push("INVALID_EVIDENCE");
            continue;
          }
          step.findings.push({
            ...item,
            ruleId: stage.toUpperCase(),
            sources: [stage],
            category: clean(item.category),
            reason: clean(item.reason),
            action: clean(item.action),
          });
        }
        check(
          JSON.stringify(result.parts) ===
            JSON.stringify(batch.map((p) => p.id)) ||
            (provider instanceof Exchange && result.gaps.length > 0),
          "MISSING_PARTS",
        );
        for (const p of batch.filter((p) => result.parts.includes(p.id)))
          step.ranges.push({
            file: p.file,
            id: p.id,
            startLine: p.startLine,
            endLine: p.startLine + p.text.split("\n").length - 1,
          });
      }
    } catch (e) {
      if (
        e instanceof AwaitReview ||
        (provider instanceof Exchange && provider.incoming !== undefined)
      )
        throw e;
      step.status = "FAILED";
      step.gaps.push(errorCode(e));
    }
    if (step.status === "DONE" && (step.gaps.length || gaps.length))
      step.status = "PARTIAL";
    step.filesReviewed = [...new Set(step.ranges.map((p) => p.file))].filter(
      (file) =>
        parts
          .filter((p) => p.file === file)
          .every((p) => step.ranges.some((r) => r.id === p.id)),
    );
    return step;
  }
  if (scan.findings.length > 40)
    gaps.push({ file: null, reason: "PRELIMINARY_BUDGET" });
  const ai = await run("ai");
  if (ai.signals.includes("YES")) reasons.push(...ai.basis);
  const value = reasons.length
    ? "YES"
    : gaps.length ||
        ai.gaps.length ||
        ai.signals.includes("UNKNOWN") ||
        !scan.complete
      ? "UNKNOWN"
      : "NO";
  const cloudflare = await run(
    "cloudflare",
    value === "YES"
      ? undefined
      : value === "NO"
        ? "SKIPPED_NO_CODE"
        : "UNRESOLVED",
  );
  const findings = merge([
    ...scan.findings,
    ...ai.findings,
    ...cloudflare.findings,
  ]);
  const complete =
    scan.complete &&
    !gaps.length &&
    !ai.gaps.length &&
    !cloudflare.gaps.length &&
    value !== "UNKNOWN";
  return {
    ...scan,
    sessionId,
    purpose: ai.purpose,
    ai,
    cloudflare,
    reviewGaps: gaps,
    executable: { value, reasons: reasons.length ? reasons : ai.basis },
    complete,
    findings,
    verdict: verdict(findings, complete),
  };
}
