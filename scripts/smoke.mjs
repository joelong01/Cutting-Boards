// Smoke test of the built desktop app: one check for each feature that lives in the window and
// not in src/model, where the unit tests cannot reach it. Each check starts the app in its test
// profile (see TEST_RUN in electron/main.cts), runs one expression in the page and judges the
// answer. Run `npm run smoke`, which builds first. Exits 1 if any check fails.
//
// Two things keep it quick. The checks run several at a time, each launch in a profile of its own
// so they cannot disturb one another. And no launch waits a fixed time: it is given a `ready`
// expression and looks the moment that turns true (`--ready` in electron/main.cts).
import { spawn, spawnSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

let launches = 0;
/** The launches still running, so none is left behind when the run ends or is interrupted. */
const running = new Set();

/** End a launch and the app it started. On Windows a plain kill would stop the launcher and leave the app running. */
function stop(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill();
}

/** Leave nothing behind: stop any launch still running and delete every test profile folder, including ones from earlier runs. */
function cleanUp() {
  for (const child of running) stop(child);
  running.clear();
  for (const name of readdirSync(tmpdir())) {
    if (!name.startsWith('cutting-boards-test-smoke-')) continue;
    try {
      rmSync(join(tmpdir(), name), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // Still held by an app that is closing; the next run removes it.
    }
  }
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    cleanUp();
    process.exit(1);
  });
}

/** Start the app, whose window a test run keeps off every screen, with the given arguments, in a test profile no other launch is using, and resolve to its exit code and everything it printed. */
function launch(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['scripts/run.mjs', `--profile=smoke-${launches++}`, ...args], { cwd: root });
    running.add(child);
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => stop(child), 60000);
    child.on('close', (code) => {
      clearTimeout(timer);
      running.delete(child);
      resolve({ code, out });
    });
  });
}

/** True in the page once the design is on screen and the 3D view has drawn a few frames. */
const DRAWN = `!!window.boardScene && window.boardScene.renderer.info.render.frame > 5 && !!document.querySelector('.overlay.info strong')`;

/**
 * Open the page with a query string, wait until `ready` is true in it, evaluate an expression,
 * and return the value, or throw with what the app printed.
 */
async function probe(query, expression, ready = DRAWN) {
  const { out } = await launch([`--query=${query}`, `--eval=${expression}`, `--ready=${ready}`]);
  const line = out.split(/\r?\n/).find((l) => l.startsWith('eval '));
  if (!line) throw new Error(`no answer from the page:\n${out.slice(-600)}`);
  return JSON.parse(line.slice(5));
}

/** An expression that resolves, after `ms`, to the value of `after`: for checks that click something first. */
const later = (before, after, ms = 300) =>
  `(async () => { ${before}; await new Promise((r) => setTimeout(r, ${ms})); return ${after}; })()`;

/** True once the wizard dialog is open. */
const WIZARD = `!!document.querySelector('.modal')`;
/** True once the wizard has drawn at least n example pictures. */
const examples = (n) => `document.querySelectorAll('.wizard-examples img').length >= ${n}`;
/** True once the illustrated sheet has a picture for each of the brick board's ten stages. */
const ALL_PICTURES = `document.querySelectorAll('.print-steps img').length >= 10`;

// The brick starter design has these stages: 0 first glue-up, 1 flatten, 2 trim, 3 cross cut,
// 4 turn, 5 offset, 6 glue up, 7 trim, 8 flatten, 9 finish.
const checks = [
  ['save, list, open and delete a design file (.board), replace one saved under the old ending (.board.json), and refuse a path outside the designs folder or another kind of file', async () => {
    const { code, out } = await launch(['--selftest']);
    if (code !== 0) throw new Error(out.slice(-400));
  }],
  ['the window is titled with the design name and Cutting Boards, and draws the board in 3D', async () => {
    const r = await probe('preset=brick', `({ title: document.title, frames: window.boardScene.renderer.info.render.frame, tris: window.boardScene.renderer.info.render.triangles })`);
    if (r.title !== 'Hard maple brick - Cutting Boards' || !(r.frames > 5) || !(r.tris > 100)) throw new Error(JSON.stringify(r));
  }],
  ['the finished board is shown first, with no "later steps" notice and no edge tags', async () => {
    const r = await probe('preset=brick', `({ notice: !!document.querySelector('.not-final'), tags: window.boardScene.tagGroup.visible, heading: document.querySelector('.overlay.info strong').textContent })`);
    if (r.notice || r.tags || !/Sand and oil/.test(r.heading)) throw new Error(JSON.stringify(r));
  }],
  ['a Trim step tags the four sides, and Show finished board goes back to the end', async () => {
    const r = await probe('preset=brick&stage=8', later(
      `const before = { tags: window.boardScene.tagGroup.visible, notice: document.querySelector('.not-final')?.textContent ?? '' }; document.querySelector('.not-final button').click()`,
      `({ before, tags: window.boardScene.tagGroup.visible, notice: !!document.querySelector('.not-final'), heading: document.querySelector('.overlay.info strong').textContent })`));
    if (!r.before.tags || !/step 9 of 15/.test(r.before.notice) || r.tags || r.notice || !/Sand and oil/.test(r.heading)) throw new Error(JSON.stringify(r));
  }],
  ['going into the chamfer size shows the chamfer step, from the finished board or from an earlier step', async () => {
    const into = `[...document.querySelectorAll('.step.touch .field')].find((f) => f.querySelector('span')?.textContent === 'Chamfer').querySelector('input').dispatchEvent(new FocusEvent('focusin', { bubbles: true }))`;
    const seen = `({ heading: document.querySelector('.overlay.info strong').textContent, notice: !!document.querySelector('.not-final') })`;
    const end = await probe('preset=brick', later(into, seen));
    const early = await probe('preset=brick&stage=2', later(`const before = ${seen}; ${into}`, `({ before, after: ${seen} })`));
    if (!/Bottom edge detail/.test(end.heading) || !/Make flat/.test(early.before.heading) || !/Bottom edge detail/.test(early.after.heading)) throw new Error(JSON.stringify({ end, early }));
  }],
  ['a tile is selected by a click anywhere in it: its title, the space round its fields, a label, or a field, which also takes the focus', async () => {
    const card = `const card = (t) => [...document.querySelectorAll('.steps .step.touch')].find((c) => c.querySelector('strong').textContent === t); const info = () => document.querySelector('.overlay.info strong').textContent; const hit = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));`;
    const r = await probe('preset=brick', later(
      `${card} const seen = {}; const step = (t) => [...document.querySelectorAll('.steps .step:not(.touch)')].find((c) => c.querySelector('strong').textContent === t); hit(card('Juice groove').querySelector('header > strong')); setTimeout(() => { seen.title = info(); hit(card('Bottom edge detail').querySelector('.params')); }, 300); setTimeout(() => { seen.space = info(); const field = card('Juice groove').querySelector('.params .field input'); field.focus(); hit(field); }, 600); setTimeout(() => { seen.field = info(); seen.focused = document.activeElement === card('Juice groove').querySelector('.params .field input'); hit(card('Top edge detail').querySelector('.params .field span')); }, 900); setTimeout(() => { seen.label = info(); hit(step('Cross cut').querySelector('.params .field span, .params label span')); }, 1200); setTimeout(() => { seen.stepLabel = info(); hit(document.querySelector('.step.first .note')); }, 1500)`,
      `({ ...seen, first: info(), ticked: card('Juice groove').querySelector('input').checked })`, 1900));
    if (!/14\. Juice groove/.test(r.title) || !/Bottom edge detail/.test(r.space) || !/Juice groove/.test(r.field) || !r.focused || !/Top edge detail/.test(r.label)
      || !/Cross cut/.test(r.stepLabel) || !/^1\. Rip the strips/.test(r.first) || !r.ticked) throw new Error(JSON.stringify(r));
  }],
  ['ticking Juice groove template adds a step before the groove that draws the template on the board and says how to make it', async () => {
    const r = await probe('preset=brick', later(
      `const card = (t) => [...document.querySelectorAll('.steps .step.touch')].find((c) => c.querySelector('strong').textContent === t); const titles = () => [...document.querySelectorAll('.steps .step.touch')].map((c) => (c.querySelector('em')?.textContent ?? '-') + ' ' + c.querySelector('strong').textContent); const before = titles(); const drawn = () => Math.max(...window.boardScene.shown.nodes.map((n) => { const g = n.mesh.geometry; g.computeBoundingBox(); return g.boundingBox.max.y - g.boundingBox.min.y; })); const plain = drawn(); card('Juice groove template').querySelector('input').click(); setTimeout(() => card('Juice groove template').querySelector('header > strong').dispatchEvent(new MouseEvent('click', { bubbles: true })), 300)`,
      `({ before, after: titles(), heading: document.querySelector('.overlay.info strong').textContent, caption: document.querySelector('.overlay.caption').textContent, fields: [...card('Juice groove template').querySelectorAll('.field > span:first-child')].map((e) => e.textContent), plain, drawn: drawn() })`, 1500));
    const ok = r.before.includes('- Juice groove template') && r.after.includes('14 Juice groove template') && r.after.includes('15 Juice groove')
      && /14\. Juice groove template/.test(r.heading) && /^Make a template for the router to rest on and run round: a frame/.test(r.caption) && /bearing runs along that outside edge/.test(r.caption)
      && r.fields.join() === 'Strip width,Thickness' && Math.abs(r.drawn - r.plain - 0.5) < 1e-3;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['a step that is not a Trim has the notice but no edge tags', async () => {
    const r = await probe('preset=brick&stage=9', `({ tags: window.boardScene.tagGroup.visible, notice: !!document.querySelector('.not-final') })`);
    if (r.tags || !r.notice) throw new Error(JSON.stringify(r));
  }],
  ['Add step is in the toolbar: its menu says where the step will go, adds it after the selected step, and shows the new step\'s result', async () => {
    const r = await probe('preset=brick&stage=6', later(
      `const pinned = document.querySelectorAll('.add-step').length; [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Add step').click(); await new Promise((r) => setTimeout(r, 200)); const bar = document.querySelector('.add-menu'); const box = bar.getBoundingClientRect(); const title = bar.querySelector('.where').textContent; const off = [...bar.querySelectorAll('button:disabled strong')].map((e) => e.textContent); const n = document.querySelectorAll('.overlay.stepper i').length; [...bar.querySelectorAll('button')].find((b) => b.querySelector('strong').textContent === 'Insert accent strips').click()`,
      `({ title, pinned, off, open: !!document.querySelector('.add-menu'), visible: box.top >= 0 && box.bottom <= window.innerHeight + 1, before: n, after: document.querySelectorAll('.overlay.stepper i').length, heading: document.querySelector('.overlay.info strong').textContent })`));
    if (!/after 7\. Offset/i.test(r.title) || r.pinned || r.open || !r.off.includes('Cross cut') || r.off.includes('Glue up') || !r.visible || r.after !== r.before + 2 || !/9\. Insert accent strips/.test(r.heading)) throw new Error(JSON.stringify(r));
  }],
  ['the Dimensions tile is not pinned: it scrolls away with the rest of the side panel when the list is scrolled to the bottom', async () => {
    const r = await probe('preset=brick', later(
      `const side = document.querySelector('.side'); side.scrollTop = side.scrollHeight`,
      `({ scrolled: Math.round(side.scrollTop), top: Math.round(document.querySelector('.card.target').getBoundingClientRect().top - side.getBoundingClientRect().top), size: document.querySelector('.card.target .note').textContent, over: document.elementFromPoint(side.getBoundingClientRect().left + 40, side.getBoundingClientRect().top + 30)?.closest('.card.target') !== null })`));
    if (!(r.scrolled > 100) || !(r.top < -100) || r.over || !/Finishes at/.test(r.size)) throw new Error(JSON.stringify(r));
  }],
  ['the strips card is step 1, "Rip the strips", and selecting it shows the loose strips; gluing them up is step 2', async () => {
    const r = await probe('preset=brick', later(
      `const head = document.querySelector('.step.first header'); const label = head.innerText.replace(/\\s+/g, ' '); const numbers = [...document.querySelectorAll('.side .step header em')].map((e) => e.textContent).join(','); head.click()`,
      `({ label, numbers, second: document.querySelector('.steps .step header').innerText.replace(/\\s+/g, ' '), selected: document.querySelector('.step.first').classList.contains('selected'), heading: document.querySelector('.overlay.info strong').textContent, info: document.querySelector('.overlay.info').innerText, kind: window.boardScene.shown.kind, drawn: window.boardScene.shown.nodes.length })`, 900));
    if (r.label !== '1 Rip the strips' || r.second !== '2 Glue up ✕' || r.numbers !== '1,2,3,4,5,6,7,8,9,10,11,12,13,14,15' || !r.selected || r.heading !== '1. Rip the strips' || !/7 loose strips/.test(r.info) || r.kind !== 'strips' || r.drawn !== 7) throw new Error(JSON.stringify(r));
  }],
  ['an accent step takes a second strip: Add strip puts another row in it and another piece in every gap', async () => {
    const r = await probe('preset=maple-purpleheart&stage=5', later(
      `const card = () => [...document.querySelectorAll('.steps .step')].find((c) => c.querySelector('header strong').textContent === 'Insert accent strips'); const rows = () => card().querySelectorAll('.accents .strip-row').length; const before = { rows: rows(), heading: document.querySelector('.overlay.info').innerText }; [...card().querySelectorAll('button')].find((b) => b.textContent === '+ Add strip').click()`,
      `({ before, rows: rows(), note: card().querySelector('.note')?.textContent ?? '', broken: !!document.querySelector('.step.broken'), heading: document.querySelector('.overlay.info').innerText })`, 500));
    // The board is held at its size, so the extra strip changes the count of slices and pieces.
    if (r.before.rows !== 1 || r.rows !== 2 || !/these 2 strips together/.test(r.note) || r.broken || r.heading === r.before.heading) throw new Error(JSON.stringify(r));
  }],
  ['what is added can be removed: a strip with its ✕, and a custom wood with the ✕ on its chip', async () => {
    const r = await probe('preset=maple-purpleheart', later(
      `const rows = () => document.querySelector('.strips').querySelectorAll(':scope > .strip-row').length; const before = rows(); document.querySelector('.strips').querySelectorAll(':scope > .strip-row')[1].querySelector('button[title="Remove"]').click(); const custom = () => document.querySelectorAll('.chips .chip').length; [...document.querySelectorAll('button')].find((b) => b.textContent === '+ Custom wood').click()`,
      `(async () => { const afterStrip = rows(); const name = document.querySelector('.row.custom input[placeholder="Name"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(name, 'Zebrawood'); name.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 100)); [...document.querySelectorAll('.row.custom button')].find((b) => b.textContent === 'Add').click(); await new Promise((r) => setTimeout(r, 200)); const added = custom(); document.querySelector('.chips .chip button[title="Remove this wood"]').click(); await new Promise((r) => setTimeout(r, 200)); return { before, afterStrip, added, removed: custom() }; })()`));
    if (r.before !== 2 || r.afterStrip !== 1 || r.added !== 1 || r.removed !== 0) throw new Error(JSON.stringify(r));
  }],
  ['the grain switch turns the open end-grain grid to edge grain: the turn step goes and Edge grain is on', async () => {
    const r = await probe('preset=maple-purpleheart', later(
      `const titles = () => [...document.querySelectorAll('.steps .step header strong')].map((t) => t.textContent); const before = titles(); [...document.querySelectorAll('.grain-switch button')].find((b) => b.textContent === 'Edge grain').click()`,
      `({ before, after: titles(), on: document.querySelector('.grain-switch button.on')?.textContent, broken: !!document.querySelector('.step.broken') })`, 1500));
    if (!r.before.includes('Turn to end grain') || r.after.includes('Turn to end grain') || r.on !== 'Edge grain' || r.broken) throw new Error(JSON.stringify(r));
  }],
  ['the panel toggle hides the side panel so the board has the whole width, and the tab on the edge of the board shows it again', async () => {
    const r = await probe('preset=brick', later(
      `localStorage.removeItem('cutting-boards.side-hidden.v1'); document.querySelector('.side-toggle').click()`,
      `(async () => { const hidden = { side: getComputedStyle(document.querySelector('.side')).display, stage: Math.round(document.querySelector('.stage').getBoundingClientRect().width), width: window.innerWidth, canvas: Math.round(document.querySelector('.viewport canvas').getBoundingClientRect().width), handle: document.querySelector('.side-handle')?.getBoundingClientRect().width ?? 0 }; document.querySelector('.side-handle').click(); await new Promise((r) => setTimeout(r, 300)); const shown = getComputedStyle(document.querySelector('.side')).display; localStorage.removeItem('cutting-boards.side-hidden.v1'); return { hidden, shown }; })()`));
    const h = r.hidden;
    if (h.side !== 'none' || h.stage < h.width - 2 || h.canvas < h.width - 2 || h.handle < 30 || r.shown === 'none') throw new Error(JSON.stringify(r));
  }],
  ['at phone width the board comes first, and the shown panel has a bar along the bottom that covers none of its buttons', async () => {
    const expression = later(
      `const start = { side: getComputedStyle(document.querySelector('.side')).display, tab: document.querySelector('.side-handle').innerText.replace(/\\s+/g, ' ') }; document.querySelector('.side-handle').click()`,
      `(() => { const bar = document.querySelector('.side-handle').getBoundingClientRect(); const side = document.querySelector('.side'); return { start, bar: [Math.round(bar.left), Math.round(window.innerHeight - bar.bottom), Math.round(window.innerWidth - bar.right)], text: document.querySelector('.side-handle').innerText.trim(), stage: getComputedStyle(document.querySelector('.stage')).display, pinned: getComputedStyle(document.querySelector('.card.target')).position, room: Math.round(parseFloat(getComputedStyle(side).paddingBottom) - bar.height), icons: [...side.querySelectorAll('.icons button')].filter((b) => { const r = b.getBoundingClientRect(); return r.right > bar.left && r.left < bar.right && r.bottom > bar.top && r.top < bar.bottom && side.scrollTop + side.clientHeight >= side.scrollHeight; }).length }; })()`);
    const { out } = await launch(['--width=400', '--height=820', '--query=preset=brick', `--eval=${expression}`, `--ready=${DRAWN}`]);
    const line = out.split(/\r?\n/).find((l) => l.startsWith('eval '));
    if (!line) throw new Error(out.slice(-600));
    const r = JSON.parse(line.slice(5));
    const ok = r.start.side === 'none' && /Edit/.test(r.start.tab) && r.bar.every((n) => Math.abs(n) <= 1) && /Show the board/.test(r.text)
      && r.stage === 'none' && r.pinned === 'static' && r.room > 0 && r.icons === 0;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['Instructions on the toolbar swaps the side panel between the design and the cut list and steps, from wherever the panel is scrolled to, and shows the panel if it was hidden; the panel has no tabs of its own', async () => {
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const button = () => document.querySelector('.top .rb.panel-view'); const read = () => ({ label: button().textContent, cutlist: !!document.querySelector('.side .cutlist'), design: !!document.querySelector('.side .card.target'), hidden: document.querySelector('.app').classList.contains('side-hidden'), inView: button().getBoundingClientRect().top >= 0 && button().getBoundingClientRect().bottom <= window.innerHeight }); const side = document.querySelector('.side'); side.scrollTop = side.scrollHeight; await wait(200); const before = { ...read(), scrolled: side.scrollTop > 200, tabs: document.querySelectorAll('.side .tabs').length }; button().click(); await wait(400); const list = { ...read(), text: document.querySelector('.cutlist')?.innerText.slice(0, 200) ?? '' }; button().click(); await wait(400); const back = read(); document.querySelector('.top .rb.side-toggle').click(); await wait(300); const hid = read(); button().click(); await wait(400); const shown = read(); return { before, list, back, hid, shown }; })()`);
    const ok = r.before.label === 'Instructions' && r.before.design && !r.before.cutlist && r.before.scrolled && r.before.inView && r.before.tabs === 0
      && r.list.label === 'Design' && r.list.cutlist && !r.list.design && /FINISHED BOARD/i.test(r.list.text)
      && r.back.label === 'Instructions' && r.back.design && !r.back.cutlist
      && r.hid.hidden && !r.shown.hidden && r.shown.cutlist && r.shown.label === 'Design';
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['the toolbar has nineteen buttons in seven named groups, each an icon over its label', async () => {
    const r = await probe('preset=brick', `({ groups: [...document.querySelectorAll('.top .group > small')].map((e) => e.textContent), buttons: [...document.querySelectorAll('.top .rb')].map((b) => { const icon = b.querySelector('svg.icon').getBoundingClientRect(), label = b.querySelector('span').getBoundingClientRect(); return { text: b.textContent, icon: Math.round(icon.width), above: icon.bottom <= label.top + 1 }; }) })`);
    const ok = r.groups.join('|') === 'File|Edit|Steps|Share|View|Shop|Help' && r.buttons.map((b) => b.text).join('|') === 'New|Open|Save|Save as|Undo|Redo|Add step|Export|Print|Picture|Instructions|Show step|Show finished|Buy list|Step pictures|Piece tables|Hide panel|Tools|About'
      && r.buttons.every((b) => b.icon >= 20 && b.above);
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['Save as and Open use the system\'s own boxes: Save as asks for a .board file in the designs folder under the design\'s name, the design takes the name of the file chosen, Save then writes that file without asking, and Open a file brings it back', async () => {
    // A test run shows no box: it notes what was asked for, saves under the name given here, and opens the newest design.
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const rb = (t) => [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === t); await window.boards.boxes('Smoke test board.board'); rb('Save as').click(); await wait(500); const out = { modal: !!document.querySelector('.save-as'), title: document.title, toast: document.querySelector('.overlay.toast')?.textContent ?? '' }; rb('Open').click(); await wait(250); out.saved = [...document.querySelectorAll('.dropdown .saved strong')].map((e) => e.textContent); out.menu = [...document.querySelectorAll('.dropdown > button strong')].map((e) => e.textContent); rb('Open').click(); rb('Save').click(); await wait(400); out.afterSave = (await window.boards.boxes()).length; rb('New').click(); await wait(200); [...document.querySelectorAll('.dropdown button')].find((b) => b.querySelector('strong')?.textContent === 'Custom').click(); await wait(400); out.other = document.title; rb('Open').click(); await wait(200); [...document.querySelectorAll('.dropdown > button')].find((b) => b.textContent === 'Open a file…').click(); await wait(500); out.reopened = document.title; out.asked = await window.boards.boxes(); out.files = (await window.boards.list()).map((e) => e.file); return out; })()`);
    const [save, open] = r.asked;
    const ok = !r.modal && r.title === 'Smoke test board - Cutting Boards' && /^Saved to .*Smoke test board\.board$/.test(r.toast) && r.saved.includes('Smoke test board') && r.menu.includes('Open a file…')
      // Save went back to the same file with no second box.
      && r.afterSave === 1 && r.asked.length === 2
      && save.kind === 'save' && /[\\/]designs[\\/]Hard maple brick\.board$/.test(save.defaultPath) && save.extensions.join() === 'board'
      && open.kind === 'open' && /designs$/.test(open.defaultPath) && open.extensions.join() === 'board,json'
      && r.other !== r.title && r.reopened === r.title && r.files.join() === 'Smoke test board.board';
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['the basket weave lists its second panel as ordinary steps, with the strips editable and a border step', async () => {
    const r = await probe('preset=basket-weave', later(
      `[...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Add step').click(); await new Promise((r) => setTimeout(r, 200)); const ADDED = [...document.querySelectorAll('.add-menu button strong')].map((b) => b.textContent); [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Add step').click(); const titles = [...document.querySelectorAll('.side .step header strong')].map((e) => e.textContent); const card = (name) => [...document.querySelectorAll('.steps .step')].find((c) => c.querySelector('header strong').textContent === name); const info = () => document.querySelector('.overlay.info').innerText; const before = info(); const panel = card('Start another panel'); const page = { strips: panel.querySelectorAll('.panel-strip').length, faced: [...panel.querySelectorAll('.faced input[type=checkbox]')].map((c) => c.checked), auto: [...panel.querySelectorAll('label.check')].at(-1).querySelector('input').checked, aside: panel.querySelector('.result').textContent, border: [...card('Add a border').querySelectorAll('.field > span')].map((e) => e.textContent), addable: ADDED }; panel.querySelector('.faced input[type=checkbox]').click()`,
      `({ titles, page, before, after: info(), broken: document.querySelectorAll('.step.broken').length })`, 700));
    const ok = r.titles.join('|') === 'Rip the strips|Glue up|Make flat|Trim|Cross cut|Turn to end grain|Start another panel|Make flat|Trim|Cross cut|Turn to end grain|Interleave the slices|Offset|Glue up|Make flat|Trim|Add a border|Make flat|Shaper Origin inlay|Corner detail|Bottom edge detail|Top edge detail|Juice groove template|Juice groove|Sand and oil|Add the feet'
      && r.page.strips === 4 && r.page.faced.join() === 'true,false,false,false' && r.page.auto && /slices set aside/.test(r.page.aside)
      && r.page.border.includes('Border') && r.page.border.includes('Line inside it')
      && ['Start another panel', 'Interleave the slices', 'Add a border'].every((t) => r.page.addable.includes(t)) && r.before !== r.after && r.broken === 0;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['while the second panel is worked, the 3D view draws the slices set aside beside it', async () => {
    const r = await probe('preset=basket-weave&stage=11', `({ heading: document.querySelector('.overlay.info strong').textContent, work: window.boardScene.shown.nodes.length, aside: window.boardScene.shown.aside.length, drawn: window.boardScene.shown.aside.every((n) => n.group.parent === window.boardScene.root), past: window.boardScene.shown.asideZ > window.boardScene.shown.sizeZ })`);
    if (!/^12\. Cross cut/.test(r.heading) || r.aside < 2 || r.work < 1 || !r.drawn || !r.past) throw new Error(JSON.stringify(r));
  }],
  ['typing a corner radius of 3/4 and then 1 redraws the board each time, without Enter or leaving the field', async () => {
    const r = await probe('preset=brick&stage=10', later(
      `const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const field = () => [...document.querySelectorAll('.field')].find((f) => f.querySelector('span')?.textContent === 'Corner radius').querySelector('input'); const caption = () => /to a (.*?) radius/.exec(document.querySelector('.overlay.caption').textContent)?.[1]; const mesh = () => { let sum = 0; for (const node of window.boardScene.shown.nodes) { const p = node.mesh.geometry.attributes.position; for (let i = 0; i < p.count; i++) sum += p.getX(i) + 2 * p.getZ(i); } return Math.round(sum * 100); }; const type = async (v) => { const el = field(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); await wait(1300); return { shown: field().value, caption: caption(), mesh: mesh() }; }; const start = { caption: caption(), mesh: mesh() }; const a = await type('3/4'); const b = await type('1')`,
      `({ start, a, b })`, 50));
    const ok = r.start.caption === '1/2″' && r.a.caption === '3/4″' && r.b.caption === '1″' && r.a.shown === '3/4' && r.b.shown === '1'
      && new Set([r.start.mesh, r.a.mesh, r.b.mesh]).size === 3;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['each finishing touch is a card and a step of its own: ticking one off takes its step out, and selecting one shows that cut alone', async () => {
    const r = await probe('preset=brick', later(
      `const cards = () => [...document.querySelectorAll('.steps .step.touch')].map((c) => ({ title: c.querySelector('strong').textContent, number: c.querySelector('em')?.textContent ?? '', on: c.querySelector('input')?.checked ?? null, fields: [...c.querySelectorAll('.field > span:first-child')].map((e) => e.textContent) })); const dots = () => document.querySelectorAll('.overlay.stepper i').length; const info = () => document.querySelector('.overlay.info strong').textContent; const caption = () => document.querySelector('.overlay.caption').textContent; const card = (t) => [...document.querySelectorAll('.steps .step.touch')].find((c) => c.querySelector('strong').textContent === t); const before = { cards: cards(), dots: dots() }; card('Bottom edge detail').click(); setTimeout(() => { before.chamfer = { info: info(), caption: caption() }; card('Bottom edge detail').querySelector('input').click(); }, 400)`,
      `({ before, after: { cards: cards(), dots: dots() } })`, 1200));
    // The inlay's card comes first, off: the rest are looked at here.
    if (r.before.cards[0].title !== 'Shaper Origin inlay' || r.before.cards[0].on !== false || r.before.cards[0].number !== '') throw new Error(JSON.stringify(r.before.cards[0]));
    const b = r.before.cards.slice(1), a = r.after.cards.slice(1);
    const ok = b.map((c) => c.title).join('|') === 'Corner detail|Bottom edge detail|Top edge detail|Juice groove template|Juice groove|Sand and oil|Add the feet'
      && b.map((c) => c.number).join() === '11,12,13,,14,15,' && b.slice(0, 3).every((c) => c.on === true) && b[4].on === true
      && b[0].fields.join() === 'Tool,Corner radius' && b[1].fields.join() === 'Profile,Tool,Chamfer' && b[2].fields.join() === 'Profile,Roundover (bit)' && b[3].fields.length === 0 && b[3].on === false && b[4].fields.join() === 'Face,About, from edge,Width (bit),Depth,Path corner radius' && b[5].fields.length === 0
      && r.before.chamfer.info === '12. Bottom edge detail' && /^Chamfer the bottom edges 1\/4″ at 45°/.test(r.before.chamfer.caption) && !/groove|corners|Sand/.test(r.before.chamfer.caption)
      // Ticked off: the chamfer keeps its card, without a number or fields, and the steps after it move up one.
      && a[1].on === false && a[1].number === '' && a[1].fields.length === 0 && a.map((c) => c.number).join() === '11,,12,,13,14,' && r.after.dots === r.before.dots - 1;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['Rip the panel is a step that can be added after a glue-up, and leaves strips to work as slices', async () => {
    const r = await probe('preset=single-edge-grain&stage=1', later(
      `[...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Add step').click(); await new Promise((r) => setTimeout(r, 200)); const bar = document.querySelector('.add-menu'); const button = [...bar.querySelectorAll('button')].find((b) => b.querySelector('strong').textContent === 'Rip the panel'); const enabled = !button.disabled; button.click()`,
      `({ enabled, heading: document.querySelector('.overlay.info strong').textContent, info: document.querySelector('.overlay.info').innerText, caption: document.querySelector('.overlay.caption').textContent, fields: [...document.querySelectorAll('.steps .step.selected .field > span:first-child')].map((e) => e.textContent) })`, 600));
    if (!r.enabled || r.heading !== '3. Rip the panel' || !/8 loose slices/.test(r.info) || !/^Rip the panel lengthways into 8 strips, each 1 1\/4″ wide/.test(r.caption) || r.fields.join() !== 'Strip width,Blade tilt °') throw new Error(JSON.stringify(r));
  }],
  ['with rounding set to Exact a board finishes at exactly the target size: the grid opens at 16 x 12, says what its strips are milled to, and stays on target in edge grain', async () => {
    const r = await probe('preset=maple-purpleheart&rounding=0', later(
      `const note = () => document.querySelector('.card.target .note').textContent; const strips = () => ({ asked: [...document.querySelectorAll('.step.first .strip-row input')].map((i) => i.value).filter((v) => /^[0-9 /.]+$/.test(v)), fit: document.querySelector('.step.first .fit-note')?.textContent ?? '' }); const before = { note: note(), ...strips() }; [...document.querySelectorAll('.grain-switch button')].find((b) => b.textContent === 'Edge grain').click()`,
      `({ before, after: { note: note(), ...strips() }, broken: document.querySelectorAll('.step.broken').length })`, 1800));
    const ok = /Finishes at 16″ × 12″ × 1 1\/8″/.test(r.before.note) && /Finishes at 16″ × 12″ × 1 1\/8″/.test(r.after.note)
      // The widths asked for are still shown; the note gives what the maple is milled to, a little under 1.
      && r.before.asked.includes('1') && r.before.asked.includes('1/8') && /Hard maple 0\.9\d+″ wide/.test(r.before.fit) && /Mill the strips/.test(r.before.fit)
      && /Hard maple 0\.9\d+″ wide/.test(r.after.fit) && r.broken === 0;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['the splitter is there and the side panel has a width between its limits', async () => {
    const r = await probe('preset=brick', `({ splitter: !!document.querySelector('.splitter'), side: Math.round(document.querySelector('.splitter').getBoundingClientRect().left), width: window.innerWidth })`);
    if (!r.splitter || r.side < 200 || r.side > r.width - 200) throw new Error(JSON.stringify(r));
  }],
  ['the Cut list and steps tab lists stock and numbered instructions', async () => {
    const r = await probe('preset=maple-purpleheart&tab=cutlist', `({ text: document.querySelector('.cutlist').innerText })`);
    if (!/Hard maple/.test(r.text) || !/Purpleheart/.test(r.text) || !/Rip the strips/.test(r.text) || !/Juice groove/.test(r.text) || !/Sand and oil/.test(r.text) || !/board feet|bd ft|bf/i.test(r.text)) throw new Error(r.text.slice(0, 400));
  }],
  ['the Cut list tab starts with a Buy list, a table before the stock: one board for each wood at each thickness of lumber, by its thickness in quarters, its least width and its length, with a line under it for each size of piece cut from it', async () => {
    const r = await probe('preset=maple-purpleheart&tab=cutlist', `(() => { const list = document.querySelector('.cutlist'); const heads = [...list.querySelectorAll('h3')].map((e) => e.textContent); const rows = []; for (const tr of list.querySelectorAll('.buy-list tbody tr')) { if (tr.classList.contains('buy')) rows.push({ cells: [...tr.children].map((td) => td.textContent), cuts: [], more: '' }); else if (tr.classList.contains('more')) rows[rows.length - 1].more = tr.textContent; else rows[rows.length - 1].cuts.push(tr.textContent); } return { heads, columns: [...list.querySelectorAll('.buy-list thead th')].map((e) => e.textContent), rows, stock: [...list.querySelectorAll('h3')].find((h) => h.textContent === 'Stock to mill').nextElementSibling.querySelectorAll('tbody tr').length, note: list.querySelector('.buy-list p.note').textContent.replace(/\\s+/g, ' ') }; })()`);
    const boards = r.rows.map((row) => row.cells[0] + ' ' + row.cells[1]);
    const ok = r.heads.slice(0, 3).join('|') === 'Finished board|Buy list|Stock to mill'
      && r.columns.join('|') === 'Wood|Lumber|Width, or wider|Length|Board feet'
      && r.rows.length >= 2 && new Set(boards).size === boards.length
      && r.rows.reduce((n, row) => n + row.cuts.length, 0) === r.stock
      && r.rows.every(({ cells: [wood, lumber, width, length, feet], cuts }) => /^(Hard maple|Purpleheart)$/.test(wood) && /^\d+\/4$/.test(lumber) && /^\S.*″$/.test(width) && /^\S.*″$/.test(length) && /board feet|bd ft|bf/i.test(feet)
        && cuts.length >= 1 && cuts.every((cut) => /^For "\S[^"]*": [a-z0-9]+ (pieces?|lines?) .*\.$/.test(cut)) && (cuts.length === 1 || cuts.every((cut) => /from \S.*″ of the length\.$/.test(cut))))
      && /has 1″ more to hold/.test(r.note) && /8\/4 is 2″ before milling/.test(r.note);
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['the Dimensions tile writes every length like a caliper does: fractions, decimal inches or millimetres, in the tile, the steps and the view', async () => {
    const r = await probe('preset=tumbling-blocks', `(async () => { const pick = (label, value) => { const el = document.querySelector('select[aria-label="' + label + '"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('change', { bubbles: true })); }; const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const read = () => ({ note: document.querySelector('.card.target .note').textContent, first: document.querySelector('.steps .step .note').textContent, info: document.querySelector('.overlay.info').innerText, units: document.querySelector('select[aria-label="Units"]').value, round: document.querySelector('select[aria-label="Round to"]').selectedOptions[0].textContent }); const fraction = read(); pick('Units', 'decimal'); await wait(500); const decimal = read(); pick('Units', 'metric'); await wait(500); const metric = read(); return { fraction, decimal, metric, cutlistUnits: document.querySelectorAll('.cutlist .units').length }; })()`);
    const ok = r.fraction.units === 'fraction' && r.fraction.round === '1/16″' && /Finishes at 16″ × 12″ × 1 1\/2″/.test(r.fraction.note) && /about 1 7\/16″/.test(r.fraction.first)
      && r.decimal.round === '0.01″' && /Finishes at 16″ × 12″ × 1\.5″/.test(r.decimal.note) && /about 1\.44″/.test(r.decimal.first) && !/\d\/\d/.test(r.decimal.note + r.decimal.info)
      && r.metric.round === '0.5 mm' && /Finishes at 406\.5 mm × 305 mm × 38 mm/.test(r.metric.note) && / mm/.test(r.metric.first) && !/″/.test(r.metric.note + r.metric.first + r.metric.info)
      && r.cutlistUnits === 0;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['Units come first in the Dimensions tile and say what a typed number means: 300mm typed into an imperial design becomes inches, and in a metric design the fields are in millimetres and 12" becomes millimetres', async () => {
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const labels = [...document.querySelectorAll('.card.target .field > span:first-child')].map((e) => e.textContent); const input = (label) => [...document.querySelectorAll('.card.target label.field')].find((f) => f.querySelector('span').textContent === label).querySelector('input'); const type = async (label, text) => { const el = input(label); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, text); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); await wait(1500); }; const pick = async (value) => { const el = document.querySelector('select[aria-label="Units"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('change', { bubbles: true })); await wait(1200); }; const read = () => ({ width: input('Width').value, kerf: input('Saw kerf').value, mark: input('Width').parentElement.querySelector('i').textContent, strip: document.querySelector('.step.first .len i').textContent, broken: document.querySelectorAll('.step.broken').length }); const before = read(); await type('Width', '300mm'); const typedMm = read(); await pick('metric'); const metric = read(); await type('Width', '12"'); const typedInch = read(); await type('Width', '310'); const bare = read(); await pick('fraction'); const back = read(); return { labels, before, typedMm, metric, typedInch, bare, back }; })()`);
    const ok = r.labels[0] === 'Units' && r.labels.indexOf('Units') < r.labels.indexOf('Length')
      && r.before.mark === '″' && r.before.kerf === '1/8'
      && r.typedMm.width === '11.811' && r.typedMm.mark === '″'
      && r.metric.width === '300' && r.metric.mark === 'mm' && r.metric.strip === 'mm' && r.metric.kerf === '3.175'
      && r.typedInch.width === '304.8'
      && r.bare.width === '310'
      && r.back.width === '12.205' && r.back.kerf === '1/8' && r.back.mark === '″'
      && [r.typedMm, r.metric, r.typedInch, r.bare, r.back].every((s) => s.broken === 0);
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['a size in the Dimensions tile is taken up on leaving the field and not on a pause in typing: a half-typed thickness changes nothing, and a press on the 3D view counts as leaving', async () => {
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const input = [...document.querySelectorAll('.card.target label.field')].find((f) => f.querySelector('span').textContent === 'Desired thickness').querySelector('input'); const note = () => document.querySelector('.card.target .note').textContent; const set = (text) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text); input.dispatchEvent(new Event('input', { bubbles: true })); }; const before = note(); set('1'); await wait(1500); const paused = note(); set('1 1/4'); await wait(1500); const typed = note(); document.querySelector('.stage canvas').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(1800); return { before, paused, typed, left: note(), field: input.value, broken: document.querySelectorAll('.step.broken').length }; })()`);
    const ok = /× 1 1\/2″\.$/.test(r.before) && r.paused === r.before && r.typed === r.before && /× 1 1\/4″\.$/.test(r.left) && r.field === '1 1/4' && r.broken === 0;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['the Dimensions tile takes the starting thickness of the wood: on an edge-grain board the wood is never changed to suit the thickness wanted, each flattening takes its allowance of one rounding step, and a board that will come out over or under the thickness wanted is told so and not stopped; on an end-grain board the two are separate', async () => {
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const input = (label) => [...document.querySelectorAll('.card.target label.field')].find((f) => f.querySelector('span').textContent === label).querySelector('input'); const type = async (label, text) => { const el = input(label); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, text); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); await wait(1500); }; const grain = async (name) => { [...document.querySelectorAll('.grain-switch button')].find((b) => b.textContent === name).click(); await wait(2500); }; const read = () => ({ warn: document.querySelector('.card.target .warning.thinner')?.textContent ?? '', over: document.querySelector('.card.target .note.over')?.textContent ?? '', start: input('Starting thickness').value, finish: input('Desired thickness').value, step1: [...document.querySelectorAll('.step.first label.field')].find((f) => f.querySelector('span').textContent === 'Thickness').querySelector('input').value, note: document.querySelector('.card.target .note').textContent, broken: document.querySelectorAll('.step.broken').length }); const end = read(); await type('Starting thickness', '1 1/2'); const endTyped = read(); await grain('Edge grain'); const edge = read(); await type('Starting thickness', '1 11/16'); const wood = read(); await type('Starting thickness', '1 1/2'); const board = read(); document.querySelector('.top .rb.panel-view').click(); await wait(500); return { end, endTyped, edge, wood, board, list: document.querySelector('.cutlist').innerText.split('ORDER OF OPERATIONS')[1].slice(0, 1600) }; })()`);
    const ok = r.end.start === '1 3/8' && r.end.finish === '1 1/2' && r.end.step1 === '1 3/8'
      // End grain: the wood's thickness is the length of a block, and the board stays as thick as it was.
      && r.endTyped.start === '1 1/2' && r.endTyped.finish === '1 1/2' && /× 1 1\/2″\.$/.test(r.endTyped.note)
      && r.edge.start === '1 3/4' && r.edge.finish === '1 1/2'
      // Edge grain: every flattening takes its allowance, one rounding step. Wood 1 11/16 thick less 1/16 at each of two flattenings is 1 9/16: the wood and the thickness wanted both stay as typed, and it says the board is over.
      && r.edge.warn === '' && r.wood.start === '1 11/16' && r.wood.step1 === '1 11/16' && r.wood.finish === '1 1/2' && /× 1 9\/16″\.$/.test(r.wood.note) && r.wood.warn === '' && /is 1 9\/16″ thick, 1\/16″ over the 1 1\/2″ wanted/.test(r.wood.over)
      // Wood 1 1/2 thick comes out under: a warning, and no step is broken.
      && r.board.finish === '1 1/2' && r.board.start === '1 1/2' && /× 1 3\/8″\.$/.test(r.board.note) && r.board.over === '' && /finishes 1 3\/8″ thick, 1\/8″ under the 1 1\/2″ wanted/.test(r.board.warn)
      && /1 1\/2″ thick and/.test(r.list) && /thickness of these strips is the thickness of the board/.test(r.list) && /It is made flat 2 times, allowing for up to 1\/16″ each time off the thickness, which leaves it 1 3\/8″ thick\./.test(r.list) && /take off only what it needs to come flat, up to 1\/32″ off the top and 1\/32″ off the bottom/.test(r.list) && /This is the last Make flat step\. With every Make flat step taken in full the board is 1\/8″ under the 1 1\/2″ wanted\./.test(r.list)
      && [r.endTyped, r.edge, r.wood, r.board].every((s) => s.broken === 0) && r.end.warn === '' && r.endTyped.warn === '';
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['rounding is in the board and not only the words: at 1/16 the grid is built from sixteenths and finishes where they put it, and the cut list says the same', async () => {
    const r = await probe('preset=maple-purpleheart', `(async () => { const pick = (label, value) => { const el = document.querySelector('select[aria-label="' + label + '"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('change', { bubbles: true })); }; const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const read = () => ({ note: document.querySelector('.card.target .note').textContent, fit: document.querySelector('.step.first .fit-note')?.textContent ?? '', info: document.querySelector('.overlay.info').innerText }); const sixteenth = read(); pick('Round to', '0'); await wait(900); const exact = read(); pick('Round to', '0.125'); await wait(900); const eighth = read(); document.querySelector('.top .rb.panel-view').click(); await wait(400); const list = document.querySelector('.cutlist').innerText; return { sixteenth, exact, eighth, list: list.slice(0, 1500) }; })()`);
    /** Every inch length in a text is a whole number of `den`ths. */
    const onGrid = (text, den) => [...text.matchAll(/(\d+ \d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)″/g)].every(([, n]) => { const [a, b] = n.split(' '); const part = (t) => (t.includes('/') ? +t.split('/')[0] / +t.split('/')[1] : +t); const v = (part(a) + (b ? part(b) : 0)) * den; return Math.abs(v - Math.round(v)) < 1e-6; });
    const ok = onGrid(r.sixteenth.note + r.sixteenth.fit + r.sixteenth.info, 16) && !/\d\.\d/.test(r.sixteenth.note + r.sixteenth.fit)
      && /Finishes at 16″ × 12″/.test(r.exact.note) && /Hard maple 0\.9\d+″ wide/.test(r.exact.fit)
      && onGrid(r.eighth.note + r.eighth.fit + r.eighth.info, 8) && onGrid(r.list.split('Rough extra')[0], 8) && r.eighth.note !== r.exact.note;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['the Target board tile lists every design and changes the board to the one picked at the same size, and holds the grain switch', async () => {
    const r = await probe('preset=brick', `(async () => { const pick = (label, value) => { const el = document.querySelector('select[aria-label="' + label + '"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('change', { bubbles: true })); }; const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const sel = () => document.querySelector('.card.board-pick select[aria-label="Design"]'); const before = { value: sel().value, options: [...sel().options].map((o) => o.textContent), groups: [...sel().querySelectorAll('optgroup')].map((g) => g.label), grain: !!document.querySelector('.card.board-pick .grain-switch'), heads: [...document.querySelectorAll('.side .card h3')].slice(0, 3).map((h) => h.textContent), note: document.querySelector('.card.target .note').textContent }; pick('Design', 'checkerboard'); await wait(1200); return { before, after: { value: sel().value, name: document.title.replace(' - Cutting Boards', ''), note: document.querySelector('.card.target .note').textContent, broken: document.querySelectorAll('.step.broken').length, round: document.querySelector('select[aria-label="Round to"]').value } }; })()`);
    const ok = r.before.value === 'brick' && r.before.options.length === 12 && r.before.options.includes('Bordered brick') && r.before.options.at(0) === 'Single wood' && r.before.options.at(-1) === '3D Board' && r.before.groups.join('|') === 'Beginner|Intermediate|Advanced' && r.before.grain
      && r.before.heads.join('|').toLowerCase() === 'target board|starting wood|dimensions'
      && r.after.value === 'checkerboard' && r.after.name === 'Black walnut and hard maple checkered squares' && !r.after.broken && r.after.round === '0.0625'
      && /Finishes at/.test(r.after.note);
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['the saw kerf is set once, under Dimensions: the cutting steps have no kerf field of their own, and a thicker blade takes longer stock', async () => {
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const labels = () => [...document.querySelectorAll('.steps .step .field > span:first-child, .steps .step label > span:first-child')].map((e) => e.textContent); const stock = () => [...document.querySelectorAll('.step.first .row input')].map((i) => i.value)[0]; const field = [...document.querySelectorAll('.card.target input')].find((i) => /Saw kerf/.test(i.closest('label')?.textContent ?? '')); const before = { was: field.value, stock: stock(), kerfFields: labels().filter((t) => t === 'Kerf').length }; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, '1/4'); field.dispatchEvent(new Event('input', { bubbles: true })); field.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); await wait(1800); [...document.querySelectorAll('.steps .step header')].find((h) => h.querySelector('strong').textContent === 'Cross cut').click(); await wait(900); return { before, after: { stock: stock(), caption: document.querySelector('.overlay.caption').textContent } }; })()`);
    /** A length as the fields write it, in inches. */
    const inches = (t) => t.split(' ').reduce((v, part) => v + (part.includes('/') ? +part.split('/')[0] / +part.split('/')[1] : +part), 0);
    if (r.before.was !== '1/8' || r.before.kerfFields !== 0 || !(inches(r.after.stock) > inches(r.before.stock)) || !/\(kerf 1\/4″\)/.test(r.after.caption)) throw new Error(JSON.stringify(r));
  }],
  ['the Target board and Dimensions tiles show the finished board when clicked', async () => {
    const r = await probe('preset=brick&stage=2', later(
      `const head = () => document.querySelector('.overlay.info strong').textContent; const before = head(); document.querySelector('.card.target h3').click()`,
      `({ before, after: head(), last: document.querySelectorAll('.overlay.stepper i').length })`, 700));
    if (!/^3\. /.test(r.before) || !new RegExp('^' + r.last + '\\. Sand and oil').test(r.after)) throw new Error(JSON.stringify(r));
  }],
  ['an edge-grain board says which lumber its wood comes from and offers the thickest board the next thinner lumber makes: one click sets the Desired thickness, and the buy list asks for that lumber', async () => {
    // This board is flattened once, 1/16 in all: wood 1 15/16 finishes 1 7/8, and 8/4 less 1/8 to plane less that 1/16 is 1 13/16.
    const r = await probe('preset=single-edge-grain', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const input = (label) => [...document.querySelectorAll('.card.target label.field')].find((f) => f.querySelector('span').textContent === label).querySelector('input'); const el = input('Desired thickness'); el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '1 7/8'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); await wait(1200); const note = () => document.querySelector('.card.target .note.lumber').textContent.replace(/\\s+/g, ' ').trim(); const before = { note: note(), start: input('Starting thickness').value }; document.querySelector('.card.target .note.lumber button.link').click(); await wait(1200); const after = { note: note(), want: input('Desired thickness').value, start: input('Starting thickness').value, finishes: document.querySelector('.card.target .row .note').textContent }; [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Instructions').click(); await wait(1200); return { before, after, lumber: [...document.querySelectorAll('.buy-list tbody tr.buy')].map((tr) => tr.children[1].textContent) }; })()`);
    const ok = r.before.start === '1 15/16' && r.before.note === 'This wood comes from 10/4 lumber. Finish at 1 13/16″ to use 8/4'
      && r.after.want === '1 13/16' && r.after.start === '1 7/8' && /× 1 13\/16″\.$/.test(r.after.finishes) && /^This wood comes from 8\/4 lumber\. Finish at 1 5\/16″ to use 6\/4$/.test(r.after.note)
      && r.lumber.length >= 1 && r.lumber.every((l) => l === '8/4');
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['the Starting wood tile lists each thickness of lumber, whether it is bought, what it mills to and the thickest board it makes: unticking all over 8/4 warns that the wood is too thick, and 8/4 that mills to 2 takes the warning away and is what the buy list asks for', async () => {
    // This board is flattened once, 1/16 in all: wood 1 15/16 finishes 1 7/8, so each lumber makes a board 1/16 under what it mills to.
    const r = await probe('preset=single-edge-grain', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const input = (label) => [...document.querySelectorAll('.card.target label.field')].find((f) => f.querySelector('span').textContent === label).querySelector('input'); const type = async (el, text) => { el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, text); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); await wait(1200); }; const rows = () => [...document.querySelectorAll('.lumber-sizes tbody tr')].map((tr) => [tr.querySelector('input[type=checkbox]').checked, tr.querySelector('label').textContent.trim(), tr.querySelector('.len input').value, tr.querySelector('.most')?.textContent].join(' ')); const note = () => { const e = document.querySelector('.card.target .lumber'); return e ? e.className + ': ' + e.textContent.replace(/\\s+/g, ' ').trim() : ''; }; await type(input('Desired thickness'), '1 7/8'); const first = { rows: rows(), note: note(), start: input('Starting thickness').value }; for (const q of ['5/4', '6/4', '10/4', '12/4', '16/4']) { document.querySelector('input[aria-label="Buy ' + q + '"]').click(); await wait(300); } const limited = { rows: rows(), note: note() }; await type(document.querySelector('input[aria-label="8/4 mills to"]'), '2'); const more = { rows: rows(), note: note() }; [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Instructions').click(); await wait(1200); return { first, limited, more, lumber: [...document.querySelectorAll('.buy-list tbody tr.buy')].map((tr) => tr.children[1].textContent) }; })()`);
    const ok = r.first.rows.join('|') === 'true 4/4 7/8 13/16″|true 5/4 1 1/8 1 1/16″|true 6/4 1 3/8 1 5/16″|true 8/4 1 7/8 1 13/16″|true 10/4 2 3/8 2 5/16″|true 12/4 2 7/8 2 13/16″|true 16/4 3 7/8 3 13/16″'
      && r.first.note === 'note lumber: This wood comes from 10/4 lumber. Finish at 1 13/16″ to use 8/4'
      && r.limited.rows.filter((row) => row.startsWith('true')).join('|') === 'true 4/4 7/8 13/16″|true 8/4 1 7/8 1 13/16″'
      && r.limited.note === 'warning lumber: Wood 1 15/16″ thick is more than any lumber ticked under Starting wood mills to. Finish at 1 13/16″ to use 8/4'
      && r.more.rows[3] === 'true 8/4 2 1 15/16″' && r.more.note === 'note lumber: This wood comes from 8/4 lumber. Finish at 13/16″ to use 4/4'
      && r.lumber.length >= 1 && r.lumber.every((l) => l === '8/4');
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['a border on a chess board that holds its size: edge grain has no "Blocks about" field, the squares stay eight by eight at the size asked for, the card says the width the border is cut to, and Mitred corners adds the mitre after the lines are glued on', async () => {
    const r = await probe('wizard=designs', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (test) => { for (let i = 0; i < 80 && !test(); i++) await wait(100); return !!test(); }; const card = (name) => [...document.querySelectorAll('.steps .step')].find((c) => c.querySelector('header strong')?.textContent === name); const chess = () => [...document.querySelectorAll('.wizard-examples button')].find((b) => b.querySelector('strong')?.textContent === 'Chess board'); await until(chess); chess().dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await until(() => !document.querySelector('.modal') && document.querySelector('.steps .step')); const fields = () => [...card('Add a border').querySelectorAll('.field > span:first-child')].map((e) => e.textContent).join(','); const add = async () => { [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Add step').click(); await until(() => document.querySelector('.add-menu button')); [...document.querySelectorAll('.add-menu button')].find((b) => b.querySelector('strong').textContent === 'Add a border').click(); await until(() => card('Add a border')); }; [...document.querySelectorAll('label.check')].find((l) => /Keep the board at this size/.test(l.textContent)).querySelector('input').click(); await wait(600); await add(); const end = fields(); [...document.querySelectorAll('.grain-switch button')].find((b) => b.textContent === 'Edge grain').click(); await until(() => !/Blocks about/.test(fields())); await until(() => card('Add a border').querySelector('small.hint')); const stagesNow = () => [...document.querySelectorAll('.stepper i[title]')].map((e) => e.title.replace(/^\\d+\\. /, '')); const plain = stagesNow(); const box = [...card('Add a border').querySelectorAll('label.field')].find((f) => f.querySelector('span').textContent === 'Mitred corners').querySelector('input'); box.click(); await until(() => stagesNow().includes('Mitre the border pieces')); return { end, edge: fields(), hint: card('Add a border').querySelector('small.hint')?.textContent ?? '', note: document.querySelector('.card.target .row .note').textContent, plain, mitred: stagesNow(), broken: document.querySelectorAll('.step.broken').length }; })()`, WIZARD);
    const at = (list, title) => list.indexOf(title);
    const ok = /Blocks about/.test(r.end) && r.edge === 'Border,Width,Line inside it,Line (0 for none),Mitred corners'
      && /^Cut \S.*″ wide: the border takes up what rounding the squares does/.test(r.hint) && /Finishes at 12″ × 12″ × /.test(r.note)
      && at(r.plain, 'Glue the lines to the border pieces') > at(r.plain, 'Mill the border') && !r.plain.includes('Mitre the border pieces')
      && at(r.mitred, 'Mitre the border pieces') === at(r.mitred, 'Glue the lines to the border pieces') + 1 && at(r.mitred, 'Glue on the border ends') === at(r.mitred, 'Mitre the border pieces') + 1 && !r.broken;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['Half a repeat on an Offset card takes the place of the size to slide by, and unticking it brings the field back at half a repeat', async () => {
    const r = await probe('preset=brick-grid', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (test) => { for (let i = 0; i < 60 && !test(); i++) await wait(100); return !!test(); }; const card = () => [...document.querySelectorAll('.steps .step')].find((c) => c.querySelector('header strong')?.textContent === 'Offset'); const labels = () => [...card().querySelectorAll('.field > span:first-child')].map((e) => e.textContent); const box = () => [...card().querySelectorAll('label.field')].find((f) => f.querySelector('span').textContent === 'Half a repeat').querySelector('input'); const size = () => document.querySelector('.overlay.info').innerText; const before = { labels: labels(), ticked: box().checked }; box().click(); await until(() => labels().includes('Slide by')); const slide = [...card().querySelectorAll('label.field')].find((f) => f.querySelector('span').textContent === 'Slide by').querySelector('input').value; return { before, after: { labels: labels(), ticked: box().checked, slide }, broken: document.querySelectorAll('.step.broken').length }; })()`);
    const ok = r.before.ticked && r.before.labels.includes('Half a repeat') && !r.before.labels.includes('Slide by')
      && !r.after.ticked && r.after.labels.includes('Slide by') && /\d/.test(r.after.slide) && r.after.slide !== '0' && !r.broken;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['typing a Desired thickness on an edge-grain board sets the Starting thickness to what finishes there; a Starting thickness typed after it is kept, and the note then offers the wood that finishes on what is wanted', async () => {
    const r = await probe('preset=single-edge-grain', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const input = (label) => [...document.querySelectorAll('.card.target label.field')].find((f) => f.querySelector('span').textContent === label).querySelector('input'); const type = async (label, text) => { const el = input(label); el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, text); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); await wait(1200); }; const read = () => { const over = document.querySelector('.card.target .note.over'); const offer = over && over.querySelector('button.link'); return { start: input('Starting thickness').value, note: document.querySelector('.card.target .row .note').textContent, over: over ? over.textContent.replace(/\\s+/g, ' ') : '', offer: offer ? offer.textContent.trim() : '', under: !!document.querySelector('.card.target .warning.thinner'), broken: document.querySelectorAll('.step.broken').length }; }; const first = read(); await type('Desired thickness', '1'); const asked = read(); await type('Starting thickness', '1 1/2'); const typed = read(); document.querySelector('.card.target .note.over button.link').click(); await wait(1200); return { first, asked, typed, back: read() }; })()`);
    const m = /^Start from wood (\S.*) thick$/.exec(r.typed.offer);
    const ok = r.asked.start !== r.first.start && /× 1″\.$/.test(r.asked.note) && !r.asked.over && !r.asked.under
      && r.typed.start === '1 1/2' && /over the 1″ wanted/.test(r.typed.over) && m && m[1].replace('″', '') === r.asked.start
      && r.back.start === r.asked.start && /× 1″\.$/.test(r.back.note) && !r.back.over && !r.back.under && !r.back.broken;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['a strip thinner than the minimum under Dimensions is flagged on the step that mills it', async () => {
    const r = await probe('preset=maple-purpleheart', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const before = document.querySelectorAll('.step.first .warning').length; const field = [...document.querySelectorAll('.card.target .field, .card.target label')].find((f) => /Thinnest strip/.test(f.textContent)).querySelector('input'); const was = field.value; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, '1/4'); field.dispatchEvent(new Event('input', { bubbles: true })); field.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); await wait(1500); return { before, was, warning: document.querySelector('.step.first .warning')?.textContent ?? '' }; })()`);
    if (r.before !== 0 || r.was !== '1/8' || !/Thinner than the 1\/4″ minimum: Purpleheart at 1\/8″/.test(r.warning)) throw new Error(JSON.stringify(r));
  }],
  ['the print preview page is as tall as its text, and the preview scrolls to reach the end of it', async () => {
    const r = await probe('preset=brick&preview', `(() => { const sheet = document.querySelector('.print-sheet'), view = document.querySelector('.preview'); const last = sheet.querySelector('.cutlist ol li:last-child').getBoundingClientRect(); const page = sheet.getBoundingClientRect(); return { spill: sheet.scrollHeight - sheet.clientHeight, lastInside: last.bottom <= page.bottom + 1, scrolls: view.scrollHeight > view.clientHeight + 1 && getComputedStyle(view).overflowY === 'auto', window: innerHeight, page: Math.round(page.height) }; })()`);
    if (r.spill > 1 || !r.lastInside || !r.scrolls || r.page <= r.window) throw new Error(JSON.stringify(r));
  }],
  ['the instructions are one thing on screen and on paper: Buy list, Step pictures and Piece tables on the toolbar turn the buy list, a picture beside each step and a table of its pieces on and off in the side panel, and Print shows the same sheet with no options of its own', async () => {
    const r = await probe('preset=edge-grain-border', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const rb = (t) => [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === t); const see = (root) => ({ buy: !!document.querySelector(root + ' .buy-list'), list: !!document.querySelector(root + ' .cutlist ol'), drawn: [...document.querySelectorAll(root + ' .print-steps figure img')].filter((i) => i.src.startsWith('data:image/png')).length, tables: document.querySelectorAll(root + ' .piece-table').length, heads: [...(document.querySelector(root + ' .piece-table')?.querySelectorAll('thead th') ?? [])].map((h) => h.textContent).join('|'), rows: [...(document.querySelector(root + ' .piece-table')?.querySelectorAll('tbody tr') ?? [])].map((tr) => [...tr.children].map((c) => c.textContent).join('|')) }); const both = () => ({ side: see('.side'), sheet: see('.print-sheet'), pressed: [rb('Step pictures').getAttribute('aria-pressed'), rb('Piece tables').getAttribute('aria-pressed')].join(), buying: rb('Buy list').getAttribute('aria-pressed') }); const design = !!document.querySelector('.side .card.target'); rb('Piece tables').click(); await wait(800); const tables = both(); const shown = !!document.querySelector('.side .cutlist') && !document.querySelector('.side .card.target'); rb('Step pictures').click(); await wait(2000); const pictures = both(); rb('Print').click(); await wait(600); const preview = { open: document.querySelector('.preview').classList.contains('open'), boxes: document.querySelectorAll('.preview-bar input[type=checkbox]').length, menu: !!document.querySelector('.print-menu') }; [...document.querySelectorAll('.preview-bar button')].find((b) => b.textContent === 'Close').click(); rb('Step pictures').click(); rb('Piece tables').click(); rb('Buy list').click(); await wait(800); return { design, shown, tables, pictures, preview, off: both() }; })()`);
    const same = (x) => JSON.stringify(x.side) === JSON.stringify(x.sheet);
    const ok = r.design && r.shown
      && r.tables.pressed === 'false,true' && same(r.tables) && r.tables.side.list && r.tables.side.drawn === 0 && r.tables.side.tables >= 2
      && r.tables.side.heads === 'Qty|Wood|W|L|H|For' && r.tables.side.rows.length >= 1 && r.tables.side.rows.every((row) => /^\d+\|[A-Z][a-z ]+\|[^|]+\|[^|]+\|[^|]+\|/.test(row))
      && r.pictures.pressed === 'true,true' && same(r.pictures) && !r.pictures.side.list && r.pictures.side.drawn >= 5 && r.pictures.side.tables === r.tables.side.tables
      && r.preview.open && r.preview.boxes === 0 && !r.preview.menu
      && r.tables.buying === 'true' && r.tables.side.buy && r.off.buying === 'false' && !r.off.side.buy
      && r.off.pressed === 'false,false' && same(r.off) && r.off.side.list && r.off.side.tables === 0 && r.off.side.drawn === 0;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['print preview shows the sheet with its Print and Save as PDF buttons, and the page\'s print rule puts "Page n of m" at the foot of every page', async () => {
    const r = await probe('preset=brick&preview', `({ bar: document.querySelector('.preview-bar')?.innerText ?? '', sheet: document.querySelector('.print-sheet')?.innerText ?? '', page: [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => r instanceof CSSMediaRule && r.conditionText === 'print').flatMap((r) => [...r.cssRules]).filter((r) => r instanceof CSSPageRule).map((r) => r.cssText).join(' ') })`);
    // Paper and PDF are both laid out by this rule; the preview draws its own (see the Save as PDF check).
    if (!/@bottom-center \{ content: "Page " counter\(page\) " of " counter\(pages\)/.test(r.page)) throw new Error(`no page numbers in the print rule: ${r.page}`);
    if (!/Print/.test(r.bar) || !/Save as PDF/.test(r.bar) || /Open as PDF/.test(r.bar)) throw new Error(JSON.stringify(r.bar));
    if (!/Hard maple/.test(r.sheet) || !/Cross cut/.test(r.sheet)) throw new Error(r.sheet.slice(0, 300));
  }],
  ['Save as PDF writes a real PDF of the sheet, and with pictures on it shows every step; the print preview shows the same number of pages, each a sheet of paper with "Page n of m" at its foot, and nothing on it crosses the foot of a page', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cutting-boards-smoke-'));
    try {
      /** Write the sheet for a query to a PDF and return its bytes as text. */
      const pdf = async (name, query, ready) => {
        const file = join(dir, name);
        const { out } = await launch([`--query=${query}`, `--pdf=${file}`, `--ready=${ready}`]);
        if (!existsSync(file)) throw new Error(`no PDF written:\n${out.slice(-400)}`);
        return readFileSync(file, 'latin1');
      };
      const [plain, illustrated] = await Promise.all([
        pdf('plain.pdf', 'preset=brick&preview', DRAWN),
        pdf('pictures.pdf', 'preset=brick&preview&pictures', ALL_PICTURES),
      ]);
      const pages = (plain.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
      if (!plain.startsWith('%PDF-') || !/%%EOF\s*$/.test(plain) || pages < 1 || plain.length < 5000) {
        throw new Error(`not a sound PDF: ${plain.length} bytes, ${pages} pages`);
      }
      // The sheet is text, not a picture of the window: it carries fonts and no images.
      const images = (text) => (text.match(/\/Subtype\s*\/Image/g) ?? []).length;
      if (!/\/Font/.test(plain) || images(plain) !== 0) throw new Error(`plain sheet: fonts ${/\/Font/.test(plain)}, images ${images(plain)}`);
      // With pictures: one for each of the brick board's ten stages, on more paper.
      const morePages = (illustrated.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
      if (!illustrated.startsWith('%PDF-') || images(illustrated) < 10 || morePages <= pages) {
        throw new Error(`illustrated sheet: ${images(illustrated)} images on ${morePages} pages (plain has ${pages})`);
      }
      // The preview shows the pages the PDF has: as many, each numbered at its foot, with nothing across the foot of a page.
      // A pushed table row keeps its top where it was and holds the space above its text, so it is measured from its text.
      const paged = `(() => { const sheet = document.querySelector('.print-sheet'), top = sheet.getBoundingClientRect().top; const pages = [...sheet.querySelectorAll('.sheet-page')].map((p) => ({ top: p.getBoundingClientRect().top - top, height: p.getBoundingClientRect().height, text: p.textContent, shown: getComputedStyle(p).display !== 'none' })); const mm = 96 / 25.4; const pad = (row) => parseFloat(getComputedStyle(row.firstElementChild).paddingTop); const inkTop = (e) => { const r = e.getBoundingClientRect().top - top; if (e.tagName !== 'TR' || !e.hasAttribute('data-page-push')) return r; const plain = e.closest('table').querySelector('tbody tr:not([data-page-push])'); return r + pad(e) - (plain ? pad(plain) : 0); }; const pieces = [...sheet.querySelectorAll('h1, h3, h4, p, li, tr, figure')].filter((e) => !e.parentElement.closest('h1, h3, h4, p, li, tr, figure')); const across = pieces.filter((e) => { const r = e.getBoundingClientRect(); return !pages.some((p) => inkTop(e) >= p.top + 12 * mm - 1 && r.bottom - top <= p.top + p.height - 16 * mm + 1); }).length; const starts = [...sheet.querySelectorAll('[data-page-push]')].map(inkTop); const rows = sheet.querySelectorAll('tr[data-page-push]').length; return { pages, pieces: pieces.length, across, starts, rows, height: sheet.getBoundingClientRect().height }; })()`;
      const [seenPlain, seenPictures] = await Promise.all([probe('preset=brick&preview', paged), probe('preset=brick&preview&pictures', paged, ALL_PICTURES)]);
      for (const [seen, count, what] of [[seenPlain, pages, 'plain'], [seenPictures, morePages, 'illustrated']]) {
        const numbered = seen.pages.every((p, i) => p.shown && p.text === `Page ${i + 1} of ${count}` && Math.abs(p.height - 1056) < 1 && Math.abs(p.top - i * 1072) < 1);
        const atTops = seen.starts.length === count - 1 && seen.starts.every((y, i) => Math.abs(y - ((i + 1) * 1072 + 12 * 96 / 25.4)) < 1);
        if (seen.pages.length !== count || !numbered || seen.across !== 0 || !atTops || seen.pieces < 10) {
          throw new Error(`the ${what} preview against a PDF of ${count} pages: ${JSON.stringify(seen)}`);
        }
      }
      // A table long enough to cross a page: the row that would cross starts the next page, with no more space above it than that.
      const long = await probe('preset=brick&preview', later(`(() => { const body = document.querySelector('.print-sheet tbody'); for (let i = 0; i < 30; i++) body.appendChild(body.lastElementChild.cloneNode(true)); window.dispatchEvent(new Event('resize')); })()`, paged, 500));
      const rowTops = long.starts.every((y, i) => Math.abs(y - ((i + 1) * 1072 + 12 * 96 / 25.4)) < 1);
      if (long.rows < 1 || long.across !== 0 || !rowTops || long.starts.length !== long.pages.length - 1) {
        throw new Error(`a table that crosses a page: ${JSON.stringify(long)}`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }],
  ['Tools: the dialog lists the shop\'s tools each read as the board is written; a planer set to millimetres has the instructions write thicknesses in millimetres and saw sizes in inches, it is kept for the next launch, and Reset puts it back', async () => {
    const page = `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const pick = (label, value) => { const el = document.querySelector('select[aria-label="' + label + '"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('change', { bubbles: true })); }; const read = () => { const list = document.querySelector('.cutlist'); return { mill: [...list.querySelectorAll('ol li')].find((li) => /^Rip the strips/.test(li.textContent)).textContent, flatten: [...list.querySelectorAll('ol li')].find((li) => /^Make flat/.test(li.textContent)).textContent, cross: [...list.querySelectorAll('ol li')].find((li) => /^Cross cut/.test(li.textContent)).textContent, glue: [...list.querySelectorAll('ol li')].find((li) => /^Glue up/.test(li.textContent)).textContent, stock: [...list.querySelectorAll('table')].find((t) => /Mill to/.test(t.textContent)).querySelector('tbody tr').children[3].textContent }; }; const before = read(); [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Tools').click(); await wait(200); const dialog = document.querySelector('.modal.tools-dialog'); const rows = [...dialog.querySelector('table').querySelectorAll('tbody tr')].map((tr) => ({ name: tr.children[0].textContent, have: tr.querySelector('input').checked, measure: tr.querySelector('select')?.value ?? null })); const jobs = [...dialog.querySelectorAll('table')[1].querySelectorAll('tbody tr')].map((tr) => tr.querySelector('select')?.value ?? null); pick('Planer: how it is read', 'metric'); await wait(300); const set = read(); const kept = localStorage.getItem('cutting-boards.tools.v1'); [...dialog.querySelectorAll('footer button')].find((b) => b.textContent === 'Reset').click(); await wait(300); const reset = read(); [...dialog.querySelectorAll('footer button')].find((b) => b.textContent === 'Close').click(); await wait(100); return { before, rows, jobs, set, kept, reset, open: !!document.querySelector('.modal.tools-dialog'), preferred: !!dialog.querySelector('select[aria-label="Preferred measurement"]') }; })()`;
    const r = await probe('preset=brick&tab=cutlist', page);
    const names = r.rows.map((t) => t.name).join(',');
    if (names !== 'Table saw,Track saw,Mitre saw,Band saw,Jointer,Planer,Drum sander,Router table,Shaper Origin' || !r.preferred || r.open) throw new Error(JSON.stringify(r));
    // They start from defaults: the usual four ticked, every one read as the board is written, every job with its tool.
    const ticked = r.rows.filter((t) => t.have).map((t) => t.name).join(',');
    if (ticked !== 'Table saw,Jointer,Planer,Router table' || r.rows.some((t) => t.measure !== 'board' && t.name !== 'Jointer') || r.jobs.join(',') !== 'planer,tableSaw,tableSaw,planer,planer,routerTable,routerTable,') throw new Error(JSON.stringify(r));
    // Before anything is set the sizes are all in inches.
    if (/mm/.test(JSON.stringify(r.before))) throw new Error(JSON.stringify(r.before));
    // The planer in millimetres: the strips' thickness and the flattening are the planer's, the widths and lengths the saw's, the glue-up nobody's.
    const s = r.set;
    const ok = /2″ wide, 34\.9 mm thick and 23 1\/4″ long/.test(s.mill) && /^Make flat\.? ?Scrape off the glue, then make both faces flat, down to 31\.8 mm thick/.test(s.flatten) && !/″/.test(s.flatten.split('This is end grain')[0])
      && /each 1 5\/8″ wide \(kerf 1\/8″\)/.test(s.cross) && /14″ wide/.test(s.glue) && s.stock === '34.9 mm × 2″ × 23 1/4″';
    if (!ok) throw new Error(JSON.stringify(s));
    if (JSON.parse(r.kept).tools.planer.measure !== 'metric') throw new Error(String(r.kept));
    if (JSON.stringify(r.reset) !== JSON.stringify(r.before)) throw new Error(JSON.stringify(r.reset));
  }],
  ['a board can start as one wood: its strips are numbered places, one can be given another wood or have stripes let into it, in a mirror while it is symmetrical, nothing repeats, and a width typed changes that stripe alone', async () => {
    const r = await probe('preset=edge-grain-stripes', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const set = (el, v) => { const sel = el.tagName === 'SELECT'; Object.getOwnPropertyDescriptor((sel ? HTMLSelectElement : HTMLInputElement).prototype, 'value').set.call(el, v); el.dispatchEvent(new Event(sel ? 'change' : 'input', { bubbles: true })); if (!sel) el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); }; const card = () => document.querySelector('.step.first'); const rows = () => [...card().querySelectorAll('.strip-row')].map((r) => r.querySelector('.place-no').textContent + ':' + r.querySelector('select').value + ' ' + r.querySelector('input').value).join('|'); const fields = () => [...card().querySelectorAll('.field')].map((f) => f.querySelector('span').textContent + '=' + (f.querySelector('input, select')?.value ?? '') + (f.querySelector('input, select')?.disabled ? ' (off)' : '')).join('|'); const pick = (label) => card().querySelector('[aria-label="' + label + '"]'); const bars = () => [...card().querySelectorAll('.strip-preview i')].map((i) => Number(Number(i.style.flexGrow).toFixed(3))).join(' '); const out = { pattern: fields(), option: pick('Layout').selectedOptions[0].textContent }; set(pick('Layout'), 'base'); await wait(400); out.start = rows(); out.fields = fields(); set(pick('Base wood'), 'walnut'); await wait(300); set(pick('Place 2, strip 1: wood'), 'maple'); await wait(300); out.wood = rows(); out.off = pick('Place 1, strip 1: width').disabled + '/' + pick('Place 2, strip 1: width').disabled; set(pick('Place 2, strip 1: wood'), 'walnut'); await wait(300); pick('Add a stripe to place 2').click(); await wait(300); out.let = rows().split('|').slice(1, 3).join('|'); set(pick('Place 2, strip 2: wood'), 'padauk'); await wait(300); card().querySelectorAll('[aria-label="Add a stripe to place 2"]')[1].click(); await wait(300); [...card().querySelectorAll('.strip-row')][2].querySelector('button[title="Move up"]').click(); await wait(300); set(pick('Place 2, strip 2: wood'), 'maple'); await wait(300); out.split = rows(); out.bars = bars(); card().querySelector('.base-wood input[type=checkbox]').click(); await wait(300); for (let n = 0; n < 3; n++) { const all = card().querySelectorAll('.strip-row')[8].querySelectorAll('.icons button'); all[all.length - 1].click(); await wait(300); } out.oneSide = rows(); out.stock = fields(); set(pick('Place 2, strip 1: width'), '1/2'); await wait(300); out.typed = rows(); set(pick('Place 2, strip 1: width'), '1/4'); await wait(300); out.untyped = rows(); set(pick('Layout'), 'pattern'); await wait(400); out.back = fields(); return out; })()`);
    // A pattern has a repeat; a base has a wood, a strip width and a number of strips, and the repeat is gone.
    if (!/Layout=pattern\|Repeat \(from target\)=3 \(off\)$/.test(r.pattern) || !/Layout=base\|Base wood=maple\|Strip width=1 1\/2\|Strips \(from target\)=8 \(off\)$/.test(r.fields)) throw new Error(JSON.stringify(r));
    if (r.start !== [1, 2, 3, 4, 5, 6, 7, 8].map((n) => n + ':maple 1 1/2').join('|')) throw new Error(JSON.stringify(r));
    // Place 2 given maple on a walnut base: place 7, opposite it, takes it too, and both keep their width.
    if (r.wood !== '1:walnut 1 1/2|2:maple 1 1/2|3:walnut 1 1/2|4:walnut 1 1/2|5:walnut 1 1/2|6:walnut 1 1/2|7:maple 1 1/2|8:walnut 1 1/2') throw new Error(JSON.stringify(r));
    // The option that is not a base is named for what it is, strips as listed. A place still the base wood takes its width from Strip width; one given another wood has a width of its own.
    if (r.option !== 'Strips as listed' || r.off !== 'true/false') throw new Error(JSON.stringify(r));
    // A stripe added to a walnut place is let into the walnut: 1 1/4 of it and a quarter line.
    if (r.let !== '2:walnut 1 1/4|:maple 1/4') throw new Error(JSON.stringify(r));
    // Two padauk lines let in, one moved to the front and the walnut between them made maple: a quarter, an inch and a quarter, which is the place's 1 1/2.
    if (r.split !== '1:walnut 1 1/2|2:padauk 1/4|:maple 1|:padauk 1/4|3:walnut 1 1/2|4:walnut 1 1/2|5:walnut 1 1/2|6:walnut 1 1/2|7:padauk 1/4|:maple 1|:padauk 1/4|8:walnut 1 1/2') throw new Error(JSON.stringify(r));
    // Twelve strips across the 11 inch board, the lines at the width asked for.
    if (r.bars.split(' ').length !== 12 || r.bars.split(' ').filter((w) => w === '0.25').length !== 4) throw new Error(JSON.stringify(r));
    // Not symmetrical, the three stripes of place 7 are taken out one by one, which puts it back to walnut, and place 2 is as it was.
    if (r.oneSide !== '1:walnut 1 1/2|2:padauk 1/4|:maple 1|:padauk 1/4|3:walnut 1 1/2|4:walnut 1 1/2|5:walnut 1 1/2|6:walnut 1 1/2|7:walnut 1 1/2|8:walnut 1 1/2') throw new Error(JSON.stringify(r));
    // A line typed 1/2 wide is 1/2 wide, and the maple and the other line beside it are as they were; typed back, the place is as it was.
    if (r.typed !== r.oneSide.replace('2:padauk 1/4', '2:padauk 1/2') || r.untyped !== r.oneSide) throw new Error(JSON.stringify(r));
    // The strips run the long way of the 16 by 11 board.
    if (!/^Stock length=16 1\/2 \(off\)/.test(r.stock) || !/Layout=pattern\|Repeat \(from target\)=\d+ \(off\)$/.test(r.back)) throw new Error(JSON.stringify(r));
  }],
  ['the strips of a base are dragged by their handles: one moves within its place, a whole place picked with Shift moves as one, and part of a place joins the place it is dropped in', async () => {
    const r = await probe('preset=edge-grain-stripes', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const set = (el, v) => { const sel = el.tagName === 'SELECT'; Object.getOwnPropertyDescriptor((sel ? HTMLSelectElement : HTMLInputElement).prototype, 'value').set.call(el, v); el.dispatchEvent(new Event(sel ? 'change' : 'input', { bubbles: true })); if (!sel) el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); }; const card = () => document.querySelector('.step.first'); const row = (n) => card().querySelectorAll('.strip-row')[n]; const rows = () => [...card().querySelectorAll('.strip-row')].map((r) => r.querySelector('.place-no').textContent + ':' + r.querySelector('select').value + ' ' + r.querySelector('input').value + (r.classList.contains('picked') ? '*' : '')).join('|'); const pick = (label) => card().querySelector('[aria-label="' + label + '"]'); const drag = async (from, to, low) => { const data = new DataTransfer(); row(from).querySelector('.grip').dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: data })); await wait(100); const box = row(to).getBoundingClientRect(); const at = { bubbles: true, cancelable: true, dataTransfer: data, clientX: box.left + 40, clientY: low ? box.bottom - 3 : box.top + 3 }; row(to).dispatchEvent(new DragEvent('dragover', at)); await wait(100); const line = [...card().querySelectorAll('.drop-before, .drop-after')].length; row(to).dispatchEvent(new DragEvent('drop', at)); await wait(300); return line; }; const out = {}; set(pick('Layout'), 'base'); await wait(400); set(pick('Base wood'), 'walnut'); await wait(300); card().querySelector('.base-wood input[type=checkbox]').click(); await wait(300); pick('Add a stripe to place 2').click(); await wait(300); set(pick('Place 2, strip 2: wood'), 'padauk'); await wait(300); card().querySelectorAll('[aria-label="Add a stripe to place 2"]')[1].click(); await wait(300); set(pick('Place 2, strip 1: wood'), 'maple'); await wait(300); out.grips = card().querySelectorAll('.grip').length; out.line = await drag(3, 1, false); out.within = rows(); row(1).querySelector('.grip').click(); await wait(100); row(3).querySelector('.grip').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })); await wait(200); out.picked = rows(); await drag(2, 6, false); out.moved = rows(); await drag(4, 0, true); out.joined = rows(); return out; })()`);
    // Ten rows, each with a handle, and a line where the drop would go.
    if (r.grips !== 10 || r.line !== 1) throw new Error(JSON.stringify(r));
    // The last padauk line dragged above the maple: padauk, maple, padauk.
    if (r.within !== '1:walnut 1 1/2|2:padauk 1/4|:maple 1|:padauk 1/4|3:walnut 1 1/2|4:walnut 1 1/2|5:walnut 1 1/2|6:walnut 1 1/2|7:walnut 1 1/2|8:walnut 1 1/2') throw new Error(JSON.stringify(r));
    // A click on the first and a Shift-click on the third pick all three; dragged to place 5 they move together, and are place 4 once their own place closes up.
    if (r.picked.split('*').length !== 4 || r.moved !== '1:walnut 1 1/2|2:walnut 1 1/2|3:walnut 1 1/2|4:padauk 1/4|:maple 1|:padauk 1/4|5:walnut 1 1/2|6:walnut 1 1/2|7:walnut 1 1/2|8:walnut 1 1/2') throw new Error(JSON.stringify(r));
    // The maple alone dragged into place 1: every strip is as wide as it was, so place 1 is wider by the maple and the place it left narrower.
    if (r.joined !== '1:walnut 1 1/2|:maple 1|2:walnut 1 1/2|3:walnut 1 1/2|4:padauk 1/4|:padauk 1/4|5:walnut 1 1/2|6:walnut 1 1/2|7:walnut 1 1/2|8:walnut 1 1/2') throw new Error(JSON.stringify(r));
  }],
  ['Show finished on the toolbar holds the view on the finished board whichever step is picked, Show step lets it follow the step again, and the button on a step still shows the finished board', async () => {
    const r = await probe('preset=edge-grain-stripes', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const info = () => document.querySelector('.overlay.info strong').textContent; const card = (t) => [...document.querySelectorAll('.steps .step')].find((c) => c.querySelector('header strong').textContent === t); const picked = () => document.querySelector('.steps .step.selected header strong')?.textContent ?? ''; const btn = (c) => document.querySelector('.top .rb.' + c); const pressed = () => btn('view-step').getAttribute('aria-pressed') + '/' + btn('view-finished').getAttribute('aria-pressed'); const out = { start: pressed(), last: info() }; card('Glue up').querySelector('header').click(); await wait(500); out.step = info(); out.link = !!document.querySelector('.overlay.info .not-final button'); btn('view-finished').click(); await wait(500); out.on = pressed(); out.held = info(); card('Trim').querySelector('header').click(); await wait(500); out.other = info(); out.card = picked(); out.note = !!document.querySelector('.overlay.info .not-final'); out.kept = localStorage.getItem('cutting-boards.view-finished.v1'); [...document.querySelectorAll('.overlay.stepper button')].find((b) => b.title === 'First stage').click(); await wait(500); out.stepped = pressed() + ' ' + info(); btn('view-finished').click(); await wait(300); btn('view-step').click(); await wait(500); out.back = pressed() + ' ' + info(); return out; })()`);
    // It starts following the step: picking Glue up shows the glue-up, with the button that shows the finished board.
    if (r.start !== 'true/false' || !/^2\. Glue up/.test(r.step) || !r.link) throw new Error(JSON.stringify(r));
    // Held on the finished board: picking Trim outlines its card, and the board drawn is still the last stage, with nothing to say later steps are missing.
    if (r.on !== 'false/true' || r.held !== r.last || r.other !== r.last || r.card !== 'Trim' || r.note || r.kept !== '1') throw new Error(JSON.stringify(r));
    // A button under the view asks for a step, so the view follows steps again; and Show step goes back to the step picked.
    if (!/^true\/false 1\. /.test(r.stepped) || !/^true\/false 1\. /.test(r.back)) throw new Error(JSON.stringify(r));
  }],
  ['a Make flat step is set by the thickness to plane to, in the planer\'s measurement; the corner detail takes a jig by its R mark, and each edge detail is a roundover or a chamfer', async () => {
    const r = await probe('preset=edge-grain-stripes', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const set = (el, v) => { const sel = el.tagName === 'SELECT'; Object.getOwnPropertyDescriptor((sel ? HTMLSelectElement : HTMLInputElement).prototype, 'value').set.call(el, v); el.dispatchEvent(new Event(sel ? 'change' : 'input', { bubbles: true })); if (!sel) el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); }; const card = (t) => [...document.querySelectorAll('.steps .step')].find((c) => c.querySelector('header strong').textContent === t); const fields = (t) => [...card(t).querySelectorAll('.params .field')].map((f) => f.querySelector('span').textContent + '=' + f.querySelector('input, select').value + (f.querySelector('.unit, i, em')?.textContent ?? '')).join('|'); const field = (t, label) => [...card(t).querySelectorAll('.params .field')].find((f) => f.querySelector('span').textContent === label).querySelector('input, select'); const caption = () => document.querySelector('.overlay.caption')?.textContent ?? ''; const out = { cards: [...document.querySelectorAll('.steps .step header strong')].map((e) => e.textContent).join('|'), plane: fields('Make flat') }; [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Tools').click(); await wait(200); set(document.querySelector('select[aria-label="Planer: how it is read"]'), 'metric'); set(document.querySelector('select[aria-label="Router table: how it is read"]'), 'metric'); await wait(200); [...document.querySelectorAll('.modal.tools-dialog button')].find((b) => b.textContent === 'Close').click(); await wait(300); out.metric = fields('Make flat'); set(field('Make flat', 'Plane to'), '25'); await wait(1500); out.typed = fields('Make flat'); out.result = card('Make flat').querySelector('.result').textContent; out.corner = fields('Corner detail'); out.bottom = fields('Bottom edge detail'); out.top = fields('Top edge detail'); set(field('Corner detail', 'Tool'), 'jig'); await wait(400); out.jig = fields('Corner detail'); set(field('Corner detail', 'Jig radius R'), '20'); await wait(400); card('Corner detail').click(); await wait(400); out.jig20 = fields('Corner detail') + ' // ' + caption(); set(field('Top edge detail', 'Profile'), 'chamfer'); await wait(400); card('Top edge detail').click(); await wait(400); out.topChamfer = fields('Top edge detail') + ' // ' + caption(); set(field('Bottom edge detail', 'Profile'), 'roundover'); await wait(400); card('Bottom edge detail').click(); await wait(400); out.bottomRound = fields('Bottom edge detail') + ' // ' + caption(); return out; })()`);
    if (r.cards !== 'Glue up|Trim|Make flat|Shaper Origin inlay|Corner detail|Bottom edge detail|Top edge detail|Juice groove template|Juice groove|Sand and oil|Add the feet') throw new Error(r.cards);
    // The planer's thickness comes first, then what comes off each face; with the planer and the router table in millimetres, so are their cards.
    if (r.plane !== 'Plane to=1 1/8″|Off the top=1/16″|Off the bottom=1/16″' || r.metric !== 'Plane to=28.575mm|Off the top=1.587mm|Off the bottom=1.587mm') throw new Error(JSON.stringify(r));
    // 25 mm typed is taken to the board's sixteenths: 1 inch, an eighth off each face.
    if (r.typed !== 'Plane to=25.4mm|Off the top=3.175mm|Off the bottom=3.175mm' || r.result !== '16″ × 11 1/8″ × 1″') throw new Error(JSON.stringify(r));
    if (r.corner !== 'Tool=hand|Corner radius=12.7mm' || r.bottom !== 'Profile=chamfer|Tool=router|Chamfer=6.35mm' || r.top !== 'Profile=roundover|Roundover (bit)=3.175mm') throw new Error(JSON.stringify(r));
    // A jig takes the nearest of the usual radii, and its instruction names it as it is marked.
    if (r.jig !== 'Tool=jig|Jig radius R=15' || !/^Tool=jig\|Jig radius R=20 \/\/ Round the four corners with the R20 corner radius jig/.test(r.jig20)) throw new Error(JSON.stringify(r));
    if (!/^Profile=chamfer\|Tool=router\|Chamfer=3\.175mm \/\/ Chamfer the top edges 3\.2 mm at 45°/.test(r.topChamfer) || !/^Profile=roundover\|Roundover \(bit\)=6\.35mm \/\/ Round over the bottom edges all the way round with a 6\.3 mm roundover bit\.$/.test(r.bottomRound)) throw new Error(JSON.stringify(r));
  }],
  ['making a glue-up flat is the planer\'s on long grain and the drum sander\'s on end grain once one is ticked, a chamfer can be cut at the table saw in the saw\'s measurement, and sanding names its grits and when to pop the grain', async () => {
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const set = (el, v) => { const sel = el.tagName === 'SELECT'; Object.getOwnPropertyDescriptor((sel ? HTMLSelectElement : HTMLInputElement).prototype, 'value').set.call(el, v); el.dispatchEvent(new Event(sel ? 'change' : 'input', { bubbles: true })); }; const tick = (label) => document.querySelector('input[aria-label="' + label + '"]').click(); const cards = (t) => [...document.querySelectorAll('.steps .step')].filter((c) => c.querySelector('header strong').textContent === t); const fields = (c) => [...c.querySelectorAll('.params .field')].map((f) => f.querySelector('span').textContent + '=' + f.querySelector('input, select').value + (f.querySelector('.unit, i, em')?.textContent ?? '')).join('|'); const field = (c, label) => [...c.querySelectorAll('.params .field')].find((f) => f.querySelector('span').textContent === label).querySelector('input, select'); const caption = () => document.querySelector('.overlay.caption')?.textContent ?? ''; const out = { before: cards('Make flat').map(fields) }; [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Tools').click(); await wait(200); out.jobs = [...document.querySelectorAll('.modal.tools-dialog table')[1].querySelectorAll('tbody tr')].map((tr) => tr.children[0].textContent + '=' + tr.querySelector('select')?.value).join('|'); tick('Drum sander: in my shop'); await wait(200); set(document.querySelector('select[aria-label="Drum sander: how it is read"]'), 'metric'); set(document.querySelector('select[aria-label="Table saw: how it is read"]'), 'decimal'); await wait(200); out.sander = [...document.querySelectorAll('.modal.tools-dialog table')[1].querySelectorAll('tbody tr')].map((tr) => tr.querySelector('select')?.value).join(','); [...document.querySelectorAll('.modal.tools-dialog button')].find((b) => b.textContent === 'Close').click(); await wait(300); out.after = cards('Make flat').map(fields); const bottom = cards('Bottom edge detail')[0]; out.bottom = fields(bottom); set(field(bottom, 'Tool'), 'saw'); await wait(400); bottom.click(); await wait(400); out.sawn = fields(cards('Bottom edge detail')[0]) + ' // ' + caption(); cards('Sand and oil')[0].click(); await wait(400); out.sand = caption(); return out; })()`);
    // Two Make flat steps: the first glue-up is long grain, the second end grain. With no drum sander both are the planer's.
    if (r.before.join(';') !== 'Plane to=1 1/4″|Off the top=1/16″|Off the bottom=1/16″;Plane to=1 1/2″|Off the top=1/16″|Off the bottom=1/16″' || !/long grain=planer\|Making a glue-up flat: end grain or mixed grain=planer/.test(r.jobs)) throw new Error(JSON.stringify(r));
    // A drum sander ticked, read in millimetres, takes the end grain: its card says Sand to, in millimetres; the long-grain one is unchanged.
    if (r.sander !== 'planer,tableSaw,tableSaw,planer,drumSander,routerTable,routerTable,' || r.after.join(';') !== 'Plane to=1 1/4″|Off the top=1/16″|Off the bottom=1/16″;Sand to=38.1mm|Off the top=1.587mm|Off the bottom=1.587mm') throw new Error(JSON.stringify(r));
    // The saw is read in decimal inches, so a chamfer cut there is too.
    if (r.bottom !== 'Profile=chamfer|Tool=router|Chamfer=1/4″' || !/^Profile=chamfer\|Tool=saw\|Chamfer=0\.25″ \/\/ Chamfer the bottom edges 0\.25″ at the table saw, so fingers can get under the board: tilt the blade to 45° and set the thin rip jig/.test(r.sawn)) throw new Error(JSON.stringify(r));
    if (!/^Sand both faces and the edges through the grits: 80, 120, 180, 220 and 320\. .* Then pop the grain: wipe the whole board with a damp cloth, let it dry, and sand off the fibres that stand up with 320, lightly\./.test(r.sand)) throw new Error(r.sand);
  }],
  ['the steps before finishing cannot change places: their cards have a Remove button and no arrows, and only the finishing cards have arrows', async () => {
    const r = await probe('preset=brick', `(() => { const cards = [...document.querySelectorAll('.steps .step:not(.touch)')]; return { cards: cards.length, arrows: cards.filter((c) => [...c.querySelectorAll('header .icons button')].some((b) => /earlier|later/.test(b.title))).length, remove: cards.filter((c) => c.querySelector('header .icons button[title="Remove step"]')).length, touch: document.querySelectorAll('.steps .step.touch button[title="Do this earlier"]').length }; })()`);
    if (!(r.cards >= 8) || r.arrows !== 0 || r.remove !== r.cards || r.touch !== 5) throw new Error(JSON.stringify(r));
  }],
  ['the finishing steps change places with the arrows on their cards: the groove can be done first, its template going with it, and the corners stay ahead of the edges', async () => {
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const touches = () => [...document.querySelectorAll('.steps .step.touch')].map((c) => (c.querySelector('em')?.textContent ?? '') + ' ' + c.querySelector('strong').textContent).join('|'); const card = (t) => [...document.querySelectorAll('.steps .step.touch')].find((c) => c.querySelector('strong').textContent === t); const arrow = (t, title) => card(t).querySelector('button[title="' + title + '"]'); const can = () => ['Corner detail', 'Bottom edge detail', 'Top edge detail', 'Juice groove'].map((t) => (arrow(t, 'Do this earlier').disabled ? '-' : 'u') + (arrow(t, 'Do this later').disabled ? '-' : 'd')).join(); const out = { before: touches(), canBefore: can(), template: !!card('Juice groove template').querySelector('.icons') }; for (let i = 0; i < 4; i++) { arrow('Juice groove', 'Do this earlier').click(); await wait(300); } out.after = touches(); out.canAfter = can(); card('Juice groove').click(); await wait(400); out.info = document.querySelector('.overlay.info strong').textContent; out.warnings = document.querySelectorAll('.steps .step.touch .warning').length; return out; })()`);
    // As it opens: the inlay (off), corners, bottom edge, top edge, groove. Only the moves that keep the corners before the edges are offered, and the template has no arrows of its own.
    if (r.before !== ' Shaper Origin inlay|11 Corner detail|12 Bottom edge detail|13 Top edge detail| Juice groove template|14 Juice groove|15 Sand and oil| Add the feet' || r.canBefore !== 'u-,-d,ud,u-' || r.template) throw new Error(JSON.stringify(r));
    // The groove moved up four places is the first finishing step, numbered so, and nothing is refused.
    if (r.after !== ' Juice groove template|11 Juice groove| Shaper Origin inlay|12 Corner detail|13 Bottom edge detail|14 Top edge detail|15 Sand and oil| Add the feet' || r.canAfter !== 'u-,-d,u-,-d' || r.info !== '11. Juice groove' || r.warnings) throw new Error(JSON.stringify(r));
  }],
  ['a Shaper Origin inlay is a finishing step like the others: an SVG drawing is added, its outlines picked with a box and given a wood, the drawing dragged, the board drawn with it, its corners rounded to the bit unless that is unticked, its files offered, and its steps written out one action at a time', async () => {
    const r = await probe('preset=brick', "(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const card = () => document.querySelector('.inlay-card'); const out = { off: card().classList.contains('off'), arrows: card().querySelectorAll('header .icons button').length }; card().querySelector('input[type=checkbox]').click(); await wait(300); const input = card().querySelector('input[type=file]'); const dt = new DataTransfer(); dt.items.add(new File([\"<svg xmlns=\\\"http://www.w3.org/2000/svg\\\" width=\\\"8in\\\" height=\\\"2.6in\\\" viewBox=\\\"0 0 8 2.6\\\"><path d=\\\"M8 0.6C7 0.2 6 0 5 0L0 0L0 0.8L3.2 0.8L3.2 1.3C5 1.3 6.6 1.3 8 0.6Z\\\"/><circle cx=\\\"1\\\" cy=\\\"2\\\" r=\\\"0.125\\\"/><circle cx=\\\"1.5\\\" cy=\\\"2\\\" r=\\\"0.125\\\"/><circle cx=\\\"2\\\" cy=\\\"2.3\\\" r=\\\"0.125\\\"/><circle cx=\\\"5\\\" cy=\\\"2\\\" r=\\\"0.125\\\"/><circle cx=\\\"5.5\\\" cy=\\\"2.3\\\" r=\\\"0.125\\\"/><text x=\\\"0\\\" y=\\\"1\\\">Chef</text></svg>\"], 'knife.svg', { type: 'image/svg+xml' })); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); await wait(900); out.note = card().querySelector('.inlay-note').textContent; out.shapes = document.querySelectorAll('.inlay-editor .plan-shape').length; const plan = document.querySelector('.inlay-plan'); const to = (x, y) => { const m = plan.getScreenCTM(); return { clientX: m.a * x + m.e, clientY: m.d * y + m.f }; }; const fire = (el, type, p) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, ...p })); const boxes = [...document.querySelectorAll('.plan-shape')].map((p) => p.getBBox()); const dots = boxes.slice(1, 4); fire(plan, 'pointerdown', to(dots[0].x - 0.1, dots[0].y - 0.1)); await wait(80); fire(plan, 'pointermove', to(dots[2].x + 0.35, dots[2].y + 0.35)); await wait(80); fire(plan, 'pointerup', to(dots[2].x + 0.35, dots[2].y + 0.35)); await wait(200); out.picked = document.querySelector('.picked-wood .count').textContent; const pick = document.querySelector('.picked-wood select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(pick, 'padauk'); pick.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); out.chips = [...document.querySelectorAll('.pick-chip')].map((c) => c.textContent).join('|'); const from = () => document.querySelector('.inlay-side .field input').value; out.from = from(); const knife = document.querySelector('.plan-shape'); fire(knife, 'pointerdown', to(boxes[0].x + 4, boxes[0].y + 0.3)); await wait(80); fire(plan, 'pointermove', to(boxes[0].x + 6, boxes[0].y + 1.3)); await wait(80); fire(plan, 'pointerup', to(boxes[0].x + 6, boxes[0].y + 1.3)); await wait(300); out.moved = from(); const dims = () => [...document.querySelectorAll('.inlay-side .field input')].map((i) => i.value).join('|'); const turn = async () => { [...document.querySelectorAll('.inlay-editor button')].find((b) => b.textContent.startsWith('Turn')).click(); await wait(250); }; out.dims = dims(); await turn(); out.turned = dims(); await turn(); await turn(); await turn(); out.turnedBack = dims(); [...document.querySelectorAll('.inlay-editor button')].find((b) => b.textContent === 'Done').click(); await wait(300); out.closed = !document.querySelector('.inlay-editor'); const tick = () => card().querySelector('input[aria-label=\"Round corners to the bit\"]'); out.round = tick().checked; out.fitNote = card().querySelector('.fit-note')?.textContent ?? ''; tick().click(); await wait(300); out.unrounded = { on: tick().checked, note: !!card().querySelector('.fit-note') }; tick().click(); await wait(300); out.rounded = tick().checked; out.files = [...card().querySelectorAll('.origin-files button')].map((b) => b.textContent).join('|'); const exp = [...document.querySelectorAll('.top button')].find((b) => b.textContent.startsWith('Export')); exp.click(); await wait(300); out.exported = [...document.querySelectorAll('.export-menu strong')].map((e) => e.textContent).join('|'); out.exportNote = document.querySelector('.export-menu .export-origin small')?.textContent ?? ''; document.querySelector('.export-menu .export-origin').click(); await wait(900); out.exportSaid = document.querySelector('.overlay.toast')?.textContent ?? ''; const asked = await window.boards.boxes(); out.asked = asked.filter((b) => b.extensions.join() === 'svg').map((b) => b.defaultPath.split(String.fromCharCode(92)).pop().split('/').pop()); const set = await window.boards.saveSet('Trial', [{ suffix: ' - pockets.svg', text: '<svg/>' }, { suffix: '/../outside.svg', text: '<svg/>' }, { suffix: ' - run.bat', text: 'x' }]); out.saved = set.files.join('|'); out.menuOpen = !!document.querySelector('.export-menu'); out.number = card().querySelector('header em').textContent; out.steps = [...document.querySelectorAll('.overlay.stepper i')].map((i) => i.title).filter((t) => /Inlay: /.test(t)).length; document.querySelector('.top .rb.view-finished').click(); await wait(500); out.drawn = window.boardScene.shown.nodes[0].extras?.length ?? 0; card().querySelector('button[title=\"Do this later\"]').click(); await wait(400); out.later = [...document.querySelectorAll('.steps .step.touch')].slice(0, 2).map((c) => c.querySelector('strong').textContent).join('|'); [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Instructions').click(); await wait(500); const lists = [...document.querySelectorAll('.side .cutlist ol.actions')]; out.lists = lists.length; out.text = lists.map((l) => l.innerText).join(' '); return out; })()");
    // Off until ticked, with the same two arrows as the other finishing cards.
    if (!r.off || r.arrows !== 2) throw new Error(JSON.stringify(r));
    // The file's six closed shapes come in; its text cannot, and that is said. The window for placing opens.
    if (r.shapes !== 6 || !/^Added 6 outlines from knife\.svg\. Left out: 1 of text/.test(r.note)) throw new Error(JSON.stringify(r));
    // A box round three dots picks them, and the wood chosen is theirs.
    if (r.picked !== '3 picked' || !/Padauk \(3\)/.test(r.chips) || !/\(3\)$/.test(r.chips)) throw new Error(JSON.stringify(r));
    // Dragging one outline moves the whole drawing, 2″ along the board.
    if (r.from === r.moved || !r.closed) throw new Error(JSON.stringify(r));
    // The outlines are fitted to the bit unless the tick is taken off: the knife's sharp corners are rounded and the card says so.
    if (!r.round || !/^1 outline is changed to suit the 1\/8″ bit: every corner is rounded to 1\/16″/.test(r.fitNote) || r.unrounded.on || r.unrounded.note || !r.rounded) throw new Error(JSON.stringify(r));
    // One file of pockets, one of pieces for each wood, and the list.
    if (!/^pockets\.svg\|.*Padauk pieces\.svg.*\|inlay pieces\.csv$/.test(r.files) || r.files.split('|').length !== 4) throw new Error(JSON.stringify(r));
    // Export offers the same files while the board has an inlay, and only then (the Export check finds two items on a board without one).
    if (r.exported !== 'PDF of the instructions…|SVG files for the Shaper Origin…|Export for sharing…' || !/4 files/.test(r.exportNote) || !/asked for one name/.test(r.exportNote)) throw new Error(JSON.stringify(r));
    // One Save box for them all: it was asked once, and the files are beside the name it gave, each called that name and what it is.
    if (r.asked.length !== 1 || !/ - .*\.svg$/.test(r.asked[0] ?? '') && !/\.svg$/.test(r.asked[0] ?? '') || r.menuOpen) throw new Error(JSON.stringify(r));
    // Each file is the name chosen and then what it is, and always beside the one chosen: a suffix cannot name another folder.
    // A file that is neither a drawing nor a list is not written, whatever the page asks.
    if (r.saved !== 'Trial - pockets.svg|outside.svg') throw new Error(JSON.stringify(r));
    // The export says what it saved: the pockets, a file for each of the two woods, and the list.
    if (!/^Saved 4 files to /.test(r.exportSaid)) throw new Error(JSON.stringify(r));
    // Turn swaps the drawing's width and height, and four turns bring it back.
    if (r.dims === r.turned || r.turnedBack !== r.dims || r.dims.split('|')[2] !== r.turned.split('|')[3]) throw new Error(JSON.stringify(r));
    // Eleven steps at the bench, numbered as a run on the card; the finished board is drawn with a mesh for each wood.
    if (r.steps !== 11 || !/^11–21$/.test(r.number) || r.drawn !== 2) throw new Error(JSON.stringify(r));
    // Its arrow moves it after the corners.
    if (r.later !== 'Corner detail|Shaper Origin inlay') throw new Error(JSON.stringify(r));
    // The instructions number each action and name the settings.
    if (r.lists !== 10 || !/"Z Touch"/.test(r.text) || !/touches edge B gently, near end A/.test(r.text) || !/set "Offset" to \+0\.02 in/.test(r.text)) throw new Error(JSON.stringify({ lists: r.lists, text: r.text.slice(0, 300) }));
  }],
  ['Tools lists the Shaper Origin with the other tools, and once ticked sets it up: its bits, speed and offsets, with a Best practice button that puts back what Shaper\'s guides say, and a tick for a Shaper Workstation', async () => {
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Tools').click(); await wait(300); const origin = document.querySelector('.tools-dialog input[aria-label="Shaper Origin: in my shop"]'); const hidden = !document.querySelector('.tools-dialog .shaper-setup') && !!document.querySelector('.tools-dialog .shaper-off') && !origin.checked; origin.click(); await wait(300); const best = () => document.querySelector('.tools-dialog .best-practice'); const speed = () => document.querySelector('.tools-dialog input[aria-label="Speed dial"]'); const fields = [...document.querySelectorAll('.tools-dialog .shaper-setup .field > span:first-child')].map((s) => s.textContent).join('|'); const before = { disabled: best().disabled, speed: speed().value }; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(speed(), '5'); speed().dispatchEvent(new Event('input', { bubbles: true })); await wait(300); const changed = { disabled: best().disabled, speed: speed().value, saved: JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /tools/.test(k)))).shaper.speed }; best().click(); await wait(300); const after = { disabled: best().disabled, speed: speed().value }; const saved = () => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /tools/.test(k)))).shaper.workstation; const table = document.querySelector('.tools-dialog input[aria-label="On a Shaper Workstation"]'); const station = { before: saved() }; table.click(); await wait(300); station.ticked = saved(); station.best = best().disabled; return { hidden, fields, before, changed, after, station }; })()`);
    // A Workstation is what the shop has, not a practice: ticking it is kept, and leaves the setup best practice.
    if (r.station.before !== false || r.station.ticked !== true || !r.station.best) throw new Error(JSON.stringify(r));
    // The Origin is a tool in the list like the rest, unticked to begin with; its setup shows once it is ticked.
    if (!r.hidden) throw new Error(JSON.stringify(r));
    if (r.fields !== 'Bit for clearing|Bit for detail|Deepest pass|Groove pass|Speed dial|Rough offset, 0.001″|Fit step, 0.001″') throw new Error(JSON.stringify(r));
    if (!r.before.disabled || r.before.speed !== '4' || r.changed.disabled || r.changed.speed !== '5' || r.changed.saved !== 5 || !r.after.disabled || r.after.speed !== '4') throw new Error(JSON.stringify(r));
  }],
  ['a juice groove is cut with the Shaper Origin once Tools gives it that job: the template card goes, the groove card stands for its four steps, which draw a rectangle on the Origin and cut inside it, with AutoPass once that is ticked', async () => {
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const pick = (label, value) => { const el = document.querySelector('select[aria-label="' + label + '"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('change', { bubbles: true })); }; const card = (t) => [...document.querySelectorAll('.steps .step.touch')].find((c) => c.querySelector('strong').textContent === t); const read = () => ({ template: !!card('Juice groove template'), number: card('Juice groove').querySelector('em').textContent, steps: [...document.querySelectorAll('.overlay.stepper i')].map((i) => i.title).filter((t) => /Juice groove/.test(t)), hint: !!card('Juice groove').querySelector('.origin-groove') }); const before = read(); [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Tools').click(); await wait(300); const tool = () => document.querySelector('.tools-dialog select[aria-label="Juice groove: the tool"]'); const alone = tool().disabled; document.querySelector('.tools-dialog input[aria-label="Shaper Origin: in my shop"]').click(); await wait(300); const offered = [...tool().options].map((o) => o.value).join(); pick('Juice groove: the tool', 'shaperOrigin'); await wait(300); document.querySelector('.tools-dialog input[aria-label="AutoPass"]').click(); await wait(300); [...document.querySelectorAll('.tools-dialog footer button')].find((b) => b.textContent === 'Close').click(); await wait(600); const after = read(); card('Juice groove').click(); await wait(400); return { before, alone, offered, after, info: document.querySelector('.overlay.info strong').textContent, actions: document.querySelectorAll('.overlay.caption ol.actions li').length, text: document.querySelector('.overlay.caption ol.actions').textContent, titles: after.steps.join('|') }; })()`);
    // With a router the groove is one step and has a template card; only the router table can cut it until the Origin is ticked.
    if (!r.before.template || r.before.steps.length !== 1 || r.before.hint || !r.alone || r.offered !== 'routerTable,shaperOrigin') throw new Error(JSON.stringify(r));
    // With the Origin: no template, four steps under the one card, and the card shows the step that cuts, inside the rectangle and with AutoPass.
    if (!/draw the rectangle on the Origin/.test(r.titles) || !/cut type to "Inside"/.test(r.text) || !/AutoPass button/.test(r.text) || !/Final pass/.test(r.text)) throw new Error(JSON.stringify(r));
    if (r.after.template || r.after.steps.length !== 4 || !/^\d+–\d+$/.test(r.after.number) || !r.after.hint || !/Juice groove: rout the groove$/.test(r.info) || !(r.actions >= 6)) throw new Error(JSON.stringify(r));
  }],
  ['the juice groove can be cut in the bottom face: the card has a Face choice, and the step says to turn the board over', async () => {
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const card = () => [...document.querySelectorAll('.steps .step.touch')].find((c) => c.querySelector('strong').textContent === 'Juice groove'); const face = () => card().querySelector('select[aria-label="Juice groove face"]'); card().click(); await wait(400); const before = { face: face().value, text: document.querySelector('.overlay.caption').innerText }; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(face(), 'bottom'); face().dispatchEvent(new Event('change', { bubbles: true })); await wait(700); return { before, after: { face: face().value, text: document.querySelector('.overlay.caption').innerText, warnings: document.querySelectorAll('.steps .step.touch .warning').length } }; })()`);
    if (r.before.face !== 'top' || !/in the top/.test(r.before.text)) throw new Error(JSON.stringify(r));
    if (r.after.face !== 'bottom' || !/With the board bottom face up, rout a juice groove in the bottom face/.test(r.after.text) || r.after.warnings) throw new Error(JSON.stringify(r));
  }],
  ['Export offers a PDF of the instructions as they are shown, and the board as a .board file to share, which Open brings back', async () => {
    const r = await probe('preset=brick', later(`[...document.querySelectorAll('.top button')].find((b) => b.textContent.startsWith('Export')).click()`,
      `({ items: [...document.querySelectorAll('.export-menu strong')].map((e) => e.textContent), note: document.querySelector('.export-menu button:last-child small').textContent, accept: document.querySelector('input[type=file]').accept })`));
    if (r.items.length !== 2 || !/^PDF of the instructions/.test(r.items[0]) || r.items[1] !== 'Export for sharing…' || !/\.board file/.test(r.note) || /json/i.test(r.note)) throw new Error(JSON.stringify(r));
    // Open offers every file, since a phone may not know what a .board file is and would grey it out; what is not a design is refused when read.
    if (r.accept !== '') throw new Error(JSON.stringify(r));
    const open = await probe('preset=brick', later(`[...document.querySelectorAll('.top button')].find((b) => b.textContent.startsWith('Open')).click()`,
      `[...document.querySelectorAll('.dropdown strong')].map((e) => e.textContent)`));
    if (!open.includes('Open a file…')) throw new Error(JSON.stringify(open));
  }],
  ['the illustrated sheet puts each step picture beside its instruction', async () => {
    const r = await probe('preset=brick&preview&pictures', `({ steps: [...document.querySelectorAll('.print-steps figure')].map((f) => ({ picture: !!f.querySelector('img')?.src.startsWith('data:image/png'), text: f.querySelector('figcaption').innerText })), plainList: !!document.querySelector('.print-sheet .cutlist ol') })`, ALL_PICTURES);
    const ok = r.steps.length === 15 && r.steps.every((s) => s.picture) && !r.plainList
      && /1\. Rip the strips/.test(r.steps[0].text) && /^Mill 7 Hard maple strips 2″ wide, /m.test(r.steps[0].text) && /2\. Glue up/.test(r.steps[1].text) && /^Glue them edge to edge/m.test(r.steps[1].text)
      && /5\. Cross cut/.test(r.steps[4].text) && /13 slices/.test(r.steps[4].text) && /11\. Corner detail/.test(r.steps[10].text) && /14\. Juice groove/.test(r.steps[13].text) && /15\. Sand and oil/.test(r.steps[14].text);
    if (!ok) throw new Error(JSON.stringify(r).slice(0, 700));
  }],
  ['the board wizard offers its sizes as a single-select list', async () => {
    const r = await probe('wizard', later(
      `const radios = () => [...document.querySelectorAll('.wizard-sizes [role=radio]')]; radios()[2].click()`,
      `({ count: radios().length, checked: radios().map((b) => b.getAttribute('aria-checked')) })`), WIZARD);
    if (r.count < 3 || r.checked.filter((c) => c === 'true').length !== 1 || r.checked[2] !== 'true') throw new Error(JSON.stringify(r));
  }],
  ['the board wizard has a second way in, from the wood I have: a row for each rough board, then the boards that wood can make, each drawn and saying how many it makes, its size and which rough board is resawn for it; picking one opens it with resawing and planing as the first steps of its recipe, numbered on the card of the first step, and its wood broken down in the cut list; asking then for a board longer than the wood shows what is short in place of the plan', async () => {
    const r = await probe('wizard=wood', `(async () => {
      const wait = async (ready) => { for (let i = 0; i < 400 && !ready(); i++) await new Promise((r) => setTimeout(r, 100)); };
      const start = [...document.querySelectorAll('.wizard-start [role=radio]')].map((b) => [b.querySelector('strong').textContent, b.getAttribute('aria-checked')]);
      document.querySelector('.wizard-add').click();
      await wait(() => document.querySelectorAll('.wizard-wood tbody tr').length === 2);
      const rows = document.querySelectorAll('.wizard-wood tbody tr').length;
      const woods = [...document.querySelectorAll('.wizard-wood tbody .species-select select')].map((s) => s.value);
      const asked = [...document.querySelectorAll('.wizard-wood .field > span')].map((e) => e.textContent);
      const crumbs = [...document.querySelectorAll('.crumbs li')].map((e) => e.textContent);
      const unnamed = [...document.querySelectorAll('.wizard-wood tbody input, .wizard-wood tbody select, .wizard-wood tbody button')].filter((e) => !e.getAttribute('aria-label')).length;
      const named = document.querySelector('.wizard-wood tbody tr:nth-child(2) td:nth-child(2) input').getAttribute('aria-label');
      document.querySelector('.modal footer button.primary').click();
      await wait(() => !!document.querySelector('.wizard-pick'));
      await wait(() => !/Working out/.test(document.querySelector('.modal p.note')?.textContent ?? ''));
      const cards = [...document.querySelectorAll('.wizard-from-wood button')].map((b) => ({ label: b.querySelector('strong').textContent, drawn: !!b.querySelector('img')?.src.startsWith('data:image/png'), says: [...b.querySelectorAll('small')].map((e) => e.textContent) }));
      const cannot = [...document.querySelectorAll('.wizard-cannot li')].map((e) => e.textContent);
      const card = [...document.querySelectorAll('.wizard-from-wood button')].find((b) => /is resawn into/.test(b.textContent));
      if (!card) return { none: 'no card says a board is resawn', cards, cannot };
      card.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await wait(() => !document.querySelector('.modal') && !!document.querySelector('.print-sheet .from-wood li'));
      const plan = () => [...document.querySelectorAll('.print-sheet .from-wood li')].map((e) => e.textContent);
      const opened = { open: !!document.querySelector('.modal'), title: document.title, sheet: document.querySelector('.print-sheet').textContent, plan: plan(), boards: [...document.querySelectorAll('.print-sheet .from-wood h4')].map((e) => e.textContent), number: document.querySelector('.step.first header em').textContent, next: document.querySelector('.step:not(.first) header em')?.textContent };
      const length = [...document.querySelectorAll('.card.target label.field')].find((f) => f.querySelector('span').textContent === 'Length').querySelector('input');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(length, '60');
      length.dispatchEvent(new Event('input', { bubbles: true }));
      length.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await wait(() => !!document.querySelector('.print-sheet .from-wood .warning'));
      return { start, rows, woods, asked, crumbs, unnamed, named, cards, cannot, ...opened, short: document.querySelector('.print-sheet .from-wood .warning')?.textContent, shortPlan: plan().length, shortLeft: /Left over/.test(document.querySelector('.print-sheet .from-wood').textContent) };
    })()`.replace(/\n\s*/g, ' '), WIZARD);
    if (r.none) throw new Error(JSON.stringify(r));
    const first = r.cards[0];
    const ok = r.start.map((s) => s.join(':')).join('|') === 'Start from a size:false|Start from the wood I have:true'
      && r.rows === 2 && r.woods.join() === 'maple,walnut' && r.crumbs.join('|') === '1. Wood|2. Boards' && r.unnamed === 0 && r.named === 'Thickness of board 2'
      && ['Grain on top', 'Board thickness', 'Largest board', 'Min strip thickness', 'Deepest cut of the saw'].every((q) => r.asked.includes(q))
      && first?.label === 'Stripes from your wood' && r.cards.every((c) => c.drawn && /^Makes (one board|[a-z]+ boards), /.test(c.says[0]) && !/Left over/.test(c.says[1]))
      && r.cards.some((c) => /^The 1 3\/4″ × 8″ × 48″ hard maple is ripped into two pieces, and each piece is resawn into two boards \S+″ thick\.$/.test(c.says[1]))
      && r.cards.every((c) => c.says.every((t) => t.length > 0))
      && r.cards.length >= 2 && r.cannot.length >= 1 && r.cannot.every((t) => /\. \S/.test(t))
      && !r.open && !r.sheet.includes('Buy list') && /^Hard maple and black walnut \S.* - Cutting Boards$/.test(r.title)
      && ['Rip the wood to resaw it', 'Resaw the wood', 'Plane the wood to thickness', 'piece of hard maple on edge into two boards', 'resawn hard maple boards flat on both faces, to '].every((t) => r.sheet.includes(t))
      && r.boards.length === 2 && r.plan.length >= 4 && /^Rip the board into two pieces/.test(r.plan[0]) && /^Resaw each piece on edge into two boards/.test(r.plan[1]) && r.plan.every((t) => /^(Rip|Resaw|Cross cut|From|Lay each)/.test(t)) && new Set(r.plan).size === r.plan.length
      && /^1–[3-5]$/.test(r.number) && Number(r.next) === Number(r.number.split('–')[1]) + 1
      && /^Check: as it stands this needs more wood than you listed\. \S/.test(r.short ?? '') && r.shortPlan === 0 && !r.shortLeft;
    if (!ok) throw new Error(JSON.stringify({ ...r, sheet: r.sheet.slice(-2500) }));
  }],
  ['the board wizard draws a picture for each design', async () => {
    const r = await probe('wizard=designs', `({ pictures: [...document.querySelectorAll('.wizard-examples img')].filter((i) => i.src.startsWith('data:image/png')).length })`, examples(4));
    if (r.pictures < 4) throw new Error(JSON.stringify(r));
  }],
  ['the board wizard has two pages, size then design: each design is offered once, easiest first under Beginner, Intermediate and Advanced, and no name or description says which grain', async () => {
    const r = await probe('wizard', later(
      `const first = { crumbs: [...document.querySelectorAll('.crumbs li')].map((e) => e.textContent), grains: document.querySelectorAll('.wizard-types').length }; document.querySelector('.modal footer button.primary').click()`,
      `({ first, levels: [...document.querySelectorAll('.wizard-level h3')].map((e) => e.textContent), labels: [...document.querySelectorAll('.wizard-examples strong')].map((e) => e.textContent), blurbs: [...document.querySelectorAll('.wizard-examples span')].map((e) => e.textContent), options: document.querySelectorAll('.modal select').length })`, 3500), WIZARD);
    const ok = r.first.crumbs.join('|') === '1. Size|2. Design' && r.first.grains === 0
      && r.labels.length === 12 && new Set(r.labels).size === 12 && r.blurbs.length === 12 && r.labels.includes('3D Board') && ![...r.labels, ...r.blurbs].some((t) => /(end|edge|long)[ -]grain/i.test(t))
      && r.labels.join('|') === 'Single wood|Stripes|Stripes in a border|Checkered squares|Chess board|Brick (running bond)|Grid|Bordered brick|Chevron|Double border|Basket weave|3D Board' && r.levels.join('|') === 'Beginner|Intermediate|Advanced' && r.options === 0;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['the wizard\'s designs are a list: a click picks one and leaves the wizard open, OK starts it, and the pictures show the board full face', async () => {
    const r = await probe('wizard=designs', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const card = (t) => [...document.querySelectorAll('.wizard-examples button')].find((b) => b.querySelector('strong').textContent === t); const ok = () => document.querySelector('.wizard-pick button.primary'); const before = { ok: ok().disabled, picked: document.querySelectorAll('.wizard-examples [aria-selected=true]').length, roles: [...new Set([...document.querySelectorAll('.wizard-examples button')].map((b) => b.getAttribute('role')))].join(), lists: document.querySelectorAll('.wizard-examples[role=listbox]').length }; const img = card('Basket weave').querySelector('img'); await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; const bg = [d[0], d[1], d[2]]; let x0 = c.width, x1 = 0, y0 = c.height, y1 = 0; for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) { const o = 4 * (y * c.width + x); if (Math.abs(d[o] - bg[0]) + Math.abs(d[o + 1] - bg[1]) + Math.abs(d[o + 2] - bg[2]) > 60) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } } card('Brick (running bond)').click(); await wait(300); const one = { wizard: !!document.querySelector('.modal'), picked: [...document.querySelectorAll('.wizard-examples [aria-selected=true] strong')].map((e) => e.textContent), ok: ok().disabled, said: document.querySelector('.wizard-pick .note').textContent }; card('Chevron').click(); await wait(300); const two = [...document.querySelectorAll('.wizard-examples [aria-selected=true] strong')].map((e) => e.textContent); ok().click(); await wait(900); return { before, one, two, face: { wide: x1 - x0, tall: y1 - y0 }, after: { wizard: !!document.querySelector('.modal'), name: document.title.replace(' - Cutting Boards', '') } }; })()`, examples(11));
    // Seen square on, the board's picture is as tall against its width as the board is wide against its length.
    const ok = r.before.ok && r.before.picked === 0 && r.before.roles === 'option' && r.before.lists === 3
      && r.one.wizard && r.one.picked.join() === 'Brick (running bond)' && !r.one.ok && r.one.said === 'Brick (running bond)' && r.two.join() === 'Chevron'
      && !r.after.wizard && /chevron$/.test(r.after.name) && r.face.tall / r.face.wide > 0.6 && r.face.tall / r.face.wide < 1.05;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['a chess board has a Squares tile between Starting wood and Dimensions: a Square size typed makes every square that size and the board eight of them, which Length and Width then say, and with the board held at its size it sets Length and Width, as a Length typed sets the Width and the square; Spread pieces is not shown on the finished board and is on the loose strips', async () => {
    const r = await probe('wizard=designs', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (test) => { for (let i = 0; i < 80 && !test(); i++) await wait(100); return !!test(); }; const chess = () => [...document.querySelectorAll('.wizard-examples button')].find((b) => b.querySelector('strong')?.textContent === 'Chess board'); await until(chess); chess().dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await until(() => !document.querySelector('.modal') && document.querySelector('.card.squares')); const input = (label) => [...document.querySelectorAll('.side label.field')].find((f) => f.querySelector('span')?.textContent === label).querySelector('input'); const type = async (el, text) => { el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, text); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); await wait(1200); }; const see = () => ({ spread: !!document.querySelector('.overlay.tools .slider input'), panel: document.querySelector('.step.first .note').textContent.trim(), square: input('Square size').value, length: input('Length').value, width: input('Width').value, note: document.querySelector('.card.target .row .note').textContent.trim(), most: document.querySelector('.card.squares p')?.textContent ?? '', broken: document.querySelectorAll('.step.broken').length }); const heads = [...document.querySelectorAll('.side .card h3')].slice(0, 4).map((h) => h.textContent).join('|'); const first = see(); document.querySelector('.overlay.stepper button[title="First stage"]').click(); await wait(900); const loose = document.querySelector('.overlay.tools .slider')?.textContent ?? ''; await type(input('Square size'), '2'); const two = see(); [...document.querySelectorAll('label.check')].find((l) => /Keep the board at this size/.test(l.textContent)).querySelector('input').click(); await wait(1200); await type(input('Square size'), '1 1/4'); const held = see(); await type(input('Length'), '12'); const typed = see(); return { heads, first, loose, two, held, typed }; })()`, WIZARD);
    const ok = r.heads === 'Target board|Starting wood|Squares|Dimensions'
      && r.first.square === '1 1/2' && /^End grain squares are as long as your wood is thick: 16\/4 makes squares up to /.test(r.first.most)
      && /^8 strips make a panel 16″ wide × \S.*″ long\. The length is the stock to cut the slices from/.test(r.two.panel) && r.two.square === '2' && r.two.length === '16' && r.two.width === '16' && /Finishes at 16″ × 16″ × /.test(r.two.note)
      && r.held.square === '1 1/4' && r.held.length === '10' && r.held.width === '10' && /Finishes at 10″ × 10″ × /.test(r.held.note)
      && r.typed.square === '1 1/2' && r.typed.width === '12' && /Finishes at 12″ × 12″ × /.test(r.typed.note)
      && r.first.spread === false && r.loose === 'Spread pieces'
      && ![r.first, r.two, r.held, r.typed].some((x) => x.broken);
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['Boards in the Target board tile and Extra slices under Dimensions make the first glue-up longer and add a step to pick the slices, and the board stays the size it was; Extra strips adds spare strips to the first instruction; Repeat pattern on a chess board is greyed out at 4; the cut list says the wood is for both boards; 12 boards and 24 extra slices, too long a glue-up, are warned of on the first step; another design picked keeps the plan, a recipe with no cross cut has Boards and Extra slices greyed out, and the 3D board all three', async () => {
    const r = await probe('wizard=designs', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (test) => { for (let i = 0; i < 80 && !test(); i++) await wait(100); return !!test(); }; const chess = () => [...document.querySelectorAll('.wizard-examples button')].find((b) => b.querySelector('strong')?.textContent === 'Chess board'); await until(chess); chess().dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await until(() => !document.querySelector('.modal') && document.querySelector('.card.squares')); const input = (label) => [...document.querySelectorAll('.side label.field')].find((f) => f.querySelector('span')?.textContent === label).querySelector('input'); const type = async (el, text) => { el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, text); el.dispatchEvent(new Event('input', { bubbles: true })); await wait(1200); }; const see = () => ({ panel: document.querySelector('.step.first .note').textContent.trim(), note: document.querySelector('.card.target .row .note').textContent.trim(), stages: [...document.querySelectorAll('.stepper i[title]')].map((e) => e.title.replace(/^\\d+\\. /, '')), broken: document.querySelectorAll('.step.broken').length }); const before = see(); const repeat = [input('Repeat pattern').disabled, input('Repeat pattern').value].join(); await type(input('Boards'), '2'); await type(input('Extra slices'), '1'); const after = see(); await type(input('Extra strips'), '2'); document.querySelector('.overlay.stepper button[title="First stage"]').click(); await wait(900); const ripped = document.querySelector('.overlay.caption').textContent; [...document.querySelectorAll('.stepper i[title]')].find((e) => /Pick the slices/.test(e.title)).click(); await wait(900); const info = document.querySelector('.overlay.info').innerText; [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Instructions').click(); await wait(900); const wood = document.querySelector('.side .cutlist .note.batch')?.textContent ?? ''; const spares = document.querySelector('.side .cutlist .note.spare-strips')?.textContent ?? ''; [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'Design').click(); await wait(600); await type(input('Boards'), '12'); await type(input('Extra slices'), '24'); const tooMany = [document.querySelector('.step.first .warning')?.textContent ?? '', see().stages.includes('Pick the slices')].join('|'); await type(input('Boards'), '2'); await type(input('Extra slices'), '1'); const pick = async (key) => { const sel = document.querySelector('select[aria-label="Design"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, key); sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(1500); return [input('Boards').disabled, input('Extra slices').disabled, input('Extra strips').disabled, input('Boards').value, input('Extra strips').value].join(); }; const kept = await pick('checkerboard'); const stripes = await pick('edge-grain-stripes'); const blocks = await pick('tumbling-blocks'); return { before, repeat, after, info, ripped, wood, spares, tooMany, kept, stripes, blocks }; })()`, WIZARD);
    const ok = !r.before.stages.includes('Pick the slices') && !/more slice/.test(r.before.panel)
      && r.after.stages.indexOf('Pick the slices') === r.after.stages.indexOf('Cross cut') + 1 && r.after.stages.length === r.before.stages.length + 1
      && /That is the Stock length, which is one board's, and 9 more slices: 2 boards and 1 extra\./.test(r.after.panel)
      && r.after.note === r.before.note && /Finishes at 12″ × 12″ × /.test(r.after.note) && !r.after.broken
      && r.repeat === 'true,4'
      && /8 loose slices/.test(r.info) && /Rip 2 more than the panel needs, 1 Black walnut and 1 Hard maple: pick the best 8 to use and keep the rest as spares\./.test(r.ripped)
      && r.wood === 'This is the wood for 2 boards: the strips of the first glue-up are no more in number but longer, long enough to cross cut 17 slices, 8 for each board and 1 to spare. Every piece made after the cross cut is counted 2 times.' && r.spares === 'The strips of the first glue-up include 2 more than the panel takes, to pick the best from.'
      && /^12 boards and 24 spare slices cannot be cut from one glue-up: .* These steps and this wood are for one board and no spares\. .*\|false$/.test(r.tooMany)
      && r.kept === 'false,false,false,2,2' && r.stripes === 'true,true,false,1,2' && r.blocks === 'true,true,true,1,0';
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['picking the chess board opens it like any other design: eight squares as wide as the board asked for, named for its woods', async () => {
    const r = await probe('wizard=designs', later(
      `const card = [...document.querySelectorAll('.wizard-examples button')].find((b) => b.querySelector('strong').textContent === 'Chess board'); const size = card.querySelector('small').textContent; card.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`,
      `({ size, wizard: !!document.querySelector('.modal'), name: document.title.replace(' - Cutting Boards', ''), info: document.querySelector('.overlay.info').innerText, broken: document.querySelectorAll('.step.broken').length })`, 800), examples(11));
    if (r.wizard || r.name !== 'Black walnut and hard maple chess board' || !/12″ × 12″/.test(r.size) || !/12″ × 12″/.test(r.info) || r.broken) throw new Error(JSON.stringify(r));
  }],
  ['picking the double border board opens it the same way, named for its three woods', async () => {
    const r = await probe('wizard=designs', later(
      `const card = [...document.querySelectorAll('.wizard-examples button')].find((b) => b.querySelector('strong').textContent === 'Double border'); const picture = !!card.querySelector('img')?.src.startsWith('data:image/png'); card.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`,
      `({ picture, wizard: !!document.querySelector('.modal'), name: document.title.replace(' - Cutting Boards', ''), broken: document.querySelectorAll('.step.broken').length })`, 800), examples(11));
    if (!r.picture || r.wizard || r.name !== 'Hard maple, black walnut and white oak double border' || r.broken) throw new Error(JSON.stringify(r));
  }],
  ['picking the 3D board opens tumbling blocks: a picture on its card, three boards to mill for its first step and a bevel rip for its second, the size asked for, and both grains on offer', async () => {
    const r = await probe('wizard=designs', later(
      `const card = [...document.querySelectorAll('.wizard-examples button')].find((b) => b.querySelector('strong').textContent === '3D Board'); const picture = !!card.querySelector('img')?.src.startsWith('data:image/png'); const size = card.querySelector('small').textContent; card.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`,
      `({ picture, size, wizard: !!document.querySelector('.modal'), name: document.title.replace(' - Cutting Boards', ''), first: document.querySelector('.step.first header strong').textContent, note: document.querySelector('.step.first .note').textContent, bevel: document.querySelector('.steps .step .note').textContent, woods: document.querySelectorAll('.step.first .strip-row select').length, on: document.querySelector('.grain-switch button.on')?.textContent, edge: [...document.querySelectorAll('.grain-switch button')].find((b) => b.textContent === 'Edge grain').disabled, steps: [...document.querySelectorAll('.steps .step:not(.touch) header strong')].map((t) => t.textContent), info: document.querySelector('.overlay.info').innerText, broken: document.querySelectorAll('.step.broken').length, warnings: document.querySelectorAll('.step .warning').length })`, 800), examples(11));
    const ok = r.picture && !r.wizard && r.name === 'Hard maple, black walnut and cherry 3D blocks' && r.first === 'Mill the boards' && /^Three boards, one of each wood: 1 1\/4″ thick, [0-9 \/]+″ wide and [0-9 \/]+″ long\.$/.test(r.note) && !/30°|diamond/.test(r.note) && /^Blade tilted 30°\. Each strip is a diamond in cross-section, about 1 7\/16″ on every side\./.test(r.bevel)
      && r.woods === 3 && r.on === 'End grain' && !r.edge && r.steps.join('|') === 'Bevel rip|Glue up|Glue up|Cross cut|Turn to end grain|Offset|Glue up|Trim|Make flat' && !r.broken && !r.warnings && /× 12″ ×/.test(r.size) && r.info.includes(r.size.replace('Finishes at ', '').split(' × ').slice(0, 2).join(' × '));
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['the grain switch turns the 3D board into its other recipe, made from flat strips cut and flipped twice: the same size and design, nothing smaller than a slice', async () => {
    const r = await probe('preset=tumbling-blocks', later(
      `const read = () => ({ on: document.querySelector('.grain-switch button.on')?.textContent, design: document.querySelector('select[aria-label="Design"]').value, steps: [...document.querySelectorAll('.steps .step:not(.touch) header strong')].map((t) => t.textContent), fields: [...document.querySelectorAll('.step.first .row span')].map((e) => e.textContent).filter(Boolean), note: document.querySelector('.step.first .note').textContent, size: document.querySelector('.card.target .note').textContent, name: document.title, broken: document.querySelectorAll('.step.broken').length, warnings: document.querySelectorAll('.step .warning').length }); const before = read(); [...document.querySelectorAll('.grain-switch button')].find((b) => b.textContent === 'Edge grain').click()`,
      `({ before, after: read() })`, 1500));
    const ok = r.before.on === 'End grain' && r.after.on === 'Edge grain' && r.after.design === 'tumbling-blocks' && r.after.name === r.before.name
      && r.after.steps.join('|') === 'Glue up|Make flat|Cross cut|Flip|Offset|Glue up|Make flat|Trim|Rip the panel|Flip|Glue up|Trim|Make flat' && r.after.fields.includes('Strip width') && !r.before.fields.includes('Strip width')
      && /Flat strips, ripped square, in the order left, top, right, top/.test(r.after.note) && r.after.size === r.before.size && /16″ × 12″ × 1 1\/2″/.test(r.after.size)
      && !r.after.broken && !r.after.warnings;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['Add the feet is off until ticked; ticked, it is the last step, with its sizes on its card, feet drawn under the board, and the board the same size', async () => {
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const card = () => [...document.querySelectorAll('.steps .step.touch')].find((c) => c.querySelector('strong').textContent === 'Add the feet'); const read = () => ({ dots: document.querySelectorAll('.overlay.stepper i').length, size: document.querySelector('.card.target .note').textContent, fields: [...card().querySelectorAll('.field > span:first-child, label > span:first-child')].map((e) => e.textContent), number: card().querySelector('em')?.textContent ?? '' }); const before = { ...read(), ticked: card().querySelector('input').checked }; card().querySelector('input').click(); await wait(900); card().querySelector('header > strong').click(); await wait(900); let below = 0; for (const node of window.boardScene.shown.nodes) { const p = node.mesh.geometry.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.01) below++; } return { before, after: { ...read(), heading: document.querySelector('.overlay.info strong').textContent, caption: document.querySelector('.overlay.caption').textContent, below, warnings: card().querySelectorAll('.warning').length } }; })()`);
    const ok = !r.before.ticked && !r.before.fields.length && !r.before.number
      && r.after.dots === r.before.dots + 1 && r.after.size === r.before.size && r.after.fields.join('|') === 'Diameter|Height|In from edges'
      && new RegExp('^' + r.after.dots + '\\. Add the feet$').test(r.after.heading) && r.after.number === String(r.after.dots)
      && /screw a foot inside each of the four corners, its centre 1″ in from both edges\. The feet are 13\/16″ across and 3\/8″ tall/.test(r.after.caption)
      && r.after.below > 0 && !r.after.warnings;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['New has Custom, which starts with the strips and their glue-up and nothing else; a checkerboard is then built from it by adding steps from the toolbar', async () => {
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const rb = (t) => [...document.querySelectorAll('.top .rb')].find((b) => b.textContent.startsWith(t)); rb('New').click(); await wait(200); const menu = [...document.querySelectorAll('.dropdown button strong')].map((e) => e.textContent); [...document.querySelectorAll('.dropdown button')].find((b) => b.querySelector('strong').textContent === 'Custom').click(); await wait(900); const cards = () => [...document.querySelectorAll('.steps .step:not(.touch) header strong')].map((e) => e.textContent); const start = { name: document.title.replace(' - Cutting Boards', ''), first: document.querySelector('.step.first header strong').textContent, cards: cards(), ticked: [...document.querySelectorAll('.steps .step.touch input[type=checkbox]')].filter((c) => c.checked).length, design: document.querySelector('select[aria-label="Design"]').selectedOptions[0].textContent, dots: document.querySelectorAll('.overlay.stepper i').length }; document.querySelector('.step.first .row button').click(); await wait(500); const strips = document.querySelectorAll('.step.first .strip-row').length; const sel = document.querySelectorAll('.step.first .strip-row select')[1]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, 'walnut'); sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(500); document.querySelector('.steps .step header').click(); await wait(400); for (const step of ['Make flat', 'Cross cut', 'Turn to end grain', 'Flip', 'Glue up', 'Make flat']) { rb('Add step').click(); await wait(200); [...document.querySelectorAll('.add-menu button')].find((b) => b.querySelector('strong').textContent === step).click(); await wait(700); } return { menu: menu.slice(0, 2), start, strips, built: { cards: cards(), heading: document.querySelector('.overlay.info strong').textContent, info: document.querySelector('.overlay.info').innerText, broken: document.querySelectorAll('.step.broken').length, errors: document.querySelectorAll('.step .error').length } }; })()`);
    const ok = r.menu.join('|') === 'Board wizard…|Custom' && r.start.name === 'Custom board' && r.start.first === 'Rip the strips' && r.start.cards.join('|') === 'Glue up'
      && r.start.ticked === 0 && r.start.design === 'Your own design' && r.start.dots === 2 && r.strips === 2
      && r.built.cards.join('|') === 'Glue up|Make flat|Cross cut|Turn to end grain|Flip|Glue up|Make flat' && /^8\. Make flat$/.test(r.built.heading) && !/loose/.test(r.built.info) && !r.built.broken && !r.built.errors;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['the 3D board can be built from Custom with nothing to say what it is: a rip with the blade tilted straight after step 1 makes that step three boards', async () => {
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const rb = (t) => [...document.querySelectorAll('.top .rb')].find((b) => b.textContent.startsWith(t)); const add = async (step) => { rb('Add step').click(); await wait(200); const b = [...document.querySelectorAll('.add-menu button')].find((x) => x.querySelector('strong').textContent === step); const ok = !b.disabled; b.click(); await wait(700); return ok; }; const cards = () => [...document.querySelectorAll('.steps .step:not(.touch) header strong')].map((e) => e.textContent); rb('New').click(); await wait(200); [...document.querySelectorAll('.dropdown button')].find((b) => b.querySelector('strong').textContent === 'Custom').click(); await wait(900); const options = document.querySelectorAll('select[aria-label="Made from"]').length; const before = document.querySelector('.step.first header strong').textContent; document.querySelector('.step.first header').click(); await wait(400); const added = [await add('Rip the panel')]; const tilt = [...document.querySelectorAll('.steps .step .field')].find((f) => f.querySelector('span')?.textContent === 'Blade tilt °').querySelector('input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(tilt, '30'); tilt.dispatchEvent(new Event('input', { bubbles: true })); await wait(800); const ripped = cards(); const first = document.querySelector('.step.first header strong').textContent; const woods = document.querySelectorAll('.step.first .strip-row select').length; [...document.querySelectorAll('.steps .step header')].find((h) => h.querySelector('strong').textContent === 'Glue up').click(); await wait(400); for (const step of ['Glue up', 'Cross cut', 'Turn to end grain', 'Offset', 'Glue up', 'Trim', 'Make flat']) added.push(await add(step)); const size = ['Length', 'Width', 'Desired thickness'].map((label) => [...document.querySelectorAll('.card.target label.field')].find((f) => f.querySelector('span').textContent === label).querySelector('input').value); return { options, before, first, woods, added, ripped, cards: cards(), heading: document.querySelector('.overlay.info strong').textContent, note: document.querySelector('.card.target .note').textContent, size, broken: document.querySelectorAll('.step.broken').length, errors: [...document.querySelectorAll('.step .error')].map((e) => e.textContent) }; })()`);
    const ok = r.options === 0 && r.before === 'Rip the strips' && r.first === 'Mill the boards' && r.woods === 3 && r.added.every(Boolean) && r.ripped.join('|') === 'Bevel rip|Glue up'
      && r.cards.join('|') === 'Bevel rip|Glue up|Glue up|Cross cut|Turn to end grain|Offset|Glue up|Trim|Make flat' && /^10\. Make flat$/.test(r.heading)
      && r.note === 'Finishes at ' + r.size[0] + '″ × ' + r.size[1] + '″ × ' + r.size[2] + '″.' && !r.broken && !r.errors.length;
    if (!ok) throw new Error(JSON.stringify(r));
  }],
  ['About, in the toolbar, says Joe designed and architected the app and set its standards, that Claude wrote its code, and its version from package.json; Escape closes it', async () => {
    const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version.replace(/^(\d+\.\d+)\.0$/, '$1');
    const r = await probe('preset=brick', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const before = document.querySelectorAll('.modal.about').length; [...document.querySelectorAll('.top .rb')].find((b) => b.textContent === 'About').click(); await wait(300); const box = document.querySelector('.modal.about'); const text = box.innerText; window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await wait(300); return { before, text, role: box.getAttribute('role'), after: document.querySelectorAll('.modal.about').length }; })()`);
    const ok = r.before === 0 && r.after === 0 && r.role === 'dialog' && r.text.includes('Designed by Joe Long.') && r.text.includes(`Version ${version}`)
      && r.text.includes('Joe designed and architected the app, and set and enforced its standards. Claude, an AI model made by Anthropic, wrote the code, the tests and the documentation to them, using Claude Code.')
      && r.text.includes('Check every measurement');
    if (!ok) throw new Error(JSON.stringify({ ...r, version }));
  }],
  ['the app icon files exist', async () => {
    const missing = ['assets/icon.ico', 'assets/icon.png', 'public/icon.png'].filter((f) => !existsSync(join(root, f)));
    if (missing.length) throw new Error(`missing: ${missing.join(', ')}`);
  }],
];

// Run the checks a few at a time and print the results in the order they are listed.
const results = new Array(checks.length);
let next = 0;
/** Take checks off the list until none are left, recording each one's failure message or null. */
async function worker() {
  while (next < checks.length) {
    const i = next++;
    try {
      await checks[i][1]();
      results[i] = null;
    } catch (e) {
      results[i] = String(e instanceof Error ? e.message : e);
    }
  }
}
// Start from empty test profiles, so nothing an interrupted run left behind can change a result.
cleanUp();

/**
 * What a run must leave exactly as it found it: the real designs folder (every file's name, size
 * and time) and the names of this app's folders in the temp directory.
 */
function footprint() {
  const designs = join(root, 'designs');
  const files = existsSync(designs)
    ? readdirSync(designs).sort().map((f) => { const s = statSync(join(designs, f)); return `${f} ${s.size} ${s.mtimeMs}`; })
    : [];
  const temp = readdirSync(tmpdir()).filter((n) => n.startsWith('cutting-boards')).sort();
  return JSON.stringify({ files, temp }, null, 1);
}
const before = footprint();
const started = Date.now();
await Promise.all(Array.from({ length: Math.min(6, Math.max(2, availableParallelism() - 2)) }, worker));

let failed = 0;
checks.forEach(([name], i) => {
  if (results[i] === null) console.log(`ok    ${name}`);
  else {
    failed++;
    console.log(`FAIL  ${name}\n      ${results[i].replace(/\n/g, '\n      ')}`);
  }
});
console.log(`${checks.length - failed} of ${checks.length} smoke checks passed in ${((Date.now() - started) / 1000).toFixed(1)} s`);
cleanUp();
// A run that changed the designs folder or left a folder behind has failed, whatever its checks said.
const after = footprint();
if (after !== before) {
  failed++;
  console.log(`FAIL  the run left things changed\n      before: ${before.replace(/\n/g, '\n      ')}\n      after: ${after.replace(/\n/g, '\n      ')}`);
} else console.log('ok    the designs folder and the temp folder are as they were before the run');
process.exit(failed ? 1 : 0);
