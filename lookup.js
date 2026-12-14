// lookup.js - Core DOI lookup logic for ref-lookup website
// Adapted from popup.js - no chrome extension dependencies
// Requires: doiLookup.js (window.DOILookup) and pubmedLookup-nonmodule.js (window.PubMedLookup)

// ============================================================================
// SJR CSV CACHE
// Loaded once on first lookup, then reused as an in-memory Map keyed by ISSN.
// ============================================================================
let _sjrCache = null;         // Map<issn, { sjr, sourceid, web }> once loaded
let _sjrCacheLoading = null;  // Promise while loading, to prevent parallel fetches

async function _loadSJRCache() {
  if (_sjrCache) return _sjrCache;
  if (_sjrCacheLoading) return _sjrCacheLoading;

  _sjrCacheLoading = (async () => {
    try {
      // sjr_key_fields.csv: ISSN1, ISSN2, Sourceid, SJR, BestQuartile, Categories, Rank.
      // Built from sjr_all.csv (the full SCImago export). Columns are read by position.
      const response = await fetch('./sjr_key_fields.csv');
      if (!response.ok) { _sjrCache = new Map(); return _sjrCache; }
      const csvText = await response.text();
      const lines = csvText.split('\n');
      const startIndex = lines[0].includes('Sourceid') || lines[0].includes('ISSN') ? 1 : 0;
      const map = new Map();
      for (let i = startIndex; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        const cols = _parseSJRCsvLine(line);
        if (cols.length < 4) continue;
        const issn1    = cols[0].trim();
        const issn2    = cols[1].trim();
        const sourceid = cols[2].trim();
        const sjrValue = parseFloat(cols[3].trim().replace(',', '.'));
        // Column 5 (BestQuartile, Q1-Q4) is optional: blank when SCImago has none
        // or when the file has only four columns.
        const quartile = /^Q[1-4]$/.test((cols[4] || '').trim()) ? cols[4].trim() : '';
        const entry = {
          sjr: isNaN(sjrValue) ? null : sjrValue.toFixed(2),
          quartile,
          categories: (cols[5] || '').trim(),   // e.g. "Hematology (Q1); Oncology (Q1)"
          sourceid,
          web: `https://www.scimagojr.com/journalsearch.php?q=${sourceid}&tip=sid&clean=0#:~:text=External%20Cites%20per%20Doc`,
        };
        if (issn1) map.set(issn1, entry);
        if (issn2) map.set(issn2, entry);
      }
      _sjrCache = map;
      console.log(`[SJR] Cache loaded: ${map.size} ISSN entries`);
      return _sjrCache;
    } catch (e) {
      console.warn('[SJR] Cache load failed:', e);
      _sjrCache = new Map();
      return _sjrCache;
    }
  })();

  return _sjrCacheLoading;
}

// Expose SJR lookup for connectionsGraph.js (node quality coloring)
window.__getSjrByIssn = function (issn) { return _sjrCache ? _sjrCache.get(issn) : null; };
// Expose the loader too, so the connections graph can ensure the cache is
// populated BEFORE it builds nodes (otherwise nodes bake in null/gray tiers).
window.__loadSjrCache = _loadSJRCache;

function _parseSJRCsvLine(line) {
  const res = [];
  let inQuotes = false;
  let current = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { inQuotes = !inQuotes; }
    else if (ch === ',' && !inQuotes) { res.push(current); current = ''; }
    else { current += ch; }
  }
  res.push(current);
  return res;
}

// Escape untrusted API strings before injecting into innerHTML
function escapeHtml(s) {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// --- Citation chart helpers ---
// Close any currently open citation chart
function _closeAllCiteCharts() {
  document.querySelectorAll('[id^="cite-chart-"]').forEach(el => {
    el.style.display = 'none';
  });
}

// Toggle a citation chart open/closed; only one open at a time
function _toggleCiteChart(chartId) {
  const el = document.getElementById(chartId);
  if (!el) return;
  _citeChartCancelTimers(chartId);
  const isOpen = el.style.display !== 'none';
  _closeAllCiteCharts();
  if (!isOpen) el.style.display = 'block';
}

// Close a specific citation chart
function _closeCiteChart(chartId) {
  const el = document.getElementById(chartId);
  if (el) el.style.display = 'none';
}

// --- Chart-icon hover open ---
// Hovering the chart icon for CITE_CHART_HOVER_DELAY ms opens the chart, which
// then behaves exactly like a clicked-open chart: it stays until the user
// closes it with the X, clicks elsewhere on the page, or opens another chart.
// Leaving the icon before the delay cancels the pending open.
const CITE_CHART_HOVER_DELAY = 1000;  // ms of hover before the chart appears
const _citeChartHoverTimers = {};     // chartId -> pending-open timer id
function _citeChartCancelTimers(chartId) {
  if (_citeChartHoverTimers[chartId]) { clearTimeout(_citeChartHoverTimers[chartId]); delete _citeChartHoverTimers[chartId]; }
}
function _citeChartHoverStart(chartId) {
  _citeChartCancelTimers(chartId);
  _citeChartHoverTimers[chartId] = setTimeout(() => {
    delete _citeChartHoverTimers[chartId];
    const el = document.getElementById(chartId);
    if (!el || el.style.display !== 'none') return; // already open - leave it alone
    _closeAllCiteCharts();
    el.style.display = 'block';
  }, CITE_CHART_HOVER_DELAY);
}
function _citeChartHoverEnd(chartId) { _citeChartCancelTimers(chartId); }

// Close citation chart when clicking outside it
document.addEventListener('click', function(e) {
  // If click is inside a chart or on the chart icon, do nothing
  if (e.target.closest('[id^="cite-chart-"]')) return;
  if (e.target.closest('[onclick*="_toggleCiteChart"]')) return;
  _closeAllCiteCharts();
});

// --- iCite monthly citations (last 12 months) ---
// Data: icite/iCite_Last12M.csv on this site, pushed by the iCite report run on
// the PubMed machine (same data the extension reads from citation-bar/icite/).
// Read once per page load, and only when a result has a PMID; the browser's
// normal HTTP cache handles repeat visits. Only rows are indexed by PMID here;
// a row is fully parsed when its result is shown.
let _icite12Cache = null;        // { months: [{label, year, full}], baseline: {...}, lines: Map<pmid, line> }
let _icite12Loading = null;      // Promise while loading
async function _loadIcite12() {
  if (_icite12Cache) return _icite12Cache;
  if (_icite12Loading) return _icite12Loading;
  _icite12Loading = (async () => {
    try {
      const resp = await fetch('./icite/iCite_Last12M.csv');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const lines = (await resp.text()).split(/\r?\n/);
      const header = _icite12ParseLine(lines[0]);
      // Columns by name: "Oct 2025 Citations" (baseline), "<Mon YYYY> Gains" x 12
      const baseCol = header.findIndex(h => / Citations$/.test(h));
      const gainCols = header.map((h, i) => / Gains$/.test(h) ? i : -1).filter(i => i >= 0);
      const col = (name) => header.indexOf(name);
      const idx = { rank: col('Rank'), pmid: col('PMID'), title: col('Title'), pub: col('Pub Date'),
                    trend: col('High Trend'), note: col('Note'), base: baseCol, gains: gainCols };
      if (idx.pmid !== 1 || baseCol < 0 || gainCols.length !== 12) throw new Error('unexpected columns');
      const split = (h) => { const [mon, yr] = h.split(' '); return { label: mon, year: yr, full: `${mon} ${yr}` }; };
      const map = new Map();
      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        if (!line) continue;
        // PMID is the second field; Rank and PMID are plain numbers (no quotes)
        const c1 = line.indexOf(',');
        const c2 = line.indexOf(',', c1 + 1);
        if (c1 > 0 && c2 > c1) map.set(line.substring(c1 + 1, c2), line);
      }
      _icite12Cache = { idx, baseline: split(header[baseCol]), months: gainCols.map(i => split(header[i])), lines: map };
      console.log(`[iCite12] Loaded ${map.size} PMIDs`);
      return _icite12Cache;
    } catch (e) {
      console.warn('[iCite12] Load failed:', e.message);
      _icite12Loading = null;   // allow a retry on the next lookup
      return null;
    }
  })();
  return _icite12Loading;
}

// CSV line with quoted fields and "" escapes
function _icite12ParseLine(line) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

// --- Cited problems: references that are retracted, withdrawn, removed or under an expression of concern ---
// Data: retractions/retraction_subset.csv on this site, built monthly from the retraction
// master (PubMed, Retraction Watch, Crossref, OpenAlex). Line 1: "# retraction list as of
// YYYY-MM-DD, N rows"; then doi,pmid,openalex_id,code,date,basis,sources,rw_id, and the
// optional reason,how,notice,reinstated,partial (read when present).
//   code : R retraction, W withdrawal, X removal, P retracted and republished, E expression of concern
//   basis: R reported date, U upper bound ("not later than"), blank = no date
// Read once per page load (first lookup); the browser's HTTP cache handles repeat visits.
// Matched against the reference lists the lookup already has: Crossref (DOI),
// OpenAlex referenced_works (OpenAlex ID) and iCite references (PMID). No extra API calls.
let _retSubset = null;           // { asOf, rows, byDoi, byPmid, byOa }
let _retSubsetLoading = null;    // Promise while loading
function _loadRetSubset() {
  if (_retSubset) return Promise.resolve(_retSubset);
  if (_retSubsetLoading) return _retSubsetLoading;
  _retSubsetLoading = (async () => {
    try {
      const resp = await fetch('./retractions/retraction_subset.csv');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const lines = (await resp.text()).split(/\r?\n/);
      let i = 0, asOf = '';
      if (lines[0] && lines[0].startsWith('#')) { asOf = (lines[0].match(/as of (\d{4}-\d{2}-\d{2})/) || [])[1] || ''; i = 1; }
      const header = _icite12ParseLine(lines[i++] || '');
      const col = (n) => header.indexOf(n);
      const c = { doi: col('doi'), pmid: col('pmid'), oa: col('openalex_id'), code: col('code'),
                  date: col('date'), basis: col('basis'), src: col('sources'), rw: col('rw_id') };
      if (Object.values(c).some(v => v < 0)) throw new Error('unexpected columns');
      // Optional columns: reason (short label), how (how the retraction is known), notice
      // (PMID or DOI of the notice), reinstated (Retraction Watch date), partial ("yes")
      const o = { reason: col('reason'), how: col('how'), notice: col('notice'), reinstated: col('reinstated'), partial: col('partial') };
      const opt = (f, k) => (o[k] >= 0 ? f[o[k]] || '' : '');
      const byDoi = new Map(), byPmid = new Map(), byOa = new Map();
      let rows = 0;
      for (; i < lines.length; i++) {
        const line = lines[i];
        if (!line) continue;
        const f = line.indexOf('"') >= 0 ? _icite12ParseLine(line) : line.split(',');
        const rec = { doi: f[c.doi] || '', pmid: f[c.pmid] || '', oa: f[c.oa] || '', code: f[c.code] || '',
                      date: f[c.date] || '', basis: f[c.basis] || '', src: f[c.src] || '', rw: f[c.rw] || '',
                      reason: opt(f, 'reason'), how: opt(f, 'how'), notice: opt(f, 'notice'),
                      reinstated: opt(f, 'reinstated'), partial: opt(f, 'partial') };
        rows++;
        if (rec.doi) byDoi.set(rec.doi, rec);
        if (rec.pmid) byPmid.set(rec.pmid, rec);
        if (rec.oa) byOa.set(rec.oa, rec);
      }
      _retSubset = { asOf, rows, byDoi, byPmid, byOa };
      console.log(`[CitedProblems] Loaded ${rows} rows (as of ${asOf || 'unknown'})`);
      return _retSubset;
    } catch (e) {
      console.warn('[CitedProblems] Load failed:', e.message);
      _retSubsetLoading = null;   // allow a retry on the next lookup
      return null;
    }
  })();
  return _retSubsetLoading;
}

// Last day a partial date can mean ("2019" -> 31 Dec 2019, "2019-03" -> 31 Mar 2019), as a
// day number. The 1-year rule uses the latest possible day so a partial date never makes a
// retraction look earlier than it was.
function _retLastDay(s) {
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(s || '');
  if (!m) return null;
  const y = +m[1], mo = m[2] ? +m[2] : 12;
  const d = m[3] ? +m[3] : new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return Math.round(Date.UTC(y, mo - 1, d) / 86400000);
}

// Earliest known date of the citing paper (received, accepted or published), as a day
// number with its label; OpenAlex publication date as the fallback. null when none.
function _citingEarliest(result) {
  const dp = _daysToPublish(result);
  const cands = [['received', dp.received], ['accepted', dp.accepted], ['published', dp.published]]
    .filter(([, v]) => v && v.n !== null).map(([k, v]) => ({ n: v.n, kind: k, src: v.src }));
  const oa = _parseFullDate(result._oaPublicationDate);
  if (oa !== null) cands.push({ n: oa, kind: 'published', src: 'OpenAlex' });
  if (!cands.length) return null;
  const e = cands.reduce((a, b) => (b.n < a.n ? b : a));
  return { n: e.n, label: `${e.kind} ${new Date(e.n * 86400000).toISOString().slice(0, 10)} (${e.src})` };
}

// The "Cited problems:" line under Retractions/Updates. Always shown. Neutral wording:
// "cites" only - whether a retracted study feeds the paper's results needs the full text.
function _citedProblemsHtml(result, isNotice) {
  const cp = result._citedProblems;
  // Same look as the author affiliation line: inherited size and weight, dark grey text
  const style = 'color: #333; margin-bottom: 6px;';
  const line = (inner, extra = '') => `<div style="${style}">Cited problems: ${inner}${extra}</div>`;
  const grey = (t) => `<span style="color:#777;">${t}</span>`;
  // "Retracted" here also covers withdrawn, removed and retracted-and-republished; the details name the type
  if (isNotice) return line(grey('not applicable: this is a retraction notice'));
  if (!cp || cp.status === 'unavailable') return line(grey('could not load the retraction list, try again later'));
  if (cp.status === 'norefs') return line(grey('no references found in Crossref, OpenAlex or PubMed'));
  if (!cp.checked) return line(grey(`${cp.total} references found, but none has a DOI, PMID or OpenAlex ID to check`));
  const against = 'Retraction Watch, PubMed, Crossref, OpenAlex';   // the four sources of the retraction list
  const gap = cp.total - cp.checked;   // references with no ID any list could look up
  const chk = ` (checked ${cp.checked} of ${cp.total} references against ${against}${gap > 0 ? `; ${gap} without DOI/PMID` : ''})`;
  if (!cp.hits.length) return line(`none of ${cp.checked} checked references are retracted or under concern (${cp.total} references; checked against ${against}${gap > 0 ? `; ${gap} without DOI/PMID` : ''})`);
  const parts = [];
  if (cp.flag) parts.push(`<span style="color:#cc0000;">\u26A0 ${cp.flag} retracted over 1 yr before this paper</span>`);
  if (cp.later) parts.push(grey(`${cp.later} retracted after or within 1 yr of this paper`));
  if (cp.uncertain) parts.push(grey(`${cp.uncertain} retracted, date uncertain`));
  if (cp.partial) parts.push(grey(`${cp.partial} partially retracted`));
  if (cp.reinstated) parts.push(grey(`${cp.reinstated} retracted, later reinstated`));
  if (cp.eoc) parts.push(grey(`${cp.eoc} expression${cp.eoc > 1 ? 's' : ''} of concern`));
  const LBL = { R: 'Retracted', W: 'Withdrawn', X: 'Removed', P: 'Retracted and republished', E: 'Expression of concern' };
  const SRC = { P: 'PubMed', W: 'Retraction Watch', C: 'Crossref', O: 'OpenAlex' };
  const ORDER = { flag: 0, later: 1, uncertain: 2, partial: 3, reinstated: 4, eoc: 5 };
  // When there is no notice to link, say how the retraction is known
  const HOW = { 'in place': 'marked on the article itself', 'cited only': 'notice cited in PubMed, no record',
                'title only': '"WITHDRAWN" in PubMed title', 'flag only': 'flagged only, no notice found' };
  const noticePart = (h) => {
    const n = h.notice;
    if (n && /^\d+$/.test(n)) return `<a href="https://pubmed.ncbi.nlm.nih.gov/${escapeHtml(n)}/" target="_blank">notice</a>`;
    if (n && n.startsWith('10.')) return `<a href="https://doi.org/${escapeHtml(n)}" target="_blank">notice</a>`;
    return HOW[h.how] ? escapeHtml(HOW[h.how]) : '';
  };
  const yrs = (d) => (Math.abs(d) / 365.25).toFixed(1);
  const rows = cp.hits.slice().sort((a, b) => ORDER[a.cls] - ORDER[b.cls]).map(h => {
    const id = h.doi ? `<a href="https://doi.org/${escapeHtml(h.doi)}" target="_blank">${escapeHtml(h.doi)}</a>`
             : h.pmid ? `PMID <a href="https://pubmed.ncbi.nlm.nih.gov/${escapeHtml(h.pmid)}/" target="_blank">${escapeHtml(h.pmid)}</a>`
             : `<a href="https://openalex.org/${escapeHtml(h.oa)}" target="_blank">${escapeHtml(h.oa)}</a>`;
    const date = !h.date ? 'date unknown' : (h.basis === 'U' ? 'not later than ' : '') + escapeHtml(h.date);
    // A "not later than" date can show a gap only when it is already over a year before
    const gap = h.gapDays === null || (h.basis === 'U' && h.cls !== 'flag') ? ''
              : h.gapDays >= 0 ? `, ${yrs(h.gapDays)} yr before this paper` : `, ${yrs(h.gapDays)} yr after this paper`;
    const src = h.src.split('').map(c => SRC[c]).filter(Boolean).join(', ');
    const type = h.cls === 'reinstated' ? `Retracted, later reinstated (${escapeHtml(h.reinstated)})`
               : h.cls === 'partial' ? 'Partially retracted' : (LBL[h.code] || escapeHtml(h.code));
    const why = h.reason ? ` (${escapeHtml(h.reason)})` : '';
    const np = noticePart(h);
    return `<li>${h.cls === 'flag' ? '\u26A0 ' : ''}${type}${why}: ${id} &mdash; ${date}${gap} (${src}${h.rw ? `; RW #${escapeHtml(h.rw)}` : ''})${np ? ` &middot; ${np}` : ''}</li>`;
  }).join('');
  const citing = cp.citing ? `This paper's earliest date: ${cp.citing.label}.` : "This paper has no known date, so no reference can be timed.";
  const details = `<details style="font-size: 14px; font-weight: normal; margin-top: 4px; overflow-wrap: anywhere;"><summary style="color:#005a8c;">details</summary>`
    + `<ul style="margin: 6px 0 4px 18px; padding: 0;">${rows}</ul>`
    + `<div style="font-size: 12px; color: #666;">${citing} \u26A0 = retracted, withdrawn or removed more than 1 year before that date. `
    + `Lists that a reference was cited, not how it was used. Retraction data: Retraction Watch database (curated), PubMed, `
    + `Crossref publisher notices and OpenAlex, as of ${escapeHtml(cp.asOf || 'unknown')}.</div></details>`;
  return line(parts.join(' &middot; ') + chk, details);
}

// Match the paper's reference lists against the retraction subset and classify each hit.
//   flag      : retracted/withdrawn/removed more than 1 year before the citing paper's
//               earliest date (reported date or upper bound - an upper bound that early is certain)
//   later     : reported date within 1 year before, or after, the citing date
//   uncertain : upper-bound date not that early, no date, or no citing date
//   eoc       : expression of concern (counted separately)
//   reinstated: Retraction Watch lists the paper as reinstated - never flagged
//   partial   : partial retraction (the rest of the paper stands) - never flagged
// checked/total: references with an ID we could look up / longest reference list known.
function _citedProblems(result, subset) {
  if (!subset) return { status: 'unavailable' };
  const own = String(result.doiOrgDoi || '').toLowerCase();
  let cr = [];
  try { cr = JSON.parse(result.raReference || '[]'); } catch (e) { cr = []; }
  if (!Array.isArray(cr)) cr = [];
  const crDois = cr.map(r => String(r.DOI || r.doi || '').trim().toLowerCase()).filter(d => d && d !== own);
  const oaIds = Array.isArray(result._oaReferencedWorks) ? result._oaReferencedWorks : [];
  const pmids = Array.isArray(result.pubmedReferencePMIDs) ? result.pubmedReferencePMIDs : [];
  const total = Math.max(cr.length, oaIds.length, pmids.length, Number(result.doiOrgReferenceCount) || 0);
  const checked = Math.max(crDois.length, oaIds.length, pmids.length);
  if (!total && !checked) return { status: 'norefs' };
  // One hit per subset row, whichever list found it
  const hits = new Map();
  const add = (rec, via) => { if (rec && !hits.has(rec)) hits.set(rec, via); };
  crDois.forEach(d => add(subset.byDoi.get(d), 'Crossref'));
  oaIds.forEach(w => add(subset.byOa.get(w), 'OpenAlex'));
  pmids.forEach(p => add(subset.byPmid.get(String(p)), 'PubMed'));
  const citing = _citingEarliest(result);
  const out = [];
  for (const [rec, via] of hits) {
    let cls;
    const last = _retLastDay(rec.date);
    if (rec.code === 'E') cls = 'eoc';
    else if (rec.reinstated) cls = 'reinstated';
    else if (rec.partial === 'yes') cls = 'partial';
    else if (!citing || last === null) cls = 'uncertain';
    else if (citing.n - last >= 365) cls = 'flag';
    else cls = rec.basis === 'R' ? 'later' : 'uncertain';
    out.push({ ...rec, cls, via, gapDays: (citing && last !== null) ? citing.n - last : null });
  }
  const count = (k) => out.filter(h => h.cls === k).length;
  return { status: 'ok', asOf: subset.asOf, checked, total, citing, hits: out,
           flag: count('flag'), later: count('later'), uncertain: count('uncertain'), eoc: count('eoc'),
           partial: count('partial'), reinstated: count('reinstated') };
}

// Result for one PMID: { status: 'ok'|'notPubmed'|'notListed'|'unavailable', rec, months, baseline }
// A blank count in a row is no data, never zero: such a row is shown as unavailable.
async function _lookupIcite12(pmid) {
  if (!pmid) return { status: 'notPubmed' };
  const data = await _loadIcite12();
  if (!data) return { status: 'unavailable' };
  const line = data.lines.get(String(pmid));
  if (!line) return { status: 'notListed' };
  const f = _icite12ParseLine(line);
  const { idx } = data;
  const num = (s) => (s === undefined || String(s).trim() === '') ? null : Number(s);
  const base = num(f[idx.base]);
  const gains = idx.gains.map(i => num(f[i]));
  if (base === null || isNaN(base) || gains.some(g => g === null || isNaN(g))) return { status: 'unavailable' };
  const gain12 = gains.reduce((s, g) => s + g, 0);
  return {
    status: 'ok', months: data.months, baseline: data.baseline,
    rec: { rank: num(f[idx.rank]), title: f[idx.title] || '', base, gains, gain12, total: base + gain12,
           trend: idx.trend >= 0 ? (f[idx.trend] || '') : '', note: idx.note >= 0 ? (f[idx.note] || '') : '' }
  };
}

// SCImago quartile in plain words. A quartile is the journal's standing among the
// journals of ONE subject category by SJR: Q1 is the best quarter of that category.
// The page shows these words everywhere instead of Q1-Q4.
// THE retraction rule - the one place that decides whether a paper is retracted.
// Retracted if ANY source says so. Returns the names of the sources that flag it;
// an empty list means not retracted. crossrefRetraction is true when Crossref lists a
// retraction OF this DOI; crossrefIsNotice is true when this DOI is itself the
// retraction notice for another paper.
// A retraction notice is not a retracted paper. Crossref and PubMed already keep the
// two apart; OpenAlex's single flag may not, so it is ignored when any source says
// this record is a notice.
function _retractionSources(result, crossrefRetraction, crossrefIsNotice) {
  const by = [];
  if (crossrefRetraction) by.push('Crossref');
  if (result.pubmedIsRetractedPublication || result.pubmedHasRetraction) by.push('PubMed');
  const pt = result.pubmedPublicationTypes || [];
  const isNotice = crossrefIsNotice || pt.includes('Retraction of Publication') || pt.includes('Retraction Notice')
    || result._openAlexType === 'retraction';
  if (result._oaIsRetracted === true && !isNotice) by.push('OpenAlex');
  return by;
}

// THE expression-of-concern rule, beside the retraction rule: a paper carries one when
// Crossref or PubMed says so (OpenAlex has no such flag). Returns the names of the sources;
// an empty list means none. A retraction supersedes it, so callers show an expression of
// concern only when the paper is not also retracted.
function _eocSources(result, crossrefEOC) {
  const by = [];
  if (crossrefEOC) by.push('Crossref');
  if (result.pubmedHasEOC) by.push('PubMed');
  return by;
}

// Crossref spells update types inconsistently (expression_of_concern, Erratum, corrigendum).
// One canonical name per type; erratum and corrigendum count as corrections.
function _canonUpdateType(raw) {
  const t = String(raw || '').toLowerCase().replace(/_/g, '-');
  return (t === 'erratum' || t === 'corrigendum') ? 'correction' : t;
}

function _sjrBand(q) {
  return { Q1: 'top 25%', Q2: '25–50%', Q3: '50–75%', Q4: 'bottom 25%' }[q] || '';
}

// "Hematology (Q1); Oncology (Q1)" -> [{ name, band }], in the file's order
// (best quartile first, then alphabetical - NOT the journal's main subject first).
// A category SCImago lists with no quartile gets band "none", shown as "(none)":
// leaving the bracket off would look like missing data.
function _sjrCategories(text) {
  return String(text || '').split(';').map(c => c.trim()).filter(Boolean).map(c => {
    const m = c.match(/^(.*?)\s*\((Q[1-4])\)$/);
    return m ? { name: m[1].trim(), band: _sjrBand(m[2]) } : { name: c, band: 'none' };
  });
}

// Strict date reader for days to publish. Returns a day number (days since 1970, UTC)
// only when the text holds a full day, month and year; anything else returns null.
// A month-only date ("2020 Apr") would put an interval out by up to a month, and an
// all-numeric date with slashes other than year-first is ambiguous, so both are refused.
function _parseFullDate(text) {
  if (!text) return null;
  const t = String(text).trim();
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  let y, m, d, x;
  if ((x = t.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})(?:[ T].*)?$/)))          { y = +x[1]; m = +x[2]; d = +x[3]; }                      // 2020-03-02, 2020/02/05 00:00
  else if ((x = t.match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\.?,?\s+(\d{4})$/))) { d = +x[1]; m = MON[x[2].toLowerCase()]; y = +x[3]; }   // 5 February 2020
  else if ((x = t.match(/^([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/))) { m = MON[x[1].toLowerCase()]; d = +x[2]; y = +x[3]; }   // February 5, 2020
  else if ((x = t.match(/^(\d{4})\s+([A-Za-z]{3})[A-Za-z]*\s+(\d{1,2})$/)))       { y = +x[1]; m = MON[x[2].toLowerCase()]; d = +x[3]; }   // 2020 Mar 2
  else return null;
  if (!m || m < 1 || m > 12 || d < 1 || d > 31 || y < 1800) return null;
  const ms = Date.UTC(y, m - 1, d), chk = new Date(ms);
  if (chk.getUTCMonth() !== m - 1 || chk.getUTCDate() !== d) return null;   // e.g. 31 Feb
  return Math.round(ms / 86400000);
}

// Days to publish for one article (DOI). ONE source per article, never mixed:
// all three dates come from PubMed, or all three come from Crossref.
//   Article in PubMed     : PubMed dates. Fallback: when PubMed has neither a received
//                           nor an accepted date and Crossref has at least one of them,
//                           the whole article switches to Crossref dates.
//       received, accepted : PubMed history
//       published          : history "aheadofprint", then epubdate (both Online),
//                            then the journal issue date (Print)
//   Article not in PubMed : registration agency (Crossref) dates only.
//       received, accepted : Crossref assertions (free text)
//       published          : published-online (Online), then published-print (Print)
// A Print date can be later than the day the article first appeared online.
// PubMed's own "added to PubMed" dates (pubmed, entrez, medline) are never used.
// total = received to published; review = received to accepted; production = accepted to published.
// An interval is null (shown N/A) when a date is missing or the dates are out of order.
function _daysToPublish(result) {
  const pick = (cands) => {
    for (const [text, src, kind] of cands) {
      const n = _parseFullDate(text);
      if (n !== null) return { n, src, kind };
    }
    return null;
  };
  let assertions = [];
  try { assertions = JSON.parse(result.raAssertion || '[]'); } catch (e) { assertions = []; }
  if (!Array.isArray(assertions)) assertions = [];
  const assertVal = (re) => (assertions.find(a => re.test(a.name || '') || re.test(a.label || '')) || {}).value || '';
  const ra = result.doiOrgRa || 'registration agency';
  const inPubMed = !!result.pubmedPMID;
  const pm = {
    received:  pick([[result.pubmedReceivedDate, 'PubMed']]),
    accepted:  pick([[result.pubmedAcceptedDate, 'PubMed']]),
    published: pick([[result.pubmedAheadOfPrintDate, 'PubMed', 'Online'], [result.pubmedEpubDate, 'PubMed', 'Online'], [result.pubmedIssueDate, 'PubMed', 'Print']])
  };
  const cr = {
    received:  pick([[assertVal(/^(date[_ ])?received$/i), 'Crossref']]),
    accepted:  pick([[assertVal(/^(date[_ ])?accepted$/i), 'Crossref']]),
    published: pick([[result.raPublishedOnline, ra, 'Online'], [result.raPublishedPrint, ra, 'Print']])
  };
  // Choose ONE set. PubMed wins for a PubMed article unless it has no review dates and Crossref does.
  const use = !inPubMed ? cr
    : (pm.received || pm.accepted) ? pm
    : (cr.received || cr.accepted) ? cr
    : pm;
  const { received, accepted, published } = use;
  const span = (a, b) => (a && b && b.n >= a.n) ? b.n - a.n : null;
  // An accepted date that falls outside received..published is suspect: withhold both legs.
  const accOk = accepted && (!received || accepted.n >= received.n) && (!published || published.n >= accepted.n);
  return {
    received, accepted, published,
    total: span(received, published),
    review: accOk ? span(received, accepted) : null,
    production: accOk ? span(accepted, published) : null
  };
}

// Loose date reader for DOI access delay. Returns { y, m, d } where d is null for a
// month-only date ("2024 Aug", "2024 Jul-Aug", "2024-08"). Year-only and season dates
// return null: measuring from 1 January makes an open article look held for months.
function _parseLooseDate(text) {
  if (!text) return null;
  const t = String(text).trim();
  const n = _parseFullDate(t);
  if (n !== null) { const dt = new Date(n * 86400000); return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() }; }
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  let x;
  if ((x = t.match(/^(\d{4})[-\/](\d{1,2})$/)) && +x[2] >= 1 && +x[2] <= 12) return { y: +x[1], m: +x[2], d: null };
  if ((x = t.match(/^(\d{4})\s+([A-Za-z]{3})/)) && MON[x[2].toLowerCase()]) return { y: +x[1], m: MON[x[2].toLowerCase()], d: null };
  return null;
}

// DOI access delay for one article: the shortest known delay between publication and a
// free copy. Returns { days, text, source } or null when nothing is known (shown N/A).
// Rules come from the PMC release-date analysis of 2025-2026 PubMed records (2026-12-04):
//   PMC       : PubMed's pmc-release date against the online date, else the issue date
//               (a month-only date counts as the 1st).
//               under 31 days, or before publication -> no delay
//               a whole number of months after the online or the issue date -> "N months",
//                 called an embargo (83% of embargoed records fit this, 1% of open ones)
//               anything else -> "N days", without the word embargo
//   publisher : the earliest start date of an open licence on the published version in
//               Crossref (Creative Commons, or Elsevier's open-access user licence), same test.
//               Text-mining and other licences are ignored.
//   open journal : Unpaywall/OpenAlex type gold or diamond -> no delay.
// When more than one is known, the shortest wins.
function _accessDelay(result) {
  const dayNum = (p) => Math.round(Date.UTC(p.y, p.m - 1, p.d || 1) / 86400000);
  const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  // Whole months from ref to rel, or null when rel is not a month anniversary of ref
  const wholeMonths = (ref, rel) => {
    if (!ref) return null;
    const months = (rel.y - ref.y) * 12 + (rel.m - ref.m);
    if (months < 1) return null;
    if (ref.d === null) return rel.d === 1 ? months : null;
    const last = daysIn(rel.y, rel.m);
    return (rel.d === ref.d || (ref.d > last && rel.d === last)) ? months : null;
  };
  const online = _parseLooseDate(result.pubmedEpubDate) || _parseLooseDate(result.raPublishedOnline);
  const issue  = _parseLooseDate(result.pubmedIssueDate) || _parseLooseDate(result.raPublishedPrint) || _parseLooseDate(result.raIssued);
  const measure = (rel, source, embargoWord) => {
    const ref = online || issue;
    if (!rel || rel.d === null || !ref) return null;
    const gap = dayNum(rel) - dayNum(ref);
    if (gap < 31) return { days: 0, text: 'none', source };
    // Both dates can fit (e.g. 24 months from online, 12 from issue): the shorter is the embargo term
    const fits = [[wholeMonths(online, rel), online], [wholeMonths(issue, rel), issue]].filter(f => f[0] !== null).sort((a, b) => a[0] - b[0]);
    if (fits.length) {
      const [mo, from] = fits[0];
      return { days: dayNum(rel) - dayNum(from), text: `${mo} month${mo === 1 ? '' : 's'} (${source}${embargoWord ? ' embargo' : ''})`, source };
    }
    return { days: gap, text: `${gap} days (${source})`, source };
  };

  const found = [];
  // PMC
  const pmc = result.pubmedPMCID ? measure(_parseLooseDate(result.pubmedPmcReleaseDate), 'PMC', true) : null;
  if (pmc) found.push(pmc);
  // Publisher: earliest open licence on the published version (Crossref)
  let licences = [];
  try { licences = JSON.parse(result.raLicense || '[]'); } catch (e) { licences = []; }
  if (!Array.isArray(licences)) licences = [];
  const starts = licences
    .filter(l => /creativecommons\.org\/|elsevier\.com\/open-access\/userlicense/i.test(l.URL || '') && (!l['content-version'] || l['content-version'] === 'vor' || l['content-version'] === 'unspecified'))
    .map(l => { const p = l.start && l.start['date-parts'] && l.start['date-parts'][0]; return (p && p.length === 3) ? { y: +p[0], m: +p[1], d: +p[2] } : null; })
    .filter(Boolean).sort((a, b) => dayNum(a) - dayNum(b));
  const pub = starts.length ? measure(starts[0], 'publisher', false) : null;
  if (pub) found.push(pub);
  // Fully open-access journal
  const oaType = result._upwOaStatus || result._openAlexOaStatus || null;
  if (oaType === 'gold' || oaType === 'diamond') found.push({ days: 0, text: 'none', source: 'open-access journal' });

  if (!found.length) return null;
  return found.sort((a, b) => a.days - b.days)[0];
}

// Journal by-year bar chart (OpenAlex sources counts_by_year): the last 10 full
// years, plus the current unfinished year as a paler bar. A year with no entry
// gets no bar and reads n/a - never zero.
function _journalYearSvg(byYear, key) {
  const thisYear = new Date().getFullYear();
  const map = new Map((byYear || []).map(y => [y.year, y[key]]));
  const years = [];
  for (let y = thisYear - 10; y < thisYear; y++) years.push(y);
  if (typeof map.get(thisYear) === 'number') years.push(thisYear);
  const short = n => n >= 999500 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : String(n);
  const max = Math.max(...years.map(y => map.get(y)).filter(v => typeof v === 'number'), 1);
  const barW = 36, gap = 6, padL = 10, padT = 18, barAreaH = 80;
  const W = padL * 2 + years.length * (barW + gap) - gap, H = padT + barAreaH + 20;
  const font = 'font-family="IBM Plex Mono,monospace"';
  let s = '';
  years.forEach((yr, i) => {
    const v = map.get(yr), x = padL + i * (barW + gap), cx = x + barW / 2, partial = yr === thisYear;
    if (typeof v === 'number') {
      const h = Math.max((v / max) * barAreaH, v > 0 ? 3 : 0), top = padT + barAreaH - h;
      s += `<rect x="${x}" y="${top}" width="${barW}" height="${h}" fill="${partial ? '#9fb9d8' : '#005a8c'}" rx="1.5"><title>${yr}${partial ? ' so far' : ''}: ${v.toLocaleString()}</title></rect>`;
      s += `<text x="${cx}" y="${top - 4}" text-anchor="middle" font-size="11" ${font} fill="#333" font-weight="600">${short(v)}</text>`;
    } else {
      s += `<text x="${cx}" y="${padT + barAreaH - 4}" text-anchor="middle" font-size="10" ${font} fill="#999">n/a</text>`;
    }
    s += `<text x="${cx}" y="${padT + barAreaH + 14}" text-anchor="middle" font-size="10" ${font} fill="#888">${yr}</text>`;
  });
  s += `<line x1="${padL - 4}" y1="${padT + barAreaH}" x2="${W - padL + 4}" y2="${padT + barAreaH}" stroke="#d8d5cc" stroke-width="1"/>`;
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="display:block;">${s}</svg>`;
}

// Stacked bars from zero, as in the extension: the first bar is the baseline
// count; each month stacks that month's gain on the total before it. A negative
// gain (an iCite correction) shows the new, lower total with the drop outlined in red.
function _icite12Svg(rec, months, baseline) {
  const fmt = (n) => Number(n).toLocaleString();
  const W = 680, H = 310, L = 58, R = 12, T = 24, B = 50;
  const bars = [{ label: baseline.label, year: baseline.year, full: baseline.full, prior: rec.base, gain: 0, start: true }];
  let total = rec.base;
  months.forEach((m, k) => {
    const g = rec.gains[k];
    const first = k === 0 || m.label === 'Jan';
    bars.push({ label: m.label, year: first ? m.year : '', full: m.full, prior: total, gain: g });
    total += g;
  });
  const top = Math.max(...bars.map(b => Math.max(b.prior, b.prior + b.gain)), 1);
  const raw = top / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => s >= raw);
  const yMax = Math.ceil(top / step) * step;
  const plotW = W - L - R, plotH = H - T - B;
  const slot = plotW / bars.length, bw = Math.min(30, slot * 0.62);
  const y = (v) => T + plotH - (v / yMax) * plotH;
  const out = [`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" style="display:block; max-width:${W}px;" font-family="IBM Plex Mono,monospace">`];
  for (let v = 0; v <= yMax + 1e-9; v += step) {
    const yy = y(v).toFixed(1);
    out.push(`<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="${v === 0 ? '#9ca3af' : '#e5e7eb'}" stroke-width="1"/>`);
    out.push(`<text x="${L - 6}" y="${yy}" dy="0.32em" text-anchor="end" font-size="11" fill="#6b7280">${fmt(v)}</text>`);
  }
  bars.forEach((b, i) => {
    const cx = L + slot * i + slot / 2, x = (cx - bw / 2).toFixed(1);
    const after = b.prior + b.gain;
    const tip = b.start ? `${b.full}: ${fmt(b.prior)}`
      : `${b.full}: ${fmt(b.prior)} ${b.gain < 0 ? '-' : '+'} ${fmt(Math.abs(b.gain))} = ${fmt(after)}`;
    out.push(`<g><title>${escapeHtml(tip)}</title>`);
    const base = Math.min(b.prior, after);
    out.push(`<rect x="${x}" y="${y(base).toFixed(1)}" width="${bw.toFixed(1)}" height="${(y(0) - y(base)).toFixed(1)}" fill="#9fb9d8"/>`);
    if (b.gain > 0) {
      out.push(`<rect x="${x}" y="${y(after).toFixed(1)}" width="${bw.toFixed(1)}" height="${(y(b.prior) - y(after)).toFixed(1)}" fill="#eb6834"/>`);
    } else if (b.gain < 0) {
      out.push(`<rect x="${x}" y="${y(b.prior).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, y(after) - y(b.prior)).toFixed(1)}" fill="none" stroke="#dc2626" stroke-width="1.5" stroke-dasharray="3 2"/>`);
    }
    out.push('</g>');
    if (!b.start) {
      const ly = y(Math.max(b.prior, after)) - 5;
      const txt = b.gain > 0 ? '+' + fmt(b.gain) : b.gain < 0 ? '−' + fmt(-b.gain) : '0';
      out.push(`<text x="${cx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="10" fill="${b.gain < 0 ? '#dc2626' : '#374151'}">${txt}</text>`);
    }
    out.push(`<text x="${cx.toFixed(1)}" y="${H - B + 16}" text-anchor="middle" font-size="11" fill="#6b7280">${escapeHtml(b.label)}</text>`);
    if (b.year) out.push(`<text x="${cx.toFixed(1)}" y="${H - B + 30}" text-anchor="middle" font-size="10.5" fill="#9ca3af">${b.year}</text>`);
  });
  out.push('</svg>');
  return out.join('');
}

function displayError(message) {
  const resultsDiv = document.getElementById('results');
  if (resultsDiv) {
    // Append error as a card instead of wiping existing results
    const errDiv = document.createElement('div');
    errDiv.className = 'lookup-error-card';
    errDiv.style.cssText = 'background:#fff0f0; padding:20px; border:1.5px solid #cc0000; margin-bottom:16px; color:#cc0000; font-family:var(--mono,"IBM Plex Mono",monospace); font-size:13px;';
    errDiv.textContent = `Error: ${message}`;
    resultsDiv.insertAdjacentElement('afterbegin', errDiv);
  } else {
    console.error(`Error: ${message}`);
  }
}

// ============================================================================
// DOI LOOKUP FUNCTIONS
// ============================================================================

// Helper function to detect if input is a DOI
function isDOI(text) {
  // DOI patterns:
  // - Standard: 10.1234/xyz
  // - URL: https://doi.org/10.1234/xyz
  // - URL: https://dx.doi.org/10.1234/xyz
  
  const doiPatterns = [
    /^10\.\d{4,}\/\S+$/i,                                    // Standard DOI
    /^https?:\/\/doi\.org\/(10\.\d{4,}\/\S+)$/i,           // doi.org URL
    /^https?:\/\/dx\.doi\.org\/(10\.\d{4,}\/\S+)$/i        // dx.doi.org URL
  ];
  
  return doiPatterns.some(pattern => pattern.test(text));
}

// Extract clean DOI from various formats
function extractDOI(text) {
  // If it's a URL, extract the DOI part
  const urlMatch = text.match(/doi\.org\/(10\.\d{4,}\/\S+)/i);
  if (urlMatch) {
    return urlMatch[1].replace(/[.,;:)\]}>"'\s]+$/, '');
  }

  // Otherwise assume it's already a clean DOI; strip trailing sentence
  // punctuation (period, comma, etc.) often copied from prose/citations.
  // Only trailing chars are removed, so periods within a DOI are preserved.
  return text.trim().replace(/[.,;:)\]}>"'\s]+$/, '');
}

// ============================================================================
// SESSION CACHE — lives only while the tab is open, clears on tab close
// ============================================================================
const SCACHE_PREFIX = 'doi_sc_';

function _sessionCacheGet(doi) {
  try {
    const raw = sessionStorage.getItem(SCACHE_PREFIX + doi.toLowerCase());
    if (!raw) return null;
    const { data, linksHtml } = JSON.parse(raw);
    console.log(`[Session Cache] HIT for ${doi}`);
    return { data, linksHtml };
  } catch (e) { return null; }
}

function _sessionCacheSet(doi, data, linksHtml) {
  try {
    const serialisable = JSON.parse(JSON.stringify(data));
    sessionStorage.setItem(SCACHE_PREFIX + doi.toLowerCase(), JSON.stringify({
      data: serialisable,
      linksHtml
    }));
    console.log(`[Session Cache] SET for ${doi}`);
  } catch (e) {
    console.warn('[Session Cache] Failed to write:', e);
  }
}

// Handler for DOI lookup
async function handleDOILookup(doiInput) {
  const doi = extractDOI(doiInput);

  // Check session cache first — avoids re-fetching on page reload from extension
  const cached = _sessionCacheGet(doi);
  if (cached) {
    // Results cached before the monthly chart existed have no _icite12
    if (!cached.data._icite12) {
      cached.data._icite12 = await _lookupIcite12(cached.data.pubmedPMID).catch(() => ({ status: 'unavailable' }));
    }
    showDOIModal(cached.data, cached.linksHtml);
    return;
  }

  try {
    console.log(`[DOI Lookup] Starting lookup for: ${doi}`);

    // ── Fast pre-flight: validate DOI exists via doi.org/doiRA (1-2 seconds) ──
    // This gives the user immediate feedback and avoids a 16+ second wait on bad DOIs.
    const statusEl = document.getElementById('status');
    if (statusEl) statusEl.innerHTML = `<span class="spinner"></span>Validating DOI: ${escapeHtml(doi)}`;

    let raData = null;
    try {
      const raResp = await Promise.race([
        fetch(`https://doi.org/doiRA/${doi}`),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000))
      ]);
      if (raResp.ok) raData = await raResp.json();
    } catch (e) {
      console.warn('[DOI Pre-check] RA fetch failed:', e.message);
    }

    const ra = raData?.[0]?.RA || null;
    const raError = raData?.[0]?.status === 'DOI does not exist' || raData?.[0]?.status === 'Invalid DOI';

    if (raError || (!ra && raData)) {
      // DOI definitively not found — abort immediately, no card rendered
      throw new Error(`DOI not found — please check and try again: ${doi}`);
    }

    if (!ra) {
      // doi.org unreachable (timeout/network) — warn but continue, RA fetch in performLookup will retry
      console.warn('[DOI Pre-check] Could not reach doi.org, continuing with lookup...');
    }

    // ── DOI confirmed — update status and proceed ──
    if (statusEl) statusEl.innerHTML = `<span class="spinner"></span>DOI found (${escapeHtml(ra || 'unknown RA')}), fetching data: ${escapeHtml(doi)}`;
    console.log(`[DOI Lookup] Pre-check passed: RA = ${ra}`);
    
    // Step 1: Get DOI RA data (CrossRef, DataCite, JaLC, mEDRA, etc.)
    // Pass pre-fetched raData so performLookup can skip the duplicate RA fetch
    const doiResult = await window.DOILookup.performLookup(doi, raData);
    
    if (doiResult.error) {
      throw new Error(`Failed to fetch DOI information: ${doiResult.message}`);
    }
    
    console.log('[DOI Lookup] DOI RA data fetched successfully');
    
    // Step 2: Get PubMed data (if available)
    let pubmedResult = {};
    try {
      console.log('[DOI Lookup] Checking PubMed...');
      pubmedResult = await window.PubMedLookup.fetchPubMedData(doi);
      
      if (pubmedResult.pubmedFound) {
        console.log(`[DOI Lookup] Found in PubMed: PMID ${pubmedResult.pubmedPMID}`);
      } else {
        console.log('[DOI Lookup] Not found in PubMed');
      }
    } catch (pubmedError) {
      console.error('[DOI Lookup] PubMed fetch error (non-fatal):', pubmedError);
    }
    
    // Step 3: Merge all data
    const allData = {
      ...doiResult,
      ...pubmedResult
    };

    // Bridge PubMed iCite field names → _icite* names used by display code
    if (allData.pubmedCitationCountSource === 'iCite') {
      allData._iciteCitations = allData.pubmedCitationCount ?? null;
      allData._iciteRcr = allData.pubmedRCR && allData.pubmedRCR !== '-'
        ? allData.pubmedRCR : null;
      allData._iciteClin = allData.pubmedClinCitedBy ?? null;
    }
    
    // iCite monthly citations: runs alongside the external checks below
    const icite12Promise = _lookupIcite12(allData.pubmedPMID).catch(() => ({ status: 'unavailable' }));

    console.log('[DOI Lookup] All data fetched, checking external services...');
    if (statusEl) statusEl.innerHTML = `<span class="spinner"></span>Enriching metadata: ${escapeHtml(doi)}`;
    
    // Step 4: Check all external services BEFORE showing modal
    let linksData = null;
    try {
      linksData = await checkAllDOILinks(allData.doiOrgDoi, allData);
    } catch (linksError) {
      console.error('[DOI Lookup] Links check error (non-fatal):', linksError);
    }
    
    allData._icite12 = await icite12Promise;

    console.log('[DOI Lookup] All data ready, displaying modal');

    // Cache in session before displaying
    _sessionCacheSet(doi, allData, linksData);

    // Display results in modal - all data complete
    showDOIModal(allData, linksData);
    
  } catch (error) {
    console.error('[DOI Lookup] Fatal error:', error);
    throw error;
  }
}

// Render DOI results inline into the page (#results). Name kept for compatibility.
// ========================================
// TEXT OVERVIEW - rule-based plain-language summary of the measure lines.
// Shown in a popup from the [Text version] link next to the Summary heading.
// Same inputs always give the same text. Measures with no data are left out, never guessed.
// ========================================
function _buildTextOverview(result, ctx) {
  const src = s => ` <span class="dl-src">(${s})</span>`;
  const fmtN = n => Number(n).toLocaleString('en-US');
  const name = (g, f) => [g, f].filter(Boolean).join(' ').trim();
  const fmtDate = iso => {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  };
  const p1 = [];
  const p2 = [];

  // ---- Warnings first ----
  const ue = ctx.updateEntries || [];
  const has = t => ue.some(e => e.type === t);
  const retractedCr = has('retraction');
  const retractedBy = result._retractedBy || [];   // set by showDOIModal before this runs
  if (retractedBy.length) {
    // Crossref withdrawal/removal with no retraction from any source: name it as such
    const kindT = (!has('retraction') && retractedBy.length === 1 && retractedBy[0] === 'Crossref')
      ? (has('withdrawal') ? 'withdrawal' : 'removal') : 'retraction';
    const kind = { retraction: 'retracted', withdrawal: 'withdrawn', removal: 'removed' }[kindT];
    const d = fmtDate(ue.find(e => e.type === kindT)?.date);
    const by = retractedBy.join(', ');
    p1.push(`<span class="dl-warn">This paper has been ${kind}${d ? ` (${d})` : ''}.</span> Its findings should not be relied on.${src(by)}`);
  } else {
    const eocBy = result._eocBy || [];   // set by showDOIModal before this runs
    if (eocBy.length) {
      p1.push(`<span class="dl-warn-amber">The publisher has issued an expression of concern</span>, meaning questions have been raised about this paper that are not yet resolved.${src(eocBy.join(', '))}`);
    }
    if (has('withdrawal')) p1.push(`A withdrawal notice is recorded for this paper.${src('Crossref')}`);
    const corrCr = has('correction');
    const corrPm = !!result.pubmedHasCorrection;
    if (corrCr || corrPm) {
      p1.push(`A correction has been published for it.${src([corrCr && 'Crossref', corrPm && 'PubMed'].filter(Boolean).join(', '))}`);
    }
  }
  if (result.pubmedIsPreprint) p1.push(`It is a preprint, so it may not yet have been peer reviewed.${src('PubMed')}`);
  if (p1.length === 0 && (result.doiOrgRa === 'Crossref' || result.pubmedFound)) {
    p1.push('No retraction, correction or expression of concern is recorded.');
  }

  // ---- Year and journal ----
  const year = ctx.summaryDate ? String(ctx.summaryDate).substring(0, 4) : null;
  const journal = ctx.summaryJournal ? `<i>${escapeHtml(ctx.summaryJournal)}</i>` : null;
  const sjr = ctx.sjrScore;
  const q = result._sjrQuartile || '';
  const qText = { Q1: 'in the top 25%', Q2: 'in the 25–50% band', Q3: 'in the 50–75% band', Q4: 'in the bottom 25%' }[q];
  if (year || journal) {
    let s = 'Published' + (year ? ` in ${year}` : '') + (journal ? ` in ${journal}` : '');
    if (sjr !== null && qText) s += `, a journal that ranks ${qText} of journals in its best subject category by SJR score (${sjr})`;
    else if (sjr !== null)     s += `, with an SJR score of ${sjr}`;
    p1.push(s + '.');
  }

  // ---- Citations ----
  const oaCites = result._openAlexCitations ?? null;
  const crCites = result.doiOrgCitationCount ?? result.raCitationCount ?? null;
  const cites = oaCites ?? crCites;
  if (cites !== null) {
    p1.push(`It has been cited ${fmtN(cites)} time${Number(cites) === 1 ? '' : 's'}.${src(oaCites !== null ? 'OpenAlex' : 'Crossref')}`);
  }
  if (result._openAlexUnder1Yr) {
    p1.push('It is less than a year old, too early to compare its citations with other papers in its field.');
  } else if (result._openAlexFwci !== null && result._openAlexFwci !== undefined) {
    const f = Math.round(result._openAlexFwci * 100) / 100;
    const how = f >= 1.2 ? 'above' : f <= 0.8 ? 'below' : 'close to';
    let s = `That is ${f}× the average for papers of the same field, type and year, ${how} average`;
    if (result._openAlexTop1)       s += ', placing it in the top 1%';
    else if (result._openAlexTop10) s += ', placing it in the top 10%';
    p1.push(s + `.${src('OpenAlex FWCI')}`);
  }
  const rcr = result._iciteRcr;
  if (rcr !== null && rcr !== undefined && rcr !== '') {
    const r = Number(rcr);
    const how = r >= 1.2 ? 'above' : r <= 0.8 ? 'below' : 'close to';
    p1.push(`Among PubMed papers its Relative Citation Ratio is ${rcr}, ${how} the benchmark of 1.0 for NIH-funded papers in the same field.${src('iCite')}`);
  }

  // ---- Paragraph 2: access, indexing, funding, authors ----
  if (result._oaFreePdf) p2.push('A free full-text version is available.');
  if (result._doajFound === true) p2.push(`The journal is open access and listed in the Directory of Open Access Journals.${src('DOAJ')}`);
  if (result.pubmedFound === true) {
    p2.push(result.pubmedIsMedline ? `It is indexed in PubMed and MEDLINE.${src('PubMed')}` : `It is in PubMed but not indexed in MEDLINE.${src('PubMed')}`);
  } else if (result.pubmedFound === false) {
    p2.push(`It is not in PubMed.${src('PubMed')}`);
  }

  const grants = result._resolvedGrants || [];
  if (grants.length > 0) {
    const byAgency = new Map();
    const seen = new Set();
    grants.forEach(g => {
      const key = `${(g.agency || '').toLowerCase()}|${(g.grantId || '').toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      const a = g.agency || 'an unnamed funder';
      if (!byAgency.has(a)) byAgency.set(a, 0);
      if (g.grantId) byAgency.set(a, byAgency.get(a) + 1);
    });
    const list = [...byAgency.entries()].map(([a, n]) => escapeHtml(a) + (n > 0 ? ` (${n} grant${n === 1 ? '' : 's'})` : ''));
    const shown = list.slice(0, 3);
    const more = list.length - shown.length;
    let s = shown.length === 1 ? shown[0] : shown.slice(0, -1).join(', ') + ' and ' + shown[shown.length - 1];
    if (more > 0) s = shown.join(', ') + ` and ${more} other funder${more === 1 ? '' : 's'}`;
    p2.push(`Funding is reported from ${s}.${src(result._resolvedGrantsSource || '')}`);
  }

  // Authors
  const n = ctx.authorCount;
  if (n > 0) p2.push(n === 1 ? 'It has a single author.' : `It has ${fmtN(n)} authors.`);
  const authors = [
    { role: n === 1 ? 'The author' : 'The first author', nm: name(ctx.firstGiven, ctx.firstFamily), m: ctx.firstMetrics, orcid: ctx.firstOrcid },
  ];
  if (n > 1) authors.push({ role: 'The last author', nm: name(ctx.lastGiven, ctx.lastFamily), m: ctx.lastMetrics, orcid: ctx.lastOrcid });
  const hs = authors.filter(a => a.m && a.m.hIndex !== null && a.m.hIndex !== undefined);
  if (hs.length > 0) {
    const phr = hs.map((a, i) => `${i === 0 ? a.role : a.role.toLowerCase()}${a.nm ? `, ${escapeHtml(a.nm)},` : ''} has an h-index of ${a.m.hIndex}`);
    p2.push(`${phr.join('; ')}.${src('OpenAlex')} An h-index of 20 means 20 of a researcher's papers have each been cited at least 20 times.`);
  }
  // Other retracted papers by those authors (same count rule as the measure lines)
  const retr = authors.map(a => {
    if (!a.orcid || a.orcid === 'N/A') return null;
    const r = (result._authorRetractions || {})[a.orcid];
    if (!r || r.count === null || r.count === undefined) return null;
    let c = r.count;
    if (result._oaIsRetracted && c > 0) c -= 1;
    return { role: a.role, c };
  });
  const flagged = retr.filter(r => r && r.c > 0);
  if (flagged.length > 0) {
    flagged.forEach(r => p2.push(`<span class="dl-warn">${r.role} has ${r.c} other retracted paper${r.c === 1 ? '' : 's'}.</span>${src('OpenAlex')}`));
  } else if (retr.length > 0 && retr.every(r => r && r.c === 0)) {
    p2.push(retr.length === 1 ? `The author has no other retracted papers on record.${src('OpenAlex')}`
                              : `Neither the first nor the last author has other retracted papers on record.${src('OpenAlex')}`);
  }

  const para = arr => arr.length ? `<p>${arr.join(' ')}</p>` : '';
  const body = para(p1) + para(p2);
  return `<div class="dl-overview">${body || '<p>Not enough data was found to write an overview.</p>'}</div>`;
}

// Popup for the [Text version] link: copies the card's hidden overview into a box with a Close button.
function _showTextOverview(id) {
  const srcEl = document.getElementById(id);
  if (!srcEl) return;
  if (!document.getElementById('dl-overview-style')) {
    const st = document.createElement('style');
    st.id = 'dl-overview-style';
    st.textContent = '.dl-overview{font-size:16px;color:#333;line-height:1.6;}.dl-overview p{margin:0 0 12px;}'
      + '.dl-overview .dl-src{color:#999;font-size:11px;}.dl-overview .dl-warn{color:#cc0000;font-weight:bold;}'
      + '.dl-overview .dl-warn-amber{color:#e07000;font-weight:bold;}';
    document.head.appendChild(st);
  }
  const old = document.getElementById('dl-overview-popup');
  if (old) old.remove();
  const overlay = document.createElement('div');
  overlay.id = 'dl-overview-popup';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.35);z-index:10000;display:flex;align-items:center;justify-content:center;padding:20px;';
  overlay.innerHTML = '<div style="background:#fff;max-width:760px;width:100%;max-height:85vh;overflow:auto;padding:22px 26px 18px;border-left:4px solid #005a8c;box-shadow:0 4px 20px rgba(0,0,0,0.25);">'
    + '<div style="font-weight:bold;color:#005a8c;font-size:17px;margin-bottom:12px;">Summary &mdash; text version</div>'
    + srcEl.innerHTML
    + '<div style="text-align:right;margin-top:6px;"><button type="button" class="dl-ov-close" style="font-family:IBM Plex Mono,monospace;font-size:13px;font-weight:600;padding:7px 16px;background:#005a8c;color:#fff;border:none;cursor:pointer;">Close</button></div>'
    + '</div>';
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  overlay.addEventListener('click', e => { if (e.target === overlay || e.target.classList.contains('dl-ov-close')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
}

function showDOIModal(result, linksHtml) {
  
  // Helper function to format timestamps in human-readable format
  const formatTimestampHuman = (timestamp) => {
    if (!timestamp) return 'N/A';
    
    try {
      const date = new Date(timestamp);
      
      // Check if valid date
      if (isNaN(date.getTime())) {
        return timestamp; // Return original if can't parse
      }
      
      // Format: "January 15, 2020 at 10:30 AM UTC"
      const options = {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZoneName: 'short'
      };
      
      return date.toLocaleString('en-US', options);
    } catch (error) {
      return timestamp; // Return original if error
    }
  };
  
  // Build content HTML
  let html = '';

  // ========================================
  // SUMMARY HEADER BLOCK (no title)
  // ========================================
  const summaryTitle  = result.doiOrgTitle   || result.raTitle   || result.pubmedTitle || null;
  const summaryDate   = result.doiOrgPublishedDate || result.raPublishedDate || result.doiOrgEarliestTimestamp || result.pubmedPublishDate || result.pubmedYear || null;
  const summaryPublisher = result.doiOrgPublisher || result.raPublisher || null;
  const summaryJournal   = result.doiOrgJournal   || result.raJournal   || result.pubmedJournalFull || result.pubmedJournal || null;
  const summaryDoi    = result.doiOrgDoi || null;
  const summaryRa     = result.doiOrgRa  || null;
  const summaryRaDataUrl = summaryRa === 'Crossref'  ? `https://api.crossref.org/works/${summaryDoi}`  :
                           summaryRa === 'DataCite'  ? `https://api.datacite.org/dois/${summaryDoi}`   :
                           summaryRa === 'JaLC'      ? `https://api.japanlinkcenter.org/dois/${summaryDoi}` :
                           summaryRa === 'mEDRA'     ? `https://api.medra.org/metadata/${summaryDoi}`  : null;

  // Parse all ISSNs for summary — include PubMed ISSNs as fallback
  const summaryIssnRaw = result.doiOrgIssn || result.raIssn;
  let summaryIssns = [];
  if (summaryIssnRaw) {
    try {
      const arr = typeof summaryIssnRaw === 'string' && summaryIssnRaw.startsWith('[') ? JSON.parse(summaryIssnRaw) : [summaryIssnRaw];
      summaryIssns = arr.map(i => i.trim()).filter(Boolean);
    } catch (e) { summaryIssns = []; }
  }
  // Fallback: append PubMed ISSNs if RA data didn't provide any
  if (result.pubmedISSN && !summaryIssns.includes(result.pubmedISSN)) {
    summaryIssns.push(result.pubmedISSN);
  }
  if (result.pubmedESSN && !summaryIssns.includes(result.pubmedESSN)) {
    summaryIssns.push(result.pubmedESSN);
  }

  // Quality from SJR (will be computed after SJR lookup below, placeholder for now)
  // We attach it to result._sjrScore in checkAllDOILinks
  const sjrScore = result._sjrScore ? parseFloat(result._sjrScore) : null;
  const quality = sjrScore === null ? 'Quality Unknown (no SJR data)'
                : sjrScore >= 3    ? 'High Quality'
                : sjrScore >= 0.8  ? 'Good Quality'
                : 'Low Quality';
  const qualityBg     = sjrScore >= 3   ? '#d4edda' : sjrScore >= 0.8 ? '#d4edda' : '#f0f0f0';
  const qualityBorder = sjrScore >= 3   ? '#82c882' : sjrScore >= 0.8 ? '#82c882' : '#ccc';
  const qualityText   = sjrScore >= 3   ? '#2d6a2d' : sjrScore >= 0.8 ? '#2d6a2d' : '#666';

  // Source selection: pick set with most ORCIDs — RA wins ties, OpenAlex included
  const isValidTop = v => v && v !== 'N/A';
  const raFirstOrcidTop  = result.raFirstAuthorOrcid  || null;
  const raLastOrcidTop   = result.raLastAuthorOrcid   || null;
  const pmFirstOrcidTop  = result.pubmedAuthorFirstORCID || null;
  const pmLastOrcidTop   = result.pubmedAuthorLastORCID  || null;
  const oaFirstOrcidTop  = result._oaFirstAuthorOrcid || null;
  const oaLastOrcidTop   = result._oaLastAuthorOrcid  || null;
  const raScoreTop = (isValidTop(raFirstOrcidTop) ? 1 : 0) + (isValidTop(raLastOrcidTop) ? 1 : 0);
  const pmScoreTop = (isValidTop(pmFirstOrcidTop) ? 1 : 0) + (isValidTop(pmLastOrcidTop) ? 1 : 0);
  const oaScoreTop = (isValidTop(oaFirstOrcidTop) ? 1 : 0) + (isValidTop(oaLastOrcidTop) ? 1 : 0);
  // Pick source: RA wins ties with PubMed; OpenAlex wins only if it has strictly more ORCIDs
  const bestScore = Math.max(raScoreTop, pmScoreTop, oaScoreTop);
  const useOATop = oaScoreTop === bestScore && oaScoreTop > raScoreTop && oaScoreTop > pmScoreTop;
  const useRATop = !useOATop && raScoreTop >= pmScoreTop;
  const authorSourceTop = useOATop ? 'OpenAlex' : useRATop ? (result.doiOrgRa || 'RA') : 'PubMed';

  // Resolve fields from chosen source
  let topFirstFamily  = useOATop ? null : useRATop ? (result.raFirstAuthorFamily || result.doiOrgFirstAuthorFamily) : null;
  let topFirstGiven   = useOATop ? (result._oaFirstAuthorName || null) : useRATop ? (result.raFirstAuthorGiven  || result.doiOrgFirstAuthorGiven)  : (result.pubmedAuthorFirst || null);
  let   topFirstOrcid   = useOATop ? oaFirstOrcidTop : useRATop ? (result.raFirstAuthorOrcid  || result.doiOrgFirstAuthorOrcid)  : (result.pubmedAuthorFirstORCID || null);
  let   topFirstOrcidUrl= null;

  let topLastFamily   = useOATop ? null : useRATop ? (result.raLastAuthorFamily  || result.doiOrgLastAuthorFamily)  : null;
  let topLastGiven    = useOATop ? (result._oaLastAuthorName || null) : useRATop ? (result.raLastAuthorGiven   || result.doiOrgLastAuthorGiven)   : (result.pubmedAuthorLast || null);
  let   topLastOrcid    = useOATop ? oaLastOrcidTop : useRATop ? (result.raLastAuthorOrcid   || result.doiOrgLastAuthorOrcid)   : (result.pubmedAuthorLastORCID || null);
  let   topLastOrcidUrl = null;

  // Fallback: if chosen source has no first author name, try PubMed then OpenAlex
  if (!topFirstGiven && !topFirstFamily) {
    if (result.pubmedAuthorFirst) {
      topFirstGiven = result.pubmedAuthorFirst;
    } else if (result._oaFirstAuthorName) {
      topFirstGiven = result._oaFirstAuthorName;
    }
  }
  if (!topLastGiven && !topLastFamily) {
    if (result.pubmedAuthorLast) {
      topLastGiven = result.pubmedAuthorLast;
    } else if (result._oaLastAuthorName) {
      topLastGiven = result._oaLastAuthorName;
    }
  }

  const topFirstAffRaw  = useOATop ? null : useRATop ? (result.raFirstAuthorAffiliation || result.doiOrgFirstAuthorAffiliation) : null;
  const topLastAffRaw   = useOATop ? null : useRATop ? (result.raLastAuthorAffiliation || result.doiOrgLastAuthorAffiliation) : null;

  // Fall back to OpenAlex ORCIDs when the chosen source doesn't have them
  if (!isValidTop(topFirstOrcid) && isValidTop(oaFirstOrcidTop)) topFirstOrcid = oaFirstOrcidTop;
  if (!isValidTop(topLastOrcid)  && isValidTop(oaLastOrcidTop))  topLastOrcid  = oaLastOrcidTop;

  // Build ORCID URLs from resolved IDs
  topFirstOrcidUrl = isValidTop(topFirstOrcid) ? `https://orcid.org/${topFirstOrcid}` : null;
  topLastOrcidUrl  = isValidTop(topLastOrcid)  ? `https://orcid.org/${topLastOrcid}`  : null;

  // Author count
  let authorCountTop = 0;
  if (result.doiOrgAuthors || result.raAuthors) {
    try {
      const arr = result.doiOrgAuthors || result.raAuthors;
      const parsed = typeof arr === 'string' ? JSON.parse(arr) : arr;
      if (Array.isArray(parsed)) authorCountTop = parsed.length;
    } catch (e) { /* leave at 0 */ }
  }
  if (authorCountTop === 0 && result.pubmedAuthorCount) {
    authorCountTop = parseInt(result.pubmedAuthorCount, 10) || 0;
  }

  // Helper to parse affiliation text
  const parseAffiliation = (raw) => {
    if (!raw || raw === 'N/A') return null;
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        const text = arr.map(a => typeof a === 'string' ? a : a.name || '').filter(Boolean).join(', ');
        return text || null; // Return null if array was empty or all entries were empty
      }
    } catch (e) { /* not JSON */ }
    return raw || null;
  };

  // Helper to pull every ROR (in listed order, de-duplicated) out of an RA affiliation JSON string
  // Crossref: [{ name, id: [{ id: "https://ror.org/...", "id-type": "ROR" }] }]
  // DataCite: [{ name, affiliationIdentifier: "https://ror.org/...", affiliationIdentifierScheme: "ROR" }]
  const extractRors = (raw) => {
    if (!raw || raw === 'N/A') return [];
    let arr;
    try { arr = JSON.parse(raw); } catch (e) { return []; }
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (const a of arr) {
      if (!a || typeof a !== 'object') continue;
      const cr = Array.isArray(a.id) ? a.id.find(x => x && x.id && String(x['id-type'] || '').toUpperCase() === 'ROR') : null;
      const url = cr ? cr.id
        : (String(a.affiliationIdentifierScheme || '').toUpperCase() === 'ROR' ? a.affiliationIdentifier : null);
      if (!url) continue;
      const id = String(url).replace(/^https?:\/\/ror\.org\//, '');
      if (!out.some(r => r.id === id)) out.push({ id, name: a.name || null });
    }
    return out;
  };

  // Helper to render one author block with scores
  const authorBlockTop = (label, family, given, orcidId, orcidUrl, affiliation, ror, metrics) => {
    const hasName  = family || given;
    const hasOrcid = isValidTop(orcidId);

    // Name
    html += '<div style="margin-bottom: 2px;">';
    html += `<span style="color: #666; font-weight: bold;">${label}:</span> `;
    html += hasName
      ? `<span style="color: #333;">${escapeHtml(given)} ${escapeHtml(family)}</span>`
      : '<span style="color: #ccc;">none</span>';
    html += '</div>';

    // ORCID
    html += '<div style="margin-bottom: 2px; margin-left: 15px;">';
    html += '<span style="color: #666;">ORCID:</span> ';
    html += hasOrcid
      ? `<span style="color: #333; font-family: monospace;">${escapeHtml(orcidId)}</span>`
      : '<span style="color: #333;">not available</span>';
    html += '</div>';

    // Scores
    html += '<div style="margin-bottom: 2px; margin-left: 15px;">';
    if (metrics) {
      html += `<span style="color: #333;">h-index: ${metrics.hIndex ?? 'N/A'}, i10-index: ${metrics.i10Index ?? 'N/A'}, 2yr cites: ${metrics.twoYrCites ?? 'N/A'} <span style="color: #999; font-size: 11px;">(OpenAlex via ORCID)</span></span>`;
    } else {
      html += '<span style="color: #333;">h-index: N/A, i10-index: N/A, 2yr cites: N/A</span>';
    }
    html += '</div>';

    // Other retracted papers by this author (OpenAlex, by ORCID) - about the author, not this paper
    html += '<div style="margin-bottom: 2px; margin-left: 15px;">';
    {
      const r = hasOrcid ? (result._authorRetractions || {})[orcidId] : null;
      let n = r ? r.count : null;
      if (n !== null && n !== undefined && result._oaIsRetracted && n > 0) n -= 1;   // leave this article out
      const why = !hasOrcid ? 'no ORCID' : !r ? 'not checked' : (r.status || 'not checked');
      const tip = "Number of this author's other papers that have been retracted, from OpenAlex. It is about the author's record, not about this paper." +
                  (result._oaIsRetracted ? ' This paper is also retracted; it is not included in the count.' : '');
      html += `<span title="${escapeHtml(tip)}" style="color: #666;">Other retracted papers:</span> `;
      if (n === null || n === undefined) {
        html += `<span style="color: #333;">- (${escapeHtml(why)})</span>`;
      } else if (n > 0) {
        const url = `https://openalex.org/works?filter=authorships.author.orcid:${encodeURIComponent(orcidId)},is_retracted:true,type:!retraction`;
        html += `<a href="${url}" target="_blank" title="${escapeHtml(tip)}" style="color: #cc0000; font-weight: bold;">${n}</a>`;
      } else {
        html += `<span title="${escapeHtml(tip)}" style="color: #333;">0</span>`;
      }
      html += ' <span style="color: #999; font-size: 11px;">(OpenAlex via ORCID)</span>';
    }
    html += '</div>';

    // Affiliation
    html += '<div style="margin-bottom: 2px; margin-left: 15px;">';
    const affText = parseAffiliation(affiliation);
    html += affText
      ? `<span style="color: #333;">${escapeHtml(affText)}</span>`
      : '<span style="color: #ccc;">No affiliation data available</span>';
    html += '</div>';

    // ROR - always shown so the field is visible even when empty
    html += '<div style="margin-bottom: 2px; margin-left: 15px;">';
    html += '<span style="color: #666;">ROR:</span> ';
    html += (Array.isArray(ror) && ror.length > 0)
      ? ror.map(r => `<a href="https://ror.org/${encodeURIComponent(r.id)}" target="_blank" style="color: #005a8c; font-family: monospace;">${escapeHtml(r.id)}</a>${r.name ? ` <span style="color: #333;">${escapeHtml(r.name)}</span>` : ''}`).join(', ')
      : '<span style="color: #333;">not available</span>';
    html += '</div>';

    // PubMed | ORCID | OpenAlex links
    html += '<div style="margin-bottom: 10px; margin-left: 15px;">';
    if (hasOrcid) {
      const pubmedOrcidUrl   = `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(orcidId)}[auid]`;
      const openAlexOrcidUrl = `https://openalex.org/authors/orcid:${orcidId}`;
      html += `<a href="${pubmedOrcidUrl}" target="_blank" style="color: #005a8c;">PubMed</a>`;
      html += ' | ';
      html += `<a href="${orcidUrl}" target="_blank" style="color: #005a8c;">ORCID</a>`;
      html += ' | ';
      html += `<a href="${openAlexOrcidUrl}" target="_blank" style="color: #005a8c;">OpenAlex</a>`;
    } else {
      html += '<span style="color: #ccc;">PubMed | ORCID | OpenAlex</span>';
    }
    html += '</div>';
  };

  // Use pre-fetched metrics from result._authorMetrics
  const firstMetrics = result._authorMetrics?.first || null;
  const lastMetrics  = result._authorMetrics?.last  || null;

  // Resolve affiliations - use RA first, fall back to PubMed eFetch, then PubMed XML refetch
  const pmAff = result._pubmedAffiliations || null;
  const pmEfetchFirstAff = (result.pubmedAuthorFirstAffiliations && result.pubmedAuthorFirstAffiliations.length > 0)
    ? result.pubmedAuthorFirstAffiliations.join('; ') : null;
  const pmEfetchLastAff = (result.pubmedAuthorLastAffiliations && result.pubmedAuthorLastAffiliations.length > 0)
    ? result.pubmedAuthorLastAffiliations.join('; ') : null;
  const resolvedFirstAff = parseAffiliation(topFirstAffRaw) ? topFirstAffRaw : (pmAff?.first || pmEfetchFirstAff || null);
  const resolvedLastAff  = parseAffiliation(topLastAffRaw)  ? topLastAffRaw  : (pmAff?.last  || pmEfetchLastAff  || null);

  // Resolve RORs - all RORs from the first source that has any: RA (Crossref/DataCite), then OpenAlex.
  // Sources are not mixed, so one institution is not listed twice under different names. No fuzzy matching.
  const pickRors = (...lists) => lists.find(l => Array.isArray(l) && l.length > 0) || [];
  const resolvedFirstRor = pickRors(extractRors(result.raFirstAuthorAffiliation), extractRors(result.doiOrgFirstAuthorAffiliation), result._oaFirstAuthorRor);
  const resolvedLastRor  = pickRors(extractRors(result.raLastAuthorAffiliation),  extractRors(result.doiOrgLastAuthorAffiliation),  result._oaLastAuthorRor);

  // Update source label if PubMed affiliation fallback was used
  const usedPubMedAff = !parseAffiliation(topFirstAffRaw) || !parseAffiliation(topLastAffRaw);
  const displaySource = (usedPubMedAff && (resolvedFirstAff || resolvedLastAff)) ? `${authorSourceTop}/PubMed` : authorSourceTop;

    html += '<div class="dl-summary-box" style="margin-bottom: 24px; padding: 20px; background: #f8f7f3; border-left: 4px solid #005a8c;">';
  const ovId = 'ov-' + Math.random().toString(36).slice(2, 9);
  html += `<div style="font-weight: bold; color: #005a8c; font-size: 17px; margin-bottom: 14px; letter-spacing: 0.5px;">Summary <a href="#" onclick="event.preventDefault(); _showTextOverview('${ovId}')" style="color: #005a8c; font-size: 14px; font-weight: normal; letter-spacing: 0;">[Text version]</a></div>`;

  // DOI
  if (summaryDoi) {
    // Store result reference for citation modal
    const citeRefKey = `_citeRef_${summaryDoi.replace(/[^a-zA-Z0-9]/g, '_')}`;
    window[citeRefKey] = result;

    // Registration Agency (RA) tag — sourced from doi.org/doiRA and stored on
    // result.doiOrgRa during lookup. Shown on every result as a quiet teaching
    // cue that Crossref is one of ~11 RAs (DataCite, mEDRA, JaLC, etc.), and
    // links to the raw doi.org/doiRA JSON so users can see where it comes from.
    const raTag = result.doiOrgRa
      ? `  RA=<a href="https://doi.org/doiRA/${summaryDoi}" target="_blank" style="color: #005a8c;">${result.doiOrgRa}</a>  `
      : ' ';
    let doiLine = `${summaryDoi}${raTag}(<a href="https://doi.org/${summaryDoi}" target="_blank" style="color: #005a8c;">Link</a>)`;
    if (result._oaFreePdf) {
      const label = result._oaLabel || 'Free PDF';
      doiLine += ` (<a href="${result._oaFreePdf}" target="_blank" style="color: #1a7a1a;">${label}</a>)`;
    }
    doiLine += ` | <a href="#" onclick="event.preventDefault(); CitationBuilder.showCiteModal(window['${citeRefKey}'])" style="color: #005a8c;">Cite this paper</a>`;
    html += `<div style="font-family: monospace; font-size: 17px; font-weight: bold; color: #666; margin-bottom: 8px;">${doiLine}</div>`;
    html += `<div class="conn-trigger-slot" style="margin: 0 0 10px;"></div>`;
    // Topic — always show; one line, cut off with "…" when too long (hover shows it in full)
    const topicText = [result._openAlexTopic, result._openAlexSubfield].filter(Boolean).join(' · ') || 'N/A';
    html += `<div title="${escapeHtml(topicText)}" style="color: #333; margin-bottom: 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Topic: ${escapeHtml(topicText)}</div>`;
  }

  // Retraction / correction banner — shown above title when update-to entries exist
  // Collect ALL distinct update entries (a retraction may appear from both publisher + retraction-watch)
  // We dedupe by DOI+type so duplicates from two sources collapse into one entry showing both sources.
  // update-to pointing at ANOTHER DOI means this DOI is the notice for that paper (not itself updated);
  // update-to pointing at its own DOI (in-place retraction) or any updated-by entry means this DOI was updated.
  const _ownDoi = (result.doiOrgDoi || '').toLowerCase();
  const _allUpdateEntries = (() => {
    if (result.doiOrgRa !== 'Crossref') return [];
    const UPDATE_TYPES = ['retraction', 'partial-retraction', 'correction', 'expression-of-concern', 'reinstatement', 'withdrawal', 'removal'];
    const map = new Map();
    const ingest = (raw, fromUpdateTo) => {
      if (!raw) return;
      try {
        const arr = JSON.parse(raw);
        for (const u of arr) {
          const t = _canonUpdateType(u['update-type'] || u.type);
          if (!UPDATE_TYPES.includes(t)) continue;
          const key = `${(u.DOI || '').toLowerCase()}|${t}`;
          if (!map.has(key)) {
            map.set(key, { type: t, DOI: u.DOI || null, sources: [], recordIds: [], label: u.label || null, date: u.updated?.['date-time'] || null,
                           isNotice: fromUpdateTo && (u.DOI || '').toLowerCase() !== _ownDoi });
          }
          const entry = map.get(key);
          if (u.source && !entry.sources.includes(u.source)) entry.sources.push(u.source);
          if (u['record-id'] && !entry.recordIds.includes(String(u['record-id']))) entry.recordIds.push(String(u['record-id']));
        }
      } catch (e) { /* skip */ }
    };
    ingest(result.raUpdateTo, true);
    ingest(result.raUpdatedBy, false);
    return [...map.values()];
  })();
  const _updateEntries = _allUpdateEntries.filter(e => !e.isNotice);
  const _noticeEntries = _allUpdateEntries.filter(e => e.isNotice);
  // Retracted? One rule for the whole card and for index.html (alerts, CSV, extension summary).
  // Withdrawal and removal count as retracted too (Retraction Watch and the PPS call all three annulled)
  const _retractedBy = _retractionSources(result, _updateEntries.some(e => ['retraction', 'withdrawal', 'removal'].includes(e.type)), _noticeEntries.some(e => e.type === 'retraction'));
  result._retractedBy = _retractedBy;
  result._isRetracted = _retractedBy.length > 0;
  // Expression of concern: one rule too (index.html reads _hasEOC for the alerts and the CSV).
  const _eocBy = _eocSources(result, _updateEntries.some(e => e.type === 'expression-of-concern'));
  result._eocBy = _eocBy;
  result._hasEOC = _eocBy.length > 0;

  // Title — strip any existing "RETRACTED: " prefix from the title itself to avoid doubling
  if (summaryTitle) {
    const cleanTitle = escapeHtml(summaryTitle.replace(/^RETRACTED:\s*/i, ''));
    const titlePrefix = result._isRetracted ? '<span style="color:#cc0000;">RETRACTED: </span>' : '';
    html += `<div style="font-size: 17px; font-weight: bold; color: #1a1a18; margin-bottom: 10px; line-height: 1.4;">${titlePrefix}${cleanTitle}</div>`;
  }

  // Abstract snippet — PubMed first, fall back to CrossRef, stop if neither.
  // One button expands it: "full abstract" when the abstract is cut short, otherwise
  // "full text". It also reveals the full-text section below (fullText.js), which
  // stays hidden and fetches nothing until that first click.
  {
    // Unique ids so each card's abstract toggles independently
    const absId = 'abs-' + Math.random().toString(36).slice(2, 9);
    const btnStyle = 'font-family:IBM Plex Mono,monospace;font-size:11px;padding:2px 8px;background:#005a8c;color:#fff;border:none;cursor:pointer;vertical-align:middle;margin-left:4px;';
    // Inline toggle: swap the short/full text in place and show/hide the full-text section, no popup
    const expandButton = label => {
      const toggle = `(function(btn){var s=document.getElementById('${absId}-short');var f=document.getElementById('${absId}-full');var ft=document.getElementById('${absId}-ft');var open=btn.getAttribute('data-open')!=='1';btn.setAttribute('data-open',open?'1':'0');if(s&&f){f.style.display=open?'inline':'none';s.style.display=open?'none':'inline';}if(ft){ft.style.display=open?'block':'none';if(open&&window.FullText)window.FullText.open(ft);}btn.textContent=open?'show less':'${label}';})(this)`;
      return ` <button type="button" onclick="${toggle}" style="${btnStyle}">${label}</button>`;
    };
    const rawAbstract = result.pubmedAbstract || result.raAbstract || null;
    if (rawAbstract) {
      // Strip HTML tags (CrossRef can include <jats:p> etc.) and normalise whitespace
      const plain = rawAbstract.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      // Truncate to ~310 chars (roughly 2 lines at this font size), break at a word boundary
      const MAX = 310;
      const needsTruncation = plain.length > MAX;
      const truncated = needsTruncation
        ? plain.slice(0, MAX).replace(/\s+\S*$/, '') + '…'
        : plain;

      // HTML-escape both versions for safe inline rendering (no overlay popup)
      const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const truncatedSafe = esc(truncated);
      const fullSafe = esc(plain);

      if (needsTruncation) {
        html += `<div style="font-size: 14px; color: #555; font-weight: 300; margin-bottom: 10px; line-height: 1.5;">` +
                `<span id="${absId}-short">${truncatedSafe}</span>` +
                `<span id="${absId}-full" style="display:none;">${fullSafe}</span>` +
                expandButton('full abstract') +
                `</div>`;
      } else {
        html += `<div style="font-size: 14px; color: #555; font-weight: 300; margin-bottom: 10px; line-height: 1.5;">${truncatedSafe}${expandButton('full text')}</div>`;
      }
    } else {
      // No abstract from any source — show an explicit note rather than blank
      // space, so users know we checked and there simply isn't one.
      html += `<div style="font-size: 14px; color: #777; font-style: italic; font-weight: 300; margin-bottom: 10px; line-height: 1.5;">No abstract available.${expandButton('full text')}</div>`;
    }

    // Full-text section, hidden until the button above is clicked
    html += `<div class="fulltext-slot" id="${absId}-ft" style="display:none;"></div>`;
  }

  // BoB line — priority order: Retracted, Reinstated, Expression of Concern, Withdrawal, Correction
  // Retraction knocks out EOC and Correction. Reinstatement only shown if also retracted.
  // Withdrawal and Correction are independent of each other.
  {
    const has = (type) => _updateEntries.some(e => e.type === type);
    const hasRetraction = has('retraction');
    const parts = [];
    if (hasRetraction)                      parts.push('Retracted');
    if (hasRetraction && has('reinstatement')) parts.push('Reinstated');
    if (!hasRetraction && has('expression-of-concern')) parts.push('Expression of Concern');
    if (has('partial-retraction'))          parts.push('Partial Retraction');
    if (has('withdrawal'))                  parts.push('Withdrawal');
    if (has('removal'))                     parts.push('Removal');
    if (!hasRetraction && has('correction')) parts.push('Correction');
    const NOTICE_LABELS = { 'retraction': 'Retraction Notice', 'correction': 'Correction Notice', 'expression-of-concern': 'Expression of Concern Notice', 'reinstatement': 'Reinstatement Notice', 'withdrawal': 'Withdrawal Notice', 'partial-retraction': 'Partial Retraction Notice', 'removal': 'Removal Notice' };
    for (const t of new Set(_noticeEntries.map(e => e.type))) parts.push(NOTICE_LABELS[t]);

    // PubMed retraction/correction status
    const pmParts = [];
    if (result.pubmedIsRetractedPublication)                         pmParts.push('Retracted Publication');
    if (result.pubmedHasRetraction && result.pubmedRetractionPMID)   pmParts.push(`Retraction in PMID:${result.pubmedRetractionPMID}`);
    else if (result.pubmedHasRetraction)                             pmParts.push('Retraction in');
    if (result.pubmedPublicationTypes?.includes('Retraction of Publication') || result.pubmedPublicationTypes?.includes('Retraction Notice')) pmParts.push('Retraction Notice');
    // Like the Crossref part: a retraction knocks out the expression of concern
    if (result.pubmedHasEOC && !result.pubmedIsRetractedPublication && !result.pubmedHasRetraction) {
      pmParts.push(result.pubmedEocPMID ? `Expression of concern in PMID:${result.pubmedEocPMID}` : 'Expression of Concern');
    }
    if (result.pubmedPublicationTypes?.includes('Expression of Concern')) pmParts.push('Expression of Concern Notice');
    if (result.pubmedPublicationTypes?.includes('Published Erratum')) pmParts.push('Erratum Notice');
    // Corrected and republished: retracted-and-republished when PubMed also records a retraction
    if (result.pubmedRepublishedInPMID) {
      const retr = result.pubmedIsRetractedPublication || result.pubmedHasRetraction;
      pmParts.push(`${retr ? 'Retracted' : 'Corrected'} and republished in PMID:${result.pubmedRepublishedInPMID}`);
    }
    if (result.pubmedRepublishedFromPMID) pmParts.push(`Corrected and republished from PMID:${result.pubmedRepublishedFromPMID}`);
    if (result.pubmedHasCorrection && result.pubmedCorrectionPMID)   pmParts.push(`Erratum PMID:${result.pubmedCorrectionPMID}`);
    else if (result.pubmedHasCorrection)                             pmParts.push('Erratum');

    const formatCrossrefParts = parts.map(p => {
      // Find the matching entry to get its date
      const typeLookup = p === 'Retracted' ? 'retraction'
                       : p === 'Reinstated' ? 'reinstatement'
                       : p === 'Expression of Concern' ? 'expression-of-concern'
                       : p === 'Partial Retraction' ? 'partial-retraction'
                       : p === 'Withdrawal' ? 'withdrawal'
                       : p === 'Removal' ? 'removal'
                       : p === 'Correction' ? 'correction' : null;
      const entry = typeLookup ? _updateEntries.find(e => e.type === typeLookup) : null;
      let dateStr = '';
      if (entry?.date) {
        try {
          const d = new Date(entry.date);
          if (!isNaN(d.getTime())) {
            dateStr = ` (${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})`;
          }
        } catch (e) { /* skip */ }
      }
      if (p === 'Retracted') return `<span style="color:#cc0000;">Retracted${dateStr}</span>`;
      return `${p}${dateStr}`;
    });
    // Each source is named and its findings are comma-separated, so " | " only ever divides sources.
    // N/A = Crossref is not the agency for this DOI, so it was never the place to look.
    const crossrefLabel = parts.length > 0 ? formatCrossrefParts.join(', ')
                        : (result.doiOrgRa === 'Crossref' ? 'None' : 'N/A');

    const formatPmParts = pmParts.map(p =>
      p === 'Retracted Publication' ? `<span style="color:#cc0000;">Retraction</span>` : p
    );
    const pmStatus = formatPmParts.length > 0 ? formatPmParts.join(', ') : (result.pubmedFound ? 'None' : 'N/A');
    // OpenAlex has one yes/no flag for retraction only (it knows nothing of corrections or
    // expressions of concern), so its clean answer is "Not retracted", not "None".
    // N/A = OpenAlex has no record or did not answer.
    // Flagged by OpenAlex but not counted by the rule = this record is a retraction notice.
    const oaStatus = _retractedBy.includes('OpenAlex') ? `<span style="color:#cc0000;">Retracted</span>`
                   : result._oaIsRetracted === true ? 'Retraction Notice'
                   : result._oaIsRetracted === false ? 'Not retracted' : 'N/A';
    html += `<div style="font-size: 17px; font-weight: bold; color: #333; margin-bottom: 6px;">Retractions/Updates: Crossref: ${crossrefLabel} &nbsp;|&nbsp; PubMed: ${pmStatus} &nbsp;|&nbsp; OpenAlex: ${oaStatus}</div>`;
    // Cited problems: its own line, always shown; not checked when this record is a retraction notice
    const _ptCp = result.pubmedPublicationTypes || [];
    const _isNoticeRec = _noticeEntries.some(e => e.type === 'retraction') || _ptCp.includes('Retraction of Publication')
      || _ptCp.includes('Retraction Notice') || result._openAlexType === 'retraction';
    html += _citedProblemsHtml(result, _isNoticeRec);
  }

  // Quality on its own highlighted line
  {
    const _hasRetraction = result._isRetracted;
    const _hasEOC        = result._hasEOC;
    if (_hasRetraction) {
      html += `<div style="display: inline-block; margin-bottom: 10px; padding: 3px 12px; background: #fff0f0; border: 1px solid #cc0000; font-size: 17px; font-weight: bold; color: #cc0000;">Quality: Retracted (${_retractedBy.length === 1 ? `${_retractedBy[0]} only` : _retractedBy.join(', ')})</div>`;
    } else if (_hasEOC) {
      html += `<div style="display: inline-block; margin-bottom: 10px; padding: 3px 12px; background: #fff8e1; border: 1px solid #e07000; font-size: 17px; font-weight: bold; color: #e07000;">Quality: Expression of Concern (${_eocBy.length === 1 ? `${_eocBy[0]} only` : _eocBy.join(', ')})</div>`;
    } else {
      html += `<div style="display: inline-block; margin-bottom: 10px; padding: 3px 12px; background: ${qualityBg}; border: 1px solid ${qualityBorder}; font-size: 17px; font-weight: bold; color: ${qualityText};">Quality: ${quality}</div>`;
    }
  }

  // Publish date — always show
  {
    const displayDate = summaryDate
      ? (summaryDate.length > 10 ? summaryDate.substring(0, 10) : summaryDate)
      : 'N/A';
    html += `<div style="color: #555; font-size: 17px; font-weight: bold; margin-bottom: 6px;">Publish Date: ${displayDate}</div>`;
  }

  const raHomePage = summaryRa === 'Crossref'  ? `https://search.crossref.org/search/works?q=${encodeURIComponent(summaryDoi)}&from_ui=yes`
                   : summaryRa === 'DataCite'  ? `https://search.datacite.org/works/${summaryDoi}`
                   : summaryRa === 'JaLC'      ? 'https://japanlinkcenter.org/'
                   : summaryRa === 'mEDRA'     ? 'https://www.medra.org/'
                   : null;

  // RA Site | API links
  if (summaryRa) {
    html += '<div style="font-size: 17px; font-weight: bold; margin-bottom: 6px;">';
    html += `<span style="color: #555;">${summaryRa}:</span> `;
    if (raHomePage) {
      html += `<a href="${raHomePage}" target="_blank" style="color: #005a8c;">Site</a>`;
    }
    if (raHomePage && summaryRaDataUrl) html += ' | ';
    if (summaryRaDataUrl) {
      html += `<a href="${summaryRaDataUrl}" target="_blank" style="color: #005a8c;">API Data</a>`;
    }
    html += '</div>';
  }

  // Citations from all sources on one line — always show all six items + chart toggle
  {
    const crossRefCites = result.doiOrgCitationCount ?? result.raCitationCount ?? null;
    const oaCites       = result._openAlexCitations ?? null;
    const oaFwci        = result._openAlexFwci ?? null;
    const ssCites       = result._semSchCitations ?? null;
    const ssInfluential = result._semSchInfluential ?? null;
    const iciteCites    = result._iciteCitations ?? null;
    const rcr           = result._iciteRcr ?? null;
    const ssUrl         = result._semSchUrl || null;
    const iciteUrl      = result._iciteUrl || null;

    let semSchLabel = ssCites !== null ? String(ssCites) : 'N/A';
    if (ssCites !== null && ssInfluential !== null) semSchLabel += ` (${ssInfluential} influential)`;
    const semSchHtml = ssUrl
      ? `<a href="${ssUrl}" target="_blank" style="color: #005a8c;">Sem Sch: ${semSchLabel}</a>`
      : `Sem Sch: ${semSchLabel}`;

    let iciteLabel = iciteCites !== null ? String(iciteCites) : 'N/A';
    const iciteClin = result._iciteClin ?? 0;
    if (iciteCites !== null && iciteClin > 0) iciteLabel += ` <span title="Cited by ${iciteClin} clinical trials or guidelines (iCite)">(${iciteClin} clin)</span>`;
    const iciteHtml = iciteUrl
      ? `<a href="${iciteUrl}" target="_blank" style="color: #005a8c;">iCite: ${iciteLabel}</a>`
      : `iCite: ${iciteLabel}`;

    const rcrLabel = rcr !== null ? String(rcr) : 'N/A';
    const rcrHtml = iciteUrl
      ? `<a href="${iciteUrl}" target="_blank" style="color: #005a8c;">RCR: ${rcrLabel}</a>`
      : `RCR: ${rcrLabel}`;

    const fwciLabel = result._openAlexUnder1Yr
      ? '<span title="Not reported for papers under 1 year old: too few citations for a meaningful field comparison.">&lt;1 Year</span>'
      : oaFwci !== null ? String(Math.round(oaFwci * 100) / 100) + (() => {
          const t = result._openAlexTop1 ? 'Top 1%' : result._openAlexTop10 ? 'Top 10%' : result._openAlexTop10 === false ? 'Not top 10%' : '';
          return t ? ` <span title="Field percentile from OpenAlex: this paper's citations ranked against papers of the same type, year and subfield.">(${t})</span>` : '';
        })() : 'N/A';

    // Top 1% or Top 10% of its field: FWCI in light green, but never on a retracted
    // paper or a retraction notice (red wins)
    const fwciRed = result._isRetracted || result._oaIsRetracted || _noticeEntries.some(e => e.type === 'retraction');
    const fwciTop = !fwciRed && !result._openAlexUnder1Yr && oaFwci !== null && (result._openAlexTop1 === true || result._openAlexTop10 === true);

    // Citation chart toggle icon — active when we have yearly data with citations
    const countsByYear = result._openAlexCountsByYear || [];
    const totalCitedByYear = countsByYear.reduce((s, y) => s + y.count, 0);
    const hasChartData = countsByYear.length > 0 && totalCitedByYear > 0;
    const chartId = `cite-chart-${(summaryDoi || '').replace(/[^a-zA-Z0-9]/g, '-')}`;

    // Small bar-chart icon (SVG) — colored when clickable, greyed out when not
    const chartIconColor = hasChartData ? '#005a8c' : '#ccc';
    const chartIconCursor = hasChartData ? 'cursor:pointer;' : 'cursor:default;';
    const chartIconClick = hasChartData ? `onclick="_toggleCiteChart('${chartId}')"` : '';
    const chartIconHover = hasChartData ? `onmouseenter="_citeChartHoverStart('${chartId}')" onmouseleave="_citeChartHoverEnd('${chartId}')"` : '';
    const chartIconTitle = hasChartData ? 'title="Show citations by year (OpenAlex)"' : 'title="No citation data available"';
    const chartIcon = `<span ${chartIconClick} ${chartIconHover} ${chartIconTitle} style="${chartIconCursor} vertical-align:middle; margin-left:6px; display:inline-block;"><svg width="16" height="14" viewBox="0 0 16 14" style="vertical-align:middle;"><rect x="1" y="8" width="3" height="5" fill="${chartIconColor}" rx="0.5"/><rect x="6" y="4" width="3" height="9" fill="${chartIconColor}" rx="0.5"/><rect x="11" y="1" width="3" height="12" fill="${chartIconColor}" rx="0.5"/></svg></span>`;

    const parts = [
      `CrossRef: ${crossRefCites !== null ? crossRefCites : 'N/A'}`,
      `OpenAlex: ${oaCites !== null ? oaCites : 'N/A'}`,
      fwciTop ? `<span style="background:#e6f4ea; color:#1e5e2a; border:1px solid #b9dcc2; padding:0 6px;">OpenAlex-FWCI: ${fwciLabel}</span>` : `OpenAlex-FWCI: ${fwciLabel}`,
      semSchHtml,
      iciteHtml,
      rcrHtml,
    ];

    // iCite monthly chart icon (second icon) - orange when there is a chart, grey when not
    const ic12 = result._icite12 || { status: result.pubmedPMID ? 'unavailable' : 'notPubmed' };
    const ic12On = ic12.status === 'ok';
    const ic12Id = `cite-chart-m-${(summaryDoi || '').replace(/[^a-zA-Z0-9]/g, '-')}`;
    const ic12Title = ic12On
      ? `PubMed citations by month, ${ic12.months[0].full} \u2013 ${ic12.months[ic12.months.length - 1].full} (NIH iCite): citations from other PubMed articles only, so usually lower than the CrossRef and OpenAlex counts`
      : ic12.status === 'notPubmed' ? 'No monthly PubMed citation chart: not a PubMed article'
      : ic12.status === 'notListed' ? 'No monthly PubMed citation chart for this article. Charts cover only articles added to PubMed in the last 36 months that are among the 40,000 with the most PubMed citations gained in the past 12 months.'
      : 'No monthly PubMed citation chart: the data could not be loaded';
    const ic12Color = ic12On ? '#eb6834' : '#ccc';
    const ic12Attrs = ic12On
      ? `onclick="_toggleCiteChart('${ic12Id}')" onmouseenter="_citeChartHoverStart('${ic12Id}')" onmouseleave="_citeChartHoverEnd('${ic12Id}')" style="cursor:pointer;`
      : `style="cursor:default;`;
    const ic12Icon = `<span ${ic12Attrs} vertical-align:middle; margin-left:2px; display:inline-block;" title="${escapeHtml(ic12Title)}"><svg width="16" height="14" viewBox="0 0 16 14" style="vertical-align:middle;"><rect x="1" y="8" width="3" height="5" fill="${ic12Color}" rx="0.5"/><rect x="6" y="4" width="3" height="9" fill="${ic12Color}" rx="0.5"/><rect x="11" y="1" width="3" height="12" fill="${ic12Color}" rx="0.5"/></svg></span>`;

    html += `<div style="color: #555; font-size: 17px; font-weight: bold; margin-bottom: 6px;">Citations &mdash; ${chartIcon} | ${ic12Icon} ${parts.join(' &nbsp;|&nbsp; ')}</div>`;

    // Hidden iCite monthly chart - opened by the second icon
    if (ic12On) {
      const r12 = ic12.rec;
      const fmt = (n) => Number(n).toLocaleString();
      const lastMonth = ic12.months[ic12.months.length - 1].full;
      const sw = (c, dashed) => `<span style="display:inline-block; width:10px; height:10px; margin-right:4px; vertical-align:-1px; ${dashed ? `border:1.5px dashed ${c}` : `background:${c}`}"></span>`;
      const hasDrop = r12.gains.some(g => g < 0);
      const line = (t, color) => `<div style="font-family:IBM Plex Mono,monospace; font-size:12px; color:${color || '#555'}; margin-top:2px;">${escapeHtml(t)}</div>`;
      html += `<div id="${ic12Id}" style="display:none; background:#fafaf8; border:1.5px solid #d8d5cc; padding:14px 16px; margin-bottom:10px; position:relative;">
        <button onclick="_closeCiteChart('${ic12Id}')" style="position:absolute; top:6px; right:10px; background:none; border:none; font-size:18px; font-weight:bold; color:#999; cursor:pointer; line-height:1; padding:0;" onmouseover="this.style.color='#333'" onmouseout="this.style.color='#999'">&times;</button>
        <div style="font-family:IBM Plex Mono,monospace; font-size:12px; font-weight:600; color:#005a8c; margin-bottom:4px; letter-spacing:0.5px;">PUBMED CITATIONS BY MONTH <span style="font-size:11px; font-weight:normal; color:#999;">(NIH iCite)</span></div>
        ${line('Counts only citations from other PubMed articles, so it is usually lower than the CrossRef and OpenAlex counts.', '#777')}
        ${line(`Rank ${r12.rank !== null ? fmt(r12.rank) : '-'} by PubMed citations gained in 12 months \u00b7 +${fmt(r12.gain12)} gained \u00b7 ${fmt(r12.total)} PubMed citations at ${lastMonth}`)}
        ${r12.trend === 'Yes' ? line('High Trend: citations per day in the last 6 months are at least 1.5 times those in the first 6.') : ''}
        ${r12.trend === 'New' ? line('New: not yet in iCite at the start of the window, so it starts at 0.') : ''}
        ${r12.note ? line(`Note: ${r12.note}`, '#b45309') : ''}
        <div style="font-family:IBM Plex Mono,monospace; font-size:11px; color:#555; margin-top:8px;">${sw('#9fb9d8')}PubMed citations before the month&nbsp;&nbsp;&nbsp;${sw('#eb6834')}Gained that month${hasDrop ? `&nbsp;&nbsp;&nbsp;${sw('#dc2626', true)}iCite correction (count went down)` : ''}</div>
        <div style="overflow-x:auto; margin-top:6px;">${_icite12Svg(r12, ic12.months, ic12.baseline)}</div>
        <div style="margin-top:8px;"><a href="https://tomlaheyh.github.io/citation-bar/icite/icite.html" target="_blank" style="font-family:IBM Plex Mono,monospace; font-size:12px; font-weight:600; color:#005a8c; text-decoration:none;">Full list: PubMed iCite Citation Gains report \u2192</a></div>
      </div>`;
    }

    // Hidden chart container — rendered when icon is clicked
    if (hasChartData) {
      const totalCites = oaCites ?? crossRefCites ?? totalCitedByYear;
      const pubDate = result.doiOrgPublishedDate || result.raPublishedOnline || result.raIssued || null;
      const pubYear = pubDate ? parseInt(pubDate.substring(0, 4), 10) : null;
      const earliestChartYear = countsByYear[0]?.year;
      const earlierCites = (totalCites || 0) - totalCitedByYear;

      // Determine subtitle
      let chartSubtitle = '';
      if (pubYear && !isNaN(pubYear)) {
        const currentYear = new Date().getFullYear();
        const age = currentYear - pubYear;
        if (age <= 1 && totalCitedByYear <= 1) {
          chartSubtitle = `Published ${pubYear} — too early for citation trend`;
        } else if (earlierCites > 0 && earliestChartYear) {
          chartSubtitle = `${earlierCites} earlier citation${earlierCites === 1 ? '' : 's'} not shown (published ${pubYear})`;
        }
      } else if (earlierCites > 0 && earliestChartYear) {
        chartSubtitle = `${earlierCites} earlier citation${earlierCites === 1 ? '' : 's'} before ${earliestChartYear} not shown`;
      }

      // Build SVG bar chart
      const maxCount = Math.max(...countsByYear.map(y => y.count), 1);
      const barW = 32;
      const gap = 6;
      const chartW = countsByYear.length * (barW + gap) - gap + 60; // 60 for left/right padding
      const chartH = 160;
      const barAreaH = 110;
      const padL = 30;
      const padT = 24;

      let bars = '';
      countsByYear.forEach((y, i) => {
        const barH = Math.max((y.count / maxCount) * barAreaH, y.count > 0 ? 3 : 0);
        const x = padL + i * (barW + gap);
        const barY = padT + barAreaH - barH;
        // Bar
        bars += `<rect x="${x}" y="${barY}" width="${barW}" height="${barH}" fill="#005a8c" rx="1.5"/>`;
        // Count label above bar
        if (y.count > 0) {
          bars += `<text x="${x + barW / 2}" y="${barY - 4}" text-anchor="middle" font-size="11" font-family="IBM Plex Mono,monospace" fill="#333" font-weight="600">${y.count}</text>`;
        }
        // Year label below bar
        bars += `<text x="${x + barW / 2}" y="${padT + barAreaH + 14}" text-anchor="middle" font-size="10" font-family="IBM Plex Mono,monospace" fill="#888">${y.year}</text>`;
      });

      // Baseline
      bars += `<line x1="${padL - 4}" y1="${padT + barAreaH}" x2="${padL + countsByYear.length * (barW + gap) - gap + 4}" y2="${padT + barAreaH}" stroke="#d8d5cc" stroke-width="1"/>`;

      const svgW = Math.max(chartW, 200);
      const chartSvg = `<svg width="${svgW}" height="${chartH}" viewBox="0 0 ${svgW} ${chartH}" xmlns="http://www.w3.org/2000/svg" style="display:block;">${bars}</svg>`;

      const subtitleHtml = chartSubtitle
        ? `<div style="font-family:IBM Plex Mono,monospace; font-size:11px; color:#999; margin-top:2px;">${escapeHtml(chartSubtitle)}</div>`
        : '';

      const currentYear = new Date().getFullYear();
      const oaWorkId = result._openAlexWorkId || null;
      const citingLink = oaWorkId
        ? `<div style="margin-top:8px;"><a href="https://openalex.org/works?page=1&filter=cites:${oaWorkId.toLowerCase()},publication_year:${currentYear - 1}-${currentYear}" target="_blank" style="font-family:IBM Plex Mono,monospace; font-size:12px; font-weight:600; color:#005a8c; text-decoration:none;">View citing articles ${currentYear - 1}\u2013${currentYear} (OpenAlex) \u2192</a></div>`
        : '';

      html += `<div id="${chartId}" style="display:none; background:#fafaf8; border:1.5px solid #d8d5cc; padding:14px 16px; margin-bottom:10px; position:relative;">
        <button onclick="_closeCiteChart('${chartId}')" style="position:absolute; top:6px; right:10px; background:none; border:none; font-size:18px; font-weight:bold; color:#999; cursor:pointer; line-height:1; padding:0;" onmouseover="this.style.color='#333'" onmouseout="this.style.color='#999'">&times;</button>
        <div style="font-family:IBM Plex Mono,monospace; font-size:12px; font-weight:600; color:#005a8c; margin-bottom:4px; letter-spacing:0.5px;">CITATIONS BY YEAR &mdash; ${totalCites} total <span style="font-size:11px; font-weight:normal; color:#999;">(OpenAlex)</span></div>
        ${subtitleHtml}
        <div style="overflow-x:auto; margin-top:8px;">${chartSvg}</div>
        ${citingLink}
      </div>`;
    }
  }

  // ---- Grants: PubMed first, fall back to CrossRef, then OpenAlex ----
  // PubMed grant shape: [{ grantId, agency, country }]
  // CrossRef funder shape (raw): [{ name, DOI, award: [...] }]
  // OpenAlex grant shape: [{ agency, grantId, funderOa }]
  {
    const pmGrants  = result.pubmedGrants  || [];
    const oaGrants  = result._oaGrants     || [];

    // Parse CrossRef funder data into standard grant shape
    // CrossRef stores it as JSON string in raFunder; each funder can have multiple award numbers
    const crGrants = [];
    if (result.raFunder) {
      try {
        const funders = typeof result.raFunder === 'string' ? JSON.parse(result.raFunder) : result.raFunder;
        funders.forEach(f => {
          const agency = f.name || null;
          const funderDoi = f.DOI ? `https://doi.org/${f.DOI}` : null;
          if (f.award && f.award.length > 0) {
            // One entry per award number so dedup/grouping logic works correctly
            f.award.forEach(awardId => {
              crGrants.push({ agency, grantId: awardId, funderDoi });
            });
          } else {
            // Funder listed but no specific award numbers
            crGrants.push({ agency, grantId: null, funderDoi });
          }
        });
      } catch (e) { /* raFunder parse failed — skip */ }
    }

    // Prefer PubMed when available; fall back to CrossRef, then OpenAlex
    const rawGrants  = pmGrants.length > 0 ? pmGrants : (crGrants.length > 0 ? crGrants : oaGrants);
    const grantSource = pmGrants.length > 0 ? 'PubMed' : (crGrants.length > 0 ? 'CrossRef' : (oaGrants.length > 0 ? 'OpenAlex' : null));

    // Store resolved grants on result for CSV export
    result._resolvedGrants       = rawGrants;
    result._resolvedGrantsSource = grantSource;

    if (rawGrants.length > 0) {
      // Dedupe by agency+grantId so CrossRef duplicates don't inflate the list
      const seen = new Set();
      const deduped = rawGrants.filter(g => {
        const key = `${(g.agency || '').toLowerCase()}|${(g.grantId || '').toLowerCase()}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      // Group by agency for compact display
      const byAgency = new Map();
      deduped.forEach(g => {
        const agency = g.agency || 'Unknown Agency';
        if (!byAgency.has(agency)) byAgency.set(agency, []);
        if (g.grantId) byAgency.get(agency).push(g.grantId);
      });

      const parts = [];
      byAgency.forEach((ids, agency) => {
        // Link agency to its OpenAlex funder page or CrossRef funder DOI
        const funderOaUrl  = rawGrants.find(g => g.agency === agency && g.funderOa)?.funderOa || null;
        const funderDoiUrl = rawGrants.find(g => g.agency === agency && g.funderDoi)?.funderDoi || null;
        const funderUrl = funderOaUrl || funderDoiUrl;
        const agencyLabel = funderUrl
          ? `<a href="${funderUrl}" target="_blank" style="color:#005a8c;">${escapeHtml(agency)}</a>`
          : escapeHtml(agency);
        const idStr = ids.length > 0 ? ` <span style="font-family:monospace;font-size:13px;color:#666;">(${ids.slice(0,3).map(escapeHtml).join(', ')}${ids.length > 3 ? ` +${ids.length - 3} more` : ''})</span>` : '';
        parts.push(`${agencyLabel}${idStr}`);
      });

      html += `<div style="color:#555; font-size:17px; font-weight:bold; margin-bottom:6px;">Grants &mdash; ${parts.join(' &nbsp;|&nbsp; ')} <span style="font-size:12px;font-weight:normal;color:#999;">(${grantSource})</span></div>`;
    } else if (result.pubmedFound) {
      // In PubMed but no grants reported — show explicitly so user knows it was checked
      html += `<div style="color:#555; font-size:17px; font-weight:bold; margin-bottom:6px;">Grants &mdash; None reported <span style="font-size:12px;font-weight:normal;color:#999;">(PubMed)</span></div>`;
    }
  }

  // OpenAIRE BIP metrics line - always show, link when data is present
  {
    const pop = result._oaPopularity || 'N/A';
    const inf = result._oaInfluence  || 'N/A';
    const imp = result._oaImpulse    || 'N/A';
    const hasOpenAireData = result._oaPopularity || result._oaInfluence || result._oaImpulse;
    const openAireUrl = `https://explore.openaire.eu/search/publication?pid=${encodeURIComponent(summaryDoi)}`;
    const openAireLabel = hasOpenAireData
      ? `<a href="${openAireUrl}" target="_blank" style="color: #005a8c;">OpenAIRE</a>`
      : `OpenAIRE`;
    html += `<div style="color: #555; font-size: 17px; font-weight: bold; margin-bottom: 6px;">${openAireLabel} &mdash; Popularity: ${pop} &nbsp;|&nbsp; Influence: ${inf} &nbsp;|&nbsp; Impulse: ${imp}</div>`;
  }

  // Google Scholar | Altmetric | CORE | Dimensions | Connected Papers | Lens.org | OpenCitations | PubPeer links line - always show
  {
    const scholarUrl = `https://scholar.google.com/scholar?q=${encodeURIComponent(summaryDoi)}`;
    const altUrl     = `https://www.altmetric.com/details/doi/${summaryDoi}`;
    const coreUrl    = `https://core.ac.uk/search/?q=${encodeURIComponent('doi:"' + summaryDoi + '"')}`;
    const dimUrl     = `https://app.dimensions.ai/discover/publication?search_text=${encodeURIComponent(summaryDoi)}`;
    const connUrl    = `https://www.connectedpapers.com/api/redirect/doi/${summaryDoi}`;
    const lensUrl    = `https://www.lens.org/lens/search/scholar/list?q=ids.doi:%22${encodeURIComponent(summaryDoi)}%22`;
    const ocUrl      = `https://search.opencitations.net/search?text=${encodeURIComponent(summaryDoi)}&rule=citeddoi`;
    const pubpeerUrl = `https://pubpeer.com/search?q=${encodeURIComponent(summaryDoi)}`;
    html += `<div style="color: #555; font-size: 17px; font-weight: bold; margin-bottom: 6px;">`;
    html += `<a href="${scholarUrl}" target="_blank" style="color: #005a8c;">Google Scholar</a>`;
    html += ` &nbsp;|&nbsp; <a href="${altUrl}" target="_blank" style="color: #005a8c;">Altmetric</a>`;
    html += ` &nbsp;|&nbsp; <a href="${coreUrl}" target="_blank" style="color: #005a8c;">CORE</a>`;
    html += ` &nbsp;|&nbsp; <a href="${dimUrl}" target="_blank" style="color: #005a8c;">Dimensions</a>`;
    html += ` &nbsp;|&nbsp; <a href="${connUrl}" target="_blank" style="color: #005a8c;">Connected Papers</a>`;
    html += ` &nbsp;|&nbsp; <a href="${lensUrl}" target="_blank" style="color: #005a8c;">Lens.org</a>`;
    html += ` &nbsp;|&nbsp; <a href="${ocUrl}" target="_blank" title="Papers that cite this one, from OpenCitations" style="color: #005a8c;">OpenCitations</a>`;
    html += ` &nbsp;|&nbsp; <a href="${pubpeerUrl}" target="_blank" title="Public comments on this paper, if any, from PubPeer" style="color: #005a8c;">PubPeer</a>`;
    html += `</div>`;
  }

  // PubMed summary line - always show if we have pubmed data
  if (result.pubmedFound !== undefined) {
    if (!result.pubmedFound) {
      html += `<div style="color: #555; font-size: 17px; font-weight: bold; margin-bottom: 6px;">PubMed: No</div>`;
    } else {
      let pmLine = `PubMed: Yes`;
      pmLine += ` &nbsp;|&nbsp; Medline: ${result.pubmedIsMedline ? 'Yes' : 'No'}`;
      pmLine += ` &nbsp;|&nbsp; Preprint: ${result.pubmedIsPreprint ? 'Yes' : 'No'}`;
      pmLine += ` &nbsp;|&nbsp; Erratum: ${result.pubmedHasCorrection 
        ? (result.pubmedCorrectionPMID 
          ? `<a href="https://pubmed.ncbi.nlm.nih.gov/${result.pubmedCorrectionPMID}/" target="_blank" style="color: #005a8c;">Yes (PMID:${result.pubmedCorrectionPMID})</a>` 
          : 'Yes') 
        : 'No'}`;
      pmLine += ` &nbsp;|&nbsp; Retraction: ${result.pubmedIsRetractedPublication || result.pubmedHasRetraction 
        ? (result.pubmedRetractionPMID 
          ? `<a href="https://pubmed.ncbi.nlm.nih.gov/${result.pubmedRetractionPMID}/" target="_blank" style="color: #cc0000;">Yes (PMID:${result.pubmedRetractionPMID})</a>` 
          : '<span style="color: #cc0000;">Yes</span>') 
        : 'No'}`;
      if (result._iciteCitations !== null && result._iciteCitations !== undefined) {
        pmLine += result._iciteUrl
          ? ` &nbsp;|&nbsp; <a href="${result._iciteUrl}" target="_blank" style="color: #005a8c;">iCite Citations: ${result._iciteCitations}</a>`
          : ` &nbsp;|&nbsp; iCite Citations: ${result._iciteCitations}`;
      }
      if (result._iciteRcr !== null && result._iciteRcr !== undefined) {
        pmLine += result._iciteUrl
          ? ` &nbsp;|&nbsp; <a href="${result._iciteUrl}" target="_blank" style="color: #005a8c;">RCR: ${result._iciteRcr}</a>`
          : ` &nbsp;|&nbsp; RCR: ${result._iciteRcr}`;
      }
      html += `<div style="color: #555; font-size: 17px; font-weight: bold; margin-bottom: 6px;">${pmLine}</div>`;
    }
  }

  // Authors in summary - blank line separator then first/last author blocks
  html += '<div style="margin-top: 14px; padding-top: 14px; border-top: 1px solid #d8d5cc;">';
  html += `<div style="color: #555; font-size: 17px; font-weight: bold; margin-bottom: 4px;">Number of Authors: ${authorCountTop > 0 ? authorCountTop : 'unknown'} &nbsp;|&nbsp; Source: ${displaySource}</div>`;
  html += '<div style="color: #888880; font-size: 12px; font-weight: 300; margin-bottom: 10px; font-style: italic;">In academic convention, first author typically led the work, last author typically supervised.</div>';
  authorBlockTop('First Author', topFirstFamily, topFirstGiven, topFirstOrcid, topFirstOrcidUrl, resolvedFirstAff, resolvedFirstRor, firstMetrics);
  if (authorCountTop > 1) {
    authorBlockTop('Last Author', topLastFamily, topLastGiven, topLastOrcid, topLastOrcidUrl, resolvedLastAff, resolvedLastRor, lastMetrics);
  } else {
    authorBlockTop('Last Author', null, null, null, null, null, null, null);
  }
  if (firstMetrics || lastMetrics) {
    html += '<div style="color: #888880; font-size: 12px; font-weight: 300; margin-top: 4px; margin-bottom: 10px; font-style: italic;">Author indexes are from OpenAlex. When one ORCID has several OpenAlex profiles (duplicates), the profile with the most works is used.</div>';
  }
  html += '</div>';

  // Publisher + Country (from ISSN portal)
  // Publisher + Country — always show
  {
    const pubLabel = summaryPublisher ? escapeHtml(summaryPublisher) : 'N/A';
    const countryLabel = result._issnCountry ? escapeHtml(result._issnCountry) : 'N/A';
    html += `<div style="margin-bottom: 2px;"><span style="color: #666; font-weight: bold;">Publisher:</span> <span style="color: #333;">${pubLabel} &nbsp;|&nbsp; Country: ${countryLabel}</span></div>`;
  }

  // Journal — always show
  {
    const journalLabel = summaryJournal ? escapeHtml(summaryJournal) : 'N/A';
    html += `<div style="margin-bottom: 2px;"><span style="color: #666; font-weight: bold;">Journal:</span> <span style="color: #333;">${journalLabel}</span></div>`;
  }

  // SJR + DOAJ on one line
  {
    const sjrUrl = result._sjrUrl || null;
    const q = result._sjrQuartile || '';
    const qPart = q && sjrScore !== null
      ? ` &middot; <span title="The journal's best standing across its subject categories: by SJR it is in the ${_sjrBand(q)} of journals in that category (SCImago quartile ${q}). The Categories line lists each one.">${_sjrBand(q)}</span>`
      : '';
    const sjrPart = sjrScore !== null
      ? (sjrUrl
          ? `SJR: <a href="${sjrUrl}" target="_blank" style="color: #005a8c;">${sjrScore}</a>${qPart}`
          : `SJR: ${sjrScore}${qPart}`)
      : `SJR: N/A`;

    let doajPart = result._doajFound === true ? `DOAJ: Yes` : `DOAJ: No`;
    // Publish fee always shown, one figure: DOAJ when the journal is in DOAJ, otherwise OpenAlex.
    // In dollars unless the fee is only listed in another currency. N/A = no fee listed.
    // The bracket says what kind of fee it is:
    //   fully open-access journal (in DOAJ, or OpenAlex is_oa true) : "$2,390 (required)" or "none (open access)"
    //   subscription journal with an open-access option             : "none (subscription) or $12,690 (open access)"
    // "none (subscription)" means no open-access charge on that route. It is NOT "$0":
    // page, colour or submission charges are not in any source we use.
    {
      const inDoaj = result._doajFound === true;
      const oaJ = result._oaJournal || {};
      const oaApc = oaJ.apcUsd;
      const fullyOa = inDoaj ? true : (typeof oaJ.isOa === 'boolean' ? oaJ.isOa : null);
      const usd = (n) => `$${Number(n).toLocaleString()}`;
      const about = ' About the journal, not this article.';
      let fee = 'N/A';
      let feeTitle = 'No publication fee is listed for this journal by DOAJ or OpenAlex. That is not the same as free.';
      if (inDoaj && result._doajApc === 'None') {
        fee = 'none (open access)';
        feeTitle = 'DOAJ records that this open-access journal charges authors no publication fee.' + about;
      } else {
        let amount = null, feeSrc = '';
        if (inDoaj && typeof result._doajApcUsd === 'number')                       { amount = usd(result._doajApcUsd); feeSrc = 'DOAJ'; }
        else if (typeof oaApc === 'number' && oaApc > 0)                            { amount = usd(oaApc); feeSrc = 'OpenAlex'; }
        else if (inDoaj && result._doajApc && result._doajApc !== 'Unknown')        { amount = result._doajApc; feeSrc = 'DOAJ'; }
        if (amount && fullyOa === true) {
          fee = `${amount} (required)`;
          feeTitle = `Every article in this journal is open access, so every author is charged this fee. List price, from ${feeSrc}.` + about;
        } else if (amount && fullyOa === false) {
          fee = `none (subscription) or ${amount} (open access)`;
          feeTitle = `This journal publishes behind a paywall at no open-access charge, or makes the article free to read for the fee shown. List price, from ${feeSrc}. Other charges, such as page or colour fees, may apply and are not in our data.` + about;
        } else if (amount) {
          fee = `${amount} (open access)`;
          feeTitle = `The journal's listed open-access fee, from ${feeSrc}. Whether every author must pay it could not be determined.` + about;
        } else if (inDoaj) {
          fee = 'Unknown';
          feeTitle = 'DOAJ lists this open-access journal but gives no fee amount.' + about;
        } else if (oaApc === 0 && fullyOa === true) {
          fee = 'none (open access)';
          feeTitle = 'OpenAlex lists this open-access journal with a publication fee of zero.' + about;
        }
      }
      doajPart += ` &nbsp;|&nbsp; <span title="${escapeHtml(feeTitle)}">Publish fee: ${escapeHtml(fee)}</span>`;
    }
    if (result._doajFound === true) {
      if (result._doajLicence) doajPart += ` &nbsp;|&nbsp; Licence: ${result._doajLicence}`;
    }

    // DOI access — this article's open-access type and licence. Unpaywall first, OpenAlex when
    // Unpaywall has no record. Always shown; N/A when neither source has the article.
    {
      const fromUpw = !!result._upwOaStatus;
      const oaType = result._upwOaStatus || result._openAlexOaStatus || null;
      const rawLic = fromUpw ? result._upwLicense : (result._openAlexLicense || null);
      const lic = rawLic ? (/^cc/i.test(rawLic) ? rawLic.toUpperCase().replace(/^CC-/, 'CC ') : rawLic) : null;
      const what = {
        gold:    'Gold: published in a fully open-access journal.',
        diamond: 'Diamond: published in a fully open-access journal that charges authors no fee.',
        hybrid:  'Hybrid: a subscription journal, with this article made open under a licence.',
        bronze:  'Bronze: free to read on the publisher site, but with no open licence.',
        green:   'Green: the publisher copy is paywalled; a free copy is in a repository.',
        closed:  'Closed: no free copy was found.',
      }[oaType] || '';
      let access = 'N/A';
      let accessTitle = 'Neither Unpaywall nor OpenAlex has an open-access record for this article.';
      if (oaType) {
        access = oaType === 'closed' ? 'closed' : `${oaType} · ${lic || 'licence N/A'}`;
        accessTitle = `${what} The licence is the one on the best free copy${lic ? '' : '; none is listed'}. From ${fromUpw ? 'Unpaywall' : 'OpenAlex'}. About this article, not the journal.`.trim();
      }
      doajPart += ` &nbsp;|&nbsp; <span title="${escapeHtml(accessTitle)}">DOI access: ${escapeHtml(access)}</span>`;
    }
    html += `<div style="color: #333; margin-bottom: 2px; margin-left: 15px;">${sjrPart} &nbsp;|&nbsp; ${doajPart}</div>`;
  }

  // SJR subject categories (journal) — always show. Name first, then the journal's standing
  // in that category in plain words. The first three sit on the line; with more, "+N more"
  // opens a panel listing them all (same open/close behaviour as the chart icons).
  {
    const cats = _sjrCategories(result._sjrCategories);
    const fmtCat = (c) => `${escapeHtml(c.name)} (${c.band})`;
    const catTitle = "SCImago subject categories for the journal. The bracket is where the journal's SJR falls among the journals in that category: top 25% is the best quarter. (none) means SCImago gives no standing for that category. About the journal, not this article.";
    let catLine = 'N/A', catPanel = '';
    if (cats.length) {
      catLine = cats.slice(0, 3).map(fmtCat).join(' &middot; ');
      if (cats.length > 3) {
        const catId = `cite-chart-cat-${(summaryDoi || '').replace(/[^a-zA-Z0-9]/g, '-')}`;
        catLine += ` <span onclick="_toggleCiteChart('${catId}')" onmouseenter="_citeChartHoverStart('${catId}')" onmouseleave="_citeChartHoverEnd('${catId}')" style="color:#005a8c; cursor:pointer; white-space:nowrap;">+${cats.length - 3} more</span>`;
        const catRows = cats.map(c =>
          `<div style="display:flex; justify-content:space-between; gap:16px; padding:3px 0; border-bottom:1px solid #eee;"><span>${escapeHtml(c.name)}</span><span style="white-space:nowrap; color:#333; font-weight:600;">${c.band}</span></div>`).join('');
        catPanel = `<div id="${catId}" style="display:none; background:#fafaf8; border:1.5px solid #d8d5cc; padding:14px 16px; margin-bottom:10px; position:relative;">
        <button onclick="_closeCiteChart('${catId}')" style="position:absolute; top:6px; right:10px; background:none; border:none; font-size:18px; font-weight:bold; color:#999; cursor:pointer; line-height:1; padding:0;" onmouseover="this.style.color='#333'" onmouseout="this.style.color='#999'">&times;</button>
        <div style="font-family:IBM Plex Mono,monospace; font-size:12px; font-weight:600; color:#005a8c; margin-bottom:4px; letter-spacing:0.5px;">ALL ${cats.length} CATEGORIES <span style="font-size:11px; font-weight:normal; color:#999;">(SCImago)</span></div>
        <div style="font-family:IBM Plex Mono,monospace; font-size:11px; color:#777; margin-bottom:8px;">Where the journal's SJR falls among the journals in each category. About the journal, not this article.</div>
        <div style="font-size:14px; color:#555; max-width:560px;">${catRows}</div>
      </div>`;
      }
    }
    html += `<div style="color: #333; margin-bottom: 2px; margin-left: 15px;"><span title="${escapeHtml(catTitle)}">Categories:</span> ${catLine}</div>` + catPanel;
  }

  // DOI access delay (this article, not the journal) — always show; N/A when nothing is known
  {
    const ad = _accessDelay(result);
    const adWhy = !ad ? 'No delay information was found for this article.'
      : ad.days === 0 ? `A free copy was available at publication or within 31 days (${ad.source}).`
      : ad.source === 'PMC' ? `From PubMed: the PMC copy was released this long after publication.${/embargo/.test(ad.text) ? ' A whole number of months is the usual sign of an embargo.' : ''}`
      : `From Crossref: the publisher's open licence starts this long after publication.`;
    const adTitle = `For this article: the shortest known delay between publication and a free copy. ${adWhy} Not the journal's policy, and it does not say whether the copy is free yet.`;
    html += `<div style="color: #333; margin-bottom: 2px; margin-left: 15px;"><span title="${escapeHtml(adTitle)}">DOI access delay: ${escapeHtml(ad ? ad.text : 'N/A')}</span></div>`;
  }

  // DOI days to publish (this article, not the journal) — always show
  {
    const dp = _daysToPublish(result);
    const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const fmtDay = (x) => { if (!x) return 'N/A'; const dt = new Date(x.n * 86400000); return `${dt.getUTCDate()} ${MON[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`; };
    const num = (v) => v === null ? 'N/A' : v;
    const srcs = [dp.received && `received from ${dp.received.src}`, dp.accepted && `accepted from ${dp.accepted.src}`, dp.published && `published from ${dp.published.src}`].filter(Boolean).join(', ');
    const dpTitle = `For this article: days from the journal receiving the manuscript to publication. Review is received to accepted; production is accepted to published. ${srcs ? 'Dates: ' + srcs + '.' : 'No dates with a full day, month and year were available.'}`;
    html += `<div style="color: #333; margin-bottom: 2px; margin-left: 15px;">`
      + `<span title="${escapeHtml(dpTitle)}">DOI days to publish: ${num(dp.total)} (review ${num(dp.review)}, production ${num(dp.production)})</span>`
      + ` &nbsp;|&nbsp; Received ${fmtDay(dp.received)} · Accepted ${fmtDay(dp.accepted)} · ${dp.published ? dp.published.kind : 'Published'} ${fmtDay(dp.published)}</div>`;
  }

  // Journal-level figures from OpenAlex (same sources/issn call as Country) — always show
  {
    const j = result._oaJournal || {};
    const hLabel    = j.hIndex    !== null && j.hIndex    !== undefined ? Number(j.hIndex).toLocaleString() : 'N/A';
    const meanLabel = j.mean2yr   !== null && j.mean2yr   !== undefined ? Number(j.mean2yr).toFixed(2) : 'N/A';
    const yearLabel = j.firstYear !== null && j.firstYear !== undefined ? String(j.firstYear) : 'N/A';
    html += `<div style="color: #333; margin-bottom: 2px; margin-left: 15px;">`
      + `<span title="The journal's h-index: h of its articles have at least h citations each (OpenAlex). About the journal, not this article.">Journal h-index: ${hLabel}</span>`
      + ` &nbsp;|&nbsp; <span title="Average citations per article for the journal's articles from the previous two years (OpenAlex). About the journal, not this article.">2yr mean cites: ${meanLabel}</span>`
      + ` &nbsp;|&nbsp; <span title="First year the journal published, as recorded by OpenAlex.">First year: ${yearLabel}</span>`
      + ` <span style="color: #999; font-size: 12px; font-weight: normal;">(OpenAlex)</span></div>`;

    // Journal size and total citations (all-time), with a by-year chart icon - always show
    const worksLabel = j.worksCount   !== null && j.worksCount   !== undefined ? Number(j.worksCount).toLocaleString()   : 'N/A';
    const citesLabel = j.citedByCount !== null && j.citedByCount !== undefined ? Number(j.citedByCount).toLocaleString() : 'N/A';
    const thisYear = new Date().getFullYear();
    const jRows = (j.byYear || []).filter(y => y.year >= thisYear - 10);
    const hasJChart = jRows.some(y => typeof y.works === 'number' || typeof y.cites === 'number');
    const hasPartial = jRows.some(y => y.year === thisYear && (typeof y.works === 'number' || typeof y.cites === 'number'));
    const jChartId = `cite-chart-j-${(summaryDoi || '').replace(/[^a-zA-Z0-9]/g, '-')}`;
    const jColor = hasJChart ? '#005a8c' : '#ccc';
    const jAttrs = hasJChart
      ? `onclick="_toggleCiteChart('${jChartId}')" onmouseenter="_citeChartHoverStart('${jChartId}')" onmouseleave="_citeChartHoverEnd('${jChartId}')" title="Show the journal's works and citations by year (OpenAlex)" style="cursor:pointer;`
      : `title="No by-year journal data available" style="cursor:default;`;
    const jIcon = `<span ${jAttrs} vertical-align:middle; margin-left:6px; display:inline-block;"><svg width="16" height="14" viewBox="0 0 16 14" style="vertical-align:middle;"><rect x="1" y="8" width="3" height="5" fill="${jColor}" rx="0.5"/><rect x="6" y="4" width="3" height="9" fill="${jColor}" rx="0.5"/><rect x="11" y="1" width="3" height="12" fill="${jColor}" rx="0.5"/></svg></span>`;
    html += `<div style="color: #333; margin-bottom: 2px; margin-left: 15px;">`
      + `<span title="Everything OpenAlex lists for the journal since it began, including letters, editorials and corrections. About the journal, not this article.">Journal works: ${worksLabel}</span>`
      + ` &nbsp;|&nbsp; <span title="All citations ever received by the journal's works (OpenAlex). About the journal, not this article.">Total cites: ${citesLabel}</span>`
      + ` ${jIcon} <span style="color: #999; font-size: 12px; font-weight: normal;">(OpenAlex)</span></div>`;

    // Hidden journal by-year chart - opened by the icon above
    if (hasJChart) {
      const head = (t) => `<div style="font-family:IBM Plex Mono,monospace; font-size:12px; font-weight:600; color:#555; margin-top:10px;">${t}</div>`;
      html += `<div id="${jChartId}" style="display:none; background:#fafaf8; border:1.5px solid #d8d5cc; padding:14px 16px; margin-bottom:10px; position:relative;">
        <button onclick="_closeCiteChart('${jChartId}')" style="position:absolute; top:6px; right:10px; background:none; border:none; font-size:18px; font-weight:bold; color:#999; cursor:pointer; line-height:1; padding:0;" onmouseover="this.style.color='#333'" onmouseout="this.style.color='#999'">&times;</button>
        <div style="font-family:IBM Plex Mono,monospace; font-size:12px; font-weight:600; color:#005a8c; margin-bottom:4px; letter-spacing:0.5px;">JOURNAL BY YEAR <span style="font-size:11px; font-weight:normal; color:#999;">(OpenAlex)</span></div>
        <div style="font-family:IBM Plex Mono,monospace; font-size:11px; color:#777;">About the journal, not this article. Works include letters, editorials and corrections.</div>
        ${head('Works published per year')}
        <div style="overflow-x:auto; margin-top:4px;">${_journalYearSvg(jRows, 'works')}</div>
        ${head("Citations received per year (to all the journal's works)")}
        <div style="overflow-x:auto; margin-top:4px;">${_journalYearSvg(jRows, 'cites')}</div>
        ${hasPartial ? `<div style="font-family:IBM Plex Mono,monospace; font-size:11px; color:#555; margin-top:8px;"><span style="display:inline-block; width:10px; height:10px; margin-right:4px; vertical-align:-1px; background:#9fb9d8"></span>${thisYear} so far (year not finished)</div>` : ''}
      </div>`;
    }
  }

  // PubMed (journal) and MEDLINE share, year to date by create date - always show
  {
    const jm = result._jMedline || {};
    const inPm = result.pubmedPMID ? true : (jm.inPubMed ?? null);
    const pmLabel = inPm === true ? 'Yes' : inPm === false ? 'No' : 'Unknown';
    let mlLabel = 'Unknown';
    if (inPm === false) mlLabel = 'N/A';
    else if (typeof jm.total === 'number' && typeof jm.medline === 'number') {
      if (jm.total === 0) mlLabel = `N/A (0 articles, ${jm.label})`;
      else {
        const pct = jm.medline / jm.total * 100;
        mlLabel = `${pct > 0 && pct < 1 ? '&lt;1' : Math.round(pct)}% (${jm.medline.toLocaleString()} of ${jm.total.toLocaleString()}, ${jm.label})`;
      }
    }
    html += `<div style="color: #333; margin-bottom: 2px; margin-left: 15px;">`
      + `<span title="Whether PubMed lists articles from this journal.">PubMed: ${pmLabel}</span>`
      + ` &nbsp;|&nbsp; <span title="Share of the journal's articles added to PubMed in this period (by PubMed create date) that are indexed in MEDLINE. Indexing lags, so the figure reads low for recent months and rises over time. About the journal, not this article.">MEDLINE: ${mlLabel}</span></div>`;
  }

  // ISSNs with links — always show, label as print/electronic when type data is available
  {
    if (summaryIssns.length > 0) {
      // Build type lookup: ISSN -> "print" or "electronic"
      const issnTypeMap = {};
      // Source 1: CrossRef issn-type array
      if (result.raIssnType) {
        try {
          const typed = JSON.parse(result.raIssnType);
          typed.forEach(t => { if (t.value && t.type) issnTypeMap[t.value.trim()] = t.type; });
        } catch (e) { /* skip */ }
      }
      // Source 2: PubMed separate fields (fallback)
      if (result.pubmedISSN && !issnTypeMap[result.pubmedISSN]) issnTypeMap[result.pubmedISSN] = 'print';
      if (result.pubmedESSN && !issnTypeMap[result.pubmedESSN]) issnTypeMap[result.pubmedESSN] = 'electronic';

      const issnLinks = summaryIssns.map(i => {
        const typeLabel = issnTypeMap[i] ? ` (${issnTypeMap[i]})` : '';
        return `<a href="https://portal.issn.org/resource/ISSN/${i}" target="_blank" style="color: #005a8c;">${i}</a>${typeLabel}`;
      }).join(', ');
      html += `<div style="color: #333; margin-left: 15px;">ISSN: ${issnLinks}</div>`;
    } else {
      html += `<div style="color: #333; margin-left: 15px;">ISSN: N/A</div>`;
    }
  }

  // ---- ORCID source comparison ----
  {
    const na = '<span style="color:#333;">—</span>';
    const fmt = (name, orcid) => {
      const n = name ? escapeHtml(name) : na;
      const o = orcid ? `<span style="font-family:monospace;font-size:12px;color:#444;">${escapeHtml(orcid)}</span>` : na;
      return `${n} &nbsp; ${o}`;
    };

    html += '<div style="margin-top:14px;padding-top:12px;border-top:1px solid #d8d5cc;">';
    html += '<div style="font-family:monospace;font-size:11px;color:#333;font-weight:normal;margin-bottom:6px;">ORCID source comparison</div>';

    // Table header
    html += '<table style="font-size:12px;border-collapse:collapse;width:100%;">';
    html += '<tr style="color:#333;">';
    html += '<td style="padding:2px 8px 4px 0;width:90px;">Source</td>';
    html += '<td style="padding:2px 8px 4px 0;">First Author &nbsp; ORCID</td>';
    html += '<td style="padding:2px 0 4px 0;">Last Author &nbsp; ORCID</td>';
    html += '</tr>';

    const rows = [
      {
        label: 'CrossRef',
        firstName: result.raFirstAuthorGiven  ? `${result.raFirstAuthorGiven} ${result.raFirstAuthorFamily||''}`.trim() : (result.doiOrgFirstAuthorGiven||null),
        firstOrcid: result.raFirstAuthorOrcid  || result.doiOrgFirstAuthorOrcid  || null,
        lastName:  result.raLastAuthorGiven   ? `${result.raLastAuthorGiven} ${result.raLastAuthorFamily||''}`.trim()  : (result.doiOrgLastAuthorGiven||null),
        lastOrcid:  result.raLastAuthorOrcid   || result.doiOrgLastAuthorOrcid   || null,
      },
      {
        label: 'PubMed',
        firstName: result.pubmedAuthorFirst  || null,
        firstOrcid: result.pubmedAuthorFirstORCID || null,
        lastName:  result.pubmedAuthorLast   || null,
        lastOrcid:  result.pubmedAuthorLastORCID  || null,
      },
      {
        label: 'OpenAlex',
        firstName: result._oaFirstAuthorName  || null,
        firstOrcid: result._oaFirstAuthorOrcid  || null,
        lastName:  result._oaLastAuthorName   || null,
        lastOrcid:  result._oaLastAuthorOrcid   || null,
      },

    ];

    rows.forEach(r => {
      html += '<tr style="vertical-align:top;border-top:1px solid #eee;">';
      html += `<td style="padding:3px 8px 3px 0;color:#666;font-weight:bold;">${r.label}</td>`;
      html += `<td style="padding:3px 8px 3px 0;">${fmt(r.firstName, r.firstOrcid)}</td>`;
      html += `<td style="padding:3px 0;">${fmt(r.lastName, r.lastOrcid)}</td>`;
      html += '</tr>';
    });

    html += '</table>';
    html += '</div>';
  }

  // Text version - hidden here, shown in a popup by the [Text version] link next to the Summary heading
  html += `<div id="${ovId}" style="display:none;">` + _buildTextOverview(result, {
    updateEntries: _updateEntries, sjrScore, summaryJournal, summaryDate,
    authorCount: authorCountTop,
    firstGiven: topFirstGiven, firstFamily: topFirstFamily, firstOrcid: topFirstOrcid, firstMetrics,
    lastGiven: topLastGiven, lastFamily: topLastFamily, lastOrcid: topLastOrcid, lastMetrics,
  }) + '</div>';

  html += '</div>'; // Close summary block

  // ========================================
  // DETAILS SECTION - collapsed by default
  // ========================================
  html += '<details style="margin-top: 16px;">';
  html += '<summary style="font-weight: bold; color: #005a8c; font-size: 15px; cursor: pointer; user-select: none; margin-bottom: 12px;">Details</summary>';
  html += '<div style="background: #e8f4f8; padding: 20px; border-radius: 8px; margin-bottom: 25px; border: 2px solid #0066cc;">';
  
  // International DOI Foundation Section
  html += '<div style="margin-bottom: 20px;">';
  html += '<div style="font-weight: bold; color: #005a8c; margin-bottom: 8px; font-size: 15px;">International DOI Foundation (IDF)</div>';
  html += '<div style="margin-left: 15px; line-height: 1.8;">';
  
  // IDF URL
  html += '<div style="margin-bottom: 6px;">';
  html += '<span style="color: #666;">URL:</span> ';
  html += '<a href="https://www.doi.org/" target="_blank" style="color: #0066cc;">https://www.doi.org/</a>';
  html += '</div>';
  
  // DOI being looked up
  if (result.doiOrgDoi) {
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">DOI:</span> ';
    html += `<span style="color: #333; font-family: monospace;">${escapeHtml(result.doiOrgDoi)}</span>`;
    html += '</div>';
  }
  
  // Earliest timestamp
  if (result.doiOrgEarliestTimestamp) {
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Earliest Timestamp:</span> ';
    html += `<span style="color: #333;">${formatTimestampHuman(result.doiOrgEarliestTimestamp)}</span>`;
    html += '</div>';
  }
  
  // Latest timestamp
  if (result.doiOrgLatestTimestamp) {
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Latest Timestamp:</span> ';
    html += `<span style="color: #333;">${formatTimestampHuman(result.doiOrgLatestTimestamp)}</span>`;
    html += '</div>';
  }
  
  // Registration Agency name
  if (result.doiOrgRa) {
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Registration Agency:</span> ';
    html += `<span style="color: #333; font-weight: bold;">${escapeHtml(result.doiOrgRa)}</span>`;
    html += '</div>';
  }
  
  // Resolves to (URL)
  if (result.doiOrgUrl) {
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Resolves to:</span> ';
    html += `<a href="${result.doiOrgUrl}" target="_blank" style="color: #0066cc; word-break: break-all;">${result.doiOrgUrl}</a>`;
    html += '</div>';
  }
  
  html += '</div>'; // Close left margin div
  html += '</div>'; // Close IDF section
  
  // Article Details Section
  html += '<div style="margin-bottom: 20px;">';
  html += '<div style="font-weight: bold; color: #005a8c; margin-bottom: 8px; font-size: 15px;">Article Details</div>';
  html += '<div style="margin-left: 15px; line-height: 1.8;">';

  // RA limitation message (CNKI, ISTIC, KISTI, etc.)
  if (result.raDisplayMessage && result.raMessage) {
    html += '<div style="margin-bottom: 10px; padding: 10px 14px; background: #fff8e1; border-left: 4px solid #f5a623; color: #7a5c00;">';
    html += `<strong>Note:</strong> ${escapeHtml(result.raMessage)}`;
    if (result.raMessageUrl) {
      html += ` <a href="${result.raMessageUrl}" target="_blank" style="color: #7a5c00; text-decoration: underline;">Learn more</a>`;
    }
    if (result.raWebUrl) {
      html += ` &nbsp;|&nbsp; <a href="${result.raWebUrl}" target="_blank" style="color: #005a8c;">View on ${result.doiOrgRa} site</a>`;
    }
    html += '</div>';
  }

  // Title
  if (result.doiOrgTitle || result.raTitle || result.pubmedTitle) {
    const title = result.doiOrgTitle || result.raTitle || result.pubmedTitle;
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Title:</span> ';
    html += `<span style="color: #333;">${escapeHtml(title)}</span>`;
    html += '</div>';
  }
  
  // Article Type
  if (result.doiOrgType || result.raType) {
    const type = result.doiOrgType || result.raType;
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Article Type:</span> ';
    html += `<span style="color: #333;">${escapeHtml(type)}</span>`;
    html += '</div>';
  }
  
  // Journal Name
  if (result.doiOrgJournal || result.raJournal) {
    const journal = result.doiOrgJournal || result.raJournal;
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Journal:</span> ';
    html += `<span style="color: #333;">${escapeHtml(journal)}</span>`;
    html += '</div>';
  }
  
  // ISSN (moved to be right after Journal)
  if (result.doiOrgIssn || result.raIssn) {
    const issnData = result.doiOrgIssn || result.raIssn;
    let issnArray = [];
    
    // Parse ISSN (could be JSON array string or plain string)
    try {
      if (typeof issnData === 'string' && issnData.startsWith('[')) {
        issnArray = JSON.parse(issnData);
      } else if (typeof issnData === 'string') {
        issnArray = [issnData];
      } else if (Array.isArray(issnData)) {
        issnArray = issnData;
      }
    } catch (e) {
      issnArray = [issnData];
    }
    
    if (issnArray.length > 0) {
      html += '<div style="margin-bottom: 6px;">';
      html += '<span style="color: #666;">ISSN:</span> ';
      
      // Display each ISSN with link to ISSN.org portal and type label
      // Reuse issnTypeMap built from CrossRef issn-type + PubMed fields
      const _detailIssnTypeMap = {};
      if (result.raIssnType) {
        try {
          const typed = JSON.parse(result.raIssnType);
          typed.forEach(t => { if (t.value && t.type) _detailIssnTypeMap[t.value.trim()] = t.type; });
        } catch (e) { /* skip */ }
      }
      if (result.pubmedISSN && !_detailIssnTypeMap[result.pubmedISSN]) _detailIssnTypeMap[result.pubmedISSN] = 'print';
      if (result.pubmedESSN && !_detailIssnTypeMap[result.pubmedESSN]) _detailIssnTypeMap[result.pubmedESSN] = 'electronic';

      const issnLinks = issnArray.map(issn => {
        const cleanIssn = issn.trim();
        const typeLabel = _detailIssnTypeMap[cleanIssn] ? ` (${_detailIssnTypeMap[cleanIssn]})` : '';
        return `<a href="https://portal.issn.org/resource/ISSN/${cleanIssn}" target="_blank" style="color: #0066cc;">${cleanIssn}</a>${typeLabel}`;
      }).join(', ');
      
      html += `<span style="color: #333;">${issnLinks}</span>`;
      
      html += '</div>';
    }
  }
  
  // Publisher
  if (result.doiOrgPublisher || result.raPublisher) {
    const publisher = result.doiOrgPublisher || result.raPublisher;
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Publisher:</span> ';
    html += `<span style="color: #333;">${escapeHtml(publisher)}</span>`;
    html += '</div>';
  }
  
  // Publish Date
  if (result.doiOrgPublishedDate || result.raPublishedOnline || result.raPublishedPrint || result.raIssued) {
    const publishDate = result.doiOrgPublishedDate || result.raPublishedOnline || result.raPublishedPrint || result.raIssued;
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Publish Date:</span> ';
    html += `<span style="color: #333;">${escapeHtml(publishDate)}</span>`;
    html += '</div>';
  }
  
  // Volume
  if (result.doiOrgVolume || result.raVolume) {
    const volume = result.doiOrgVolume || result.raVolume;
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Volume:</span> ';
    html += `<span style="color: #333;">${escapeHtml(volume)}</span>`;
    html += '</div>';
  }
  
  // Issue
  if (result.doiOrgIssue || result.raIssue) {
    const issue = result.doiOrgIssue || result.raIssue;
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Issue:</span> ';
    html += `<span style="color: #333;">${escapeHtml(issue)}</span>`;
    html += '</div>';
  }
  
  // Pages
  if (result.doiOrgPages || result.raPage) {
    const pages = result.doiOrgPages || result.raPage;
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Pages:</span> ';
    html += `<span style="color: #333;">${escapeHtml(pages)}</span>`;
    html += '</div>';
  }
  
  // Citation Count
  if (result.doiOrgCitationCount || result.raCitationCount) {
    const citationCount = result.doiOrgCitationCount || result.raCitationCount;
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Citation Count:</span> ';
    html += `<span style="color: #333;">${escapeHtml(citationCount)}</span>`;
    html += '</div>';
  }
  
  // Reference Count
  if (result.doiOrgReferenceCount || result.raReferencesCount) {
    const refCount = result.doiOrgReferenceCount || result.raReferencesCount;
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Reference Count:</span> ';
    html += `<span style="color: #333;">${escapeHtml(refCount)}</span>`;
    html += '</div>';
  }
  
  // Language
  if (result.doiOrgLanguage || result.raLanguage) {
    const language = result.doiOrgLanguage || result.raLanguage;
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Language:</span> ';
    html += `<span style="color: #333;">${escapeHtml(language)}</span>`;
    html += '</div>';
  }
  
  // Copyright
  if (result.doiOrgCopyright) {
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">Copyright:</span> ';
    html += `<span style="color: #333;">${escapeHtml(result.doiOrgCopyright)}</span>`;
    html += '</div>';
  }
  
  html += '</div>'; // Close left margin div
  html += '</div>'; // Close Article Details section

  // Links Section
  html += '<div style="margin-bottom: 20px;">';
  html += '<div style="font-weight: bold; color: #005a8c; margin-bottom: 8px; font-size: 15px;">Links</div>';
  html += '<div style="margin-left: 15px; line-height: 1.8;">';

  if (linksHtml) {
    html += `<div id="linksContent">${linksHtml}</div>`;
  } else {
    html += '<div style="color: #999; font-style: italic;">Links unavailable</div>';
  }

  html += '</div>'; // Close left margin div
  html += '</div>'; // Close Links section
  
  html += '</div>'; // Close draft report section
  html += '</details>'; // Close Details section

  html += '</div>'; // Close Close button wrapper (removed for inline display)

  // Stamp resolved author display values onto result for CSV export
  result._displayFirstAuthorName  = [topFirstGiven, topFirstFamily].filter(Boolean).join(' ') || null;
  result._displayFirstAuthorOrcid = topFirstOrcid || null;
  result._displayLastAuthorName   = [topLastGiven,  topLastFamily ].filter(Boolean).join(' ') || null;
  result._displayLastAuthorOrcid  = topLastOrcid  || null;
  result._displayFirstAuthorRor   = resolvedFirstRor.length ? resolvedFirstRor.map(r => r.id).join('; ') : null;
  result._displayLastAuthorRor    = resolvedLastRor.length  ? resolvedLastRor.map(r => r.id).join('; ')  : null;
  result._displayAuthorCount      = authorCountTop || 0;

  // Render inline into #results div - append card for each DOI (multi-DOI support)
  const resultsDiv = document.getElementById('results');
  if (resultsDiv) {
    const doi = result.doiOrgDoi || summaryDoi || '';

    // Register result in _allResults for CSV export (index.html scope)
    if (typeof _allResults !== 'undefined') {
      result._doi     = doi;
      _allResults.unshift(result);
    }

    // Card wrapper with stable id
    const cardId = `card-${doi.replace(/[^a-zA-Z0-9]/g, '-')}`;
    const checkboxHtml = `
      <div style="display:flex; align-items:center; gap:8px; margin-bottom:10px; font-size:13px; color:#666;">
        <span class="card-number" style="font-family:var(--mono,'IBM Plex Mono',monospace); font-size:12px; color:#aaa;"></span>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" checked
            onchange="onCardCheckChange('${doi.replace(/'/g, "\'")}')"
            style="width:15px; height:15px; cursor:pointer;" />
          <span>Include in group</span>
        </label>
      </div>`;

    const cardHtml = `<div id="${cardId}" style="background:white; padding:25px; border:1.5px solid #d8d5cc; margin-bottom:16px; transition: opacity 0.2s;">${checkboxHtml}${html}</div>`;
    resultsDiv.insertAdjacentHTML('afterbegin', cardHtml);
    if (window.ConnectionsGraph) window.ConnectionsGraph.attachButton(result, doi);
    if (window.FullText) window.FullText.attach(document.getElementById(cardId)?.querySelector('.fulltext-slot'), result);
    if (typeof updateCardNumbers === 'function') updateCardNumbers();
  } else {
    // No #results container on the page — nothing to render into.
    console.warn('[DOI Lookup] No #results container found; cannot display result.');
  }
}

/**
 * Check all external services for DOI availability
 * Returns built HTML string - all checks run before modal is shown
 */
async function checkAllDOILinks(doi, result) {
  const _retSubsetP = _loadRetSubset();   // Cited problems list: start loading now, used after the checks
  if (!doi) return null;
  
  const fallback = { web: null, data: null };
  
  // Wrap each check so it can never reject or hang longer than 4 seconds
  const safeCheck = (fn, customFallback) => {
    const fb = customFallback !== undefined ? customFallback : fallback;
    return Promise.race([
      fn().catch(() => fb),
      new Promise(resolve => setTimeout(() => resolve(fb), 4000))
    ]);
  };
  
  // Pre-compute allIssns here so it's available for checkDOAJJournal in Promise.all below
  const issnDataEarly = result.doiOrgIssn || result.raIssn;
  let allIssnsPre = [];
  if (issnDataEarly) {
    try {
      const arr = typeof issnDataEarly === 'string' && issnDataEarly.startsWith('[') ? JSON.parse(issnDataEarly) : [issnDataEarly];
      allIssnsPre = arr.map(i => i.trim()).filter(Boolean);
    } catch (e) { allIssnsPre = []; }
  }
  // Fallback: append PubMed ISSNs if RA data didn't provide any (or to broaden matching)
  if (result.pubmedISSN && !allIssnsPre.includes(result.pubmedISSN)) {
    allIssnsPre.push(result.pubmedISSN);
  }
  if (result.pubmedESSN && !allIssnsPre.includes(result.pubmedESSN)) {
    allIssnsPre.push(result.pubmedESSN);
  }
  const firstIssnPre = allIssnsPre[0] || null;

  // SJR lookup - uses in-memory cache (loaded once, reused on subsequent lookups)
  const lookupSJR = async (issns) => {
    if (!issns || issns.length === 0) return null;
    const map = await _loadSJRCache();
    for (const issn of issns) {
      const entry = map.get(issn.trim());
      if (entry) return entry;
    }
    return null;
  };

  // PMC PDF takes priority over Unpaywall - construct directly from PMC ID if available.
  // PMC IDs are stored as "PMC12328201" - strip the prefix to get the numeric ID.
  // We use "Free PDF" as the label — users don't need to know it's from PMC.
  // Note: PMC hosts both published versions and author manuscripts; we can't easily
  // distinguish here, so we default to "Free PDF" (covers the majority of cases).
  const pmcNumeric = result.pubmedPMCID ? String(result.pubmedPMCID).replace(/^PMC/i, '') : null;
  if (pmcNumeric) {
    result._oaFreePdf = `https://pmc.ncbi.nlm.nih.gov/articles/PMC${pmcNumeric}/pdf/`;
    result._oaLabel   = 'Free PDF';
    console.log('[FreePDF] Using PMC PDF:', result._oaFreePdf);
  }

  // Run all checks in parallel - each individually capped at 4 seconds
  // NOTE: iCite data is already fetched during PubMed lookup (getICiteForSinglePMID).
  // We only call checkICite here for the web URL (store-search), but reuse existing
  // _iciteCitations and _iciteRcr from PubMed data if already present.
  const [
    crossref, datacite, openalex, semanticscholar,
    unpaywall, doaj, core, openaire, doajJournal, _jMedlineDone, icite,
    oaCountry, sjrResult
  ] = await Promise.all([
    // Skip CrossRef re-fetch if RA is already CrossRef (data already fetched in DOILookup)
    result.doiOrgRa === 'Crossref'
      ? Promise.resolve({ web: null, data: `https://api.crossref.org/works/${doi}` })
      : safeCheck(() => checkCrossRef(doi)),
    safeCheck(() => checkDataCite(doi)),
    safeCheck(() => checkOpenAlex(doi, result)),
    safeCheck(() => checkSemanticScholar(doi, result)),
    safeCheck(() => checkUnpaywall(doi, result)),
    safeCheck(() => checkDOAJByDOI(doi)),
    safeCheck(() => checkCORE(doi)),
    safeCheck(() => checkOpenAIRE(doi, result)),
    safeCheck(() => checkDOAJJournal(allIssnsPre, result)),
    safeCheck(() => checkJournalMedline(allIssnsPre, result)),
    // iCite: only fetch web URL via store-search if PMID exists; skip data re-fetch
    safeCheck(async () => {
      if (!result.pubmedPMID) return fallback;
      const pmid = result.pubmedPMID;
      const dataUrl = `https://icite.od.nih.gov/api/pubs?pmids=${pmid}`;
      let webUrl = `https://icite.od.nih.gov/analysis?pmids=${pmid}`;
      // Only do store-search for the web URL — skip re-fetching data (already have it from PubMed step)
      try {
        const searchResp = await fetch('https://icite.od.nih.gov/iciterest/store-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userType: 'app',
            searchType: 'List of PMIDs input',
            searchRequest: {
              pubmedQueryStr: '',
              uploadedFileName: '',
              pmids: [pmid],
              activeTab: 'infl',
              papersSearch: '',
              filters: []
            }
          })
        });
        if (searchResp.ok) {
          const searchData = await searchResp.json();
          if (searchData.id) {
            webUrl = `https://icite.od.nih.gov/results?searchId=${searchData.id}`;
          }
        }
      } catch (e) { /* non-fatal */ }
      result._iciteUrl = webUrl;
      return { web: webUrl, data: dataUrl };
    }),
    // OpenAlex country lookup — singleton by ISSN (free tier) rather than the
    // metered list+filter endpoint. /sources/issn:{issn} returns the source
    // object directly (not a results[] list), so country_code is read off the top.
    safeCheck(async () => {
      if (!firstIssnPre) return null;
      const resp = await fetch(`https://api.openalex.org/sources/issn:${firstIssnPre}`);
      if (!resp.ok) { return null; }
      const json = await resp.json();
      // Journal-level figures from the same record (no extra request).
      // A missing value stays null and shows as N/A - never 0.
      const st = json.summary_stats || {};
      result._oaJournal = {
        hIndex:    typeof st.h_index === 'number' ? st.h_index : null,
        mean2yr:   typeof st['2yr_mean_citedness'] === 'number' ? st['2yr_mean_citedness'] : null,
        firstYear: typeof json.first_publication_year === 'number' ? json.first_publication_year : null,
        worksCount:   typeof json.works_count === 'number' ? json.works_count : null,
        citedByCount: typeof json.cited_by_count === 'number' ? json.cited_by_count : null,
        apcUsd:       typeof json.apc_usd === 'number' ? json.apc_usd : null,
        isOa:         typeof json.is_oa === 'boolean' ? json.is_oa : null,   // true = fully open-access journal
        // Last 10 full years plus the current (unfinished) year, for the journal chart
        byYear: (Array.isArray(json.counts_by_year) ? json.counts_by_year : [])
          .filter(y => y.year >= new Date().getFullYear() - 10)
          .map(y => ({ year: y.year, works: y.works_count ?? null, cites: y.cited_by_count ?? null })),
      };
      return json.country_code || null;
    }),
    // SJR CSV lookup
    safeCheck(() => lookupSJR(allIssnsPre)),
  ]);

  // Cited problems: needs the OpenAlex reference list from the checks above. The list file
  // gets up to 15 s in all (about 1.7 MB on a first visit, cached after that).
  try {
    const sub = await Promise.race([_retSubsetP, new Promise(r => setTimeout(() => r(null), 15000))]);
    result._citedProblems = _citedProblems(result, sub);
  } catch (e) { result._citedProblems = { status: 'unavailable' }; }
  console.log('[CitedProblems]', result._citedProblems);
  
  // --- Static entries (no fetch needed) ---
  
  // Determine which RA owns this DOI
  const ra = result.doiOrgRa || 'Unknown';
  
  // Format DOI created date as "Jan 2022"
  let doiDateStr = '';
  const doiTimestamp = result.doiOrgEarliestTimestamp || result.doiOrgCreatedDate;
  if (doiTimestamp) {
    try {
      const d = new Date(typeof doiTimestamp === 'number' ? doiTimestamp * 1000 : doiTimestamp);
      if (!isNaN(d.getTime())) {
        doiDateStr = d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
      }
    } catch (e) { /* skip */ }
  }
  
  // RA data URLs - only the owning RA gets a blue data link
  const raDataUrls = {
    'Crossref':  `https://api.crossref.org/works/${doi}`,
    'DataCite':  `https://api.datacite.org/dois/${doi}`,
    'JaLC':      `https://api.japanlinkcenter.org/dois/${doi}`,
    'mEDRA':     `https://api.medra.org/metadata/${doi}`
  };
  const raHomePages = {
    'Crossref':  'https://www.crossref.org/',
    'DataCite':  'https://datacite.org/',
    'JaLC':      'https://japanlinkcenter.org/top/english.html',
    'mEDRA':     'https://www.medra.org/'
  };
  const knownRAs = ['Crossref', 'DataCite', 'JaLC', 'mEDRA'];
  
  // Other RAs with no public API - name and homepage
  const otherRAs = [
    { name: 'CNKI', url: 'https://www.cnki.net/' },
    { name: 'ISTIC', url: 'http://www.chinadoi.cn/' },
    { name: 'KISTI', url: 'https://www.doi.or.kr/' },
    { name: 'Airiti', url: 'https://www.airitilibrary.com/' },
    { name: 'OP', url: 'https://op.europa.eu/' },
    { name: 'Public', url: 'https://public.resource.org/' },
    { name: 'EIDR', url: 'https://www.eidr.org/' }
  ];

  const dimensions = {
    web: 'https://app.dimensions.ai/',
    data: null,
    note: '(Free Acct for some features)',
  };
  // Test (PubMed Web): https://pubmed.ncbi.nlm.nih.gov/?term=10.1038/s41586-025-09227-0
  // Test (PubMed Data): https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&id=40670798&retmode=xml
  const pubmed = {
    web: result.pubmedPMID ? `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(doi)}` : null,
    data: result.pubmedPMID ? `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&id=${result.pubmedPMID}&retmode=xml` : null,
  };
  const pmcNumericId = result.pubmedPMCID ? String(result.pubmedPMCID).replace(/^PMC/i, '') : null;
  const pmc = {
    web: pmcNumericId ? `https://pmc.ncbi.nlm.nih.gov/search/?term=${encodeURIComponent(doi)}` : null,
    data: pmcNumericId ? `https://pmc.ncbi.nlm.nih.gov/api/oai/v1/mh/?verb=GetRecord&identifier=oai:pubmedcentral.nih.gov:${pmcNumericId}&metadataPrefix=oai_dc` : null,
  };
  // ISSN for journal metrics - use pre-computed allIssnsPre/firstIssnPre from above
  const allIssns  = allIssnsPre;
  const firstIssn = firstIssnPre;

  // Test (ISSN Web): https://portal.issn.org/resource/ISSN/0028-0836
  // Data is content-negotiation only (needs Accept: application/json header) - not clickable in browser
  const issn = {
    web: firstIssn ? `https://portal.issn.org/resource/ISSN/${firstIssn}` : null,
    data: null,
  };

  // Publisher country and SJR resolved in parallel above — wire up results here
  if (oaCountry) {
    const isoCountryMap = {
      'US': 'United States', 'GB': 'United Kingdom', 'DE': 'Germany',
      'FR': 'France', 'NL': 'Netherlands', 'CH': 'Switzerland',
      'IT': 'Italy', 'ES': 'Spain', 'SE': 'Sweden', 'DK': 'Denmark',
      'NO': 'Norway', 'FI': 'Finland', 'BE': 'Belgium', 'AT': 'Austria',
      'PL': 'Poland', 'CZ': 'Czech Republic', 'HU': 'Hungary',
      'AU': 'Australia', 'NZ': 'New Zealand', 'CA': 'Canada',
      'JP': 'Japan', 'CN': 'China', 'KR': 'South Korea', 'IN': 'India',
      'BR': 'Brazil', 'MX': 'Mexico', 'AR': 'Argentina', 'CL': 'Chile',
      'RU': 'Russia', 'TR': 'Turkey', 'IL': 'Israel', 'ZA': 'South Africa',
      'SG': 'Singapore', 'MY': 'Malaysia', 'PH': 'Philippines',
      'IE': 'Ireland', 'PT': 'Portugal', 'GR': 'Greece', 'HR': 'Croatia',
    };
    result._issnCountry = isoCountryMap[oaCountry] || oaCountry;
  }
  const sjr = {
    web: sjrResult ? sjrResult.web : null,
    data: sjrResult ? sjrResult.sjr : 'N/A',
  };
  // Attach SJR score and URL to result for summary header
  result._sjrScore = sjrResult ? sjrResult.sjr : null;
  result._sjrUrl   = sjrResult ? sjrResult.web : null;
  result._sjrQuartile = sjrResult ? (sjrResult.quartile || '') : '';
  result._sjrCategories = sjrResult ? (sjrResult.categories || '') : '';
  // Attach Semantic Scholar web URL to result for citation link
  result._semSchUrl = semanticscholar.web || null;
  
  // Author ORCIDs - use same source-selection logic (RA wins ties, OpenAlex fallback)
  const raFirstOrcidLinks = result.raFirstAuthorOrcid || null;
  const raLastOrcidLinks  = result.raLastAuthorOrcid  || null;
  const pmFirstOrcidLinks = result.pubmedAuthorFirstORCID || null;
  const pmLastOrcidLinks  = result.pubmedAuthorLastORCID  || null;
  const oaFirstOrcidLinks = result._oaFirstAuthorOrcid || null;
  const oaLastOrcidLinks  = result._oaLastAuthorOrcid  || null;
  const isValidOrcid = v => v && v !== 'N/A';
  const raOrcidScoreLinks = (isValidOrcid(raFirstOrcidLinks) ? 1 : 0) + (isValidOrcid(raLastOrcidLinks) ? 1 : 0);
  const pmOrcidScoreLinks = (isValidOrcid(pmFirstOrcidLinks) ? 1 : 0) + (isValidOrcid(pmLastOrcidLinks) ? 1 : 0);
  const useRALinks = raOrcidScoreLinks >= pmOrcidScoreLinks;
  let firstOrcid = useRALinks ? raFirstOrcidLinks : pmFirstOrcidLinks;
  let lastOrcid  = useRALinks ? raLastOrcidLinks  : pmLastOrcidLinks;
  // Fall back to OpenAlex ORCIDs when the chosen source doesn't have them
  if (!isValidOrcid(firstOrcid) && isValidOrcid(oaFirstOrcidLinks)) firstOrcid = oaFirstOrcidLinks;
  if (!isValidOrcid(lastOrcid)  && isValidOrcid(oaLastOrcidLinks))  lastOrcid  = oaLastOrcidLinks;

  // Fetch OpenAlex author metrics for each author independently
  // One ORCID can match several OpenAlex profiles (a real one plus small
  // leftovers, often h-index 0). /authors/orcid:X returns just one of them, so
  // list them all and keep the profile with the most works.
  // Test: https://api.openalex.org/authors?filter=orcid:0000-0002-6906-2643
  const fetchOpenAlexAuthorMetrics = async (orcidId) => {
    if (!orcidId || orcidId === 'N/A') return null;
    try {
      const response = await fetch(`https://api.openalex.org/authors?filter=orcid:${orcidId}&select=works_count,summary_stats`);
      if (!response.ok) { return null; }
      const records = (await response.json()).results || [];
      const data = records.reduce((best, r) => (!best || (r.works_count || 0) > (best.works_count || 0)) ? r : best, null);
      if (!data) { return null; }
      return {
        hIndex:     data.summary_stats?.h_index     ?? null,
        i10Index:   data.summary_stats?.i10_index   ?? null,
        twoYrCites: data.summary_stats?.['2yr_mean_citedness'] != null
          ? parseFloat(data.summary_stats['2yr_mean_citedness']).toFixed(2)
          : null,
      };
    } catch (e) { return null; }
  };

  // Retracted papers by the first and last authors: one grouped OpenAlex call
  // for both ORCIDs (same method as the extension). Retraction notices
  // (type "retraction") are left out, so the count is retracted papers only.
  // OpenAlex returns at most 200 groups (the groups also hold co-authors):
  // when it says there are more, an ORCID it did not return is unknown, not 0.
  // Result: { [orcid]: { count, status } } - count null means not known.
  const fetchAuthorRetractions = async (orcidList) => {
    const ids = [...new Set(orcidList.filter(o => o && o !== 'N/A'))];
    if (ids.length === 0) return {};
    const out = {};
    try {
      const resp = await fetch(`https://api.openalex.org/works?filter=authorships.author.orcid:${ids.join('|')},is_retracted:true,type:!retraction&group_by=authorships.author.orcid&per_page=200`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const page = await resp.json();
      const groups = page.group_by || [];
      const total = page.meta && page.meta.groups_count;
      const complete = typeof total === 'number' && groups.length >= total;
      const found = {};
      groups.forEach(g => { found[String(g.key || '').replace('https://orcid.org/', '')] = g.count; });
      ids.forEach(o => {
        out[o] = (o in found) ? { count: found[o], status: '' }
               : complete ? { count: 0, status: '' } : { count: null, status: 'too many results to count' };
      });
    } catch (e) {
      ids.forEach(o => { out[o] = { count: null, status: 'OpenAlex unavailable' }; });
    }
    return out;
  };

  const [firstAuthorMetrics, lastAuthorMetrics, authorRetractions] = await Promise.all([
    safeCheck(() => fetchOpenAlexAuthorMetrics(firstOrcid), null),
    safeCheck(() => fetchOpenAlexAuthorMetrics(lastOrcid), null),
    safeCheck(() => fetchAuthorRetractions([
      // Every first/last ORCID any source gave, so the ORCID shown on the page is always covered
      firstOrcid, lastOrcid, result._oaFirstAuthorOrcid, result._oaLastAuthorOrcid,
      result.pubmedAuthorFirstORCID, result.pubmedAuthorLastORCID,
      result.raFirstAuthorOrcid, result.raLastAuthorOrcid, result.doiOrgFirstAuthorOrcid, result.doiOrgLastAuthorOrcid
    ].map(o => o ? String(o).replace('https://orcid.org/', '').trim() : o)), null)
  ]);
  result._authorRetractions = authorRetractions || {};

  // Attach metrics to result so showDOIModal can use them
  result._authorMetrics = {
    first: firstAuthorMetrics,
    last:  lastAuthorMetrics
  };

  // Fetch PubMed affiliations as fallback when RA affiliation is empty and article is in PubMed
  // REUSE data already fetched in PubMed lookup (pubmedAuthorsAll) — no duplicate eFetch call needed
  const raFirstAff = result.raFirstAuthorAffiliation || result.doiOrgFirstAuthorAffiliation || null;
  const raLastAff  = result.raLastAuthorAffiliation  || result.doiOrgLastAuthorAffiliation  || null;
  const parseAffCheck = (raw) => {
    if (!raw || raw === 'N/A') return null;
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr.map(a => typeof a === 'string' ? a : a.name || '').filter(Boolean).join(', ') || null;
    } catch (e) { /* not JSON */ }
    return raw || null;
  };
  const firstAffEmpty = !parseAffCheck(raFirstAff);
  const lastAffEmpty  = !parseAffCheck(raLastAff);

  // Reuse pubmedAuthorsAll from the PubMed eFetch step — already contains affiliations
  if (result.pubmedFound && (firstAffEmpty || lastAffEmpty) && result.pubmedAuthorsAll && result.pubmedAuthorsAll.length > 0) {
    const pmFirst = result.pubmedAuthorsAll[0];
    const pmLast  = result.pubmedAuthorsAll[result.pubmedAuthorsAll.length - 1];
    result._pubmedAffiliations = {
      first: firstAffEmpty && pmFirst.affiliations?.length > 0 ? pmFirst.affiliations.join(' ') : null,
      last:  lastAffEmpty  && pmLast.affiliations?.length  > 0 ? pmLast.affiliations.join(' ')  : null,
      usedFallback: true
    };
  }
  
  const bestOrcid = (firstOrcid && firstOrcid !== 'N/A') ? firstOrcid : ((lastOrcid && lastOrcid !== 'N/A') ? lastOrcid : null);

  const orcid = {
    web: bestOrcid ? `https://orcid.org/${bestOrcid}` : null,
    data: null,
  };
  const authorOpenAlex = {
    web: bestOrcid ? `https://api.openalex.org/authors/orcid:${bestOrcid}` : null,
    data: bestOrcid ? `https://api.openalex.org/authors/orcid:${bestOrcid}` : null,
  };
  const authorPubmed = {
    web: bestOrcid ? `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(bestOrcid)}[auid]` : null,
    data: null,
  };
  const authorSemScholar = {
    web: null,
    data: null,
  };
  
  // --- Build HTML ---
  let html = '';
  
  const row = (name, webUrl, dataUrl, suffix = '') => {
    html += '<div style="margin-bottom: 4px; white-space: nowrap;">';
    html += `<span style="color: #666; display: inline-block; width: 160px;">${name}:</span>`;
    html += webUrl ? `<a href="${webUrl}" target="_blank" style="color: #0066cc;">Web</a>` : '<span style="color: #ccc;">Web</span>';
    html += ' | ';
    html += dataUrl ? `<a href="${dataUrl}" target="_blank" style="color: #0066cc;">Data</a>` : '<span style="color: #ccc;">Data</span>';
    if (suffix) html += ` <span style="font-size: 10px; color: #999; font-style: italic;">${suffix}</span>`;
    html += '</div>';
  };
  
  const groupLabel = (title) => {
    html += `<div style="margin: 12px 0 6px 0; font-weight: bold; color: #005a8c; font-size: 12px; border-bottom: 1px solid #ccc; padding-bottom: 3px;">${title}</div>`;
  };
  
  // =====================
  // Group 1: DOI Resolution
  // =====================
  groupLabel('DOI Resolution');
  
  // DOI identifier + date
  html += '<div style="margin-bottom: 6px;">';
  html += `<span style="color: #333; font-family: monospace; font-size: 12px;">${doi}</span>`;
  if (doiDateStr) {
    html += ` <span style="color: #666; font-size: 11px;">(${doiDateStr})</span>`;
  }
  html += '</div>';
  
  // DOI resolves-to URL
  if (result.doiOrgUrl) {
    html += '<div style="margin-bottom: 6px;">';
    html += '<span style="color: #666;">doi.org URL:</span> ';
    html += `<a href="${result.doiOrgUrl}" target="_blank" style="color: #0066cc; word-break: break-all; font-size: 11px;">Link</a>`;
    html += '</div>';
  }
  
  // Registration Agency
  html += '<div style="margin-bottom: 8px;">';
  html += `<span style="color: #666;">Registration Agency:</span> <span style="color: #333; font-weight: bold;">${ra}</span>`;
  html += '</div>';
  
  // DOI.org - always blue
  row('DOI.org', 'https://www.doi.org/', `https://doi.org/api/handles/${doi}`);
  
  // 4 known RAs - Web links to homepage, Data blue only for owning RA
  knownRAs.forEach(raName => {
    row(raName, raHomePages[raName], ra === raName ? raDataUrls[raName] : null);
  });
  
  // Other RAs - no public API
  html += '<div style="margin-top: 8px; margin-bottom: 4px; color: #999; font-size: 11px; font-style: italic;">No API/Data available:</div>';
  html += '<div style="margin-bottom: 4px; font-size: 11px; line-height: 1.6;">';
  html += otherRAs.map(r => {
    const isCurrent = r.name === ra;
    const style = isCurrent ? 'color: #333; font-weight: bold;' : 'color: #0066cc;';
    return `<a href="${r.url}" target="_blank" style="${style} text-decoration: none;">${r.name}</a>${isCurrent ? ' ◄' : ''}`;
  }).join(', ');
  html += '</div>';
  
  // Educational context about DOI ecosystem
  html += '<div style="margin-top: 8px; padding: 6px 8px; background: #f0f4f8; border-left: 3px solid #005a8c; font-size: 10px; color: #555; line-height: 1.5;">';
  html += 'A DOI can identify any digital object — journal articles, datasets, charts, software, or reports. ';
  html += 'Crossref and DataCite together represent over 95% of all research DOIs.';
  html += '</div>';
  
  // =====================
  // Group 2: Article Metrics
  // =====================
  groupLabel('Article Metrics');
  row('Semantic Scholar', semanticscholar.web, semanticscholar.data);
  row('OpenAlex', openalex.web, openalex.data);
  row('Unpaywall', unpaywall.web, unpaywall.data);

  // Altmetric - web link only (public API discontinued, badge discontinued)
  const altmetricWeb = `https://www.altmetric.com/details/doi/${doi}`;
  row('Altmetric', altmetricWeb, null);
  row('DOAJ', doaj.web, doaj.data);
  row('CORE', core.web, core.data);
  row('OpenAIRE', openaire.web, openaire.data);
  row('Dimensions', dimensions.web, dimensions.data, '(Free Acct Required)');

  // Retraction / correction status - parsed from CrossRef update-to and updated-by fields
  // updated-by:  this DOI has been retracted/corrected (the notice DOI is listed)
  // update-to:   this DOI IS the notice for the listed DOI, unless the listed DOI is this DOI (in-place retraction)
  // Test DOI (retracted article): 10.1016/S0140-6736(97)11096-0
  // Test DOI (retraction notice): look up the update-to DOI of the above
  {
    const isCrossRef = result.doiOrgRa === 'Crossref';
    const UPDATE_TYPES = ['retraction', 'partial-retraction', 'correction', 'expression-of-concern', 'reinstatement', 'withdrawal', 'removal'];

    const ownDoi = (result.doiOrgDoi || doi || '').toLowerCase();
    const parseUpdates = (raw, fromUpdateTo) => {
      if (!raw) return [];
      try {
        const arr = JSON.parse(raw);
        const map = new Map();
        for (const u of arr) {
          const t = _canonUpdateType(u['update-type'] || u.type);
          if (!UPDATE_TYPES.includes(t)) continue;
          const key = `${(u.DOI || '').toLowerCase()}|${t}`;
          if (!map.has(key)) {
            map.set(key, { type: t, DOI: u.DOI || null, sources: [], recordIds: [], label: u.label || null,
                           isNotice: fromUpdateTo && (u.DOI || '').toLowerCase() !== ownDoi });
          }
          const entry = map.get(key);
          if (u.source && !entry.sources.includes(u.source)) entry.sources.push(u.source);
          if (u['record-id'] && !entry.recordIds.includes(u['record-id'])) entry.recordIds.push(u['record-id']);
        }
        return [...map.values()];
      } catch (e) { return []; }
    };

    const allUpdates = [
      ...parseUpdates(result.raUpdateTo,  true),
      ...parseUpdates(result.raUpdatedBy, false),
    ];

    html += '<div style="margin-bottom: 4px;">';
    html += '<span style="color: #666; display: inline-block; width: 160px;">Retraction Watch:</span>';

    if (!isCrossRef) {
      html += '<span style="color: #999;">Not available (non-CrossRef DOI)</span>';
    } else if (allUpdates.length === 0) {
      html += '<span style="color: #333;">None found</span> <span style="color:#999; font-size:11px;">(Source: CrossRef)</span>';
    } else {
      html += '<span>';
      allUpdates.forEach((entry, i) => {
        if (i > 0) html += ' &nbsp;';
        const isRetract  = entry.type === 'retraction';
        const rwColor    = isRetract ? '#cc0000' : '#e07000';
        const typeLabel  = (entry.label || entry.type).charAt(0).toUpperCase() + (entry.label || entry.type).slice(1).replace(/-/g, ' ');
        const srcLabel   = entry.sources.length > 0
          ? entry.sources.map(s => s === 'retraction-watch' ? 'RW' : s.charAt(0).toUpperCase() + s.slice(1)).join('+')
          : 'CrossRef';
        const rwRecordId = entry.recordIds[0] || null;
        const rwCsvUrl   = rwRecordId ? `https://api.labs.crossref.org/data/retractionwatch?${rwRecordId}` : null;
        const prefix     = entry.isNotice ? 'This DOI is a ' : '';

        const linkText = `⚠ ${prefix}${typeLabel}`;
        html += entry.DOI
          ? `<a href="https://doi.org/${entry.DOI}" target="_blank" style="color:${rwColor}; font-weight:bold;">${linkText}</a>`
          : `<span style="color:${rwColor}; font-weight:bold;">${linkText}</span>`;
        html += ` <span style="color:#999; font-size:11px;">(${srcLabel}`;
        if (rwCsvUrl) html += ` <a href="${rwCsvUrl}" target="_blank" style="color:#999;">#${rwRecordId}</a>`;
        html += ')</span>';
      });
      html += '</span>';
    }
    html += '</div>';
  }

  row('PubMed', pubmed.web, pubmed.data);
  
  // PubMed attribute rows - Yes/No value, Data always greyed out
  const attrRow = (name, value) => {
    html += '<div style="margin-bottom: 4px;">';
    html += `<span style="color: #666; display: inline-block; width: 160px;">${name}:</span>`;
    html += `<span style="color: #333;">${value}</span>`;
    html += ' | ';
    html += '<span style="color: #ccc;">Data</span>';
    html += '</div>';
  };
  attrRow('PubMed: Full Text Free', result.pubmedFullTextFree === true || result.pubmedFullTextFree === 'true' ? 'Yes' : 'No');
  attrRow('PubMed: Medline', result.pubmedIsMedline === true || result.pubmedIsMedline === 'true' ? 'Yes' : 'No');
  attrRow('PubMed: Preprint', result.pubmedIsPreprint === true || result.pubmedIsPreprint === 'true' ? 'Yes' : 'No');
  
  row('PMC', pmc.web, pmc.data);
  row('iCite', icite.web, icite.data);
  
  // =====================
  // Group 3: Journal Metrics
  // =====================
  groupLabel('Journal Metrics');
  row('ISSN', issn.web, issn.data);
  row('DOAJ', doaj.web, doaj.data);
  // SJR - web links to charts page, data shows score as plain value (not a link)
  html += '<div style="margin-bottom: 4px;">';
  html += '<span style="color: #666; display: inline-block; width: 160px;">SJR:</span>';
  html += sjr.web
    ? `<a href="${sjr.web}" target="_blank" style="color: #0066cc;">Web</a>`
    : '<span style="color: #ccc;">Web</span>';
  html += ' | ';
  html += sjr.data && sjr.data !== 'N/A'
    ? `<span style="color: #333;">${sjr.data}${result._sjrQuartile ? ` &middot; <span title="The journal's best standing across its subject categories: by SJR it is in the ${_sjrBand(result._sjrQuartile)} of journals in that category (SCImago quartile ${result._sjrQuartile}).">${_sjrBand(result._sjrQuartile)}</span>` : ''}</span>`
    : '<span style="color: #ccc;">N/A</span>';
  html += '</div>';
  row('OpenAlex', openalex.web, openalex.data);
  
  return html;
}

// Test: https://api.crossref.org/works/10.1038/s41586-025-09227-0
async function checkCrossRef(doi) {
  const url = `https://api.crossref.org/works/${doi}`;
  try {
    const response = await fetch(url);
    return { web: null, data: response.ok ? url : null };
  } catch (error) {
    return { web: null, data: null };
  }
}

// Test: https://api.datacite.org/dois/10.5438/0012
async function checkDataCite(doi) {
  const apiUrl = `https://api.datacite.org/dois/${doi}`;
  try {
    const response = await fetch(apiUrl);
    if (response.ok) {
      return { web: `https://search.datacite.org/works/${doi}`, data: apiUrl };
    }
    return { web: null, data: null };
  } catch (error) {
    return { web: null, data: null };
  }
}

// Test (article in OpenAlex): https://api.openalex.org/works/https://doi.org/10.3390/children12050616
// Test (article in OpenAlex): https://api.openalex.org/works/https://doi.org/10.1038/s41586-025-09227-0
async function checkOpenAlex(doi, result) {
  const apiUrl = `https://api.openalex.org/works/https://doi.org/${doi}`;
  const webUrl = `https://openalex.org/works?filter=doi:https://doi.org/${encodeURIComponent(doi)}`;
  try {
    const response = await fetch(apiUrl);
    if (!response.ok) { return { web: null, data: null }; }
    const data = await response.json();
    if (result) {
      result._openAlexCitations = data.cited_by_count ?? null;
      // This article itself retracted in OpenAlex - its authors' retraction counts include it
      result._oaIsRetracted = data.is_retracted === true;
      result._openAlexType = data.type || null;   // "retraction" = this record is a retraction notice
      // For Cited problems: the works this paper cites, and its publication date (citing-date fallback)
      result._oaReferencedWorks = Array.isArray(data.referenced_works)
        ? data.referenced_works.map(u => String(u).replace('https://openalex.org/', '')) : null;
      result._oaPublicationDate = data.publication_date || null;
      result._openAlexFwci = data.fwci ?? null;
      // FWCI is not reported for papers under 1 year old (OpenAlex publication_date)
      const oaPubMs = data.publication_date ? Date.parse(data.publication_date) : NaN;
      result._openAlexUnder1Yr = !isNaN(oaPubMs) && (Date.now() - oaPubMs) < 365 * 24 * 3600 * 1000;
      // Field percentile flags (same type, year and subfield as FWCI); null when OpenAlex has none
      const cnp = data.citation_normalized_percentile;
      result._openAlexTop1 = cnp ? cnp.is_in_top_1_percent === true : null;
      result._openAlexTop10 = cnp ? cnp.is_in_top_10_percent === true : null;
      // Article subject: OpenAlex primary topic and its subfield; null when OpenAlex assigns none
      result._openAlexTopic    = data.primary_topic?.display_name || null;
      result._openAlexSubfield = data.primary_topic?.subfield?.display_name || null;
      // Open-access type and licence: the fallback when Unpaywall has no record of the article
      result._openAlexOaStatus = data.open_access?.oa_status || null;
      result._openAlexLicense  = data.best_oa_location?.license || data.primary_location?.license || null;

      // Store OpenAlex work ID for linking (e.g. "https://openalex.org/W4412479499" → "W4412479499")
      if (data.id) {
        result._openAlexWorkId = data.id.replace('https://openalex.org/', '');
      }

      // Citation counts by year for chart — sorted oldest to newest
      // OpenAlex shape: [{ year: 2024, cited_by_count: 12 }, ...]
      const cby = data.counts_by_year || [];
      if (cby.length > 0) {
        result._openAlexCountsByYear = cby
          .map(y => ({ year: y.year, count: y.cited_by_count }))
          .sort((a, b) => a.year - b.year);
      }

      // Extract first/last author ORCIDs from authorships array
      // Each authorship: { author: { id, display_name, orcid }, author_position, ... }
      const authorships = data.authorships || [];
      if (authorships.length > 0) {
        const first = authorships[0].author;
        const last  = authorships[authorships.length - 1].author;
        // OpenAlex returns full ORCID URL e.g. "https://orcid.org/0000-0001-5485-7727"
        result._oaFirstAuthorOrcid = first?.orcid ? first.orcid.replace('https://orcid.org/', '') : null;
        result._oaLastAuthorOrcid  = last?.orcid  ? last.orcid.replace('https://orcid.org/', '')  : null;
        result._oaFirstAuthorName  = first?.display_name || null;
        result._oaLastAuthorName   = last?.display_name  || null;

        // First/last author RORs: every listed institution that has one (listed order, de-duplicated)
        // Shape: authorships[].institutions[] = { display_name, ror: "https://ror.org/..." }
        const oaRors = (a) => {
          const out = [];
          for (const i of (a?.institutions || [])) {
            if (!i || !i.ror) continue;
            const id = i.ror.replace(/^https?:\/\/ror\.org\//, '');
            if (!out.some(r => r.id === id)) out.push({ id, name: i.display_name || null });
          }
          return out;
        };
        result._oaFirstAuthorRor = oaRors(authorships[0]);
        result._oaLastAuthorRor  = oaRors(authorships[authorships.length - 1]);
      }

      // Extract grants from OpenAlex
      // Shape: [{ funder, funder_display_name, award_id }]
      // Test: https://api.openalex.org/works/https://doi.org/10.1038/s41586-025-09227-0
      const oaGrants = data.grants || [];
      if (oaGrants.length > 0) {
        result._oaGrants = oaGrants.map(g => ({
          agency:   g.funder_display_name || g.funder || null,
          grantId:  g.award_id            || null,
          funderOa: g.funder              || null,   // OpenAlex funder entity URL for linking
        }));
      }
    }
    return { web: webUrl, data: apiUrl };
  } catch (error) {
    return { web: null, data: null };
  }
}

// Test: https://api.semanticscholar.org/graph/v1/paper/DOI:10.1016/S0140-6736(24)02679-5?fields=citationCount,influentialCitationCount,url
async function checkSemanticScholar(doi, result) {
  const fields = 'citationCount,influentialCitationCount,url';
  const apiUrl = `https://api.semanticscholar.org/graph/v1/paper/DOI:${doi}?fields=${fields}`;
  try {
    const response = await fetch(apiUrl);
    if (response.ok) {
      const data = await response.json();
      if (result) {
        result._semSchCitations   = data.citationCount ?? null;
        result._semSchInfluential = data.influentialCitationCount ?? null;
      }
      const webUrl = data.url || null;
      return { web: webUrl, data: apiUrl };
    }
    return { web: null, data: null };
  } catch (error) {
    return { web: null, data: null };
  }
}

// Year-to-date window for the journal MEDLINE share: 1 Jan to the end of the last
// finished month. A month counts as finished 3 days after it ends, because PubMed
// takes a day or two to process new records. Before the new year has a finished
// month (up to 3 Feb), the window is the full previous year.
function _medlineYtdWindow(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3);
  let year = d.getFullYear(), endMonth = d.getMonth();   // months 1..endMonth are finished
  if (endMonth === 0) { year -= 1; endMonth = 12; }
  const lastDay = new Date(year, endMonth, 0).getDate();
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return {
    from: `${year}/01/01`,
    to: `${year}/${String(endMonth).padStart(2, '0')}/${lastDay}`,
    label: endMonth === 1 ? `Jan ${year}` : `Jan–${MON[endMonth - 1]} ${year}`
  };
}

// Journal in PubMed? and what share of its year-to-date articles are in MEDLINE.
// Two esearch counts, always by CREATE DATE [crdt] (the day a record entered PubMed):
// all of the journal's records in the window, and the same AND medline[sb].
// The journal is matched by NLM ID when the article is in PubMed, otherwise by ISSN;
// by ISSN with nothing in the window, a third count (no date) decides Yes/No.
// Any failure leaves the values null, shown as Unknown - never 0.
// PubMed allows about 3 calls a second without an API key and the article's own
// PubMed calls have only just finished, so these run one at a time, spaced out,
// with one retry each.
// Test: https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=0&term="0255562"[jid] AND ("2026/01/01"[crdt] : "2026/10/31"[crdt]) AND medline[sb]
async function checkJournalMedline(issns, result) {
  const win = _medlineYtdWindow();
  const out = { inPubMed: result.pubmedPMID ? true : null, total: null, medline: null, label: win.label };
  const validIssns = (issns || []).filter(i => /^\d{4}-\d{3}[\dX]$/i.test(i));
  const journal = result.pubmedNlmUniqueId ? `"${result.pubmedNlmUniqueId}"[jid]`
    : validIssns.length ? `(${validIssns.map(i => `"${i}"[is]`).join(' OR ')})` : null;
  const count = async (term) => {
    const params = new URLSearchParams({ db: 'pubmed', term, retmode: 'json', retmax: 0 });
    const r = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?${params}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const n = parseInt((await r.json())?.esearchresult?.count, 10);
    if (isNaN(n)) throw new Error('no count');
    return n;
  };
  const pause = (ms) => new Promise(r => setTimeout(r, ms));
  const countRetry = async (term) => {
    try { return await count(term); }
    catch (e) { await pause(1000); return count(term); }
  };
  if (journal) {
    try {
      const range = `("${win.from}"[crdt] : "${win.to}"[crdt])`;
      await pause(400);
      const total = await countRetry(`${journal} AND ${range}`);
      await pause(350);
      const medline = await countRetry(`${journal} AND ${range} AND medline[sb]`);
      out.total = total; out.medline = medline;
      if (out.inPubMed === null) {
        if (total > 0) out.inPubMed = true;
        else { await pause(350); out.inPubMed = (await countRetry(journal)) > 0; }
      }
    } catch (e) {
      console.warn('[Journal MEDLINE] PubMed count failed:', e.message);   // values stay null - shown as Unknown
    }
  }
  result._jMedline = out;
  return { web: null, data: null };
}

// PLACEHOLDER - NOT CALLED. Open citation count, kept ready as a fallback if OpenAlex becomes unavailable.
// To use: add to the Promise.all in checkAllDOILinks and display result._openCitCitations.
// Browser (CORS) access is untested. No token needed.
// Test: https://api.opencitations.net/index/v2/citation-count/doi:10.1056/NEJMoa1511939
async function checkOpenCitations(doi, result) {
  const apiUrl = `https://api.opencitations.net/index/v2/citation-count/doi:${doi}`;
  try {
    const response = await fetch(apiUrl);
    if (!response.ok) return { web: null, data: null };
    const data = await response.json();
    // Response shape: [{ "count": "5681" }] - count is a string
    const n = parseInt(data?.[0]?.count, 10);
    if (result) result._openCitCitations = isNaN(n) ? null : n;
    return { web: null, data: apiUrl };
  } catch (error) {
    return { web: null, data: null };
  }
}

// Test: https://api.unpaywall.org/v2/10.1016/S0140-6736(24)02679-5?email=pubmedcitationbar@gmail.com
async function checkUnpaywall(doi, result) {
  const UNPAYWALL_EMAIL = 'pubmedcitationbar@gmail.com'; // TODO: replace with dedicated app email
  const apiUrl = `https://api.unpaywall.org/v2/${doi}?email=${UNPAYWALL_EMAIL}`;
  const webUrl = 'https://unpaywall.org/products/simple-query-tool';
  try {
    const response = await fetch(apiUrl);
    if (!response.ok) return { web: null, data: null };
    const data = await response.json();

    // Open-access type and licence of this article, for the DOI access item on the SJR line
    if (result) {
      result._upwOaStatus = data.oa_status || null;
      result._upwLicense  = data.best_oa_location?.license || null;
    }

    // Best free copy for the full-text section (fullText.js) - kept even when PMC
    // already supplied the Free PDF link
    if (data.is_oa && result && data.best_oa_location) {
      const best = data.best_oa_location;
      result._oaBest = { url: best.url || best.url_for_pdf || null, version: best.version || null, license: best.license || null };
    }

    // PMC is set before this runs and takes priority - only fill in if not already set
    if (data.is_oa && result && !result._oaFreePdf) {
      const loc = data.best_oa_location || null;
      if (loc) {
        if (loc.url_for_pdf) {
          result._oaFreePdf = loc.url_for_pdf;
          result._oaLabel   = (loc.version === 'publishedVersion') ? 'Free PDF' : 'Free Manuscript';
        } else if (loc.host_type === 'repository' && loc.url) {
          // Repository landing page with no direct PDF link
          result._oaFreePdf = loc.url;
          result._oaLabel   = (loc.version === 'publishedVersion') ? 'Free PDF' : 'Free Manuscript';
        }
      }
      console.log('[Unpaywall] is_oa:', data.is_oa, '| host_type:', loc?.host_type,
        '| url_for_pdf:', loc?.url_for_pdf || 'none', '| label:', result._oaLabel || 'none');
    }
    return { web: webUrl, data: apiUrl };
  } catch (error) {
    return { web: null, data: null };
  }
}

// Test (article in DOAJ): https://doaj.org/api/v2/search/articles/doi:10.3390/children12050616
// Test (article NOT in DOAJ): https://doaj.org/api/v2/search/articles/doi:10.1016/S0140-6736(24)02679-5
async function checkDOAJByDOI(doi) {
  const apiUrl = `https://doaj.org/api/v2/search/articles/doi:${doi}`;
  const searchQuery = `{"query":{"query_string":{"query":"${doi}","default_operator":"AND"}}}`;
  const webUrl = `https://doaj.org/search/articles?source=${encodeURIComponent(searchQuery)}`;
  try {
    const response = await fetch(apiUrl);
    if (response.ok) {
      const data = await response.json();
      const found = data && data.total && data.total > 0;
      return { web: found ? webUrl : null, data: found ? apiUrl : null };
    }
    return { web: null, data: null };
  } catch (error) {
    return { web: null, data: null };
  }
}

// Test: https://api.core.ac.uk/v3/search/outputs/?q=doi:%2210.1016/S0140-6736(24)02679-5%22
async function checkCORE(doi) {
  const apiUrl = `https://api.core.ac.uk/v3/search/outputs/?q=doi:%22${encodeURIComponent(doi)}%22`;
  try {
    const response = await fetch(apiUrl);
    if (response.ok) {
      const data = await response.json();
      if (data && data.totalHits && data.totalHits > 0) {
        // Use first result's display link for direct paper page
        const firstResult = data.results[0];
        const displayLink = firstResult.links && firstResult.links.find(l => l.type === 'display');
        const webUrl = displayLink ? displayLink.url : `https://core.ac.uk/outputs/${firstResult.id}`;
        return { web: webUrl, data: apiUrl };
      }
    }
    return { web: null, data: null };
  } catch (error) {
    return { web: null, data: null };
  }
}

// Test: https://api.openaire.eu/search/publications?doi=10.1016/S0140-6736(24)02679-5&format=json
async function checkDOAJJournal(issns, result) {
  if (!issns || issns.length === 0) return;
  try {
    // Try each ISSN until we get a hit
    for (const issn of issns) {
      const clean = issn.replace(/-/g, '');
      const hyphenated = clean.length === 8 ? `${clean.slice(0,4)}-${clean.slice(4)}` : issn;
      const response = await fetch(`https://doaj.org/api/v2/search/journals/issn:${hyphenated}`);
      if (!response.ok) continue;
      const data = await response.json();
      if (data?.total > 0 && data.results?.[0]) {
        const j = data.results[0].bibjson;
        // APC
        const apcAllowed = j?.apc?.has_apc;
        const apcAmount  = j?.apc?.max?.[0];
        const apcStr = apcAllowed === false ? 'None'
                     : apcAmount  ? `${apcAmount.currency} ${apcAmount.price?.toLocaleString()}`
                     : 'Unknown';
        // Licence
        const lic = j?.license?.[0]?.type || j?.license?.[0]?.title || null;
        if (result) {
          result._doajFound   = true;
          result._doajApc     = apcStr;
          const usdApc = (j?.apc?.max || []).find(m => m.currency === 'USD');
          result._doajApcUsd  = typeof usdApc?.price === 'number' ? usdApc.price : null;
          result._doajLicence = lic;
        }
        return;
      }
    }
    // No ISSN matched
    if (result) result._doajFound = false;
  } catch (e) {
    console.warn('[DOAJ Journal] fetch failed:', e);
    if (result) result._doajFound = false;
  }
}

// Test: https://api.openaire.eu/search/publications?doi=10.1016/S0140-6736(24)02679-5&format=json
async function checkOpenAIRE(doi, result) {
  const apiUrl = `https://api.openaire.eu/search/publications?doi=${encodeURIComponent(doi)}&format=json`;
  const webUrl = `https://explore.openaire.eu/search/publication?pid=${encodeURIComponent(doi)}`;
  try {
    const response = await fetch(apiUrl);
    if (!response.ok) return { web: null, data: null };
    const data = await response.json();

    // Navigate to measure array
    const oafResult = data?.response?.results?.result?.[0]?.metadata?.['oaf:entity']?.['oaf:result'];
    const measures  = oafResult?.measure || [];

    if (result && measures.length > 0) {
      const classMap = { C1: 'Top 1%', C2: 'Top 10%', C3: 'Top 25%', C4: 'Top 50%', C5: 'Bottom 50%' };
      const get = (id) => {
        const m = measures.find(m => m['@id'] === id);
        return m ? (classMap[m['@class']] || m['@class']) : null;
      };
      result._oaPopularity = get('popularity');
      result._oaInfluence  = get('influence');
      result._oaImpulse    = get('impulse');
    }

    return { web: webUrl, data: apiUrl };
  } catch (error) {
    return { web: null, data: null };
  }
}

// Test: https://icite.od.nih.gov/api/pubs?pmids=29303484
async function checkICite(pmid, result) {
  if (!pmid) return { web: null, data: null };
  const dataUrl = `https://icite.od.nih.gov/api/pubs?pmids=${pmid}`;
  const fallbackWebUrl = `https://icite.od.nih.gov/analysis?pmids=${pmid}`;
  try {
    const dataResp = await fetch(dataUrl);
    if (dataResp.ok && result) {
      const data = await dataResp.json();
      const pub = data.data?.[0] || null;
      if (pub) {
        result._iciteCitations = pub.citation_count ?? null;
        result._iciteRcr       = pub.relative_citation_ratio != null
          ? parseFloat(pub.relative_citation_ratio).toFixed(2)
          : null;
      }
    }

    // Get the real results URL via store-search POST
    let webUrl = fallbackWebUrl;
    try {
      const searchResp = await fetch('https://icite.od.nih.gov/iciterest/store-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userType: 'app',
          searchType: 'List of PMIDs input',
          searchRequest: {
            pubmedQueryStr: '',
            uploadedFileName: '',
            pmids: [pmid],
            activeTab: 'infl',
            papersSearch: '',
            filters: []
          }
        })
      });
      if (searchResp.ok) {
        const searchData = await searchResp.json();
        if (searchData.id) {
          webUrl = `https://icite.od.nih.gov/results?searchId=${searchData.id}`;
        }
      }
    } catch (e) {
      console.warn('[iCite] store-search failed (non-fatal):', e.message);
    }

    if (result) result._iciteUrl = webUrl;
    return { web: webUrl, data: dataUrl };
  } catch (error) {
    return { web: fallbackWebUrl, data: dataUrl };
  }
}



