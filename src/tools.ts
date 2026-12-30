import { NotFoundError, SlotAuditClient, SlotAuditError } from "./client.js";
import type {
  CasinoFile, CasinoRow, SearchIndex, SlotFile, Study, StudiesFile, ToolResult,
} from "./types.js";

export const STUDY_NOTE =
  "Counted in the studio's demo: one sample, not proof of the game's true return.";
export const RANGE_NOTE =
  "A 95% range should miss the true value one time in twenty. Tested on these rounds it is nearer one in ten, and a miss nearly always sits too low (https://slotaudit.com/methodology).";
export const NO_RANKING_NOTE =
  "The returns are not in this list: one sample per game is no basis for ranking games. get_study gives them, each with its range.";
export const CASINO_NOTE = "Stated by the casino, not measured.";
export const STUDIO_NOTE = "Figures as the studio states them.";

const SLUG = /^[a-z0-9][a-z0-9-]{0,100}$/;
const MAX_CANDIDATES = 5;

const num = (n: number | null | undefined, d = 2) => (n == null ? "not on file" : String(Number(n.toFixed(d))));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const pct = (n: number | null | undefined) => (n == null ? "not on file" : `${Number(n.toFixed(2))}%`);
const int = (n: number) => n.toLocaleString("en-US");
const today = () => new Date().toISOString().slice(0, 10);
const modeLabel = (m: string) => m.replace(/_/g, " ");

function footer(sources: string[], dates: string[]): string {
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];
  return `\nSource: ${uniq(sources).join(" ; ")}\nDate: ${uniq(dates).join(", ")}`;
}

// ---------- find_slot ----------
const normalise = (s: string) =>
  s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function scoreName(query: string, name: string): number {
  const q = normalise(query);
  const n = normalise(name);
  if (!q || !n) return 0;
  if (q === n) return 100;
  if (n.startsWith(q + " ") || n.startsWith(q)) return 80;
  const qt = q.split(" ");
  const nt = new Set(n.split(" "));
  const hits = qt.filter((t) => nt.has(t) || n.includes(t)).length;
  if (hits === qt.length) return 60;
  if (qt.length > 1 && hits / qt.length >= 0.5) return 30 + Math.round((hits / qt.length) * 10);
  return 0;
}

export async function findSlot(client: SlotAuditClient, query: string): Promise<ToolResult> {
  const index = await client.getJson<SearchIndex>("/search-index.json");
  if (!index || !Array.isArray(index.slots)) throw new SlotAuditError("SlotAudit's search index has an unexpected shape.");
  const ranked = index.slots
    .map((e) => ({ s: e.s, n: e.n, p: e.p, score: scoreName(query, e.n) }))
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score || a.n.length - b.n.length || a.n.localeCompare(b.n))
    .slice(0, MAX_CANDIDATES);
  const candidates = ranked.map((e) => ({
    slug: e.s, name: e.n, studio: e.p, page: `https://slotaudit.com/games/${e.s}`,
  }));
  const date = today();
  const text = candidates.length
    ? `Up to ${MAX_CANDIDATES} candidates for "${query}":\n` +
      candidates.map((c, i) => `${i + 1}. ${c.name} (${c.studio}), slug ${c.slug}: ${c.page}`).join("\n") +
      `\nUse get_slot with a slug for the studio's stated figures.` +
      footer(["https://slotaudit.com/search-index.json"], [`searched ${date}`])
    : `No slot on SlotAudit matches "${query}". SlotAudit has no page for it, or the name is spelled differently.` +
      footer(["https://slotaudit.com/"], [`searched ${date}`]);
  return { text, data: { query, candidates, searched_on: date, source: "https://slotaudit.com/" } };
}

// ---------- get_slot ----------
export async function getSlot(client: SlotAuditClient, slug: string): Promise<ToolResult> {
  const clean = slug.trim().toLowerCase();
  if (!SLUG.test(clean)) {
    return { text: `"${slug}" is not a valid slug (lower-case letters, digits and hyphens). Use find_slot to look one up.` +
      footer(["https://slotaudit.com/"], [`checked ${today()}`]), data: { found: false, slug, source: "https://slotaudit.com/", checked_on: today() }, isError: true };
  }
  let file: SlotFile;
  try {
    file = await client.getJson<SlotFile>(`/data/v1/slots/${clean}.json`);
  } catch (e) {
    if (e instanceof NotFoundError) {
      const date = today();
      return {
        text: `SlotAudit has no page for "${clean}". Nothing is known about this slot from SlotAudit. Try find_slot with the game's name.` +
          footer(["https://slotaudit.com/"], [`checked ${date}`]),
        data: { found: false, slug: clean, source: "https://slotaudit.com/", checked_on: date },
      };
    }
    throw e;
  }
  const s = file.slot;
  const lines = [
    `${s.name} by ${s.studio}. ${STUDIO_NOTE}`,
    `- Stated RTP: ${s.stated_rtp != null ? pct(s.stated_rtp) : "not a single figure"}` +
      (s.stated_rtp_versions?.length ? `; versions the studio lists: ${s.stated_rtp_versions.map(pct).join(", ")}` : "") +
      (s.stated_rtp_range ? `; range ${s.stated_rtp_range}` : "") +
      (s.alternative_rtp != null ? `; what the studio calls the alternative RTP, a version a casino can choose: ${pct(s.alternative_rtp)}` : "") +
      (s.german_rtp != null ? `; what the studio calls the German RTP, the version for Germany: ${pct(s.german_rtp)}` : ""),
    `- Volatility, in the studio's words: ${s.volatility_in_studio_words ?? "not stated"}`,
    `- ${s.max_win_basis === "max_exposure" ? "Max exposure (the source's own term for the most one round pays)" : "Max win"}: ${s.max_win_times_bet != null ? `${int(s.max_win_times_bet)}x bet` : "not stated"}`,
    ...(s.highest_win_seen_times_bet != null ? [`- Highest win the studio says it has seen, not a limit: ${int(s.highest_win_seen_times_bet)}x bet`] : []),
    `- Bonus buy price: ${s.bonus_buy_price_low != null ? `${s.bonus_buy_price_low}x` + (s.bonus_buy_price_high != null && s.bonus_buy_price_high !== s.bonus_buy_price_low ? ` to ${s.bonus_buy_price_high}x bet` : " bet") : "none stated"}`,
    `- Free spins: ${s.free_spins_one_in != null ? `about 1 in ${int(s.free_spins_one_in)} spins (studio's figure)` : "frequency not stated"}`,
    `- Hit rate: ${s.hit_rate_percent != null ? pct(s.hit_rate_percent) + " (studio's figure)" : "not stated"}`,
    `- Released: ${s.released ?? "not on file"}`,
  ];
  if (s.counted_by_slotaudit) {
    lines.push(`SlotAudit has also counted this game's rounds in a demo: call get_study with study "${s.slug}".`);
  } else {
    lines.push("SlotAudit has not counted this game's rounds.");
  }
  lines.push(`Studio source: ${s.studio_source}`);
  const text = lines.join("\n") + footer([s.page, s.studio_source], [`studio figures read on ${s.read_on}`]);
  return { text, data: { found: true, note: STUDIO_NOTE, ...file.slot } as unknown as Record<string, unknown> };
}

// ---------- list_studies ----------
async function loadStudies(client: SlotAuditClient): Promise<Study[]> {
  const file = await client.getJson<StudiesFile>("/data/v1/studies.json");
  if (!file || !Array.isArray(file.studies)) throw new SlotAuditError("SlotAudit's studies file has an unexpected shape.");
  return file.studies;
}

export async function listStudies(client: SlotAuditClient): Promise<ToolResult> {
  const studies = (await loadStudies(client))
    .map((s) => {
      const counted = (all: Study["modes"]) => Object.entries(all).map(([mode, m]) => ({ mode, counted_rounds: m.counted_rounds }));
      const modes = counted(s.modes), repeats = (s.repeats ?? []).map((r) => ({ modes: counted(r.modes) }));
      return {
        id: s.id, slot: s.slot, slot_slug: s.slot_slug, studio: s.studio, page: s.page, published: s.published,
        counted_rounds: [...modes, ...repeats.flatMap((r) => r.modes)].reduce((sum, m) => sum + m.counted_rounds, 0), modes, repeats,
      };
    })
    .sort((a, b) => b.published.localeCompare(a.published) || a.slot.localeCompare(b.slot));
  const rounds = studies.reduce((sum, s) => sum + s.counted_rounds, 0);
  const lines = studies.map((s) =>
    `- ${s.slot} (${s.studio}), slug ${s.slot_slug}: ${s.modes.map((m) => `${int(m.counted_rounds)} ${modeLabel(m.mode)}`).join(", ")}${s.repeats.map((r) => `; counted again: ${r.modes.map((m) => `${int(m.counted_rounds)} ${modeLabel(m.mode)}`).join(", ")}`).join("")}; published ${s.published}; ${s.page}`);
  const text = `Studies published by SlotAudit: ${studies.length}, with ${int(rounds)} counted rounds. ${STUDY_NOTE}\n${NO_RANKING_NOTE}\n${lines.join("\n")}` +
    footer(["https://slotaudit.com/studies"], studies.length ? [`newest study published ${studies[0]!.published}`] : [`checked ${today()}`]);
  return { text, data: { note: `${STUDY_NOTE} ${NO_RANKING_NOTE}`, studies_published: studies.length, counted_rounds: rounds, studies, source: "https://slotaudit.com/studies" } };
}

// ---------- get_study ----------
const TWO_COUNTS_NOTE = "Two counts of one slot. Give both when you quote one; they are never added up or averaged.";

const modesData = (modes: Study["modes"]) =>
  Object.entries(modes).map(([mode, m]) => ({
    mode, counted_rounds: m.counted_rounds, counted_return_percent: m.observed_return_percent,
    interval_95_percent: m.return_percent_interval_95, studio_stated_rtp_percent: m.stated_rtp_percent,
    middle_100_spin_return_percent: m.middle_100_spin_return_percent ?? null,
    share_of_100_spin_stretches_ahead: m.share_of_100_spin_stretches_ahead ?? null,
  }));

const studyData = (st: Study, client: SlotAuditClient) => ({
  id: st.id, slot: st.slot, slot_slug: st.slot_slug, studio: st.studio, page: st.page, published: st.published,
  rounds_csv: client.url(st.files.rounds), dataset_digest: st.dataset_digest ?? null, note: st.note ?? null,
  modes: modesData(st.modes),
  ...(st.repeats?.length ? {
    repeats: st.repeats.map((r) => ({
      registered_at: r.registered_at ?? null, rounds_csv: client.url(r.files.rounds), dataset_digest: r.dataset_digest ?? null, modes: modesData(r.modes),
    })),
    repeats_note: TWO_COUNTS_NOTE,
  } : {}),
});

const modeLines = (modes: Study["modes"]) => Object.entries(modes).map(([mode, m]) =>
  `- ${modeLabel(mode)}: ${int(m.counted_rounds)} counted rounds, counted return ${pct(m.observed_return_percent)}` +
  (m.return_percent_interval_95 ? ` (95% interval ${num(m.return_percent_interval_95[0])}% to ${pct(m.return_percent_interval_95[1])})` : "") +
  (m.stated_rtp_percent != null ? `; studio states ${pct(m.stated_rtp_percent)}` : "; the demo states no RTP for this way of playing (get_slot has the studio's figure for the slot)") +
  (m.middle_100_spin_return_percent != null ? `; the middle 100-spin stretch gave back ${m.middle_100_spin_return_percent}% of its stake` + (m.share_of_100_spin_stretches_ahead != null ? ` and ${Math.round(m.share_of_100_spin_stretches_ahead * 100)}% of 100-spin stretches ended ahead` : "") : ""));

export async function getStudy(client: SlotAuditClient, key: string): Promise<ToolResult> {
  const k = key.trim().toLowerCase();
  const studies = await loadStudies(client);
  let hits = studies.filter((s) => s.id.toLowerCase() === k);
  if (!hits.length) hits = studies.filter((s) => s.slot_slug.toLowerCase() === k);
  hits.sort((a, b) => b.published.localeCompare(a.published));
  if (!hits.length) {
    return {
      text: `SlotAudit has no counted study for "${key}". list_studies names the slots that were counted; get_slot gives the studio's stated figures.` +
        footer(["https://slotaudit.com/studies"], [`checked ${today()}`]),
      data: { found: false, key, source: "https://slotaudit.com/studies", checked_on: today() },
    };
  }
  const blocks = hits.map((st) => {
    const lines = [`${st.slot} (${st.studio}), study published ${st.published}: ${st.page}`];
    lines.push(...modeLines(st.modes));
    if (st.note) lines.push(st.note);
    lines.push(`Every counted round: ${client.url(st.files.rounds)}`);
    for (const r of st.repeats ?? []) {
      lines.push(`${st.slot} was counted again${r.registered_at ? `, registered ${r.registered_at.slice(0, 10)}` : ""}:`, ...modeLines(r.modes), `Every round of that count: ${client.url(r.files.rounds)}`, TWO_COUNTS_NOTE);
    }
    return lines.join("\n");
  });
  const text = `${STUDY_NOTE} ${RANGE_NOTE}\n\n${blocks.join("\n\n")}` +
    footer(hits.map((h) => h.page), hits.map((h) => `published ${h.published}`));
  return { text, data: { found: true, note: `${STUDY_NOTE} ${RANGE_NOTE}`, studies: hits.map((h) => studyData(h, client)) } };
}

// ---------- casino helpers ----------
const COUNTRY_ALIASES: Record<string, string> = {
  uk: "united-kingdom", gb: "united-kingdom", "great-britain": "united-kingdom", britain: "united-kingdom", england: "united-kingdom",
  nl: "netherlands", holland: "netherlands", "the-netherlands": "netherlands",
  de: "germany", deutschland: "germany", se: "sweden", dk: "denmark",
  on: "ontario", canada: "ontario",
};
const slugify = (s: string) => normalise(s).replace(/ /g, "-");
const rowSlotSlug = (r: CasinoRow) => r.id.split("/").slice(2).join("/");

export interface Totals {
  figures_read: number;
  figures_compared: number;
  below_top: number;
  casinos_read: number;
  casinos_compared: number;
  counted_once_rows_left_out: number;
}
export function totalsOf(rows: CasinoRow[]): Totals {
  const counted = rows.filter((r) => !r.counted_once_with);
  const compared = counted.filter((r) => r.compared);
  return {
    figures_read: counted.length,
    figures_compared: compared.length,
    below_top: compared.filter((r) => r.below_top === true).length,
    casinos_read: new Set(counted.map((r) => r.domain)).size,
    casinos_compared: new Set(compared.map((r) => r.domain)).size,
    counted_once_rows_left_out: rows.length - counted.length,
  };
}

function resolveCountry(rows: CasinoRow[], input: string): string | null {
  const k = slugify(input);
  const slugs = new Set(rows.map((r) => r.country));
  if (slugs.has(k)) return k;
  const alias = COUNTRY_ALIASES[k];
  if (alias && slugs.has(alias)) return alias;
  for (const r of rows) if (slugify(r.country_name) === k) return r.country;
  return null;
}

const dateRange = (rows: CasinoRow[]) => {
  const d = rows.map((r) => r.checked).sort();
  return d.length ? (d[0] === d[d.length - 1] ? [d[0]!] : [d[0]!, d[d.length - 1]!]) : [];
};

// ---------- casino_figures ----------
export async function casinoFigures(
  client: SlotAuditClient, country: string, slotSlug?: string, limit = 15,
): Promise<ToolResult> {
  const file = await client.getJson<CasinoFile>("/data/v1/casino-figures.json");
  if (!file || !Array.isArray(file.figures)) throw new SlotAuditError("SlotAudit's casino figures file has an unexpected shape.");
  const all = file.figures;
  const slug = resolveCountry(all, country);
  if (!slug) {
    const names = [...new Set(all.map((r) => `${r.country_name} (${r.country})`))];
    return {
      text: `SlotAudit has no casino figures for "${country}". Countries with figures: ${names.join(", ")}.` +
        footer(["https://slotaudit.com/casinos"], [`checked ${today()}`]),
      data: { found: false, country, available: names, source: "https://slotaudit.com/casinos", checked_on: today() },
    };
  }
  const inCountry = all.filter((r) => r.country === slug);
  const head = inCountry[0]!;
  const wanted = slotSlug?.trim().toLowerCase();
  const rows = wanted ? inCountry.filter((r) => rowSlotSlug(r) === wanted) : inCountry;
  const countryTotals = totalsOf(inCountry);
  const slotTotals = wanted ? totalsOf(rows) : undefined;
  const sorted = [...rows].sort((a, b) => (b.cost_per_100_credits ?? -1) - (a.cost_per_100_credits ?? -1) || a.casino.localeCompare(b.casino));
  const shown = sorted.slice(0, Math.max(1, Math.min(limit, 30)));
  const cap = (n: number) => `${n}`;
  const lines = [
    `${CASINO_NOTE} Licensed casinos in ${head.country_name} (${head.regulator}), as printed on their own public pages.`,
    `Country totals (rows marked counted-once left out): figures read at ${plural(countryTotals.casinos_read, "casino")}; ${cap(countryTotals.figures_compared)} compared with the studio's top figure at ${plural(countryTotals.casinos_compared, "casino")}, ${cap(countryTotals.below_top)} below it.`,
  ];
  if (wanted) {
    lines.push(
      rows.length
        ? `For ${rows[0]!.slot}: ${slotTotals!.figures_compared} figures compared, ${slotTotals!.below_top} below the studio's top figure.`
        : `No casino in ${head.country_name} states a figure for "${wanted}" in SlotAudit's data.`,
    );
  }
  for (const r of shown) {
    lines.push(
      `- ${r.casino} (${r.domain}), ${r.slot}: states ${r.stated_as_printed ?? pct(r.stated_rtp)}` +
        `; studio's top ${r.studio_top_rtp != null ? pct(r.studio_top_rtp) : "not on file"}` +
        (r.cost_per_100_credits != null && r.below_top ? `; ${num(r.cost_per_100_credits)} credit${r.cost_per_100_credits === 1 ? "" : "s"} more average loss per 100 wagered, over a long run` : "") +
        `; read ${r.checked}; ${r.casino_page}` + (r.counted_once_with ? ` (counted once with ${r.counted_once_with})` : ""),
    );
  }
  if (sorted.length > shown.length) lines.push(`${sorted.length - shown.length} more rows not shown (raise limit, max 30).`);
  const dates = dateRange(rows.length ? rows : inCountry);
  const text = lines.join("\n") + footer([head.country_page, ...(wanted && rows[0] ? [rows[0].slot_page] : [])], dates.map((d) => `read ${d}`));
  return {
    text,
    data: {
      found: true, note: CASINO_NOTE, country: slug, country_name: head.country_name, regulator: head.regulator,
      country_page: head.country_page, read_dates: dates, country_totals: countryTotals,
      ...(slotTotals ? { slot_slug: wanted, slot_totals: slotTotals } : {}),
      rows_shown: shown.map((r) => ({
        id: r.id, casino: r.casino, domain: r.domain, slot: r.slot, slot_page: r.slot_page,
        stated_as_printed: r.stated_as_printed, stated_rtp: r.stated_rtp, studio_top_rtp: r.studio_top_rtp,
        state: r.state, below_top: r.below_top, cost_per_100_credits: r.cost_per_100_credits,
        read_on: r.checked, casino_page: r.casino_page, counted_once_with: r.counted_once_with,
      })),
      rows_not_shown: sorted.length - shown.length,
    },
  };
}

// ---------- list_markets ----------
export async function listMarkets(client: SlotAuditClient): Promise<ToolResult> {
  const file = await client.getJson<CasinoFile>("/data/v1/casino-figures.json");
  if (!file || !Array.isArray(file.figures)) throw new SlotAuditError("SlotAudit's casino figures file has an unexpected shape.");
  const byCountry = new Map<string, CasinoRow[]>();
  for (const r of file.figures) byCountry.set(r.country, [...(byCountry.get(r.country) ?? []), r]);
  const markets = [...byCountry.entries()].map(([slug, rows]) => ({
    country: slug, country_name: rows[0]!.country_name, regulator: rows[0]!.regulator,
    page: rows[0]!.country_page, read_dates: dateRange(rows), ...totalsOf(rows),
  })).sort((a, b) => a.country_name.localeCompare(b.country_name));
  const dates = dateRange(file.figures);
  const text = `${CASINO_NOTE} Countries with casino-stated RTP figures:\n` +
    markets.map((m) => `- ${m.country_name} (${m.country}), ${m.regulator}: figures read at ${plural(m.casinos_read, "casino")}; ${m.figures_compared} compared at ${plural(m.casinos_compared, "casino")}, ${m.below_top} below the studio's top figure; read ${m.read_dates.join(" to ")}; ${m.page}`).join("\n") +
    footer(["https://slotaudit.com/casinos", ...markets.map((m) => m.page)], dates.map((d) => `read ${d}`));
  return { text, data: { note: CASINO_NOTE, markets, read_dates: dates, source: "https://slotaudit.com/casinos" } };
}
