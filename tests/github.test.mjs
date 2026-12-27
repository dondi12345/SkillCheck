import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { discover, repository, verifyBlob } from "../dist/github.js";
const blob = (path, mode = "100644") => ({
  path,
  mode,
  type: "blob",
  sha: "a".repeat(40),
  size: 4,
});
const build = (...tree) => discover({ truncated: false, tree });
test("public GitHub URLs normalize without credentials", () => {
  for (const suffix of ["", ".git", "/", ".git/"])
    assert.equal(
      repository("https://github.com/obra/superpowers" + suffix),
      "obra/superpowers",
    );
  for (const s of [
    "http://github.com/x/y",
    "https://github.com.evil/x/y",
    "https://evil@github.com/x/y",
    "https://github.com/x/y?ref=1",
    "https://github.com/x/y/blob/main",
    "file:///a/b",
    "https://github.com/x/..",
    "https://github.com/x/%2f",
    "https://github.com/x/y#z",
  ])
    assert.throws(() => repository(s));
});
test("root, siblings, unknown content and missing manifests", () => {
  assert.equal(build(blob("SKILL.md"))[0].name, ".");
  const jobs = build(
    blob("a/SKILL.md"),
    blob("b/SKILL.md"),
    blob("b/run", "100755"),
    blob("other/run"),
  );
  assert.equal(jobs.length, 2);
  assert.equal(jobs[1].files.length, 2);
  assert.equal(jobs[1].files[1].executable, true);
  assert.throws(() => build(blob("README.md")), /NO_SKILLS/);
  assert.throws(
    () => discover({ truncated: true, tree: [] }),
    /INCOMPLETE_TREE/,
  );
  assert.equal(
    build(blob("SKILL.md"), blob("a/SKILL.md"))[0].error,
    "NESTED_SKILL",
  );
});
test("reject unsafe entries before writing", () => {
  for (const f of [
    blob("s/../escape"),
    blob("s/CON.txt"),
    blob("s/.agents/rule"),
    blob("s/run", "120000"),
    blob("s/src", "160000"),
    blob("s/skill.md"),
    { ...blob("s/file"), size: 1000001 },
  ])
    assert.ok(build(blob("s/SKILL.md"), f)[0].error);
  assert.throws(
    () => build(...Array.from({ length: 51 }, (_, i) => blob(i + "/SKILL.md"))),
    /TOO_MANY_SKILLS/,
  );
});
test("verify Git object size and identity and reject LFS placeholders", () => {
  const meta = (s) => ({
    size: s.length,
    sha: createHash("sha1")
      .update("blob " + s.length + "\0" + s)
      .digest("hex"),
  });
  verifyBlob(Buffer.from("test"), meta("test"));
  assert.throws(
    () => verifyBlob(Buffer.from("tEst"), meta("test")),
    /BLOB_MISMATCH/,
  );
  const s = "version https://git-lfs.github.com/spec/v1";
  assert.throws(() => verifyBlob(Buffer.from(s), meta(s)), /LFS_POINTER/);
});
