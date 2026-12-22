#!/usr/bin/env node
// The logo is drawn by scripts/make-logo.js. This fails when a page's logo markup or a file in icons/ no longer matches it
// (someone edited the output by hand, or changed the drawing without running the script). Run: node scripts/check-logo.js
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const ROOT = path.resolve(__dirname, '..'), L = require('./make-logo.js');
const rd = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const FIX = ': run node scripts/make-logo.js';
for (const f of Object.keys(L.FILES)) assert.strictEqual(rd(f), L.FILES[f], f + ' is out of step with the drawing' + FIX);
for (const f of Object.keys(L.BLOCKS)) assert.strictEqual(rd(f), L.fill(f, rd(f)), 'the logo inside ' + f + ' is out of step with the drawing' + FIX);
// every part a page places with <use> is in that page's sheet, and the word's box matches the drawing
for (const f of Object.keys(L.BLOCKS)) {
  const html = rd(f), uses = [...html.matchAll(/<use href="#(br-[\w-]+)"/g)].map((m) => m[1]);
  assert.ok(uses.length >= 2, f + ' places the logo');
  for (const id of uses) assert.ok(html.includes('<symbol id="' + id + '"'), f + ' uses #' + id + ' but its sheet has no such part');
  for (const m of html.matchAll(/<svg class="word" viewBox="0 0 (\d+) (\d+)"/g)) assert.deepStrictEqual([+m[1], +m[2]], [L.WORD_W, L.WORD_H], f + ': the word\'s box');
}
assert.ok(rd('index.html').includes('viewBox="0 0 ' + L.LOGO_W + ' 120"'), 'index.html: the closing logo\'s box');
// the PNG icons exist at the sizes the script draws them
for (const [png, , w, h = w] of L.PNGS) { const b = fs.readFileSync(path.join(ROOT, png)); assert.deepStrictEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [w, h], png + ' size'); }
// the name: no page a person sees still says plain "Radar" where the product is meant
for (const f of ['index.html', 'radar/index.html', 'manifest.webmanifest', 'radar/manifest.webmanifest', 'national/index.html', 'texas/index.html', 'demo/index.html']) {
  const text = rd(f).replace(/<script[\s\S]*?<\/script>/g, '').replace(/Radar(LoadError|Format|HomeStats)\(?/g, '').replace(/<symbol[\s\S]*?<\/symbol>/g, '');
  const stray = text.match(/(?<![A-Za-z])Radars?(?![A-Za-z])/);
  assert.ok(!stray, f + ' still says "' + (stray && stray[0]) + '" near: ' + (stray ? text.slice(Math.max(0, stray.index - 60), stray.index + 40).replace(/\s+/g, ' ') : ''));
}
console.log('check-logo ok: ' + Object.keys(L.FILES).length + ' svg files, ' + L.PNGS.length + ' png icons, ' + Object.keys(L.BLOCKS).length + ' pages');
