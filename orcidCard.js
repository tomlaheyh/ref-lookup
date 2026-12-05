// orcidCard.js - Author card for an ORCID lookup (no DOI needed)
// Ver 1.0 Dec-2026
// Requires lookup.js: escapeHtml.
//
// Sources, all keyed by ORCID:
//   ORCID public API /person and /employments - name and current affiliation.
//       First choice for both: the researcher's own record.
//   OpenAlex - TWO filtered calls, the same kinds the DOI card makes for its authors:
//       /authors?filter=orcid:X  - h-index, i10-index, 2yr cites, works, total cites,
//                                  and name/institution as a backup. One ORCID can match
//                                  several OpenAlex profiles; the one with the most works
//                                  is used, as on the DOI card.
//       /works?filter=...is_retracted:true - count of retracted papers (per_page=1, count only).
//       Everything from OpenAlex is optional: if a call fails its rows read N/A or
//       "OpenAlex unavailable" and the card still renders.
//
// A missing value is shown as N/A - never 0.
(function () {

  // Resolve to null on error or after ms - a slow source never holds up the card
  const within = (promise, ms) => Promise.race([
    Promise.resolve(promise).catch(() => null),
    new Promise(resolve => setTimeout(() => resolve(null), ms))
  ]);

  const getJson = async (url) => {
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    return r.ok ? r.json() : null;
  };

  const text = (v) => typeof v === 'string' && v.trim() ? v.trim() : null;
  const num = (v) => typeof v === 'number' ? v : null;
  const rorId = (v) => { const m = String(v || '').match(/ror\.org\/([0-9a-z]+)/i); return m ? m[1] : null; };

  // Current employment from an ORCID /employments reply: entries with no end date,
  // newest start first. Null when the record lists none.
  function currentEmployment(emp) {
    const list = [];
    ((emp && emp['affiliation-group']) || []).forEach(g => (g.summaries || []).forEach(s => {
      const e = s && s['employment-summary'];
      if (e && e.organization && !e['end-date']) list.push(e);
    }));
    if (!list.length) return null;
    const year = (e) => parseInt(e['start-date']?.year?.value, 10) || 0;
    list.sort((a, b) => year(b) - year(a));
    const e = list[0];
    const dis = e.organization['disambiguated-organization'];
    return {
      org:  text(e.organization.name),
      dept: text(e['department-name']),
      role: text(e['role-title']),
      ror:  dis && /ror/i.test(dis['disambiguation-source'] || '') ? rorId(dis['disambiguated-organization-identifier']) : null,
    };
  }

  // Gather everything for one ORCID. Returns null when no source knows it.
  async function fetchAuthor(orcid) {
    const [person, emp, oaList, oaRetr] = await Promise.all([
      within(getJson(`https://pub.orcid.org/v3.0/${orcid}/person`), 6000),
      within(getJson(`https://pub.orcid.org/v3.0/${orcid}/employments`), 6000),
      within(getJson(`https://api.openalex.org/authors?filter=orcid:${orcid}&select=display_name,works_count,cited_by_count,summary_stats,last_known_institutions`), 6000),
      within(getJson(`https://api.openalex.org/works?filter=authorships.author.orcid:${orcid},is_retracted:true,type:!retraction&per_page=1&select=id`), 6000),
    ]);

    // Several OpenAlex profiles can share one ORCID - keep the one with the most works
    const oa = ((oaList && oaList.results) || [])
      .reduce((best, r) => (!best || (r.works_count || 0) > (best.works_count || 0)) ? r : best, null);
    if (!person && !oa) return null;

    const nm = (person && person.name) || {};
    const given = text(nm['given-names']?.value), family = text(nm['family-name']?.value);
    const orcidName = [given, family].filter(Boolean).join(' ') || text(nm['credit-name']?.value);

    const job = currentEmployment(emp);
    const inst = oa && Array.isArray(oa.last_known_institutions) ? oa.last_known_institutions[0] : null;
    const st = (oa && oa.summary_stats) || {};
    return {
      orcid,
      name: orcidName || (oa && text(oa.display_name)) || null,
      nameSrc: orcidName ? 'ORCID' : 'OpenAlex',
      aff: job && job.org ? [job.org, job.dept, job.role].filter(Boolean).join(' · ') : (inst && text(inst.display_name)) || null,
      affSrc: job && job.org ? 'ORCID, current employment' : 'OpenAlex, last known',
      ror: job && job.org ? job.ror : (inst ? rorId(inst.ror) : null),
      hIndex:   num(st.h_index),
      i10Index: num(st.i10_index),
      twoYr:    num(st['2yr_mean_citedness']),
      works: oa ? num(oa.works_count) : null,
      cites: oa ? num(oa.cited_by_count) : null,
      retracted: oaRetr && oaRetr.meta ? num(oaRetr.meta.count) : null,   // null = OpenAlex did not answer
    };
  }

  function buildHtml(d) {
    const row = (inner) => `<div style="color: #333; margin-bottom: 2px; margin-left: 15px;">${inner}</div>`;
    const sep = ' &nbsp;|&nbsp; ';
    const src = (s) => ` <span style="color: #999; font-size: 12px; font-weight: normal;">(${s})</span>`;
    const na = (v, f) => v !== null ? f(v) : 'N/A';
    const link = (url, label) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener" style="color: #005a8c;">${escapeHtml(label)}</a>`;
    let html = '';

    // Header: label + close
    html += `<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">`
      + `<span style="font-family:var(--mono,'IBM Plex Mono',monospace); font-size:12px; font-weight:600; letter-spacing:1px; color:#005a8c;">AUTHOR &middot; ORCID ${escapeHtml(d.orcid)}</span>`
      + `<button onclick="this.closest('[id^=orcid-card-]').remove()" title="Remove this card" style="background:none; border:none; font-size:18px; font-weight:bold; color:#999; cursor:pointer; line-height:1; padding:0;" onmouseover="this.style.color='#333'" onmouseout="this.style.color='#999'">&times;</button>`
      + `</div>`;

    // Name
    html += `<div style="margin-bottom: 2px;"><span style="color: #666; font-weight: bold;">Author:</span> <span style="color: #333;">${d.name ? escapeHtml(d.name) + src(d.nameSrc) : 'N/A'}</span></div>`;

    // Affiliation + ROR
    html += row(`Affiliation: ${d.aff ? escapeHtml(d.aff) + src(d.affSrc) : 'N/A'}`);
    html += row('ROR: ' + (d.ror
      ? `<a href="https://ror.org/${encodeURIComponent(d.ror)}" target="_blank" rel="noopener" style="color: #005a8c; font-family: monospace;">${escapeHtml(d.ror)}</a>`
      : 'not available'));

    // OpenAlex figures - same three as the author rows on the DOI card, plus works and cites
    html += row(
      `<span title="h of this author's papers have at least h citations each (OpenAlex).">h-index: ${na(d.hIndex, v => v.toLocaleString())}</span>`
      + `${sep}<span title="Number of this author's papers with at least 10 citations (OpenAlex).">i10-index: ${na(d.i10Index, v => v.toLocaleString())}</span>`
      + `${sep}<span title="Average citations per paper for this author's papers from the previous two years (OpenAlex).">2yr cites: ${na(d.twoYr, v => v.toFixed(2))}</span>`
      + src('OpenAlex via ORCID'));
    html += row(
      `<span title="Everything OpenAlex lists for this author, including letters, editorials and preprints.">Works: ${na(d.works, v => v.toLocaleString())}</span>`
      + `${sep}<span title="All citations ever received by this author's works (OpenAlex).">Total cites: ${na(d.cites, v => v.toLocaleString())}</span>`
      + src('OpenAlex via ORCID'));

    // Retracted papers (OpenAlex, by ORCID)
    {
      const tip = "Number of this author's papers that have been retracted, from OpenAlex. Retraction notices themselves are not counted.";
      let val;
      if (d.retracted === null) val = '- (OpenAlex unavailable)';
      else if (d.retracted > 0) {
        const url = `https://openalex.org/works?filter=authorships.author.orcid:${encodeURIComponent(d.orcid)},is_retracted:true,type:!retraction`;
        val = `<a href="${url}" target="_blank" rel="noopener" title="${escapeHtml(tip)}" style="color: #cc0000; font-weight: bold;">${d.retracted}</a>`;
      } else val = '0';
      html += row(`<span title="${escapeHtml(tip)}">Retracted papers:</span> ${val}` + src('OpenAlex via ORCID'));
    }

    // Official ORCID record, then the same author searches the DOI card offers
    {
      const profile = `https://orcid.org/${d.orcid}`;
      html += row(`ORCID record: ${link(profile, profile)}`);
      html += row(`${link(`https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(d.orcid)}[auid]`, 'PubMed')} | ${link(`https://openalex.org/authors/orcid:${d.orcid}`, 'OpenAlex')}`);
    }

    html += `<div style="color: #999; font-size: 12px; margin-top: 10px;">Sources: ORCID, OpenAlex. Author-level data only &mdash; enter a DOI or PMID for an article.</div>`;
    return html;
  }

  // Look up one ORCID and put its card at the top of #results.
  // Throws only if there is nowhere to render; an ORCID nobody knows gets a message card.
  async function handleORCIDLookup(orcid) {
    const resultsDiv = document.getElementById('results');
    if (!resultsDiv) throw new Error('No #results container found');
    orcid = String(orcid).trim().toUpperCase();

    const d = await fetchAuthor(orcid);
    const cardId = `orcid-card-${orcid}`;
    const old = document.getElementById(cardId);
    if (old) old.remove();

    if (!d) {
      const profile = `<a href="https://orcid.org/${escapeHtml(orcid)}" target="_blank" rel="noopener" style="color:#005a8c;">orcid.org</a>`;
      resultsDiv.insertAdjacentHTML('afterbegin',
        `<div id="${cardId}" class="lookup-error-card" style="background:white; padding:25px; border:1.5px solid #d8d5cc; margin-bottom:16px; color:#333;">No author data found for ORCID ${escapeHtml(orcid)} in ORCID or OpenAlex. Try ${profile}.</div>`);
      return false;
    }
    resultsDiv.insertAdjacentHTML('afterbegin',
      `<div id="${cardId}" style="background:white; padding:25px; border:1.5px solid #d8d5cc; margin-bottom:16px;">${buildHtml(d)}</div>`);
    return true;
  }

  window.handleORCIDLookup = handleORCIDLookup;
})();
