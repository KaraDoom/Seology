export const CSS = `
:root {
  --ground: #f3f5f5; --paper: #ffffff; --ink: #16242b; --soft: #52636b; --line: #d5dcde; --hover: #eaeeee;
  --open: #0b6b57; --open-dark: #085444; --stop: #b3261e; --stop-wash: #fbecea; --unsure: #7a5a00; --unsure-wash: #faf3df;
  --critical: #7f1d1d; --high: #c2412d; --medium: #e39a6b; --low: #c3cdd0; --rest: #a9b6ba; --rail: #16242b; --rail-up: #22343d; --rail-soft: #a9bac1;
  --face: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif;
  --mono: "Cascadia Mono", Consolas, ui-monospace, Menlo, monospace;
}
* { box-sizing: border-box; }
html, body { overflow-x: clip; }
body { margin: 0; background: var(--ground); color: var(--ink); font: 16px/1.5 var(--face); }
a { color: var(--open); text-underline-offset: 3px; }
a:hover { color: var(--open-dark); }
:focus-visible { outline: 3px solid var(--open); outline-offset: 2px; border-radius: 4px; }
h1, h2, h3 { line-height: 1.25; margin: 0; font-weight: 600; overflow-wrap: anywhere; min-width: 0; }
h1 { font-size: 28px; letter-spacing: -0.01em; }
h2 { font-size: 20px; margin: 40px 0 12px; }
h3 { font-size: 16px; }
p { margin: 0 0 12px; max-width: 68ch; }
.soft { color: var(--soft); }
.small { font-size: 14px; }
body.app { display: grid; grid-template-columns: 232px minmax(0, 1fr); min-height: 100vh; }
body.app main { width: 100%; }
.brand { font-weight: 600; font-size: 20px; text-decoration: none; }
.plainbar { padding: 20px 32px; }
.plainbar .brand { color: var(--ink); }
.menu { background: var(--rail); color: var(--paper); padding: 20px 12px; display: flex; flex-direction: column; gap: 20px; position: sticky; top: 0; height: 100vh; overflow: auto; }
.menu :focus-visible { outline-color: var(--paper); outline-offset: -3px; }
.menu .brand { color: var(--paper); padding: 0 12px; }
.menu nav { display: flex; flex-direction: column; gap: 2px; }
.menu nav a, .menu button { display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 0 12px; border-radius: 8px; color: var(--rail-soft); text-decoration: none; font-size: 15px; transition: background-color 120ms ease-out, color 120ms ease-out; }
.menu nav a:hover, .menu button:hover { background: var(--rail-up); color: var(--paper); }
.menu nav a[aria-current] { background: var(--rail-up); color: var(--paper); font-weight: 600; }
.menu nav small { margin-left: auto; font-variant-numeric: tabular-nums; font-weight: 400; }
.menu nav p { margin: 24px 0 8px; padding: 0 12px; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
.menu nav p ~ a[href='/website'] { margin-top: 24px; }
.menu svg { flex: none; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.menu form { margin-top: auto; }
.menu button { background: none; border: 0; font: inherit; font-size: 15px; width: 100%; cursor: pointer; }
main { max-width: 1320px; margin: 0 auto; padding: 32px 32px 80px; min-width: 0; }
.narrow { max-width: 640px; }
.head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: 16px; margin-bottom: 24px; }
.head p { margin: 4px 0 0; }
.actions { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.button, button.main, button.plain { display: inline-flex; align-items: center; min-height: 40px; padding: 8px 16px; border-radius: 8px; font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; border: 1px solid var(--open); transition: background-color 120ms ease-out, border-color 120ms ease-out; }
.button.main, button.main { background: var(--open); color: var(--paper); }
.button.main:hover, button.main:hover { background: var(--open-dark); border-color: var(--open-dark); color: var(--paper); }
.button.plain, button.plain { background: var(--paper); color: var(--ink); border-color: var(--line); }
.button.plain:hover, button.plain:hover { background: var(--hover); }
button:active { transform: translateY(1px); }
button:disabled { opacity: 0.55; cursor: default; }
button.danger { color: var(--stop); }
.sheet { background: var(--paper); border: 1px solid var(--line); border-radius: 12px; padding: 24px; }
.sheet + .sheet { margin-top: 16px; }
.note { padding: 12px 16px; border-radius: 8px; margin-bottom: 20px; background: var(--unsure-wash); color: var(--unsure); }
.note.bad { background: var(--stop-wash); color: var(--stop); }
.note p, .note ul { margin: 0; }
.note ul { padding-left: 20px; }
.wide { overflow-x: auto; background: var(--paper); border: 1px solid var(--line); border-radius: 12px; }
table { border-collapse: collapse; width: 100%; font-size: 15px; }
th, td { text-align: left; padding: 12px 16px; border-bottom: 1px solid var(--line); vertical-align: top; }
tr:last-child td { border-bottom: 0; }
th { font-weight: 600; color: var(--soft); font-size: 14px; }
td a { font-weight: 600; }
.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.verdict { font-size: 20px; line-height: 1.4; margin-bottom: 20px; }
.route { list-style: none; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin: 0; padding: 0; }
.route li { border-top: 4px solid var(--open); padding: 12px 16px 0 0; }
.route li.stop { border-top-color: var(--stop); }
.route li.unsure { border-top-style: dashed; border-top-color: var(--unsure); }
.route b { display: block; font-size: 18px; font-weight: 600; color: var(--open); }
.route .stop b { color: var(--stop); }
.route .unsure b { color: var(--unsure); }
.route span { display: block; font-size: 14px; color: var(--soft); }
.list { background: var(--paper); border: 1px solid var(--line); border-radius: 12px; overflow: clip; }
.list details + details { border-top: 1px solid var(--line); }
.list summary { display: grid; grid-template-columns: 88px minmax(0, 1fr) auto; gap: 16px; padding: 12px 20px; cursor: pointer; list-style: none; align-items: baseline; }
.list summary::-webkit-details-marker { display: none; }
.list summary:hover { background: var(--hover); }
.list summary:focus-visible { outline-offset: -3px; }
.list summary b { font-weight: 600; }
.list .body { padding: 4px 20px 20px 124px; }
.list.two summary { grid-template-columns: minmax(0, 1fr) auto; }
.list.two .body { padding-left: 20px; }
.sev { font-size: 14px; white-space: nowrap; }
.sev i, .chip i, .side i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 8px; }
.sev.bad, .bad, .worse { color: var(--stop); font-weight: 600; }
.better { color: var(--open); font-weight: 600; }
.s-critical { background: var(--critical); } .s-high { background: var(--high); } .s-medium { background: var(--medium); } .s-low { background: var(--low); }
.d-strong, .one { background: var(--open); } .d-plain { background: var(--rest); }
.found { list-style: none; margin: 12px 0 0; padding: 0; font-size: 14px; }
.found li { padding: 8px 0; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
.found span { display: block; color: var(--soft); }
label, legend { font-weight: 600; display: block; margin-bottom: 4px; }
.field { margin-bottom: 20px; }
.hint { font-size: 14px; color: var(--soft); margin: 0 0 8px; }
input[type=text], input[type=search], input[type=password], textarea, select { width: 100%; font: inherit; color: inherit; padding: 8px 12px; min-height: 40px; background: var(--paper); border: 1px solid #8b999e; border-radius: 8px; }
textarea { min-height: 96px; resize: vertical; }
input[type=file] { font: inherit; max-width: 100%; }
.check { display: flex; gap: 12px; align-items: flex-start; font-weight: 400; margin-bottom: 0; }
.check input { width: 20px; height: 20px; margin: 2px 0 0; flex: none; accent-color: var(--open); }
.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 20px; }
.progress { list-style: none; margin: 0; padding: 0; font-size: 14px; max-height: 320px; overflow: auto; overflow-wrap: anywhere; }
.progress li { padding: 4px 0; color: var(--soft); }
.progress li:last-child { color: var(--ink); font-weight: 600; }
pre { font: 13px/1.5 var(--mono); background: var(--paper); border: 1px solid var(--line); border-radius: 8px; padding: 16px; overflow: auto; max-height: 480px; margin: 8px 0 16px; }
pre .plus { color: var(--open); }
pre .minus { color: var(--stop); }
iframe { width: 100%; height: 80vh; border: 1px solid var(--line); border-radius: 12px; background: var(--paper); }
.card { background: var(--paper); border: 1px solid var(--line); border-radius: 12px; padding: 20px 24px 24px; margin-bottom: 16px; min-width: 0; }
.card > header { margin-bottom: 16px; }
.card h2 { font-size: 18px; margin: 0; }
.card > header p { margin: 4px 0 0; font-size: 14px; color: var(--soft); }
.card > header p.verdict { font-size: 20px; color: var(--ink); margin: 4px 0 0; }
.card.fold { padding: 0; }
.card.fold > summary { padding: 16px 24px; font-weight: 600; cursor: pointer; border-radius: 12px; }
.card.fold > :not(summary) { margin-left: 24px; margin-right: 24px; }
.card.fold > :last-child { margin-bottom: 24px; }
.split-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.split-2.wide-left { grid-template-columns: minmax(0, 8fr) minmax(0, 5fr); }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(196px, 1fr)); gap: 16px; margin-bottom: 16px; }
.tile { background: var(--paper); border: 1px solid var(--line); border-radius: 12px; padding: 16px 20px; display: flex; flex-direction: column; gap: 4px; text-align: left; font: inherit; color: inherit; min-width: 0; }
.tile > span:first-child { font-size: 14px; color: var(--soft); }
.tile b { font-size: 32px; line-height: 1.2; font-weight: 600; letter-spacing: -0.01em; }
.tile b.none { font-size: 20px; line-height: 38px; color: var(--soft); letter-spacing: 0; }
.tile em { font-style: normal; font-size: 15px; font-weight: 400; color: var(--soft); letter-spacing: 0; }
.tile small { font-size: 14px; color: var(--soft); overflow-wrap: anywhere; }
button.tile { cursor: pointer; transition: border-color 120ms ease-out, background-color 120ms ease-out; }
button.tile:hover { border-color: var(--open); }
button.tile[aria-pressed=true] { border-color: var(--open); box-shadow: inset 0 0 0 1px var(--open); }
.route a { color: inherit; text-decoration: none; display: block; }
.route a:hover .name { text-decoration: underline; }
.route .name { font-size: 16px; color: var(--ink); }
.split { display: flex; gap: 2px; height: 10px; min-width: 6px; }
.split i { min-width: 3px; border-radius: 2px; }
.split i:last-child { border-radius: 2px 4px 4px 2px; }
.track { flex: 1; min-width: 60px; position: relative; }
.bars, .legend, .bells, .columns ol { list-style: none; margin: 0; padding: 0; }
.bars a, .bars div { display: grid; grid-template-columns: 136px minmax(0, 1fr) 36px; gap: 12px; align-items: center; min-height: 36px; padding: 0 8px; margin: 0 -8px; border-radius: 8px; color: inherit; text-decoration: none; font-size: 15px; }
.bars a:hover { background: var(--hover); }
.legend { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: 16px; font-size: 14px; color: var(--soft); }
.legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; }
.columns { position: relative; height: 232px; padding-left: 40px; }
.columns .grid, .scatter .grid { position: absolute; inset: 20px 0 28px; display: flex; flex-direction: column; justify-content: space-between; font-size: 13px; color: var(--soft); font-variant-numeric: tabular-nums; pointer-events: none; }
.grid span { height: 0; line-height: 0; border-top: 1px solid var(--line); position: relative; margin-left: 40px; }
.grid span { text-indent: -40px; }
.columns ol { position: absolute; inset: 20px 0 0 40px; display: flex; justify-content: space-around; }
.columns li { flex: 1; min-width: 0; max-width: 96px; display: flex; flex-direction: column; text-align: center; }
.columns li > a, .columns .hit { flex: 1; display: flex; align-items: flex-end; justify-content: center; border-radius: 4px; color: inherit; text-decoration: none; min-height: 0; }
.columns li > a:hover, .columns .hit:hover { background: rgb(22 36 43 / 0.05); }
.columns small { height: 28px; padding-top: 8px; font-size: 13px; color: var(--soft); white-space: nowrap; }
.stack { display: flex; flex-direction: column-reverse; gap: 2px; width: 24px; position: relative; }
.stack i { min-height: 2px; }
.stack b { position: absolute; bottom: calc(100% + 2px); left: -20px; right: -20px; font-size: 14px; line-height: 18px; }
.stack i:last-child { border-radius: 4px 4px 0 0; }
.scatter { position: relative; height: 296px; }
.scatter .plot { position: absolute; inset: 20px 12px 28px 48px; }
.scatter .band { position: absolute; top: 0; bottom: 0; background: rgb(11 107 87 / 0.07); }
.dot { position: absolute; width: 24px; height: 24px; margin: 0 0 -12px -12px; display: grid; place-items: center; border-radius: 50%; }
.dot::before { content: ""; width: 9px; height: 9px; border-radius: 50%; background: var(--rest); box-shadow: 0 0 0 2px var(--paper); transition: transform 120ms ease-out; }
.dot.strong::before { background: var(--open); }
.dot:hover, .dot:focus-visible { z-index: 1; }
.dot:hover::before { transform: scale(1.4); }
.scatter .axis { position: absolute; left: 48px; right: 12px; bottom: 0; height: 24px; font-size: 13px; color: var(--soft); }
.axis span { position: absolute; transform: translateX(-50%); }
.bells li { display: grid; grid-template-columns: minmax(96px, 240px) minmax(0, 1fr) 64px; gap: 16px; align-items: center; min-height: 36px; font-size: 15px; border-radius: 8px; }
.bells li:hover { background: var(--hover); }
.bells .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bells .track { height: 12px; margin: 0 8px; }
.bells .line { position: absolute; top: 5px; height: 2px; background: var(--rest); }
.bells .end { position: absolute; top: 0; width: 12px; height: 12px; margin-left: -6px; border-radius: 50%; background: var(--rest); box-shadow: 0 0 0 2px var(--paper); }
.bells .end.now { background: var(--open); }
.meter { display: block; height: 8px; border-radius: 4px; background: #dfe6e6; min-width: 56px; flex: 1; margin: 6px 0; }
.meter i { display: block; height: 100%; border-radius: 4px; background: var(--open); }
.meter.fair i { background: #b98300; } .meter.poor i { background: var(--high); }
.with-bar { display: flex; align-items: center; gap: 10px; font-variant-numeric: tabular-nums; }
.pages .with-bar { justify-content: flex-end; }
.pages .split { width: 48px !important; }
.pips { display: inline-flex; gap: 3px; margin-right: 10px; vertical-align: middle; border-radius: 2px; }
.pips i { width: 18px; height: 6px; border-radius: 2px; background: var(--open); }
.pips .stop { background: var(--stop); } .pips .some { background: var(--medium); } .pips .unsure { background: none; border: 1px dashed var(--unsure); }
.matrix { display: grid; grid-template-columns: 92px repeat(3, minmax(0, 1fr)); font-size: 15px; }
.matrix > * { border-top: 1px solid var(--line); padding: 8px; }
.matrix > .top { border-top: 0; font-size: 14px; color: var(--soft); padding-top: 0; }
.matrix .side { padding-left: 0; font-size: 14px; }
.matrix .cell { border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 2px; }
.job { display: flex; gap: 8px; padding: 6px 8px; border-radius: 8px; color: var(--ink); text-decoration: none; line-height: 1.35; }
.job:hover { background: var(--hover); }
.job b { flex: none; width: 20px; height: 20px; border-radius: 50%; background: var(--open); color: var(--paper); font-size: 13px; line-height: 20px; text-align: center; }
.scroll { overflow-x: auto; margin: 0 -24px; padding: 0 24px; }
.card table { font-size: 15px; }
.card th, .card td { padding: 10px 12px; }
.card th:first-child, .card td:first-child { padding-left: 0; }
.card th:last-child, .card td:last-child { padding-right: 0; }
td small { display: block; font-size: 14px; color: var(--soft); overflow-wrap: anywhere; }
td { overflow-wrap: break-word; }
th button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; white-space: nowrap; }
th button:hover { color: var(--ink); }
th button::after { content: "↕"; margin-left: 4px; opacity: 0.45; }
th[aria-sort=ascending] button::after { content: "↑"; opacity: 1; }
th[aria-sort=descending] button::after { content: "↓"; opacity: 1; }
.tools { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin-bottom: 12px; }
.tools[hidden] { display: none; }
.tools input[type=search] { flex: 1 1 200px; max-width: 320px; }
.tools select { width: auto; }
.tools p { margin: 0; }
.seg { display: inline-flex; background: var(--ground); border-radius: 10px; padding: 3px; }
.seg button { font: inherit; font-size: 15px; border: 0; background: none; padding: 6px 12px; border-radius: 8px; cursor: pointer; color: var(--soft); }
.seg button[aria-pressed=true] { background: var(--paper); color: var(--ink); box-shadow: 0 1px 2px rgb(22 36 43 / 0.16); }
.chips { display: flex; flex-wrap: wrap; gap: 8px; }
.chip { font: inherit; font-size: 15px; display: inline-flex; align-items: center; gap: 4px; min-height: 36px; padding: 0 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--paper); color: var(--ink); cursor: pointer; transition: background-color 120ms ease-out, border-color 120ms ease-out; }
.chip i { margin-right: 4px; }
.chip:hover { background: var(--hover); }
.chip[aria-pressed=true] { border-color: var(--open); box-shadow: inset 0 0 0 1px var(--open); }
button.link { font: inherit; font-size: 15px; background: none; border: 0; color: var(--open); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; padding: 4px; }
.explorer .list { border-radius: 8px; }
.explorer .list summary { grid-template-columns: 104px minmax(0, 1fr) auto 12px; align-items: center; }
.explorer .list summary::after { content: ""; width: 7px; height: 7px; border: solid var(--soft); border-width: 0 1.5px 1.5px 0; transform: rotate(45deg) translate(-2px, -2px); transition: transform 120ms ease-out; }
.explorer .list details[open] > summary::after { transform: rotate(225deg) translate(-2px, -2px); }
.explorer .title small { display: block; font-size: 14px; color: var(--soft); }
.explorer .count { font-size: 14px; color: var(--soft); }
.explorer .list .body { padding: 4px 20px 20px; }
.explorer .scroll { margin: 0; padding: 0; }
.panel-title { margin: 20px 0 8px; }
.js .panel-title { display: none; }
.why { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; margin-bottom: 16px; font-size: 15px; }
.why h3, .detail h3 { font-size: 14px; color: var(--soft); margin-bottom: 4px; }
.evidence td:first-child { min-width: 128px; }
.detail { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; background: var(--ground); border-radius: 8px; padding: 16px 20px; }
.detail dl { margin: 0; font-size: 15px; }
.detail dl div { display: grid; grid-template-columns: 104px minmax(0, 1fr); gap: 8px; padding: 4px 0; }
.detail dt { color: var(--soft); }
.detail dd { margin: 0; overflow-wrap: anywhere; }
.snippet { background: var(--paper); border: 1px solid var(--line); border-radius: 8px; padding: 12px 16px; margin: 8px 0; }
.snippet cite { font-style: normal; font-size: 13px; color: var(--soft); display: block; overflow-wrap: anywhere; }
.snippet b { font-size: 18px; font-weight: 400; color: #1a3fa8; line-height: 1.3; display: block; margin: 2px 0; }
.snippet p { font-size: 14px; margin: 0; }
button.expand { font: inherit; font-weight: 600; background: none; border: 0; padding: 0; color: var(--open); cursor: pointer; text-align: left; overflow-wrap: anywhere; }
button.expand:hover { text-decoration: underline; }
.pages tbody tr:first-child td { border-bottom: 0; border-top: 1px solid var(--line); }
.pages .more td { border: 0; padding: 0 0 12px; }
.jump { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 8px; }
.jump a { display: flex; gap: 8px; align-items: baseline; padding: 8px 12px; background: var(--paper); border: 1px solid var(--line); border-radius: 8px; color: var(--ink); text-decoration: none; font-size: 15px; }
.jump a:hover { background: var(--hover); }
[data-tip] { cursor: default; }
a[data-tip] { cursor: pointer; }
.tip { position: fixed; z-index: 10; pointer-events: none; background: var(--ink); color: var(--paper); border-radius: 8px; padding: 8px 12px; font-size: 14px; line-height: 1.4; max-width: 280px; overflow-wrap: anywhere; }
.tip b, .tip span { display: block; }
.tip span { color: #cbd6da; }
.foot { margin-top: 16px; }
.live { margin-top: 16px; }
.working { font-weight: 600; color: var(--open); }
.bars.wide-names a, .bars.wide-names div { grid-template-columns: minmax(96px, 200px) minmax(0, 1fr) 56px; }
.bars .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.scroll.tall { max-height: 480px; overflow: auto; }
.word { border: 1px solid var(--line); border-radius: 8px; padding: 4px 12px; font-size: 15px; overflow-wrap: anywhere; }
.share { display: flex; flex-wrap: wrap; gap: 12px 20px; align-items: center; justify-content: space-between; margin-top: 20px; padding-top: 20px; border-top: 1px solid var(--line); }
.share p { margin: 0; }
.once { background: var(--ground); border-radius: 8px; padding: 16px 20px; margin-bottom: 16px; }
.once dl { margin: 0; }
.once dl div { display: grid; grid-template-columns: 96px minmax(0, 1fr); padding: 4px 0; }
.once dt { color: var(--soft); }
.once dd { margin: 0; overflow-wrap: anywhere; }
.once code { font-size: 18px; }
code { font-family: var(--mono); font-size: 0.92em; overflow-wrap: anywhere; }
.payform { border-top: 1px solid var(--line); margin-top: 16px; padding-top: 20px; }
.steps { padding-left: 20px; margin: 0 0 20px; }
.steps li { padding: 2px 0; }
.first { padding-left: 24px; margin: 0 0 20px; }
.first li { padding: 4px 0 4px 4px; }
.first p { margin: 0; color: var(--soft); }
.leave { display: flex; justify-content: flex-end; margin-bottom: 8px; }
input[type=email] { width: 100%; font: inherit; color: inherit; padding: 8px 12px; min-height: 40px; background: var(--paper); border: 1px solid #8b999e; border-radius: 8px; }
.trap { position: absolute; left: -9999px; }
.site { font-size: 17px; }
.site main { max-width: none; padding: 0; }
.site-top, .site-foot, .hero, .band, .text { padding-left: max(24px, calc((100vw - 1200px) / 2)); padding-right: max(24px, calc((100vw - 1200px) / 2)); }
.site-top { background: var(--rail); display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px 24px; padding-top: 20px; padding-bottom: 20px; }
.site-top .brand { color: var(--paper); }
.site-top nav { display: flex; flex-wrap: wrap; gap: 4px 24px; }
.site-top nav a { color: var(--rail-soft); text-decoration: none; padding: 4px 0; font-size: 16px; }
.site-top nav a:hover { color: var(--paper); }
.site-top :focus-visible, .hero :focus-visible { outline-color: var(--medium); }
.hero { background: var(--rail); color: var(--paper); display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 56px; align-items: center; padding-top: 48px; padding-bottom: 80px; }
.hero h1 { font-size: clamp(36px, 4.6vw, 60px); line-height: 1.06; letter-spacing: -0.025em; text-wrap: balance; }
.hero-text > p { font-size: 20px; color: #cbd6da; margin: 24px 0 32px; max-width: 38ch; }
.button.ghost { border-color: #52636b; color: var(--paper); }
.button.ghost:hover { background: var(--rail-up); }
.demo { background: var(--paper); color: var(--ink); border-radius: 16px; padding: 24px; font-size: 16px; }
.demo-name { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; font-weight: 600; margin: 0; max-width: none; }
.demo-name span { color: var(--unsure); background: var(--unsure-wash); font-weight: 400; font-size: 14px; padding: 2px 8px; border-radius: 6px; }
.demo-verdict { font-size: 19px; margin: 12px 0 16px; }
.demo-steps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
.demo-steps button { display: flex; flex-direction: column; font: inherit; text-align: left; background: none; border: 0; border-top: 4px solid var(--open); padding: 12px 12px 14px 10px; cursor: pointer; color: var(--ink); border-radius: 0 0 8px 8px; transition: background-color 120ms ease-out; }
.demo-steps .some, .demo-steps .stop { border-top-color: var(--stop); }
.demo-steps b { display: block; margin-bottom: 2px; line-height: 1.25; color: var(--open); }
.demo-steps .some b, .demo-steps .stop b { color: var(--stop); }
.demo-steps span { font-size: 14px; color: var(--soft); }
.demo-steps button:hover { background: var(--hover); }
.demo-steps button[aria-selected=true] { background: var(--ground); }
.demo-text { background: var(--ground); border-radius: 8px; padding: 16px 20px 20px; margin-top: 8px; }
.js .demo-text { min-height: 232px; }
.demo-text h2 { font-size: 18px; margin: 4px 0 8px; }
.demo-text p { margin: 0 0 8px; }
.demo-text code { display: block; font-size: 14px; background: var(--paper); border-radius: 6px; padding: 8px 12px; margin: 0 0 12px; }
.band { padding-top: 88px; padding-bottom: 88px; }
.band h2 { font-size: 36px; letter-spacing: -0.02em; line-height: 1.15; margin: 0 0 32px; }
.checked { margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 56px; }
.checked div { display: grid; grid-template-columns: 148px minmax(0, 1fr); gap: 20px; padding: 20px 0; border-top: 1px solid var(--line); }
.checked dt { font-weight: 600; }
.checked dd { margin: 0; color: var(--soft); }
.plainly { background: var(--paper); display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 48px; }
.plainly h2 { grid-column: 1 / -1; }
.plainly .large { font-size: 22px; line-height: 1.3; text-decoration: line-through; text-decoration-color: var(--high); text-decoration-thickness: 2px; }
.about { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: 0 56px; }
.prices { margin: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 0 48px; }
.prices div { border-top: 2px solid var(--ink); padding: 20px 0; }
.prices dt { font-weight: 600; }
.prices dd { margin: 0; color: var(--soft); }
.prices .price { font-size: 32px; color: var(--ink); font-variant-numeric: tabular-nums; }
.ask { background: #dfe9e6; display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 32px 56px; }
.ask h2 { margin-bottom: 16px; }
.site-foot { background: var(--rail); color: var(--rail-soft); display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto; gap: 24px 56px; padding-top: 40px; padding-bottom: 56px; font-size: 15px; }
.site-foot b { color: var(--paper); }
.site-foot a { color: var(--paper); }
.text { padding-top: 64px; padding-bottom: 88px; }
.text h1 { font-size: 40px; }
@media (max-width: 960px) {
  .hero, .ask, .about, .checked, .plainly { grid-template-columns: minmax(0, 1fr); }
  .hero { gap: 40px; padding-top: 32px; padding-bottom: 56px; }
  .plainly { gap: 24px; }
  .plainly h2 { margin-bottom: 0; }
  .band { padding-top: 56px; padding-bottom: 56px; }
  .band h2 { font-size: 28px; }
  .site-foot { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 560px) {
  .demo { padding: 16px; }
  .demo-steps { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .checked div { grid-template-columns: minmax(0, 1fr); gap: 4px; }
}
@media (max-width: 1100px) {
  .split-2, .split-2.wide-left { grid-template-columns: minmax(0, 1fr); gap: 0; }
  .detail, .why { grid-template-columns: minmax(0, 1fr); gap: 16px; }
}
@media (max-width: 860px) {
  body.app { display: block; }
  .menu { position: static; height: auto; padding: 12px 16px; flex-direction: row; flex-wrap: wrap; align-items: center; gap: 8px; }
  .menu .brand { padding: 0; margin-right: auto; }
  .menu form { margin: 0; }
  .menu button { width: auto; }
  .menu nav { order: 3; width: 100%; flex-direction: row; overflow-x: auto; }
  .menu nav a { flex: none; }
  .menu nav p { display: none; }
  .menu nav p ~ a[href='/website'] { margin-top: 0; }
}
@media (max-width: 720px) {
  main { padding: 24px 16px 64px; }
  .card { padding: 16px; }
  .scroll { margin: 0 -16px; padding: 0 16px; }
  .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .tile { padding: 12px 14px; }
  .tile b { font-size: 26px; }
  .matrix { grid-template-columns: minmax(0, 1fr); }
  .matrix .top, .matrix .cell:empty { display: none; }
  .matrix .side { padding: 12px 0 4px; font-weight: 600; }
  .matrix .cell { border: 0; padding: 0; }
  .matrix .cell::before { content: attr(data-name); font-size: 14px; color: var(--soft); padding: 4px 8px 0; }
  .bars a, .bars div { grid-template-columns: 124px minmax(0, 1fr) 28px; }
  .bars a, .bars div { gap: 8px; }
  .plainbar { padding-left: 16px; }
  .columns .many li:nth-child(even) small { visibility: hidden; }
  .bells li { grid-template-columns: 96px minmax(0, 1fr) 52px; gap: 8px; }
  .card table:not(.evidence, .short) { min-width: 600px; }
  .short, .short tbody { display: block; }
  .short thead { display: none; }
  .short tr { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; padding: 12px 0; border-bottom: 1px solid var(--line); }
  .short tr:last-child { border-bottom: 0; }
  .short td { border: 0; padding: 0; }
  .short td:nth-child(3):last-child { grid-column: 1 / -1; }
  .evidence, .evidence tbody, .evidence tr, .evidence td { display: block; }
  .evidence thead { display: none; }
  .evidence td { border: 0; padding: 2px 0 !important; }
  .evidence tr { border-top: 1px solid var(--line); padding: 10px 0; }
  .explorer .list summary { grid-template-columns: minmax(0, 1fr) 12px; }
  .explorer .list summary .count { grid-row: 3; }
  .explorer .list .body { padding: 4px 16px 16px; }
  .detail { padding: 12px; max-width: calc(100vw - 66px); }
  .route, .pair { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .list summary { grid-template-columns: minmax(0, 1fr) auto; gap: 0 12px; padding: 12px 16px; }
  .list summary .sev { grid-column: 1 / -1; }
  .list .body { padding: 4px 16px 16px; }
  th, td { padding: 10px 12px; }
}
@media (prefers-reduced-motion: reduce) { * { transition: none; } }
`;

/** The only script: progress, filters, sorting and chart details. Every page also works without it. */
export const JS = `
const box = document.querySelector('[data-job]');
if (box) {
  const list = box.querySelector('ol');
  const tick = async () => {
    try {
      const res = await fetch(box.dataset.job, { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error();
      const job = await res.json();
      if (job.status !== 'running') return location.reload();
      if (job.lines.length !== list.children.length) {
        list.replaceChildren(...job.lines.map((line) => Object.assign(document.createElement('li'), { textContent: line })));
        list.scrollTop = list.scrollHeight;
      }
    } catch {}
    setTimeout(tick, Number(box.dataset.wait));
  };
  setTimeout(tick, 1000);
}
document.documentElement.classList.add('js');

// On a phone the menu is a row that scrolls, so bring the current page into view.
const place = document.querySelector('.menu [aria-current]');
if (place) place.parentElement.scrollLeft = place.offsetLeft - place.parentElement.offsetLeft - 40;

// Notices scans that start or end while the page is open. Nothing is asked while the page is out of sight.
const liveBox = document.querySelector('[data-live]');
if (liveBox) {
  const known = JSON.parse(liveBox.dataset.live);
  const sign = liveBox.querySelector('[data-live-note]');
  let timer;
  let changed = false;
  const look = async () => {
    clearTimeout(timer);
    if (document.hidden) return;
    let busy = Object.values(known).some((s) => s.startsWith('running'));
    try {
      const res = await fetch('/live?ids=' + Object.keys(known).join(','), { headers: { accept: 'application/json' } });
      if (!res.ok || res.redirected) throw new Error();
      const now = await res.json();
      changed ||= Object.keys(known).some((id) => now[id] && now[id].state !== known[id]);
      busy = Object.values(now).some((n) => n.state.startsWith('running'));
      for (const line of liveBox.querySelectorAll('[data-live-line]')) line.textContent = now[line.dataset.liveLine]?.line ?? '';
      sign.textContent = 'Updates by itself. Last looked at ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.';
      sign.hidden = false;
      // Never while someone is typing.
      if (changed && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return location.reload();
    } catch {}
    timer = setTimeout(look, Number(busy || changed ? liveBox.dataset.fast : liveBox.dataset.slow));
  };
  document.addEventListener('visibilitychange', look);
  timer = setTimeout(look, Number(liveBox.dataset.fast));
}

for (const box of document.querySelectorAll('[data-tabs]')) {
  const tabs = [...box.querySelectorAll('[role=tab]')];
  const pick = (tab, focus) => {
    for (const t of tabs) {
      t.setAttribute('aria-selected', String(t === tab));
      t.tabIndex = t === tab ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = t !== tab;
    }
    if (focus) tab.focus();
  };
  box.addEventListener('click', (event) => { const tab = event.target.closest('[role=tab]'); if (tab) pick(tab); });
  box.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (step && tabs.includes(document.activeElement)) pick(tabs[(tabs.indexOf(document.activeElement) + step + tabs.length) % tabs.length], true);
  });
  pick(tabs.find((t) => t.getAttribute('aria-selected') === 'true') ?? tabs[0]);
}

// Filters. What is chosen is kept in the address, so a reload or a shared link shows the same.
const state = new URLSearchParams(location.hash.slice(1).includes('=') ? location.hash.slice(1) : '');
const remember = () => {
  for (const [k, v] of [...state]) if (!v) state.delete(k);
  history.replaceState(null, '', state.size ? '#' + state : location.pathname + location.search);
};
const pressed = (button, on) => button.setAttribute('aria-pressed', String(on));
const words = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');

for (const root of document.querySelectorAll('[data-explorer]')) {
  const all = (q) => [...root.querySelectorAll(q)];
  const one = (q) => root.querySelector(q);
  const panels = all('[data-panel]');
  one('.tools').hidden = false;
  const show = () => {
    const kind = state.get('kind') || 'problem';
    for (const p of panels) p.hidden = p.dataset.panel !== kind;
    for (const b of all('[data-kind]')) pressed(b, b.dataset.kind === kind);
    for (const b of all('[data-toggle]')) pressed(b, (state.get(b.dataset.toggle) || '').split(',').includes(b.dataset.value));
    for (const s of all('[data-select]')) s.value = state.get(s.dataset.select) || '';
    const search = one('[data-search]');
    const text = (state.get('q') || '').toLowerCase();
    if (document.activeElement !== search) search.value = state.get('q') || '';
    const keys = ['severity', 'area', 'check', 'who'].filter((k) => state.get(k));
    let count = 0;
    for (const item of all('[data-item]')) {
      const group = item.closest('[data-group]');
      const fits = keys.every((k) => {
        const value = item.dataset[k] ?? group?.dataset[k];
        // "Not checked" and "in order" have no severity.
        return value === undefined || state.get(k).split(',').includes(value);
      }) && (!text || (item.textContent + ' ' + (group?.querySelector('summary').textContent ?? '')).toLowerCase().includes(text));
      item.hidden = !fits;
      if (fits && !item.closest('[data-panel][hidden]')) count++;
    }
    for (const g of all('[data-group]')) {
      const left = g.querySelectorAll('[data-item]:not([hidden])').length;
      g.hidden = !left;
      const label = g.querySelector('[data-count]');
      if (label) label.textContent = words(left, 'finding');
    }
    const active = keys.length > 0 || text !== '';
    one('[data-clear]').hidden = !active;
    one('[data-nothing]').hidden = count > 0 || !active;
    one('[data-result]').textContent = active ? count + ' shown' : '';
    for (const l of document.querySelectorAll('.list')) l.hidden = !l.querySelector('details:not([hidden])');
  };
  const set = (key, value) => { state.set(key, value); remember(); show(); };
  root.addEventListener('click', (event) => {
    const b = event.target.closest('button');
    if (!b) return;
    if (b.dataset.kind) set('kind', b.dataset.kind === 'problem' ? '' : b.dataset.kind);
    if (b.dataset.toggle) {
      const on = new Set((state.get(b.dataset.toggle) || '').split(',').filter(Boolean));
      on.has(b.dataset.value) ? on.delete(b.dataset.value) : on.add(b.dataset.value);
      set(b.dataset.toggle, [...on].join(','));
    }
    if ('clear' in b.dataset) {
      for (const k of ['severity', 'area', 'check', 'who', 'q']) state.delete(k);
      remember(); show();
    }
  });
  root.addEventListener('input', (event) => {
    if ('search' in event.target.dataset) set('q', event.target.value.trim());
    if (event.target.dataset.select) set(event.target.dataset.select, event.target.value);
  });
  // Charts and the plan lead into the list.
  const open = (ref) => {
    for (const k of ['severity', 'area', 'check', 'q', 'kind']) state.delete(k);
    show();
    const item = document.getElementById(ref);
    if (!item) return;
    item.open = true;
    item.scrollIntoView({ block: 'start' });
    item.querySelector('summary').focus({ preventScroll: true });
  };
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-filter], a[data-open]');
    if (!link) return;
    event.preventDefault();
    if (link.dataset.open) return open(link.dataset.open);
    for (const k of ['severity', 'area', 'check', 'q', 'kind']) state.delete(k);
    set(link.dataset.filter, link.dataset.value);
    root.scrollIntoView({ block: 'start' });
  });
  show();
  if (state.get('open')) { const ref = state.get('open'); state.delete('open'); remember(); open(ref); }
}

const pages = document.querySelector('[data-pages]');
if (pages) {
  const rows = [...pages.querySelectorAll('tbody[data-page]')];
  const search = pages.querySelector('[data-search]');
  const clear = pages.querySelector('[data-clear]');
  pages.querySelector('.tools').hidden = false;
  const unfold = (row, on) => { row.querySelector('.more').hidden = !on; row.querySelector('.expand').setAttribute('aria-expanded', String(on)); };
  const show = () => {
    const text = (state.get('q') || '').toLowerCase();
    const flag = state.get('show');
    if (document.activeElement !== search) search.value = state.get('q') || '';
    let count = 0;
    for (const r of rows) {
      const fits = (!flag || r.dataset.flags.split(' ').includes(flag)) && (!text || r.rows[0].cells[0].textContent.toLowerCase().includes(text));
      r.hidden = !fits;
      if (fits) count++;
    }
    for (const b of pages.querySelectorAll('[data-show]')) pressed(b, b.dataset.show === flag);
    clear.hidden = !flag && !text;
    pages.querySelector('[data-result]').textContent = words(count, 'page');
    pages.querySelector('[data-nothing]').hidden = count > 0;
  };
  for (const r of rows) unfold(r, false);
  pages.addEventListener('click', (event) => {
    const b = event.target.closest('button');
    if (!b) return;
    if (b.classList.contains('expand')) return unfold(b.closest('tbody'), b.getAttribute('aria-expanded') !== 'true');
    if (b.dataset.show) state.set('show', state.get('show') === b.dataset.show ? '' : b.dataset.show);
    if (b === clear) { state.delete('show'); state.delete('q'); }
    remember(); show();
  });
  search.addEventListener('input', () => { state.set('q', search.value.trim()); remember(); show(); });
  show();
  const wanted = state.get('page') && rows.find((r) => r.dataset.page === state.get('page'));
  if (wanted) { unfold(wanted, true); wanted.scrollIntoView({ block: 'center' }); wanted.querySelector('.expand').focus({ preventScroll: true }); }
}

// Column headings sort their table.
for (const table of document.querySelectorAll('table[data-sort]')) {
  const heads = [...table.tHead.rows[0].cells];
  const groups = table.tBodies.length > 1;
  const value = (row, i) => {
    const cell = row.cells[i];
    const text = cell.dataset.value ?? (cell.firstElementChild?.tagName === 'BUTTON' ? cell.firstElementChild : cell).textContent.trim();
    const number = Number(text.replace(/[,%]/g, '').replace('−', '-'));
    return text !== '' && !Number.isNaN(number) ? number : text.toLowerCase();
  };
  heads.forEach((head, i) => {
    if (!head.textContent) return;
    const button = Object.assign(document.createElement('button'), { type: 'button', textContent: head.textContent });
    head.replaceChildren(button);
    button.addEventListener('click', () => {
      const list = groups ? [...table.tBodies] : [...table.tBodies[0].rows];
      const first = (x) => value(groups ? x.rows[0] : x, i);
      const old = head.getAttribute('aria-sort');
      // Numbers start with the largest, words with A.
      const up = old ? old === 'descending' : !list.some((x) => typeof first(x) === 'number');
      for (const h of heads) h.removeAttribute('aria-sort');
      head.setAttribute('aria-sort', up ? 'ascending' : 'descending');
      list.sort((a, b) => {
        const [x, y] = [first(a), first(b)];
        // Words such as "Not checked" stay below the numbers either way.
        if (typeof x !== typeof y) return typeof x === 'number' ? -1 : 1;
        return (x < y ? -1 : x > y ? 1 : 0) * (up ? 1 : -1);
      });
      (groups ? table : table.tBodies[0]).append(...list);
    });
  });
}

// One small box shows the numbers behind any mark, on hover and on keyboard focus.
const tip = Object.assign(document.createElement('div'), { className: 'tip', hidden: true });
document.body.append(tip);
const showTip = (mark) => {
  tip.replaceChildren(...mark.dataset.tip.split('|').map((line, i) => Object.assign(document.createElement(i ? 'span' : 'b'), { textContent: line })));
  tip.hidden = false;
  const m = mark.getBoundingClientRect();
  const t = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(innerWidth - t.width - 8, m.left + m.width / 2 - t.width / 2)) + 'px';
  tip.style.top = (m.top - t.height - 8 > 8 ? m.top - t.height - 8 : m.bottom + 8) + 'px';
};
const hideTip = () => { tip.hidden = true; };
for (const kind of ['pointerover', 'focusin']) document.addEventListener(kind, (event) => { const mark = event.target.closest?.('[data-tip]'); mark ? showTip(mark) : hideTip(); });
for (const kind of ['focusout', 'scroll']) document.addEventListener(kind, hideTip, true);
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') hideTip(); });
document.addEventListener('submit', (event) => {
  const button = event.submitter;
  if (!button) return;
  setTimeout(() => { button.disabled = true; if (button.dataset.busy) button.textContent = button.dataset.busy; });
});
addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });
`;
