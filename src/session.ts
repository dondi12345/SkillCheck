import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  prepare,
  store,
  check,
  inventory,
  snapshot,
  win,
  trustedPath,
  sourceDir,
  type Snapshot,
} from "./intake.js";
import { scanSnapshot, type ScanReport } from "./scan.js";
import {
  review,
  Exchange,
  AwaitReview,
  type Submission,
  type Reviewer,
} from "./review.js";
import { z } from "zod";

const idPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
type Final = Awaited<ReturnType<typeof review>>;
type State = {
  sessionId: string;
  snapshotSha256: string;
  expiresAt: number;
  source?: string;
  scan?: ScanReport;
  answers?: Submission[];
  report?: Final;
  state: "QUARANTINED" | "SCANNED" | "PENDING" | "CLOSED";
  decision: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
};
const stateFile = (home: string) => path.join(home, "state.json");
function save(home: string, state: State) {
  const tmp = path.join(home, randomUUID() + ".tmp");
  fs.writeFileSync(tmp, JSON.stringify(state), { flag: "wx", mode: 0o600 });
  fs.renameSync(tmp, stateFile(home));
}
function load(home: string) {
  const state = JSON.parse(fs.readFileSync(stateFile(home), "utf8")) as State;
  check(
    state.sessionId === path.basename(home) &&
      /^[a-f0-9]{64}$/.test(state.snapshotSha256) &&
      Number.isSafeInteger(state.expiresAt),
    "INVALID_SESSION",
  );
  return state;
}
function close(home: string, state: State, decision: State["decision"]) {
  const { sessionId, snapshotSha256, expiresAt } = state;
  const receipt: State = {
    sessionId,
    snapshotSha256,
    expiresAt,
    state: "CLOSED",
    decision,
  };
  save(home, receipt);
  fs.rmSync(path.join(home, "snapshot"), { force: true, recursive: true });
  return receipt;
}
async function locked<T>(
  id: string,
  action: (home: string, s: State) => Promise<T>,
) {
  check(idPattern.test(id), "INVALID_SESSION");
  const home = trustedPath(path.join(store, id));
  const lock = path.join(home, "busy");
  fs.mkdirSync(lock);
  try {
    return await action(home, load(home));
  } finally {
    fs.rmdirSync(lock);
  }
}
export async function sweep() {
  prepare();
  let expired = 0;
  for (const id of fs.readdirSync(store).filter((n) => idPattern.test(n))) {
    try {
      await locked(id, async (home, s) => {
        if (s.state === "CLOSED")
          fs.rmSync(path.join(home, "snapshot"), {
            force: true,
            recursive: true,
          });
        else if (Date.now() >= s.expiresAt) {
          close(home, s, "EXPIRED");
          expired++;
        }
      });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
  return expired;
}
function verify(home: string, state: State): Snapshot {
  const dir = path.join(home, "snapshot");
  try {
    const source = sourceDir(state.source!);
    const manifest = inventory(dir);
    check(
      manifest.hash === state.snapshotSha256 &&
        inventory(source).hash === manifest.hash,
      "STALE",
    );
    return { ...manifest, dir, source };
  } catch {
    close(home, state, "EXPIRED");
    throw new Error("STALE_SESSION");
  }
}
export function start(input: string) {
  prepare();
  const sessionId = randomUUID(),
    home = path.join(store, sessionId);
  fs.mkdirSync(home, { mode: 0o700 });
  try {
    const s = snapshot(input, home);
    save(home, {
      sessionId,
      snapshotSha256: s.hash,
      source: s.source,
      expiresAt: Date.now() + 86400000,
      state: "QUARANTINED",
      decision: "PENDING",
    });
    return sessionId;
  } catch (e) {
    fs.rmSync(home, { recursive: true, force: true });
    throw e;
  }
}
export async function resume(
  id: string,
  provider?: Reviewer,
  request?: {
    packet?: boolean;
    submit?: unknown;
    authorize?: (source: string) => string;
    signal?: AbortSignal;
  },
) {
  return locked(id, async (home, state) => {
    if (request?.packet || request?.submit !== undefined)
      check(state.state === "SCANNED" && !provider, "WRONG_STAGE");
    if (request?.authorize) {
      check(state.source, "SOURCE_UNAVAILABLE");
      request.authorize(state.source);
    }
    if (state.state === "CLOSED") return state;
    if (Date.now() >= state.expiresAt) return close(home, state, "EXPIRED");
    const s = verify(home, state);
    if (state.state === "QUARANTINED") {
      state.scan = await scanSnapshot(s, { signal: request?.signal });
      state.state = "SCANNED";
      save(home, state);
    }
    if (state.state === "SCANNED") {
      check(state.scan?.snapshotSha256 === s.hash, "SCAN_MISMATCH");
      const bridge = new Exchange(state.answers, request?.submit);
      try {
        state.report = await review(
          id,
          verify(home, state),
          state.scan,
          provider ?? bridge,
        );
        check(bridge.incoming === undefined, "WRONG_STAGE");
      } catch (err) {
        if (!(err instanceof AwaitReview)) throw err;
        check(bridge.incoming === undefined, "WRONG_STAGE");
        if (request?.submit !== undefined) {
          state.answers = bridge.accepted;
          save(home, state);
        }
        const { packet, packetId, focus } = err;
        return {
          sessionId: id,
          snapshotSha256: s.hash,
          state: "AWAITING_CODEX" as const,
          stage: packet.stage,
          packetId,
          decision: state.decision,
          expiresAt: state.expiresAt,
          nextAction: "READ_PACKET",
          preliminaryVerdict: state.scan.verdict,
          ...(request?.packet ? { packet, focus } : {}),
        };
      }
      delete state.answers;
      verify(home, state);
      state.state = "PENDING";
      delete state.scan;
      save(home, state);
    }
    check(
      state.state === "PENDING" &&
        state.report?.sessionId === id &&
        state.report.snapshotSha256 === s.hash,
      "INVALID_SESSION",
    );
    const { decision, expiresAt } = state;
    return {
      ...state.report,
      state: state.state,
      decision,
      expiresAt,
      nextAction: eligible(state.report)
        ? "CONFIRM_OR_REJECT"
        : "REJECT_OR_RESCAN",
    };
  });
}
function eligible(r: Final) {
  return (
    r.complete &&
    (r.verdict === "NO_FINDINGS" || r.verdict === "REVIEW") &&
    r.ai.status === "DONE" &&
    ["active-assistant", "codex-current-session"].includes(r.ai.model) &&
    (r.executable.value === "NO"
      ? r.cloudflare.status === "SKIPPED_NO_CODE"
      : r.executable.value === "YES" && r.cloudflare.status === "DONE")
  );
}
function confirmWindows(id: string, hash: string, verdict: string) {
  check(win, "WINDOWS_CONFIRMATION_REQUIRED");
  const system = path.join(
    process.env.SystemRoot!,
    "System32/WindowsPowerShell/v1.0/powershell.exe",
  );
  const script =
    "Add-Type -AssemblyName System.Windows.Forms; $answer=[Windows.Forms.MessageBox]::Show($env:SKILLCHECK_NOTICE,'SkillCheck',4,48,256); if ($answer -eq 'Yes') {exit 0} else {exit 1}";
  const answer = spawnSync(
    system,
    ["-NoProfile", "-NonInteractive", "-Command", script],
    {
      windowsHide: true,
      stdio: "ignore",
      env: {
        SystemRoot: process.env.SystemRoot,
        SKILLCHECK_NOTICE: [
          "Ghi nhận phê duyệt? Không cài skill.",
          id,
          hash,
          verdict,
        ].join("\n"),
      },
    },
  );
  return answer.status === 0;
}
export async function decide(id: string, hash: string, approve: boolean) {
  return locked(id, async (home, state) => {
    const report = state.report;
    check(
      state.state === "PENDING" &&
        state.decision === "PENDING" &&
        report?.sessionId === id &&
        report.snapshotSha256 === hash &&
        hash === state.snapshotSha256,
      "DECISION_MISMATCH",
    );
    if (Date.now() >= state.expiresAt) return close(home, state, "EXPIRED");
    if (!approve) return close(home, state, "REJECTED");
    check(eligible(report), "NOT_APPROVABLE");
    verify(home, state);
    check(
      confirmWindows(
        id,
        hash,
        z.enum(["REVIEW", "NO_FINDINGS"]).parse(report.verdict),
      ),
      "NOT_CONFIRMED",
    );
    verify(home, state);
    return close(
      home,
      state,
      Date.now() >= state.expiresAt ? "EXPIRED" : "APPROVED",
    );
  });
}
