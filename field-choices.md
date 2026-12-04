# Field choices: what doilookup.com shows and why

Notes on the fields and measures added or reworked in December 2026, and the
reasoning behind each choice. It records decisions, not code. The code comments
in `lookup.js`, `doiLookup.js` and `pubmedLookup-nonmodule.js` hold the detail.

Last updated: 2026-12-04.

## Ground rules

These apply to every field below.

- **Always show the field.** A line does not appear and disappear between
  lookups. When there is nothing to show it says `N/A`, so readers learn where
  to look.
- **`N/A` is not zero.** A missing value is never shown as 0, and never filled
  in by estimate. `Unknown` means a check failed; `N/A` means there is no data.
- **A percentage carries its counts.** A rate needs a numerator and a
  denominator, so both are shown beside it. A rate with a zero denominator is
  `N/A`.
- **Label by the true data period.** An unfinished year or month is marked as
  such, or left out.
- **Say whether a number describes the article or the journal.** Journal lines
  say so in their hover text. The one article-level line that sits in the
  journal block starts with `DOI`.
- **Prefer data already downloaded.** Most additions use fields in responses
  the page was already fetching. Only the MEDLINE share adds API calls.

## Article fields

### iCite clinical citations: `iCite: 120 (8 clin)`

- **Source:** the `cited_by_clin` list in the iCite record, which the page
  already downloads. The number is the length of that list.
- **Why:** it separates "cited a lot" from "cited by clinical trials and
  guidelines", which is a different kind of influence.
- **Choice:** shown only when above zero. This is the one exception to "always
  show", because the Citations line is already tight and most papers have none.

### DOI days to publish: `26 (review 14, production 12)`

- **Definition:** the three intervals used in the literature and on publishers'
  own metrics pages. Total is received to published, review is received to
  accepted, production is accepted to published. "Time to first decision" is
  not included because it needs publishers' internal data.
- **One source per article, never mixed.** All three dates come from PubMed or
  all three come from Crossref. The two can define "published" differently, so
  mixing them can give intervals that are off by days or out of order.
- **PubMed article:** received and accepted from PubMed's history. Published is
  the history `aheadofprint` date, then `epubdate` (both labelled `Online`),
  then the journal issue date (labelled `Print`).
- **Fallback:** when PubMed has neither a received nor an accepted date and
  Crossref has at least one, the whole article switches to Crossref.
- **Article not in PubMed:** Crossref's assertion dates, with its online date
  and then its print date.
- **Never used:** PubMed's own "added to PubMed" dates, and Crossref's DOI
  registration date. Neither is a publication date.
- **Strict dates.** A date is used only with a full day, month and year. A
  month-only date such as "2020 Apr" would put the answer out by up to a month.
- **Out-of-order dates** are withheld, not shown as negative or guessed. Partial
  results still show, for example a review time when the published date is
  missing.
- **`Print` can overstate.** An issue date can be later than the day the article
  went online. The label is the reader's warning.
- **Coverage, from our local PubMed database, 2026 records:** 74% of all records
  have both a received and an accepted date, rising only to 79% for articles,
  and 84% have an electronic publication date. Most of the gap comes from
  specific journals that do not supply the dates, so an `N/A` here usually says
  something about the journal, not the article.
- **Placement:** under the SJR line in the journal block, because readers use it
  to judge a journal's speed. It is still one article's figure, not a journal
  average, hence the `DOI` prefix. Open to change after user feedback.

Checked against four articles:

| DOI | Result |
|---|---|
| [10.1038/s41564-020-0695-z](https://doi.org/10.1038/s41564-020-0695-z) | 26 (review 14, production 12), Online. PubMed and Crossref agree to the day. |
| [10.3390/children12050616](https://doi.org/10.3390/children12050616) | 35 (review 34, production 1), Online. Dates exist only in PubMed. |
| [10.1016/S0140-6736(24)02679-5](https://doi.org/10.1016/S0140-6736(24)02679-5) | 169 (review 119, production 50), Print. No online date in either source. |
| [10.1056/NEJMoa1511939](https://doi.org/10.1056/NEJMoa1511939) | N/A. The journal supplies no received or accepted dates. |

## Journal fields

### SJR and best standing: `SJR: 18.4 · top 25%`

- **Source:** the SCImago Journal Rank export. `sjr_all.csv` is the full export,
  kept unchanged as the master. `sjr_key_fields.csv` is the slim file the page
  downloads, built from it by `sjr_build_key_fields.py`.
- **Why a slim file:** the full export is 11 MB. Every visitor would pay for it
  on their first lookup.
- **Rules:** SJR is rounded half-up to two places. Rows with no ISSN cannot be
  looked up and are dropped. Rows with no SJR are dropped, because a blank SJR
  means "not computed", not zero. In the 2025 edition that leaves 31,758 of
  32,193 rows.
- **"top 25%", not "Q1".** SCImago's quartile labels are jargon. The page shows
  the plain words everywhere: top 25%, 25–50%, 50–75%, bottom 25%. Export CSV
  uses the same words in its "SJR Quartile" column.
- **It is the journal's best standing** across its subject categories, so it
  cannot be worked out from the SJR number.
- **Rank is in the file but not shown.** It is one ladder across every field and
  source type (32,193 titles), and citation habits differ too much between
  fields for that to be a fair comparison. SCImago's per-category rank is not in
  the export.

### Categories: `Hematology (top 25%) · Oncology (top 25%)`

- **Source:** the Categories column of the SCImago export, carried into
  `sjr_key_fields.csv`.
- **Why:** it says what the journal covers, and it qualifies the single "best"
  standing on the SJR line. For 8,975 titles the standing differs between the
  journal's categories.
- **A standing is relative to its category.** Each category's journals are
  sorted by SJR and cut into four equal groups. In the 2025 edition the top
  quarter starts at an SJR of 0.822 in Radiology, Nuclear Medicine and Imaging
  and at 1.229 in Oncology.
- **Name first, standing in brackets.** Readers look for the subject first.
  Brackets also mark where a name ends, which matters because 21 of the 310
  category names contain commas.
- **The order is not importance.** SCImago lists best standing first, then
  alphabetically, so the first category is where the journal ranks best, not
  its main subject. Nothing in the export marks a main category.
- **Three on the line, the rest in a panel.** 79% of titles have three or fewer.
  With more, "+N more" opens the full list. When nothing more exists, nothing
  is added: "+0 more" would only raise a question.
- **`(none)`** is shown for a category SCImago lists without a standing. Leaving
  the bracket off would look like missing data or an error.
- **Area was left out.** SCImago's 27 broad areas are implied by the categories,
  and for most medical lookups the line would only say "Medicine".

### Publish fee: `$2,390 (required)` or `none (subscription) or $12,690 (open access)`

- **Why not just "OA fee".** The same dollar figure means two different things.
  In a fully open-access journal every author pays it. In a subscription
  journal it is an optional extra for making the article free to read. Showing
  both as "OA fee" hid that, so the bracket now says which it is.
- **How the kind is decided.** A journal in DOAJ is fully open access. Otherwise
  OpenAlex's `is_oa` flag for the journal decides. Both are already downloaded.
- **"none", never "$0".** On the subscription route there is no open-access
  charge, but some journals bill page, colour or submission charges, and no
  source we use carries those. Printing $0 would state a number we do not have.
- **One figure, two sources.** DOAJ when the journal is in DOAJ, otherwise
  OpenAlex, which also lists fees for some subscription journals with a paid
  open-access option.
- **Dollars unless only another currency is listed.** When DOAJ lists no dollar
  price, OpenAlex's dollar figure is preferred over DOAJ's other currency.
- **`none (open access)`** comes from DOAJ recording explicitly that a journal
  charges nothing. A journal with no fee listed anywhere is `N/A`: not listed
  is not the same as free.
- **It is the list price**, not what was paid for this article.
- **Considered and left out:** OpenAPC (fees actually paid, mostly by European
  institutions; a different question and a build of its own) and publishers'
  price lists (one format per publisher, high upkeep).

### Journal h-index, 2yr mean cites, First year

- **Source:** the OpenAlex journal record.
- **2yr mean cites** is the open counterpart to the Journal Impact Factor. The
  Impact Factor and CiteScore themselves are proprietary and are not shown.

### Journal works, Total cites and the by-year chart

- **Source:** the same OpenAlex journal record, so no extra call.
- **All-time totals on the line, recent years in the chart.** A total going back
  to a journal's first year says little about the journal today, so the chart
  icon opens works published and citations received per year.
- **Ten full years plus the current year as a paler bar** marked "so far",
  because the year is not finished.
- **"Works", not "articles".** The count includes letters, editorials and
  corrections.
- **A year with no entry shows `n/a`**, never a zero-height bar.

### PubMed and MEDLINE share: `MEDLINE: 21% (768 of 3,679, Jan–Oct 2026)`

- **What it is:** of the journal's records added to PubMed this year, the share
  indexed in MEDLINE.
- **Always by create date.** This matches our journal-ranking pipeline, so the
  page and the ranking file agree.
- **Year to date, ending on a finished month.** A month counts as finished three
  days after it ends, because PubMed takes a day or two to process new records.
  Until the new year has a finished month, the full previous year is shown.
- **Reads low for recent months.** A record counts only once it has been
  indexed, so the share rises as the data ages. A low figure for the current
  year does not by itself mean a journal is poorly indexed.
- **Journal matched by NLM ID** when the article is in PubMed, otherwise by
  ISSN, so the line also works for an article PubMed does not have.
- **Pulled live**, two PubMed counts per lookup, run one at a time. Fired
  together straight after the article's own PubMed calls they exceeded PubMed's
  limit of about three calls a second.

## Collected but not shown

- **Crossref preprint links** (`is-preprint-of`, `has-preprint`, `has-review`)
  and Crossref's preprint flag are extracted in `doiLookup.js` and held for
  analysis. A spot check found two well-known bioRxiv preprints with published
  versions and no link, and `has-review` entries that were F1000 recommendations,
  not peer-review reports. Showing them needs a measure of how often they are
  really there.
- **OpenCitations citation count** is written as an uncalled function in
  `lookup.js`, kept ready in case OpenAlex becomes unavailable. Browser access
  is untested.

## Open questions

- Whether an ISSN typed into the lookup box should show a journal-only card. At
  present it only opens the ISSN Portal.
- Which no-date journals deposit received and accepted dates with Crossref but
  not PubMed, which decides how much the Crossref fallback adds.
