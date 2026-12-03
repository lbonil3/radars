# Radars

One radar (plus two classic views), static, phone-first and installable (PWA), built from public procurement feeds, split out of
[hydraulics-tools](https://github.com/lbonil3/hydraulics-tools) (`national-radar/` and `opportunity-radar/`).

Live: https://lbonil3.github.io/radars/

The live pages intentionally carry no links to this repository; data-source citations point only at the public agencies.

| App | Path | What it is |
|---|---|---|
| **Radar** (main) | [`radar/`](radar/) | The one overall radar: National and Texas records in one list, one US map, one watchlist with notes, insights. The home page and the installed app open here. |
| National Radar | [`national/`](national/) | PS&E / H&H consultant opportunities over $5M, all states; roadway + drainage and water presets. See `national/README.md`. |
| Texas Opportunity | [`texas/`](texas/) | Drainage and A/E consultant opportunities across Texas agencies on a county map (formerly "Opportunity Radar"). |

Vanilla JS, no build step, no dependencies. The landing page is `index.html`; each app's Home button returns to it
(`shared/shell.css`). Both apps share the layout shell (`shared/shell.js`, one 1024px breakpoint), the capture-file model (`shared/capture.js`), saved filter sets (`shared/filters.js`) and the weekly list (`shared/weekly.js`). Backups stay per app.

## Radar: the one overall radar (`radar/`)

Small files, one job each, no build step:

| File | Job |
|---|---|
| `radar/model.js` | Turns National and Texas records into one record shape (`n:`/`t:` ids, stage, due, stated fee vs. other value, why, fit facts), drops a National copy of a Texas notice, filters and sorts. |
| `radar/watch.js` | Stars and notes (`radar.watch`, `radar.capture`). Copies the old `national.watch` / `texas.watch` lists in once; reads backups from either old app. |
| `radar/map.js` | The US map, shaded by records per state in the current filters. |
| `radar/app.js` | The screen only: List (with the Today briefing), Map, Watchlist, Insights, filters drawer, detail sheet. |

It reuses `shared/` for the briefing, fit score, gist sync and who-wins, and reads the same data files as the classic apps (`national/data/*.json`, `texas/data/opportunities.json`), so the daily refresh needs no change. Stages: Open now, Forecast, Pipeline (Texas projects in planning or design), Awarded, Closed. Money rule unchanged: only a stated consultant fee counts as a fee; project costs and design-build values are labeled as not fees. Tests: `node radar/test.js`; the browser smoke test walks it too.

## Shared look and the Today briefing

Both apps and the landing page load `shared/design.css` last, so one set of Day / Night tokens, cards, chips and tabs applies everywhere (National's accent is blue, Texas's is teal).

- **Today briefing** (`shared/briefing.js`): the panel at the top of each List view. It shows what closes next (with a countdown), your watchlist by due date, and what is new since your last visit (Texas keeps its own seen-list in `texas.brief.seen`; National reuses its existing New baseline). Collapsible; the choice is saved per app on the device.
- **Stale-data alert**: a red banner in both apps when the snapshot is more than 36 hours old, so a stopped refresh is obvious.
- **Cards**: ALL-CAPS titles are softened for reading (acronyms kept), each card has a countdown pill and a plain "Why it's here" line built only from what the record already carries (scope words, NAICS, keyword matches). `shared/format.js` holds these display helpers.
- **Landing page**: live freshness and source health for each radar (read from each app's `data/source-status.json`) and a short "How it works".

Display only: none of this changes a record, a filter or a stated amount. Tests: `node shared/test-briefing.js`.

## Rebuilding data (Node 18+)

    node scripts/build-national.js        # -> national/data/{national,roadway,pse,cost-prices}.json (reads bid-cost/prices.json)
    node scripts/build-opportunities.js   # -> texas/data/opportunities.json
    node scripts/build-us-geo.js          # one-time: national/us-geo.js state outlines

`bid-cost/prices.json` is a copy of the TxDOT low-bid averages from hydraulics-tools, used for National Radar's roadway cost base.

Daily refresh workflows are installed in `.github/workflows/` (refresh-national.yml, refresh-opportunities.yml; daily + manual). The original templates remain at:
`national/workflow/refresh-national.yml` and `texas/workflow/refresh-opportunities.yml`
(kept for reference). Optional secret `SAM_API_KEY` for the National Radar SAM.gov API path (that adapter is still not written; the public extract is used). Paid sources are not used. A free API key or login, when a source needs one, is stored as a GitHub Actions secret and is not written into the site. Texas Opportunity does not collect SAM.gov; that source was dropped by the owner. A site that disallows every crawler in robots.txt, or that answers with a human-verification page, is marked blocked by site and is not retried.

## Tests

    node test.js    # national + texas tests and scripts/check-paths.js (no relative path may escape the repo)

GitHub Pages serves `main` / root (`.nojekyll` present).
