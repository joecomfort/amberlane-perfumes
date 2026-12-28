// Shared by the counter and the Shop Manager. Each page sets access ({staffPin} or {pin}) and has its own draw().
let access = null, D = null;
const add = (list, f) => list.reduce((t, x) => t + f(x), 0), firstName = n => String(n).split(' ')[0];
const newKey = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
const rows = (list, none) => list.length ? el('ul', { className: 'rows' }, list.map(x => el('li', {}, x))) : p(none, 'none');
const section = (title, ...kids) => el('section', {}, h('h2', title), ...kids);
const chip = (text, kind = '') => el('span', { className: 'chip ' + kind, textContent: text });
const input = (type, value = '', x = {}) => el('input', { type, value: value ?? '', ...x }), number = (value, x) => input('number', value || '', { inputMode: 'decimal', min: 0, ...x }), n = i => Number(i.value || 0);
const item = (title, lines, right, onclick) => el(onclick ? 'button' : 'div', { className: 'item', ...(onclick ? { type: 'button', onclick } : {}) }, el('div', {}, el('strong', { textContent: title }), lines.filter(Boolean).map(t => typeof t === 'string' ? el('span', { textContent: t }) : t)), right ?? '');
const tabsRow = (list, now, pick) => el('div', { className: 'sub', attrs: { role: 'group', 'aria-label': 'Show' } }, list.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return el('button', { type: 'button', textContent: t, onclick: () => pick(v), attrs: { 'aria-pressed': v === now } }); }));
/** Keeps a PIN on this phone until the shop day is over. */
const pinBox = (name, hours) => ({ get() { try { const x = JSON.parse(localStorage.getItem(name)); return x && Date.now() - x.at < hours * 36e5 ? x.pin : ''; } catch (e) { return ''; } }, set(v) { try { v ? localStorage.setItem(name, JSON.stringify({ pin: v, at: Date.now() })) : localStorage.removeItem(name); } catch (e) { /* private browsing */ } } });

/** Sends one change, then shows the fresh data. If a new bottle must be opened first, it asks and then goes on. */
async function run(btn, error, action, args) {
  const r = await working(btn, error, 'Saving…', () => ask(action, [args], access));
  if (r?.open) { error.textContent = ''; return await openPrompt(r.open) ? run(btn, error, action, args) : null; }
  if (!r || !r.data) return null;
  D = r.data; if (typeof changed === 'function') changed(); draw(); return r.done;
}
/** "Open a new bottle first." Gives true once a bottle has been opened. */
function openPrompt(o) {
  return new Promise(yes => {
    const keepOld = tick('Keep using the old bottle too'), error = errorLine(), go = button('I have opened a new bottle', async () => { const r = await working(go, error, 'Saving…', () => ask('openBottle', [{ id: o.id, old: keepOld.box.checked ? 'keep' : '', key: newKey() }], access)); if (!r?.data) return; D = r.data; $('dlg').removeEventListener('close', stop); draw(); yes(true); }), stop = () => yes(false);
    sheet('Open a new bottle', p(o.name, 'lead'), p(o.left > 0 ? 'The open one has only ' + o.left + 'ml left, which is not enough. What is left will be written off.' : 'No bottle of this scent is open.'), o.left > 0 && keepOld.row, go, error);
    $('dlg').addEventListener('close', stop, { once: true });
  });
}

// ---- pop-up sheet
function sheet(title, ...kids) {
  const d = $('dlg');
  d.firstElementChild.replaceChildren(el('header', {}, Object.assign(h('h2', title), { id: 'dlgt' }), button('Close', () => d.close(), 'plain')), ...kids.flat(9).filter(Boolean));
  if (!d.open) d.showModal(); d.scrollTop = 0;
}
const close = () => $('dlg').close();
$('dlg').onclick = e => { if (e.target === $('dlg')) close(); };
const finish = done => { close(); note(done.text); };
/** A form in the pop-up. save returns the arguments, then after(done) runs. */
function form(title, kids, label, action, save, after = finish) {
  const error = errorLine(), go = el('button', { className: 'main', textContent: label }), key = newKey();
  sheet(title, el('form', { noValidate: true, onsubmit: async e => { e.preventDefault(); let args; error.textContent = ''; go.disabled = true; try { args = await save(); } catch (x) { error.textContent = x.message; go.disabled = false; return; } const done = await run(go, error, action, { ...args, key }); if (done) after(done); } }, kids, error, go));
}
/** For actions that are hard to take back: the second tap does it. */
function sure(label, again, action, args, after = finish, kind = 'other risk') {
  const key = newKey(), error = errorLine(), b = button(label, async () => { if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = again; return; } const done = await run(b, error, action, { ...args, key }); if (done) after(done); }, kind);
  return el('div', {}, b, error);
}
function quick(label, action, args, after = d => note(d.text), kind = 'main') { const key = newKey(), error = errorLine(), b = button(label, async () => { const done = await run(b, error, action, { ...args, key }); if (done) after(done); }, kind); return el('div', {}, b, error); }

const LOSSES = [['Spilled', 'It spilled'], ['Shop Tester', 'I filled the shop tester'], ['Free Sample', 'Free sample for a customer'], ['Other', 'Something else']];
function lossForm(b, reason, ml, after) { const why = choose(reason === 'Missing' ? [['Missing', 'It is missing'], ...LOSSES] : LOSSES, reason), q = number(ml, { step: .5 }), t = input('text', '', { maxLength: 80 }); form('Record lost perfume', [p(b.name + ' has ' + b.left + 'ml left.'), field('What happened?', why), field('How many ml?', q), field('Note (optional)', t)], 'Save', 'loseMl', () => ({ bottle: b.id, reason: why.value, ml: n(q), note: t.value }), after); }
