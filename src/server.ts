import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { SlotAuditClient } from "./client.js";
import { casinoFigures, findSlot, getSlot, getStudy, listMarkets, listStudies } from "./tools.js";
import type { ToolResult } from "./types.js";

export const VERSION = "0.2.0";

async function run(fn: () => Promise<ToolResult>) {
  try {
    const r = await fn();
    return { content: [{ type: "text" as const, text: r.text }], structuredContent: r.data, ...(r.isError ? { isError: true } : {}) };
  } catch (e) {
    return { content: [{ type: "text" as const, text: `Error: ${e instanceof Error ? e.message : String(e)}` }], isError: true };
  }
}

const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

export function createServer(client: SlotAuditClient): McpServer {
  const server = new McpServer({ name: "slotaudit-mcp", version: VERSION });

  server.registerTool("find_slot", {
    title: "Find a slot by name",
    description: "Turn a slot's name into up to 5 candidate slugs (name, studio, slotaudit.com page). Never returns a catalogue of all slots.",
    inputSchema: { query: z.string().min(2).max(100).describe("Slot name, e.g. \"gates of olympus\"") },
    annotations,
  }, ({ query }) => run(() => findSlot(client, query)));

  server.registerTool("get_slot", {
    title: "Studio-stated figures for one slot",
    description: "The figures the studio states for one slot (RTP versions, volatility, max win, bonus buy price), with the studio source and the date SlotAudit read them. Stated by the studio, not measured. Needs a slug from find_slot.",
    inputSchema: { slug: z.string().min(1).max(100).describe("Slot slug, e.g. \"gates-of-olympus-1000\"") },
    annotations,
  }, ({ slug }) => run(() => getSlot(client, slug)));

  server.registerTool("list_studies", {
    title: "Slots SlotAudit has counted",
    description: "Every counted study SlotAudit has published, newest first: slot, slug, counted rounds per way of playing, publication date and study page. Leaves the returns out, because one sample per game is no basis for ranking games; get_study gives them with their range.",
    inputSchema: {},
    annotations,
  }, () => run(() => listStudies(client)));

  server.registerTool("get_study", {
    title: "SlotAudit's counted study of a slot",
    description: "Counted return per mode (standard, ante, bonus buy) from SlotAudit's studies of a studio's demo, with counted rounds, 95% interval, publication date, study page and rounds.csv URL. One sample, not proof of the game's true return.",
    inputSchema: { study: z.string().min(2).max(160).describe("A slot slug (e.g. \"sweet-bonanza-1000\") or a study id; see list_studies") },
    annotations,
  }, ({ study }) => run(() => getStudy(client, study)));

  server.registerTool("casino_figures", {
    title: "RTP figures licensed casinos state",
    description: "What licensed casinos in one country print as a slot's RTP on their own public pages (optionally one slot), against the studio's top figure, with read dates, casino pages and country totals. Stated by the casino, not measured.",
    inputSchema: {
      country: z.string().min(2).max(60).describe("Country, e.g. \"Netherlands\", \"uk\" or \"united-kingdom\"; see list_markets"),
      slot_slug: z.string().max(100).optional().describe("Optional slot slug to narrow the answer"),
      limit: z.number().int().min(1).max(30).optional().describe("Rows to list (default 15)"),
    },
    annotations,
  }, ({ country, slot_slug, limit }) => run(() => casinoFigures(client, country, slot_slug, limit)));

  server.registerTool("list_markets", {
    title: "Countries with casino-stated figures",
    description: "The countries SlotAudit has casino-stated RTP figures for, with counts and slotaudit.com pages.",
    inputSchema: {},
    annotations,
  }, () => run(() => listMarkets(client)));

  return server;
}
