// Tests for the Early signs tab: the researched programs file and its rules (programs.js), the reader of Houston's capital
// projects (scripts/build-programs.js), and the early signs read from council agendas (scripts/council-signals.js, build-signals.js).
const assert = require('assert'), fs = require('fs'), path = require('path');
const P = require('./programs.js');
const BP = require('../scripts/build-programs.js'), CS = require('../scripts/council-signals.js'), BS = require('../scripts/build-signals.js'), OR = require('../scripts/other-records.js');
const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, 'data', f), 'utf8'));

// ---- the programs file that ships: every rule holds
const data = read('programs.json'), feeds = read('program-projects.json'), signals = read('council-signals.json');
assert.deepStrictEqual(P.problems(data), [], 'the programs file breaks none of its rules');
assert.ok(data.programs.length >= 12, 'a real list of programs');
assert.ok(data.programs.filter((p) => p.state === 'TX').length >= 8 && data.programs.some((p) => p.state !== 'TX'), 'Texas first, and the largest programs elsewhere');
data.programs.forEach((p) => p.facts.forEach((f) => assert.ok(!/\b(?:probably|likely|we think|should be)\b/i.test(f.text), p.id + ': a fact is what the source says, not a guess')));

// ---- the rules catch what must not ship
const good = { id: 'x-2027-bond', client: 'City of X', state: 'TX', place: 'X', name: '2027 Bond', kind: 'bond', stage: 'vote', amount: 100e6, next: { date: '2027-05-01', label: 'Election day' }, types: ['road', 'drain'],
  parts: [{ label: 'Streets', amount: 60e6, type: 'road' }, { label: 'Drainage', amount: 40e6, type: 'drain' }], facts: [{ text: 'Council called the election.', url: 'https://x.gov/bond', src: 'City of X', date: '2026-12-01' }], pages: [{ label: 'Bond page', url: 'https://x.gov/bond' }], checked: '2026-12-29' };
const file = (o) => ({ checked: '2026-12-29', programs: [Object.assign({}, good, o)] });
assert.deepStrictEqual(P.problems(file({})), []);
assert.ok(/https link/.test(P.problems(file({ facts: [{ text: 'A fact.', url: 'http://x.gov', src: 'X' }] })).join()), 'a fact without an https link is refused');
assert.ok(/at least one fact/.test(P.problems(file({ facts: [] })).join()), 'a program with no fact is refused');
assert.ok(/name of its source/.test(P.problems(file({ facts: [{ text: 'A fact.', url: 'https://x.gov' }] })).join()));
assert.ok(/next\.date/.test(P.problems(file({ next: null })).join()), 'a vote that is ahead needs its day');
assert.ok(/stage must be/.test(P.problems(file({ stage: 'soon' })).join()) && /kind must be/.test(P.problems(file({ kind: 'levy' })).join()));
assert.ok(/more than its total/.test(P.problems(file({ amount: 90e6 })).join()), 'parts cannot add up to more than the total');
assert.ok(/checked/.test(P.problems(file({ checked: 'last week' })).join()) && /types must name/.test(P.problems(file({ types: [] })).join()));
assert.ok(/used twice/.test(P.problems({ checked: '2026-12-29', programs: [good, good] }).join()));
assert.deepStrictEqual(P.problems(file({ amount: null, parts: [] })), [], 'no total announced is allowed, and says so');

// ---- the model: which group a program is in follows from its dates and today's
assert.strictEqual(P.groupOf(good, '2026-12-29'), 'vote');
assert.strictEqual(P.groupOf({ stage: 'approved', decided: '2026-05-02' }, '2026-12-29'), 'new');
assert.strictEqual(P.groupOf({ stage: 'approved', decided: '2026-05-02' }, '2028-05-02'), 'new', 'two years to the day is still new');
assert.strictEqual(P.groupOf({ stage: 'approved', decided: '2026-05-02' }, '2028-06-03'), 'run', 'after two years it is under way');
assert.strictEqual(P.groupOf({ stage: 'approved', decided: '2022-11' }, '2026-12-29'), 'run');
assert.strictEqual(P.groupOf({ stage: 'approved' }, '2026-12-29'), 'run', 'no date known: under way');
assert.strictEqual(P.groupOf({ stage: 'plan', decided: '2026-08' }, '2026-12-29'), 'plan');
assert.deepStrictEqual([P.money(650e6), P.money(2.7e9), P.money(138e9), P.money(17993053000), P.money(52.1e6), P.money(511480700)], ['$650M', '$2.7B', '$138B', '$18B', '$52.1M', '$511M']);
assert.deepStrictEqual([P.fmtWhen('2027-05-01'), P.fmtWhen('2027-05'), P.fmtWhen('2027'), P.shortWhen('2026-11-03')], ['May 1, 2027', 'May 2027', '2027', 'Nov 3, 2026']);
assert.deepStrictEqual([P.isPast('2027-05-01', '2027-05-01'), P.isPast('2027-05-01', '2027-05-02'), P.isPast('2027-05', '2027-05-31'), P.isPast('2027-05', '2027-06-01')], [false, true, false, true], 'a month has passed when it is over');

const opps = read('program-opps.json');
const M = P.build(data, feeds, signals, '2026-12-29', opps);
assert.strictEqual(M.size, data.programs.length);
const groups = M.groups(M.list);
assert.deepStrictEqual(groups.map((g) => g.id), ['vote', 'new', 'plan', 'run'], 'the four groups, the earliest first');
groups.forEach((g) => { const tx = g.items.map((v) => v.texas); assert.ok(tx.lastIndexOf(true) < (tx.indexOf(false) < 0 ? tx.length : tx.indexOf(false)), g.id + ': Texas first'); });
const sa = M.byId['p:sa-2027-bond'];
assert.deepStrictEqual([sa.group, sa.when.top, sa.when.bottom, sa.amountShort, sa.daysToVote, sa.votePassed], ['vote', 'May', '1', '$650M', 123, false]);
assert.ok(/^Election day: May 1, 2027 \(in 123 days\)\.$/.test(sa.status), sa.status);
assert.deepStrictEqual(sa.civil.map((c) => c.type), ['road', 'drain'], 'the money for civil works, largest first');
// the day after the vote, the card stops counting down and says the result was not checked
const after = P.build(data, feeds, signals, '2027-05-02').byId['p:sa-2027-bond'];
assert.ok(after.votePassed && after.daysToVote === null && /result has not been checked/.test(after.status));
// a program checked long ago is shown with a caution
assert.strictEqual(P.build(data, feeds, signals, '2027-03-20').byId['p:sa-2027-bond'].stale, true);
assert.strictEqual(sa.stale, false);
const hou = M.byId['p:houston-cip-2027'];
assert.ok(hou.projects.length >= 40 && hou.group === 'plan' && hou.when.bottom === '5 years', 'Houston\'s plan carries its projects in design');
assert.deepStrictEqual(M.filter({ where: 'national' }).map((v) => v.p.state).filter((s) => s === 'TX'), []);
assert.ok(M.filter({ where: 'texas' }).every((v) => v.texas) && M.filter({ type: 'water' }).every((v) => v.types.indexOf('water') >= 0));
assert.ok(M.filter({ q: 'storm water revenue' }).some((v) => v.id === 'p:sa-2027-bond'), 'search reads the facts');
const proj = hou.projects[0], word = proj.t.split(/\s+/).filter((w) => w.length > 5)[0];
assert.ok(M.filter({ q: word }).some((v) => v.id === hou.id) && M.projectsMatching(hou, word).length >= 1, 'search reads Houston\'s project names');
// a program as a saved item: an id of its own kind, the program page as its link, no fee
const it = P.item(sa);
assert.deepStrictEqual([it.id, it.ids, it.agency, it.core, it.due, it.rec.stage, it.rec.state, it.type], ['p:sa-2027-bond', ['p:sa-2027-bond'], 'City of San Antonio', true, null, 'program', 'TX', 'road']);
assert.ok(/^https:\/\//.test(it.rec.url) && it.links.length >= 1 && /Not a fee/.test(it.money.long));

// ---- Texas and Arkansas: the states Luis works in are both on the list, and a state can be picked
assert.ok(data.programs.filter((p) => p.state === 'AR').length >= 8 && data.programs.filter((p) => p.state === 'TX').length >= 20, 'Arkansas and Texas programs');
const st = M.states(M.list);
assert.deepStrictEqual(st.slice(0, 2).map((x) => x.label), ['Texas', 'Arkansas'], 'the states, the largest first, by their names');
assert.ok(M.filter({ state: 'AR' }).length === st[1].n && M.filter({ state: 'AR' }).every((v) => v.state === 'AR'));
assert.ok(M.filter({ q: 'arkansas' }).length >= st[1].n, 'search reads the state\'s name');

// ---- a funding round is a kind of its own, and any program can carry a dated step that is still ahead
const fif = M.byId['p:twdb-fif-2026'];
assert.deepStrictEqual([fif.kindLabel, fif.group, fif.when.top, fif.when.bottom, fif.next.days, fif.next.past], ['Funding round', 'plan', 'Mar', '5', 66, false]);
assert.ok(/^Funding round, 2026–27\. Short applications are due: March 5, 2027 \(in 66 days\)\.$/.test(fif.status), fif.status);
const fifLater = P.build(data, feeds, signals, '2027-03-06', opps).byId['p:twdb-fif-2026'];
assert.ok(fifLater.next.past && fifLater.when.top === 'Fund' && !/are due/.test(fifLater.status), 'a deadline that has passed is no longer announced');
const ahead = M.ahead(M.list);
assert.ok(ahead.length >= 5 && ahead[0].v.id === 'p:twdb-fif-2026' && ahead.every((a, i) => i === 0 || a.date >= ahead[i - 1].date.slice(0, 7)), 'the dates ahead, the soonest first');
assert.ok(P.build(data, feeds, signals, '2027-05-02', opps).ahead(M.list.map((v) => v)).length >= 0);
assert.ok(/next step needs/.test(P.problems(file({ stage: 'approved', decided: '2026-05-02', next: { date: 'soon', label: 'x' } })).join()), 'a next step needs a real date');
assert.deepStrictEqual(P.problems(file({ kind: 'fund', stage: 'plan', next: { date: '2027-03-05', label: 'Applications are due' } })), []);
// a plan is called adopted only with its approval date, and a draft is called a draft
assert.deepStrictEqual([P.planWord({ kind: 'cip' }), P.planWord({ kind: 'cip', decided: '2026-08' }), P.planWord({ kind: 'cip', draft: true }), P.planWord({ kind: 'fund' })], ['Capital plan', 'Adopted plan', 'Draft plan', 'Funding round']);
assert.ok(/^Draft plan/.test(M.byId['p:ardot-stip-2027'].status));

// ---- opportunities: single projects inside a program, each with a page of its own
assert.deepStrictEqual(P.oppProblems(opps, data), [], 'the opportunities file breaks none of its rules');
assert.ok(opps.opps.length >= 150, 'a real list of opportunities');
const withOpps = new Set(opps.opps.map((x) => x.program));
assert.ok(withOpps.size >= 20, 'the projects of many programs, not of one');
data.programs.forEach((p) => assert.ok(withOpps.has(p.id) ? !p.oppsNote : /\S+ \S+ \S+/.test(p.oppsNote || ''), p.id + ': a program has its projects broken out, or says why it has none'));
opps.opps.forEach((x) => {
  x.facts.forEach((f) => assert.ok(!/\b(?:probably|likely|we think|should be|may be|suggests?)\b/i.test(f.text), x.id + ': a fact is what the source says, not a guess'));
  assert.ok((x.reading || []).length >= 1, x.id + ': carries BonRadar\'s reading, apart from its facts');
});
const og = { id: 'x-main-street', program: 'x-2027-bond', name: 'Main Street', limits: 'First to Second', step: 'design', stepWhy: 'The bond book says design only.', short: 'A new road', types: ['road'], cost: 10e6, bond: { amount: 1e6, note: 'the bond book' },
  facts: [{ text: 'The bond book lists it.', url: 'https://x.gov/book', src: 'City of X' }], pages: [{ label: 'Bond book', url: 'https://x.gov/book' }], reading: ['Design is the next thing bought.'], match: ['main street'], checked: '2026-12-29' };
const ofile = (o) => ({ checked: '2026-12-29', opps: [Object.assign({}, og, o)] }), host = file({});
assert.deepStrictEqual(P.oppProblems(ofile({}), host), []);
assert.ok(/program must be/.test(P.oppProblems(ofile({ program: 'nowhere' }), host).join()), 'an opportunity belongs to a program that exists');
assert.ok(/step must be/.test(P.oppProblems(ofile({ step: 'soon' }), host).join()) && /stepWhy/.test(P.oppProblems(ofile({ stepWhy: '' }), host).join()));
assert.ok(/https link/.test(P.oppProblems(ofile({ facts: [{ text: 'A fact.', url: 'http://x.gov', src: 'X' }] }), host).join()) && /at least one fact/.test(P.oppProblems(ofile({ facts: [] }), host).join()));
assert.ok(/cost is dollars/.test(P.oppProblems(ofile({ cost: '10 million' }), host).join()) && P.oppProblems(ofile({ cost: null }), host).length === 0, 'no cost stated is allowed');
assert.ok(/match needs/.test(P.oppProblems(ofile({ match: ['st'] }), host).join()) && /match needs/.test(P.oppProblems(ofile({ match: ['Main Street'] }), host).join()), 'the words that find it in council records are real phrases, in small letters');
assert.ok(/bond needs/.test(P.oppProblems(ofile({ bond: { amount: 1e6 } }), host).join()) && /used twice/.test(P.oppProblems({ checked: '2026-12-29', opps: [og, og] }, host).join()));
assert.ok(/reading is a list/.test(P.oppProblems(ofile({ reading: 'Design is next.' }), host).join()));
// ask: when the client itself says it will ask for qualifications. Its own words, the months they stand for, and only where design is ahead
assert.deepStrictEqual(P.oppProblems(ofile({ ask: { text: 'summer 2027', from: '2027-06', to: '2027-08' } }), host), []);
assert.ok(/ask needs/.test(P.oppProblems(ofile({ ask: { text: 'summer 2027' } }), host).join()) && /ask needs/.test(P.oppProblems(ofile({ ask: { text: '', from: '2027-06' } }), host).join()) && /ask needs/.test(P.oppProblems(ofile({ ask: { text: 'summer 2027', from: '2027-08', to: '2027-06' } }), host).join()) && /ask needs/.test(P.oppProblems(ofile({ ask: { text: 'summer 2027', from: '2027-06-01' } }), host).join()));
assert.ok(/ask is only for a project whose design is ahead/.test(P.oppProblems(ofile({ step: 'open', ask: { text: 'summer 2027', from: '2027-06' } }), host).join()));
opps.opps.filter((x) => x.ask).forEach((x) => assert.ok(x.facts.some((f) => f.text.toLowerCase().indexOf(x.ask.text) >= 0), x.id + ': the season of the request is in a fact, with its link'));

assert.strictEqual(M.opps.length, opps.opps.length);
const fwb = M.byId['p:fw-2026-bond'];
assert.ok(fwb.opps.length >= 10 && fwb.opps[0].step === 'design', 'the Fort Worth bond carries its opportunities, the earliest chance first');
const og2 = M.oppGroups(M.opps);
assert.deepStrictEqual(og2.map((g) => g.id), ['design', 'open', 'partly', 'idea', 'designed'], 'by where design stands: design ahead first, already designed last');
assert.ok(og2[0].items.every((o, i, a) => i === 0 || (a[i - 1].texas && !o.texas) || (a[i - 1].texas === o.texas && a[i - 1].cost >= o.cost)), 'inside a step, Texas first and then the largest project first');
const alt = M.oppById['o:fw-altamesa-east'];
assert.deepStrictEqual([alt.step, alt.stepLabel, alt.costShort, alt.client, alt.state, alt.texas, alt.main, alt.v.id], ['design', 'Design is ahead', '$137M', 'City of Fort Worth', 'TX', true, 'road', 'p:fw-2026-bond']);
assert.ok(M.oppsFor({ q: 'culvert floodplain' }).some((o) => o.id === 'o:fw-risinger') && M.oppsFor({ where: 'texas' }).every((o) => o.texas) && M.oppsFor({ where: 'national' }).length >= 30 && M.oppsFor({ where: 'national' }).every((o) => !o.texas));
assert.ok(M.oppsFor({ state: 'AR' }).length >= 30 && M.oppsFor({ state: 'AR' }).every((o) => o.state === 'AR'), 'the Arkansas projects, by the state chip');
// the requests that clients have announced: the soonest first, and one whose season has passed after those still ahead
const asks = M.asks(M.opps), flood27 = M.oppById['o:dwu-flood-2027'], trick = M.oppById['o:dwu-trickling-filter'];
assert.ok(asks.length >= 14 && asks.every((o) => o.ask && o.step === 'design'), 'a real list of announced requests');
assert.ok(asks.every((o, i, a) => i === 0 || (!a[i - 1].ask.past && o.ask.past) || (a[i - 1].ask.past === o.ask.past && a[i - 1].ask.from <= o.ask.from)), 'the soonest first, the passed ones last');
assert.deepStrictEqual([flood27.ask.text, flood27.ask.from, flood27.ask.to, flood27.ask.past, flood27.v.id, flood27.client], ['summer 2027', '2027-06', '2027-08', false, 'p:dallas-capital-2027', 'City of Dallas']);
assert.deepStrictEqual([trick.ask.text, trick.ask.past, P.build(data, feeds, signals, '2026-11-30', opps).oppById['o:dwu-trickling-filter'].ask.past], ['fall 2026', true, false], 'a season is past once its last month is over');
assert.ok(M.oppsFor({ q: 'rfq summer 2027' }).some((o) => o.id === 'o:dwu-flood-2027') && M.asks(M.oppsFor({ state: 'AR' })).length === 0);
assert.ok(M.byId['p:dallas-capital-2027'].opps[0].ask && !M.byId['p:dallas-capital-2027'].opps[0].ask.past, 'on its program, the request that comes first leads');
// what the budget books and council papers name: projects of programs that had none before
['p:garland-cip-2026', 'p:fort-smith-cip-2027', 'p:allen-cip-2027', 'p:celina-cip-2026', 'p:dallas-capital-2027'].forEach((id) => assert.ok(M.byId[id] && M.byId[id].opps.length >= 5, id + ' has its projects broken out'));
assert.ok(M.byId['p:tra-consultant-pool-2027'].opps.length === 0 && /spring of 2028/.test(M.byId['p:tra-consultant-pool-2027'].p.oppsNote));
assert.deepStrictEqual([M.oppById['o:hou-hirsch'].step, M.oppById['o:hou-hirsch'].costShort, M.oppById['o:gar-greenbrook'].step, M.oppById['o:fs-jenny-lind-extension'].state], ['design', '$25M', 'design', 'AR']);
// a project that a state fund pays for belongs to the town that hires the designer, not to the fund
const clk = M.oppById['o:aw-clarksville'];
assert.deepStrictEqual([clk.client, clk.place, clk.state, clk.v.id, P.oppItem(clk).agency], ['City of Clarksville', 'Clarksville', 'AR', 'p:arkansas-water-bonds-2026', 'City of Clarksville']);
assert.ok(M.oppsFor({ q: 'clarksville' }).some((o) => o.id === 'o:aw-clarksville') && /client, when given/.test(P.oppProblems(ofile({ client: ' ' }), host).join()));
// the steps say what the source says: a design that is still to come, a designer already on board, a list that voters have not decided
assert.deepStrictEqual(P.STEPS.map((x) => x.label), ['Design is ahead', 'Funded, designer not named', 'Partly designed', 'Planned, no approved money', 'Design taken or done']);
assert.ok(M.oppById['o:fay-noland'].step === 'designed' && /Garver/.test(M.oppById['o:fay-noland'].x.stepWhy) && M.oppById['o:nb-blieders-creek'].step === 'idea' && M.oppById['o:rog-stormwater'].step === 'design');
opps.opps.filter((x) => data.programs.some((p) => p.id === x.program && p.stage === 'vote')).forEach((x) => assert.strictEqual(x.step, 'idea', x.id + ': before the vote no money is approved'));
assert.ok(M.oppById['o:dal-peak'].v.p.council === 'dal' && M.oppById['o:hou-central-park'].v.p.council === 'hou', 'Dallas and Houston projects can be looked up in the council records');
assert.ok(M.oppsFor({ type: 'drain' }).every((o) => o.types.indexOf('drain') >= 0) && M.oppsFor({ program: 'p:fw-tip' }).length >= 1);
assert.ok(M.filter({ q: 'risinger' }).some((v) => v.id === 'p:fw-2026-bond'), 'a search for a road finds the program it is in');
// an opportunity as a saved item: an address of its own, the client's sheet as its link, a project cost that is not a fee
const oi = P.oppItem(alt);
assert.deepStrictEqual([oi.id, oi.ids, oi.agency, oi.core, oi.due, oi.rec.stage, oi.rec.state, oi.type, oi.typeLabel, oi.dateText], ['o:fw-altamesa-east', ['o:fw-altamesa-east'], 'City of Fort Worth', true, null, 'program', 'TX', 'road', 'Roads & bridges', 'Design is ahead']);
assert.ok(/^https:\/\//.test(oi.rec.url) && /whole project/.test(oi.money.long) && /Not a fee/.test(oi.money.long) && oi.opp === alt);
assert.strictEqual(P.build(data, feeds, signals, '2027-03-20', opps).oppById['o:fw-altamesa-east'].stale, true, 'an opportunity checked long ago is shown with a caution');
assert.deepStrictEqual(P.build(data, feeds, signals, '2026-12-29').opps, [], 'without the opportunities file the programs still show');
// every step has its place on the road from money to construction
P.STEPS.forEach((x) => assert.ok(P.TRACK_AT[x.id] && P.TRACK_AT[x.id].length === P.TRACK.length, x.id));

// ---- the drawings of an opportunity: the facts as stated, BonRadar's reading under its own name, the council records looked up
const UI = require('./programs-ui.js');
assert.ok(UI.VIEWS.map((x) => x[0]).join() === 'programs,opps,council,projects');
const facts = UI.oppFacts(alt), readingHtml = UI.oppReading(alt);
assert.ok(/data-goto="p:fw-2026-bond"/.test(facts) && /\$137M<\/b> in fiscal 2034 dollars\. The client's estimate for the whole project, not a fee\./.test(facts) && /Council District 8/.test(facts), facts.slice(0, 400));
assert.ok(/BonRadar's reading/.test(readingHtml) && /not a statement by the client/.test(readingHtml), 'the reading is named as BonRadar\'s own');
alt.x.reading.forEach((t) => assert.ok(facts.indexOf(t.slice(0, 30)) < 0, 'the reading is kept out of the facts'));
assert.ok(/ot-done[\s\S]*ot-now[\s\S]*ot-todo/.test(UI.oppStatus(alt)), 'design ahead: money done, the designer next');
const held = { id: 'fw', client: 'City of Fort Worth', court: 'City Council', n: 504, from: '2022-01-11', to: '2026-12-08', rows: [] };
assert.ok(/No record found\./.test(UI.oppRecords(alt, held, [], 'in', M)) && /not proof/.test(UI.oppRecords(alt, held, [], 'in', M)) && /January 2022 to December 2026/.test(UI.oppRecords(alt, held, [], 'in', M)));
const one = Object.assign({}, held, { rows: [{ date: '2022-06-14', firms: ['AECOM Technical Services, Inc.'], kind: 'award', amount: 1520753, title: 'Authorize Execution of an Engineering Services Agreement', url: 'https://x.gov/item', open: false }] });
assert.ok(/AECOM Technical Services, Inc\.<\/b> · \$1\.5M · June 14, 2022 · approved/.test(UI.oppRecords(alt, one, [], 'in', M)) && /another part of the same road/.test(UI.oppRecords(alt, one, [], 'in', M)));
assert.ok(/fills in by itself/.test(UI.oppRecords(alt, null, [], 'loading', M)) && /did not download/.test(UI.oppRecords(alt, null, [], 'none', M)) && /does not read this client/.test(UI.oppRecords(alt, null, [], 'in', M)));
assert.ok(alt.x.facts.every((f) => UI.oppSources(alt).indexOf(f.url.replace(/&/g, '&amp;')) >= 0), 'every fact keeps its link on the page');
assert.ok(/data-estate="AR"/.test(UI.stateChips(st, '')) && /Show all states/.test(UI.stateChips(st, 'AR')) && UI.stateChips([st[0]], '') === '');
assert.ok(/data-goto="p:twdb-fif-2026"/.test(UI.ahead(M, M.list)) && /in 66 days/.test(UI.ahead(M, M.list)));
assert.ok(/opportunities inside/.test(UI.cardLine(fwb)) && /Opportunities inside <span>\d+<\/span>/.test(UI.sheetFacts(fwb, M)) && /data-goto="o:fw-altamesa-east"/.test(UI.sheetFacts(fwb, M)));
assert.ok(/Request planned for spring 2027<\/span>/.test(UI.sheetFacts(M.byId['p:dallas-capital-2027'], M)) && /Request was planned for fall 2026<\/span>/.test(UI.sheetFacts(M.byId['p:dallas-capital-2027'], M)), 'the program page gives each request its season');
// a citywide program line is not a project: no project cost, so it neither leads the list by size nor adds to the sums; its page says what the plan holds
const line = M.oppById['o:hou-ww-force-mains'];
assert.ok(line.cost === 0 && line.x.cost === null && /<dt>Project cost<\/dt><dd>A citywide program line, not one project: \$115,104,000 of design and construction over the five years, of which \$30,000,000 is design\.<\/dd>/.test(UI.oppFacts(line)) && /Not stated in the sources read\./.test(UI.oppFacts(flood27)));
opps.opps.filter((x) => /citywide/.test(x.name)).forEach((x) => assert.ok(x.cost === null && /not one project/.test(x.costNote || ''), x.id + ': a citywide line carries no project cost'));
// an announced request: the season on the card, a list of its own in the head, and the client's words on the page
assert.ok(/w-ask"[^>]*><b>RFQ<\/b><span>summer 2027<\/span>/.test(UI.oppWhen(flood27)) && /w-askpast/.test(UI.oppWhen(trick)) && !/w-ask/.test(UI.oppWhen(alt)));
const ah = UI.asksAhead(M, M.opps);
assert.ok(new RegExp('Requests the clients have announced <span>' + asks.length + '</span>').test(ah) && /Such dates move\./.test(ah) && /data-goto="o:dwu-flood-2027"><span class="ead"><b>Summer<\/b><i>2027<\/i>/.test(ah), ah.slice(0, 900));
assert.ok(ah.split('<details>')[0].split('<li>').length - 1 === 6 && new RegExp('<summary>Show the other ' + (asks.length - 6) + '</summary>').test(ah) && /class="ead past"><b>Fall<\/b><i>2026<\/i>[\s\S]*that season has passed/.test(ah), 'six show, the rest open with one tap');
assert.ok(UI.asksAhead(M, M.oppsFor({ state: 'AR' })) === '' && ah.indexOf('not out yet') < 0, 'no claim that a request is not out: BonRadar does not read that site');
assert.ok(/<b>Request planned for summer 2027<\/b>/.test(UI.oppStatus(flood27)) && /<dt>Request for qualifications<\/dt><dd><b>Planned for summer 2027<\/b>, on the client's own list of upcoming work\. A plan, not a promise/.test(UI.oppFacts(flood27)));
assert.ok(/<b>Request was planned for fall 2026<\/b>/.test(UI.oppStatus(trick)) && /<b>Was planned for fall 2026\.<\/b> That season has passed\./.test(UI.oppFacts(trick)) && !/Request for qualifications<\/dt>/.test(UI.oppFacts(alt)));
// a program with no project pages says why, on its own screen and in the head of the list
const plano = M.byId['p:plano-2025-bond'], ohead = UI.oppsHead(M, M.opps, M.opps, { type: '', state: '', states: M.states(M.opps) });
assert.ok(ohead.indexOf(ah) > 0, 'the announced requests stand in the head of the Opportunities view');
assert.ok(plano.opps.length === 0 && /No single projects broken out\.<\/b> The city publishes spending categories only/.test(UI.sheetFacts(plano, M)), 'no projects: the reason is on the program');
assert.ok(new RegExp('<b>' + M.opps.length + ' projects from ' + withOpps.size + ' of the ' + M.size + ' programs</b>').test(ohead) && /programs with no project pages<\/b>, and why/.test(ohead) && /data-goto="p:plano-2025-bond">City of Plano<\/button>, 2025 Bond Program: The city publishes spending categories only/.test(ohead), ohead.slice(-600));
// the note is shown on the program and in the head of the list, so it cannot point "above"
data.programs.forEach((p) => assert.ok(!/\babove\b/i.test(p.oppsNote || ''), p.id + ': the note on project pages reads the same in both places'));
assert.ok(!/each month/.test(UI.sheetFacts(plano, M)), 'a program page promises no check that is not arranged');
// the council view, before its first reading, says that nothing is wrong
const unread = P.build(data, feeds, { sources: { fw: { client: 'City of Fort Worth', ok: false } }, signals: [] }, '2026-12-29', opps);
assert.ok(/Nothing is wrong/.test(UI.councilHead(unread, [], [], {})) && !/\b0 early signs/.test(UI.councilHead(unread, [], [], {})) && /Programs and Opportunities are filled now/.test(UI.councilList(unread, [], {})));

// ---- "Has a firm been hired for it?": the council's records that name a project, looked up in the Intel room's award records
const I = require('./intel.js');
const im = I.build({ firms: [], recs: [] }, [{ sources: { fw: { client: 'City of Fort Worth', court: 'City Council', site: 'x.legistar.com' }, hc: { client: 'Harris County' } }, firms: ['AECOM', 'TNP'], awards: [
  { c: 'fw', t: '2022-06-14', f: [0], k: 'award', a: 1520753, x: 'Engineering Services Agreement for Meacham Boulevard', id: 'fw:1', g: 'abc' },
  { c: 'fw', t: '2023-02-14', f: [1], k: 'amendment', a: 10, x: 'Engineering Agreement for Bonds Ranch Lift Station', id: 'fw:2' },
  { c: 'hc', t: '2024-02-14', f: [1], k: 'award', a: 10, x: 'Meacham study' }] }], null);
const nm = im.named('fw', ['meacham']);
assert.deepStrictEqual([nm.n, nm.from, nm.to, nm.rows.length, nm.rows[0].firms, nm.rows[0].amount, nm.client, nm.court], [2, '2022-06-14', '2023-02-14', 1, ['AECOM'], 1520753, 'City of Fort Worth', 'City Council']);
assert.ok(/x\.legistar\.com\/LegislationDetail\.aspx\?ID=1&GUID=abc/.test(nm.rows[0].url), 'a record links to its own page');
assert.deepStrictEqual(im.named('fw', ['bonds ranch road', 'bonds ranch rd']).rows, [], 'a lift station is not the road');
assert.strictEqual(im.named('zz', ['meacham']), null, 'a client whose records BonRadar does not hold: no answer, not "none"');
assert.ok(/1 record of the City Council that hires a firm and names this project/.test(UI.oppRecords(alt, nm, [], 'in', M)));

// ---- Houston's capital projects: rows of the city's map service -> one line per project that is in design
const row = (o) => (Object.assign({ CIP_NO: 'M-410041-0002', PROJ_NO: 'M-410041-0002-3', PRO_TYPE: 'Stormwater', PRO_DESC: 'Kuhlman Gully Detention Basin', STAGE: 'E', CONST_STAR: Date.UTC(2029, 5, 24), CONST_END: Date.UTC(2030, 6, 24), MOD_DATE: Date.UTC(2026, 11, 28), COUN_DIST: 'I', tableName: 'Stormwater' }, o));
const rows = [row({}), row({ tableName: 'Street and Traffic', PRO_DESC: 'Kuhlman Gully: paving', CONST_STAR: Date.UTC(2029, 8, 1) }),
  row({ CIP_NO: 'S-000500-0200', tableName: 'Water', PRO_DESC: 'Water Line Replacement in Briargrove Area', STAGE: 'C', CONST_STAR: Date.UTC(2026, 2, 1) }),
  row({ CIP_NO: 'N-100020-0001', tableName: 'Street and Traffic', PRO_DESC: 'Hillcroft Avenue Reconstruction', CONST_STAR: Date.UTC(2026, 5, 1), CONST_END: null, COUN_DIST: 'J' }),
  row({ CIP_NO: 'R-000265-0150', tableName: 'Wastewater', PRO_DESC: 'Lift Station Renewal: Westpark', CONST_STAR: null, CONST_END: null })];
const hp = BP.houstonProjects(rows, '2026-12-29');
assert.deepStrictEqual([hp.rows, hp.design, hp.building], [5, 4, 1]);
assert.deepStrictEqual(hp.projects.map((p) => [p.no, p.k, p.n, p.cs || null, !!p.late]), [['M-410041-0002', 'drain', 2, '2029-06-24', false], ['R-000265-0150', 'water', 1, null, false], ['N-100020-0001', 'road', 1, '2026-06-01', true]],
  'rows of one project are one line, named after its drainage row; a project under construction is left out; soonest start first, a start that has passed last');
assert.strictEqual(hp.projects[0].t, 'Kuhlman Gully Detention Basin');
// the shipped file: whole, whether or not the last read worked (a failed read keeps the earlier projects and says so)
assert.ok(feeds.feeds['houston-cip'].projects.every((p) => p.no && p.t && /^(drain|water|road)$/.test(p.k)), 'the shipped project file is whole');
(signals.signals || []).forEach((s) => assert.ok(s.id && s.c && /^\d{4}-\d{2}-\d{2}$/.test(s.t) && P.SIGNAL_KINDS[s.k] && s.x && /^https:\/\//.test(s.u), 'a shipped agenda item is whole: ' + JSON.stringify(s).slice(0, 120)));
Object.keys(signals.sources || {}).forEach((c) => assert.ok(signals.sources[c].client && /^https:\/\//.test(signals.sources[c].page), 'a council source names its client and page'));

// ---- early signs in agenda wording: what is one, of which kind, and what is not
const kind = (t) => { const s = CS.classify(t); return s ? s.k + '/' + s.w : null; };
assert.strictEqual(kind('Request for approval of an order calling a bond election to be held on November 2, 2027, for road, drainage and park propositions.'), 'bond/drain');
assert.strictEqual(kind('(ALL) Adopt Resolution Appointing Members to the 2030 Bond Program Citizens Bond Committee'), 'bond/other');
assert.strictEqual(kind('Approve a resolution directing publication of the notice of intention to issue City of Austin Certificates of Obligation, Series 2027, in an amount not to exceed $85,000,000'), 'bond/other');
assert.strictEqual(kind('MOTION to adopt the Fiscal Years 2028-2032 Capital Improvement Plan and establish a charge of $75.00 for the adopted CIP documents'), 'plan/other');
assert.strictEqual(kind('(ALL) Adopt the 2027 Stormwater Master Plan Update as a Guide for Future Drainage Capital Projects'), 'plan/drain');
assert.strictEqual(kind('Request by the Flood Control District for approval to submit a grant application to the Texas Water Development Board Flood Infrastructure Fund for the Greens Bayou mid-reach channel conveyance improvements project.'), 'grant/drain');
assert.strictEqual(kind('(CD 2) Authorize Acceptance of a Grant from the Federal Highway Administration through the Texas Department of Transportation in the Amount of $4,000,000.00 for the NE 28th Street Intersection Improvements Project, and Amend the Fiscal Years 2027-2031 Capital Improvement Program'), 'grant/road');
assert.strictEqual(kind('Request for approval of an interlocal agreement with the City of Pasadena for the design and construction of drainage improvements along Burke Road, Precinct 2.'), 'fund/drain');
assert.strictEqual(kind('(CD 7) Authorize Execution of an Advance Funding Agreement with the Texas Department of Transportation in the Amount of $12,400,000.00 for the Avondale Haslet Road Widening Project (2022 Bond Program)'), 'fund/road');
assert.strictEqual(kind('ORDINANCE approving and authorizing Interlocal Agreement between City of Houston and HARRIS COUNTY FLOOD CONTROL DISTRICT for the Inwood Forest Stormwater Detention Basin Project'), 'fund/drain');
assert.strictEqual(kind('Request for authorization to advertise a request for qualifications for professional engineering services for the Hardy Toll Road downtown connector.'), 'rfq/road');
assert.strictEqual(kind('Request for approval to accept the preliminary engineering report for the Cypress Creek stormwater detention basin program.'), 'study/drain');
[ // a firm is hired: an award, not an early sign
  'Request for approval to execute an agreement with Halff Associates, Inc. in the amount of $500,000.00 for Professional Engineering Services for the Greens Bayou drainage master plan update, Precinct 1.',
  'Request for approval to negotiate with Clark Condon for Professional Landscape Architecture Services in connection with Hike and Bike Trail Master Plan - 2022',
  'Authorize negotiation and execution of a contract with Freese and Nichols, Inc. to update the Watershed Protection master plan in an amount not to exceed $2,000,000.',
  // where the money comes from is not what is decided
  '(CD 5) Adopt Appropriation Ordinance in the Amount of $350,000.00 in the 2022 Bond Program Fund for the Randol Mill Road Project, and Amend the Fiscal Years 2027-2031 Capital Improvement Program',
  'Authorize a construction services contract with Tiseo Paving Company for street reconstruction - Not to exceed $4,100,000.00 - Financing: Street and Transportation (A) Fund (2024 General Obligation Bond Fund)',
  // agreements and grants that build nothing
  'Request for approval of an interlocal agreement with the City of Houston for law enforcement services in Precinct 4.',
  'Authorize acceptance of a grant from the Texas Department of State Health Services for immunization outreach.',
  'Approve the minutes of the December 3, 2026 council meeting.'
].forEach((t) => assert.strictEqual(kind(t), null, 'not an early sign: ' + t.slice(0, 70)));
// the award records the app already holds are contracts with firms: none of them is an early sign
const awards = read('local-awards.json').awards;
assert.ok(awards.filter((a) => CS.classify(a.x)).length <= awards.length / 200, 'award records are not mistaken for early signs (at most 1 in 200, so one odd title cannot stop a weekly refresh)');

// ---- the first real reading (2026-12-30) kept about 40 items in 130 that are no early signs. Their wording, as the councils wrote it:
// land taken for a project, a grant's dates moved, a regular report, a builder picked on price, a storm's costs paid back
[
  'Approve a resolution authorizing the filing of eminent domain proceedings and payment to acquire the property interests needed in support of Austin Energy\'s Capital Express Central Structure Relocation Project for the public use of relocating various transmission structures along Interstate 35. Funding: $250,000 is available in the Capital Budget of Austin Energy; a grant application to the Texas Department of Transportation was accepted.',
  'Request by the Flood Control District for approval to accept an amendment to an agreement with the Texas Division of Emergency Management to extend the period of performance to April 1, 2028, for the Federal Emergency Management Agency Pre-Disaster Mitigation Grant (Sims Bayou Watershed, Bond ID C-09).',
  'Request by the Flood Control District for approval to accept an amendment to an agreement with the Federal Emergency Management Agency to extend the grant end date to September 30, 2028, and reallocate budget for the Cooperating Technical Partners Program grant for flood mapping.',
  'Transmittal by Harris County Hospital District dba Harris Health of a quarterly update on the 2023 Voted Bond Program and Strategic Facilities Capital Plan, reflecting updates and activity as of Q4 of fiscal year 2026.',
  'Adopt Water and Wastewater Capital Improvement Plan Semi-Annual Progress Report on the Collection and Expense of Water and Wastewater Impact Fees for the Time Period from January 1, 2026 to June 30, 2026',
  'Transmittal by the Office of the Purchasing Agent of an award of a Community Development Block Grant Disaster Recovery (CDBG-DR) project on the basis of lowest priced proposal meeting requirements for drainage improvements in Precinct 2.',
  'Approve an ordinance amending the Fiscal Year 2026-2027 Operating Budget Special Revenue Fund to accept and appropriate Federal Emergency Management Agency Public Assistance grant funds from the Texas Department of Emergency Management in the amounts of $150,368 for Winter Storm Uri expenses and $191,000 for street and drainage debris expenses.',
  // not works: enforcement and upkeep grants
  'Authorize (1) the application for and acceptance of a grant from the National Highway Traffic Safety Administration through the Texas Department of Transportation (TxDOT) for the Selective Traffic Enforcement Program (STEP) Comprehensive 2027 in the amount of $870,000.00',
  'Authorize the (1) acceptance of the FY 2027 grant from the Texas Department of Transportation (TxDOT) Aviation Division for TxDOT FY27 Routine Airport Maintenance Program Grant Fund in the amount of $100,000.00 for the annual Routine Airport Maintenance Program Project at Dallas Executive Airport',
  // Fort Worth's bookkeeping at the end of a money item is not a capital plan
  'Adopt Ordinances Appropriating $930,000.00 for the Emergency Medical Services Facilities Programmable Capital Project, and Amend the Fiscal Year 2027 Adopted Budget and Fiscal Years 2027-2031 Capital Improvement Program',
  'Accept Tarrant Regional Water District Reimbursement in an Amount Up to $2,528,683.15 in Relation to the Fort Worth Central City Expenditures Incurred by the City of Fort Worth Water Department and Adopt Appropriation Ordinances to Effect a Portion of Water\'s Fiscal Years 2027-2031 Capital Improvement Program',
  'Accept Funds from the Sale of Platted Lake Worth Lots in the Amount of $115,000.00, Authorize the Use of Funds from the Water and Sewer Fund, Adopt Appropriation Ordinances, and Amend the Fiscal Year 2026 Adopted Budget to Effect a Portion of Water\'s Contribution to the Fiscal Years 2026-2030 Capital Improvement Program',
  // a named firm is hired or paid: "No. 6" and "$366,750.00" do not end the sentence, and a firm need not end in "Inc."
  'Authorize Execution of Amendment No. 6 to an Engineering Agreement with Brown and Caldwell in the Amount of $366,750.00 for a Revised Contract Amount of $10,908,127.00 for the Emerging Contaminants Treatment Study Project and Adopt Appropriation Ordinance to Effect a Portion of Water\'s Contribution to the Fiscal Years 2027-2031 Capital Improvement Program',
  'Authorize Execution of a Professional Services Agreement in the Amount of $16,040,906.00 with CDM Smith, Inc. for Construction Management During Construction of the Mary\'s Creek Water Reclamation Facility and Adopt Appropriation Ordinance to Effect a Portion of Water\'s Contribution to the Fiscal Years 2027-2031 Capital Improvement Program',
  'Authorize Execution of Amendment No. 5 to City Secretary Contract No. 55468 in an Annual Amount Up to $2,300,000.00 with Insight Global, LLC for Professional Consulting Services Related to a New Customer Information System for the Water Department, and Amend the Fiscal Years 2027-2031 Capital Improvement Program',
  'Ratify Emergency Contracts with William J. Schultz, Inc. dba Circle C Construction Company and Winston Electric, Inc. dba Acme Electric Company, in the Final Amounts of $588,424.30 and $331,900.00, Respectively, for the Emergency 84-inch Raw Water Line Repairs at Rolling Hills Water Treatment Plant and Amend the Fiscal Years 2026-2030 Capital Improvement Program'
].forEach((t) => assert.strictEqual(kind(t), null, 'not an early sign: ' + t.slice(0, 90)));
// and what that reading rightly kept still stands
assert.strictEqual(kind('Request for approval to execute an Interlocal Agreement with the City of Friendswood to evaluate potential drainage and roadway improvements along Bay Area Boulevard from FM 528 to Grissom Road, including geotechnical, engineering, drainage, pavement, and feasibility studies, UPIN 26102MF3YG01, Precinct 2.'), 'fund/drain');
assert.strictEqual(kind('Request for approval to advertise for professional planning and schematic design services to conduct feasibility studies for potential corridors in the northeast area of Harris County to address economic growth in the area (Precincts 1 & 3).'), 'study/road');
assert.strictEqual(kind('Adopt a Resolution Authorizing Execution of an Advance Funding Agreement with the Texas Department of Transportation in the Amount Up to $24,455,499.00 with Local Participation in the Amount of $9,391,500.00, Plus Cost Overruns, for the East Altamesa- Sublett Connector Major Roadway Project, Adopt Appropriation Ordinance, and Amend the Fiscal Year 2027 Adopted Budget and Fiscal Years 2027-2031 Capital Improvement Program'), 'fund/road');
assert.strictEqual(kind('Request by the Flood Control District for approval to accept from the Texas Water Development Board grant funds in the amount of $13,000,000, with a required match of $15,000,000, for the Flood Infrastructure Fund - SAFER Study grant.'), 'grant/drain');
assert.strictEqual(kind('RESOLUTION approving and authorizing the Submission of a Financial Assistance Application under the Texas Water Development Board\'s Clean Water State Revolving Fund Program for the City\'s Northbelt Wastewater Treatment Plant Improvements and Expansion Project'), 'grant/water');
assert.strictEqual(kind('Conduct a Public Hearing and Approve Amendment to the Master Transportation Plan to Realign Portions of Walsh Avenue and Mad Canyon Road on the Master Roadway Network'), 'plan/road');
// where the money comes from, at the end of an Austin or Dallas item, does not decide the kind: an advance funding agreement is cost sharing, not a capital plan
assert.strictEqual(kind('Approve an ordinance authorizing negotiation and execution of an Advanced Funding Agreement with the Texas Department of Transportation for the design and construction of a boardwalk segment on the south bank of Lady Bird Lake, to connect to the Ann and Roy Butler Hike and Bike Trail. Funding: $3,000,000 is available in the Capital Budget of the Parks and Recreation Department.'), 'fund/road');
assert.strictEqual(kind('Authorize an Interlocal Agreement between the City of Dallas, North Texas Municipal Water District, Tarrant Regional Water District, Upper Trinity Regional Water District, and the City of Irving for Regional Water Supply Planning Studies - Not to exceed $83,125.00 - Financing: Water Construction Fund'), 'fund/water');

// one Houston agenda: every numbered item, in the city's style
const houHtml = '<div><p>AGENDA - COUNCIL MEETING Tuesday, January 12, 2027</p><table><tr><td>1.</td><td>PUBLIC HEARING regarding the designation of a reinvestment zone</td></tr>' +
  '<tr><td>14.</td><td>ORDINANCE approving and authorizing Interlocal Agreement between City of Houston and HARRIS COUNTY FLOOD CONTROL DISTRICT for the Inwood Forest Stormwater Detention Basin Project - DISTRICT A - PECK</td></tr><tr><td>Ordinance Report</td></tr>' +
  '<tr><td>15.</td><td>ORDINANCE appropriating $2,400,000.00 out of Dedicated Drainage and Street Renewal Capital Fund; awarding contract to REYTEC CONSTRUCTION RESOURCES, INC for Wastewater Collection System Rehabilitation</td></tr>' +
  '<tr><td>16.</td><td>MOTION to adopt the Fiscal Years 2028-2032 Capital Improvement Plan</td></tr></table></div>';
assert.deepStrictEqual(CS.houstonItems(houHtml).map((i) => i.n), [1, 14, 15, 16]);
assert.ok(/^ORDINANCE approving .* DISTRICT A - PECK$/.test(CS.houstonItems(houHtml)[1].text), 'the wording, without the report link under it');

// a record: the item's wording, its day, its link; not approved items are left out; a firm's contract is not a signal
const made = CS.make({ c: 'hc', date: '2026-12-17', n: 41, text: 'Request for approval of an interlocal agreement with the City of Pasadena for the design and construction of drainage improvements along Burke Road, Precinct 2.', url: 'https://x/agenda', ok: null, meeting: '413000', dept: 'County Engineer' }, '2026-12-29');
assert.deepStrictEqual(made, { id: 'hc:413000:41', c: 'hc', t: '2026-12-17', k: 'fund', w: 'drain', x: 'Request for approval of an interlocal agreement with the City of Pasadena for the design and construction of drainage improvements along Burke Road, Precinct 2.', u: 'https://x/agenda', m: '413000', d: 'County Engineer', p: 1 });
assert.strictEqual(CS.make({ c: 'hc', date: '2026-12-17', n: 41, text: made.x, url: 'u', ok: false, meeting: '413000' }, '2026-12-29'), null, 'an item the court did not approve is not kept');
assert.strictEqual(CS.make({ c: 'fw', date: '2027-01-12', n: '27-0010', text: '(CD 7) ' + made.x, url: 'u', ok: null, meeting: '20270112' }, '2026-12-29').up, 1, 'a meeting that is still ahead is marked');
assert.ok(!/^\(CD/.test(CS.make({ c: 'fw', date: '2027-01-12', n: '27-0010', text: '(CD 7) ' + made.x, url: 'u', ok: null, meeting: '20270112' }, '2026-12-29').x), 'the council district tag is not part of the wording');
// kept between runs: a meeting read again replaces its earlier items (a withdrawn item goes away); old ones age out
const older = { id: 'hc:400000:3', c: 'hc', t: '2026-03-01', k: 'fund', w: 'road', x: 'old', u: 'u', m: '400000' }, gone = { id: 'hc:413000:99', c: 'hc', t: '2026-12-17', k: 'grant', w: 'drain', x: 'withdrawn', u: 'u', m: '413000', p: 1 };
const other = { id: 'fw:20261208:26-1200', c: 'fw', t: '2026-12-08', k: 'plan', w: 'drain', x: 'Adopt the 2027 Stormwater Master Plan', u: 'u', m: '20261208', p: 1 };
const approved = Object.assign({}, made); delete approved.p;
assert.deepStrictEqual(CS.merge([older, gone, other, made], [approved], { hc: { 413000: 1 } }, '2026-12-29').map((s) => s.id + (s.p ? ' agenda' : '')), ['hc:413000:41', 'fw:20261208:26-1200 agenda'],
  'newest first; the meeting read again now says approved and lost its withdrawn item; a signal older than ' + CS.KEEP_DAYS + ' days is dropped');
// signals kept from an earlier run are held to today's rules, as far as their kept words tell: what is never a sign goes, a kind that
// the words now give stands, a "plan" whose plan is not in the kept words goes (it was bookkeeping past the cut), the rest stays
const keptS = (k, x) => ({ id: 'fw:20261208:' + x.length, c: 'fw', t: '2026-12-08', k, w: 'road', x, u: 'u', m: '20261208', p: 1 });
assert.strictEqual(CS.again(keptS('grant', 'Approve a resolution authorizing the filing of eminent domain proceedings and payment to acquire the property interests needed for a road project …')), null);
assert.strictEqual(CS.again(keptS('plan', 'Authorize the Sale of City Fee-Owned Properties, Located at 900, 908, 910 Monroe Street and the Property Known as the "Motor Pool Lot" …')), null);
assert.strictEqual(CS.again(keptS('plan', 'Authorize Execution of Amendment No. 6 to an Engineering Agreement with Brown and Caldwell in the Amount of $366,750.00 for the Treatment Study Project …')), null);
assert.deepStrictEqual([CS.again(keptS('plan', 'Approve an ordinance authorizing negotiation and execution of an Advanced Funding Agreement with the Texas Department of Transportation for the design and construction of a boardwalk segment to connect to the Butler Hike and Bike Trail for a to …')).k], ['fund']);
const cutShort = keptS('fund', 'ORDINANCE 1) appropriating $154,020.00 from Parks Special Fund for transfer to Public Works and Engineering; 2) approving and authorizing Interlocal Agreement among City of Houston, Texas, SOUTH POST OAK REDEVELOPMENT AUTHORITY …');
assert.strictEqual(CS.again(cutShort), cutShort, 'a signal whose deciding words lie past the cut stays until its meeting is read again');
assert.ok(CS.RULES_VERSION >= 2);

// ---- a whole run, with made-up pages standing in for the five sites
const hcRow = (id, day) => '<tr>\n<td>\n<a target="_blank" href="/videos/' + id + '">Commissioners Court</a>\n</td>\n<td nowrap>\n  ' + day + '\n</td>\n<td>\n<a target="_blank" href="/videos/' + id + '/agenda">Agenda</a>\n</td>\n</tr>';
const hcAgenda = (day) => 'Harris County, Texas\n\n                                  Commissioners Court\n                                        Agenda\nThursday, ' + day + '                    9:00 AM\n\nCounty Engineer\n\n' +
  '      1.   Request for approval of an interlocal agreement with the City of Pasadena for    26-9001\n           the design and construction of drainage improvements along Burke Road,\n           Precinct 2.\n\n' +
  '      2.   Request for approval to execute an agreement with Zarinkelk Engineering          26-9002\n           Services, Inc. in the amount of $146,492.00 for Professional Engineering\n           Services in connection with a drainage study, Precinct 3.\n\n' +
  'Flood Control District\n\n      3.   Request for approval to submit a grant application to the Texas Water            26-9003\n           Development Board Flood Infrastructure Fund for the Greens Bayou channel\n           conveyance improvements project.\n';
const hcResults = 'Results of the Commissioners Court Meeting of 12-03-26\n All agenda items approved as presented with the following exceptions:\n   Page     Item     Department                    Exception\n    2        3       Flood Control District        No Action\n';
const fwPage = '<a href="/files/assets/public/v/2/city-secretary/documents/calendar/2027-agendas/city-council/01-12-2027-council-meeting.pdf">Agenda</a>';
const fwAgenda = '      City Council Meeting\n                 AGENDA\nTO BE HELD AT 6:00 pm, Tuesday January 12, 2027\n\n7.1     GENERAL - CONSENT ITEMS\n\n' +
  '7.1.2   (M&C 27-0010) Advance Funding Agreement for Avondale Haslet Road\n\n        (CD 7) Authorize Execution of an Advance Funding Agreement with the Texas Department of\n        Transportation in the Amount of $12,400,000.00 for the Avondale Haslet Road Widening\n        Project (2022 Bond Program)\n\n' +
  '7.1.3   (M&C 27-0011) Engineering Agreement\n\n        (CD 9) Authorize Execution of an Engineering Agreement with Stream Water Group, Inc.,\n        in the Amount of $753,560.00 for Water and Sewer Replacement and Amend the Fiscal Years\n        2027-2031 Capital Improvement Program\n';
const ausItem = (n, day, t) => '<h3 class="edims">Item ' + n + ' - ' + day + '</h3> <p class="edims">' + t + '</p> <h4 class="edims"><b>Work Papers and Other Backup Documentation</b></h4>';
const ausPage = '<h1>Regular Meeting</h1><p><a href="https://services.austintexas.gov/council_meetings/action_notes.cfm?mid=1540">Actions Taken</a></p>' + ausItem(7, 'December 10, 2026', 'Approve an ordinance amending the Austin Strategic Mobility Plan to add roadway segments.') + ausItem(8, 'December 10, 2026', 'Approve a resolution relating to animal services.');
const ausActions = '<p>7. Approve an ordinance amending the Austin Strategic Mobility Plan to add roadway segments.<br>Approved on Consent</p>';
const dalRow = { date: '2026-11-11T00:00:00.000', agenda_item_number: '31', item_type: 'AGENDA', final_action_taken: 'APPROVED', agenda_id: '111126_AG_31', agenda_item_description: 'Authorize an Interlocal Agreement with Dallas County for the design and construction of paving and drainage improvements on Military Parkway - Financing: Street and Transportation (A) Fund' };
const asked = [];
const io = {
  json: async (u) => { asked.push(u); if (/ListArchivedMeetings\?year=2026/.test(u)) return []; if (/ListArchivedMeetings\?year=2027/.test(u)) throw new Error('HTTP 404 ' + u);
    if (/ListUpcomingMeetings/.test(u)) return [{ title: 'City Council', committeeId: 1, dateTime: '2027-01-12T09:00:00', documentList: [{ id: 5150, templateName: 'HTML Agenda' }] }, { title: 'Budget Committee', committeeId: 7, dateTime: '2027-01-13T09:00:00', documentList: [{ id: 5151, templateName: 'HTML Agenda' }] }];
    if (/dallasopendata/.test(u)) return [dalRow, dalRow, Object.assign({}, dalRow, { agenda_id: '111126_AG_32', final_action_taken: 'DEFERRED', agenda_item_description: 'Authorize an Interlocal Agreement with Dallas County for the design of drainage improvements on Elam Road' })];
    throw new Error('not expected ' + u); },
  text: async (u) => { asked.push(u); if (/compiledMeetingDocumentFileId=5150/.test(u)) return houHtml; if (/swagit\.com\/views\/54/.test(u)) return '<table>' + hcRow('411405', 'Dec 03, 2026') + hcRow('413000', 'Dec 17, 2026') + '</table>';
    if (/2027-City-Council-Evening-Meetings$/.test(u)) return fwPage; if (/City-Council-(?:Evening|Day)-[Mm]eetings$/.test(u)) return '<p>none</p>';
    if (/2026_master_index$/.test(u)) return '<a href="/council/2026/20261210-reg">Regular</a>'; if (/2027_master_index$/.test(u)) return ''; if (/20261210-reg$/.test(u)) return ausPage; if (/action_notes/.test(u)) return ausActions;
    throw new Error('not expected ' + u); },
  pdf: async (u) => { asked.push(u); if (/411405\/agenda/.test(u)) return hcAgenda('December 3, 2026'); if (/413000\/agenda/.test(u)) return hcAgenda('December 17, 2026'); if (/12-03-26%20exceptions/.test(u)) return hcResults; if (/exceptions\.pdf/.test(u)) throw new Error('HTTP 404 ' + u);
    if (/01-12-2027-council-meeting\.pdf/.test(u)) return fwAgenda; throw new Error('not expected ' + u); }
};
(async () => {
  const now = Date.parse('2026-12-29T12:00:00Z');
  const first = await BS.run(null, io, now), f = first.file, by = {};
  f.signals.forEach((s) => { by[s.id] = s; });
  assert.deepStrictEqual(Object.keys(f.sources), ['hou', 'hc', 'fw', 'aus', 'dal']);
  assert.ok(Object.keys(f.sources).every((c) => f.sources[c].ok && f.sources[c].readAt === f.generatedAt && f.sources[c].client && /^https:/.test(f.sources[c].page)), 'every source read, each with its name and page');
  assert.deepStrictEqual(f.signals.map((s) => [s.id, s.t, s.k, s.w, s.p || 0, s.up || 0]), [
    ['fw:20270112:27-0010', '2027-01-12', 'fund', 'road', 1, 1],
    ['hou:5150:14', '2027-01-12', 'fund', 'drain', 1, 1], ['hou:5150:16', '2027-01-12', 'plan', 'other', 1, 1],
    ['hc:413000:1', '2026-12-17', 'fund', 'drain', 1, 0], ['hc:413000:3', '2026-12-17', 'grant', 'drain', 1, 0],
    ['aus:20261210reg:7', '2026-12-10', 'plan', 'road', 0, 0],
    ['hc:411405:1', '2026-12-03', 'fund', 'drain', 0, 0],
    ['dal:20261111:111126_AG_31', '2026-11-11', 'fund', 'drain', 0, 0]],
  'newest first. Agendas posted ahead are read and marked; a firm\'s contract, a builder\'s contract, a committee\'s agenda and items that build nothing are left out; the grant the court took no action on (Dec 3) and the deferred Dallas item are not kept');
  assert.strictEqual(by['hc:413000:1'].d, 'County Engineer');
  assert.strictEqual(by['aus:20261210reg:7'].u, 'https://www.austintexas.gov/council/2026/20261210-reg#007', 'the link opens the item');
  assert.deepStrictEqual([f.sources.hc.through, f.sources.fw.through, f.sources.hou.through, f.sources.hou.done], ['2026-12-17', '2027-01-12', '2027-01-12', ['5150']]);
  assert.ok(/ond%20election|ond\+election/.test(asked.filter((u) => /dallasopendata/.test(u))[0]) && !/ngineering'/.test(asked.filter((u) => /dallasopendata/.test(u))[0].replace(/%27/g, "'").replace(/%25/g, '').replace('ngineering report', '')), 'Dallas is asked for the early-sign words, not the award words');

  // the next week: Houston's agenda is not asked again; Harris County's last weeks are, and the Clerk has posted Dec 17 by then
  asked.length = 0;
  const io2 = Object.assign({}, io, { pdf: async (u) => (/12-17-26%20exceptions/.test(u) ? hcResults.replace('12-03-26', '12-17-26').replace('3       Flood', '9       Flood') : io.pdf(u)) });
  const second = await BS.run(f, io2, now + 7 * 864e5), by2 = {};
  second.file.signals.forEach((s) => { by2[s.id] = s; });
  assert.ok(!asked.some((u) => /compiledMeetingDocumentFileId/.test(u)), 'an agenda that gives no outcome is read once');
  assert.deepStrictEqual([by2['hc:413000:1'].p, by2['hc:413000:3'].p, by2['hou:5150:14'].p, by2['fw:20270112:27-0010'].up], [undefined, undefined, 1, 1], 'Dec 17 now says approved; what was read before is kept');
  assert.strictEqual(second.file.signals.length, f.signals.length);

  // a site that refuses the reader: its earlier signals stay, the source says it was not read, the run does not fail
  const io3 = Object.assign({}, io2, { text: async (u) => { if (/swagit/.test(u)) throw new Error('HTTP 403 ' + u); return io2.text(u); } });
  const third = await BS.run(second.file, io3, now + 15 * 864e5);
  assert.deepStrictEqual([third.file.sources.hc.ok, third.file.sources.hc.blocked, third.file.sources.hc.readAt, third.file.sources.hc.through], [false, true, second.file.sources.hc.readAt, '2026-12-17']);
  assert.ok(/^HTTP 403/.test(third.file.sources.hc.error) && third.file.signals.some((s) => s.id === 'hc:413000:1') && third.file.sources.aus.ok);
  assert.strictEqual(third.file.signals.filter((s) => s.up).length, 0, 'a meeting that has been held is no longer "ahead"');

  // the rules changed since a source was last read: its whole window is read again, Houston's agenda included, and what the old rules
  // kept wrongly goes. A source that is refused on that run keeps its old mark, so it is read again in full the next time.
  asked.length = 0;
  const oldRules = JSON.parse(JSON.stringify(second.file));
  Object.keys(oldRules.sources).forEach((c) => { delete oldRules.sources[c].rules; });
  oldRules.signals.push({ id: 'hou:5150:99', c: 'hou', t: '2027-01-12', k: 'plan', w: 'other', x: 'ORDINANCE appropriating $1,000,000.00 for a fire station', u: 'u', m: '5150', p: 1 });
  const renewed = await BS.run(oldRules, io3, now + 8 * 864e5);
  assert.ok(asked.some((u) => /compiledMeetingDocumentFileId=5150/.test(u)), 'new rules: an agenda read once is read again');
  assert.ok(!renewed.file.signals.some((s) => s.id === 'hou:5150:99') && renewed.file.signals.some((s) => s.id === 'hou:5150:14'));
  assert.deepStrictEqual([renewed.file.sources.hou.rules, renewed.file.sources.fw.rules, renewed.file.sources.hc.rules, renewed.file.sources.hc.ok], [CS.RULES_VERSION, CS.RULES_VERSION, undefined, false]);
  assert.strictEqual(f.sources.hou.rules, CS.RULES_VERSION, 'a source says under which rules it was read');

  // ---- the model reads the signals: newest first, by client for a program, by kind and by words
  const M2 = P.build(data, feeds, f, '2026-12-29');
  assert.strictEqual(M2.signals.length, 8);
  assert.deepStrictEqual(M2.signalsFor({ kind: 'grant' }).map((s) => s.id), ['hc:413000:3']);
  assert.deepStrictEqual(M2.signalsFor({ q: 'pasadena' }).map((s) => s.id), ['hc:413000:1', 'hc:411405:1']);
  assert.deepStrictEqual(M2.signalsFor({ where: 'national' }), [], 'every council read today is in Texas');
  assert.deepStrictEqual(M2.byId['p:houston-cip-2027'].signals.map((s) => s.id), ['hou:5150:14', 'hou:5150:16'], 'a program shows its own client\'s agenda items');
  assert.ok(M2.byId['p:fw-2026-bond'].signals.length === 1 && M2.byId['p:sa-2027-bond'].signals.length === 0);
  console.log('program tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
