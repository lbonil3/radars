// TEMPORARY probe 2: where Houston's agendas live now.
const fs = require('fs');
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; radars-opportunity/1.1; +https://lbonil3.github.io/radars/)' };
(async () => {
  const log = []; fs.mkdirSync('tmp-probe/hou2', { recursive: true });
  for (const u of ['https://www.houstontx.gov/citysec/agenda.html', 'https://www.houstontx.gov/citysec/agenda/2026/Oct1326.pdf', 'https://www.houstontx.gov/citysec/agenda/2026/20260915.pdf',
    'https://houstontx.primegov.com/api/v2/PublicPortal/ListArchivedMeetings?year=2026', 'https://houston.primegov.com/api/v2/PublicPortal/ListArchivedMeetings?year=2026',
    'https://houstontx.primegov.com/public/portal', 'https://cityofhouston.primegov.com/api/v2/PublicPortal/ListArchivedMeetings?year=2026', 'https://houstontx.gov/council/meetingsinfo.html']) {
    try {
      const r = await fetch(u, { headers: UA, redirect: 'follow' }); const b = Buffer.from(await r.arrayBuffer());
      log.push(u + ' -> ' + r.status + ' ' + r.url + ' ' + r.headers.get('content-type') + ' ' + b.length + ' ' + b.slice(0, 60).toString().replace(/\s+/g, ' '));
      fs.writeFileSync('tmp-probe/hou2/' + u.replace(/[^a-z0-9]+/gi, '_').slice(-80), b);
    } catch (e) { log.push(u + ' ERR ' + e.message); }
  }
  fs.writeFileSync('tmp-probe/log2.txt', log.join('\n')); console.log(log.join('\n'));
})();
