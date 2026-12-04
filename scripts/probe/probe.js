// Temporary: fetch candidate source pages from GitHub Actions and print condensed text to the log
// (the dev container cannot reach agency sites or artifact storage). Removed before merge.
const fs = require('fs'), path = require('path');
const UA = 'Mozilla/5.0 (compatible; RadarsBot/1.0; +https://lbonil3.github.io/radars/)';
const urls = fs.readFileSync(path.join(__dirname, 'urls.txt'), 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
const bonfire = fs.readFileSync(path.join(__dirname, 'bonfire.txt'), 'utf8').split(/\s+/).filter(Boolean);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function condense(html) {
  return html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<a [^>]*href="([^"]*)"[^>]*>/gi, ' [$1] ').replace(/<\/(tr|p|div|li|h\d)>/gi, '\n').replace(/<(td|th)[^>]*>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n');
}
async function grab(u) {
  try {
    const r = await fetch(u, { headers: { 'user-agent': UA, accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(30000) });
    return { s: r.status, t: await r.text(), u: r.url, ct: r.headers.get('content-type') };
  } catch (e) { return { s: 'ERR ' + e.message, t: '' }; }
}
(async () => {
  for (const line of urls) {
    const [u, lim, raw] = line.split(' ');
    const r = await grab(u);
    console.log('\n==== ' + u + ' -> ' + r.s + ' ' + (r.ct || '') + ' ' + r.t.length);
    if (raw === 'scripts') {
      const srcs = [...r.t.matchAll(/<script[^>]+src="([^"]+)"/gi)].map((m) => new URL(m[1], u).href).filter((x) => new URL(x).host === new URL(u).host);
      console.log('scripts: ' + srcs.join(' '));
      for (const sx of srcs) { const js = await grab(sx); const hits = [...new Set((js.t.match(/["'][^"'\s]{0,80}(?:\/Pub\/|api\/|Get[A-Z][A-Za-z]+|\.json)[^"'\s]{0,80}["']/g) || []))]; console.log('-- ' + sx + ' ' + js.t.length + '\n' + hits.slice(0, 80).join('\n')); }
      continue;
    }
    const txt = raw === 'raw' ? r.t : raw === 'grep' ? r.t.split('\n').filter((l) => /api|\.js|Url|url:|\$http|fetch\(/i.test(l)).map((l) => l.trim().slice(0, 300)).join('\n') : condense(r.t);
    console.log(txt.slice(0, +(lim || 6000)));
  }
  const og = fs.readFileSync(path.join(__dirname, 'opengov.txt'), 'utf8').split(/\s+/).filter(Boolean);
  for (const c of og) {
    try {
      const r = await fetch('https://api.procurement.opengov.com/api/v1/government/' + c + '/project/public', { method: 'POST', headers: { 'user-agent': UA, accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify({ filters: [{ type: 'status', value: 'open' }], limit: 100, page: 1 }), signal: AbortSignal.timeout(30000) });
      const t = await r.text(); let sum = '';
      try { const j = JSON.parse(t); const rows = j.rows || j.projects || j.data || []; sum = 'count=' + (j.count || j.total || rows.length) + ' :: ' + rows.slice(0, 40).map((x) => (x.title || x.name) + ' @' + (x.proposalDeadline || x.deadline || '')).join(' || '); } catch (e) { sum = t.slice(0, 200); }
      console.log('\n==== opengov ' + c + ' -> ' + r.status + ' ' + sum.slice(0, 3000));
    } catch (e) { console.log('\n==== opengov ' + c + ' -> ERR ' + e.message); }
    await sleep(1500);
  }
  for (const s of bonfire) {
    const r = await grab('https://' + s + '.bonfirehub.com/PublicPortal/getOpenPublicOpportunitiesSectionData');
    console.log('\n==== bonfire ' + s + ' -> ' + r.s + '\n' + r.t.slice(0, 2500));
    await sleep(6000);
  }
})();
