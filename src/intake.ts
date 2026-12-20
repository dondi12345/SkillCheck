import * as fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const store = path.join(root, ".local", "sessions");
export const win = process.platform === "win32";
export const digest = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export function check(ok: unknown, code: string): asserts ok {
  if (!ok) throw new Error(code);
}
export function within(base: string, file: string) {
  const rel = path.relative(base, file);
  return (
    !path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep)
  );
}
export function trustedPath(dir: string) {
  check(!/^[\\/]{2}/.test(dir), "REMOTE_PATH");
  const abs = path.resolve(dir);
  for (let p = abs; ; p = path.dirname(p)) {
    check(!fs.lstatSync(p).isSymbolicLink(), "LINK");
    if (path.dirname(p) === p) break;
  }
  check(path.relative(abs, fs.realpathSync.native(abs)) === "", "ALIAS");
  return abs;
}
export function sourceDir(input: string) {
  const dir = trustedPath(input);
  check(
    !/(^|[\\/])\.(agents|codex|claude)[\\/]skills([\\/]|$)/i.test(dir) &&
      !within(dir, store) &&
      !within(store, dir) &&
      !within(dir, root),
    "UNSAFE_LOCATION",
  );
  return dir;
}
export type Entry = {
  file: string;
  executable: boolean;
  sha256: string;
  bytes: number;
};
export function inventory(dir: string, copyTo?: string) {
  const files: Entry[] = [];
  let total = 0,
    entries = 0;
  const names = new Set<string>();
  function walk(folder: string, depth: number) {
    check(depth <= 12, "DEPTH_LIMIT");
    const before = fs.lstatSync(folder);
    check(
      before.isDirectory() && !before.isSymbolicLink(),
      "INVALID_DIRECTORY",
    );
    const handle = fs.opendirSync(folder);
    try {
      for (let ent; (ent = handle.readSync()); ) {
        check(++entries <= 600, "ENTRY_LIMIT");
        const full = path.join(folder, ent.name);
        const file = path.relative(dir, full).split(path.sep).join("/");
        check(
          within(dir, full) &&
            !/[\\:\p{Cc}\p{Cf}\uFFFD]/u.test(file) &&
            !/[. ]$/.test(file) &&
            !/^(?:\.agents|\.codex|\.claude)$/i.test(ent.name),
          "INVALID_NAME",
        );
        const key = file.normalize("NFC").toLowerCase();
        check(!names.has(key), "DUPLICATE_PATH");
        names.add(key);
        check(
          !/^skill\.md$/i.test(ent.name) || file === "SKILL.md",
          "NESTED_SKILL",
        );
        const stat = fs.lstatSync(full);
        check(!stat.isSymbolicLink(), "LINK");
        const dest = copyTo ? path.join(copyTo, file) : null;
        if (stat.isDirectory()) {
          if (dest) fs.mkdirSync(dest, { mode: 0o700 });
          walk(full, depth + 1);
          continue;
        }
        check(stat.isFile() && stat.nlink === 1, "SPECIAL_FILE");
        check(
          files.length < 200 &&
            stat.size <= 1_000_000 &&
            (total += stat.size) <= 5 * 1024 ** 2,
          "SIZE_LIMIT",
        );
        const fd = fs.openSync(
          full,
          fs.constants.O_RDONLY | (win ? 0 : fs.constants.O_NOFOLLOW),
        );
        try {
          const verify = (s: fs.Stats) =>
            check(
              s.isFile() &&
                s.nlink === 1 &&
                s.ino === stat.ino &&
                s.dev === stat.dev &&
                s.size === stat.size &&
                s.ctimeMs === stat.ctimeMs,
              "SOURCE_CHANGED",
            );
          verify(fs.fstatSync(fd));
          const data = Buffer.alloc(stat.size + 1);
          let n = 0;
          while (n < data.length) {
            const count = fs.readSync(fd, data, n, data.length - n, null);
            if (!count) break;
            n += count;
          }
          verify(fs.fstatSync(fd));
          verify(fs.lstatSync(full));
          check(n === stat.size, "SOURCE_CHANGED");
          const bytes = data.subarray(0, n);
          const executable = !win && !!(stat.mode & 0o111);
          if (dest)
            fs.writeFileSync(dest, bytes, {
              flag: "wx",
              mode: executable ? 0o700 : 0o600,
            });
          files.push({ file, executable, sha256: digest(bytes), bytes: n });
        } finally {
          fs.closeSync(fd);
        }
      }
    } finally {
      handle.closeSync();
    }
    const after = fs.lstatSync(folder);
    check(
      before.ino === after.ino && before.ctimeMs === after.ctimeMs,
      "SOURCE_CHANGED",
    );
  }
  walk(trustedPath(dir), 0);
  check(
    files.some((x) => x.file === "SKILL.md" && x.bytes > 0),
    "MISSING_SKILL",
  );
  files.sort((a, b) => (a.file < b.file ? -1 : 1));
  return { files, hash: digest(JSON.stringify(files)) };
}
export function prepare() {
  fs.mkdirSync(store, { recursive: true, mode: 0o700 });
  trustedPath(store);
}
export function snapshot(input: string, home: string) {
  const source = sourceDir(input);
  const dir = path.join(home, "snapshot");
  fs.mkdirSync(dir, { mode: 0o700 });
  const manifest = inventory(source, dir);
  check(
    inventory(dir).hash === manifest.hash &&
      inventory(source).hash === manifest.hash,
    "SOURCE_CHANGED",
  );
  return { ...manifest, source, dir };
}
export type Snapshot = ReturnType<typeof snapshot>;
