// Fetches the outage feed once and adds the result to the data folder.
// Usage: node check.mjs [data folder]     (no dependencies)
//   checks/YYYY-MM-DD.jsonl  one line per check, by UTC day
//   checks/YYYY-MM.jsonl     a finished month in one file, so the page needs fewer downloads
//   outages/YYYY-MM.json     outages listed during that month, with every version of the utility's note
//   index.json               which files the page should load
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const FEED = 'https://outagemap-data.cloud.coop/tannerelectric/Hosted_Outage_Map/summary.json';
const readJson = (file, fallback) => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback;

export function toCheck(t, feed) {
  if (!Array.isArray(feed.outages)) throw new Error('Unexpected feed format: no outages list');
  const set = feed.regionDataSets?.find(s => s.id === 'Serv_Terr');
  return {
    t, feed_updated: feed.lastUpdate ?? null, served: feed.totalServed ?? null,
    customers_out: feed.outages.reduce((n, o) => n + (o.nbrOut ?? 0), 0), outage_count: feed.outages.length,
    areas: (set?.regions ?? []).map(r => ({ name: r.id ?? 'Unassigned', out: r.numberOut ?? 0, served: r.numberServed ?? null })),
  };
}

export function writeIndex(dir) {
  const names = fs.readdirSync(path.join(dir, 'checks')).sort();
  const days = names.filter(n => /^\d{4}-\d\d-\d\d\.jsonl$/.test(n));
  const latestMonth = days.at(-1)?.slice(0, 7);
  for (const month of new Set(days.map(d => d.slice(0, 7)))) {
    const file = path.join(dir, 'checks', month + '.jsonl');
    if (month !== latestMonth && !fs.existsSync(file))
      fs.writeFileSync(file, days.filter(d => d.startsWith(month)).map(d => fs.readFileSync(path.join(dir, 'checks', d), 'utf8')).join(''));
  }
  const checks = [...new Set(days.map(d => d.startsWith(latestMonth) ? d : d.slice(0, 7) + '.jsonl'))];
  const outages = fs.readdirSync(path.join(dir, 'outages')).filter(n => n.endsWith('.json')).sort();
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ checks, outages }, null, 1) + '\n');
}

export function record(dir, t, feed) {
  const check = toCheck(t, feed);
  for (const sub of ['checks', 'outages']) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  const iso = new Date(t).toISOString(), month = iso.slice(0, 7);
  fs.appendFileSync(path.join(dir, 'checks', iso.slice(0, 10) + '.jsonl'), JSON.stringify(check) + '\n');

  // An outage that runs into a new month keeps its start and peak from the month before.
  const file = path.join(dir, 'outages', month + '.json');
  const before = fs.readdirSync(path.join(dir, 'outages')).filter(n => n.endsWith('.json') && n < month + '.json').sort().at(-1);
  const old = before ? readJson(path.join(dir, 'outages', before), {}) : {};
  const all = readJson(file, {});
  for (const o of feed.outages) {
    const known = all[o.id] ?? old[o.id], n = o.nbrOut ?? 0;
    const comment = o.comment ?? null, notes = [...(known?.notes ?? [])];
    if (comment !== (notes.at(-1)?.comment ?? null)) notes.push({ t, comment });
    all[o.id] = {
      id: String(o.id), first_seen: known?.first_seen ?? t, last_seen: t, time_off: o.timeOff ?? null,
      customers: n, peak: Math.max(n, known?.peak ?? 0), cause: o.cause ?? null, comment, planned: !!o.planned, x: o.x ?? null, y: o.y ?? null, notes,
    };
  }
  fs.writeFileSync(file, JSON.stringify(all, null, 1) + '\n');
  writeIndex(dir);
  return check;
}

async function fetchFeed(tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(FEED, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`Feed returned HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (i === tries) throw e;
      console.warn(`Attempt ${i} failed: ${e.message}`);
      await new Promise(r => setTimeout(r, 10_000));
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const feed = await fetchFeed();
  const c = record(process.argv[2] ?? 'data', Date.now(), feed);
  console.log(`${c.customers_out} customers out, ${c.outage_count} outages`);
}
