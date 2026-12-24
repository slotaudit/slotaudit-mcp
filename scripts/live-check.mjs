// Dev helper: starts the built server over stdio, as an MCP client would, and calls every tool once against the
// live site (or SLOTAUDIT_BASE_URL). Prints each answer's text. Usage: npm run build && node scripts/live-check.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"], env: { ...process.env } });
const client = new Client({ name: "slotaudit-mcp-live-check", version: "0.2.0" });
await client.connect(transport);
const { tools } = await client.listTools();
console.log(`tools: ${tools.map((t) => t.name).join(", ")}\n`);
const calls = [
  ["find_slot", { query: "gates of olympus" }],
  ["get_slot", { slug: "gates-of-olympus" }],
  ["get_slot", { slug: "no-such-slot-xyz" }],
  ["list_studies", {}],
  ["get_study", { study: "sweet-bonanza-1000" }],
  ["get_study", { study: "sweet-bonanza-slot" }],
  ["get_study", { study: "no-such-slot-xyz" }],
  ["casino_figures", { country: "netherlands", slot_slug: "gates-of-olympus" }],
  ["casino_figures", { country: "spain" }],
  ["list_markets", {}],
];
let failed = 0;
for (const [name, args] of calls) {
  const started = Date.now();
  try {
    const result = await client.callTool({ name, arguments: args });
    const text = result.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
    console.log(`=== ${name} ${JSON.stringify(args)} (${Date.now() - started} ms${result.isError ? ", isError" : ""})\n${text}\n`);
    if (result.isError) failed += 1;
  } catch (error) {
    failed += 1;
    console.log(`=== ${name} ${JSON.stringify(args)} FAILED: ${error.message}\n`);
  }
}
await client.close();
console.log(failed ? `${failed} call(s) failed` : "all calls answered");
process.exitCode = failed ? 1 : 0;
