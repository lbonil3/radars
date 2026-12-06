// Go / no-go check and proposal starter tests (required from radar/test.js). Run alone: node radar/test-tools.js
'use strict';
const assert = require('assert');
const G = require('./gonogo.js'), FM = require('./firm.js');
const TODAY = '2026-12-02';
const rec = (o) => Object.assign({ id: 'x', origin: 'texas', title: 'Drainage Design Services for Greens Bayou', agency: 'Harris County Flood Control District', state: 'TX', place: 'Harris County', stage: 'open', due: '2026-12-20', why: 'Mentions “drainage”', fee: null, value: null, raw: {} }, o);
const fitHi = { score: 80, reasons: ['Your work: drainage / H&H', 'In TX'] }, fitLo = { score: 20, reasons: ['Outside your states'] };
const prof = { feeMin: 1e6, feeMax: 5e7 };

// ---- fee line: stated, labeled estimate from a project cost, never from a design-build value
assert.strictEqual(G.feeOf(rec({ fee: { v: 3e6, label: 'Stated fee / contract value' } })).kind, 'stated');
const est = G.feeOf(rec({ value: { v: 2e7, label: 'Estimated construction cost (not a fee)' } }));
assert.strictEqual(est.kind, 'estimate'); assert.strictEqual(est.lo, 1e6); assert.strictEqual(est.hi, 2e6);
assert.ok(/^Estimate, not from the source/.test(est.text), 'estimate is labeled as such');
const db = G.feeOf(rec({ value: { v: 4e8, label: 'Design-build value (not a design fee)' } }));
assert.strictEqual(db.kind, 'none'); assert.ok(/no design fee is estimated/.test(db.text));
assert.strictEqual(G.feeOf(rec()).kind, 'none');

// ---- verdicts
const winners = (wins, awards) => ({ scope: 'HCFCD', awards, firms: [{ firm: 'Big Firm', wins, total: 0 }, { firm: 'Other', wins: awards - wins, total: 0 }] });
let a = G.assess(rec(), { today: TODAY, fit: fitHi, profile: prof, winners: winners(2, 8), related: [{ p: { name: 'Brays Bayou' }, why: ['same client'], score: 8 }] });
assert.strictEqual(a.verdict.id, 'go', 'strong fit, time, open field and same-client experience: lean go');
assert.ok(a.rows.some((x) => /spread across firms/.test(x.text)) && a.rows.some((x) => /Brays Bayou/.test(x.text)));
a = G.assess(rec({ due: '2026-12-04' }), { today: TODAY, fit: fitLo, profile: prof, winners: winners(6, 8), related: [] });
assert.strictEqual(a.verdict.id, 'nogo', 'weak fit, 2 days, an incumbent and no related projects: lean no-go');
assert.ok(a.rows.some((x) => /likely incumbent/.test(x.text)) && a.rows.some((x) => /Only 2 days/.test(x.text)));
assert.strictEqual(G.assess(rec({ stage: 'awarded', awardee: 'ACME' }), { today: TODAY }).verdict.id, 'nogo', 'awarded is never a go');
assert.strictEqual(G.assess(rec({ due: '2026-11-01' }), { today: TODAY }).verdict.line, 'The response date has passed.');
assert.strictEqual(G.assess(rec({ stage: 'forecast', due: null }), { today: TODAY, fit: fitHi }).verdict.id, 'track');
a = G.assess(rec(), { today: TODAY, fit: { score: 50, reasons: ['x'] } });
assert.ok(a.rows.some((x) => /competitors are unknown/.test(x.text)) && a.rows.some((x) => /Upload your past projects/.test(x.text)), 'unknowns are said, not guessed');
// ---- competition comes from the Intel room's evidence, strongest first
{
  const bidders = [{ firm: 'Alpha Engineers', won: 4, tries: 5 }, { firm: 'Beta Group', won: 2, tries: 6 }, { firm: 'Gamma', won: 0, tries: 3 }];
  const txdot = (o) => Object.assign({ kind: 'txdot', n: 5, typical: 15, typicalWon: 1, bidders: bidders, scope: { label: 'PS&E statewide', proxy: false } }, o);
  const open = { today: TODAY, core: true, typeLabel: 'Roads & bridges', client: 'TxDOT' };
  // TxDOT's own results: many firms for one contract is long odds; few firms is good odds
  a = G.assess(rec(), Object.assign({}, open, { intel: txdot() }));
  assert.ok(a.rows.some((x) => x.tone === 'minus' && /typically drew 15 firms for 1 contract: long odds/.test(x.text)));
  assert.strictEqual(a.competitors.basis, 'txdot'); assert.deepStrictEqual(a.competitors.firms[0], { firm: 'Alpha Engineers', wins: 4 });
  a = G.assess(rec(), Object.assign({}, open, { intel: txdot({ typical: 3, typicalWon: 2 }) }));
  assert.ok(a.rows.some((x) => x.tone === 'plus' && /good odds/.test(x.text)));
  assert.strictEqual(a.verdict.id, 'go', 'time to respond, core work and good odds: lean go without any uploaded projects');
  a = G.assess(rec(), Object.assign({}, open, { intel: txdot({ n: 2 }) }));
  assert.ok(a.rows.some((x) => x.tone === 'info' && /thin evidence/.test(x.text)));
  // your firm's own record in those results
  a = G.assess(rec(), Object.assign({}, open, { intel: txdot({ you: { inData: true, tries: 4, won: 2 } }) }));
  assert.ok(a.rows.some((x) => x.tone === 'plus' && /Your firm won 2 of the 4/.test(x.text)));
  // another Texas client: TxDOT results are a comparison only, never scored
  const proxy = txdot({ scope: { label: 'roadway & bridge design statewide', proxy: true, client: 'City of McKinney' } });
  a = G.assess(rec(), Object.assign({}, open, { client: 'City of McKinney', intel: proxy }));
  const row = a.rows.find((x) => /For comparison/.test(x.text));
  assert.ok(row && row.tone === 'info' && /No award history for City of McKinney/.test(row.text) && /typically draw 15 firms for 1 contract/.test(row.text));
  assert.ok(!a.rows.some((x) => /competitors are unknown/.test(x.text)), 'the checklist no longer says unknown while the Intel room lists firms');
  assert.strictEqual(a.competitors.basis, 'proxy');
  a = G.assess(rec(), Object.assign({}, open, { client: 'Client not named on BidNet', clientUnknown: true, intel: proxy }));
  assert.ok(a.rows.some((x) => /BidNet does not name the client/.test(x.text)) && !a.rows.some((x) => /Client not named on BidNet in the data/.test(x.text)));
  // the client's own award records win over TxDOT evidence
  const local = (winners, newAwards) => ({ client: 'Harris County', scope: ['Flood Control', 'drainage & flood'], n: 40, newAwards: newAwards, from: '2021-03-09', winners: winners });
  a = G.assess(rec(), Object.assign({}, open, { intel: Object.assign({}, proxy, { local: local([{ firm: 'A', awards: 3 }, { firm: 'B', awards: 3 }, { firm: 'C', awards: 2 }, { firm: 'D', awards: 0, amend: 4 }], 8) }) }));
  assert.ok(a.rows.some((x) => x.tone === 'plus' && /Harris County \(Flood Control, drainage & flood\) spread 8 awards across 3 firms since 2021/.test(x.text)), 'firms with amendments only are not counted as winners');
  assert.strictEqual(a.competitors.basis, 'local'); assert.strictEqual(a.competitors.firms.length, 3);
  a = G.assess(rec(), Object.assign({}, open, { intel: Object.assign({}, proxy, { local: local([{ firm: 'A', awards: 5 }, { firm: 'B', awards: 1 }], 6) }) }));
  assert.ok(a.rows.some((x) => x.tone === 'minus' && /A won 5 of 6 awards at Harris County/.test(x.text)));
  a = G.assess(rec(), Object.assign({}, open, { intel: Object.assign({}, proxy, { local: Object.assign(local([{ firm: 'A', awards: 3 }, { firm: 'B', awards: 3 }], 6), { you: { firm: 'B', awards: 3 } }) }) }));
  assert.ok(a.rows.some((x) => /Your firm has 3 awards at Harris County/.test(x.text)));
  a = G.assess(rec(), Object.assign({}, open, { intel: { kind: 'none', n: 0, note: 'TxDOT Aviation hires consultants outside the PEPS process, so TxDOT selection results do not cover it.' } }));
  assert.ok(a.rows.some((x) => /outside the PEPS process.* Competitors are unknown\./.test(x.text)));
  assert.ok(G.assess(rec({ due: '2031-02-28' }), open).rows.some((x) => /Open all year/.test(x.text)));
  // kind of work
  assert.ok(G.assess(rec(), open).rows.some((x) => x.tone === 'plus' && /Core civil work: roads & bridges/.test(x.text)));
  assert.ok(G.assess(rec(), { today: TODAY, core: false, typeLabel: 'Inspection (CEI)' }).rows.some((x) => x.tone === 'info' && /Outside core civil work/.test(x.text)));
}
assert.strictEqual(G.decisionOf({ verdict: { id: 'go' } }), 'Go'); assert.strictEqual(G.decisionOf({ verdict: { id: 'maybe' } }), 'Undecided');

// ---- pasting projects
let p = FM.parsePaste('Brays Bayou channel\tHCFCD\t2024\tDrainage design\t$1.2M\t60% to final PS&E\n\nLift station 12\tCity of Houston\t2022\tWastewater\t\tRehab');
assert.strictEqual(p.projects.length, 2); assert.strictEqual(p.header, false);
assert.deepStrictEqual(p.projects[0], { name: 'Brays Bayou channel', client: 'HCFCD', year: '2024', work: 'Drainage design', fee: '$1.2M', desc: '60% to final PS&E' });
p = FM.parsePaste('Client,Project Name,Year,Description\n"Harris County Flood Control District","Greens Bayou, Segment 2",2023,"Detention basin design"\n,,,no name');
assert.strictEqual(p.header, true); assert.strictEqual(p.projects.length, 1); assert.strictEqual(p.skipped, 1);
assert.strictEqual(p.projects[0].name, 'Greens Bayou, Segment 2'); assert.strictEqual(p.projects[0].client, 'Harris County Flood Control District');

// ---- picking related projects and drafting the letter
const firm = { firm: 'Gulf Coast Engineers', office: 'Houston, TX', contact: 'Ana Ruiz', email: 'ana@example.com', projects: [
  { name: 'Greens Bayou detention basin', client: 'Harris County Flood Control District', year: '2023', work: 'Drainage design', desc: 'Detention design.' },
  { name: 'Downtown parking garage', client: 'City of Austin', year: '2021', work: 'Structural', desc: 'Garage.' },
  { name: 'Lift station rehab', client: 'City of Houston', year: '2022', work: 'Wastewater', desc: '' }] };
const rel = FM.relevant(rec(), FM.clean(firm).projects, 3);
assert.strictEqual(rel[0].p.name, 'Greens Bayou detention basin'); assert.ok(rel[0].why.indexOf('same client') >= 0);
assert.ok(!rel.some((x) => x.p.name === 'Downtown parking garage'), 'unrelated work is not offered');
const d = FM.draftLetter(rec({ raw: { solNum: 'RFQ 25-01' } }), firm, TODAY);
assert.ok(d.text.includes('Gulf Coast Engineers is pleased to submit') && d.text.includes('Re: Drainage Design Services for Greens Bayou (Solicitation RFQ 25-01)'));
assert.ok(d.text.includes('Greens Bayou detention basin (Harris County Flood Control District, 2023)') && d.text.includes('December 2, 2026'));
assert.ok(d.text.includes('[Project manager name') && d.text.includes('[phone]'), 'missing facts stay as placeholders');
assert.ok(!/\$\d/.test(d.text.replace(/Fee: [^.]*\./g, '')), 'the letter states no dollar figure the user did not type');
const blank = FM.draftLetter(rec(), {}, TODAY);
assert.ok(blank.text.includes('[Firm name] is pleased') && /Add two or three similar projects/.test(blank.text) && blank.placeholders >= 8);
// storage round trip and cleaning
const mem = {}; const st = { getItem: (k) => mem[k] || null, setItem: (k, v) => { mem[k] = v; } };
FM.save(st, Object.assign({}, firm, { projects: firm.projects.concat([{ client: 'no name' }]) }));
assert.strictEqual(FM.load(st).projects.length, 3, 'a project without a name is dropped'); assert.strictEqual(FM.load(st).firm, 'Gulf Coast Engineers');
console.log('radar go / no-go and proposal tests passed');
