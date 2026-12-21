#!/usr/bin/env node
// The BonRadar logo: one drawing, written out as every file and piece of markup the site uses.
//   node scripts/make-logo.js          rewrites icons/*.svg and the logo markup inside index.html and radar/index.html
//   node scripts/make-logo.js --png    also redraws the PNG icons and the email's logo (needs Playwright with Chromium, as scripts/smoke.js does)
//   node scripts/make-logo.js --png=email   redraws only the PNG whose name holds that word
// The mark is a radar with a B at its center: two rings, a sweep that fades toward its tail, one warm blip. It is drawn three
// times, because thin lines vanish when small: "large" (hairlines, 96 px and up), "medium" (thicker lines, 24 to 95 px) and
// "small" (one ring and the B, browser tabs). The word is "Bon" in italic and "Radar" upright.
// The letters are outlines of Newsreader (SIL OFL, see home/fonts/LICENSE-Newsreader.txt): the B at weights 600 / 650 / 700,
// "Bon" in italic 400 and "Radar" in 500, spaced -0.012 em, so the logo needs no font. Units are 1/2000 em, y down, baseline 0;
// capital letters are 1352 tall. scripts/check-logo.js keeps the pages and the files in step with this script.
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const G = {
  B600: { adv: 1379, x0: 80, x1: 1300, d: 'M384 -1225 392 -1352H786Q941 -1352 1037 -1310Q1133 -1269 1176 -1197Q1220 -1125 1220 -1034Q1220 -907 1136 -822Q1053 -737 906 -723L909 -739Q1091 -729 1195 -635Q1300 -542 1300 -397Q1300 -281 1247 -191Q1194 -101 1081 -51Q968 0 786 0H393L384 -127H717Q811 -127 877 -155Q943 -183 978 -244Q1012 -304 1012 -400Q1012 -475 983 -533Q953 -590 889 -623Q825 -655 725 -655H383L384 -779H715Q823 -779 885 -836Q946 -893 946 -1011Q946 -1076 919 -1124Q892 -1171 836 -1198Q780 -1225 694 -1225H384ZM80 0V-55L234 -109V-1243L80 -1297V-1352H508V0H80Z' },
  B650: { adv: 1403, x0: 77, x1: 1327, d: 'M393 -1219 402 -1352H809Q965 -1352 1062 -1310Q1159 -1269 1203 -1197Q1247 -1125 1247 -1034Q1247 -907 1163 -822Q1078 -737 930 -723L933 -739Q1117 -729 1222 -634Q1327 -540 1327 -394Q1327 -279 1274 -190Q1221 -101 1107 -50Q992 0 809 0H403L393 -133H724Q816 -133 880 -161Q944 -188 978 -248Q1012 -307 1012 -402Q1012 -476 983 -532Q953 -588 892 -620Q830 -652 732 -652H391L393 -781H723Q827 -781 886 -837Q946 -894 946 -1009Q946 -1072 920 -1119Q893 -1166 839 -1193Q785 -1219 702 -1219H393ZM77 0V-56L229 -112V-1240L77 -1296V-1352H530V0H77Z' },
  B700: { adv: 1427, x0: 74, x1: 1355, d: 'M402 -1213 413 -1352H832Q990 -1352 1088 -1310Q1185 -1269 1230 -1197Q1274 -1125 1274 -1034Q1274 -907 1189 -822Q1104 -737 954 -723L957 -739Q1143 -729 1249 -634Q1355 -538 1355 -391Q1355 -277 1301 -189Q1248 -100 1132 -50Q1017 0 832 0H414L401 -139H731Q820 -139 883 -166Q945 -193 978 -252Q1011 -310 1011 -403Q1011 -476 983 -531Q954 -586 894 -618Q834 -649 739 -649H400L402 -784H731Q831 -784 888 -839Q945 -894 945 -1007Q945 -1069 920 -1115Q895 -1161 843 -1187Q791 -1213 711 -1213H402ZM74 0V-57L224 -114V-1238L74 -1295V-1352H553V0H74Z' },
  Bon: { adv: 3178, x0: -39, x1: 3128, d: 'M591 -1255 623 -1352H916Q1038 -1352 1112 -1316Q1186 -1281 1220 -1221Q1254 -1161 1254 -1090Q1254 -993 1209 -912Q1164 -831 1077 -778Q990 -726 864 -716L855 -732Q997 -722 1072 -646Q1147 -571 1147 -460Q1147 -343 1084 -238Q1022 -132 897 -66Q772 0 583 0H210L241 -98H548Q685 -98 780 -144Q875 -190 925 -274Q975 -358 975 -471Q975 -562 916 -616Q858 -669 727 -669H411L445 -767H763Q866 -767 941 -808Q1016 -848 1057 -918Q1098 -989 1098 -1079Q1098 -1136 1073 -1175Q1048 -1214 998 -1234Q947 -1255 872 -1255H591ZM499 -1252 357 -1303 373 -1352H691L278 0H-39L-23 -49L147 -100L499 -1252ZM1781 -901Q1869 -901 1931 -864Q1993 -828 2026 -761Q2059 -694 2059 -599Q2059 -478 2022 -366Q1984 -255 1918 -168Q1851 -81 1762 -30Q1672 20 1567 20Q1481 20 1418 -16Q1356 -53 1322 -120Q1289 -188 1289 -282Q1289 -403 1326 -514Q1364 -625 1431 -712Q1498 -799 1588 -850Q1677 -901 1781 -901ZM1570 -57Q1626 -57 1676 -91Q1727 -125 1770 -183Q1812 -241 1844 -316Q1875 -390 1892 -472Q1910 -555 1910 -635Q1910 -731 1878 -778Q1846 -824 1779 -824Q1723 -824 1672 -790Q1621 -756 1578 -698Q1536 -640 1504 -566Q1473 -491 1456 -408Q1438 -326 1438 -245Q1438 -151 1470 -104Q1503 -57 1570 -57ZM2192 -607 2161 -620Q2200 -729 2250 -790Q2299 -850 2357 -875Q2415 -900 2477 -900Q2496 -900 2514 -898Q2532 -896 2550 -892Q2568 -889 2586 -883L2454 -462H2455Q2506 -555 2561 -634Q2616 -714 2676 -773Q2735 -832 2798 -865Q2860 -898 2926 -898Q3013 -898 3048 -860Q3082 -822 3082 -762Q3082 -729 3072 -687Q3061 -645 3040 -592L2837 -73L2835 -115Q2870 -114 2912 -128Q2955 -141 3002 -168Q3049 -195 3095 -232L3128 -193Q3051 -112 2986 -65Q2922 -18 2869 1Q2816 20 2769 20Q2704 20 2688 0Q2673 -21 2697 -80L2912 -626Q2923 -653 2929 -675Q2935 -697 2935 -714Q2935 -741 2917 -756Q2899 -772 2856 -772Q2803 -772 2740 -730Q2677 -688 2615 -614Q2553 -539 2500 -442Q2448 -344 2415 -235L2342 0H2198L2430 -767Q2426 -767 2423 -767Q2420 -767 2416 -767Q2375 -767 2338 -753Q2301 -739 2265 -704Q2229 -670 2192 -607Z' },
  Radar: { adv: 5095, x0: 84, x1: 5073, d: 'M679 -737Q799 -737 875 -800Q952 -863 952 -987Q952 -1067 918 -1122Q884 -1178 806 -1207Q728 -1236 596 -1236H296L311 -1352H707Q876 -1352 979 -1307Q1082 -1262 1129 -1185Q1176 -1108 1176 -1012Q1176 -923 1136 -853Q1096 -783 1019 -736Q942 -690 827 -675V-681Q906 -677 953 -654Q1001 -632 1031 -586Q1061 -541 1085 -466L1168 -214Q1190 -149 1211 -119Q1231 -89 1260 -82Q1289 -74 1334 -74V1Q1225 8 1158 5Q1091 3 1052 -16Q1013 -35 990 -74Q967 -112 947 -177L870 -426Q846 -504 824 -546Q801 -589 766 -606Q731 -624 670 -624H309L293 -737H679ZM463 -1352V-105L623 -52V0H84V-52L245 -105V-1247L84 -1300V-1352H463ZM1958 -562 1962 -476Q1848 -453 1776 -428Q1704 -403 1665 -376Q1625 -350 1611 -319Q1596 -287 1596 -250Q1596 -184 1633 -149Q1670 -115 1729 -115Q1775 -115 1813 -137Q1850 -159 1872 -195Q1894 -231 1894 -273V-639Q1894 -714 1857 -756Q1819 -798 1732 -798Q1698 -798 1659 -790Q1620 -783 1586 -767L1636 -824Q1631 -786 1625 -755Q1618 -724 1610 -701Q1603 -679 1590 -665Q1574 -643 1548 -633Q1522 -624 1491 -624Q1451 -624 1430 -640Q1408 -657 1408 -683Q1408 -718 1441 -756Q1475 -794 1532 -827Q1589 -860 1661 -880Q1733 -900 1812 -900Q1915 -900 1976 -870Q2038 -839 2065 -782Q2092 -724 2092 -643V-192Q2092 -161 2101 -141Q2110 -121 2127 -112Q2145 -102 2171 -102Q2193 -102 2218 -109Q2242 -116 2268 -129V-70Q2222 -26 2171 -3Q2119 20 2073 20Q2017 20 1978 -5Q1939 -29 1919 -75Q1899 -120 1899 -186L1906 -192Q1891 -125 1854 -78Q1817 -30 1763 -4Q1710 22 1646 22Q1534 22 1466 -37Q1397 -96 1397 -209Q1397 -267 1421 -316Q1444 -364 1505 -406Q1566 -448 1676 -486Q1786 -524 1958 -562ZM3009 -610Q3009 -696 2956 -751Q2903 -806 2795 -806Q2711 -806 2652 -765Q2593 -723 2562 -644Q2531 -564 2531 -451Q2531 -339 2564 -264Q2597 -188 2658 -151Q2718 -113 2800 -113Q2869 -113 2936 -134Q3003 -155 3067 -200V-129Q2991 -82 2939 -52Q2887 -22 2848 -6Q2809 10 2776 16Q2744 22 2710 22Q2582 22 2493 -31Q2405 -84 2360 -179Q2316 -274 2316 -399Q2316 -519 2355 -613Q2395 -707 2464 -773Q2533 -838 2623 -873Q2713 -907 2812 -907Q2866 -907 2915 -899Q2964 -890 3016 -873Q3067 -855 3126 -825L3009 -780V-1227Q2996 -1241 2973 -1255Q2951 -1270 2922 -1283Q2894 -1297 2864 -1310V-1346L3190 -1432H3219L3206 -1246V-167Q3216 -157 3232 -146Q3248 -136 3268 -125Q3287 -115 3307 -107Q3326 -99 3343 -95V-59L3065 20H3038L3009 -147V-610ZM3991 -562 3995 -476Q3881 -453 3809 -428Q3737 -403 3698 -376Q3658 -350 3644 -319Q3629 -287 3629 -250Q3629 -184 3666 -149Q3703 -115 3762 -115Q3808 -115 3846 -137Q3883 -159 3905 -195Q3927 -231 3927 -273V-639Q3927 -714 3890 -756Q3852 -798 3765 -798Q3731 -798 3692 -790Q3653 -783 3619 -767L3669 -824Q3664 -786 3658 -755Q3651 -724 3643 -701Q3636 -679 3623 -665Q3607 -643 3581 -633Q3555 -624 3524 -624Q3484 -624 3463 -640Q3441 -657 3441 -683Q3441 -718 3474 -756Q3508 -794 3565 -827Q3622 -860 3694 -880Q3766 -900 3845 -900Q3948 -900 4009 -870Q4071 -839 4098 -782Q4125 -724 4125 -643V-192Q4125 -161 4134 -141Q4143 -121 4160 -112Q4178 -102 4204 -102Q4226 -102 4251 -109Q4275 -116 4301 -129V-70Q4255 -26 4204 -3Q4152 20 4106 20Q4050 20 4011 -5Q3972 -29 3952 -75Q3932 -120 3932 -186L3939 -192Q3924 -125 3887 -78Q3850 -30 3796 -4Q3743 22 3679 22Q3567 22 3499 -37Q3430 -96 3430 -209Q3430 -267 3454 -316Q3477 -364 3538 -406Q3599 -448 3709 -486Q3819 -524 3991 -562ZM4966 -900Q5021 -900 5047 -871Q5073 -843 5073 -798Q5073 -743 5042 -712Q5010 -681 4964 -681Q4932 -681 4904 -688Q4876 -696 4848 -703Q4819 -710 4786 -710Q4763 -710 4737 -704Q4712 -699 4686 -688Q4661 -676 4640 -660L4616 -701Q4679 -754 4729 -792Q4780 -830 4823 -854Q4865 -877 4901 -889Q4936 -900 4966 -900ZM4673 -713V-98L4827 -49V0H4329V-49L4475 -97V-681Q4461 -696 4440 -709Q4418 -723 4390 -737Q4361 -751 4326 -765V-798L4620 -908H4648L4673 -713Z' }
};
const CAP = 1352;
// colors: the night look of the home page (files), or the page's own color variables (markup inside a page, so the logo
// follows Day and Night in the app)
const NIGHT = { ink: '#e8edf6', acc: '#93a3ff', warm: '#f6bd4b', ring: '.6', fade: .5 };
const PAGE = { ink: 'var(--ink)', acc: 'var(--acc)', warm: 'var(--warm)', ring: 'var(--br-ring,.6)', fade: .5, css: true };
const n = (v) => +v.toFixed(3);
const pt = (r, a) => [n(60 + r * Math.sin(a * Math.PI / 180)), n(60 - r * Math.cos(a * Math.PI / 180))];   // a: degrees clockwise from 12 o'clock
// paint: SVG attributes in a file, a style attribute inside a page (var() is only reliable in CSS)
const paint = (c, o) => c.css ? ' style="' + Object.keys(o).map((k) => k + ':' + o[k]).join(';') + '"' : Object.keys(o).map((k) => ' ' + k + '="' + o[k] + '"').join('');
function wedge(r0, r1, a0, a1) {
  const p1 = pt(r1, a0), p2 = pt(r1, a1), p3 = pt(r0, a1), p4 = pt(r0, a0);
  return 'M' + p1.join(' ') + 'A' + r1 + ' ' + r1 + ' 0 0 1 ' + p2.join(' ') + 'L' + p3.join(' ') + 'A' + r0 + ' ' + r0 + ' 0 0 0 ' + p4.join(' ') + 'Z';
}
// one letter, its capital-height box centered on (cx, cy); cap = capital height in the 120 box
function letter(key, cap, cx, cy, c) {
  const g = G[key], s = cap / CAP;
  return '<path transform="translate(' + n(cx - (g.x0 + g.x1) / 2 * s) + ' ' + n(cy + cap / 2) + ') scale(' + n(s) + ')"' + paint(c, { fill: c.ink }) + ' d="' + g.d + '"/>';
}
const SIZES = {
  large:  { sw: 1.9, r1: 54,   r0: 35, cap: 33.4, key: 'B600', lead: 56, span: 78, blipR: 3.5, blipAt: [44.5, 322], dx: -.5, dy: -.4 },
  medium: { sw: 3.6, r1: 53.2, r0: 33, cap: 33,   key: 'B650', lead: 56, span: 74, blipR: 5,   blipAt: [43.1, 322], dx: -.5, dy: -.4 },
  small:  { sw: 7.5, r1: 53,   cap: 54, key: 'B700', dx: -.6, dy: -.5 },
};
/** The mark, as the contents of a 120 x 120 box. id names its gradient (unique in a page). hand: a class for the part that sweeps. */
function mark(size, c, id, hand) {
  const t = SIZES[size];
  if (size === 'small') return '<circle cx="60" cy="60" r="' + t.r1 + '" fill="none" stroke-width="' + t.sw + '"' + paint(c, { stroke: c.acc }) + '/>' + letter(t.key, t.cap, 60 + t.dx, 60 + t.dy, c);
  const mid = (t.r0 + t.r1) / 2, tail = pt(mid, t.lead - t.span), head = pt(mid, t.lead), blip = pt(t.blipAt[0], t.blipAt[1]), a = pt(t.r0, t.lead), e = pt(t.r1, t.lead);
  const stop = (off, op) => '<stop offset="' + off + '"' + paint(c, { 'stop-color': c.acc, 'stop-opacity': op }) + '/>';
  const ring = (r) => '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke-width="' + t.sw + '"' + paint(c, { stroke: c.acc, 'stroke-opacity': c.ring }) + '/>';
  const sweep = '<path d="' + wedge(t.r0, t.r1, t.lead - t.span, t.lead) + '" fill="url(#' + id + ')"/>';
  const arm = '<path d="M' + a.join(' ') + 'L' + e.join(' ') + '" fill="none" stroke-width="' + t.sw + '" stroke-linecap="round"' + paint(c, { stroke: c.acc }) + '/>';
  return '<defs><linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="' + tail[0] + '" y1="' + tail[1] + '" x2="' + head[0] + '" y2="' + head[1] + '">' + stop(0, 0) + stop(.55, n(c.fade * .42)) + stop(1, c.fade) + '</linearGradient></defs>'
    + (hand ? '<g class="' + hand + '">' + sweep + arm + '</g>' + ring(t.r1) + ring(t.r0) : sweep + ring(t.r1) + ring(t.r0) + arm)
    + '<circle cx="' + blip[0] + '" cy="' + blip[1] + '" r="' + t.blipR + '"' + paint(c, { fill: c.warm }) + '/>'
    + letter(t.key, t.cap, 60 + t.dx, 60 + t.dy, c);
}
// the word, drawn with capitals 60 tall in a box WORD_W x 72 (baseline at 65, so the d of Radar has room above)
const JOIN = -30, WS = 60 / CAP, WX = -G.Bon.x0 * WS, RX = WX + (G.Bon.adv + JOIN) * WS;
const WORD_W = Math.ceil(RX + G.Radar.x1 * WS + 1), WORD_H = 72;
function word(c) {
  return '<path transform="translate(' + n(WX) + ' 65) scale(' + n(WS) + ')"' + paint(c, { fill: c.acc }) + ' d="' + G.Bon.d + '"/>'
    + '<path transform="translate(' + n(RX) + ' 65) scale(' + n(WS) + ')"' + paint(c, { fill: c.ink }) + ' d="' + G.Radar.d + '"/>';
}
// the whole logo on one line: the mark, then the word with its capitals 47 tall and centered on the mark
const LOGO_CAP = 47, LOGO_GAP = 27, LK = LOGO_CAP / 60, LOGO_W = Math.ceil(120 + LOGO_GAP + WORD_W * LK);
const wordAt = () => 'x="' + (120 + LOGO_GAP) + '" y="' + n(60 - 35 * LK) + '" width="' + n(WORD_W * LK) + '" height="' + n(WORD_H * LK) + '"';

// ---------- markup that lives inside the pages ----------
/** The hidden sheet of logo parts a page draws from with <use>. names: which parts the page needs. */
function sprite(names) {
  const parts = {
    'br-mark': '<symbol id="br-mark" viewBox="0 0 120 120">' + mark('medium', PAGE, 'br-g-md') + '</symbol>',
    'br-mark-lg': '<symbol id="br-mark-lg" viewBox="0 0 120 120">' + mark('large', PAGE, 'br-g-lg') + '</symbol>',
    'br-word': '<symbol id="br-word" viewBox="0 0 ' + WORD_W + ' ' + WORD_H + '">' + word(PAGE) + '</symbol>',
    'br-logo': '<symbol id="br-logo" viewBox="0 0 ' + LOGO_W + ' 120"><use href="#br-mark-lg" width="120" height="120"/><use href="#br-word" ' + wordAt() + '/></symbol>',
  };
  return '<svg class="br-sprite" width="0" height="0" aria-hidden="true" focusable="false">' + names.map((k) => parts[k]).join('') + '</svg>';
}
/** The mark drawn in place (not through <use>), so a page can animate its sweep: the home page's "Sunday night" beat. */
const sweeping = () => '<svg class="logo" viewBox="0 0 120 120" aria-hidden="true">' + mark('medium', PAGE, 'br-g-sun', 'hand') + '</svg>';
const BLOCKS = {
  'index.html': { sprite: sprite(['br-mark', 'br-mark-lg', 'br-word', 'br-logo']), sweep: sweeping() },
  'radar/index.html': { sprite: sprite(['br-mark', 'br-word']) },
  'demo/index.html': { sprite: sprite(['br-mark', 'br-word']) },
};
/** html with every <!--logo:name-->...<!--/logo:name--> block of that page filled in. */
function fill(file, html) {
  for (const name of Object.keys(BLOCKS[file])) {
    const re = new RegExp('<!--logo:' + name + '-->[\\s\\S]*?<!--/logo:' + name + '-->');
    if (!re.test(html)) throw new Error(file + ' has no <!--logo:' + name + '--> block');
    html = html.replace(re, () => '<!--logo:' + name + '-->' + BLOCKS[file][name] + '<!--/logo:' + name + '-->');
  }
  return html;
}

// ---------- files ----------
const svg = (w, h, inner) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="BonRadar">' + inner + '</svg>\n';
/** A square icon in the night color with a soft glow. fillPart: how much of the square the mark takes. round: corner radius (0 = full square). */
function icon(fillPart, size, round) {
  const m = 512 * fillPart, o = (512 - m) / 2;
  return svg(512, 512, '<defs><radialGradient id="bg" cx="20%" cy="0%" r="120%"><stop offset="0" stop-color="#18213d"/><stop offset=".6" stop-color="#0c1222"/><stop offset="1" stop-color="#0a0f1c"/></radialGradient></defs>'
    + '<rect width="512" height="512"' + (round ? ' rx="' + round + '"' : '') + ' fill="url(#bg)"/><g transform="translate(' + n(o) + ' ' + n(o) + ') scale(' + n(m / 120) + ')">' + mark(size, NIGHT, 'sw') + '</g>');
}
const FILES = {
  'icons/bonradar-logo.svg': svg(LOGO_W, 120, mark('large', NIGHT, 'sw') + '<svg ' + wordAt() + ' viewBox="0 0 ' + WORD_W + ' ' + WORD_H + '">' + word(NIGHT) + '</svg>'),
  'icons/bonradar-mark.svg': svg(120, 120, mark('large', NIGHT, 'sw')),
  'icons/app-icon.svg': icon(.76, 'large', 0),            // icon-512.png, icon-192.png, apple-touch-icon.png
  'icons/app-icon-maskable.svg': icon(.58, 'large', 0),   // icon-maskable-512.png: the mark stays inside the safe circle
  'icons/favicon.svg': icon(.84, 'small', 112),           // browser tab; favicon-32.png is its 32 px picture
};
// [file, drawn from, width in pixels, height if not square]
// email-logo.png: the logo in the weekly email (scripts/digest-email.js shows it 131 x 36; three times that for sharp screens),
// on no background, for the email's night band. Mail programs show no SVG, so the email carries this picture.
const EMAIL_LOGO = { w: 131, h: 36, scale: 3 };
const PNGS = [['icons/icon-512.png', 'icons/app-icon.svg', 512], ['icons/icon-192.png', 'icons/app-icon.svg', 192], ['icons/apple-touch-icon.png', 'icons/app-icon.svg', 180],
  ['icons/icon-maskable-512.png', 'icons/app-icon-maskable.svg', 512], ['icons/favicon-32.png', 'icons/favicon.svg', 32],
  ['icons/email-logo.png', 'icons/bonradar-logo.svg', EMAIL_LOGO.w * EMAIL_LOGO.scale, EMAIL_LOGO.h * EMAIL_LOGO.scale]];

/** Redraws the PNG files. only: part of a file name, to redraw just that one (--png=email). */
async function pngs(only) {
  const { chromium } = require('playwright');
  const b = await chromium.launch();
  let count = 0;
  for (const [out, src, w, h = w] of PNGS) {
    if (only && out.indexOf(only) < 0) continue;
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await p.setContent('<body style="margin:0;background:transparent">' + FILES[src].replace('<svg ', '<svg width="' + w + '" height="' + h + '" style="display:block" ') + '</body>');
    await p.screenshot({ path: path.join(ROOT, out), omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
    await p.close(); count++;
  }
  await b.close();
  return count;
}
module.exports = { FILES, PNGS, BLOCKS, fill, WORD_W, WORD_H, LOGO_W, EMAIL_LOGO };
if (require.main === module) {
  for (const f of Object.keys(FILES)) fs.writeFileSync(path.join(ROOT, f), FILES[f]);
  for (const f of Object.keys(BLOCKS)) fs.writeFileSync(path.join(ROOT, f), fill(f, fs.readFileSync(path.join(ROOT, f), 'utf8')));
  const png = process.argv.find((a) => /^--png(=|$)/.test(a));
  const done = (count) => console.log('make-logo: ' + Object.keys(FILES).length + ' svg files, ' + Object.keys(BLOCKS).length + ' pages' + (png ? ', ' + count + ' png files' : '') + ' (word ' + WORD_W + ' x ' + WORD_H + ', logo ' + LOGO_W + ' x 120)');
  if (png) pngs(png.split('=')[1]).then(done, (e) => { console.error(e); process.exit(1); }); else done();
}
