// helpContent.js - Help text and styles for Awesome DOI-Ref-Lookup
// Ver 1.7 Dec-2026

const DOIHelp = {

  version: '1.7 — Dec 2026',

  helpItems: [
    // =====================
    // GETTING STARTED
    // =====================
    {
      section: 'Getting Started',
      label: 'What is this tool?',
      description: 'Awesome DOI-Ref-Lookup retrieves metadata, metrics, author information, and external links for DOIs, ISBNs, and more. It queries over a dozen data sources in real time and presents a consolidated summary. Unrecognized input is sent to CrossRef as a general search; prefix with <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">worldcat</code> or <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">book</code> to search WorldCat instead. All feedback is appreciated — <a class="obf-email" data-user="tomlaheyh" data-domain="gmail.com" href="#" style="color:#005a8c;">email me</a>.',
      ref: 'https://www.doi.org/'
    },
    {
      label: 'Quick demo — type "example"',
      description: 'You do not need a DOI to try this. Type <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">example</code> (or <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">sample</code>, <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">demo</code>, <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">try</code>) and press Enter to run a live lookup on a real article. Type <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;color:#cc0000;">tryretraction</code> (or <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;color:#cc0000;">try retraction</code> / <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;color:#cc0000;">tryretracted</code>) to load a known retracted paper and see how a retraction is flagged. These are real lookups, not screenshots — every panel behaves exactly as it would for your own DOI. Before your first lookup the page also offers four clickable examples under the input box: an article, a retracted paper, a journal and a text search.',
      ref: null
    },
    {
      label: 'Entering DOIs',
      description: 'Enter a DOI in standard format (e.g. <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">10.1038/s41586-025-09227-0</code>) or as a full URL — prefixes like <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">doi:</code> and <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">https://doi.org/</code> are stripped automatically. Retraction and correction status is checked automatically across multiple sources including Retraction Watch and PubMed — try <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;color:red;">10.1016/S0140-6736(97)11096-0</code> for an example.',
      ref: null
    },
    {
      label: 'Batch lookup (up to 15 DOIs or PMIDs)',
      description: 'Separate multiple DOIs or PMIDs with commas or new lines — the two can be mixed. Duplicates are removed automatically. Entries that are not a DOI or PMID are skipped, and anything beyond 15 is not looked up; the status line tells you what was left out. Each DOI is looked up sequentially, and errors on one DOI will not stop the rest. New DOIs are added to existing results — the newest appears at the top.',
      ref: null
    },
    {
      label: 'ORCID → author card · ISSN → journal card · PMID → full lookup',
      description: `Three identifier types besides a DOI are recognised on input, and each gets a result card of its own:

<strong>ORCID</strong> (e.g. <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">0000-0002-1825-0097</code>, or the full orcid.org URL) → an author card: name and current affiliation from the researcher's own ORCID record, the institution's ROR, h-index, i10-index, 2yr cites, works and total cites from OpenAlex, the number of retracted papers, and links to the ORCID record, PubMed and OpenAlex.
<strong>ISSN</strong> (e.g. <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">0140-6736</code>) → a journal card: every journal-level row of the article card (publisher and country, SJR and categories, DOAJ and publish fee, the OpenAlex journal figures and by-year chart, PubMed and MEDLINE share, and all of the journal's ISSNs tagged print or electronic), plus the journal homepage and the official ISSN Portal link.

<strong>PMID</strong> (plain digits, e.g. <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">40670798</code>) is converted to the article's DOI through PubMed and gets a full result card, alone or in a batch. If PubMed holds no DOI for it, the status line says so and links to the PubMed record.

Prefixes such as <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">ORCID:</code>, <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">ISSN:</code> and <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">PMID:</code> are stripped automatically.

Journal and author cards sit outside the DOI group: they are not in the CSV export or the shareable URL, Clear list leaves them in place, and each closes with its own ×. If a source does not answer, its rows read N/A and the rest of the card still appears. An ISSN or ORCID that no source recognises gets a short message with a link to the ISSN Portal or orcid.org.`,
      ref: null
    },
    {
      label: 'ISBN → WorldCat',
      description: 'Enter an ISBN-10 or ISBN-13 (with or without hyphens) to open the book\'s page on WorldCat. Prefixes like <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">ISBN:</code> or <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">ISBN-13:</code> are stripped automatically.',
      ref: 'https://search.worldcat.org/'
    },
    {
      label: 'Text search → CrossRef',
      description: 'Any input that doesn\'t match a DOI, ISSN, ISBN, ORCID, or PMID pattern is sent as a search to CrossRef. Results are shown inline — click any result to run a full DOI lookup. For example, <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">Detecting structural heart disease</code> will search CrossRef and display matching articles.',
      ref: 'https://www.crossref.org/'
    },
    {
      label: 'WorldCat search (book / worldcat prefix)',
      description: 'Prefix your search with <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">worldcat</code> or <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">book</code> to search WorldCat instead of CrossRef. The prefix can be followed by a colon, semicolon, slash, or just a space — for example <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">worldcat Brief History of Time</code>, <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">worldcat: Brief History of Time</code>, or <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">book; Brief History of Time</code> all work. WorldCat opens in a new tab. Note: rapid repeated searches may trigger WorldCat\'s rate limiting — if this happens, wait a moment and try again.',
      ref: 'https://search.worldcat.org/'
    },
    {
      label: 'Shareable URLs',
      description: `After a lookup, the browser URL updates to include a <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">?doi=</code> query parameter. You can copy and share this URL — anyone opening it will automatically run the same lookup. Comma-separated DOIs are supported in the URL as well.

Two further parameters can be added by hand:

<strong>&connections=1</strong> — opens the Connections graph automatically for the first DOI listed, so the link lands directly on the chart.
<strong>&nocache</strong> — forces a fresh load of the tool's own scripts, bypassing the browser cache. Useful after an update.`,
      ref: null
    },
    {
      label: 'Caching (session only)',
      description: `Lookups are cached for the life of the browser tab, using sessionStorage. Revisiting a DOI you have already looked up in this tab is nearly instant and logs <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">[Session Cache] HIT</code> to the console.

Nothing persists once the tab is closed. There is no expiry to wait out and nothing to clear — close the tab, or open the page in a new one, and every lookup starts fresh.

Three separate caches work this way: article results, retraction-status checks, and Connections graph data. The SJR table is held in memory only and reloads on every page refresh.

The <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">&nocache</code> URL parameter is unrelated to lookup results — it forces a fresh load of the tool's own JavaScript files.`,
      ref: null
    },
    {
      label: 'Page controls',
      description: `The row beneath the input box holds:

<strong>?</strong> — this help panel. Close it with the ×, the Escape key, or by clicking anywhere outside it.
<strong>Export CSV</strong> — appears once you have results (see CSV Export below).
<strong>Clear list</strong> — removes every result card except the newest one at the top, and clears any error cards. It does not clear the whole page; to start completely fresh, reload without a <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">?doi=</code> parameter.
<strong>Advanced Retraction Search</strong> — opens the Retraction Watch Database. When a result on the page is retracted, it opens the record for that paper, found by its title (the newest retracted result if there are several); the record gives the reason for the retraction. Otherwise it opens the blank search form, for searching retractions by author, journal, subject or reason.`,
      ref: 'https://retractiondatabase.org/RetractionSearch.aspx'
    },
    {
      label: 'Retraction alerts (batch)',
      description: 'When any DOI currently on the page is retracted (flagged by CrossRef, PubMed or OpenAlex) or carries an Expression of Concern, a warning line appears near the top of the page listing that DOI and its status — <span style="color:#cc0000;font-weight:bold;">red</span> for retracted, <span style="color:#e07000;font-weight:bold;">orange</span> for Expression of Concern. This is deliberately placed above the result cards so that in a batch of fifteen you see the problem immediately, without scrolling through every card. The list updates as you add or remove DOIs.',
      ref: null
    },
    {
      label: 'Chrome extension',
      description: 'A companion Chrome extension, <a href="https://chromewebstore.google.com/detail/easy-cite-retractions-cit/eeefkdjjcilinphodokjljocffkkgkfa?utm_source=ext_app_menu" target="_blank" style="color:#005a8c;">Easy Cite</a>, adds a small "Ref" button next to DOIs it finds on any web page — journal tables of contents, PubMed results, reference lists. The button turns red when the article is retracted; clicking it gives a citation in five styles or opens that DOI here. Scanning can be switched on and off. A second extension, PubMed Citation Bar, works inside PubMed: it adds citation counts, Altmetric and journal scores to search results and can rank up to 1,000 results by a score you define, showing only the top ones. The links to install both sit at the right-hand end of the button row.',
      ref: 'https://chromewebstore.google.com/detail/easy-cite-retractions-cit/eeefkdjjcilinphodokjljocffkkgkfa'
    },
    // =====================
    // SUMMARY SECTION
    // =====================
    {
      section: 'Summary Card',
      label: 'DOI + Free PDF link + Cite',
      description: 'The DOI is shown at the top with a link to <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">doi.org</code>. If a free full-text version is available (from PMC via PubMed, or from Unpaywall), a green "Free PDF" or "Free Manuscript" link appears next to it. A "Cite this paper" link opens a citation formatting modal (see the Cite section below).',
      ref: 'https://unpaywall.org/'
    },
    {
      label: 'Text version',
      description: 'Click <strong>[Text version]</strong> next to the Summary heading to read the card\'s main measures as one or two plain-language paragraphs, in a box over the page. It is meant for readers who do not know every measure. Warnings come first (retraction, expression of concern, correction, preprint), then the journal and its SJR quartile, citations, FWCI and RCR, then free access, PubMed indexing, funders, and the first and last authors. The text is written by fixed rules from the figures already on the card, not by AI, so the same paper always gives the same text. Measures with no data are left out, not guessed, and small grey tags show where each figure comes from. Close it with the Close button, the Escape key, or by clicking outside the box.',
      ref: null
    },
    {
      label: 'Title + Abstract',
      description: 'The article title is shown in bold. If the article has been retracted, "RETRACTED:" is prepended in red. A truncated abstract is shown below (from PubMed when available, otherwise from CrossRef). Click "full abstract" to see the complete text in a popup. Clicking full abstract (or full text, when the abstract is short or missing) also opens a section saying whether a free full text exists. For articles in PubMed Central the text itself follows (from Europe PMC or PMC, which can take a few seconds); otherwise it links to the best free copy Unpaywall found, or says none was found.',
      ref: null
    },
    {
      label: 'Retractions / Updates',
      description: `Shows retraction and correction status from three sources:

<strong>CrossRef:</strong> Uses the <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">update-to</code> and <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">updated-by</code> fields. Detects: retraction, partial retraction, correction (including errata and corrigenda), expression of concern, withdrawal and removal. Reinstatement is checked too, though Crossref currently records none. Sources include publishers and Retraction Watch.

<strong>PubMed:</strong> Uses eSummary references (Erratum in, Retraction in, Retraction of, Expression of concern in, Corrected and republished in/from) and publication types (Retracted Publication, Published Erratum, Retraction Notice; called Retraction of Publication before 2026). A paper that was retracted and then republished shows Retracted and republished in PMID:…, and the new version shows Corrected and republished from PMID:….

<strong>OpenAlex:</strong> Uses its single retracted yes/no flag for the article. OpenAlex takes its retraction data from Retraction Watch, as CrossRef does, so those two usually agree; PubMed is the independent check.

<strong>The rule:</strong> an article counts as retracted when any one of the three sources says so. For CrossRef, a withdrawal or removal counts the same as a retraction; the Retractions / Updates line still names which one. That one answer drives the red RETRACTED title prefix, the quality badge, the alert under the input box, the Text version and the CSV. A retraction notice is not a retracted paper: a record that is itself a notice is labelled Retraction Notice and is not counted. An expression of concern works the same way with two sources: it is shown when CrossRef or PubMed records one (OpenAlex has no such flag), and a retraction of the same paper takes its place.

Retractions and Expressions of Concern override the quality badge. When a date is available from CrossRef, it is shown alongside the status (e.g. "Retracted (Oct 29, 2018)"). "None" means the source was checked and nothing was found; "N/A" means the source was not available (e.g. the DOI is not registered with CrossRef, the article is not in PubMed, or OpenAlex did not answer). OpenAlex reads "Not retracted" rather than "None", because it only reports retractions and knows nothing about corrections or expressions of concern. Each source is named on the line, and several findings from one source are separated by commas.`,
      ref: 'https://www.crossref.org/blog/linking-corrections-and-retractions/'
    },
    {
      label: 'Cited problems',
      description: `<strong>What it checks:</strong> this paper's references, against a monthly list of about 98,000 retracted, withdrawn or removed papers and about 6,000 expressions of concern, built from the Retraction Watch database (curated), PubMed, Crossref publisher notices and OpenAlex. The references come from the lists the page already fetches: Crossref (by DOI), OpenAlex (by OpenAlex ID) and PubMed/iCite (by PMID). A reference found in more than one list is counted once, and no extra lookups are made.

<strong>The 1-year rule:</strong> authors cannot be expected to know of a retraction that happened while their paper was being written or reviewed. So each retraction date is compared with this paper's earliest known date (the earliest of its received, accepted and published dates; the OpenAlex publication date if there is no other). ⚠ marks a reference retracted more than 1 year before that date. A retraction after, or within 1 year before, is shown in grey as "retracted after or within 1 yr of this paper". Some retraction dates are only an upper bound ("not later than", from when a publisher or PubMed last updated the record): these get ⚠ only if even that date is more than a year earlier, and otherwise show as "date uncertain", as do retractions with no date. A year-only or month-only date is read as its last day, so it never makes a retraction look earlier than it was. "Retracted" also covers withdrawn, removed and retracted-and-republished; the details name the exact type. Expressions of concern are counted separately and never get ⚠, and so are partial retractions (the rest of the paper stands) and papers Retraction Watch lists as retracted and later reinstated.

<strong>Other results:</strong> the line always shows one. "None of N checked references are retracted or under concern" is a clean result. "No references found in Crossref, OpenAlex or PubMed" means no source had a reference list for this paper, so nothing could be checked; it is not a clean result. "References found, but none has a DOI, PMID or OpenAlex ID to check" means the same. "Not applicable: this is a retraction notice": a notice cites the paper it retracts by design. "Could not load the retraction list": try again later. "Checked X of Y" is how many references had an ID to look up, out of the longest reference list.

<strong>Details:</strong> click details for one row per reference: the type and the reason for the retraction (for example paper mill, data or image problems, or honest error), a link, the retraction date, how many years before or after this paper, the sources, and a link to the retraction notice. Where there is no notice to link, the row says how the retraction is known instead: marked on the article itself, notice cited in PubMed with no record, "WITHDRAWN" in the PubMed title, or flagged only with no notice found (the weakest evidence, worth checking). The line records only that a reference was cited, not how it was used: a review may cite a retracted study in order to exclude it, and whether a retracted study feeds the paper's results needs the full text. It does not change the quality badge or the RETRACTED label. The retraction list is rebuilt monthly; its date is shown under the details.`,
      ref: null
    },
    {
      label: 'Quality badge',
      description: `Quality is determined by the journal's SJR (SCImago Journal Rank) score:

<strong>High Quality</strong> (green) — SJR ≥ 3
<strong>Good Quality</strong> (yellow) — SJR ≥ 0.8
<strong>Low Quality</strong> (grey) — SJR < 0.8
<strong>Quality Unknown</strong> — no SJR data available

This is overridden by <span style="color:#cc0000;font-weight:bold;">Retracted</span> or <span style="color:#e07000;font-weight:bold;">Expression of Concern</span> when applicable.

The Retracted badge names the sources that flagged it, for example Retracted (Crossref, PubMed) or Retracted (OpenAlex only), so a single-source flag is easy to spot. The Expression of Concern badge does the same, for example Expression of Concern (PubMed only). The Retractions / Updates line shows what each source said.

Note: SJR measures journal-level visibility, not individual article quality. It is one signal among many.`,
      ref: 'https://www.scimagojr.com/aboutus.php'
    },
    // =====================
    // CITATIONS & METRICS
    // =====================
    {
      section: 'Citations & Metrics',
      label: 'Citations — CrossRef, OpenAlex, OpenAlex-FWCI, Semantic Scholar, iCite',
      description: `Citation counts are shown from up to four sources. Counts may differ because each source has a different corpus and update cadence:

<strong>CrossRef:</strong> Publisher-deposited citation links. Broadest coverage.
<strong>OpenAlex:</strong> Open bibliometric database built from multiple sources including CrossRef and MAG.
<strong>OpenAlex-FWCI:</strong> Field-Weighted Citation Impact — the ratio of citations received to citations expected for the publication year, document type, and subfield. An FWCI of 1.0 means average for its field; above 1.0 means more cited than expected. Not reported for papers under 1 year old, shown as "&lt;1 Year" (too few citations for a meaningful comparison). After the number, a tag shows where the paper ranks against those same papers: Top 1%, Top 10% or Not top 10%.
<strong>Semantic Scholar:</strong> AI-powered academic search. Also reports "influential citations" — citations where the citing paper meaningfully builds on this work, detected via machine learning.
<strong>iCite:</strong> NIH's citation analysis tool. Only available for articles with a PubMed ID (PMID). When clinical trials or guidelines cite the article, their number follows in brackets, for example "(8 clin)".

Click the small bar-chart icon (▊▊▊) at the beginning of the citations line to see a "Citations by Year" chart (from OpenAlex). Resting the pointer on the icon for about a second opens the same chart without clicking; it then stays put until you close it with the ×, click elsewhere, or open another chart. Only one chart is open at a time. The chart shows the last 10 years of data; for older articles, earlier citations are noted separately. The icon is greyed out when there are no citations. Below the chart, a "View citing articles" link opens OpenAlex filtered to the last two years of citing works — you can adjust the year range and other filters directly on OpenAlex.`,
      ref: 'https://icite.od.nih.gov/'
    },
    {
      label: 'RCR = Relative Citation Ratio',
      description: 'From NIH iCite. Defined as "the citations per year of each paper, normalized to citations per year received by NIH-funded papers in the same field and year." An RCR of 1.0 means average for its field. Only available for PubMed-indexed articles. Displays "N/A" otherwise.',
      ref: 'https://support.icite.nih.gov/hc/en-us/articles/9062490125083-Metrics'
    },
    {
      label: 'Grants / Funders',
      description: 'Funding information is shown from PubMed (preferred), CrossRef (fallback), or OpenAlex (second fallback). CrossRef funder data comes from the Open Funder Registry — funder names link to their registry DOI when available. Grants are grouped by agency and deduplicated. Grant IDs are shown in monospace. The source is labelled in parentheses (e.g. "PubMed", "CrossRef", "OpenAlex"). If the article is in PubMed but no grants are reported, "None reported" is shown explicitly so you know it was checked.',
      ref: null
    },
    {
      label: 'OpenAIRE — Popularity, Influence, Impulse',
      description: `OpenAIRE BIP (Bibliometric Impact Profile) metrics rank articles relative to their field:

<strong>Popularity:</strong> Recent attention / citation momentum (Top 1%, 10%, 25%, 50%, or Bottom 50%)
<strong>Influence:</strong> Overall citation-based prestige
<strong>Impulse:</strong> Early citation rate (how fast it gained attention)

These are percentile-based classes, not raw counts.`,
      ref: 'https://graph.openaire.eu/docs/data-model/pids/bipfinder'
    },
    // =====================
    // JOURNAL-LEVEL DATA
    // =====================
    {
      section: 'Journal-Level Data',
      label: 'SJR = SCImago Journal Rank',
      description: 'A widely respected, free journal ranking. SJR measures journal visibility using an algorithm similar to Google\'s PageRank™, analyzing citation networks across Scopus-indexed journals. The score is looked up from a bundled CSV file matched by ISSN. The link goes to the journal\'s SCImago charts page. New rankings are published once a year (usually in April). After the score the page shows the journal\'s best standing across its subject categories, for example "top 25%" (SCImago calls this quartile Q1). The Categories line below lists each category.',
      ref: 'https://www.scimagojr.com/aboutus.php'
    },
    {
      label: 'Categories (SJR subject categories)',
      description: `The subject categories SCImago files the journal under. Each is followed by where the journal stands among the journals in that category by SJR score.

<strong>top 25%:</strong> The best quarter of the category (SCImago quartile Q1).
<strong>25–50% and 50–75%:</strong> The second and third quarters (Q2 and Q3).
<strong>bottom 25%:</strong> The lowest quarter (Q4).
<strong>(none):</strong> SCImago lists the category but gives no standing for it.

The standing is relative to each category, so one journal can be in the top 25% of one category and lower in another with the same SJR score. Categories are listed best standing first, then alphabetically. The order does not show which subject is the main one for the journal.

The first three are shown. When there are more, click "+N more", or rest the pointer on it for about a second, to open the full list. N/A means the journal is not in the SCImago file. This describes the journal, not this article.`,
      ref: 'https://www.scimagojr.com/aboutus.php'
    },
    {
      label: 'DOAJ = Directory of Open Access Journals',
      description: 'Indicates whether the journal is listed in DOAJ, a curated index of reputable open access journals. When found, also shows the licence type (e.g. CC BY). The fee is covered under "Publish fee" below. "No" means the journal was looked up but not found in DOAJ.',
      ref: 'https://doaj.org/'
    },
    {
      label: 'Publish fee',
      description: `What the journal charges an author to publish an article. The wording after the amount says what kind of fee it is.

<strong>$2,390 (required):</strong> Every article in the journal is open access, so every author is charged this fee.
<strong>none (subscription) or $12,690 (open access):</strong> The journal offers two routes. An article can be published behind the paywall with no open-access charge, or made free for everyone to read for the fee shown.
<strong>none (open access):</strong> An open-access journal that charges authors nothing.
<strong>N/A:</strong> No fee is listed. That is not the same as free.

"None" means there is no open-access charge on that route. It is not a promise of $0: some journals also bill page, colour or submission charges, and those are not in any source this page uses.

For a journal in DOAJ the figure comes from DOAJ; otherwise it comes from OpenAlex. It is shown in US dollars unless the fee is only listed in another currency. Rest the pointer on the figure to see the source. This is the journal's list price, not what was paid for this article.`,
      ref: 'https://openalex.org/'
    },
    {
      label: 'DOI days to publish',
      description: `How long this article took from arriving at the journal to being published. It is a figure for this one article (this DOI), not an average for the journal, and a single article can be much faster or slower than the journal's norm.

The line shows the total and its two parts, for example "26 (review 14, production 12)", followed by the dates used.
<strong>Total:</strong> Days from received to published.
<strong>Review:</strong> Days from received to accepted.
<strong>Production:</strong> Days from accepted to published.

<strong>Where the dates come from:</strong> All the dates for one article come from a single source and are never mixed. For an article in PubMed, PubMed's dates are used: the received and accepted dates the publisher sent, and PubMed's ahead-of-print or electronic publication date. If PubMed has no received or accepted date for the article and Crossref does, all the dates are taken from Crossref instead. For an article that is not in PubMed, Crossref's dates are used. Rest the pointer on the figure to see the source.

<strong>Online or Print:</strong> The last date is labelled "Online" when it is the date the article first appeared online. It is labelled "Print" when only the journal issue date was available. An issue date can be later than the day the article went online, so a figure ending in "Print" may overstate the time.

<strong>N/A:</strong> Many publishers do not release received or accepted dates, and the parts that need a missing date show N/A. A date is used only when it has a full day, month and year. If the dates are out of order, the affected parts show N/A and are never guessed.`,
      ref: 'https://www.crossref.org/'
    },
    {
      label: 'Journal h-index, 2yr mean cites and First year',
      description: `Three figures about the journal, from OpenAlex.

<strong>Journal h-index:</strong> The largest number h such that h of the journal's articles have at least h citations each. A journal with an h-index of 200 has 200 articles cited at least 200 times.
<strong>2yr mean cites:</strong> Average citations per article for the journal's articles from the previous two years. It is an open counterpart to the Journal Impact Factor, but the two are calculated from different data and will not match.
<strong>First year:</strong> The first year the journal published, as recorded by OpenAlex.

A missing value shows N/A, never zero. These figures describe the journal, not this article.`,
      ref: 'https://openalex.org/'
    },
    {
      label: 'Journal works, Total cites and the by-year chart',
      description: `Two all-time totals for the journal, from OpenAlex.

<strong>Journal works:</strong> Everything OpenAlex lists for the journal since it began, including letters, editorials and corrections, so it runs higher than a count of research articles.
<strong>Total cites:</strong> All citations ever received by those works.

Click the small bar-chart icon (▊▊▊) after the totals, or rest the pointer on it for about a second, to open a "Journal by Year" panel with two charts: works published per year and citations received per year, for the last 10 full years. The current year is added as a paler bar marked "so far", because the year is not finished. Large numbers above the bars are shortened (592k, 1.2M); rest the pointer on a bar for the exact figure. A year with no data shows n/a, never zero. The icon is greyed out when OpenAlex has no by-year data. These figures describe the journal, not this article.`,
      ref: 'https://openalex.org/'
    },
    {
      label: 'PubMed and MEDLINE share (journal)',
      description: `<strong>PubMed:</strong> Whether PubMed lists articles from this journal. It can say Yes even when this particular article is not in PubMed.
<strong>MEDLINE:</strong> The share of the journal's articles added to PubMed this year that have been indexed in MEDLINE, with the counts behind it, for example "21% (768 of 3,679, Jan–Oct 2026)".

The period runs from 1 January to the end of the last finished month, counted by the date each record was created in PubMed. A month is treated as finished three days after it ends, because PubMed takes a day or two to process new records. Until the new year has a finished month, the full previous year is shown.

MEDLINE indexing happens some time after an article enters PubMed, so the share reads low for recent months and rises over time. A low figure for the current year does not by itself mean the journal is poorly indexed.

"N/A" means the journal is not in PubMed, or added nothing in the period. "Unknown" means the PubMed check did not complete. These figures describe the journal, not this article.`,
      ref: 'https://www.nlm.nih.gov/medline/medline_overview.html'
    },
    {
      label: 'ISSN links',
      description: `A journal usually has more than one ISSN — typically one for the print edition and one for the electronic edition — and different sources report different ones. The tool collects every ISSN it can find for the article, from the Registration Agency record and from PubMed (both its ISSN and ESSN fields), removes duplicates, and labels each one <strong>print</strong> or <strong>electronic</strong> where the source says so. Each is linked to its ISSN Portal record, which holds the authoritative journal identity: publisher, country, and linked ISSNs.

That collected set is then used as the key for the journal-level lookups further down the card. SJR, DOAJ and the publisher-country lookup are each tried against every ISSN in turn rather than just the first, because a journal's SJR row may be filed under its print ISSN while CrossRef reports only the electronic one. This is why journal metrics resolve for articles where a single-ISSN match would come back empty.`,
      ref: 'https://portal.issn.org/'
    },
    // =====================
    // PUBMED
    // =====================
    {
      section: 'PubMed Data',
      label: 'PubMed: Yes / No',
      description: 'Shows whether the article was found in PubMed (searched by DOI). Many biomedical articles are in PubMed; datasets, software, and non-biomedical articles typically are not.',
      ref: 'https://pubmed.ncbi.nlm.nih.gov/'
    },
    {
      label: 'Medline',
      description: 'Indicates whether the article has been indexed for MEDLINE, the NLM\'s premier bibliographic database. MEDLINE indexing means the article has been reviewed and assigned MeSH terms by NLM indexers. Not all PubMed articles are MEDLINE-indexed.',
      ref: 'https://www.nlm.nih.gov/medline/medline_overview.html'
    },
    {
      label: 'Preprint',
      description: 'Detected via PubMed\'s pubstatus field, publication types, and journal name matching against known preprint servers (bioRxiv, medRxiv, Research Square, SSRN, arXiv). Preprints have not undergone formal peer review.',
      ref: 'https://pmc.ncbi.nlm.nih.gov/about/nihpreprints/'
    },
    {
      label: 'PMC (PubMed Central)',
      description: 'If the article is available in PMC, a free full-text link is provided. PMC is the NIH\'s free full-text archive. This is checked via PubMed eSummary article IDs and takes priority over Unpaywall for the "Free PDF" link.',
      ref: 'https://www.ncbi.nlm.nih.gov/pmc/'
    },
    // =====================
    // AUTHORS
    // =====================
    {
      section: 'Authors',
      label: 'First and last authors',
      description: `In academic convention, first author typically led the work, last author typically supervised. This convention is widely followed across disciplines, though the majority of users — including many librarians — may not be aware of it. Articles often have many authors, but the first and last positions carry the most significance.

Author information is merged from up to three sources: the Registration Agency (CrossRef, DataCite, etc.), PubMed, and OpenAlex. The tool picks the source with the most ORCID coverage — RA wins ties. When the chosen source lacks ORCIDs but OpenAlex has them, the OpenAlex ORCIDs are used as a fallback.

An ORCID comparison table is shown at the bottom of the summary, displaying author names and ORCIDs from all three sources for transparency.`,
      ref: 'https://orcid.org/'
    },
    {
      label: 'Author ROR (institution ID)',
      description: `Each author block has a ROR line: the Research Organization Registry ID of the author's institution, linked to ror.org, followed by the institution name as the source gives it.

The ROR is taken from the Registration Agency record (CrossRef or DataCite) when the publisher deposited one, otherwise from OpenAlex. No name matching is done, so when neither source has an ID the line reads "not available". When an author lists several institutions, every one with a ROR is shown, separated by commas. They all come from the first source that has any, so one institution is not listed twice under different names. In the CSV export, several RORs are separated by semicolons.

The ROR line is always shown, even when empty, so the field is easy to find.`,
      ref: 'https://ror.org/'
    },
    {
      label: 'Author metrics (from OpenAlex)',
      description: `When an ORCID is available, author-level metrics are fetched from OpenAlex:

<strong>h-index:</strong> Minimum number of citations across papers. Example: 12 papers all with ≥12 citations = h-index of 12.
<strong>i10-index:</strong> Number of papers with ≥10 citations.
<strong>2yr citation rate:</strong> Average citations per paper over 2 years.

Different sources (Google Scholar, Scopus, Web of Science) calculate these metrics slightly differently due to varying citation databases.`,
      ref: 'https://en.wikipedia.org/wiki/Author-level_metrics'
    },
    // =====================
    // EXTERNAL LINKS
    // =====================
    {
      section: 'External Links & Discovery',
      label: 'Altmetric',
      description: 'Links to the Altmetric details page for the DOI. The Altmetric Attention Score measures online attention including social media, news, policy documents, and blog mentions.',
      ref: 'https://help.altmetric.com/en/articles/9800513'
    },
    {
      label: 'Connected Papers',
      description: 'Links to the Connected Papers graph for the DOI. Connected Papers draws a visual map of papers related to this one, based on the citations and references they share, which helps find similar work that does not cite it directly.',
      ref: 'https://www.connectedpapers.com/about'
    },
    {
      label: 'CORE',
      description: 'CORE aggregates open access research outputs from repositories and journals worldwide. The link searches for the DOI in CORE\'s index.',
      ref: 'https://core.ac.uk/about'
    },
    {
      label: 'Dimensions',
      description: 'Dimensions is a research analytics platform. The link searches for the DOI. Note: a free account is required to access Dimensions.',
      ref: 'https://www.dimensions.ai/'
    },
    {
      label: 'Google Scholar',
      description: 'Links to a Google Scholar search for the DOI. Google Scholar provides its own citation counts and related articles.',
      ref: 'https://scholar.google.com/intl/en/scholar/about.html'
    },
    {
      label: 'Lens.org',
      description: 'Links to the Lens.org record for the DOI. Lens.org is a free scholarly and patent search; its record shows the full author and affiliation list, citing works and citing patents.',
      ref: 'https://about.lens.org/'
    },
    {
      label: 'OpenCitations',
      description: 'Links to the OpenCitations list of papers that cite this DOI. OpenCitations publishes open citation links between papers and nothing else, free and without an account.',
      ref: 'https://opencitations.net/'
    },
    {
      label: 'PubPeer',
      description: 'Links to a PubPeer search for the DOI. PubPeer hosts public comments on published papers, often raised before any journal action. A comment thread is informal discussion, not a finding against the paper, and an empty result simply means nobody has commented.',
      ref: 'https://pubpeer.com/'
    },
    // =====================
    // CONNECTIONS GRAPH
    // =====================
    {
      section: 'Connections Graph',
      label: 'Opening the graph',
      description: 'Every result card carries a "View connections graph" button. It opens a panel in place, above the cards, showing that article at the center of a wheel of related papers drawn from OpenAlex. Close it with the × or the Escape key; your browser\'s Back button also closes it and returns you to the full card list without reloading anything. A link ending in <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">&connections=1</code> opens straight to the graph.',
      ref: 'https://openalex.org/'
    },
    {
      label: 'Three views — Inside, Outside, Mix',
      description: `The toggle at the top of the panel switches between three ways of looking at the same article:

<strong>Inside (refs)</strong> — up to 25 works this article cites. Arrows point outward, from the center to each node.
<strong>Outside (cited by)</strong> — up to 25 works that cite this article. Arrows point inward. This is the view you land on first.
<strong>Mix</strong> — 12 of each in one ring, so you can see what the article drew on and what it went on to influence side by side.

Inside answers "what is this built on"; Outside answers "what came of it". Mix is the fastest way to place a paper in its lineage.`,
      ref: null
    },
    {
      label: 'Reading the graph',
      description: `Nothing in the picture is decorative:

<strong>Bubble size</strong> — citation count. Bigger means more cited.
<strong>Bubble colour</strong> — journal quality tier, using the same SJR bands as the quality badge on the result card.
<strong>Arrow direction</strong> — inward arrows cite the center article; outward arrows are cited by it.
<strong>Blue spokes</strong> — that paper shares references with the center article. More shared references means a stronger visual link, so papers working from the same literature stand out from papers that merely happen to cite it.
<strong>Flags</strong> — retracted papers are marked in the graph itself, and open-access papers carry a free-to-read badge.

A legend beneath the wheel restates all of this. Click any bubble's "shared references" count to list the overlapping works by title and DOI.`,
      ref: null
    },
    {
      label: 'Node details and abstracts',
      description: 'Clicking a bubble fills the right-hand panel with that paper\'s title, journal, year, citation count, quality tier and links. The abstract is fetched through a cascade designed to show something immediately rather than spin: OpenAlex first (already in hand, so instant), then any copy already loaded on the page, then a live PubMed request, then CrossRef. If none of them has one, it says so plainly rather than leaving the space blank.',
      ref: null
    },
    {
      label: 'Favorites and filters',
      description: `Two controls narrow what you are looking at:

<strong>Free only</strong> — restricts the view to articles that are free to read. Useful when you want a reading list you can actually open today rather than a list of paywalls.
<strong>Show favorites only</strong> — hides everything you have not starred.

Click the heart on any node or list row to favorite it. Favorites are deliberately temporary: they exist to help you triage one graph in one sitting, and they are cleared when the panel closes. Export before you close if you want to keep them — the export marks which rows were favorited.`,
      ref: null
    },
    {
      label: 'Expanded Analysis (multi-level)',
      description: `The single wheel shows one step out from the center article. "Expanded Analysis" walks further, following the strongest picks outward through up to three levels and stopping at a budget of 50 unique papers, so the search stays bounded rather than snowballing. The report it produces has three parts:

<strong>Expansion tree</strong> — what was followed, and from where.
<strong>Ranked by citations</strong> — the neighborhood ordered by how heavily cited each paper is.
<strong>Foundational references</strong> — the most co-cited works across the whole neighborhood. These are the papers that many of the surrounding articles independently cite, which is a good proxy for the foundational literature of a topic, and they will often include work the center article never cited itself.

The foundational list is the reason to use this feature. Ranking by raw citations tells you what is famous; ranking by co-citation across a neighborhood tells you what that specific corner of the literature is actually built on. Results are drawn from a candidate pool of about 300 works and reported as a ranked list of up to 200. It makes many API calls, so it takes noticeably longer than the single wheel.`,
      ref: null
    },
    {
      label: 'Exporting and sharing from the graph',
      description: `The article list beneath the graph has its own exports, separate from the main CSV export on the results page:

<strong>Export CSV</strong> — every article in the current view, with its direction (referenced by the center article, or citing it), shared-reference count, favorite status, the center DOI, and a link back to this connections view.
<strong>Export RIS</strong> — the same set as a .ris file for Zotero, Mendeley, EndNote or RefWorks. This is the quickest route from "explore a topic" to "populate a reference library".
<strong>Copy link</strong> — a shareable URL that reopens this graph on this article.

Exports respect the filters, so "Free only" plus Export RIS gives you a reference list of papers you can read immediately.`,
      ref: null
    },
    {
      label: 'Make this the new center',
      description: 'Any node can become the center of its own wheel. Click "Make this center" on a detail card and the graph rebuilds around that paper, letting you walk through a literature one hop at a time. Your browser\'s Back button retraces the path. Favorites are not carried across, since they belong to the graph you were looking at.',
      ref: null
    },
    // =====================
    // REGISTRATION AGENCIES
    // =====================
    {
      section: 'Registration Agencies',
      label: 'What is a Registration Agency (RA)?',
      description: `Every DOI is registered with a specific Registration Agency. The tool auto-detects the RA and routes to the appropriate API:

<strong>CrossRef</strong> — journals and articles (~90% of research DOIs). Full API.
<strong>DataCite</strong> — datasets, software, grey literature (~8%). Full API.
<strong>JaLC</strong> — Japanese publications. Full API, bilingual (English/Japanese).
<strong>mEDRA</strong> — European publications. Full API, XML/ONIX format.
<strong>CNKI</strong> — Chinese publications. Paid API only, restricted outside mainland China.
<strong>ISTIC</strong> — Chinese publications via Wanfang Data. No public API.
<strong>KISTI</strong> — Korean publications. Very rare; most Korean journals use CrossRef.

CrossRef and DataCite together represent over 95% of all research DOIs.`,
      ref: 'https://www.doi.org/the-community/existing-registration-agencies/'
    },
    // =====================
    // DETAILS SECTION
    // =====================
    {
      section: 'Details Panel',
      label: 'Details (collapsed by default)',
      description: 'Click "Details" to expand the full metadata panel. This includes raw data from the International DOI Foundation (handle timestamps, resolves-to URL), full article details from the RA (title, journal, volume, issue, pages, type, language, abstract, copyright), and raw PubMed metadata (MeSH terms, keywords, databanks, conflict of interest statements).',
      ref: null
    },
    {
      label: 'Links section (in Details)',
      description: `The "Links" section shows every external service checked, with Web and Data (API) links for each. Services are grouped into:

<strong>DOI Resolution:</strong> doi.org, CrossRef, DataCite, JaLC, mEDRA, plus other RAs without APIs.
<strong>Article Metrics:</strong> Semantic Scholar, OpenAlex, Unpaywall, Altmetric, DOAJ, CORE, OpenAIRE, Dimensions, PubMed, PMC, iCite, and Retraction Watch status.
<strong>Journal Metrics:</strong> ISSN Portal, DOAJ (journal-level), SJR, OpenAlex.
<strong>Author:</strong> OpenAlex and PubMed author searches (when ORCID is available).

Blue links are available; greyed-out links mean the service did not have data for this DOI.`,
      ref: null
    },
    // =====================
    // CSV EXPORT
    // =====================
    {
      section: 'CSV Export',
      label: 'Export CSV',
      description: `After looking up DOIs, click "Export CSV" to download a spreadsheet with one row per DOI. The button shows how many results are currently included. The file is named with the date, e.g. <code style="font-size:12px;background:#f0f0f0;padding:1px 5px;">ref-lookup-2026-07-31.csv</code>.

39 columns are written: DOI, title, journal, publisher, year, volume, issue, pages, type and ISSN; first and last author with their ORCIDs and ROR IDs; citation counts from CrossRef, OpenAlex, Semantic Scholar and iCite, plus FWCI, RCR and SJR; the FWCI Top % tag (Top 1%, Top 10% or Not top 10%); DOAJ and PubMed status; the free PDF URL; and funders, grant numbers and the grant source.

<strong>Note on the card checkbox:</strong> unticking the checkbox on a result card <em>removes</em> that card — it disappears from the page, from the export, and from the URL. It is not a reversible include/exclude toggle. To get a removed DOI back, look it up again.`,
      ref: null
    },
    // =====================
    // CITATIONS / CITE
    // =====================
    {
      section: 'Cite',
      label: 'Citation formatting',
      description: `Click "Cite" on the DOI line of any result card to open the citation modal. Five styles are available:

<strong>APA (7th edition)</strong> — psychology, social sciences, education, nursing.
<strong>MLA (9th edition)</strong> — humanities, literature, languages.
<strong>Chicago (18th edition)</strong> — history, arts, humanities.
<strong>AMA (11th edition)</strong> — medical journals, clinical research.
<strong>Vancouver / ICMJE</strong> — biomedical journals (NEJM, Lancet, BMJ, JAMA).

Each citation has a "Copy" button for one-click copying. Tick "My style" beside a style and it is listed first the next time you open the panel.`,
      ref: null
    },
    {
      // Same content as citation-notes.html (extension and site): change them together
      label: 'Citation notes (differences from Zotero, known limits)',
      description: `Where these citations differ from Zotero, on purpose:

<strong>Article numbers</strong> — many journals number articles instead of paging them (eBioMedicine 105834, PLOS e0120513). APA 7 writes "118, Article 105834"; MLA 9 leaves the number out; Chicago, AMA and Vancouver give the number where the pages would go. Zotero stores the number as a page, so its APA has no "Article" and its MLA shows "p. 105834".
<strong>Vancouver</strong> — six authors, then "et al." when there are more than six (NLM), and the DOI as "doi:10.…". Zotero can switch to its web-page form ("[Internet]", "[cited …]", "Available from:") when the item carries a URL.
Zotero's single 'quotes' come from its UK English setting; MLA and Chicago use double quotes.

Known limits:
<strong>Title case</strong> — APA, AMA and Vancouver want sentence case. A title the publisher sent in Title Case is converted using a list of common English words, so names, places and acronyms keep their capitals; a note above the citations names any capitals kept, to check by hand.
<strong>Headline case</strong> — MLA and Chicago capitalise each main word. MLA lower-cases prepositions of any length; Chicago 18 only those under five letters ("between Groups" in MLA, "Between Groups" in Chicago). Words that are only sometimes prepositions (after, before, since, until) keep their capital in both: lower-case them by hand for MLA. Names that start in lower case (p53, c-Myc) are left as written.
<strong>Editors and place</strong> — CrossRef rarely gives editors or a publisher's city for book chapters, so those parts are often missing. This site does not read editors yet.
<strong>No journal</strong> — a preprint, report, dataset or thesis is cited with its publisher and year. The record rarely names the repository (bioRxiv, Zenodo), so add it by hand where the style wants it.
<strong>Journal abbreviations</strong> — AMA and Vancouver use the record's short title. When the record has none they fall back to the full journal name.
<strong>Dates</strong> — the year is the earliest publication date; MLA and Chicago add the issue's month when it falls in the same year.
<strong>Page or article number</strong> — a lone number the DOI ends with is read as an article number (MDPI nu12020334 is Article 334), unless the DOI spells out volume, issue and page (Science 290.5500.2261 is page 2261).`,
      ref: 'citation-notes.html'
    },
    {
      label: 'RIS export (reference managers)',
      description: 'Click "Download RIS" in the Cite modal to save the reference as a .ris file. RIS can be imported directly into Zotero, Mendeley, EndNote, RefWorks, and other reference managers.',
      ref: null
    },
    {
      label: 'ZoteroBib',
      description: 'The "ZoteroBib" link in the Cite modal opens ZoteroBib — a free tool by the Zotero team that supports thousands of citation styles. It opens in a new tab with the DOI pre-filled.',
      ref: 'https://zbib.org/'
    },
    // =====================
    // DATA SOURCES
    // =====================
    {
      section: 'Data Sources & Privacy',
      label: 'Data sources',
      description: `This tool queries the following public APIs in real time — no data is stored on any server:

CrossRef, DataCite, JaLC, mEDRA (Registration Agency APIs)
PubMed / NCBI (eSearch, eSummary, eFetch)
iCite (NIH citation metrics)
OpenAlex (bibliometrics, FWCI, citation trends, author metrics, grants)
Semantic Scholar (citations, influential citations)
Unpaywall (open access detection)
DOAJ (open access journal directory)
CORE (open access aggregator)
OpenAIRE (European research metrics)
ISSN Portal (journal identity)
ORCID (author name and current affiliation, for the author card)
Retraction Watch (retraction notices, reached via CrossRef)
WorldCat (books, by ISBN or title search)
SJR (journal ranking, from a bundled CSV snapshot rather than a live API — it is refreshed when a new SCImago release is published)

All API calls are made directly from your browser. There is no backend server, no tracking, and no user data collection. Nothing you look up is transmitted to, logged by, or visible to this site — there is no server here to receive it.`,
      ref: 'https://github.com/tomlaheyh/ref-lookup'
    },
    {
      section: 'Other Pages',
      label: 'Supplementary reference pages',
      description: `The site menu links to a few standalone reference pages that sit alongside the lookup tool but are not part of it. They are working references — data snapshots and notes kept here for convenience — and are intentionally left out of search engines (noindexed), so they will not surface in Google results for the DOI tool.

<strong>Topic Search</strong>, <strong>Nutrition Reference</strong>, and the PubMed reports (<strong>Summary</strong>, <strong>Filters</strong>, <strong>MeSH Counts</strong>, <strong>Journal Ranking</strong>) each load their own data and behave independently of the DOI lookup. Nothing on these pages is needed to use the lookup, and — like the rest of the site — they carry no tracking.`,
      ref: null
    },
  ],

  // Generate HTML for help items
  generateHelpHTML() {
    let html = '';
    let currentSection = null;

    this.helpItems.forEach((item, index) => {
      // Section header
      if (item.section && item.section !== currentSection) {
        if (currentSection !== null) {
          html += '<hr style="border:none;border-top:2px solid #d8d5cc;margin:18px 0;">';
        }
        currentSection = item.section;
        html += `<div style="font-family:'IBM Plex Mono',monospace;font-size:13px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase;color:#005a8c;margin:16px 0 10px;">${item.section}</div>`;
      }

      const refLink = item.ref
        ? ` <a href="${item.ref}" target="_blank" style="color:#005a8c;font-size:11px;font-weight:400;text-decoration:none;margin-left:6px;">Ref ↗</a>`
        : '';

      html += `<div style="margin-bottom:10px;">`;
      html += `<div style="margin-bottom:3px;"><strong style="color:#1a1a18;font-size:14px;">${item.label}</strong>${refLink}</div>`;
      html += `<div style="color:#555;font-size:13px;line-height:1.55;font-weight:300;white-space:pre-line;">${item.description}</div>`;
      html += `</div>`;

      // Separator between items within same section
      const nextItem = this.helpItems[index + 1];
      if (nextItem && !nextItem.section) {
        html += '<hr style="border:none;border-top:1px solid #eee;margin:10px 0;">';
      }
    });

    // Version footer
    html += `<div style="text-align:center;color:#888880;font-family:'IBM Plex Mono',monospace;font-size:11px;padding:14px 0 4px;border-top:1px solid #eee;margin-top:16px;">Awesome DOI-Ref-Lookup — v${this.version}</div>`;

    return html;
  },

  // Create and show the help modal
  showHelpModal() {
    // Remove existing if present
    const existing = document.getElementById('doi-help-modal');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'doi-help-modal';
    overlay.style.cssText = `
      margin: 0 auto 16px;
      max-width: 680px;
    `;

    const modal = document.createElement('div');
    modal.style.cssText = `
      background: #fff;
      width: 100%;
      border: 1.5px solid #005a8c;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 2px 10px rgba(0,0,0,0.10);
    `;

    // Header
    const header = document.createElement('div');
    header.style.cssText = `
      padding: 14px 20px;
      border-bottom: 2px solid #1a1a18;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #f4f3ef;
      flex-shrink: 0;
    `;
    header.innerHTML = `
      <div>
        <span style="font-family:'IBM Plex Mono',monospace;font-size:16px;font-weight:600;color:#1a1a18;letter-spacing:-0.3px;">Help</span>
        <span style="font-family:'IBM Plex Sans',sans-serif;font-size:12px;color:#888880;margin-left:10px;font-weight:300;">Awesome DOI-Ref-Lookup</span>
      </div>
    `;

    const closeBtn = document.createElement('button');
    closeBtn.textContent = '×';
    closeBtn.style.cssText = `
      font-size: 24px;
      font-weight: 600;
      cursor: pointer;
      color: #888880;
      background: none;
      border: none;
      width: 32px; height: 32px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: 'IBM Plex Mono', monospace;
    `;
    closeBtn.onmouseover = () => { closeBtn.style.color = '#1a1a18'; closeBtn.style.background = '#e8e6e0'; };
    closeBtn.onmouseout  = () => { closeBtn.style.color = '#888880'; closeBtn.style.background = 'none'; };
    closeBtn.onclick = () => closeHelp();
    header.appendChild(closeBtn);

    // Body
    const body = document.createElement('div');
    body.style.cssText = `
      padding: 20px 24px;
      overflow-y: auto;
      flex: 1;
      font-family: 'IBM Plex Sans', sans-serif;
      font-weight: 300;
      color: #1a1a18;
    `;
    body.innerHTML = this.generateHelpHTML();

    // Assemble obfuscated email links (kept out of the markup to deter scrapers)
    body.querySelectorAll('a.obf-email').forEach(function (a) {
      var e = (a.dataset.user || '') + String.fromCharCode(64) + (a.dataset.domain || '');
      a.href = 'mailto:' + e;
      a.textContent = e;
    });

    // Assemble
    modal.appendChild(header);
    modal.appendChild(body);
    overlay.appendChild(modal);

    // Close with the ×, the Escape key, or a click anywhere outside the panel
    const escHandler = (e) => { if (e.key === 'Escape') closeHelp(); };
    const outsideHandler = (e) => { if (!overlay.contains(e.target)) closeHelp(); };
    function closeHelp() {
      overlay.remove();
      document.removeEventListener('keydown', escHandler);
      document.removeEventListener('click', outsideHandler);
    }
    document.addEventListener('keydown', escHandler);
    // Added after the opening click has finished, so that click does not close it
    setTimeout(() => document.addEventListener('click', outsideHandler), 0);

    // Insert inline at the top of the results area (no overlay, page never dims)
    const resultsDiv = document.getElementById('results');
    if (resultsDiv) {
      resultsDiv.insertBefore(overlay, resultsDiv.firstChild);
    } else {
      document.body.appendChild(overlay);
    }
    overlay.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
};

// Export for use
window.DOIHelp = DOIHelp;
