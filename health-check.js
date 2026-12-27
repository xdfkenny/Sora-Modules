#!/usr/bin/env node
/* Automated module health check.
 *
 * Runs the same Sora contract pipeline as server.js (search -> details ->
 * episodes/stream, chapters/text, chapters/images) against every active
 * module in modules.json and writes module-status.json with
 * { status: "working" | "broken" | "unknown", lastChecked } per module.
 *
 * Usage:
 *   node health-check.js
 *   HEALTH_FILTER='hydrahd|anidb' HEALTH_CONCURRENCY=2 node health-check.js
 *   HEALTH_LIMIT=5 node health-check.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const {
  runMediaTest,
  withTimeout,
  localPathFromOurRawUrl,
  isStremioManifest
} = require('./server.js');

const ROOT = __dirname;
const OUT_FILE = process.env.HEALTH_OUT || path.join(ROOT, 'module-status.json');
const CONCURRENCY = Math.max(1, parseInt(process.env.HEALTH_CONCURRENCY || '6', 10));
const MODULE_TIMEOUT = Math.max(10000, parseInt(process.env.HEALTH_TIMEOUT_MS || '110000', 10));
const FILTER = process.env.HEALTH_FILTER ? new RegExp(process.env.HEALTH_FILTER, 'i') : null;
const LIMIT = process.env.HEALTH_LIMIT ? Math.max(0, parseInt(process.env.HEALTH_LIMIT, 10)) : 0;
const SKIP_CUFIY = process.env.HEALTH_SKIP_CUFIY === '1';
const CHECK_EXTERNAL = process.env.HEALTH_EXTERNAL === '1';

const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'modules.json'), 'utf8'));
const allEntries = index.modules || [];
let entries = allEntries;
if (FILTER) entries = entries.filter(e => FILTER.test(e.id) || FILTER.test(e.name || ''));
if (LIMIT) entries = entries.slice(0, LIMIT);

// Explicit fallback manifest URLs for cufiy-bridge.json entries that don't
// match a module in modules.json (library.cufiy.net is currently offline).
const CUFIY_NAME_ALIASES = {
  'onigashimapaced': 'onigashima'
};

const CUFIY_MANIFEST_OVERRIDES = {
  'aniclipse': { manifestUrl: 'https://raw.githubusercontent.com/MXFia19/module-sora/main/aniclipse/aniclipse.json', sampleQuery: 'one piece' },
  'anikura': { manifestUrl: 'https://raw.githubusercontent.com/MXFia19/module-sora/main/anikura/anikura.json', sampleQuery: 'one piece' },
  'animesalt': { manifestUrl: 'https://raw.githubusercontent.com/MXFia19/module-sora/main/animesalt/animesalt.json', sampleQuery: 'one piece' },
  'bingebox': { manifestUrl: 'https://raw.githubusercontent.com/MXFia19/module-sora/main/bingebox/bingebox.json', sampleQuery: 'one piece' },
  'livewatch': { manifestUrl: 'https://raw.githubusercontent.com/MXFia19/module-sora/main/livewatch/livewatch.json', sampleQuery: 'one piece' },
  'vidhawk': { manifestUrl: 'https://raw.githubusercontent.com/MXFia19/module-sora/main/vidhawk/vidhawk.json', sampleQuery: 'one piece' },
  'vidrift': { manifestUrl: 'https://raw.githubusercontent.com/MXFia19/module-sora/main/vidrift/vidrift.json', sampleQuery: 'one piece' },
  'animecloud': { manifestUrl: 'https://raw.githubusercontent.com/cheikhhachem/media-extentions/master/sora/animecloud/animecloud.json', sampleQuery: 'one piece' },
  'okanime': { manifestUrl: 'https://raw.githubusercontent.com/cheikhhachem/media-extentions/master/sora/okanime/okanime.json', sampleQuery: 'one piece' },
  'jkanime': { manifestUrl: 'https://raw.githubusercontent.com/alexrica/sora-modules/main/jkanime/module.json', sampleQuery: 'one piece' },
  'kawaiianime': { manifestUrl: 'https://raw.githubusercontent.com/3FrotoDev/kawaiianime/main/kawaiianime.json', sampleQuery: 'one piece' },
  'mangaworldnovels': { manifestUrl: 'https://raw.githubusercontent.com/Soony5/MangaWorld/main/mangaworld.json', sampleQuery: 'one piece' }
};

function normName(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function readLocalManifest(entry) {
  const p = localPathFromOurRawUrl(entry.manifestUrl);
  if (!p || !fs.existsSync(p)) return null;
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; }
}

function contractOf(entry, manifest) {
  if (isStremioManifest(manifest)) return 'stremio';
  const type = String((manifest && manifest.type) || entry.category || '').toLowerCase();
  if ((manifest && manifest.novel === true) || type.includes('novel')) return 'novel';
  if ((manifest && manifest.manga === true) || type === 'mangas' || type.includes('manga')) return 'manga';
  return 'video';
}

function stepOk(step) { return !!(step && step.ok === true); }

function firstError(result) {
  const names = ['search', 'details', 'episodes', 'stream', 'chapters', 'text', 'images'];
  for (const n of names) {
    const s = result && result[n];
    if (s && (s.ok === false || (n === 'search' && !(s.count > 0)))) {
      return { step: n, error: s.error || (n === 'search' ? 'no search results' : 'failed') };
    }
  }
  return null;
}

function evaluate(contract, result) {
  if (!result) return { ok: false, step: 'module', error: 'empty result' };

  if (!stepOk(result.search)) return { ok: false, step: 'search', error: (result.search && result.search.error) || 'search failed' };
  if (!(result.search.count > 0)) return { ok: false, step: 'search', error: 'no search results' };
  if (!stepOk(result.details)) return { ok: false, step: 'details', error: (result.details && result.details.error) || 'details failed' };

  if (contract === 'novel') {
    if (!stepOk(result.chapters)) return { ok: false, step: 'chapters', error: (result.chapters && result.chapters.error) || 'chapters failed' };
    if (!(result.chapters.count > 0)) return { ok: false, step: 'chapters', error: 'no chapters' };
    if (!stepOk(result.text)) return { ok: false, step: 'text', error: (result.text && result.text.error) || 'text failed' };
    return { ok: true };
  }

  if (contract === 'manga') {
    if (!stepOk(result.chapters)) return { ok: false, step: 'chapters', error: (result.chapters && result.chapters.error) || 'chapters failed' };
    if (!(result.chapters.count > 0)) return { ok: false, step: 'chapters', error: 'no chapters' };
    if (!stepOk(result.images)) return { ok: false, step: 'images', error: (result.images && result.images.error) || 'images failed' };
    if (!(result.images.count > 0)) return { ok: false, step: 'images', error: 'no page images' };
    return { ok: true };
  }

  if (!stepOk(result.episodes)) return { ok: false, step: 'episodes', error: (result.episodes && result.episodes.error) || 'episodes failed' };
  if (!stepOk(result.stream)) return { ok: false, step: 'stream', error: (result.stream && result.stream.error) || 'stream failed' };
  if (!(result.stream.count > 0)) return { ok: false, step: 'stream', error: 'no playable streams' };
  return { ok: true };
}

function isOurManifest(entry) {
  return /raw\.githubusercontent\.com\/xdfkenny\/(?:xdfkenny-Modules|Sora-Modules|xdfkenny-sora-modules)\//.test(String(entry.manifestUrl || ''));
}

async function testEntry(entry) {
  if (entry.discontinued) {
    return {
      status: 'unknown',
      lastChecked: null,
      reason: 'discontinued'
    };
  }

  const manifest = readLocalManifest(entry);
  const contract = contractOf(entry, manifest);
  const keyword = String(entry.sampleQuery || (manifest && manifest.sampleQuery) || (isOurManifest(entry) ? 'one piece' : '')).trim();
  if (!keyword) {
    return {
      status: 'unknown',
      lastChecked: null,
      contract,
      reason: 'no sampleQuery'
    };
  }

  const started = Date.now();
  let result;
  try {
    result = await withTimeout(runMediaTest(entry, keyword), MODULE_TIMEOUT, entry.id);
  } catch (e) {
    return {
      status: 'broken',
      lastChecked: new Date().toISOString(),
      keyword,
      contract,
      durationMs: Date.now() - started,
      failedStep: 'module',
      error: String((e && e.message) || e).slice(0, 240)
    };
  }

  const verdict = evaluate(contract, result);
  const base = {
    status: verdict.ok ? 'working' : 'broken',
    lastChecked: new Date().toISOString(),
    keyword,
    contract,
    durationMs: Date.now() - started
  };
  if (!verdict.ok) {
    base.failedStep = verdict.step;
    base.error = String(verdict.error || '').slice(0, 240);
  }
  // If the module failed before an error surfaced in the step summary, keep
  // the first error available (useful for debugging in Actions logs).
  if (!verdict.ok && !base.error) {
    const fe = firstError(result);
    if (fe) { base.failedStep = fe.step; base.error = fe.error; }
  }
  return base;
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;
  async function workerLoop() {
    while (true) {
      const i = nextIndex++;
      if (i >= items.length) return;
      results[i] = await worker(items[i], i);
    }
  }
  const workers = [];
  for (let i = 0; i < Math.min(concurrency, items.length); i++) workers.push(workerLoop());
  await Promise.all(workers);
  return results;
}

async function main() {
  const started = Date.now();
  console.log(`health-check: ${entries.length} module(s), concurrency ${CONCURRENCY}`);
  const results = await runPool(entries, CONCURRENCY, async (entry, i) => {
    const rec = await testEntry(entry);
    const tag = rec.status.toUpperCase().padEnd(7);
    const extra = rec.status === 'broken' ? ` [${rec.failedStep || '?'}] ${rec.error || ''}` : '';
    console.log(`[${i + 1}/${entries.length}] ${tag} ${entry.id} (${rec.durationMs || 0}ms)${extra}`);
    return [entry.id, rec];
  });

  const modules = {};
  const summary = { total: entries.length, working: 0, broken: 0, unknown: 0 };
  for (const [id, rec] of results) {
    modules[id] = rec;
    summary[rec.status] = (summary[rec.status] || 0) + 1;
  }

  const payload = {
    generated: new Date().toISOString(),
    summary,
    modules
  };

  if (!SKIP_CUFIY) {
    const cufiyPath = path.join(ROOT, 'cufiy-bridge.json');
    if (fs.existsSync(cufiyPath)) {
      const cufiyData = JSON.parse(fs.readFileSync(cufiyPath, 'utf8'));
      let cufiyMods = Array.isArray(cufiyData.modules) ? cufiyData.modules : [];
      if (FILTER) cufiyMods = cufiyMods.filter(m => FILTER.test(m.name || '') || FILTER.test(m.author || ''));
      if (LIMIT) cufiyMods = cufiyMods.slice(0, LIMIT);

      const idByNorm = new Map();
      for (const e of allEntries) {
        idByNorm.set(normName(e.name), e.id);
        idByNorm.set(normName(e.id), e.id);
      }

      const cufiy = {};
      const cufiySummary = { total: cufiyMods.length, working: 0, broken: 0, unknown: 0 };
      const toTest = [];

      for (const cm of cufiyMods) {
        const key = normName(cm.name);
        const refId = CUFIY_NAME_ALIASES[key] || idByNorm.get(key) || null;
        if (refId && modules[refId]) {
          const rec = Object.assign({}, modules[refId], { source: 'modules.json', refId });
          cufiy[cm.name] = rec;
          cufiySummary[rec.status] = (cufiySummary[rec.status] || 0) + 1;
        } else if (refId && !modules[refId]) {
          // Filtered out of main run; don't mark broken
          cufiy[cm.name] = { status: 'unknown', lastChecked: null, source: 'modules.json', refId, reason: 'filtered' };
          cufiySummary.unknown++;
        } else {
          const ov = cm.manifestUrl
            ? { manifestUrl: cm.manifestUrl, sampleQuery: (cm.tested && cm.tested.keyword) || 'one piece' }
            : CUFIY_MANIFEST_OVERRIDES[key];
          if (ov && ov.manifestUrl) {
            toTest.push({ name: cm.name, type: cm.type, manifestUrl: ov.manifestUrl, sampleQuery: ov.sampleQuery || 'one piece' });
          } else {
            cufiy[cm.name] = { status: 'unknown', lastChecked: null, reason: 'no reachable manifest URL' };
            cufiySummary.unknown++;
          }
        }
      }

      if (toTest.length) {
        console.log(`health-check: ${toTest.length} external cufiy module(s), concurrency ${CONCURRENCY}`);
        const cResults = await runPool(toTest, CONCURRENCY, async (cm, i) => {
          const fakeEntry = {
            id: 'cufiy:' + normName(cm.name),
            name: cm.name,
            category: cm.type || '',
            manifestUrl: cm.manifestUrl,
            sampleQuery: cm.sampleQuery
          };
          const rec = await testEntry(fakeEntry);
          rec.source = 'github';
          rec.manifestUrl = cm.manifestUrl;
          const tag = rec.status.toUpperCase().padEnd(7);
          const extra = rec.status === 'broken' ? ` [${rec.failedStep || '?'}] ${rec.error || ''}` : '';
          console.log(`[cufiy ${i + 1}/${toTest.length}] ${tag} ${cm.name} (${rec.durationMs || 0}ms)${extra}`);
          return [cm.name, rec];
        });
        for (const [name, rec] of cResults) {
          cufiy[name] = rec;
          cufiySummary[rec.status] = (cufiySummary[rec.status] || 0) + 1;
        }
      }

      payload.cufiySummary = cufiySummary;
      payload.cufiy = cufiy;
      console.log(`health-check: cufiy — ${cufiySummary.working} working, ${cufiySummary.broken} broken, ${cufiySummary.unknown} unknown`);
    }
  }

  if (CHECK_EXTERNAL) {
    const extPath = path.join(ROOT, 'external-repos.json');
    if (fs.existsSync(extPath)) {
      const extData = JSON.parse(fs.readFileSync(extPath, 'utf8'));
      const tasks = [];
      for (const r of (extData.repos || [])) {
        if (r.permissionStatus === 'listed' || r.permissionStatus === 'declined') continue;
        for (const mPath of (r.manifests || [])) {
          const rawUrl = `https://raw.githubusercontent.com/${r.repo}/${r.branch || 'main'}/${mPath}`;
          if (FILTER && !FILTER.test(r.repo) && !FILTER.test(mPath)) continue;
          tasks.push({ repo: r.repo, path: mPath, manifestUrl: rawUrl, permissionStatus: r.permissionStatus || 'pending' });
        }
      }
      const list = LIMIT ? tasks.slice(0, LIMIT) : tasks;
      if (list.length) {
        console.log(`health-check: ${list.length} external repo manifest(s), concurrency ${CONCURRENCY}`);
        const external = {};
        const extSummary = { total: list.length, working: 0, broken: 0, unknown: 0 };
        const eResults = await runPool(list, CONCURRENCY, async (item, i) => {
          const rec = await testEntry({
            id: item.repo + ':' + item.path,
            name: item.path,
            manifestUrl: item.manifestUrl,
            sampleQuery: 'one piece'
          });
          rec.permissionStatus = item.permissionStatus;
          rec.manifestUrl = item.manifestUrl;
          const tag = rec.status.toUpperCase().padEnd(7);
          console.log(`[ext ${i + 1}/${list.length}] ${tag} ${item.repo}/${item.path} (${rec.durationMs || 0}ms)`);
          return [item, rec];
        });
        for (const [item, rec] of eResults) {
          if (!external[item.repo]) external[item.repo] = {};
          external[item.repo][item.path] = rec;
          extSummary[rec.status] = (extSummary[rec.status] || 0) + 1;
        }
        payload.externalSummary = extSummary;
        payload.external = external;
        console.log(`health-check: external — ${extSummary.working} working, ${extSummary.broken} broken, ${extSummary.unknown} unknown`);
      }
    }
  }

  fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2) + '\n');
  console.log(`health-check: wrote ${path.relative(ROOT, OUT_FILE)} — ${summary.working} working, ${summary.broken} broken, ${summary.unknown} unknown (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  process.exit(0);
}

main().catch(e => {
  console.error('health-check failed:', e && e.stack ? e.stack : e);
  process.exit(1);
});
