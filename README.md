# BonRadar

**BonRadar** (called Radar until 2026-12-08; the repository, the `radar/` folder and the names inside the code keep the old word): one static, phone-first, installable (PWA) pursuit radar built from public procurement feeds, nationwide and
across Texas. Split out of [hydraulics-tools](https://github.com/lbonil3/hydraulics-tools).

Live: https://lbonil3.github.io/radars/ (the installed app opens straight into `radar/`; the app's Home button goes back to the home page, asking for it as `?home` when installed)

The live pages intentionally carry no links to this repository; data-source citations point only at the public agencies.

## Layout

| Folder | What it is |
|---|---|
| [`radar/`](radar/) | The app: Open now, Coming up, My pursuits. |
| [`home/`](home/) | The home page (`index.html` at the root): its styles, scroll scenes, fonts (SIL OFL, licenses beside them), the app pictures in `home/shots/`, and `stats.json`, this week's counts. |
| [`demo/`](demo/) | The demo page: one five-minute video (`bonradar-demo.mp4`, 1600x900, 20 MB) that follows one notice through the app on a computer in nine steps, with its preview picture. Below it, two videos behind the screen: how the weekly check works (`bonradar-how-it-checks.mp4`, 6 minutes, 19 MB) and how the Intel room is built, client key contacts included (`bonradar-intel-room.mp4`, 4 minutes, 14 MB). The home page's worker does not save this folder, so the videos always come from the network. |
| [`national/`](national/) | Nationwide feed logic and data: `model.js` rules, `pse.js`, `roadway.js`, `srf.js`, `advance.js`, `cost.js`, `v2.js`/`v4.js` helpers, `combined.js` (merges the three snapshot files), `us-geo.js` map outlines, `data/*.json`. |
| [`texas/`](texas/) | Texas feed logic and data: `model.js` (normalizers, consultant rule, A/E status), `texas-geo.js` county outlines used by the build, `data/opportunities.json`. |
| [`shared/`](shared/) | Design tokens (`design.css`), briefing, format helpers, fit score, gist sync, who-wins, capture-file model, theme, storage, PWA cache lists. |
| [`scripts/`](scripts/) | Data builds, failure alerts, weekly digest, checks, browser smoke test, and `make-logo.js`, which draws the logo. |
| [`icons/`](icons/) | The logo and the app icons. All of them, and the logo markup inside the pages, are written by `node scripts/make-logo.js` (`--png` redraws the PNG icons); `scripts/check-logo.js` fails when a page or a file is out of step with it. |

`national/index.html` and `texas/index.html` are only forwarding pages to `radar/` (the two old apps were merged into
BonRadar on 2026-12-03), and their `sw.js` files remove the old service workers. Stars from the old apps are copied into
BonRadar the first time it opens on a device.

## The app (`radar/`)

Small files, one job each, no build step:

| File | Job |
|---|---|
| `radar/model.js` | Turns National and Texas records into one record shape (`n:`/`t:` ids, stage, due, stated fee vs. other value, why, fit facts), drops a National copy of a Texas notice, filters and sorts. |
| `radar/watch.js` | Stars and notes (`radar.watch`, `radar.capture`). Copies the old `national.watch` / `texas.watch` lists in once; reads backups from either old app. |
| `radar/pursue.js` | Decides what is worth showing: open consultant solicitations due today or later (Open now), forecasts dated this month or later (Coming up), duplicates across portals merged, work type, money label, and a count of everything left out and why. |
| `radar/intel.js`, `intel-ui.js` | Intel room on each opportunity: the client's key contacts (below), likely competitors, teaming partners (subs on winning teams, primes that win), and the documents behind every number. Evidence is TxDOT PEPS selection results (`radar/data/peps.json`) and each client's own award records: engineering approvals by councils and boards (`radar/data/local-awards.json`: Harris County, Houston and 18 Legistar clients in and outside Texas; while Legistar refuses outside readers, Harris County, Fort Worth, Austin and Dallas are also read from their own agenda documents, meeting pages and open data, see `scripts/other-records.js`, and the room says which records come from that second source), architect-engineer awards by the federal offices with a notice on the board (`radar/data/federal-awards.json`, USAspending.gov, matched by the office code at the start of the solicitation number) and state lists (`radar/data/state-awards.json`: DC contract awards, TxDOT Aviation, Colorado DOT, Louisiana DOTD). Each file names its sources and which board items they answer (`sources[c].srcs`, `agency`, `fed`), so adding a client is a data change, not an app change. Most records name the winner only; where a record lists the firms that competed or the number of responses, that is shown too. Other Texas clients get TxDOT evidence for the same kind of work, labeled as not that client's; a client with no data is shown as such. Contacts come only from the notice (SAM.gov points of contact, TxDOT district and meetings). |
| `radar/contacts.js` | Client key contacts, the first part of the Intel room: the people to know at the client (director, county or city engineer, the district engineer of a TxDOT job, the procurement head), the contact on the notice, and recent news and appointments there. Read from `radar/data/contacts.json`. A job is matched to a client by its feed or by the client's name, and to a part of the client (a district, a department) by its title. An open solicitation carries a caution about contact rules, with the client's own rule where one was read. |
| `radar/programs.js`, `programs-ui.js` | Early signs: what is known before a request for qualifications exists (below). The model and the file's rules, and the drawings. |
| `radar/app.js` | The screen only: four views, the deadline strip and month bars, detail sheet (decision, notes, calendar file, go / no-go checklist, letter starter), settings. |

Stages: Open now, Forecast, Pipeline (Texas projects in planning or design), Awarded, Closed. "Consultant work only"
hides construction and supply bids (Pipeline projects pass it: no consultant is hired yet). Money rule: only a stated
consultant fee counts as a fee; project costs and design-build values are labeled as not fees. Display only: nothing
changes a record or a stated amount.

What counts as consultant work (`isConsultant` in `texas/model.js`, examples in `texas/test-rule.js`): a request for qualifications,
or a title that names the profession (engineering, architecture, surveying, design). A word that only says what a purchase is about
(water, roadway, transportation, structural, environmental) is not enough in a request for proposals: "Water Meter Transmission
Units" and "Structural Firefighting Boots" carry one. There it counts only beside a word for the service (study, plan, assessment,
inspection, consulting); in a request for qualifications, an on-call list or a pre-qualification the subject alone is believed.
Words that look like engineering and are not are set aside first: a degree being advertised, a marching band's "visual design",
enterprise architecture, an employee survey, the civil service. A federal notice filed under a product class (a number, such as
4920 for aircraft maintenance equipment) is a purchase of goods, whatever industry code it carries (`isConsult` in `radar/pursue.js`).

Shared pieces: Today briefing (`shared/briefing.js`), stale-data alert (data over ten days old; the refresh is weekly), countdown pills and "why it's
here" lines (`shared/format.js`), fit score and My firm (`shared/fit.js`, `fit-ui.js`), watchlist sync through a
private GitHub Gist (`shared/sync.js`, `sync-ui.js`, file `radar.json`), who usually wins (`shared/compete.js`).

## Updates: one release, one set of files

GitHub Pages lets a browser reuse its own copy of a file for ten minutes without asking the server, and each file is on its own
clock. A reload minutes after a release therefore fetched the new page and kept the `app.js` and `style.css` it had saved before:
on 2026-12-29 that showed the Early signs tab with nothing in it. Two things now keep a release whole:

- The app's worker (`radar/sw.js`) and the home page's (`sw.js`) send every request with cache `no-cache`, so the browser asks the
  server each time and gets a short "not changed" answer when its copy is current. The check for a newer worker does the same
  (`updateViaCache: 'none'`).
- A release carries one number in three places: `VERSION` in `shared/cache.js`, `data-build` on `<html>` in `radar/index.html`,
  `BUILD` in `radar/app.js`. **Raise all three together in every change to the app** (`shared/test-cache.js` fails otherwise).
  When the page and the script disagree, the page fetches its files again past the browser's copies and loads once more
  (`RadarRenew` in `radar/index.html`). If they still disagree it shows a note with a Reload button instead of reloading again.
  This covers a browser where the worker is not in control yet, and the first load after the release that brought the worker's fix.

Opening the app again more than ten minutes after its last use always gave the new release, and still does.
`scripts/smoke.js` plays each case against a server that answers the way GitHub Pages does.

## Rebuilding data (Node 18+)

    node scripts/build-national.js        # -> national/data/{national,roadway,pse,cost-prices}.json (reads bid-cost/prices.json)
    node scripts/build-opportunities.js   # -> texas/data/opportunities.json
    node scripts/build-peps.js            # -> radar/data/peps.json (+ peps-raw.json cache); needs pdftotext and unzip
    node scripts/build-local-awards.js    # -> radar/data/local-awards.json (Legistar web API for councils and boards, Houston PrimeGov agendas; a second source for four Texas clients, needs pdftotext)
    node scripts/build-federal-awards.js  # -> radar/data/federal-awards.json (USAspending.gov, for the offices in national/data today)
    node scripts/build-state-awards.js    # -> radar/data/state-awards.json (DC open data, TxDOT Aviation notices, Colorado and Louisiana DOT lists)
    node scripts/build-programs.js        # -> radar/data/program-projects.json (Early signs: Houston's capital projects in design, from the city's map service)
    node scripts/build-signals.js         # -> radar/data/council-signals.json (Early signs: agenda items that come before a design contract; needs pdftotext)
    node scripts/build-home-stats.js      # -> home/stats.json (the home page's numbers, counted with the app's own rules; reads no network)
    node scripts/build-us-geo.js          # one-time: national/us-geo.js state outlines

`bid-cost/prices.json` is a copy of the TxDOT low-bid averages from hydraulics-tools, used for the roadway cost base.

Refresh workflows in `.github/workflows/` (refresh-opportunities.yml, refresh-national.yml and refresh-intel.yml, each once a week
on Sunday night US Central; all can be run by hand on any day) open a GitHub issue that @-mentions the owner when a run fails and
close it after a good run (`scripts/alert.js`). GitHub starts scheduled runs hours late on this repository and sometimes skips one,
so each refresh has a second, backup slot eight hours later that does nothing when the data is under two days old
(`scripts/refresh-due.js`). `digest.yml` posts the weekly email when the scheduled refreshes finish instead of at a fixed time.
The email is built from the same board as the app (`radar/pursue.js`). `home-stats.yml` runs after each refresh and rewrites
`home/stats.json`, so the home page's numbers follow the data without touching a refresh commit. The file carries each item's date and
`home/stats.js` counts again in the browser for the day it is opened (US Central), so the page agrees with the app all week.
The home page is always in the night look; its pictures of the app are captures, not live screens: one City of Houston notice as it stood on 2026-12-06, with the Intel room retaken on 2026-12-22 (same notice, same data, the clock set back) to show the client key contacts. Optional secret `SAM_API_KEY` for a SAM.gov API path (not written; the
public extract is used). Paid sources are not used. A site that disallows every crawler in robots.txt, or that answers
with a human-verification page, is marked blocked by site and is not retried. There are two exceptions, both the owner's
decision, both without a login. Texas SmartBuy (ESBD), whose robots.txt disallows the host: the weekly refresh makes the calls
its public pages make for the posted solicitations (one request) and for the pre-solicitation notices (one request, at most
six if the export does not answer). And the city bid sites on IonWave (since 2026-12-09), whose robots.txt disallows every
crawler: the weekly refresh opens each site's public list of current bids once (one request a site a week) and never a bid's
own page. A site that answers with HTTP 401 or 403 or a verification page is still marked blocked and left alone.

Forecasts in Texas come from four lists: TxDOT's projected contracts, the TPWD Design & Construction Solicitation Forecast
(`tpwd-forecast`), the state's pre-solicitation notices on Texas SmartBuy (`esbd-pre`), and Bexar County Public Works'
projected contracts list (`bexar-pcl`). The pre-solicitation service is not
documented and could not be read while its reader was written, so the reader tries two ways and its note in
`texas/data/source-status.json` says which one answered, or what came back when neither did.

The Bexar County list is a PDF. `scripts/pdf-text.js` turns a PDF into lines of text with Node's own modules (no package
is installed): it reads Flate, ASCII85 and hex streams, object streams, simple and two-byte fonts, and the text operators,
and it says so plainly when a file is scanned, encrypted or uses fonts without a character map. Only the contracts under
the list's heading "Professional Engineering Services" are kept (`parseBexarPcl`); the construction table is left out. The
list's "Advertise Date" column decides what a contract is (`bexarWhen`): a quarter or a month is a plan for that time, on
Coming up; "Due 12-11-2026" means the request is out, so the row is an open request due that day (the request itself is on
the county's bid sites, which are not read, and the link opens the list); a month that has passed stays as a lead with no
date, because it may be out already. The county's own file cannot be downloaded where the tests run, so they use a
stand-in in the list's shape (`texas/test-fixtures/bexar/`), corrected after the first real read on December 9, 2026.

North Texas: besides the Bonfire and OpenGov portals, agencies that post on BidNet Direct are read from their own page there
(`BIDNET_AGENCIES` in `texas/model.js`: Mesquite, Rowlett, NCTCOG, Richardson, Coppell, Rockwall County, and since
2026-12-09 Kaufman County, Montgomery County and the Brazos River Authority), which names the
agency; the statewide BidNet board does not. Bid sites on IonWave (`IONWAVE_SITES`: Garland, Carrollton, Allen,
Lancaster, Little Elm, Plano, Tarrant County, El Paso, and since 2026-12-09 Irving, Denton, Ellis County, Flower Mound,
Grapevine, Prosper and the Upper Trinity Regional Water District) are read from their "Current Bid Opportunities" page
(`parseIonWave`, which finds the columns by their headings; layout seen on Garland's page, kept as
`texas/test-fixtures/ionwave/garland-current.html`). Only the first page of a list is read (20 bids, the ones closing
soonest); the source's note says so when a site has more. One IonWave site is shared by several agencies (the Brazos Valley
e-Marketplace, where the San Jacinto River Authority posts): there each row's Organization column names the client.
Parker County and Johnson County are two more Bonfire portals. Stormwater
work is matched under the names agencies use (stormwater, storm water, storm sewer, storm drain, MS4, watershed, detention basin).

City websites built on CivicPlus list their bids on one page, `/Bids.aspx` (`CIVIC_SITES`: Mansfield and Celina;
`parseCivicBids`). The robots.txt of these sites allows that page to ordinary crawlers. The page's markup could not be
fetched where the reader was written, so it finds a bid by its link (`Bids.aspx?bidID=`) and its number, status and closing
date by their labels, not by class names; the tests use a stand-in page (`texas/test-fixtures/civic/`). One request a site a
week. Celina's site turned a scripted request away on 2026-12-08, so it may show as blocked by site.

## Client key contacts (`radar/data/contacts.json`)

This file is researched, not scraped: no site lists "who decides" in a form a script can read, and most bid sites show the buyer on
the page only (SAM.gov is the exception, and its contact is shown as "On the notice"). Each client entry was read from public pages
(the client's own leadership page or organization chart, a government press release, a news story) by a person or by Claude.

Rules the file keeps, checked by `radar/test-contacts.js` (`RadarContacts.problems`):

- Every person and every news line carries the https link it was read from. No link, no line.
- Every client carries the day it was last checked. The app shows that day, and warns when it is more than 120 days old.
- Only people in a public role, with the office phone or email their agency publishes. Nothing private, nothing guessed, and
  no name taken from memory: a line is written from the page in front of the reader.
- A client nobody has looked up says so in the app and offers two web searches instead.

To see what needs work, run `node scripts/contacts-todo.js`: it lists the clients on today's lists with no entry, the entries
older than 30 days, and notes about jobs that have left the lists. Then edit the file by hand and run `node radar/test-contacts.js`.
The weekly refresh does not touch this file.

Since 2026-12-23 the file is checked once a month (on the 22nd, by Claude, as a scheduled task of the project): every client's
pages are read again, people who moved are corrected, new appointments and news are added, and clients new on the lists are
looked up. The result comes as a small pull request. The file covers clients in and outside Texas, and a federal office only
where its leaders are published (an Army Corps district, a federal highway division); for other federal jobs the contracting
officer on the notice is the contact.

## Early signs (`radar/data/programs.json`, `program-opps.json`, `program-projects.json`, `council-signals.json`)

The fourth tab is for work that has no solicitation yet. By the time a request for qualifications is out, the firms that knew the
program was coming have already met the client. Four kinds of evidence, each from its own file:

**Capital programs (`programs.json`)**: bond programs, capital improvement plans and state funding rounds of Texas cities,
counties and agencies, of Arkansas, and of large cities in other states. The app lists the states as chips. Like the client contacts, this file is researched, not scraped: a bond is announced in
council meetings, on a city's bond page and in local news, in no common format. Rules, checked by `radar/test-programs.js`
(`RadarPrograms.problems`):

- Every fact carries the https link it was read from and the name of that source. No link, no fact. Nothing from memory.
- Every program carries the day it was checked. The app shows it, and adds a caution when it is more than 75 days old.
- `stage` is `vote` (voters decide on a day that is still ahead, `next.date`), `approved` (with the day, `decided`) or `plan`
  (a plan a governing body adopts). The app shows an approved program as "work is starting" for two years, then as "under way",
  and stops counting down to a vote once its day has passed, saying that the result has not been checked.
- `kind` is `bond`, `cip` (a capital plan) or `fund` (a state fund that pays for local projects, round by round: the Texas
  Flood Infrastructure Fund, Arkansas' water bonds). A plan is called "adopted" only when `decided` gives the day; `draft: true`
  makes it a "draft plan".
- Any program may carry `next`: a dated step that is still ahead (an application deadline). The app lists these under "Dates
  ahead", the soonest first, and stops announcing one once its day has passed.
- `amount` is the program's size as the source states it, never a fee. `parts` are its propositions or categories with their
  amounts; they cannot add up to more than the total. No total announced is `null`, and the app says so.
- It is not every program. The app says that, and links the Texas Comptroller's Local Government Bond, Tax and Project Database
  for every bond election in the state.

**Opportunities (`program-opps.json`)**: the single projects inside a program, each with a page of its own in the app. Its address
is `radar/#o:<id>`, it can be saved, pursued and annotated like a listing, and Back returns from a program to the project it
was opened from. The file is researched by hand like the programs, from the client's own pages (a bond book, a project sheet, a
public meeting notice). Rules, checked by `radar/test-programs.js` (`RadarPrograms.oppProblems`):

- `program` names a program in `programs.json`. Every fact carries its https link and source, and every opportunity its checked day.
- `step` says where design stands, as the sources state it: `design` (the source says the design is still to come, or that the
  money is for design), `open` (funded, no designer named in the sources), `partly`, `idea` (on a plan, or on a bond list that
  voters have not decided: no approved money) or `designed` (the source names a designer, or shows the design as under way or
  done). `stepWhy` gives the source's words. The list is sorted by it, the earliest chance first, then Texas first, then the
  largest project. Each step shows its first 8 projects and a button for the rest; a search or a filter shows all that match.
- `ask` is for a request the client itself has announced: `text` holds the client's words for when it will ask for
  qualifications ("summer 2027", from Dallas Water Utilities' list of upcoming engineering work), `from` and `to` the months
  those words stand for. Only a project whose design is ahead may carry it, and a fact with its link must hold the same words.
  The app lists these under "Requests the clients have announced" at the head of the Opportunities view, the soonest first,
  shows "RFQ" with the season on the card, and says on the page that it is a plan, not a promise. Once the season is over the
  page says so and stops calling it planned. BonRadar does not claim such a request is not out: it may not read that site.
- `client` and `place` are the program's unless the opportunity gives its own: a state fund lends to a city or a water
  association, and that body hires the designer (Arkansas' water bonds).
- `cost` is the client's estimate for the whole project, never a fee. A citywide program line in a capital plan (Houston's
  "Wastewater Force Main Renewal") is not a project: its `cost` is `null` and `costNote` says its money in words, so it does not
  lead the list by size or add to the sums. `bond` is the project's share of the program, with the words it was read from.
  `watch` is what the client itself flags.
- `reading` is BonRadar's own analysis. The page shows it in a box of its own, under that name, apart from the facts, and says
  it is not a statement by the client. A fact must not hold a guess word: the test refuses "likely", "may be" and "suggests".
- `match` holds the phrases that find the project in the council's records. "Has a firm been hired for it?" on the page is not
  written by hand: it is looked up, when the page opens, in the award records behind the Intel room (`RadarIntel.named`). No
  record is a sign that design has not been awarded, not proof, and the page says so.

The first program broken out this way was Fort Worth's 2026 bond (15 road projects, read 2026-12-29 from the bond book and the
project sheets of the city's Transportation Investment Program). On 2026-12-30 the other programs were read the same way: 184
projects from 21 of the 38 programs. For a long list (Dallas' 2024 bond names hundreds of streets) the file takes the drainage
and flood projects, the larger roads and every project whose design is still ahead; the client's own list is linked on each
page. The app says this above the list.

On 2026-12-30 a second pass went to the capital budget books and the council papers themselves, for what each client plans to
buy next: 49 more projects and five more programs (233 projects from 26 of the 43 programs). What was read: the street, water
and wastewater chapters of Houston's adopted plan (design money by fiscal year), Dallas Water Utilities' list of upcoming
architecture and engineering work (each request with its season and project manager), Garland's capital program slides, the
staff's answers to the council and the mayor's work session notes, Fort Smith's board papers on its 2027–2031 plans, and
reports on Allen's and Celina's programs. The clients that hire from a standing shortlist (Plano, the Trinity River
Authority) carry that as a fact on their program: there the way in is the shortlist, and the next request for it is the date
to watch.

A program whose source names no single project carries `oppsNote` in `programs.json` instead: one or two sentences on why
(the client publishes spending categories only, its list sits behind a map or on a site that refuses automated readers, the
vote is not called). The test asks every program for opportunities or for that note, and the app shows the note on the
program's page and under the count of the Opportunities view. Such a site is not read another way.

**Projects in design (`program-projects.json`, `scripts/build-programs.js`)**: where a client publishes the projects inside its
plan as data, they are read weekly. Today that is the City of Houston: the "CIP Active All" layer of Houston Public Works' map
service (`geogimsms.houstontx.gov`, no robots.txt, one request per 2,000 rows). Each row carries a stage letter, E or C. Rows
marked E have construction dates ahead of them and rows marked C behind them, so E is read as engineering (design) and C as
construction; that reading is BonRadar's and the app says so. Rows that share a project number are one project; only projects
with a row in design are kept, soonest construction start first. A read that fails, or that suddenly finds fewer than 40
projects, keeps the earlier list and says so. Looked at and not used: the test server's "programmed" and "unfunded" layers (stale
since 2024).

**Council agendas (`council-signals.json`, `scripts/council-signals.js`, `scripts/build-signals.js`)**: the award records keep
the agenda items in which a council hires an engineer; by then it is too late. This reader keeps the items that come before:
a bond election called or shaped (`bond`), a capital plan or master plan adopted (`plan`), a grant asked for or accepted
(`grant`), a cost-sharing agreement between public bodies (`fund`), a request to advertise for qualifications (`rfq`), a study
or preliminary engineering report accepted (`study`). Read from the same public pages as the award records (`other-records.js`
tells this reader about every item it sees): Houston, Harris County, Fort Worth, Austin, Dallas. Agendas posted for meetings up
to three weeks ahead are read too and marked. An item that hires a named firm is an award, not an early sign; wording that only
says where money comes from ("2022 Bond Program", "Amend the Fiscal Years 2027-2031 Capital Improvement Program") is not a sign;
except for bond elections and capital plans, an item must be about civil works. The record is the item's own wording, its day
and its link. Items are kept for 240 days. A source that fails keeps what it gave before, and the run never fails the refresh.

The first real reading was on 2026-12-30 (started by hand): 130 items from 49 meetings, all five sources read. About 40 of them
were no early signs, and the rules were tightened on their wording (`test-programs.js` keeps the real sentences): an item about
eminent domain, an amendment that only moves a grant's end date, a quarterly or semi-annual report, a builder picked on the
lowest proposal and a past storm's costs paid back are never signs; an enforcement or routine-upkeep grant is not works; Fort
Worth's bookkeeping at the end of a money item ("... to Effect a Portion of Water's Contribution to the Fiscal Years 2027-2031
Capital Improvement Program") is not a capital plan; the words after "Funding:" or "Financing:" at the end of an Austin or
Dallas item say where the money is, not what is decided; and a firm is hired also where its name has no "Inc." ("Engineering
Agreement with Brown and Caldwell") or the sentence holds "No. 6" or "$366,750.00". When a rule changes, raise `RULES_VERSION` in
`council-signals.js`: each source is then read once more as on a first run, and the signals kept from before are held to the
new rules as far as their kept wording (340 characters) tells.

A program can be saved, pursued or passed like any listing (ids `p:<id>`), with a next step and notes, and shows in My pursuits.
Its screen also shows the client's key contacts and the firms its council has hired (`RadarIntel.forClient`).

## Tests

    node test.js            # radar, shared, national and texas data tests, home page numbers, digest/alerts, path / PWA / workflow checks
    node scripts/smoke.js   # browser smoke test (needs Playwright); also runs in CI

GitHub Pages serves `main` / root (`.nojekyll` present).
