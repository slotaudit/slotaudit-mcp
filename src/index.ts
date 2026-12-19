#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SlotAuditClient } from "./client.js";
import { createServer } from "./server.js";

const client = new SlotAuditClient({ baseUrl: process.env.SLOTAUDIT_BASE_URL });
const server = createServer(client);
await server.connect(new StdioServerTransport());
console.error("slotaudit-mcp ready (stdio), data from", client.baseUrl);
