// journalCard.js - Journal card for an ISSN lookup (no DOI needed)
// Ver 1.0 Dec-2026
// Requires lookup.js: escapeHtml, _loadSJRCache, _sjrBand, _sjrCategories, _journalYearSvg,
// the _*CiteChart helpers, checkDOAJJournal and checkJournalMedline.
//
// Sources, all keyed by ISSN:
//   CrossRef /journals/{issn}     - title, publisher, the journal's ISSNs and their
//                                   print/electronic tags. First choice for all of these.
//   OpenAlex /sources/issn:{issn} - ONE singleton call (free tier), the same call the DOI
//                                   card makes. Never the metered list+filter endpoint.
//                                   Everything from it is optional: if the call fails its
//                                   rows read N/A and the card still renders.
//   SJR (bundled CSV), DOAJ, PubMed - through the same functions the DOI card uses.
//
// A missing value is shown as N/A or Unknown - never 0, and never "No".
(function () {

  // Resolve to null on error or after ms - a slow source never holds up the card
  const within = (promise, ms) => Promise.race([
    Promise.resolve(promise).catch(() => null),
    new Promise(resolve => setTimeout(() => resolve(null), ms))
  ]);

  const getJson = async (url) => {
    const r = await fetch(url);
    return r.ok ? r.json() : null;
  };

  const ISSN_RE = /^\d{4}-\d{3}[\dX]$/;
  const num = (v) => typeof v === 'number' ? v : null;
  const text = (v) => typeof v === 'string' && v.trim() ? v.trim() : null;

  function countryName(code) {
    if (!code) return null;
    try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code; }
    catch (e) { return code; }
  }

  // Gather everything for one ISSN. Returns null when no source knows the journal.
  async function fetchJournal(issn) {
    const [cr, oa] = await Promise.all([
      within(getJson(`https://api.crossref.org/journals/${issn}`), 6000),
      within(getJson(`https://api.openalex.org/sources/issn:${issn}`), 6000),
    ]);
    const crMsg = cr && cr.message ? cr.message : null;

    // Every ISSN the journal has: the one typed, then CrossRef's, then OpenAlex's.
    // SJR, DOAJ and PubMed are each tried against the whole set, as on the DOI card,
    // because a journal may be filed under its print ISSN in one source and its
    // electronic ISSN in another.
    const issns = [...new Set(
      [issn, ...((crMsg && crMsg.ISSN) || []), ...((oa && Array.isArray(oa.issn) && oa.issn) || [])]
        .map(i => String(i).trim().toUpperCase())
        .filter(i => ISSN_RE.test(i))
    )];
    const issnType = {};
    ((crMsg && crMsg['issn-type']) || []).forEach(t => {
      if (t && t.value && t.type) issnType[String(t.value).trim().toUpperCase()] = t.type;
    });

    // r is shaped like the DOI card's result, so the shared functions can fill it in
    const r = {};
    const [sjr] = await Promise.all([
      within(_loadSJRCache().then(map => {
        for (const i of issns) { const e = map.get(i); if (e) return e; }
        return null;
      }), 6000),
      within(checkDOAJJournal(issns, r), 6000),
      within(checkJournalMedline(issns, r), 10000),
    ]);
    const jm = r._jMedline || {};

    const known = !!crMsg || !!oa || !!sjr || r._doajFound === true || jm.inPubMed === true;
    if (!known) return null;

    const st = (oa && oa.summary_stats) || {};
    const homepage = oa ? text(oa.homepage_url) : null;
    return {
      issn, issns, issnType, sjr, jm,
      name:      (crMsg && text(crMsg.title)) || (oa && text(oa.display_name)) || null,
      publisher: (crMsg && text(crMsg.publisher)) || (oa && text(oa.host_organization_name)) || null,
      country:   countryName(oa && oa.country_code),
      homepage:  homepage && /^https?:\/\//i.test(homepage) ? homepage : null,
      doajFound: typeof r._doajFound === 'boolean' ? r._doajFound : null,   // null = DOAJ did not answer
      doajApc: r._doajApc || null,
      doajApcUsd: num(r._doajApcUsd),
      doajLicence: r._doajLicence || null,
      hIndex:    num(st.h_index),
      mean2yr:   num(st['2yr_mean_citedness']),
      firstYear: oa ? num(oa.first_publication_year) : null,
      worksCount:   oa ? num(oa.works_count) : null,
      citedByCount: oa ? num(oa.cited_by_count) : null,
      apcUsd:       oa ? num(oa.apc_usd) : null,
      isOa:         oa && typeof oa.is_oa === 'boolean' ? oa.is_oa : null,
      byYear: ((oa && Array.isArray(oa.counts_by_year) && oa.counts_by_year) || [])
        .filter(y => y.year >= new Date().getFullYear() - 10)
        .map(y => ({ year: y.year, works: y.works_count ?? null, cites: y.cited_by_count ?? null })),
    };
  }

  // Publish fee - the same rules as the DOI card: DOAJ when the journal is in DOAJ,
  // otherwise OpenAlex. "none (subscription)" is NOT "$0".
  function feeLabel(d) {
    const inDoaj = d.doajFound === true;
    const fullyOa = inDoaj ? true : d.isOa;
    const usd = (n) => `$${Number(n).toLocaleString()}`;
    let fee = 'N/A';
    let title = 'No publication fee is listed for this journal by DOAJ or OpenAlex. That is not the same as free.';
    if (inDoaj && d.doajApc === 'None') {
      return { fee: 'none (open access)', title: 'DOAJ records that this open-access journal charges authors no publication fee.' };
    }
    let amount = null, src = '';
    if (inDoaj && d.doajApcUsd !== null)                        { amount = usd(d.doajApcUsd); src = 'DOAJ'; }
    else if (d.apcUsd !== null && d.apcUsd > 0)                 { amount = usd(d.apcUsd); src = 'OpenAlex'; }
    else if (inDoaj && d.doajApc && d.doajApc !== 'Unknown')    { amount = d.doajApc; src = 'DOAJ'; }
    if (amount && fullyOa === true) {
      fee = `${amount} (required)`;
      title = `Every article in this journal is open access, so every author is charged this fee. List price, from ${src}.`;
    } else if (amount && fullyOa === false) {
      fee = `none (subscription) or ${amount} (open access)`;
      title = `This journal publishes behind a paywall at no open-access charge, or makes the article free to read for the fee shown. List price, from ${src}. Other charges, such as page or colour fees, may apply and are not in our data.`;
    } else if (amount) {
      fee = `${amount} (open access)`;
      title = `The journal's listed open-access fee, from ${src}. Whether every author must pay it could not be determined.`;
    } else if (inDoaj) {
      fee = 'Unknown';
      title = 'DOAJ lists this open-access journal but gives no fee amount.';
    } else if (d.apcUsd === 0 && fullyOa === true) {
      fee = 'none (open access)';
      title = 'OpenAlex lists this open-access journal with a publication fee of zero.';
    }
    return { fee, title };
  }

  function buildHtml(d) {
    const key = d.issn.replace(/[^a-zA-Z0-9]/g, '-');
    const row = (inner) => `<div style="color: #333; margin-bottom: 2px; margin-left: 15px;">${inner}</div>`;
    const sep = ' &nbsp;|&nbsp; ';
    const src = (s) => ` <span style="color: #999; font-size: 12px; font-weight: normal;">(${s})</span>`;
    let html = '';

    // Header: label + close
    html += `<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">`
      + `<span style="font-family:var(--mono,'IBM Plex Mono',monospace); font-size:12px; font-weight:600; letter-spacing:1px; color:#005a8c;">JOURNAL &middot; ISSN ${escapeHtml(d.issn)}</span>`
      + `<button onclick="this.closest('[id^=journal-card-]').remove()" title="Remove this card" style="background:none; border:none; font-size:18px; font-weight:bold; color:#999; cursor:pointer; line-height:1; padding:0;" onmouseover="this.style.color='#333'" onmouseout="this.style.color='#999'">&times;</button>`
      + `</div>`;

    // Journal, Publisher + Country
    html += `<div style="margin-bottom: 2px;"><span style="color: #666; font-weight: bold;">Journal:</span> <span style="color: #333;">${d.name ? escapeHtml(d.name) : 'N/A'}</span></div>`;
    html += `<div style="margin-bottom: 2px;"><span style="color: #666; font-weight: bold;">Publisher:</span> <span style="color: #333;">${d.publisher ? escapeHtml(d.publisher) : 'N/A'}${sep}Country: ${d.country ? escapeHtml(d.country) : 'N/A'}</span></div>`;

    // SJR | DOAJ | Publish fee | Licence
    {
      const s = d.sjr;
      const score = s && s.sjr !== null ? s.sjr : null;
      const q = s ? (s.quartile || '') : '';
      const qPart = q && score !== null
        ? ` &middot; <span title="The journal's best standing across its subject categories: by SJR it is in the ${_sjrBand(q)} of journals in that category (SCImago quartile ${q}). The Categories line lists each one.">${_sjrBand(q)}</span>`
        : '';
      const sjrPart = score !== null
        ? `SJR: <a href="${escapeHtml(s.web)}" target="_blank" rel="noopener" style="color: #005a8c;">${score}</a>${qPart}`
        : 'SJR: N/A';
      const doajPart = `DOAJ: ${d.doajFound === true ? 'Yes' : d.doajFound === false ? 'No' : 'Unknown'}`;
      const f = feeLabel(d);
      let line = `${sjrPart}${sep}${doajPart}${sep}<span title="${escapeHtml(f.title)}">Publish fee: ${escapeHtml(f.fee)}</span>`;
      if (d.doajFound === true && d.doajLicence) line += `${sep}Licence: ${escapeHtml(d.doajLicence)}`;
      html += row(line);
    }

    // SJR subject categories - first three on the line, "+N more" opens the full list
    {
      const cats = _sjrCategories(d.sjr ? d.sjr.categories : '');
      const fmt = (c) => `${escapeHtml(c.name)} (${c.band})`;
      const catTitle = "SCImago subject categories for the journal. The bracket is where the journal's SJR falls among the journals in that category: top 25% is the best quarter. (none) means SCImago gives no standing for that category.";
      let catLine = 'N/A', catPanel = '';
      if (cats.length) {
        catLine = cats.slice(0, 3).map(fmt).join(' &middot; ');
        if (cats.length > 3) {
          const catId = `cite-chart-cat-issn-${key}`;
          catLine += ` <span onclick="_toggleCiteChart('${catId}')" onmouseenter="_citeChartHoverStart('${catId}')" onmouseleave="_citeChartHoverEnd('${catId}')" style="color:#005a8c; cursor:pointer; white-space:nowrap;">+${cats.length - 3} more</span>`;
          const catRows = cats.map(c =>
            `<div style="display:flex; justify-content:space-between; gap:16px; padding:3px 0; border-bottom:1px solid #eee;"><span>${escapeHtml(c.name)}</span><span style="white-space:nowrap; color:#333; font-weight:600;">${c.band}</span></div>`).join('');
          catPanel = `<div id="${catId}" style="display:none; background:#fafaf8; border:1.5px solid #d8d5cc; padding:14px 16px; margin-bottom:10px; position:relative;">
        <button onclick="_closeCiteChart('${catId}')" style="position:absolute; top:6px; right:10px; background:none; border:none; font-size:18px; font-weight:bold; color:#999; cursor:pointer; line-height:1; padding:0;" onmouseover="this.style.color='#333'" onmouseout="this.style.color='#999'">&times;</button>
        <div style="font-family:IBM Plex Mono,monospace; font-size:12px; font-weight:600; color:#005a8c; margin-bottom:4px; letter-spacing:0.5px;">ALL ${cats.length} CATEGORIES <span style="font-size:11px; font-weight:normal; color:#999;">(SCImago)</span></div>
        <div style="font-family:IBM Plex Mono,monospace; font-size:11px; color:#777; margin-bottom:8px;">Where the journal's SJR falls among the journals in each category.</div>
        <div style="font-size:14px; color:#555; max-width:560px;">${catRows}</div>
      </div>`;
        }
      }
      html += row(`<span title="${escapeHtml(catTitle)}">Categories:</span> ${catLine}`) + catPanel;
    }

    // OpenAlex journal figures
    {
      const hLabel    = d.hIndex    !== null ? d.hIndex.toLocaleString() : 'N/A';
      const meanLabel = d.mean2yr   !== null ? d.mean2yr.toFixed(2) : 'N/A';
      const yearLabel = d.firstYear !== null ? String(d.firstYear) : 'N/A';
      html += row(
        `<span title="The journal's h-index: h of its articles have at least h citations each (OpenAlex).">Journal h-index: ${hLabel}</span>`
        + `${sep}<span title="Average citations per article for the journal's articles from the previous two years (OpenAlex).">2yr mean cites: ${meanLabel}</span>`
        + `${sep}<span title="First year the journal published, as recorded by OpenAlex.">First year: ${yearLabel}</span>`
        + src('OpenAlex'));

      const worksLabel = d.worksCount   !== null ? d.worksCount.toLocaleString()   : 'N/A';
      const citesLabel = d.citedByCount !== null ? d.citedByCount.toLocaleString() : 'N/A';
      const thisYear = new Date().getFullYear();
      const jRows = d.byYear.filter(y => y.year >= thisYear - 10);
      const hasChart = jRows.some(y => typeof y.works === 'number' || typeof y.cites === 'number');
      const hasPartial = jRows.some(y => y.year === thisYear && (typeof y.works === 'number' || typeof y.cites === 'number'));
      const chartId = `cite-chart-j-issn-${key}`;
      const color = hasChart ? '#005a8c' : '#ccc';
      const attrs = hasChart
        ? `onclick="_toggleCiteChart('${chartId}')" onmouseenter="_citeChartHoverStart('${chartId}')" onmouseleave="_citeChartHoverEnd('${chartId}')" title="Show the journal's works and citations by year (OpenAlex)" style="cursor:pointer;`
        : `title="No by-year journal data available" style="cursor:default;`;
      const icon = `<span ${attrs} vertical-align:middle; margin-left:6px; display:inline-block;"><svg width="16" height="14" viewBox="0 0 16 14" style="vertical-align:middle;"><rect x="1" y="8" width="3" height="5" fill="${color}" rx="0.5"/><rect x="6" y="4" width="3" height="9" fill="${color}" rx="0.5"/><rect x="11" y="1" width="3" height="12" fill="${color}" rx="0.5"/></svg></span>`;
      html += row(
        `<span title="Everything OpenAlex lists for the journal since it began, including letters, editorials and corrections.">Journal works: ${worksLabel}</span>`
        + `${sep}<span title="All citations ever received by the journal's works (OpenAlex).">Total cites: ${citesLabel}</span>`
        + ` ${icon}` + src('OpenAlex'));
      if (hasChart) {
        const head = (t) => `<div style="font-family:IBM Plex Mono,monospace; font-size:12px; font-weight:600; color:#555; margin-top:10px;">${t}</div>`;
        html += `<div id="${chartId}" style="display:none; background:#fafaf8; border:1.5px solid #d8d5cc; padding:14px 16px; margin-bottom:10px; position:relative;">
        <button onclick="_closeCiteChart('${chartId}')" style="position:absolute; top:6px; right:10px; background:none; border:none; font-size:18px; font-weight:bold; color:#999; cursor:pointer; line-height:1; padding:0;" onmouseover="this.style.color='#333'" onmouseout="this.style.color='#999'">&times;</button>
        <div style="font-family:IBM Plex Mono,monospace; font-size:12px; font-weight:600; color:#005a8c; margin-bottom:4px; letter-spacing:0.5px;">JOURNAL BY YEAR <span style="font-size:11px; font-weight:normal; color:#999;">(OpenAlex)</span></div>
        <div style="font-family:IBM Plex Mono,monospace; font-size:11px; color:#777;">Works include letters, editorials and corrections.</div>
        ${head('Works published per year')}
        <div style="overflow-x:auto; margin-top:4px;">${_journalYearSvg(jRows, 'works')}</div>
        ${head("Citations received per year (to all the journal's works)")}
        <div style="overflow-x:auto; margin-top:4px;">${_journalYearSvg(jRows, 'cites')}</div>
        ${hasPartial ? `<div style="font-family:IBM Plex Mono,monospace; font-size:11px; color:#555; margin-top:8px;"><span style="display:inline-block; width:10px; height:10px; margin-right:4px; vertical-align:-1px; background:#9fb9d8"></span>${thisYear} so far (year not finished)</div>` : ''}
      </div>`;
      }
    }

    // PubMed and MEDLINE share
    {
      const jm = d.jm;
      const inPm = jm.inPubMed ?? null;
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
      html += row(
        `<span title="Whether PubMed lists articles from this journal.">PubMed: ${pmLabel}</span>`
        + `${sep}<span title="Share of the journal's articles added to PubMed in this period (by PubMed create date) that are indexed in MEDLINE. Indexing lags, so the figure reads low for recent months and rises over time.">MEDLINE: ${mlLabel}</span>`);
    }

    // ISSNs with ISSN Portal links, tagged print/electronic where CrossRef says so
    html += row('ISSN: ' + d.issns.map(i =>
      `<a href="https://portal.issn.org/resource/ISSN/${i}" target="_blank" rel="noopener" style="color: #005a8c;">${i}</a>${d.issnType[i] ? ` (${escapeHtml(d.issnType[i])})` : ''}`
    ).join(', '));

    // Official ISSN Portal search for the ISSN that was typed
    {
      const portal = `https://portal.issn.org/search?search=${d.issn}`;
      html += row(`ISSN Portal: <a href="${portal}" target="_blank" rel="noopener" style="color: #005a8c;">${portal}</a>`);
    }

    // Homepage
    html += row('Homepage: ' + (d.homepage
      ? `<a href="${escapeHtml(d.homepage)}" target="_blank" rel="noopener" style="color: #005a8c;">${escapeHtml(d.homepage)}</a>${src('OpenAlex')}`
      : 'N/A'));

    html += `<div style="color: #999; font-size: 12px; margin-top: 10px;">Sources: CrossRef, OpenAlex, SCImago (SJR), DOAJ, PubMed. Journal-level data only &mdash; enter a DOI or PMID for an article.</div>`;
    return html;
  }

  // Look up one ISSN and put its card at the top of #results.
  // Throws only if there is nowhere to render; a journal nobody knows gets a message card.
  async function handleISSNLookup(issn) {
    const resultsDiv = document.getElementById('results');
    if (!resultsDiv) throw new Error('No #results container found');
    issn = String(issn).trim().toUpperCase();

    const d = await fetchJournal(issn);
    const cardId = `journal-card-${issn}`;
    const old = document.getElementById(cardId);
    if (old) old.remove();

    if (!d) {
      const portal = `<a href="https://portal.issn.org/resource/ISSN/${escapeHtml(issn)}" target="_blank" rel="noopener" style="color:#005a8c;">ISSN Portal</a>`;
      resultsDiv.insertAdjacentHTML('afterbegin',
        `<div id="${cardId}" class="lookup-error-card" style="background:white; padding:25px; border:1.5px solid #d8d5cc; margin-bottom:16px; color:#333;">No journal data found for ISSN ${escapeHtml(issn)} in CrossRef, OpenAlex, SJR, DOAJ or PubMed. Try the ${portal}.</div>`);
      return false;
    }
    resultsDiv.insertAdjacentHTML('afterbegin',
      `<div id="${cardId}" style="background:white; padding:25px; border:1.5px solid #d8d5cc; margin-bottom:16px;">${buildHtml(d)}</div>`);
    return true;
  }

  window.handleISSNLookup = handleISSNLookup;
})();
