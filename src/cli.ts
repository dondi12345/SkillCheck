import { scanSkill, normalize } from "./scan.js";
import { start, resume, decide, sweep } from "./session.js";
import { errorCode, exits, type Finding } from "./policy.js";
import { check } from "./intake.js";

const args = process.argv.slice(2);
const fmt = args.indexOf("--format");
const format = fmt < 0 ? "text" : args.splice(fmt, 2)[1];
const [cmd, target, hash] = args;
const usage =
  "skillcheck scan|import <dir> hoặc resume|packet|submit <id> hoặc confirm|reject <id> <sha256> hoặc cleanup [--format text|json]";
function display(r: any) {
  if (format === "json") {
    console.log(JSON.stringify(r));
    return;
  }
  if (r.state === "AWAITING_CODEX" && !r.packet) {
    console.log(
      "Chờ Codex review",
      r.stage,
      "· phiên",
      r.sessionId,
      "· sơ bộ",
      r.preliminaryVerdict,
    );
    console.log(
      "Mở phiên Codex tại dự án và yêu cầu $skill-import tiếp tục phiên",
      r.sessionId,
    );
    return;
  }
  if (!r.verdict) {
    console.log(JSON.stringify(r, null, 2));
    return;
  }
  console.log(
    r.verdict,
    "·",
    r.complete ? "Đủ phạm vi" : "Thiếu bằng chứng",
    "· SkillSpector",
    r.engine.version ?? "?",
  );
  console.log(
    "SHA-256",
    r.snapshotSha256 ?? "—",
    "· Khớp",
    r.coverage.matchedFiles,
    "/",
    r.coverage.totalFiles ?? "?",
    "file",
  );
  if (r.sessionId) {
    console.log(
      "Phiên",
      r.sessionId,
      r.decision,
      "· Hết hạn",
      new Date(r.expiresAt).toISOString(),
    );
    console.log(
      "Mục đích",
      r.purpose || "chưa rõ",
      "· AI",
      r.ai.status,
      r.ai.model,
      "· Cloudflare",
      r.cloudflare.status,
    );
    console.log("Mã thực thi", r.executable.value, ...r.executable.reasons);
  }
  for (const f of r.findings as Finding[])
    console.log(
      f.severity,
      f.ruleId,
      f.sources.join("+"),
      f.file ?? "?",
      f.line ?? "",
      f.reason,
      "→",
      f.action,
    );
  for (const g of [...r.coverage.gaps, ...(r.reviewGaps ?? [])])
    console.log("Thiếu", g.file ?? "", g.reason);
  for (const g of [...(r.ai?.gaps ?? []), ...(r.cloudflare?.gaps ?? [])])
    console.log("Review", g);
  console.log(
    r.nextAction === "CONFIRM_OR_REJECT"
      ? "Chờ xác nhận hoặc từ chối."
      : r.sessionId
        ? "Từ chối hoặc xử lý rồi quét lại."
        : "Chỉ quét tĩnh. Dùng import để đánh giá đầy đủ.",
  );
}
try {
  const count = (
    {
      scan: 2,
      import: 2,
      resume: 2,
      packet: 2,
      submit: 2,
      cleanup: 1,
      confirm: 3,
      reject: 3,
    } as Record<string, number>
  )[cmd ?? ""];
  check(
    count === args.length &&
      args.every((a) => !!a && !a.startsWith("--")) &&
      (format === "text" || format === "json"),
    "USAGE",
  );
  const expired = await sweep();
  async function input() {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      size += chunk.length;
      check(size <= 65536, "REPLY_TOO_LARGE");
      chunks.push(chunk);
    }
    try {
      return JSON.parse(
        Buffer.concat(chunks)
          .toString("utf8")
          .replace(/^\uFEFF/, ""),
      );
    } catch {
      throw Error("INVALID_JSON");
    }
  }
  const result =
    cmd === "scan"
      ? await scanSkill(target!)
      : cmd === "import"
        ? await resume(start(target!))
        : cmd === "packet"
          ? await resume(target!, undefined, { packet: true })
          : cmd === "submit"
            ? await resume(target!, undefined, { submit: await input() })
            : cmd === "resume"
              ? await resume(target!)
              : cmd === "cleanup"
                ? { expired }
                : await decide(target!, hash!, cmd === "confirm");
  display(result);
  process.exitCode =
    "state" in result && result.state === "AWAITING_CODEX"
      ? 4
      : "verdict" in result
        ? exits[result.verdict]
        : "decision" in result && result.decision === "EXPIRED"
          ? 3
          : 0;
} catch (e) {
  const code = errorCode(e);
  if (code === "USAGE") {
    if (format === "json") console.log(JSON.stringify({ error: code, usage }));
    else console.error(usage);
    process.exitCode = 64;
  } else {
    display(normalize(null, undefined, code));
    process.exitCode = 3;
  }
}
