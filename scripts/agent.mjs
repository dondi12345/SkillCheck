import { connect } from "./mcp-client.mjs";
import { root, check } from "../dist/intake.js";
import { errorCode } from "../dist/policy.js";
import path from "node:path";
import { z } from "zod";
let server;
try {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    check(size <= 70000, "INPUT_LIMIT");
    chunks.push(chunk);
  }
  const data = z
    .strictObject({
      tool: z.enum([
        "skillcheck_github",
        "skillcheck_next",
        "skillcheck_scan",
        "skillcheck_import",
        "skillcheck_packet",
        "skillcheck_submit",
        "skillcheck_resume",
      ]),
      arguments: z.record(z.string(), z.unknown()),
    })
    .parse(
      JSON.parse(
        Buffer.concat(chunks)
          .toString("utf8")
          .replace(/^\uFEFF/, ""),
      ),
    );
  server = await connect([
    path.join(root, ".local/imports"),
    path.join(root, "tests/fixtures"),
  ]);
  console.log(
    JSON.stringify(
      await server.call(data.tool.slice("skillcheck_".length), data.arguments),
    ),
  );
} catch (e) {
  console.log(
    JSON.stringify({
      error:
        e instanceof SyntaxError || e instanceof z.ZodError
          ? "INVALID_INPUT"
          : errorCode(e),
    }),
  );
  process.exitCode = 3;
} finally {
  await server?.close();
}
