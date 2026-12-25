export const CSS = `
:root {
  --ground: #f3f5f5; --paper: #ffffff; --ink: #16242b; --soft: #52636b; --line: #d5dcde; --hover: #eaeeee;
  --open: #0b6b57; --open-dark: #085444; --stop: #b3261e; --stop-wash: #fbecea; --unsure: #7a5a00; --unsure-wash: #faf3df;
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
.bar { background: var(--ink); color: var(--paper); }
.bar > div { max-width: 1120px; margin: 0 auto; padding: 0 24px; min-height: 56px; display: flex; align-items: center; gap: 24px; }
.bar a, .bar button { color: var(--paper); text-decoration: none; }
.bar a:hover, .bar button:hover { text-decoration: underline; }
.bar :focus-visible { outline-color: var(--paper); }
.bar .brand { font-weight: 600; font-size: 18px; margin-right: auto; }
.bar button { background: none; border: 0; font: inherit; padding: 0; cursor: pointer; }
main { max-width: 1120px; margin: 0 auto; padding: 32px 24px 80px; }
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
.tabs { display: flex; flex-wrap: wrap; gap: 4px 24px; border-bottom: 1px solid var(--line); margin-bottom: 28px; }
.tabs a { padding: 8px 0 10px; color: var(--soft); text-decoration: none; border-bottom: 3px solid transparent; margin-bottom: -1px; }
.tabs a:hover { color: var(--ink); }
.tabs a[aria-current] { color: var(--ink); font-weight: 600; border-bottom-color: var(--open); }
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
.sev { font-size: 14px; font-weight: 600; color: var(--soft); }
.sev.critical, .sev.high { color: var(--stop); }
.sev.medium { color: var(--unsure); }
.found { list-style: none; margin: 12px 0 0; padding: 0; font-size: 14px; }
.found li { padding: 8px 0; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
.found span { display: block; color: var(--soft); }
label, legend { font-weight: 600; display: block; margin-bottom: 4px; }
.field { margin-bottom: 20px; }
.hint { font-size: 14px; color: var(--soft); margin: 0 0 8px; }
input[type=text], input[type=password], textarea, select { width: 100%; font: inherit; color: inherit; padding: 8px 12px; min-height: 40px; background: var(--paper); border: 1px solid #8b999e; border-radius: 8px; }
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
@media (max-width: 720px) {
  main { padding: 24px 16px 64px; }
  .bar > div { padding: 0 16px; gap: 16px; }
  .route, .pair { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .list summary { grid-template-columns: minmax(0, 1fr) auto; gap: 0 12px; padding: 12px 16px; }
  .list summary .sev { grid-column: 1 / -1; }
  .list .body { padding: 4px 16px 16px; }
  th, td { padding: 10px 12px; }
}
@media (prefers-reduced-motion: reduce) { * { transition: none; } }
`;

/** The only script: keeps the progress list fresh while something runs, and stops double clicks. */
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
document.addEventListener('submit', (event) => {
  const button = event.submitter;
  if (!button) return;
  setTimeout(() => { button.disabled = true; if (button.dataset.busy) button.textContent = button.dataset.busy; });
});
addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });
`;
