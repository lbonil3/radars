// TEMPORARY probe: download TxDOT PEPS selection documents and save their text, to develop the parser.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const PAGE = 'https://www.txdot.gov/business/peps/opportunities/consultants-selected-for-negotiations.html';
const OUT = 'tmp-probe/peps'; fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const html = await (await fetch(PAGE, { headers: { 'user-agent': 'Mozilla/5.0 (radar data refresh)' } })).text();
  fs.writeFileSync('tmp-probe/page.html', html);
  const links = [...new Set([...html.matchAll(/href="([^"]*selected-consultants[^"]*\.(?:pdf|docx))"/gi)].map((m) => m[1]))];
  console.log('links', links.length);
  let ok = 0;
  for (const l of links) {
    const url = new URL(l.replace(/ /g, '%20'), PAGE).href, base = path.basename(decodeURIComponent(url)).trim();
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (radar data refresh)' } });
      if (!res.ok) { console.log('HTTP', res.status, url); continue; }
      const tmp = '/tmp/' + base.replace(/\s/g, ''); fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
      let text;
      if (/\.pdf$/i.test(tmp)) text = execFileSync('pdftotext', ['-layout', tmp, '-']).toString();
      else text = execFileSync('unzip', ['-p', tmp, 'word/document.xml']).toString().replace(/<\/w:p>/g, '\n').replace(/<\/w:tc>/g, '\t').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
      fs.writeFileSync(path.join(OUT, base.replace(/\.(pdf|docx)$/i, '') + (/\.pdf$/i.test(tmp) ? '.pdf' : '.docx') + '.txt'), url + '\n' + text); ok++;
    } catch (e) { console.log('ERR', url, e.message); }
    await sleep(700);
  }
  console.log('saved', ok);
})();
