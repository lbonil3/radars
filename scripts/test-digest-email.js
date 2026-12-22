// Tests for the designed weekly email: scripts/digest-email.js (what it shows), scripts/send-mail.js (how it is sent) and the
// rules in scripts/digest.js that choose between it and the plain issue comment. Run: node scripts/test-digest-email.js
'use strict';
const assert = require('assert'), net = require('net'), fs = require('fs'), path = require('path');
const D = require('./digest.js'), E = require('./digest-email.js'), MAIL = require('./send-mail.js'), L = require('./make-logo.js');

const today = '2026-12-03';
const item = (o) => Object.assign({ id: o.ids ? o.ids[0] : 'x', ids: ['x'], title: 'T', agency: 'City', place: 'Collin County, TX', origin: 'texas', core: true, typeLabel: 'Drainage & flood', due: null, date: null, days: null,
  money: { kind: 'none', short: '' }, links: [{ label: 'City portal', url: 'https://city.example.gov/1?a=1&b=2' }], early: false, designBuild: false, twin: false, num: '' }, o);
const long = 'RFSQ - Professional Architectural and/or Engineering Services for Clear Creek Federal Flood Risk Management Project - Phase ';
const a = item({ ids: ['t:a'], title: 'Old Drainage One', due: '2026-12-04', date: '2026-12-04', days: 1 });
const b = item({ ids: ['t:b'], title: 'Storm <Drain> & Channel Design', agency: 'City of McKinney', due: '2026-12-20', date: '2026-12-20', days: 17, money: { kind: 'stated', short: 'up to $5.0M' } });
const c = item({ ids: ['t:c'], title: 'Materials Testing', core: false, typeLabel: 'Geotech & materials', due: '2026-12-03', date: '2026-12-03', days: 0 });
const p3 = item({ ids: ['t:p3'], title: long + '3 - Clear Creek SWDB near Mykawa Road (A500-11-00-E001) for the Harris County Flood Control District', agency: 'Harris County', place: 'Harris County, TX', due: '2027-01-25', date: '2027-01-25', days: 53 });
const p4 = item({ ids: ['t:p4'], title: long + '4 - Clear Creek SWDB near Pearland Pkwy (A500-15-00-E001) for the Harris County Flood Control District', agency: 'Harris County', place: 'Harris County, TX', due: '2027-01-25', date: '2027-01-25', days: 53 });
const far = item({ ids: ['n:far'], title: 'Storm Water Services', agency: 'City of Charlotte', place: 'Charlotte, NC', origin: 'national', due: '2026-12-09', date: '2026-12-09', days: 6 });
const q = item({ ids: ['n:q'], title: 'Sidewalk Phase III', agency: 'Louisiana DOTD', place: 'LA', origin: 'national', date: '2027-01-01', dateText: '1st Quarter 2027', links: [] });
const mo = item({ ids: ['n:mo'], title: 'Surveying on call', agency: 'Caltrans', place: 'CA', origin: 'national', date: '2027-04-01', money: { kind: 'stated', short: '$7.9M' } });
const und = item({ ids: ['n:u'], title: 'Bridge design', agency: 'Colorado DOT', place: 'CO', origin: 'national', undated: true });
const cur = { now: [c, a, far, b, p3, p4], soon: [q, mo, und] };
const prev = { now: [a], soon: [] };

// ---- the week as data: the same lists as the plain copy, and the days with their deadlines
const out = D.compose({ today, cur, prev, app: 'https://app/' });
{
  const w = out.week;
  assert.deepStrictEqual(w.counts, { fresh: 5, freshSoon: 3, week: 3, open: 6, soon: 3 });
  assert.deepStrictEqual(w.sections.map((s) => [s.id, s.count, s.core.length, s.rest.length]), [['new', 5, 4, 1], ['week', 3, 2, 1], ['soon', 3, 3, 0]]);
  assert.deepStrictEqual(w.days.map((d) => d.n), [1, 1, 0, 0, 0, 0, 1, 0], 'one entry per day from today to a week from today');
  assert.strictEqual(w.days[0].iso, today); assert.strictEqual(w.days[7].iso, '2026-12-10');
  assert.strictEqual(w.days.reduce((n, d) => n + d.n, 0), w.counts.week, 'every deadline of the week is on the strip once');
  assert.ok(out.md.startsWith('## Thursday, December 3'), 'the plain copy is unchanged');
}

// ---- the designed email
const page = E.render(out.week, { issue: 'https://github.com/o/r/issues/13' });
{
  assert.strictEqual(page.subject, 'BonRadar: 3 due this week, 5 new');
  assert.ok(/^Next: Fri, Dec 4, Old Drainage One\. 6 open now, 3 coming up\.$/.test(page.preheader), page.preheader);
  const h = page.html;
  assert.ok(h.startsWith('<!DOCTYPE html>') && h.includes('3 deadlines this week and 5 new notices.'), 'the week in one sentence');
  assert.ok(h.includes('src="cid:logo"') && h.includes('alt="BonRadar"') && h.includes('width="' + L.EMAIL_LOGO.w + '" height="' + L.EMAIL_LOGO.h + '"'), 'the logo travels inside the message, at the size it is drawn for');
  assert.ok(!/<script|<link|<img[^>]+src="http/.test(h), 'no picture to fetch and nothing to run when the email is opened');
  for (const t of ['New since last week', 'Due this week', 'New on Coming up', 'Other A/E work', 'Open BonRadar']) assert.ok(h.includes(t), t);
  // what a reader gets for one bid: the title links to the notice, client, place said once, kind of work, stated money
  assert.ok(h.includes('href="https://city.example.gov/1?a=1&amp;b=2"') && h.includes('Storm &lt;Drain&gt; &amp; Channel Design') && !h.includes('<Drain>'), 'text and addresses are escaped');
  assert.ok(h.includes('>City of McKinney</span>&nbsp;&nbsp;Collin County, TX<') && h.includes('Drainage &amp; flood, up to $5.0M'));
  assert.ok(h.includes('>Harris County</span>&nbsp;&nbsp;TX<') && !h.includes('Harris County, TX'), '"Harris County" in "Harris County, TX" is said once');
  assert.ok(h.includes('Due today</b>') && h.includes('Due tomorrow</b>'), 'today and tomorrow are said in words, not by color alone');
  // Texas first, and the two parts are named only where a list holds both
  assert.ok(h.indexOf('>Texas<') > 0 && h.indexOf('>Texas<') < h.indexOf('>Other states<'));
  assert.strictEqual(h.split('>Other states<').length - 1, 2, 'named in New and in Due this week; Coming up holds other states only');
  // two bids whose titles start alike can still be told apart; an ordinary long title is cut
  assert.ok(h.includes('Phase 3 - ') && h.includes('Phase 4 - ') && !h.includes('Flood Control District'), 'twins are cut after the place where they differ');
  assert.strictEqual(E.clamp('x'.repeat(40) + ' ' + 'y'.repeat(100), E.TITLE_MAX), 'x'.repeat(40) + ' ' + 'y'.repeat(E.TITLE_MAX - 42) + '…');
  assert.strictEqual(E.clamp('Short title', E.TITLE_MAX), 'Short title');
  // a forecast shows when it is expected; a bid on a forecast list with no date says so
  assert.ok(h.includes('>Q1</div>2027<') && h.includes('expected 1st Quarter 2027') && h.includes('>Apr</div>2027<') && h.includes('expected April 2027, $7.9M') && h.includes('>no date<'));
  assert.ok(h.includes('href="https://app/"'), 'a bid with no notice link opens the app');
  assert.ok(h.includes('https://github.com/o/r/issues/13'), 'says where to stop the email');
  // the plain-text part says the same
  assert.ok(page.text.includes('3 deadlines this week and 5 new notices.') && page.text.includes('* Old Drainage One\n  due Fri, Dec 4 (tomorrow), City, Collin County, TX, Drainage & flood\n  https://city.example.gov/1?a=1&b=2'));
  assert.ok(!/<[a-z]/.test(page.text), 'no markup in the plain-text part');
}
// the sentence at the top, for every kind of week
assert.strictEqual(E.headline({ week: 1, fresh: 1 }, true), '1 deadline this week and 1 new notice.');
assert.strictEqual(E.headline({ week: 0, fresh: 4 }, true), 'Nothing due this week, and 4 new notices.');
assert.strictEqual(E.headline({ week: 2, fresh: 0, freshSoon: 3 }, true), '2 deadlines this week and 3 new on Coming up.');
assert.strictEqual(E.headline({ week: 2, fresh: 0, freshSoon: 0 }, true), '2 deadlines this week, nothing new.');
assert.strictEqual(E.headline({ week: 2, fresh: 0 }, false), '2 deadlines this week.', 'with no earlier snapshot nothing is called new');
assert.strictEqual(E.subject({ week: 0, fresh: 0, freshSoon: 2 }), 'BonRadar: 2 new on Coming up');
{
  // stale data and a first week are said in the email too
  const s = D.compose({ today, cur, prev: null, app: 'u', stale: ['Texas listings are 16 days old.'] }), h = E.html(s.week);
  assert.ok(h.includes('Texas listings are 16 days old.') && h.includes('No earlier snapshot') && !h.includes('New since last week'));
  assert.ok(h.indexOf('16 days old') < h.indexOf('Due this week'), 'the warning comes before the lists');
}
{
  // the shipped data: the email builds, and stays well under the size where Gmail cuts a message off (about 102 KB)
  const built = D.build(), r = E.render(built.week, { issue: 'https://github.com/o/r/issues/13' });
  assert.ok(/^BonRadar: /.test(r.subject) && r.html.includes(built.week.counts.open + ' open now, ' + built.week.counts.soon + ' coming up'));
  assert.ok(Buffer.byteLength(r.html) < 90000, 'the email is ' + Buffer.byteLength(r.html) + ' bytes; Gmail cuts a message off near 102,000');
  // the fullest week the rules allow: every list at its limit
  const many = (n, o) => Array.from({ length: n }, (_, i) => item(Object.assign({ ids: ['m:' + JSON.stringify(o) + i], title: ('Long title ' + i + ' ').repeat(20), due: '2026-12-05', date: '2026-12-05', days: 2,
    links: [{ url: 'https://example.gov/' + 'x'.repeat(300) + i }] }, o)));
  const full = D.compose({ today, cur: { now: many(40, {}).concat(many(40, { core: false })), soon: many(40, { due: null }).concat(many(40, { due: null, core: false })) }, prev: { now: [], soon: [] }, app: 'https://app/' });
  assert.ok(Buffer.byteLength(E.html(full.week)) > E.BUDGET, 'this week would be cut off by Gmail if every row were shown');
  const fit = E.render(full.week);
  assert.ok(Buffer.byteLength(fit.html) <= E.BUDGET && E.BUDGET < 102000, 'so it shows fewer rows: ' + Buffer.byteLength(fit.html) + ' bytes');
  assert.ok(fit.html.includes('and 31 more in the app') && !fit.html.includes('and 28 more in the app'), 'and the rows left out are counted in "more in the app"');
}
// the logo the email carries is in the repository, at three times the size it is shown
{ const png = fs.readFileSync(path.join(__dirname, '..', 'icons', 'email-logo.png')); assert.deepStrictEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [L.EMAIL_LOGO.w * L.EMAIL_LOGO.scale, L.EMAIL_LOGO.h * L.EMAIL_LOGO.scale]); }

// ---- which way the digest goes out, and once a week either way
{
  const quiet = console.log; let said = ''; console.log = (t) => { said += t + '\n'; };
  try {
    assert.strictEqual(D.mailFrom({}), null, 'no mail account: the issue comment');
    assert.strictEqual(D.mailFrom({ DIGEST_MAIL: 'not an account' }), null, 'an unusable secret falls back to the issue comment');
    assert.ok(/::warning::/.test(said) && !/not an account/.test(said), 'and says so without printing the secret');
    assert.deepStrictEqual(D.mailFrom({ DIGEST_MAIL: ' me@example.com abcd efgh ijkl mnop\n' }), { account: { user: 'me@example.com', pass: 'abcdefghijklmnop' }, to: ['me@example.com'] }, 'an app password is pasted as Google shows it; the email goes to the account itself');
    assert.deepStrictEqual(D.mailFrom({ DIGEST_MAIL: 'me@example.com pw', DIGEST_TO: 'a@x.org, b@y.org; nonsense' }).to, ['a@x.org', 'b@y.org']);
  } finally { console.log = quiet; }
  const now = Date.parse('2026-12-21T12:00:00Z'), body = D.issueBody('owner', new Date('2026-12-21T02:50:00Z'));
  assert.ok(/^@owner once a week/.test(body) && body.includes('Last sent: Sunday, December 20.') && /Close this issue to stop/.test(body), 'the issue says when the last email went out, in Central time');
  assert.ok(D.sentLately(body, now), 'this week\'s email is found in the issue\'s text');
  assert.ok(!D.sentLately(body, now + 5 * 864e5) && !D.sentLately(D.issueBody('owner'), now) && !D.sentLately('', now), 'last week\'s is not; nor is an issue that never sent one');
}

// ---- the message and the conversation with the mail server
{
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const m = { from: 'me@example.com', name: 'BonRadar', to: ['me@example.com', 'b@y.org'], subject: 'BonRadar: 3 due this week, 5 new', text: 'plain é\n.dot line', html: '<p>rich é</p>', images: [{ cid: 'logo', type: 'image/png', name: 'bonradar.png', data: png }], date: new Date('2026-12-21T02:50:00Z'), id: 'abc' };
  const raw = MAIL.message(m), [head, ...rest] = raw.split('\r\n\r\n');
  assert.ok(head.includes('From: "BonRadar" <me@example.com>') && head.includes('To: me@example.com, b@y.org') && head.includes('Subject: BonRadar: 3 due this week, 5 new') && head.includes('Date: Mon, 21 Dec 2026 02:50:00 +0000') && head.includes('Message-ID: <abc@example.com>'));
  assert.ok(/multipart\/alternative/.test(head) && /text\/plain; charset=utf-8/.test(raw) && /multipart\/related/.test(raw) && /Content-ID: <logo>/.test(raw), 'plain text, then the designed email with its logo');
  assert.ok(raw.indexOf('text/plain') < raw.indexOf('text/html'), 'the designed part comes last, so a mail program prefers it');
  assert.ok(raw.includes(Buffer.from('<p>rich é</p>').toString('base64')) && raw.includes(png.toString('base64')) && rest.length >= 4 && raw.split('\r\n').every((l) => l.length <= 78), 'bodies are base64 in short lines');
  assert.ok(!/[^\x00-\x7f]/.test(raw), 'nothing but plain letters on the wire');
  assert.strictEqual(MAIL.word('Résumé'), '=?UTF-8?B?' + Buffer.from('Résumé').toString('base64') + '?=');
  assert.ok(MAIL.word('ñ'.repeat(60)).split('\r\n ').every((w) => w.length <= 75), 'a long subject is folded');
  assert.strictEqual(MAIL.account('me@example.com'), null); assert.strictEqual(MAIL.account(''), null); assert.strictEqual(MAIL.account('two words'), null);

  // a stand-in mail server: answers like a real one, keeps what it was told
  const serve = (answers) => new Promise((ready) => {
    const got = [];
    const srv = net.createServer((sock) => {
      let buf = '', inData = false;
      sock.write('220 test ESMTP\r\n');
      sock.on('data', (d) => {
        buf += d;
        for (let at; (at = buf.indexOf('\r\n')) >= 0;) {
          const line = buf.slice(0, at); buf = buf.slice(at + 2);
          if (inData) { if (line === '.') { inData = false; sock.write((answers.body || '250 OK') + '\r\n'); } else got.push('  ' + line); continue; }
          got.push(line);
          const verb = line.split(/[ :]/)[0];
          if (verb === 'EHLO') sock.write('250-test greets you\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 35882577\r\n');
          else if (verb === 'AUTH') sock.write((answers.auth || '235 2.7.0 Accepted') + '\r\n');
          else if (verb === 'DATA') { inData = true; sock.write('354 Go ahead\r\n'); }
          else if (verb === 'QUIT') sock.end('221 Bye\r\n');
          else sock.write('250 OK\r\n');
        }
      });
    }).listen(0, '127.0.0.1', () => ready({ port: srv.address().port, got, close: () => srv.close() }));
  });
  (async () => {
    let s = await serve({});
    await MAIL.send({ host: '127.0.0.1', port: s.port, user: 'me@example.com', pass: 'secret', plain: true }, m);
    s.close();
    const said = s.got.filter((l) => l[0] !== ' ');
    assert.deepStrictEqual(said.map((l) => l.split(/[ :]/)[0]).slice(0, 6), ['EHLO', 'AUTH', 'MAIL', 'RCPT', 'RCPT', 'DATA'], 'the conversation, in order');
    assert.strictEqual(said[1], 'AUTH PLAIN ' + Buffer.from('\0me@example.com\0secret').toString('base64'));
    assert.deepStrictEqual(said.slice(2, 5), ['MAIL FROM:<me@example.com>', 'RCPT TO:<me@example.com>', 'RCPT TO:<b@y.org>']);
    const body = s.got.filter((l) => l[0] === ' ').map((l) => l.slice(2)).join('\r\n');
    assert.ok(body.includes('Subject: BonRadar: 3 due this week, 5 new') && body.includes(Buffer.from('<p>rich é</p>').toString('base64')), 'the whole message arrives');

    // a refused sign-in: the error names the step and the code, and nothing the server said or the account holds
    s = await serve({ auth: '535-5.7.8 Username and Password not accepted for me@example.com\r\n535 5.7.8 see https://support.example/' });
    await assert.rejects(MAIL.send({ host: '127.0.0.1', port: s.port, user: 'me@example.com', pass: 'secret', plain: true }, m), (e) => {
      assert.strictEqual(e.message, 'the mail account refused the sign-in (535)'); return true;
    });
    assert.ok(!s.got.some((l) => /^MAIL|^DATA/.test(l)), 'nothing is sent after a refused sign-in');
    s.close();
    s = await serve({ body: '552 5.2.3 Message too large' });
    await assert.rejects(MAIL.send({ host: '127.0.0.1', port: s.port, user: 'me@example.com', pass: 'secret', plain: true }, m), /did not accept the message \(552\)/);
    s.close();
    await assert.rejects(MAIL.send({ host: '127.0.0.1', port: 1, user: 'u@x.org', pass: 'p', plain: true }, m), /no connection to the mail server \(ECONNREFUSED\)/);

    // ---- sending the week: GitHub and the mail server are stand-ins; what matters is which of them is told what
    const run = async (o) => {
      const calls = [], mailed = [], realFetch = global.fetch, realSend = MAIL.send, realLog = console.log, env = process.env.GITHUB_REPOSITORY;
      const issue = { number: 13, title: 'BonRadar weekly digest', body: o.body || D.issueBody('owner'), html_url: 'https://github.com/owner/r/issues/13' };
      global.fetch = async (url, req) => {
        const what = req.method + ' ' + url.replace('https://api.github.com/repos/owner/r', '').replace(/\?.*/, '');
        calls.push([what, req.body ? JSON.parse(req.body) : null]);
        const json = what === 'GET /issues' ? [issue] : what === 'GET /issues/13/comments' ? (o.comments || []) : {};
        return { ok: !(o.failPatch && req.method === 'PATCH'), status: 500, json: async () => json };
      };
      MAIL.send = async (conn, msg) => { mailed.push([conn, msg]); if (o.refuse) throw new Error('the mail account refused the sign-in (535)'); };
      console.log = () => {}; process.env.GITHUB_REPOSITORY = 'owner/r';
      try { await D.post({ md: out.md, week: out.week }, !!o.force, o.mail === false ? null : { account: { user: 'me@example.com', pass: 'pw' }, to: ['me@example.com'] }); }
      finally { global.fetch = realFetch; MAIL.send = realSend; console.log = realLog; if (env === undefined) delete process.env.GITHUB_REPOSITORY; else process.env.GITHUB_REPOSITORY = env; }
      return { calls, mailed, writes: calls.filter((c) => !/^GET/.test(c[0])) };
    };
    let r = await run({});
    assert.strictEqual(r.mailed.length, 1, 'with a mail account the designed email is sent');
    assert.deepStrictEqual([r.mailed[0][0].host, r.mailed[0][0].port, r.mailed[0][1].to, r.mailed[0][1].subject], ['smtp.gmail.com', 465, ['me@example.com'], 'BonRadar: 3 due this week, 5 new']);
    assert.ok(r.mailed[0][1].html.includes('cid:logo') && r.mailed[0][1].images[0].cid === 'logo' && r.mailed[0][1].images[0].data.length > 1000 && r.mailed[0][1].html.includes('https://github.com/owner/r/issues/13'), 'with its logo, and where to stop it');
    assert.deepStrictEqual(r.writes.map((c) => c[0]), ['PATCH /issues/13'], 'no comment is posted, so GitHub sends no second, plain email');
    assert.ok(D.sentLately(r.writes[0][1].body, Date.now()) && !JSON.stringify(r.calls).includes('me@example.com'), 'the issue records the day, and never the address');
    r = await run({ body: D.issueBody('owner', new Date(Date.now() - 2 * 864e5)) });
    assert.ok(!r.mailed.length && !r.writes.length, 'a second run in the same week sends nothing');
    r = await run({ comments: [{ body: '## Sunday, December 20\n\n…', created_at: new Date(Date.now() - 864e5).toISOString() }] });
    assert.ok(!r.mailed.length && !r.writes.length, 'nor in the week the plain copy already went out');
    r = await run({ body: D.issueBody('owner', new Date(Date.now() - 2 * 864e5)), force: true });
    assert.strictEqual(r.mailed.length, 1, 'started by hand, it sends again');
    r = await run({ refuse: true });
    assert.deepStrictEqual(r.writes.map((c) => c[0]), ['POST /issues/13/comments'], 'a refused mail account: the plain copy goes out through GitHub');
    assert.ok(/^## Thursday, December 3\n\n> ⚠️ The designed email could not be sent: the mail account refused the sign-in \(535\)\./.test(r.writes[0][1].body) && D.isRecentDigest({ body: r.writes[0][1].body, created_at: new Date().toISOString() }, Date.now(), D.QUIET_DAYS), 'and says why, and still counts as this week\'s digest');
    r = await run({ failPatch: true });
    assert.ok(r.mailed.length === 1 && !r.calls.some((c) => /comments/.test(c[0]) && /^POST/.test(c[0])), 'an email that went out is never followed by the plain copy');
    r = await run({ mail: false });
    assert.ok(!r.mailed.length && r.writes.length === 1 && r.writes[0][0] === 'POST /issues/13/comments' && r.writes[0][1].body === out.md, 'without a mail account: the issue comment, as before');
    console.log('digest email tests passed');
  })().catch((e) => { console.error(e); process.exit(1); });
}
