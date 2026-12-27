import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import path from "node:path";
import { root } from "../dist/intake.js";
export async function connect(roots) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(root, "dist/mcp.js"), ...roots],
    cwd: root,
    env: { SystemRoot: process.env.SystemRoot ?? "" },
  });
  const client = new Client({ name: "skillcheck-verifier", version: "1.0.0" });
  await client.connect(transport);
  async function call(name, args) {
    const result = await client.callTool(
      { name: "skillcheck_" + name, arguments: args },
      undefined,
      { timeout: 150000 },
    );
    if (result.isError) throw new Error(result.content[0]?.text ?? "MCP_ERROR");
    return result.structuredContent;
  }
  return { call, client, close: () => client.close() };
}
