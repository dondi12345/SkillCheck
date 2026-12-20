import { z } from "zod";
export const levels = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"] as const;
export const severity = z.enum(levels);
export type Source = "skillspector" | "ai" | "cloudflare";
export type Finding = {
  ruleId: string;
  severity: z.infer<typeof severity>;
  category: string;
  file: string | null;
  line: number | null;
  reason: string;
  action: string;
  sources: Source[];
};
export type Gap = { file: string | null; reason: string };
export const exits = {
  BLOCK: 2,
  INCONCLUSIVE: 3,
  REVIEW: 1,
  NO_FINDINGS: 0,
} as const;
export function verdict(
  findings: Finding[],
  complete: boolean,
): keyof typeof exits {
  if (
    findings.some(
      (f) => levels.indexOf(f.severity) === 0 || f.severity === "HIGH",
    )
  )
    return "BLOCK";
  if (!complete) return "INCONCLUSIVE";
  return findings.length ? "REVIEW" : "NO_FINDINGS";
}
export function merge(items: Finding[]) {
  const results = new Map<string, Finding>();
  for (const f of [...items].sort(
    (a, b) =>
      levels.indexOf(a.severity) - levels.indexOf(b.severity) ||
      (a.file ?? "").localeCompare(b.file ?? "") ||
      (a.line ?? 0) - (b.line ?? 0) ||
      a.ruleId.localeCompare(b.ruleId),
  )) {
    const key = JSON.stringify([
      f.file,
      f.line,
      f.category,
      f.line === null ? f.ruleId : null,
    ]);
    const prev = results.get(key);
    if (!prev) results.set(key, { ...f, sources: [...f.sources] });
    else prev.sources = [...new Set([...prev.sources, ...f.sources])];
  }
  return Array.from(results.values());
}
export const secret =
  /(?:-----BEGIN [^-]*PRIVATE KEY|(?:api[_-]?key|token|password|secret|authorization|passwd)\s*[:=]\s*\S+|(?:sk-|gh[pousr]_|github_pat_|AKIA|xox[baprs]-)[\w-]{8,}|Bearer\s+\S+|[a-z\d+/_=-]{48,})/i;
export function clean(value: string) {
  return secret.test(value)
    ? "[đã ẩn]"
    : value
        .replace(/[\p{Cc}\p{Cf}]/gu, " ")
        .replace(/(?:[a-z]:[\\/]|\/(?:home|Users)\/)\S+/gi, "[path]")
        .slice(0, 300);
}
export function errorCode(e: unknown) {
  return e instanceof Error && /^[A-Z_]{2,48}$/.test(e.message)
    ? e.message
    : "IO_ERROR";
}
