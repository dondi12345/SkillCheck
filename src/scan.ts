import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  prepare,
  store,
  snapshot,
  inventory,
  check,
  type Snapshot,
  within,
} from "./intake.js";
import { execute, type Options, defaultScanner } from "./process.js";
import {
  clean,
  errorCode,
  merge,
  severity,
  verdict,
  type Gap,
  type Finding,
} from "./policy.js";

const count = z.number().int().nonnegative();
const schema = z.object({
  metadata: z.object({
    skillspector_version: z.literal("2.14.0"),
    llm_requested: z.literal(false),
    has_executable_scripts: z.boolean(),
  }),
  execution_successful: z.literal(true),
  suppressed_count: z.literal(0),
  suppressed: z.array(z.unknown()).length(0),
  analysis_completeness: z.object({
    is_complete: z.literal(true),
    status: z.literal("complete"),
    execution_successful: z.literal(true),
    coverage_percent: z.literal(100),
    total_components: count,
    scanned_components: count,
    fully_inspected_files: count,
    partially_inspected_files: z.literal(0),
    entirely_uninspected_files: z.literal(0),
    scope_exclusions: z.array(z.unknown()).length(0),
    ledger_exceptions: z.array(z.unknown()).length(0),
    findings_before_filtering: count,
    findings_after_filtering: count,
  }),
});
const component = z.object({
  path: z.string(),
  size_bytes: count,
  executable: z.boolean(),
});
const issue = z.object({
  id: z.string().regex(/^[\w.-]{1,80}$/),
  severity,
  category: z.string().min(1),
  location: z.object({
    file: z.string().nullable(),
    start_line: z.number().int().positive().nullable().optional(),
  }),
});
export function normalize(raw: unknown, s?: Snapshot, failure?: string) {
  const data = z.record(z.string(),z.unknown()).safeParse(raw).data ?? {};
  const parsed = schema.safeParse(raw);
  const gaps: Gap[] = [],
    findings: Finding[] = [];
  const gap = (reason: string, file: string | null = null) =>
    gaps.push({ reason, file: file ? clean(file) : null });
  const paths = new Map(s?.files.map((f) => [f.file, f.bytes]));
  const matched = new Set<string>();
  let executable = parsed.data?.metadata.has_executable_scripts === true;
  const issues = Array.isArray(data.issues) ? data.issues : [];
  if (failure) gap(failure);
  else {
    if (
      !parsed.success ||
      !Array.isArray(data.issues) ||
      !Array.isArray(data.components) ||
      !s
    )
      gap("INCOMPLETE_OR_INVALID_REPORT");
    const audit = z
      .object({
        ledger_exceptions: z.array(z.unknown()),
        scope_exclusions: z.array(z.unknown()),
      })
      .safeParse(data.analysis_completeness).data;
    for (const raw of [
      ...(audit?.ledger_exceptions ?? []),
      ...(audit?.scope_exclusions ?? []),
    ]) {
      const info = z
        .object({
          path: z.string(),
          reason_code: z.string().regex(/^[a-z_]{1,60}$/),
        })
        .safeParse(raw).data;
      if (info) gap(info.reason_code, paths.has(info.path) ? info.path : null);
      else gap("UNVERIFIED_SCOPE");
    }
    if (parsed.success) {
      const c = parsed.data.analysis_completeness;
      if (
        [
          c.total_components,
          c.scanned_components,
          c.fully_inspected_files,
        ].some((n) => n !== paths.size)
      )
        gap("PARTIAL_SCAN");
      if (
        c.findings_after_filtering !== issues.length ||
        c.findings_before_filtering !== issues.length
      )
        gap("FILTERED_FINDINGS");
    }
    for (const item of Array.isArray(data.components) ? data.components : []) {
      const c = component.safeParse(item).data;
      const file = c?.path.replaceAll("\\", "/");
      if (
        !c ||
        !file ||
        paths.get(file) !== c.size_bytes ||
        matched.has(file)
      ) {
        gap("INVALID_COMPONENT");
        continue;
      }
      matched.add(file);
      executable ||= c.executable;
    }
    for (const file of paths.keys())
      if (!matched.has(file)) gap("UNMATCHED_FILE", file);
    for (const item of issues) {
      const f = issue.safeParse(item).data;
      if (!f) {
        gap("INVALID_ISSUE");
        continue;
      }
      const file = f.location.file?.replaceAll("\\", "/") ?? null;
      if (file !== null && !paths.has(file)) gap("INVALID_LOCATION");
      const category = clean(f.category);
      findings.push({
        sources: ["skillspector"],
        ruleId: clean(f.id),
        severity: f.severity,
        category,
        file: file && paths.has(file) ? clean(file) : null,
        line: f.location.start_line ?? null,
        reason: "SkillSpector phát hiện dấu hiệu thuộc nhóm " + category,
        action:
          f.id === "P1"
            ? "Loại bỏ yêu cầu ghi đè chỉ dẫn."
            : f.id === "PE3"
              ? "Kiểm tra yêu cầu truy cập thông tin xác thực."
              : "Đối chiếu với quyền cần thiết trước khi sử dụng.",
      });
    }
  }
  const complete = gaps.length === 0;
  return {
    schemaVersion: 1 as const,
    engine: {
      name: "skillspector",
      mode: "static",
      version:
        z
          .object({ skillspector_version: z.literal("2.14.0") })
          .safeParse(data.metadata).data?.skillspector_version ?? null,
    },
    snapshotSha256: s?.hash ?? null,
    complete,
    verdict: verdict(findings, complete),
    executable,
    coverage: {
      totalFiles: s?.files.length ?? null,
      matchedFiles: matched.size,
      gaps,
    },
    findings: merge(findings),
    errors: gaps.map((g) => ({
      code: g.reason,
      message: "Chưa xác minh đủ phạm vi quét.",
    })),
  };
}
export type ScanReport = ReturnType<typeof normalize>;
export async function scanSnapshot(s: Snapshot, options: Options = {}) {
  const tmp = fs.mkdtempSync(path.join(path.dirname(s.dir), "scanner-"));
  try {
    const exe =
      options.scannerPath ?? process.env.SKILLCHECK_SCANNER ?? defaultScanner;
    check(!within(s.source, exe), "UNTRUSTED_SCANNER");
    const result = await execute(s.dir, tmp, options);
    check(inventory(s.dir).hash === s.hash, "SNAPSHOT_CHANGED");
    const report = normalize(result.raw, s);
    if (
      result.exitCode !== 0 &&
      !(result.exitCode === 1 && report.verdict === "BLOCK")
    ) {
      report.complete = false;
      report.verdict = verdict(report.findings, false);
      report.coverage.gaps.push({ reason: "SCANNER_NONZERO", file: null });
      report.errors.push({
        code: "SCANNER_NONZERO",
        message: "Scanner thoát với mã " + result.exitCode,
      });
    }
    return report;
  } catch (e) {
    return normalize(null, s, errorCode(e));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
export async function scanSkill(
  directory: string,
  options: Options = {},
): Promise<ScanReport> {
  let home: string | undefined;
  try {
    prepare();
    home = fs.mkdtempSync(path.join(store, "scan-"));
    return await scanSnapshot(snapshot(directory, home), options);
  } catch (e) {
    return normalize(null, undefined, errorCode(e));
  } finally {
    if (home) fs.rmSync(home, { recursive: true, force: true });
  }
}
