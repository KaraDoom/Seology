/** One stylesheet for both reports. No outside fonts or files, so a report opens anywhere and prints as it looks. */
export const STYLE = `
:root {
  --paper: #ffffff; --ink: #16242b; --soft: #52636b; --line: #cfd8da; --wash: #eef3f2;
  --open: #0b6b57; --stop: #b3261e; --stop-wash: #fbecea; --unsure: #7a5a00; --unsure-wash: #faf3df;
  --face: "Segoe UI", "Helvetica Neue", Arial, sans-serif;
  --size: 11pt; --small: 9.5pt;
}
@page { size: A4; margin: 16mm 17mm 18mm; }
* { box-sizing: border-box; }
html, body { overflow-x: clip; }
body { margin: 0; background: var(--paper); color: var(--ink); font: var(--size)/1.5 var(--face); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
main { max-width: 176mm; margin: 0 auto; padding: 12mm 0; }
h1, h2, h3 { line-height: 1.2; margin: 0; overflow-wrap: anywhere; min-width: 0; break-after: avoid; }
h1 { font-size: 25pt; font-weight: 700; letter-spacing: -0.015em; max-width: 19ch; }
h2 { font-size: 15pt; font-weight: 700; margin: 7mm 0 2.5mm; }
h3 { font-size: 11.5pt; font-weight: 700; }
p { margin: 0 0 2.5mm; max-width: 68ch; }
a { color: inherit; }
a:focus-visible { outline: 2px solid var(--open); outline-offset: 2px; }
.top { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 3mm; margin-bottom: 8mm; border-bottom: 1.5pt solid var(--ink); }
.brand { font-weight: 700; font-size: 13pt; }
.soft, .top span:last-child { color: var(--soft); }
.small { font-size: var(--small); }
.draft-note { background: var(--unsure-wash); color: var(--unsure); font-weight: 600; padding: 2.5mm 4mm; margin-bottom: 7mm; }
.draft-mark { position: fixed; inset: 0; display: grid; place-items: center; pointer-events: none; z-index: 2; }
.draft-mark span { font-size: 120pt; font-weight: 700; color: var(--unsure); opacity: 0.09; transform: rotate(-32deg); }
.verdict { font-size: 14pt; line-height: 1.4; margin: 4mm 0 6mm; max-width: 56ch; }
.route { list-style: none; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin: 0 0 4mm; padding: 0; }
.route li { border-top: 3pt solid var(--open); padding: 2.5mm 4mm 0 0; }
.route li.stop { border-top-color: var(--stop); }
.route li.unsure { border-top-style: dashed; border-top-color: var(--unsure); }
.route b { display: block; font-size: 13pt; color: var(--open); }
.route .stop b { color: var(--stop); }
.route .unsure b { color: var(--unsure); }
.route span { font-size: var(--small); color: var(--soft); display: block; line-height: 1.35; }
.actions { list-style: none; counter-reset: n; margin: 0; padding: 0; }
.actions li { counter-increment: n; display: grid; grid-template-columns: 11mm minmax(0, 1fr); padding: 3mm 0; border-top: 0.5pt solid var(--line); break-inside: avoid; }
.actions li::before { content: counter(n); font-size: 20pt; font-weight: 700; line-height: 1; color: var(--open); }
.actions p { margin: 1mm 0 0; }
.serious { background: var(--stop-wash); padding: 4mm 5mm; margin: 3mm 0; break-inside: avoid; }
.serious h3 { color: var(--stop); }
.serious p { margin: 1mm 0 0; }
.problem { padding: 4mm 0 2mm; border-top: 0.5pt solid var(--line); }
.problem h3 { margin-bottom: 1mm; }
.problem p { orphans: 3; widows: 3; }
.label { font-weight: 600; }
p.label { break-after: avoid; margin-bottom: 1mm; }
ul.evidence { margin: 1mm 0 3mm; padding: 0; list-style: none; font-size: var(--small); }
ul.evidence li { padding: 0.8mm 0 0.8mm 3mm; border-left: 2pt solid var(--line); margin-bottom: 1mm; overflow-wrap: anywhere; }
ul.evidence li { break-inside: avoid; }
ul.evidence span { color: var(--soft); display: block; }
table { border-collapse: collapse; width: 100%; font-size: var(--small); margin: 2mm 0 3mm; }
th, td { text-align: left; vertical-align: top; padding: 1.6mm 3mm 1.6mm 0; border-bottom: 0.5pt solid var(--line); overflow-wrap: anywhere; }
th { font-weight: 600; border-bottom: 1pt solid var(--ink); overflow-wrap: normal; }
tr { break-inside: avoid; }
thead { display: table-header-group; }
.num { text-align: right; font-variant-numeric: tabular-nums; }
.keep { white-space: nowrap; }
.big { font-size: 26pt; font-weight: 700; line-height: 1.1; margin: 0 0 1mm; font-variant-numeric: tabular-nums; }
.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 10mm; }
.next-page { break-before: page; }
.foot { margin-top: 4mm; padding-top: 2.5mm; border-top: 0.5pt solid var(--line); color: var(--soft); font-size: var(--small); }
@media screen and (max-width: 720px) { main { padding: 6mm 5mm; } .route, .pair { grid-template-columns: minmax(0, 1fr); gap: 3mm; } h1 { font-size: 21pt; } }
@media print { main { max-width: none; padding: 0; } }
`;
