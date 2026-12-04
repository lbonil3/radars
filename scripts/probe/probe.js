// Temporary: fetch candidate source pages from GitHub Actions (the dev container cannot reach agency sites).
// Saves each response and the host's robots.txt to probe-out/. Removed before merge.
const fs = require('fs'), path = require('path');
const UA = 'Mozilla/5.0 (compatible; RadarsBot/1.0; +https://lbonil3.github.io/radars/)';
const out = path.join(process.cwd(), 'probe-out'); fs.mkdirSync(out, { recursive: true });
const urls = fs.readFileSync(path.join(__dirname, 'urls.txt'), 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
const bonfire = fs.readFileSync(path.join(__dirname, 'bonfire.txt'), 'utf8').split(/\s+/).filter(Boolean);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function grab(u, name) {
  try {
    const r = await fetch(u, { headers: { 'user-agent': UA, accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(30000) });
    const t = await r.text();
    fs.writeFileSync(path.join(out, name), t);
    return r.status + ' ' + t.length + ' ' + r.url;
  } catch (e) { return 'ERR ' + e.message; }
}
(async () => {
  const log = [], hosts = {};
  let i = 0;
  for (const u of urls) {
    const h = new URL(u).origin;
    if (!hosts[h]) { hosts[h] = 1; log.push('robots ' + h + ' ' + await grab(h + '/robots.txt', 'robots-' + new URL(u).hostname + '.txt')); }
    log.push((++i) + ' ' + u + ' -> ' + await grab(u, 'u' + i + '.html'));
  }
  for (const s of bonfire) {
    log.push('bonfire ' + s + ' -> ' + await grab('https://' + s + '.bonfirehub.com/PublicPortal/getOpenPublicOpportunitiesSectionData', 'bonfire-' + s + '.json'));
    await sleep(6000);
  }
  fs.writeFileSync(path.join(out, 'log.txt'), log.join('\n'));
  console.log(log.join('\n'));
})();
