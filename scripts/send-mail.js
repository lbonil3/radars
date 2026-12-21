#!/usr/bin/env node
// Sends one email through a mail account (SMTP over TLS), with nothing to install: the weekly digest uses it to send the
// designed email from the owner's own Gmail to itself (scripts/digest.js).
//
// The account comes from the DIGEST_MAIL secret: the address, a space, then the password. For Gmail the password is an
// "app password" (Google Account, Security, 2-Step Verification, App passwords): sixteen letters, shown in four groups.
// The spaces between the groups are dropped, so it can be pasted as shown.
//
// The repository and its run logs are public and the address is private. So nothing here prints an address, a password or
// a line the mail server sent: an error says which step failed and the server's three-digit answer, nothing more.
'use strict';
const tls = require('tls'), net = require('net'), crypto = require('crypto');

const ADDRESS = /^[^@\s<>,;"]+@[^@\s<>,;"]+\.[^@\s<>,;"]+$/;
/** "me@gmail.com abcd efgh ijkl mnop" as { user, pass }; null when it is not an address followed by a password. */
function account(secret) {
  const p = String(secret || '').trim().split(/\s+/);
  return p.length >= 2 && ADDRESS.test(p[0]) ? { user: p[0], pass: p.slice(1).join('') } : null;
}
/** "a@x.com, b@y.com" as a list; anything that is not an address is left out. */
function recipients(list) { return String(list || '').split(/[\s,;]+/).filter((a) => ADDRESS.test(a)); }

const lines76 = (buf) => buf.toString('base64').replace(/(.{76})/g, '$1\r\n').replace(/\r\n$/, '');
/** A header value that may hold more than plain letters (RFC 2047), folded so that no line is too long. */
function word(s) {
  s = String(s);
  if (/^[\x20-\x7e]*$/.test(s)) return s;
  const out = []; let cur = '';
  for (const ch of s) { if (Buffer.byteLength(cur + ch) > 39) { out.push(cur); cur = ''; } cur += ch; }
  out.push(cur);
  return out.map((c) => '=?UTF-8?B?' + Buffer.from(c).toString('base64') + '?=').join('\r\n ');
}
/** The whole message, headers and body. m: { from, name, to: [], subject, text, html, images: [{ cid, type, name, data: Buffer }], date, id } */
function message(m) {
  const tag = () => crypto.randomBytes(12).toString('hex'), alt = 'alt-' + tag(), rel = 'rel-' + tag();
  const part = (type, body, extra) => ['Content-Type: ' + type, 'Content-Transfer-Encoding: base64'].concat(extra || [], '', lines76(Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8'))).join('\r\n');
  const images = m.images || [];
  const htmlPart = part('text/html; charset=utf-8', m.html);
  const rich = !images.length ? htmlPart : ['Content-Type: multipart/related; boundary="' + rel + '"', '', '--' + rel, htmlPart]
    .concat(...images.map((im) => ['--' + rel, part(im.type, im.data, ['Content-ID: <' + im.cid + '>', 'Content-Disposition: inline; filename="' + im.name + '"'])]), '--' + rel + '--').join('\r\n');
  return ['From: "' + String(m.name || '').replace(/["\\\r\n]/g, '') + '" <' + m.from + '>', 'To: ' + m.to.join(', '), 'Subject: ' + word(String(m.subject).replace(/[\r\n]+/g, ' ')),
    'Date: ' + (m.date || new Date()).toUTCString().replace('GMT', '+0000'), 'Message-ID: <' + (m.id || tag()) + '@' + m.from.split('@')[1] + '>', 'MIME-Version: 1.0', 'Auto-Submitted: auto-generated',
    'Content-Type: multipart/alternative; boundary="' + alt + '"', '',
    '--' + alt, part('text/plain; charset=utf-8', m.text), '--' + alt, rich, '--' + alt + '--', ''].join('\r\n');
}

const STEP = { greet: 'the mail server did not answer', hello: 'the mail server refused the greeting', auth: 'the mail account refused the sign-in', from: 'the mail server refused the sender',
  to: 'the mail server refused a recipient', data: 'the mail server refused the message', body: 'the mail server did not accept the message' };
/** Sends message(m) through o: { host, port, user, pass, plain (tests only: no TLS), timeout }. Resolves when the server has taken the message. */
function send(o, m) {
  return new Promise((resolve, reject) => {
    const sock = o.plain ? net.connect({ host: o.host, port: o.port }) : tls.connect({ host: o.host, port: o.port, servername: o.host });
    let buf = '', step = 'greet', done = false;
    const fail = (why) => { if (done) return; done = true; sock.destroy(); reject(new Error(why)); };
    const say = (line, next) => { step = next; sock.write(line + '\r\n'); };
    const to = m.to.slice();
    // what to do with each answer: [the code that means "go on", what to send next]
    const on = {
      greet: () => say('EHLO [127.0.0.1]', 'hello'),
      hello: () => say('AUTH PLAIN ' + Buffer.from('\0' + o.user + '\0' + o.pass).toString('base64'), 'auth'),
      auth: () => say('MAIL FROM:<' + m.from + '>', 'from'),
      from: () => say('RCPT TO:<' + to.shift() + '>', 'to'),
      to: () => (to.length ? say('RCPT TO:<' + to.shift() + '>', 'to') : say('DATA', 'data')),
      data: () => say(message(m).replace(/^\./gm, '..') + '\r\n.', 'body'),
      body: () => { done = true; sock.end('QUIT\r\n'); resolve(); },
    };
    const want = { greet: '220', hello: '250', auth: '235', from: '250', to: '25', data: '354', body: '250' };
    sock.setEncoding('utf8');
    sock.setTimeout(o.timeout || 30000, () => fail(STEP[step] + ' in time'));
    sock.on('error', (e) => fail('no connection to the mail server (' + (e.code || 'error') + ')'));
    sock.on('close', () => fail('the mail server closed the connection'));
    sock.on('data', (chunk) => {
      buf += chunk;
      for (let at; (at = buf.indexOf('\n')) >= 0;) {
        const line = buf.slice(0, at).replace(/\r$/, ''); buf = buf.slice(at + 1);
        if (/^\d{3}-/.test(line)) continue;                       // an answer of several lines: wait for its last
        const code = line.slice(0, 3);
        if (code.indexOf(want[step]) !== 0) return fail(STEP[step] + ' (' + (/^\d{3}$/.test(code) ? code : 'no code') + ')');
        on[step]();
        if (done) return;
      }
    });
  });
}

module.exports = { account, recipients, message, send, word };
