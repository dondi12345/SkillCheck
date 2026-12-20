import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { check, root, win, within, trustedPath } from "./intake.js";
export const defaultScanner = path.join(
  root,
  ".venv",
  win ? "Scripts/skillspector.exe" : "bin/skillspector",
);
export type Options = {
  scannerPath?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
};
export async function execute(dir: string, tmp: string, options: Options) {
  const exe =
    options.scannerPath ?? process.env.SKILLCHECK_SCANNER ?? defaultScanner;
  check(
    path.isAbsolute(exe) &&
      fs.existsSync(exe) &&
      fs.statSync(exe).isFile() &&
      !within(dir, trustedPath(exe)) &&
      (!win || /\.exe$/i.test(exe)),
    "INVALID_SCANNER",
  );
  const chunks: Buffer[] = [];
  const env: NodeJS.ProcessEnv = {
    HOME: tmp,
    USERPROFILE: tmp,
    TEMP: tmp,
    TMP: tmp,
    TMPDIR: tmp,
    PYTHONUTF8: "1",
    PYTHONNOUSERSITE: "1",
    PYTHONDONTWRITEBYTECODE: "1",
    NO_COLOR: "1",
  };
  if (win) env.SystemRoot = process.env.SystemRoot;
  const limit = 10 * 1024 ** 2;
  const exitCode = await new Promise<number>((resolve, reject) => {
    options.signal?.throwIfAborted();
    const child = spawn(exe, ["scan", dir, "--no-llm", "--format", "json"], {
      env,
      cwd: tmp,
      shell: false,
      windowsHide: true,
      detached: !win,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let failure = "",
      size = 0;
    function stop(code: string) {
      if (failure) return;
      failure = code;
      if (child.pid) {
        if (win)
          spawnSync(
            path.join(process.env.SystemRoot!, "System32/taskkill.exe"),
            ["/PID", String(child.pid), "/T", "/F"],
            { windowsHide: true, stdio: "ignore", timeout: 5000 },
          );
        else
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {}
        child.kill("SIGKILL");
      }
    }
    const abort = () => stop("CANCELLED");
    options.signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => stop("TIMEOUT"), options.timeoutMs ?? 90000);
    let out = 0;
    child.stdout.on("data", (b) => {
      if ((out += b.length) > limit) stop("OUTPUT_LIMIT");
      else chunks.push(b);
    });
    child.stderr.on("data", (b) => {
      if ((size += b.length) > 1024 ** 2) stop("OUTPUT_LIMIT");
    });
    child.on("error", () => {
      failure = "SCANNER_START_FAILED";
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", abort);
      if (failure || code === null)
        reject(new Error(failure || "SCANNER_FAILED"));
      else resolve(code);
    });
  });
  check(chunks.length, "MISSING_REPORT");
  try {
    return {
      raw: JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown,
      exitCode,
    };
  } catch {
    throw new Error("INVALID_JSON");
  }
}
