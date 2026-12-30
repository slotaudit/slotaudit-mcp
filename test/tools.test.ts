import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { SlotAuditClient, NotFoundError, SlotAuditError } from "../src/client.js";
import { casinoFigures, findSlot, getSlot, getStudy, listMarkets, listStudies, totalsOf, STUDY_NOTE, RANGE_NOTE, NO_RANKING_NOTE, CASINO_NOTE } from "../src/tools.js";
import type { CasinoFile, StudiesFile } from "../src/types.js";
import { startFixtureServer, type FixtureServer } from "./helpers.js";

let fx: FixtureServer;
let client: SlotAuditClient;
before(async () => { fx = await startFixtureServer(); client = new SlotAuditClient({ baseUrl: fx.url }); });
after(async () => { await fx.close(); });

const hasUrlAndDate = (text: string) =>
  /https:\/\/slotaudit\.com(\/\S*)?/.test(text) && /\b20\d\d-\d\d-\d\d\b/.test(text);

test("find_slot: name -> candidates, at most 5, each with a games page", async () => {
  const r = await findSlot(client, "gates of olympus");
  const c = r.data.candidates as { slug: string; page: string }[];
  assert.ok(c.length >= 1 && c.length <= 5);
  assert.equal(c[0]!.slug, "gates-of-olympus");
  for (const x of c) assert.equal(x.page, `https://slotaudit.com/games/${x.slug}`);
  assert.ok(hasUrlAndDate(r.text), r.text);
});

test("find_slot: a broad query never returns more than 5 and only slug/name/studio/page", async () => {
  const r = await findSlot(client, "s");
  assert.ok((r.data.candidates as unknown[]).length <= 5);
  const r2 = await findSlot(client, "pragmatic");
  assert.deepEqual((r2.data.candidates as unknown[]), []); // studio names are not searched
  for (const cnd of (await findSlot(client, "big bass")).data.candidates as object[]) {
    assert.deepEqual(Object.keys(cnd).sort(), ["name", "page", "slug", "studio"]);
  }
});

test("find_slot: no match says so and still cites slotaudit.com and a date", async () => {
  const r = await findSlot(client, "zzzz nothing");
  assert.deepEqual(r.data.candidates, []);
  assert.match(r.text, /No slot on SlotAudit matches/);
  assert.ok(hasUrlAndDate(r.text));
});

test("get_slot: studio figures with page, source and read date", async () => {
  const r = await getSlot(client, "gates-of-olympus-1000");
  assert.equal(r.data.found, true);
  assert.match(r.text, /Figures as the studio states them/);
  assert.match(r.text, /call get_study with study "gates-of-olympus-1000"/); // counted_by_slotaudit true
  assert.match(r.text, /studio figures read on 2026-12-16/);
  assert.match(r.text, /pragmaticplay\.com/);
  assert.ok(hasUrlAndDate(r.text));
});

test("get_slot: not counted slot does not point to get_study", async () => {
  const r = await getSlot(client, "starburst");
  assert.match(r.text, /has not counted/);
  assert.doesNotMatch(r.text, /call get_study/);
});

test("get_slot: a max exposure is named as one, and the alternative and German RTP are said apart", async () => {
  const r = await getSlot(client, "fixture-exposure");
  assert.match(r.text, /Max exposure \(the source's own term for the most one round pays\): 20,000x bet/);
  assert.doesNotMatch(r.text, /Max win/);
  assert.match(r.text, /alternative RTP, a version a casino can choose: 94\.1/);
  assert.match(r.text, /German RTP, the version for Germany: 88\.5/);
});

test("get_slot: the highest win a studio has seen is not shown as a max win", async () => {
  const r = await getSlot(client, "fixture-highest-seen");
  assert.match(r.text, /Max win: not stated/);
  assert.match(r.text, /Highest win the studio says it has seen, not a limit: 6,420x bet/);
});

test("get_slot: 404 gives a clear 'no page' answer", async () => {
  const r = await getSlot(client, "does-not-exist");
  assert.equal(r.data.found, false);
  assert.match(r.text, /SlotAudit has no page for "does-not-exist"/);
  assert.ok(hasUrlAndDate(r.text));
  assert.ok(!r.isError);
});

test("get_slot: path-traversal style slugs are rejected before any request", async () => {
  fx.hits.clear();
  const r = await getSlot(client, "../studies");
  assert.ok(r.isError);
  assert.equal(fx.hits.size, 0);
});

const studiesFile = JSON.parse(fs.readFileSync("test/fixtures/data/v1/studies.json", "utf8")) as StudiesFile;

test("list_studies: every study once, newest first, with its rounds per way of playing", async () => {
  const r = await listStudies(client);
  const list = r.data.studies as { id: string; slot_slug: string; published: string; page: string; counted_rounds: number; modes: { mode: string; counted_rounds: number }[] }[];
  assert.deepEqual(list.map((s) => s.id).sort(), studiesFile.studies.map((s) => s.id).sort());
  assert.deepEqual(list.map((s) => s.published), list.map((s) => s.published).sort().reverse());
  let all = 0;
  for (const s of list) {
    const source = studiesFile.studies.find((x) => x.id === s.id)!;
    const rounds = Object.values(source.modes).reduce((sum, m) => sum + m.counted_rounds, 0);
    all += rounds;
    assert.equal(s.counted_rounds, rounds, s.id);
    assert.deepEqual(s.modes.map((m) => m.mode), Object.keys(source.modes));
    assert.ok(r.text.includes(`slug ${s.slot_slug}: `) && r.text.includes(`published ${s.published}; ${s.page}`), s.id);
  }
  assert.equal(r.data.counted_rounds, all);
  assert.ok(r.text.startsWith(`Studies published by SlotAudit: ${list.length}, with ${all.toLocaleString("en-US")} counted rounds.`), r.text);
  assert.match(r.text, /50,000 standard, 50,000 ante, 1,000 bonus buy, 1,000 super bonus buy; published 2026-12-17/);
  assert.ok(hasUrlAndDate(r.text));
});

const countedTwice = JSON.parse(fs.readFileSync("test/fixtures/study-counted-twice.json", "utf8")) as StudiesFile["studies"][number];
const withTwice = (study = countedTwice) => new SlotAuditClient({ baseUrl: "http://fixture.invalid", fetchImpl: async () => new Response(JSON.stringify({ studies: [study] })) });

test("a slot that was counted twice: both counts, each with its own figures, and never one figure of the two", async () => {
  const r = await getStudy(withTwice(), "big-bass-bonanza-1000");
  assert.match(r.text, /- standard: 50,000 counted rounds, counted return 122\.14%/i);
  assert.match(r.text, /was counted again, registered 2026-12-29:\n- .*50,000 counted rounds, counted return 91\.7%/i);
  assert.match(r.text, /never added up or averaged/);
  assert.doesNotMatch(r.text, /106\.92|100,000/);
  const [study] = r.data.studies as { modes: unknown[]; repeats: { modes: { counted_return_percent: number }[]; rounds_csv: string }[] }[];
  assert.equal(study!.modes.length, 3);
  assert.equal(study!.repeats[0]!.modes[0]!.counted_return_percent, 91.7014);
  assert.notEqual(study!.repeats[0]!.rounds_csv, countedTwice.files.rounds);
  const list = await listStudies(withTwice());
  assert.equal(list.data.counted_rounds, 102000);
  assert.match(list.text, /counted again: 50,000/);
});

test("get_study: the sentence the page puts beside a return comes along when the file has one", async () => {
  assert.match((await getStudy(withTwice({ ...countedTwice, note: "Ten bonuses carry the first count." }), "big-bass-bonanza-1000")).text, /Ten bonuses carry the first count\./);
});

test("list_studies: gives no return, and says why", async () => {
  const r = await listStudies(client);
  assert.ok(r.text.includes(NO_RANKING_NOTE) && r.text.includes(STUDY_NOTE));
  assert.doesNotMatch(r.text, /%/);
  assert.doesNotMatch(JSON.stringify(r.data), /percent|interval|rtp/i);
});

test("list_studies: every slug it names is one get_study knows", async () => {
  for (const s of (await listStudies(client)).data.studies as { slot_slug: string }[]) {
    assert.equal((await getStudy(client, s.slot_slug)).data.found, true, s.slot_slug);
  }
});

test("get_study: by slot slug, counted figures per mode with rounds.csv", async () => {
  const r = await getStudy(client, "sweet-bonanza-1000");
  const s = (r.data.studies as { modes: unknown[]; rounds_csv: string; published: string; page: string }[])[0]!;
  assert.equal(s.modes.length, 4);
  assert.match(s.rounds_csv, /rounds\.csv$/);
  assert.match(r.text, new RegExp(STUDY_NOTE.replace(/[.]/g, "\\.")));
  assert.ok(r.text.includes(RANGE_NOTE));
  assert.match(r.text, /50,000 counted rounds/);
  assert.match(r.text, /bonus buy: 1,000 counted rounds/);
  assert.match(r.text, /published 2026-12-17/);
  assert.match(r.text, /- standard: [^\n]*the middle 100-spin stretch gave back 79% of its stake and 24% of 100-spin stretches ended ahead/i);
  const modes = s.modes as { mode: string; middle_100_spin_return_percent: number | null }[];
  assert.equal(modes.find((m) => m.mode === "bonus_buy")?.middle_100_spin_return_percent, null);
  assert.ok(hasUrlAndDate(r.text));
});

test("get_study: by study id; unknown key says no study", async () => {
  const id = "gates-of-olympus-1000-standard-v-ante";
  const r = await getStudy(client, id);
  assert.equal((r.data.studies as { id: string }[])[0]!.id, id);
  const none = await getStudy(client, "no-such-slot");
  assert.equal(none.data.found, false);
  assert.match(none.text, /no counted study/);
  assert.match(none.text, /list_studies/);
  assert.ok(hasUrlAndDate(none.text));
});

test("get_study: where the demo states no RTP it says so, and never 'not on file'", async () => {
  const one = structuredClone(studiesFile.studies[0]!);
  for (const m of Object.values(one.modes)) m.stated_rtp_percent = null;
  const c = new SlotAuditClient({ baseUrl: "http://fixture.invalid", fetchImpl: async () => new Response(JSON.stringify({ studies: [one] })) });
  const r = await getStudy(c, one.id);
  assert.match(r.text, /the demo states no RTP for this way of playing \(get_slot has the studio's figure for the slot\)/);
  assert.doesNotMatch(r.text, /studio states|not on file/);
});

const figures = JSON.parse(fs.readFileSync("test/fixtures/data/v1/casino-figures.json", "utf8")) as CasinoFile;

test("casino_figures: totals computed from rows, counted_once_with rows excluded", async () => {
  const r = await casinoFigures(client, "Germany");
  const rows = figures.figures.filter((x) => x.country === "germany");
  const dup = rows.filter((x) => x.counted_once_with).length;
  assert.ok(dup > 0, "fixture must contain duplicate rows for this test");
  const t = r.data.country_totals as { figures_read: number; figures_compared: number; below_top: number; counted_once_rows_left_out: number };
  assert.equal(t.counted_once_rows_left_out, dup);
  assert.equal(t.figures_read, rows.length - dup);
  const expectCompared = rows.filter((x) => !x.counted_once_with && x.compared).length;
  const expectBelow = rows.filter((x) => !x.counted_once_with && x.compared && x.below_top).length;
  assert.equal(t.figures_compared, expectCompared);
  assert.equal(t.below_top, expectBelow);
  assert.equal(totalsOf(rows).figures_compared, expectCompared);
  assert.match(r.text, new RegExp(CASINO_NOTE.replace(/[.]/g, "\\.")));
  assert.ok(hasUrlAndDate(r.text));
  assert.match(r.text, /https:\/\/slotaudit\.com\/casinos\/germany/);
});

test("casino_figures: totals match the file's own country totals where the file has them", async () => {
  const own = (figures.totals as { countries: Record<string, { figures_compared: number; below_top: number }> }).countries;
  for (const [slug, o] of Object.entries(own)) {
    const mine = totalsOf(figures.figures.filter((x) => x.country === slug));
    assert.equal(mine.figures_compared, o.figures_compared, slug);
    assert.equal(mine.below_top, o.below_top, slug);
  }
});

test("casino_figures: country aliases and one-slot filter", async () => {
  const uk = await casinoFigures(client, "UK");
  assert.equal(uk.data.country, "united-kingdom");
  const one = await casinoFigures(client, "netherlands", "big-bass-bonanza");
  const shown = one.data.rows_shown as { slot: string }[];
  assert.ok(shown.length >= 1);
  for (const x of shown) assert.match(x.slot, /Big Bass Bonanza/i);
  assert.ok(one.data.slot_totals);
  assert.ok(hasUrlAndDate(one.text));
});

test("casino_figures: row listing is capped; unknown country answers with available ones", async () => {
  const r = await casinoFigures(client, "sweden", undefined, 3);
  assert.equal((r.data.rows_shown as unknown[]).length, 3);
  assert.ok((r.data.rows_not_shown as number) > 0);
  const bad = await casinoFigures(client, "atlantis");
  assert.equal(bad.data.found, false);
  assert.match(bad.text, /Sweden/);
  assert.ok(hasUrlAndDate(bad.text));
});

test("list_markets: every country with counts, pages and dates", async () => {
  const r = await listMarkets(client);
  const m = r.data.markets as { country: string; page: string; figures_compared: number }[];
  assert.equal(m.length, 6);
  for (const x of m) assert.match(x.page, /^https:\/\/slotaudit\.com\/casinos(\/|$)/);
  assert.ok(hasUrlAndDate(r.text));
  assert.match(r.text, /Stated by the casino, not measured/);
});

test("client: caches responses for the TTL", async () => {
  const c = new SlotAuditClient({ baseUrl: fx.url });
  fx.hits.clear();
  await c.getJson("/data/v1/studies.json");
  await c.getJson("/data/v1/studies.json");
  assert.equal(fx.hits.get("/data/v1/studies.json"), 1);
  let t = 0;
  const c2 = new SlotAuditClient({ baseUrl: fx.url, ttlMs: 100, now: () => t });
  fx.hits.clear();
  await c2.getJson("/data/v1/studies.json"); t = 500; await c2.getJson("/data/v1/studies.json");
  assert.equal(fx.hits.get("/data/v1/studies.json"), 2);
});

test("client: 404 -> NotFoundError, timeout and network failure -> clear SlotAuditError", async () => {
  await assert.rejects(client.getJson("/data/v1/slots/nope.json"), NotFoundError);
  const slow = new SlotAuditClient({
    baseUrl: "http://example.invalid", timeoutMs: 20,
    fetchImpl: (_u, init) => new Promise((_res, rej) => { init?.signal?.addEventListener("abort", () => rej(init.signal!.reason)); }),
  });
  await assert.rejects(slow.getJson("/x.json"), (e: Error) => e instanceof SlotAuditError && /did not answer/.test(e.message));
  const down = new SlotAuditClient({ baseUrl: "http://127.0.0.1:1", timeoutMs: 2000 });
  await assert.rejects(down.getJson("/x.json"), (e: Error) => e instanceof SlotAuditError && /Could not reach/.test(e.message));
});
