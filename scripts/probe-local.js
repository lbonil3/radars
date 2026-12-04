// TEMPORARY probe 3: Houston council agendas from PrimeGov (HTML agenda per meeting).
const fs = require('fs');
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; radars-opportunity/1.1; +https://lbonil3.github.io/radars/)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const B = 'https://houstontx.primegov.com';
(async () => {
  const log = []; fs.mkdirSync('tmp-probe/hou3', { recursive: true });
  for (const y of [2024, 2025, 2026]) {
    const r = await fetch(B + '/api/v2/PublicPortal/ListArchivedMeetings?year=' + y, { headers: UA }); const m = await r.json();
    fs.writeFileSync('tmp-probe/hou3/meetings-' + y + '.json', JSON.stringify(m));
    log.push(y + ': ' + m.length + ' meetings');
    let n = 0, packet = 0;
    for (const mt of m) {
      if (!/council/i.test(mt.title || '') && mt.committeeId !== 1) continue;
      const doc = (mt.documentList || []).find((d) => d.templateName === 'HTML Agenda');
      if (!doc) continue;
      const u = B + '/Portal/Meeting?compiledMeetingDocumentFileId=' + doc.id;
      try {
        const rr = await fetch(u, { headers: UA }); const t = await rr.text();
        fs.writeFileSync('tmp-probe/hou3/' + mt.dateTime.slice(0, 10) + '-' + doc.id + '.html', u + '\n' + t); n++;
        if (y === 2026 && packet < 1) { const p = (mt.documentList || []).find((d) => d.templateName === 'HTML Packet'); if (p) { const pr = await fetch(B + '/Portal/Meeting?compiledMeetingDocumentFileId=' + p.id, { headers: UA }); const pt = await pr.text(); fs.writeFileSync('tmp-probe/hou3/packet-' + p.id + '.html', pt.slice(0, 3000000)); packet++; log.push('packet ' + pr.status + ' ' + pt.length); } }
      } catch (e) { log.push('ERR ' + u + ' ' + e.message); }
      await sleep(400);
    }
    log.push(y + ': saved ' + n);
  }
  fs.writeFileSync('tmp-probe/log3.txt', log.join('\n')); console.log(log.join('\n'));
})();
