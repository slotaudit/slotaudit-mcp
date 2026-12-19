// Dev helper: rebuilds test/fixtures from local copies of SlotAudit files.
// usage: node scripts/build-fixtures.mjs <studies-dir> <monitor.json> <search-index.json>
import fs from "node:fs";
import path from "node:path";
const [studiesDir, monitorFile, indexFile] = process.argv.slice(2);
const out = "test/fixtures";
const BASE = "https://slotaudit.com";

// The pages' rule: consecutive runs of 100 paid rounds of one mode, file order, median with linear interpolation.
function middleOf(file, mode, base) {
  const rows = fs.readFileSync(file, "utf8").trim().split(/\r?\n/).slice(1).map((l) => l.split(",")).filter((c) => c[0] === mode).map((c) => ({ cost: Number(c[3]), paid: Number(c[4]) }));
  if (rows[0].cost >= 10 * base) return { middle_100_spin_return_percent: null, share_of_100_spin_stretches_ahead: null };
  const out = [];
  for (let i = 0; i + 100 <= rows.length; i += 100) { let c = 0, p = 0; for (let j = i; j < i + 100; j++) { c += rows[j].cost; p += rows[j].paid; } out.push(100 * p / c); }
  out.sort((a, b) => a - b);
  const at = (out.length - 1) / 2, lo = Math.floor(at), median = out[lo] + (out[Math.ceil(at)] - out[lo]) * (at - lo);
  return { middle_100_spin_return_percent: Math.round(median), share_of_100_spin_stretches_ahead: Number((out.filter((v) => v >= 100).length / out.length).toFixed(4)) };
}

const studies = [];
for (const id of fs.readdirSync(studiesDir).sort()) {
  const dir = path.join(studiesDir, id);
  const readme = fs.readFileSync(path.join(dir, "README.md"), "utf8");
  const analysis = JSON.parse(fs.readFileSync(path.join(dir, "analysis.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  const title = readme.split("\n")[0].replace(/^#\s*/, "");
  const published = /SlotAudit, (\d{4}-\d{2}-\d{2})\./.exec(readme)[1];
  const studio = /\*\*[^*]+\*\* by ([^:]+):/.exec(readme)?.[1] ?? "Pragmatic Play";
  const modes = {};
  for (const [mode, m] of Object.entries(analysis.modes)) {
    modes[mode] = {
      counted_rounds: m.acceptedRounds,
      stated_rtp_percent: Number(manifest.measurement.rtp.percentByMode[mode]),
      observed_return_percent: m.observedReturnPercent,
      return_percent_interval_95: m.returnPercentInterval95,
      ...middleOf(path.join(dir, "rounds.csv"), mode, Number(manifest.cohorts.baseStake)),
    };
  }
  studies.push({
    id, slot: title.split(":")[0], slot_slug: manifest.gameSlug, studio,
    page: `${BASE}/studies/${id}`, published,
    dataset_digest: manifest.protocolSha256,
    files: { folder: `${BASE}/data/studies/${id}/`, rounds: `${BASE}/data/studies/${id}/rounds.csv`,
      analysis: `${BASE}/data/studies/${id}/analysis.json`, manifest: `${BASE}/data/studies/${id}/manifest.json` },
    modes,
  });
}
fs.mkdirSync(path.join(out, "data/v1"), { recursive: true });
fs.writeFileSync(path.join(out, "data/v1/studies.json"), JSON.stringify({ studies }, null, 1));

const mon = JSON.parse(fs.readFileSync(monitorFile, "utf8"));
const figures = mon.observations.map((o) => ({ ...o, read_times: null, page_sha256: null, archived_copy: null }));
fs.writeFileSync(path.join(out, "data/v1/casino-figures.json"),
  JSON.stringify({ reading_rules: mon.reading_rules, totals: mon.totals, figures }, null, 1));

const idx = JSON.parse(fs.readFileSync(indexFile, "utf8"));
const keep = new Set(["gates-of-olympus-1000", "sweet-bonanza-1000", "big-bass-bonanza"]);
const slots = idx.slots.slice(0, 20);
for (const s of idx.slots) if (keep.has(s.s) && !slots.includes(s)) slots.push(s);
fs.writeFileSync(path.join(out, "search-index.json"), JSON.stringify({ slots, pages: [] }, null, 1));
console.log(studies.length, "studies;", figures.length, "figures;", slots.length, "index entries");
