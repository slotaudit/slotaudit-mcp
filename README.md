# slotaudit-mcp

[![M8ven Score](https://m8ven.ai/badge/mcp/slotaudit-slotaudit-mcp-wys648?v=b82f76f8365c0653373781ce39154ce3&variant=verified)](https://m8ven.ai/mcp/slotaudit-slotaudit-mcp-wys648?s=readme) [![Listed on mcpservers.org](https://mcpservers.org/badge.svg)](https://mcpservers.org/servers/slotaudit/slotaudit-mcp)

A small, read-only [MCP](https://modelcontextprotocol.io) server over the public data of SlotAudit (https://slotaudit.com/data): slot figures as studios state them, counted study results and the RTP licensed casinos state. No API key, no account, no write access.

It keeps three kinds of figures apart, and says which one you are looking at:

| Kind | Tool | What it is |
|---|---|---|
| Stated by the studio | `get_slot` | The figures the studio publishes (RTP versions, volatility, max win, bonus buy price). Not measured. |
| Counted by SlotAudit | `list_studies`, `get_study` | Rounds counted in the studio's demo. One sample, not proof of the game's true return. |
| Stated by the casino | `casino_figures` | The RTP a licensed casino prints on its own public page, read on a date. Not measured. |

## Tools

- `find_slot` `{query}`: a slot name to at most 5 candidate slugs (name, studio, slotaudit.com page).
- `get_slot` `{slug}`: the studio's stated figures with page, studio source and read date. If SlotAudit counted the game it points to `get_study`. An unknown slug answers "SlotAudit has no page for it".
- `list_studies`: every counted study, newest first, with the slot's slug, the counted rounds per mode, a second count where there is one, the publication date and the study page. It leaves the returns out: one sample per game is no basis for ranking games.
- `get_study` `{study}`: a slot slug or study id. Counted return per mode (standard, ante, bonus buy, super bonus buy), counted rounds, 95% interval, the RTP the demo states for that mode, publication date, study page and the `rounds.csv` URL. A slot that was counted twice comes with both counts, and they are never added up or averaged.
- `casino_figures` `{country, slot_slug?, limit?}`: what licensed casinos in that country state, with the studio's top figure, read date and casino page. Country totals (figures compared, below the studio's top figure) are computed from the rows; rows marked as counted once with another are left out of totals.
- `list_markets`: the countries with figures, counts and their slotaudit.com pages.

Every answer carries the slotaudit.com page(s) and the reading or publication date(s), as text plus `structuredContent`.

## Install

In one line, with Git and Node.js 18 or later on the machine:

```bash
npx -y github:slotaudit/slotaudit-mcp
```

npm fetches this repository and builds it. The first start takes about half a minute, so run it once in a terminal and stop it with Ctrl+C before you add it to a client. Claude Desktop (`claude_desktop_config.json`), and the same shape for most MCP clients:

```json
{
  "mcpServers": {
    "slotaudit": { "command": "npx", "args": ["-y", "github:slotaudit/slotaudit-mcp"] }
  }
}
```

Claude Code: `claude mcp add slotaudit -- npx -y github:slotaudit/slotaudit-mcp`

To look before you install: its page at [Glama](https://glama.ai/mcp/servers/slotaudit/slotaudit-mcp) shows the six tools with their inputs.

The server is in the official MCP Registry as `io.github.slotaudit/slotaudit-mcp`. Its package is the MCP bundle `slotaudit-mcp-0.2.1.mcpb` on the [v0.2.1 release](https://github.com/slotaudit/slotaudit-mcp/releases/tag/v0.2.1); clients that take MCP bundles, such as Claude Desktop, install it from that file.

From source, with Node.js 18 or later:

```bash
git clone https://github.com/slotaudit/slotaudit-mcp
cd slotaudit-mcp
npm install && npm run build
```

Then point the client at the built server: `node` with `/path/to/slotaudit-mcp/dist/index.js`. Claude Code: `claude mcp add slotaudit -- node /path/to/slotaudit-mcp/dist/index.js`

The package is not on npm, so `npx slotaudit-mcp`, without `github:slotaudit/`, does not work.

## Configuration

| Variable | Default | |
|---|---|---|
| `SLOTAUDIT_BASE_URL` | `https://slotaudit.com` | Where the data is read from. Mainly for tests. |

Responses are cached in memory for 60 minutes, because https://slotaudit.com/data asks clients to fetch a file at most once an hour; requests time out after 15 seconds, and the user agent is `slotaudit-mcp/0.2 (+https://slotaudit.com/data)`.

## Data sources

Read from `https://slotaudit.com`: `/data/v1/studies.json`, `/data/v1/casino-figures.json`, `/data/v1/slots/<slug>.json` and `/search-index.json` (only slug, name and studio are used).

## Limits

- Three kinds of figure, never mixed: a studio's RTP is the studio's own statement; a SlotAudit study is one demo sample with an interval, and that interval misses the true value more often than its 95% says (tested on these rounds: nearer one time in ten, https://slotaudit.com/methodology); a casino figure is what a page printed on a day.
- There is no slot catalogue: you can look a slot up by name (at most 5 candidates) or slug, never list every slot. `list_studies` names only the slots SlotAudit has counted. A slug with no page means SlotAudit has nothing on it.
- Casino figures cover the countries `list_markets` returns, as read on the dates given.
- Nothing here is gambling advice.

## Develop

```bash
npm install
npm test        # tsc + unit tests against local fixtures + a stdio JSON-RPC smoke test
npm run build
```

`test/fixtures/` holds studies and casino rows built from real SlotAudit files; the slot files under `test/fixtures/data/v1/slots/` are invented test values.

## Related

- [slotaudit-data](https://github.com/slotaudit/slotaudit-data): every counted round of every study and the casino table (CC BY 4.0)
- [rtp-changelog](https://github.com/slotaudit/rtp-changelog): the dated record of what casinos state, one file per casino
- [slotauditr](https://github.com/slotaudit/slotauditr): an R package to load the rounds and replay them as sessions
- [open-rtp-spec](https://github.com/slotaudit/open-rtp-spec): a draft format in which a casino could publish the RTP version it runs

All of them come from https://slotaudit.com, organisation https://github.com/slotaudit. The counted rounds and summary.csv are also on Kaggle: https://www.kaggle.com/datasets/matzekarajanov/slotaudit-counted-slot-rounds.

SlotAudit counts slot rounds in the studios' free demos and publishes every counted round as open data. Run by Matze Karajanov. No casino or studio pays for a number.

## Licence and credit

Code: MIT, see `LICENSE`. Data credit: **SlotAudit, https://slotaudit.com**.

## How to cite

The tool: SlotAudit, *slotaudit-mcp 0.2.1*, https://github.com/slotaudit/slotaudit-mcp, https://doi.org/10.5281/zenodo.25420244 (`CITATION.cff`). A figure: the slotaudit.com page each answer names, with its date.
