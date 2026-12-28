// Shared by the shop, the counter and the Shop Manager.
const LIVE_URL = 'https://script.google.com/macros/s/AKfycbwXqIuyySjPBLR9pF3NaycGf2vU2Edm3uMRbjTw7zqy0FmpoBr-yjtG9-dcV1wSjkWD/exec'; // The web app address from Apps Script. It ends in /exec
const API_URL = location.hostname === 'localhost' ? '/api' : LIVE_URL;
const $ = id => document.getElementById(id);
const naira = n => (n < 0 ? '-' : '') + '₦' + Math.abs(Math.round(Number(n || 0))).toLocaleString('en-NG');
const el = (tag, props = {}, ...kids) => {
  const { attrs, ...rest } = props, e = Object.assign(document.createElement(tag), rest);
  for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
  e.append(...kids.flat(9).filter(k => k !== null && k !== undefined && k !== '' && k !== false));
  return e;
};
const p = (textContent, className = '') => el('p', { textContent, className });
const h = (tag, textContent) => el(tag, { textContent, tabIndex: -1 });
const button = (textContent, onclick, className = 'main') => el('button', { type: 'button', textContent, onclick, className });
const link = (textContent, href, className = 'main') => el('a', { textContent, href, className, ...(/^https:/.test(href) ? { target: '_blank', rel: 'noopener' } : {}) });
const tell = (kind, title, text) => el('div', { className: 'tell ' + kind }, title && el('strong', { textContent: title }), text);
const field = (label, input, hint) => el('label', {}, label, hint && el('span', { className: 'small', textContent: hint }), Object.assign(input, { className: 'field' }));
const tick = (text, checked = false, extra = {}) => { const box = el('input', { type: 'checkbox', checked, ...extra }); return { box, row: el('label', { className: 'tick' }, box, el('span', { textContent: text })) }; };
const sum = (...rows) => el('dl', { className: 'sum' }, rows.filter(Boolean).map(([k, v, c]) => el('div', { className: c || '' }, el('dt', { textContent: k }), el('dd', { textContent: v }))));
const choose = (options, value) => { const s = el('select'); s.append(...options.map(o => Array.isArray(o) ? new Option(o[1], o[0]) : new Option(o, o))); if (value !== undefined) s.value = value; return s; };
const sayDay = (day, o) => new Date(day * 864e5).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
const longDay = day => sayDay(day, { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = day => sayDay(day, { weekday: 'short', day: 'numeric', month: 'short' });
const sayTime = m => (Math.floor(m / 60) % 12 || 12) + ':' + String(m % 60).padStart(2, '0') + (m < 720 ? ' AM' : ' PM');
const isoDay = day => new Date(day * 864e5).toISOString().slice(0, 10);
const dayFrom = iso => iso ? Date.parse(iso) / 864e5 : NaN;
const clock = ms => sayTime(Math.floor(ms / 60000 + 60) % 1440);
const today = () => Math.floor((Date.now() + 3600000) / 864e5); // Lagos is always one hour ahead of GMT
const plural = (n, word, many) => n + ' ' + (n === 1 ? word : many || word + 's');
const wa = (number, text) => 'https://wa.me/' + number + (text ? '?text=' + encodeURIComponent(text) : '');
let noteTimer;
function note(text) { clearTimeout(noteTimer); $('note').textContent = text; $('note').hidden = false; noteTimer = setTimeout(() => { $('note').hidden = true; }, 6000); }

/** who: {pin} for the Shop Manager, {staffPin} for the counter. */
async function ask(action, args, who) {
  let res;
  try {
    res = await fetch(API_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, args, ...who }) });
    res = await res.json();
  } catch (e) { throw Object.assign(new Error('No answer. Check your network and try again.'), { lost: true }); }
  if (!res.ok) throw Object.assign(new Error(res.error), { refresh: res.refresh, open: res.open });
  return res.result;
}
/** Runs a job from a button: shows that it is working, stops double taps, and shows any error beside it. */
async function working(btn, error, words, job) {
  const old = btn.textContent;
  error.textContent = ''; btn.disabled = true; btn.textContent = words;
  try { return await job(); } catch (e) { error.textContent = e.message; error.scrollIntoView({ block: 'nearest' }); if (e.refresh || e.open) return e; } finally { btn.disabled = false; btn.textContent = old; }
}
const errorLine = () => el('p', { className: 'err', attrs: { role: 'alert' } });
/** Makes a picture small enough to send on a weak network. Returns base64 JPEG. */
async function shrink(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch (e) { throw new Error('That file is not a picture. Send a screenshot or photo.'); }
  const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height)), c = el('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) }), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .75).split(',')[1];
}
const bankBox = (bank, amount) => bank ? el('div', {}, sum(['Bank', bank.bank], ['Account number', bank.number], ['Account name', bank.name], ['Amount', naira(amount), 'all']), button('Copy account number', async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText(bank.number); b.textContent = 'Copied'; } catch (x) { b.textContent = bank.number; } }, 'other')) : tell('warn', 'Message us for the bank details', 'They are not on this page yet.');

// SCENT FINDER START (the same rules as the Finder Score column on the Products tab; a test compares every scent)
/** want: {who, where, like, love: a scent, hate: a note, size, most}. Empty or 'Any' means it does not matter. 0 means do not suggest it. */
function scoreOf(s, want) {
  const z = s.sizes.find(x => x.size === want.size), love = want.love;
  if (s.show === false || !z || !(z.price > 0) || !(z.left > 0) || (want.most > 0 && z.price > want.most)) return 0;
  if (want.who && want.who !== 'Anyone' && s.who !== 'Anyone' && s.who !== want.who) return 0;
  if ((want.hate && s.notes.includes(want.hate)) || (love && love.id === s.id)) return 0;
  return 1 + (s.family === want.like ? 4 : 0) + (s.second === want.like ? 2 : 0) + (s.good.includes(want.where) ? 3 : 0) + (love ? (s.family === love.family ? 2 : 0) + (s.second === love.family ? 1 : 0) + 2 * s.notes.filter(n => love.notes.includes(n)).length : 0);
}
/** Best first. When two are equal, the one higher in the Sheet comes first. */
function findScents(scents, want, count) {
  return scents.map((scent, at) => ({ scent, at, score: scoreOf(scent, want), price: (scent.sizes.find(x => x.size === want.size) || {}).price })).filter(x => x.score > 0).sort((a, b) => b.score - a.score || a.at - b.at).slice(0, count);
}
// SCENT FINDER END
/** One plain sentence on why it fits. */
function whyFits(s, want) {
  const shared = want.love ? s.notes.filter(n => want.love.notes.includes(n)) : [], out = [];
  if (s.family === want.like || s.second === want.like) out.push(want.like + ', as you asked');
  if (s.good.includes(want.where)) out.push('good for ' + want.where.toLowerCase());
  if (shared.length) out.push('shares ' + shared.join(' and ').toLowerCase() + ' with ' + want.love.name);
  const t = out.join(', ') || (want.most ? 'Fits your budget' : 'Here now, and easy to try'); return t[0].toUpperCase() + t.slice(1) + '.';
}
const FAMILIES = ['Fresh', 'Fruity', 'Sweet', 'Floral', 'Spicy', 'Woody', 'Oud and Amber'], OCCASIONS = ['Everyday', 'Office', 'Date Night', 'Owambe', 'Gym'], FULL = 'Full Bottle';
const JUICE = { Fresh: '#8FD0CF', Fruity: '#F08A6B', Sweet: '#E3A45B', Floral: '#EFA3B8', Spicy: '#C4512D', Woody: '#9A8A4F', 'Oud and Amber': '#B5651D' };
const dot = family => { const i = el('i', { className: 'dot' }); i.style.background = JUICE[family] || '#9BB0AD'; return i; };
const sizeName = (size, ml) => size === FULL ? 'Full bottle' + (ml ? ', ' + ml + 'ml' : '') : size + ' decant';

// ---- drawings, shown until a scent has real photos. The shape follows the group and the colour follows the family.
const GLASS = {
  Designer: ['M52 74h96q8 0 8 8v132q0 8-8 8H52q-8 0-8-8V82q0-8 8-8z', '<path class="cap" d="M78 22h44v36H78zM88 58h24v16H88z"/>', 132],
  Niche: ['M82 70h36q42 14 42 72 0 80-60 80T40 142q0-58 42-72z', '<path class="cap" d="M76 20h48v34H76zM86 54h28v16H86z"/>', 128],
  Arabian: ['M100 66l54 40v82l-30 34H76l-30-34v-82z', '<path class="cap" d="M100 8q22 18 22 32 0 12-12 14v12H90V54q-12-2-12-14 0-14 22-32z"/>', 128],
  'Body Mist': ['M66 68h68q6 0 6 6v142q0 6-6 6H66q-6 0-6-6V74q0-6 6-6z', '<path class="cap" d="M74 26h52v34H74zM84 60h32v8H84z"/>', 118],
};
const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
let flasks = 0;
function flask(s, plain) {
  const [shape, cap, top] = GLASS[s.group] || GLASS.Designer, id = 'fl' + (++flasks), box = el('div', { className: 'flask', attrs: plain ? { 'aria-hidden': 'true' } : { role: 'img', 'aria-label': 'Drawing of a ' + s.name + ' bottle' } });
  const words = (s.name.toLowerCase().startsWith((s.brand || '\0').toLowerCase()) ? s.name.slice(s.brand.length).trim() || s.name : s.name).split(/\s+/), rowsOfText = [''];
  words.forEach(w => { const at = rowsOfText.length - 1; if ((rowsOfText[at] + ' ' + w).trim().length > 11 && rowsOfText[at]) rowsOfText.push(w); else rowsOfText[at] = (rowsOfText[at] + ' ' + w).trim(); });
  const text = rowsOfText.slice(0, 3);
  box.innerHTML = '<svg viewBox="0 0 200 230" aria-hidden="true"><clipPath id="' + id + '"><path d="' + shape + '"/></clipPath>' + cap + '<path class="g" d="' + shape + '"/><path clip-path="url(#' + id + ')" fill="' + (JUICE[s.family] || '#9BB0AD') + '" opacity=".85" d="M0 ' + (top - 24) + 'q50-7 100 0t100 0v150H0z"/><path fill="none" stroke="#10302D" stroke-width="2" d="' + shape + '"/><path class="lab" d="M60 134h80v56H60z"/>' + text.map((t, n) => '<text x="100" y="' + (166 + (n - (text.length - 1) / 2) * 15) + '"' + (t.length > 12 ? ' textLength="74" lengthAdjust="spacingAndGlyphs"' : '') + '>' + esc(t) + '</text>').join('') + '</svg>';
  return box;
}
function picture(s, plain) { const url = s.photo || (s.photos || [])[0]; return url ? el('img', { className: 'shot', src: url, alt: plain ? '' : s.name, loading: 'lazy', onerror() { this.replaceWith(flask(s, plain)); } }) : flask(s, plain); }
/** What each size looks like next to the others. */
const VESSEL = { '2ml': '<path d="M17 26h6v8h-6zM15 34h10v26H15z"/>', '5ml': '<path d="M16 14h8v12h-8zM14 26h12v34H14z"/>', '10ml': '<path d="M15 4h10v16H15zM12 20h16v40H12z"/>', 'Full Bottle': '<path d="M14 6h12v12H14zM4 18h32v42H4z"/>' };
const vessel = size => { const s = el('span', { attrs: { 'aria-hidden': 'true' } }); s.innerHTML = '<svg width="34" height="54" viewBox="0 0 40 64" fill="currentColor">' + (VESSEL[size] || '') + '</svg>'; return s; };
