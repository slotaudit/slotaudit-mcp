import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { startFixtureServer } from "./helpers.js";

test("built server speaks MCP over stdio: initialize, tools/list, tools/call", async () => {
  const fx = await startFixtureServer();
  const child = spawn(process.execPath, ["dist/index.js"], {
    env: { ...process.env, SLOTAUDIT_BASE_URL: fx.url }, stdio: ["pipe", "pipe", "pipe"],
  });
  const replies = new Map<number, any>();
  let buf = "";
  child.stdout.on("data", (d) => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (line) { const m = JSON.parse(line); if (m.id != null) replies.set(m.id, m); }
    }
  });
  const send = (m: object) => child.stdin.write(JSON.stringify(m) + "\n");
  const wait = async (id: number) => {
    for (let n = 0; n < 200 && !replies.has(id); n++) await new Promise((r) => setTimeout(r, 25));
    assert.ok(replies.has(id), `no reply to ${id}`);
    return replies.get(id);
  };
  try {
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } } });
    const init = await wait(1);
    assert.equal(init.result.serverInfo.name, "slotaudit-mcp");
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const list = await wait(2);
    const names = list.result.tools.map((t: { name: string }) => t.name).sort();
    assert.deepEqual(names, ["casino_figures", "find_slot", "get_slot", "get_study", "list_markets", "list_studies"]);
    for (const t of list.result.tools) assert.equal(t.annotations.readOnlyHint, true);
    send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_slot", arguments: { slug: "starburst" } } });
    const call = await wait(3);
    assert.ok(!call.result.isError);
    assert.match(call.result.content[0].text, /Starburst/);
    assert.equal(call.result.structuredContent.found, true);
  } finally {
    child.kill();
    await fx.close();
  }
});
