// TEMPORARY probe: Harris County (Legistar web API) and City of Houston council agendas, to write parsers.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const OUT = 'tmp-probe'; fs.mkdirSync(OUT + '/hou', { recursive: true }); fs.mkdirSync(OUT + '/hc', { recursive: true });
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; radars-opportunity/1.1; +https://lbonil3.github.io/radars/)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) { const r = await fetch(url, { headers: UA }); return { status: r.status, body: Buffer.from(await r.arrayBuffer()) }; }
(async () => {
  const log = [];
  // Harris County Legistar
  const L = 'https://webapi.legistar.com/v1/harriscountytx';
  for (const [name, q] of [['bodies', '/bodies'], ['matters-top', '/matters?$top=5&$orderby=MatterId desc'],
    ['eng', "/matters?$filter=substringof('engineering',MatterTitle) and MatterIntroDate ge datetime'2024-01-01'&$top=1000"],
    ['eng2', "/matters?$filter=substringof('Engineering',MatterTitle) and MatterIntroDate ge datetime'2022-01-01'&$top=1000"],
    ['events', "/events?$filter=EventDate ge datetime'2026-10-01'&$top=20"]]) {
    try { const r = await get(L + q); log.push('legistar ' + name + ' ' + r.status + ' ' + r.body.length); fs.writeFileSync(OUT + '/hc/' + name + '.json', r.body); } catch (e) { log.push('legistar ' + name + ' ERR ' + e.message); }
    await sleep(500);
  }
  // Houston index pages
  for (const u of ['https://www.houstontx.gov/citysec/agenda.html', 'https://www.houstontx.gov/citysec/agendas.html', 'https://www.houstontx.gov/citysec/', 'https://www.houstontx.gov/citysec/index.html', 'https://www.houstontx.gov/citysec/agenda/2026/', 'https://www.houstontx.gov/citysec/agenda/']) {
    try { const r = await get(u); log.push('hou ' + u + ' ' + r.status + ' ' + r.body.length); fs.writeFileSync(OUT + '/hou/index-' + u.replace(/[^a-z0-9]+/gi, '_') + '.html', r.body); } catch (e) { log.push('hou ' + u + ' ERR ' + e.message); }
  }
  // Houston agendas: try both name patterns for every Tue/Wed of 2025-2026
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let n = 0;
  for (let d = new Date(Date.UTC(2025, 0, 1)); d < new Date(Date.UTC(2026, 11, 5)); d = new Date(d.getTime() + 864e5)) {
    if (![1, 2, 3].includes(d.getUTCDay())) continue;
    const y = d.getUTCFullYear(), m = d.getUTCMonth(), dd = ('0' + d.getUTCDate()).slice(-2), yy = String(y).slice(2);
    for (const f of [mon[m] + dd + yy + '.pdf', y + ('0' + (m + 1)).slice(-2) + dd + '.pdf']) {
      const u = 'https://www.houstontx.gov/citysec/agenda/' + y + '/' + f;
      try {
        const r = await get(u);
        if (r.status === 200 && r.body.slice(0, 4).toString() === '%PDF') { fs.writeFileSync('/tmp/a.pdf', r.body); fs.writeFileSync(OUT + '/hou/' + y + '-' + f + '.txt', u + '\n' + execFileSync('pdftotext', ['-layout', '/tmp/a.pdf', '-']).toString()); n++; }
      } catch (e) { log.push('ERR ' + u + ' ' + e.message); }
      await sleep(250);
    }
  }
  log.push('houston agendas saved ' + n);
  fs.writeFileSync(OUT + '/log.txt', log.join('\n')); console.log(log.join('\n'));
})();
