// ─── Panoul Motif ─────────────────────────────────────────
// Tot ce se întâmplă în Motif, pe telefon: sesizările clienților (reclamații,
// sugestii, altceva) cu răspuns pe mail și trimise la Claude, tichetele,
// planul, rapoartele AI, traficul site-ului, abonamentele și conturile,
// versiunea aplicației și starea serverului.
//
// Totul trece prin funcția `admin` din Supabase, care verifică întâi că omul
// logat e Rares. Aici nu stă nicio cheie în afară de cea publică (aceeași ca
// pe cnc.motif.ro) și nicio dată: pagina e publică, pe GitHub Pages.
// Rapoartele le scrie Claude pe Mac, prin Veghe, pe abonament: fără cheie API.
//
// Pornit din admin/admin.js din repo-ul Motif (adminul de pe cnc.motif.ro/admin/).

const SUPABASE_URL = 'https://qpirmqethyhgoeppyrcr.supabase.co';
const SUPABASE_KEY = 'sb_publishable_dq34uQzLqY153U-MNGJnWA_xB79c7JR';
const SITE = 'https://cnc.motif.ro';
const DAY = 86400000;

// Pentru probe pe calculator: o pagină de test poate pune aici date de
// mână (window.motifPanouDemo = { email, api(action, payload) }).
const DEMO = window.motifPanouDemo || null;
const sb = DEMO ? null : window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storageKey: 'motif-panou-auth' },
});

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TABS = {
  acasa: { title: 'Acasă', render: renderHome },
  sesizari: { title: 'Sesizări', render: renderFeedback },
  tichete: { title: 'Tichete', render: renderTickets },
  plan: { title: 'Plan', render: renderPlan },
  rapoarte: { title: 'Rapoarte', render: renderReports },
  trafic: { title: 'Trafic', render: renderTraffic },
  clienti: { title: 'Clienți', render: renderClients },
  aplicatia: { title: 'Aplicația', render: renderApp },
  mai: { title: 'Mai mult', render: renderMore },
};
// Filele care pe telefon stau în „Mai mult”.
const EXTRA = new Set(['rapoarte', 'trafic', 'clienti', 'aplicatia']);

// Ce se deschide peste listă: #sesizari/<id>, #rapoarte/<id>, #tichete/<id>, #plan/<id>.
const SHEETS = {
  sesizari: { back: 'Sesizări', render: renderFeedbackSheet },
  rapoarte: { back: 'Rapoarte', render: renderReportSheet },
  tichete: { back: 'Tichete', render: renderTicketSheet },
  plan: { back: 'Plan', render: renderPlanSheet },
};

const state = {
  tab: 'acasa',
  fbState: 'open',
  fbKind: 'all',
  tkState: 'open',
  repDays: 30,
  days: 30,
  clients: 'subs',
  loadedAt: 0,
  sheet: null,      // { tab, id }
  prefill: null,    // un tichet nou, pornit dintr-o sesizare sau dintr-un raport
  health: null,
  email: '',
};

// ─── Server ───────────────────────────────────────────────

async function session() {
  if (DEMO) return { access_token: 'demo', user: { email: DEMO.email } };
  const { data } = await sb.auth.getSession();
  return data.session;
}

async function api(action, payload = {}) {
  if (DEMO) return DEMO.api(action, payload);
  const s = await session();
  if (!s) { showLogin(); throw new Error('Intră din nou în cont.'); }
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${s.access_token}` },
      body: JSON.stringify({ action, ...payload }),
    });
  } catch (e) {
    throw new Error('Nu am legătură cu serverul. Verifică internetul.');
  }
  const out = await res.json().catch(() => ({}));
  if (res.status === 401) { showLogin(); throw new Error(out.error || 'Intră din nou în cont.'); }
  if (res.status === 403) { showLogin(out.error || 'Contul ăsta nu e de admin.'); throw new Error(out.error); }
  if (!res.ok) throw new Error(out.error || `Eroare ${res.status}`);
  return out;
}

// ─── Formatare ────────────────────────────────────────────

const nf = new Intl.NumberFormat('ro-RO');
const num = (n) => nf.format(Math.round(n ?? 0));
const lei = (n) => `${num(n)} lei`;
// 1 bug, 2 buguri, 20 de buguri — cum se spune în română.
const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : (n % 100 >= 20 || n % 100 === 0) && n !== 0 ? `de ${many}` : many}`;
const dateFmt = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Bucharest' });
const dayFmt = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short', timeZone: 'Europe/Bucharest' });
const timeFmt = new Intl.DateTimeFormat('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest' });
const keyFmt = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Europe/Bucharest' });
const dayKey = (d) => keyFmt.format(d);
// Ultimele n zile din calendar (după ora României), cea de azi la final.
// Merge pe date, nu pe ore, ca trecerea la ora de iarnă să nu dubleze o zi.
function lastDays(n) {
  const base = new Date(`${dayKey(new Date())}T12:00:00Z`);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() - (n - 1 - i));
    return d.toISOString().slice(0, 10);
  });
}
const fullDate = (iso) => iso ? `${dateFmt.format(new Date(iso))}, ${timeFmt.format(new Date(iso))}` : '—';
const shortDate = (iso) => iso ? dateFmt.format(new Date(iso)) : '—';

function when(iso) {
  if (!iso) return '—';
  const t = Date.parse(iso);
  const diff = Date.now() - t;
  if (diff < 60000) return 'acum';
  if (diff < 3600000) return `acum ${Math.floor(diff / 60000)} min`;
  if (dayKey(new Date(t)) === dayKey(new Date())) return `azi, ${timeFmt.format(t)}`;
  if (dayKey(new Date(t)) === lastDays(2)[0]) return `ieri, ${timeFmt.format(t)}`;
  if (diff < 300 * DAY) return dayFmt.format(t);
  return shortDate(iso);
}

function delta(cur, prev) {
  if (!prev) return cur ? 'nou în perioada asta' : 'față de înainte: —';
  const p = Math.round(((cur - prev) / prev) * 100);
  return `${p > 0 ? '+' : ''}${p}% față de înainte`;
}

const PAGE_NAMES = {
  '/': 'Acasă', '/app.html': 'Aplicația', '/app': 'Aplicația', '/account.html': 'Cont și abonament',
  '/ghid.html': 'Ghid de utilizare', '/suport.html': 'Suport', '/download.html': 'Descarcă', '/desktop': 'Aplicația desktop',
};
const pageName = (p) => PAGE_NAMES[p] ? `${PAGE_NAMES[p]} <span class="ad-muted">${esc(p)}</span>` : esc(p || '—');
const DEVICES = { phone: 'Telefon', tablet: 'Tabletă', desktop: 'Calculator', '?': 'Necunoscut' };
let regionNames = null;
try { regionNames = new Intl.DisplayNames(['ro'], { type: 'region' }); } catch (e) {}
const countryName = (c) => c && c !== '?' ? (regionNames?.of(c) || c) : 'Necunoscută';
const sourceName = (s) => s === '(direct)' ? 'Direct (fără link)' : s;

const SUB_STATUS = {
  active: ['activ', 'ok'], trialing: ['în probă', 'wait'], past_due: ['restant', 'bad'], unpaid: ['neplătit', 'bad'],
  canceled: ['anulat', 'plain'], incomplete: ['neterminat', 'plain'], incomplete_expired: ['expirat', 'plain'],
  inactive: ['inactiv', 'plain'], paused: ['pe pauză', 'plain'],
};
const TASK_STATUS = {
  queued: ['așteaptă Mac-ul', 'wait'], sent: ['în coada Veghe', 'wait'], running: ['lucrează', 'wait'],
  done: ['gata', 'ok'], failed: ['a eșuat', 'bad'], canceled: ['oprită', 'plain'], cancel_requested: ['se oprește', 'plain'],
};
const ACTIVE_TASK = ['queued', 'sent', 'running', 'cancel_requested'];
// Tipurile de sesizări: bug, idea, other (în bază) → cum le spune Rares.
const KINDS = { bug: ['Reclamație', 'bug'], idea: ['Sugestie', 'idea'], other: ['Altceva', 'other'] };
const TICKET_STATUS = { new: ['nou', 'plain'], doing: ['în lucru', 'wait'], done: ['gata', 'ok'] };
const PRIORITY = { high: ['prioritate mare', 'high'], normal: ['prioritate normală', 'plain'], low: ['prioritate mică', 'plain'] };
const tag = ([label, cls]) => `<span class="ad-tag ${cls}">${esc(label)}</span>`;
const subTag = (s) => tag(SUB_STATUS[s] || [s || '—', 'plain']);
const taskTag = (s) => tag(TASK_STATUS[s] || [s, 'plain']);
const kindTag = (k) => tag(KINDS[k] || [k, 'plain']);
const kindWord = (k) => (KINDS[k]?.[0] || k).toLowerCase();
const ticketTags = (t) => `${tag(TICKET_STATUS[t.status] || [t.status, 'plain'])}${t.priority !== 'normal' ? tag(PRIORITY[t.priority] || [t.priority, 'plain']) : ''}`;
const PLAN = { basic: 'Basic', pro: 'Pro' };
const BILLING = { monthly: 'lunar', annual: 'anual', onetime: 'o dată' };

function browserName(ua = '') {
  const os = /iphone|ipad/i.test(ua) ? 'iOS' : /android/i.test(ua) ? 'Android' : /mac os/i.test(ua) ? 'macOS'
    : /windows/i.test(ua) ? 'Windows' : /linux/i.test(ua) ? 'Linux' : '';
  const br = /electron/i.test(ua) ? 'aplicația desktop' : /edg\//i.test(ua) ? 'Edge' : /chrome|crios/i.test(ua) ? 'Chrome'
    : /firefox|fxios/i.test(ua) ? 'Firefox' : /safari/i.test(ua) ? 'Safari' : '';
  return [br, os].filter(Boolean).join(' pe ') || ua.slice(0, 60);
}

// ─── Bucăți de interfață ──────────────────────────────────

function toast(text, bad) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.toggle('is-bad', !!bad);
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, bad ? 6000 : 2800);
}

const section = (title, extra = '') => `<div class="ad-section"><h2>${esc(title)}</h2>${extra}</div>`;
const kpi = ({ k, v, s = '', unit = '', alert = false, go = '' }) => `
  <${go ? `button type="button" data-go="${go}"` : 'div'} class="ad-kpi${alert ? ' is-alert' : ''}">
    <div class="k">${esc(k)}</div>
    <div class="v">${v}${unit ? `<small>${esc(unit)}</small>` : ''}</div>
    ${s ? `<div class="s">${esc(s)}</div>` : ''}
  </${go ? 'button' : 'div'}>`;
const seg = (name, options, current) => `
  <div class="ad-seg" role="tablist" data-seg="${name}">
    ${options.map(([v, label]) => `<button type="button" role="tab" data-v="${esc(v)}" class="${String(v) === String(current) ? 'is-on' : ''}" aria-selected="${String(v) === String(current)}">${esc(label)}</button>`).join('')}
  </div>`;
const skeleton = (n = 3) => Array.from({ length: n }, () => '<div class="ad-skeleton"></div>').join('');
const errorBox = (e) => `<div class="ad-error">${esc(e.message || e)}</div>`;
// Primul rând dintr-un text lung, pentru titluri.
const firstLine = (t, n = 90) => String(t ?? '').trim().split('\n')[0].slice(0, n);

// Un buton care lucrează: se rotește și nu se poate apăsa de două ori.
async function busy(btn, fn) {
  if (btn.classList.contains('is-busy')) return;
  btn.classList.add('is-busy');
  try { await fn(); } catch (e) { toast(e.message, true); } finally { btn.classList.remove('is-busy'); }
}

// Un rând cu nume, cifră și o bară subțire cât partea lui din cel mai mare.
function rows(items, { name, value, sub, max }) {
  if (!items.length) return '<p class="ad-muted ad-small">Nimic încă.</p>';
  const top = max ?? Math.max(1, ...items.map(value));
  return `<ul class="ad-rows">${items.map(it => `
    <li>
      <div class="ad-row"><span class="name">${name(it)}</span><span class="num">${num(value(it))}</span></div>
      ${sub ? `<div class="ad-row-sub">${sub(it)}</div>` : ''}
      <div class="ad-meter"><i style="width:${Math.max(1, (value(it) / top) * 100).toFixed(1)}%"></i></div>
    </li>`).join('')}</ul>`;
}

// Graficul cu bare: o singură serie (vizitatori), în culoarea lemnului, cu
// valoarea la atingere. Se desenează la lățimea reală a cutiei.
const charts = new Set();   // graficele de pe ecran, de redesenat când se schimbă lățimea

function drawBars(box, points) {
  for (const c of charts) if (c.box === box || !c.box.isConnected) charts.delete(c);
  charts.add({ box, points });
  const W = Math.max(240, box.clientWidth), H = 150;
  const padL = 30, padB = 20, padT = 10, base = H - padB;
  const maxV = Math.max(...points.map(p => p.value), 0);
  const step = maxV <= 4 ? 1 : Math.pow(10, Math.floor(Math.log10(maxV / 2)));
  const top = Math.max(2, Math.ceil(maxV / 2 / step) * step * 2);
  const y = (v) => base - (v / top) * (base - padT);
  const slot = (W - padL) / points.length;
  const bw = Math.max(2, Math.min(24, slot - 2));
  const ticks = [0, top / 2, top];
  const labelIdx = new Set([0, Math.floor((points.length - 1) / 2), points.length - 1]);

  const bars = points.map((p, i) => {
    const x = padL + i * slot + (slot - bw) / 2;
    const yt = y(p.value), h = base - yt;
    if (h <= 0) return '';
    const r = Math.min(4, bw / 2, h);
    return `<path class="bar" data-i="${i}" d="M${x},${base}V${yt + r}Q${x},${yt} ${x + r},${yt}H${x + bw - r}Q${x + bw},${yt} ${x + bw},${yt + r}V${base}Z"/>`;
  }).join('');
  const hits = points.map((p, i) =>
    `<rect class="hit" data-i="${i}" x="${padL + i * slot}" y="${padT}" width="${slot}" height="${base - padT + padB}"/>`).join('');

  box.innerHTML = `
    <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Vizitatori pe zi">
      ${ticks.map(t => `<line class="grid" x1="${padL}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/>
        <text class="tick" x="${padL - 6}" y="${y(t) + 3.5}" text-anchor="end">${num(t)}</text>`).join('')}
      ${bars}
      ${points.map((p, i) => labelIdx.has(i) ? `<text class="tick" x="${padL + i * slot + slot / 2}" y="${H - 4}" text-anchor="${i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}">${esc(p.tick)}</text>` : '').join('')}
      ${hits}
    </svg>
    <div class="ad-tip" hidden></div>`;

  const tip = $('.ad-tip', box);
  const show = (i) => {
    const p = points[i];
    $$('.bar', box).forEach(b => b.classList.toggle('is-on', +b.dataset.i === i));
    tip.innerHTML = p.tip;
    tip.hidden = false;
    const x = padL + i * slot + slot / 2;
    tip.style.left = `${Math.min(W - 70, Math.max(70, x))}px`;
    tip.style.top = `${Math.max(16, y(p.value)) - 6}px`;
  };
  $$('.hit', box).forEach(r => {
    r.addEventListener('pointerenter', () => show(+r.dataset.i));
    r.addEventListener('click', () => show(+r.dataset.i));
  });
  box.addEventListener('pointerleave', () => {
    tip.hidden = true;
    $$('.bar', box).forEach(b => b.classList.remove('is-on'));
  });
}

// Zilele fără vizite lipsesc din raport; aici se pun cu zero. Pe 90 de zile
// barele se adună pe săptămâni, pe un an pe luni, ca să rămână lizibile.
function seriesFor(days, report) {
  const byDay = new Map((report.days || []).map(d => [d.zi, d]));
  const keys = lastDays(days);
  const groupOf = days <= 30 ? (k) => k
    : days <= 90 ? (k) => { const d = new Date(`${k}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); }
    : (k) => k.slice(0, 7);
  const groups = new Map();
  for (const k of keys) {
    const g = groupOf(k);
    const d = byDay.get(k) || { visitors: 0, views: 0 };
    const cur = groups.get(g) || { visitors: 0, views: 0, from: k };
    cur.visitors += d.visitors; cur.views += d.views;
    groups.set(g, cur);
  }
  const monthFmt = new Intl.DateTimeFormat('ro-RO', { month: 'short', year: '2-digit', timeZone: 'UTC' });
  return [...groups.entries()].map(([g, v]) => {
    const label = days <= 30 ? dayFmt.format(new Date(`${g}T12:00:00Z`))
      : days <= 90 ? `săpt. ${dayFmt.format(new Date(`${g}T12:00:00Z`))}`
      : monthFmt.format(new Date(`${g}-15T12:00:00Z`));
    return {
      value: v.visitors,
      tick: label,
      tip: `<b>${esc(label)}</b><br>${num(v.visitors)} vizitatori · ${num(v.views)} pagini`,
    };
  });
}

// ─── Acasă ────────────────────────────────────────────────

async function renderHome(view) {
  view.innerHTML = skeleton(4);
  const o = await api('overview');
  setBadges(o);
  const f = o.feedback, t = o.traffic, s = o.subscriptions, u = o.users, tk = o.tickets;

  const todayKey = dayKey(new Date());
  const days = t?.days || [];
  const today = days.find(d => d.zi === todayKey)?.visitors ?? 0;
  const last7 = new Set(lastDays(7));
  const week = days.filter(d => last7.has(d.zi)).reduce((a, d) => a + d.visitors, 0);
  const problems = (o.health?.checks || []).filter(c => c.ok === false);
  const openFb = f ? f.bugs + f.ideas + (f.others || 0) : 0;
  const rep = o.report;

  view.innerHTML = `
    ${problems.length ? `<button type="button" class="ad-card ad-warn" data-go="aplicatia" style="margin-bottom:12px">
      <b>De pus la punct pe server:</b> ${problems.map(c => esc(c.label)).join(', ')}.<br>
      <span class="ad-small">Vezi Aplicația → Stare și configurare.</span></button>` : ''}
    <div class="ad-kpis">
      ${f ? kpi({ k: 'Sesizări nerezolvate', v: num(openFb), s: `${plural(f.bugs, 'reclamație', 'reclamații')} · ${plural(f.ideas, 'sugestie', 'sugestii')} · ${num(f.others || 0)} altceva`, alert: f.bugs > 0, go: 'sesizari' }) : ''}
      ${tk ? kpi({ k: 'Tichete deschise', v: num(tk.new + tk.doing), s: `${num(tk.doing)} în lucru${tk.high ? ` · ${num(tk.high)} cu prioritate mare` : ''}`, alert: tk.high > 0, go: 'tichete' }) : ''}
      ${t ? kpi({ k: 'Vizitatori azi', v: num(today), s: `${num(week)} în ultimele 7 zile`, go: 'trafic' }) : ''}
      ${s ? kpi({ k: 'Venit lunar', v: num(s.mrr), unit: 'lei', s: `${num(s.counts.active)} active · ${num(s.counts.trialing)} în probă${s.mode === 'sandbox' ? ' · sandbox' : ''}`, go: 'clienti' }) : ''}
      ${s && s.counts.past_due ? kpi({ k: 'Plăți restante', v: num(s.counts.past_due), s: 'cardul n-a mers', alert: true, go: 'clienti' }) : ''}
      ${u ? kpi({ k: 'Conturi noi', v: num(u.week), s: `în 7 zile · ${num(u.total)} în total`, go: 'clienti' }) : ''}
      ${o.claude != null ? kpi({ k: 'La Claude', v: num(o.claude), s: !o.claude ? 'nimic în lucru' : o.claude === 1 ? 'sarcină în lucru' : 'sarcini în lucru', go: 'rapoarte' }) : ''}
    </div>

    ${o.plan ? `${section('Urmează în plan', '<button type="button" class="ad-link" data-go="plan">Tot planul</button>')}
      <div class="ad-card">${o.plan.length ? `<ul class="ad-rows">${o.plan.map(p => `
        <li><button type="button" class="ad-link" data-sheet="plan/${esc(p.id)}" style="text-align:left;color:var(--text);font-weight:500">${esc(p.text)}</button>
          ${p.due ? `<div class="ad-row-sub">până pe ${esc(shortDate(p.due))}</div>` : ''}</li>`).join('')}</ul>`
        : '<p class="ad-muted ad-small" style="margin:0">Planul e gol. <button type="button" class="ad-link" data-go="plan">Scrie ce urmează</button></p>'}</div>` : ''}

    ${section('Ultimul raport', '<button type="button" class="ad-link" data-go="rapoarte">Toate</button>')}
    ${rep ? `<button type="button" class="ad-card ad-item" data-sheet="rapoarte/${esc(rep.id)}">
        <div class="top">${taskTag(rep.status)}<span class="when">${esc(when(rep.created_at))}</span></div>
        <div class="title">${esc(rep.report_topic)}</div></button>`
      : `<div class="ad-card"><p class="ad-muted ad-small" style="margin:0 0 4px">Niciun raport încă. Claude se uită la cifre și la ce scriu clienții și spune ce se poate îmbunătăți.</p>
        <div class="ad-actions"><button type="button" class="btn btn-outline" data-go="rapoarte">Cere un raport</button></div></div>`}

    ${t ? `${section('Vizitatori, 14 zile', '<button type="button" class="ad-link" data-go="trafic">Tot traficul</button>')}
      <div class="ad-card"><div class="ad-chart" id="homeChart"></div></div>` : ''}
    ${o.errors?.length ? `<div class="ad-error" style="margin-top:14px">Nu s-au putut încărca toate: ${esc(o.errors.join(' · '))}</div>` : ''}
    ${s?.mode === 'sandbox' ? '<p class="ad-note">Stripe e încă pe chei de sandbox: abonamentele și venitul sunt de probă.</p>' : ''}`;

  if (t) drawBars($('#homeChart', view), seriesFor(14, t));
}

function setBadges(o) {
  const f = o.feedback || o.counts;
  if (f && 'bugs' in f) {
    const n = (f.bugs || 0) + (f.ideas || 0) + (f.others || 0);
    $('#badgeFeedback').textContent = n > 99 ? '99+' : String(n);
    $('#badgeFeedback').hidden = !n;
  }
  const tk = o.tickets || (o.counts && 'doing' in o.counts ? o.counts : null);
  if (tk) {
    $('#badgeTickets').textContent = String(tk.high);
    $('#badgeTickets').hidden = !tk.high;
  }
  if (o.health) {
    state.health = o.health;
    const bad = (o.health.checks || []).some(c => c.ok === false);
    $('#badgeHealth').hidden = !bad;
    $('#badgeMore').hidden = !bad;
  }
}

// ─── Mai mult (pe telefon) ────────────────────────────────

function renderMore(view) {
  const bad = (state.health?.checks || []).some(c => c.ok === false);
  const icon = (tab) => $(`.ad-tabs [data-tab="${tab}"] svg`)?.outerHTML || '';
  const item = (tab, title, sub, badge = '') => `
    <button type="button" data-go="${tab}">${icon(tab)}<div><b>${esc(title)}</b><span>${esc(sub)}</span></div>${badge}</button>`;
  view.innerHTML = `<div class="ad-menu">
    ${item('rapoarte', 'Rapoarte', 'Ce scrie Claude despre cum merge Motif')}
    ${item('trafic', 'Trafic', 'Vizite, de unde vin, de la vizită la abonament')}
    ${item('clienti', 'Clienți', 'Abonamente, conturi, recomandări')}
    ${item('aplicatia', 'Aplicația', 'Versiunea, starea serverului, ieșirea din cont', bad ? '<b class="ad-badge is-dot"></b>' : '')}
  </div>`;
}

// ─── Sesizări ─────────────────────────────────────────────

async function renderFeedback(view) {
  view.innerHTML = `
    <div class="ad-segs">
      ${seg('fbState', [['open', 'Nerezolvate'], ['handled', 'Rezolvate'], ['all', 'Toate']], state.fbState)}
      ${seg('fbKind', [['all', 'Toate'], ['bug', 'Reclamații'], ['idea', 'Sugestii'], ['other', 'Altceva']], state.fbKind)}
    </div>
    <div id="fbList">${skeleton(4)}</div>`;
  const out = await api('feedback.list', { state: state.fbState, kind: state.fbKind });
  setBadges(out);
  const list = $('#fbList', view);
  if (!out.items.length) {
    list.innerHTML = `<div class="ad-empty">${state.fbState === 'open' ? 'Nicio sesizare nerezolvată.' : 'Nicio sesizare aici.'}</div>`;
    return;
  }
  list.innerHTML = out.items.map(it => `
    <button type="button" class="ad-card ad-item${it.handled ? ' is-done' : ''}" data-sheet="sesizari/${esc(it.id)}">
      <div class="top">${kindTag(it.kind)}${it.handled ? '<span class="ad-tag ok">rezolvat</span>' : ''}<span class="when">${esc(when(it.created_at))}</span></div>
      <div class="title">${esc(it.subject || firstLine(it.message))}</div>
      ${it.subject ? `<div class="text">${esc(it.message)}</div>` : ''}
      ${it.email || it.replied || it.claude || it.suggestion ? `<div class="meta ad-tags">
        ${it.email ? `<span class="ad-tag plain">${it.replied ? 'i-ai răspuns' : 'are email'}</span>` : ''}
        ${it.claude ? tag([`Claude: ${(TASK_STATUS[it.claude] || [it.claude])[0]}`, (TASK_STATUS[it.claude] || [0, 'plain'])[1]]) : it.suggestion ? '<span class="ad-tag plain">are soluție</span>' : ''}
      </div>` : ''}
    </button>`).join('');
}

async function renderFeedbackSheet(body, id, { clearReply = false } = {}) {
  const { item, replies, tasks, tickets = [], report } = await api('feedback.get', { id });
  if (!isSheet('sesizari', id)) return;
  state.loadedAt = Date.now();
  // Ce era scris în cutii rămâne după reîmprospătare (aceeași sesizare).
  const keep = { sol: $('#fbSolution', body)?.value, reply: clearReply ? '' : $('#fbReply', body)?.value };
  const active = tasks.find(t => ACTIVE_TASK.includes(t.status));

  body.innerHTML = `
    <div class="ad-detail-head">${kindTag(item.kind)}${item.handled ? `<span class="ad-tag ok">rezolvat ${esc(when(item.handled_at))}</span>` : '<span class="ad-tag wait">nerezolvat</span>'}</div>
    <h2 class="ad-detail-title">${esc(item.subject || 'Fără subiect')}</h2>
    <div class="ad-card"><div class="ad-message">${esc(item.message)}</div></div>
    <div class="ad-card">
      <dl class="ad-facts">
        <dt>Primită</dt><dd>${esc(fullDate(item.created_at))}</dd>
        <dt>Email</dt><dd>${item.email ? `<a href="mailto:${esc(item.email)}">${esc(item.email)}</a>` : 'n-a lăsat'}</dd>
        ${item.app_version ? `<dt>Versiune</dt><dd>${esc(item.app_version)}</dd>` : ''}
        ${item.page ? `<dt>Din pagina</dt><dd>${esc(item.page)}</dd>` : ''}
        ${item.lang ? `<dt>Limba</dt><dd>${esc(item.lang)}</dd>` : ''}
        ${item.user_agent ? `<dt>Browser</dt><dd>${esc(browserName(item.user_agent))}</dd>` : ''}
      </dl>
    </div>
    <div class="ad-actions">
      <button type="button" class="btn ${item.handled ? 'btn-outline' : 'btn-primary'}" id="fbHandle">${item.handled ? 'Redeschide' : 'Marchează rezolvat'}</button>
      <button type="button" class="btn btn-outline" id="fbTicket">Fă tichet</button>
    </div>

    ${tickets.length ? `${section('Tichete')}${tickets.map(ticketLink).join('')}` : ''}

    ${report ? `${section('Raport automat')}
    <div class="ad-card">
      <ul class="ad-facts-list">${report.facts.map(f => `<li class="is-${esc(f.tone)}">${esc(f.text)}</li>`).join('')}</ul>
      ${report.areas.length ? `<div class="ad-subhead">Zone probabile</div><ul class="ad-rows">${report.areas.map(a => `
        <li><div class="ad-row"><span class="name"><b>${esc(a.name)}</b></span></div>
          <div class="ad-row-sub">${esc(a.files)} · după cuvintele: ${esc(a.hits.join(', '))}</div></li>`).join('')}</ul>` : ''}
      ${feedbackLinks('De la aceeași persoană', report.same)}
      ${feedbackLinks('Sesizări asemănătoare', report.similar)}
    </div>` : ''}

    ${section('Ce trebuie făcut')}
    <div class="ad-card">
      <label class="ad-field"><span>Sarcina pentru Claude <span class="ad-muted">· scrisă din raport, o poți schimba</span></span>
        <textarea id="fbSolution" rows="9" placeholder="Scrie ce trebuie făcut.">${esc(item.suggestion || report?.plan || '')}</textarea>
      </label>
      <label class="ad-check-line"><input type="checkbox" id="fbStartNow"> Pornește imediat, fără să aștepte ca Claude să fie liber pe Mac</label>
      <div class="ad-actions">
        <button type="button" class="btn btn-primary" id="fbSend"${active ? ' disabled' : ''}>Trimite la Claude</button>
      </div>
      <p class="ad-note">Ajunge la Claude pe Mac, prin Veghe, pe abonamentul tău. Progresul și aprobările le vezi în Veghe; aici vezi starea și rezultatul.${active ? ' Una e deja în lucru.' : ''}</p>
    </div>

    ${tasks.length ? `${section('La Claude')}${tasks.map(t => `
      <div class="ad-card">
        <div class="ad-tags">${taskTag(t.status)}<span class="ad-muted ad-small">trimisă ${esc(when(t.created_at))}${t.updated_at && t.updated_at !== t.created_at ? ` · actualizată ${esc(when(t.updated_at))}` : ''}</span></div>
        ${t.result ? `<div class="ad-pre" style="margin-top:10px">${esc(t.result)}</div>` : ''}
        ${t.error ? `<div class="ad-error" style="margin-top:10px">${esc(t.error)}</div>` : ''}
        ${['queued', 'sent', 'running'].includes(t.status) ? `<div class="ad-actions"><button type="button" class="btn btn-outline" data-cancel="${esc(t.id)}">Oprește sarcina</button></div>` : ''}
      </div>`).join('')}` : ''}

    ${section('Răspuns pe mail')}
    ${item.email ? `
      ${replies.map(r => `
        <div class="ad-reply${r.status === 'failed' ? ' is-failed' : ''}">
          <div class="ad-small ad-muted">${r.status === 'sent' ? 'Trimis' : 'N-a plecat'} ${esc(when(r.created_at))} către ${esc(r.to_email)}</div>
          <div class="ad-pre">${esc(r.body)}</div>
          ${r.error ? `<div class="ad-small" style="color:var(--red)">${esc(r.error)}</div>` : ''}
        </div>`).join('')}
      <div class="ad-card" style="margin-top:12px">
        <div class="ad-subhead">Gata scrise</div>
        <div class="ad-tags">${replyTemplates(item).map((r, i) => `<button type="button" class="ad-chip" data-tpl="${i}">${esc(r.label)}</button>`).join('')}</div>
        <label class="ad-field"><span>Către ${esc(item.email)}, de pe support@motif.ro</span>
          <textarea id="fbReply" rows="8" placeholder="Scrie răspunsul sau alege unul gata scris."></textarea>
        </label>
        <label class="ad-check-line"><input type="checkbox" id="fbReplyHandled" ${item.handled ? '' : 'checked'}> Și marchează sesizarea rezolvată</label>
        <div class="ad-actions">
          <button type="button" class="btn btn-primary" id="fbReplySend">Trimite răspunsul</button>
        </div>
      </div>` : '<p class="ad-muted ad-small">N-a lăsat adresă de email, așa că nu i se poate răspunde.</p>'}`;

  if (keep.sol) $('#fbSolution', body).value = keep.sol;
  if (keep.reply && $('#fbReply', body)) $('#fbReply', body).value = keep.reply;
  const again = (opts) => renderFeedbackSheet(body, id, opts);

  $('#fbHandle', body).onclick = (e) => busy(e.currentTarget, async () => {
    await api('feedback.handle', { id, handled: !item.handled });
    toast(item.handled ? 'Sesizarea e din nou deschisă.' : 'Marcată rezolvată.');
    await again();
  });

  $('#fbTicket', body).onclick = () => newTicket({
    title: item.subject || firstLine(item.message, 120),
    priority: item.kind === 'bug' ? 'high' : 'normal',
    feedback_id: item.id,
    from: `Din sesizarea: ${item.subject || firstLine(item.message, 70)}`,
  });

  $('#fbSend', body).onclick = (e) => busy(e.currentTarget, async () => {
    const prompt = $('#fbSolution', body).value.trim();
    if (prompt.length < 10) { toast('Scrie întâi ce trebuie făcut.', true); return; }
    if (!confirm('Trimit sarcina la Claude, pe Mac, prin Veghe?')) return;
    await api('claude.send', { id, prompt, startNow: $('#fbStartNow', body).checked });
    toast('Trimisă. Mac-ul o ia în cel mult un minut.');
    await again();
  });

  $$('[data-cancel]', body).forEach(b => b.onclick = (e) => busy(e.currentTarget, async () => {
    if (!confirm('Oprești sarcina?')) return;
    await api('claude.cancel', { task: b.dataset.cancel });
    toast('Se oprește.');
    await again();
  }));

  if (item.email) {
    const templates = replyTemplates(item);
    $$('[data-tpl]', body).forEach(b => b.onclick = () => {
      const box = $('#fbReply', body);
      if (box.value.trim() && !confirm('Înlocuiesc ce ai scris cu răspunsul ăsta?')) return;
      const tpl = templates[+b.dataset.tpl];
      box.value = tpl.text;
      // „E rezolvat” închide sesizarea; „Mai multe detalii” o lasă deschisă.
      $('#fbReplyHandled', body).checked = tpl.done;
      box.focus();
    });
    $('#fbReplySend', body).onclick = (e) => busy(e.currentTarget, async () => {
      const text = $('#fbReply', body).value.trim();
      if (text.length < 2) { toast('Scrie răspunsul întâi.', true); return; }
      if (!confirm(`Trimit răspunsul către ${item.email}?`)) return;
      try {
        await api('feedback.reply', { id, body: text, handled: $('#fbReplyHandled', body).checked });
      } catch (err) {
        // N-a plecat: textul rămâne în cutie, ca să poată fi trimis din nou.
        await again().catch(() => {});
        throw err;
      }
      toast('Răspunsul a plecat.');
      await again({ clearReply: true });
    });
  }
}

// Alte sesizări din raport, ca legături care le deschid.
function feedbackLinks(title, list) {
  if (!list?.length) return '';
  return `<div class="ad-subhead">${esc(title)}</div><ul class="ad-rows">${list.map(o => `
    <li><button type="button" class="ad-link" data-sheet="sesizari/${esc(o.id)}" style="text-align:left">${esc(o.subject)}</button>
      <div class="ad-row-sub">${esc(kindWord(o.kind))} · ${esc(shortDate(o.created_at))} · ${o.handled ? 'rezolvată' : 'nerezolvată'}${o.score != null ? ` · ${o.score}% la fel` : ''}</div></li>`).join('')}</ul>`;
}

// Răspunsuri gata scrise, în limba omului; se pot schimba înainte de trimis.
// `done`: dacă după răspunsul ăsta sesizarea e rezolvată.
function replyTemplates(item) {
  const en = item.lang === 'en', bug = item.kind === 'bug', idea = item.kind === 'idea';
  const sign = en ? '\n\nThe Motif team' : '\n\nEchipa Motif';
  const hi = en ? 'Hi,\n\n' : 'Salut,\n\n';
  const what = en ? (bug ? 'report' : idea ? 'idea' : 'message') : (bug ? 'problema' : idea ? 'ideea' : 'mesajul');
  return en ? [
    { label: 'Received', done: false, text: `${hi}Thank you for writing to us. We got your ${what} and we are looking into it. We will write back when we have news.${sign}` },
    ...(bug ? [
      { label: 'Fixed', done: true, text: `${hi}Thank you for letting us know. The problem is fixed and the change is already live on the site. The desktop app gets it with the next version.${sign}` },
      { label: 'More details', done: false, text: `${hi}Thank you for writing to us. To find the problem, could you tell us what you did right before it happened and what you saw on screen? If you can, please send us the project or a screenshot.${sign}` },
    ] : idea ? [
      { label: 'On the list', done: true, text: `${hi}Thank you for the idea! It is on our list, and we will write to you if we build it.${sign}` },
    ] : [
      { label: 'Thank you', done: true, text: `${hi}Thank you for your message! It helps us a lot to hear from the workshops that use Motif.${sign}` },
    ]),
  ] : [
    { label: 'Am primit', done: false, text: `${hi}Mulțumim că ne-ai scris. Am primit ${what} și ne uităm la ${bug || idea ? 'ea' : 'el'}. Îți scriem când avem vești.${sign}` },
    ...(bug ? [
      { label: 'E rezolvat', done: true, text: `${hi}Mulțumim că ne-ai spus. Am rezolvat problema, iar schimbarea e deja pe site. În aplicația desktop ajunge cu următoarea versiune.${sign}` },
      { label: 'Mai multe detalii', done: false, text: `${hi}Mulțumim că ne-ai scris. Ca să găsim problema, ne poți spune ce ai făcut chiar înainte să apară și ce ai văzut pe ecran? Dacă poți, trimite-ne și proiectul sau o captură.${sign}` },
    ] : idea ? [
      { label: 'E pe listă', done: true, text: `${hi}Mulțumim pentru idee! Am trecut-o pe lista noastră și îți scriem dacă o facem.${sign}` },
    ] : [
      { label: 'Mulțumim', done: true, text: `${hi}Mulțumim pentru mesaj! Ne ajută mult să aflăm ce cred atelierele care lucrează cu Motif.${sign}` },
    ]),
  ];
}

// ─── Tichete ──────────────────────────────────────────────

const PRIO_ORDER = { high: 0, normal: 1, low: 2 };
const byPriority = (a, b) => (PRIO_ORDER[a.priority] - PRIO_ORDER[b.priority]) || (Date.parse(b.created_at) - Date.parse(a.created_at));

function ticketFrom(t) {
  if (t.feedback) return `Din sesizarea: ${t.feedback.subject}`;
  if (t.report) return `Din raportul: ${t.report.topic}`;
  return '';
}

function ticketCard(t) {
  const next = t.status === 'new' ? [['doing', 'Începe'], ['done', 'Gata']]
    : t.status === 'doing' ? [['done', 'Gata']] : [['new', 'Redeschide']];
  return `
    <div class="ad-card ad-item ad-ticket${t.status === 'done' ? ' is-done' : ''}">
      <button type="button" class="ad-item-main" data-sheet="tichete/${esc(t.id)}">
        <div class="top"><span class="ad-tags">${ticketTags(t)}</span><span class="when">${esc(when(t.status === 'done' ? t.done_at : t.created_at))}</span></div>
        <div class="title">${esc(t.title)}</div>
        ${t.notes ? `<div class="text">${esc(t.notes)}</div>` : ''}
        ${ticketFrom(t) ? `<div class="from">${esc(ticketFrom(t))}</div>` : ''}
      </button>
      <div class="ad-quick">${next.map(([s, label]) => `<button type="button" class="ad-chip" data-ticket-status="${esc(t.id)}" data-v="${s}">${esc(label)}</button>`).join('')}</div>
    </div>`;
}

const ticketLink = (t) => `
  <button type="button" class="ad-card ad-item" data-sheet="tichete/${esc(t.id)}">
    <div class="top"><span class="ad-tags">${ticketTags(t)}</span><span class="when">${esc(when(t.created_at))}</span></div>
    <div class="title">${esc(t.title)}</div>
  </button>`;

async function renderTickets(view) {
  view.innerHTML = `
    <div class="ad-head-row">
      ${seg('tkState', [['open', 'Deschise'], ['done', 'Gata'], ['all', 'Toate']], state.tkState)}
      <button type="button" class="btn btn-primary" id="tkNew">+ Tichet</button>
    </div>
    <div id="tkList">${skeleton(3)}</div>`;
  $('#tkNew', view).onclick = () => newTicket({});
  const out = await api('tickets.list', { state: state.tkState });
  setBadges(out);
  const list = $('#tkList', view);
  const items = out.items.slice();
  if (!items.length) {
    list.innerHTML = `<div class="ad-empty">${state.tkState === 'done' ? 'Niciun tichet gata încă.' : 'Niciun tichet deschis.'}<br>
      <span class="ad-small">Fă unul de aici, dintr-o sesizare sau dintr-un raport.</span></div>`;
    return;
  }
  const group = (title, rows) => rows.length ? `<div class="ad-group">${esc(title)} · ${num(rows.length)}</div>${rows.sort(byPriority).map(ticketCard).join('')}` : '';
  list.innerHTML = state.tkState === 'done'
    ? items.sort((a, b) => Date.parse(b.done_at || b.updated_at) - Date.parse(a.done_at || a.updated_at)).map(ticketCard).join('')
    : group('În lucru', items.filter(t => t.status === 'doing')) + group('Noi', items.filter(t => t.status === 'new'))
      + group('Gata', items.filter(t => t.status === 'done'));

  $$('[data-ticket-status]', list).forEach(b => b.onclick = () => busy(b, async () => {
    const t = items.find(x => x.id === b.dataset.ticketStatus);
    await api('tickets.save', { id: t.id, title: t.title, notes: t.notes, priority: t.priority, status: b.dataset.v });
    toast(b.dataset.v === 'done' ? 'Gata.' : b.dataset.v === 'doing' ? 'În lucru.' : 'Redeschis.');
    await load();
  }));
}

// Un tichet nou: din listă (gol) sau pornit dintr-o sesizare ori un raport.
function newTicket(prefill) {
  state.prefill = prefill;
  openSheet('tichete', 'nou');
}

async function renderTicketSheet(body, id) {
  const isNew = id === 'nou';
  let t;
  if (isNew) {
    const p = state.prefill || {};
    t = { title: p.title || '', notes: p.notes || '', status: 'new', priority: p.priority || 'normal', from: p.from || '' };
  } else {
    // Tichetul se ia din listă: e mică, iar așa se vede și de unde vine.
    const out = await api('tickets.list', { state: 'all' });
    t = out.items.find(x => x.id === id);
    if (!t) throw new Error('Tichetul nu mai există.');
    t.from = ticketFrom(t);
  }
  if (!isSheet('tichete', id)) return;
  const src = t.feedback ? `sesizari/${t.feedback.id}` : t.report ? `rapoarte/${t.report.id}` : '';

  body.innerHTML = `
    ${isNew ? '' : `<div class="ad-detail-head">${ticketTags(t)}<span class="ad-muted ad-small">făcut ${esc(when(t.created_at))}${t.done_at ? ` · gata ${esc(when(t.done_at))}` : ''}</span></div>`}
    <h2 class="ad-detail-title">${isNew ? 'Tichet nou' : esc(t.title)}</h2>
    ${t.from ? `<p class="ad-note" style="margin:0 2px 12px">${src ? `<button type="button" class="ad-link" data-sheet="${esc(src)}" style="text-align:left">${esc(t.from)}</button>` : esc(t.from)}</p>` : ''}
    <form class="ad-card" id="tkForm">
      <label class="ad-field" style="margin-top:0"><span>Ce e de făcut</span>
        <input name="title" maxlength="200" required value="${esc(t.title)}" placeholder="Ex: exportul DXF pierde arcele"></label>
      <label class="ad-field"><span>Note <span class="ad-muted">· opțional</span></span>
        <textarea name="notes" rows="5" placeholder="Ce știi deja, pași, linkuri.">${esc(t.notes || '')}</textarea></label>
      <div class="ad-field"><span>Starea</span>${seg('tkStatus', [['new', 'Nou'], ['doing', 'În lucru'], ['done', 'Gata']], t.status)}</div>
      <div class="ad-field"><span>Prioritatea</span>${seg('tkPriority', [['low', 'Mică'], ['normal', 'Normală'], ['high', 'Mare']], t.priority)}</div>
      <div class="ad-actions">
        <button type="submit" class="btn btn-primary">${isNew ? 'Fă tichetul' : 'Salvează'}</button>
        ${isNew ? '' : '<button type="button" class="btn btn-outline btn-danger" id="tkDelete">Șterge</button>'}
      </div>
    </form>`;

  const form = $('#tkForm', body);
  const pick = (name) => $(`[data-seg="${name}"] .is-on`, form)?.dataset.v;
  // Comutatoarele de aici țin starea în formular, nu în `state`.
  $$('.ad-seg', form).forEach(s => s.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation();
    $$('button', s).forEach(x => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-selected', String(x === b)); });
    // La un tichet care există, starea și prioritatea se salvează pe loc
    // (cu titlul și notele de acum, așa că foaia se poate redesena).
    if (!isNew) save(null);
  }));

  async function save(btn) {
    const data = Object.fromEntries(new FormData(form));
    const payload = {
      title: data.title.trim(), notes: data.notes.trim(),
      status: pick('tkStatus'), priority: pick('tkPriority'),
    };
    if (payload.title.length < 2) { toast('Scrie ce e de făcut.', true); return; }
    const run = async () => {
      if (isNew) {
        const p = state.prefill || {};
        await api('tickets.save', { ...payload, feedback_id: p.feedback_id, report_task_id: p.report_task_id });
        state.prefill = null;
        toast('Tichetul e făcut.');
        closeOrBack();
      } else {
        await api('tickets.save', { id, ...payload });
        toast('Salvat.');
        await renderTicketSheet(body, id);
      }
    };
    if (btn) await busy(btn, run); else await run().catch(e => toast(e.message, true));
  }
  form.onsubmit = (e) => { e.preventDefault(); save($('button[type=submit]', form)); };
  if (!isNew) {
    $('#tkDelete', body).onclick = (e) => busy(e.currentTarget, async () => {
      if (!confirm('Ștergi tichetul? Nu se mai poate aduce înapoi.')) return;
      await api('tickets.delete', { id });
      toast('Tichetul e șters.');
      closeOrBack();
    });
  }
  if (isNew) $('[name=title]', form).focus();
}

// ─── Planul ───────────────────────────────────────────────

const UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';
const DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const late = (due) => due && due < dayKey(new Date());

async function renderPlan(view) {
  view.innerHTML = `
    <form class="ad-add" id="planAdd">
      <input id="planNew" maxlength="300" placeholder="Ce urmează?" aria-label="Rând nou în plan" autocomplete="off">
      <button type="submit" class="btn btn-primary">Adaugă</button>
    </form>
    <div id="planBody">${skeleton(3)}</div>`;
  $('#planAdd', view).onsubmit = (e) => {
    e.preventDefault();
    const input = $('#planNew', view), text = input.value.trim();
    if (text.length < 2) { input.focus(); return; }
    busy($('button', e.currentTarget), async () => {
      await api('plan.save', { text });
      input.value = '';
      await drawPlan(view);
      input.focus();
    });
  };
  await drawPlan(view);
}

async function drawPlan(view) {
  const { todo, done } = await api('plan.list');
  const box = $('#planBody', view);
  if (!box) return;
  const row = (p, i, list, isDone) => `
    <li class="${isDone ? 'is-done' : ''}">
      <button type="button" class="tick${isDone ? ' is-on' : ''}" data-plan-done="${esc(p.id)}" aria-label="${isDone ? 'Nu e gata' : 'Gata'}"><i></i></button>
      <button type="button" class="txt" data-sheet="plan/${esc(p.id)}">${esc(p.text)}
        ${isDone ? `<small>gata ${esc(when(p.done_at))}</small>`
          : p.due || p.notes ? `<small class="${late(p.due) ? 'is-late' : ''}">${[p.due ? `până pe ${shortDate(p.due)}` : '', p.notes ? firstLine(p.notes, 60) : ''].filter(Boolean).map(esc).join(' · ')}</small>` : ''}
      </button>
      ${isDone ? '' : `<button type="button" class="mv" data-plan-move="${esc(p.id)}" data-dir="-1" aria-label="Mai sus"${i === 0 ? ' disabled' : ''}>${UP}</button>
        <button type="button" class="mv" data-plan-move="${esc(p.id)}" data-dir="1" aria-label="Mai jos"${i === list.length - 1 ? ' disabled' : ''}>${DOWN}</button>`}
    </li>`;
  box.innerHTML = `
    ${section(`Ce urmează · ${todo.length}`)}
    ${todo.length ? `<div class="ad-card" style="padding:4px 6px 4px 2px"><ul class="ad-plan">${todo.map((p, i) => row(p, i, todo, false)).join('')}</ul></div>`
      : '<div class="ad-card ad-empty">Nimic de făcut. Scrie mai sus ce urmează.</div>'}
    ${done.length ? `${section(`Gata · ${done.length}`)}
      <div class="ad-card" style="padding:4px 6px 4px 2px"><ul class="ad-plan">${done.map((p, i) => row(p, i, done, true)).join('')}</ul></div>` : ''}`;

  const all = [...todo, ...done];
  $$('[data-plan-done]', box).forEach(b => b.onclick = () => busy(b, async () => {
    const p = all.find(x => x.id === b.dataset.planDone);
    const isDone = done.includes(p);
    await api('plan.save', { id: p.id, text: p.text, notes: p.notes, due: p.due, done: !isDone });
    await drawPlan(view);
  }));
  $$('[data-plan-move]', box).forEach(b => b.onclick = () => busy(b, async () => {
    await api('plan.move', { id: b.dataset.planMove, dir: +b.dataset.dir });
    await drawPlan(view);
  }));
}

async function renderPlanSheet(body, id) {
  const isNew = id === 'nou';
  let p = { text: '', notes: '', due: '', done: false };
  if (!isNew) {
    const { todo, done } = await api('plan.list');
    p = todo.find(x => x.id === id) || done.find(x => x.id === id);
    if (!p) throw new Error('Rândul nu mai există.');
    p.done = done.includes(p);
  }
  if (!isSheet('plan', id)) return;
  body.innerHTML = `
    <h2 class="ad-detail-title">${isNew ? 'Rând nou în plan' : esc(p.text)}</h2>
    <form class="ad-card" id="planForm">
      <label class="ad-field" style="margin-top:0"><span>Ce urmează</span><input name="text" maxlength="300" required value="${esc(p.text)}"></label>
      <label class="ad-field"><span>Note <span class="ad-muted">· opțional</span></span><textarea name="notes" rows="5">${esc(p.notes || '')}</textarea></label>
      <label class="ad-field"><span>Până când <span class="ad-muted">· opțional</span></span><input name="due" type="date" value="${esc(p.due || '')}"></label>
      <label class="ad-check-line"><input type="checkbox" name="done" ${p.done ? 'checked' : ''}> E gata</label>
      <div class="ad-actions">
        <button type="submit" class="btn btn-primary">Salvează</button>
        ${isNew ? '' : '<button type="button" class="btn btn-outline btn-danger" id="planDelete">Șterge</button>'}
      </div>
    </form>`;
  const form = $('#planForm', body);
  form.onsubmit = (e) => {
    e.preventDefault();
    const d = new FormData(form);
    busy($('button[type=submit]', form), async () => {
      await api('plan.save', { ...(isNew ? {} : { id }), text: d.get('text').trim(), notes: d.get('notes').trim(), due: d.get('due') || null, done: d.get('done') === 'on' });
      toast('Salvat.');
      closeOrBack();
    });
  };
  if (!isNew) {
    $('#planDelete', body).onclick = (e) => busy(e.currentTarget, async () => {
      if (!confirm('Ștergi rândul din plan?')) return;
      await api('plan.delete', { id });
      toast('Șters.');
      closeOrBack();
    });
  }
}

// ─── Rapoarte AI ──────────────────────────────────────────
// Claude (pe Mac, prin Veghe, pe abonament) primește cifrele de acum și
// mesajele clienților, și scrie cum merge Motif și ce se poate îmbunătăți.

const REPORT_IDEAS = [
  'Cum merge Motif, pe scurt, și ce se poate îmbunătăți.',
  'Ce spun clienții: ce se repetă în reclamații și sugestii?',
  'De ce vin oameni pe site, dar nu își fac cont sau abonament?',
  'Ce să fac în luna care vine, în ordinea în care contează?',
];

async function renderReports(view) {
  view.innerHTML = skeleton(3);
  const { items } = await api('reports.list');
  const active = items.find(r => ACTIVE_TASK.includes(r.status));
  view.innerHTML = `
    ${section('Cere un raport')}
    <form class="ad-card" id="repForm">
      <div class="ad-ideas">${REPORT_IDEAS.map((t, i) => `<button type="button" class="ad-chip${i === 0 ? ' is-on' : ''}" data-idea="${i}">${esc(['Cum merge', 'Ce spun clienții', 'De ce nu se abonează', 'Ce urmează'][i])}</button>`).join('')}</div>
      <label class="ad-field"><span>Despre ce să fie raportul</span>
        <textarea id="repTopic" rows="3" maxlength="600" style="min-height:84px">${esc(REPORT_IDEAS[0])}</textarea></label>
      <div class="ad-field"><span>Din ce perioadă să ia cifrele</span>${seg('repDays', [[7, '7 zile'], [30, '30 de zile'], [90, '90 de zile']], state.repDays)}</div>
      <label class="ad-check-line"><input type="checkbox" id="repStartNow"> Pornește imediat, fără să aștepte ca Claude să fie liber pe Mac</label>
      <div class="ad-actions"><button type="submit" class="btn btn-primary"${active ? ' disabled' : ''}>Cere raportul</button></div>
      <p class="ad-note">${active ? 'Un raport e deja în lucru; poți cere altul după ce se termină.' : 'Îl scrie Claude pe Mac, prin Veghe, pe abonamentul tău: primește traficul, abonamentele, sesizările din perioadă, tichetele și planul. Nu schimbă nimic în cod.'}</p>
    </form>

    ${section('Rapoartele')}
    ${items.length ? items.map(r => `
      <button type="button" class="ad-card ad-item" data-sheet="rapoarte/${esc(r.id)}">
        <div class="top">${taskTag(r.status)}<span class="ad-tag plain">${esc(plural(r.report_days || 30, "zi", "zile"))}</span><span class="when">${esc(when(r.created_at))}</span></div>
        <div class="title">${esc(r.report_topic)}</div>
        ${r.result ? `<div class="text">${esc(plainText(r.result))}</div>` : r.error ? `<div class="text" style="color:var(--red)">${esc(r.error)}</div>` : ''}
      </button>`).join('') : '<div class="ad-empty">Niciun raport încă.</div>'}`;

  const form = $('#repForm', view), topic = $('#repTopic', view);
  $$('[data-idea]', form).forEach(b => b.onclick = () => {
    topic.value = REPORT_IDEAS[+b.dataset.idea];
    $$('[data-idea]', form).forEach(x => x.classList.toggle('is-on', x === b));
  });
  topic.addEventListener('input', () => $$('[data-idea]', form).forEach(x => x.classList.toggle('is-on', REPORT_IDEAS[+x.dataset.idea] === topic.value)));
  // Perioada se schimbă fără să se reîncarce pagina (s-ar pierde ce ai scris).
  $('[data-seg="repDays"]', form).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation();
    state.repDays = +b.dataset.v;
    $$('[data-seg="repDays"] button', form).forEach(x => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-selected', String(x === b)); });
  });
  form.onsubmit = (e) => {
    e.preventDefault();
    busy($('button[type=submit]', form), async () => {
      const { task } = await api('reports.request', { topic: topic.value.trim(), days: state.repDays, startNow: $('#repStartNow', form).checked });
      toast('Cerut. Mac-ul îl ia în cel mult un minut.');
      openSheet('rapoarte', task.id);
    });
  };
}

// Textul raportului, fără semnele de Markdown, pentru rezumatul din listă.
const plainText = (t) => String(t).replace(/^#+\s*/gm, '').replace(/\*\*/g, '').replace(/^\s*[-*•]\s+/gm, '').replace(/\s+/g, ' ').trim();

// Un Markdown mic și sigur: totul se scapă întâi, apoi se pun titlurile,
// listele, îngroșările și linkurile https. Rândurile „- Propunere: …” devin
// propuneri cu buton de tichet.
function inlineMd(text) {
  const fmt = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  const re = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g;
  let out = '', last = 0, m;
  while ((m = re.exec(text))) {
    out += fmt(text.slice(last, m.index));
    out += `<a href="${esc(m[2] || m[3])}" target="_blank" rel="noopener noreferrer">${fmt(m[1] || m[3])}</a>`;
    last = re.lastIndex;
  }
  return out + fmt(text.slice(last));
}

function parseProposal(text) {
  const clean = text.replace(/\*\*/g, '').trim();
  const m = clean.match(/^(.+?)\s+[—–-]\s+(.+)$/);
  return { title: (m ? m[1] : clean).replace(/[.:]$/, '').slice(0, 200), why: m ? m[2] : '' };
}

function renderMd(src, made = new Set()) {
  const proposals = [];
  let html = '', list = null, para = [];
  const flush = () => { if (para.length) { html += `<p>${inlineMd(para.join(' '))}</p>`; para = []; } };
  const close = () => { if (list) { html += `</${list}>`; list = null; } };
  const open = (kind) => { if (list !== kind) { close(); html += `<${kind}>`; list = kind; } };
  for (const raw of String(src).replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { flush(); close(); continue; }
    if ((m = line.match(/^#{1,2}\s+(.*)$/))) { flush(); close(); html += `<h3>${inlineMd(m[1])}</h3>`; continue; }
    if ((m = line.match(/^#{3,6}\s+(.*)$/))) { flush(); close(); html += `<h4>${inlineMd(m[1])}</h4>`; continue; }
    if ((m = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(?:\*\*)?Propunere:(?:\*\*)?\s*(.+)$/i))) {
      flush(); open('ul');
      const p = parseProposal(m[1]);
      const i = proposals.push(p) - 1;
      const done = made.has(p.title.toLowerCase());
      html += `<li class="ad-proposal${done ? ' is-made' : ''}"><b>${inlineMd(p.title)}</b>${p.why ? `<span class="ad-why">${inlineMd(p.why)}</span>` : ''}
        <button type="button" class="ad-chip" data-proposal="${i}"${done ? ' disabled' : ''}>${done ? 'Tichet făcut' : 'Fă tichet'}</button></li>`;
      continue;
    }
    if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) { flush(); open('ul'); html += `<li>${inlineMd(m[1])}</li>`; continue; }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { flush(); open('ol'); html += `<li>${inlineMd(m[1])}</li>`; continue; }
    close();
    para.push(line.trim());
  }
  flush(); close();
  return { html, proposals };
}

async function renderReportSheet(body, id) {
  const { item: r, tickets } = await api('reports.get', { id });
  if (!isSheet('rapoarte', id)) return;
  state.loadedAt = Date.now();
  const active = ACTIVE_TASK.includes(r.status);
  const made = new Set(tickets.map(t => t.title.toLowerCase()));
  const md = r.result ? renderMd(r.result, made) : null;

  body.innerHTML = `
    <div class="ad-detail-head">${taskTag(r.status)}<span class="ad-tag plain">${esc(plural(r.report_days || 30, "zi", "zile"))}</span>
      <span class="ad-muted ad-small">cerut ${esc(when(r.created_at))}</span></div>
    <h2 class="ad-detail-title">${esc(r.report_topic)}</h2>
    ${active ? `<div class="ad-card">
      <p style="margin:0">${r.status === 'running' ? 'Claude scrie raportul acum.' : r.status === 'cancel_requested' ? 'Se oprește.' : 'Așteaptă să-l ia Mac-ul și Claude.'}
        <span class="ad-muted">Durează câteva minute după ce pornește; apasă ↻ sus ca să vezi dacă e gata.</span></p>
      ${r.status !== 'cancel_requested' ? '<div class="ad-actions"><button type="button" class="btn btn-outline" id="repCancel">Oprește raportul</button></div>' : ''}
    </div>` : ''}
    ${r.error ? `<div class="ad-error" style="margin-bottom:10px">${esc(r.error)}</div>` : ''}
    ${md ? `<div class="ad-card ad-md">${md.html}</div>
      <div class="ad-actions"><button type="button" class="btn btn-outline" id="repTicket">Fă tichet din raport</button></div>`
      : !active && !r.error ? '<div class="ad-card ad-empty">Raportul n-a scris nimic.</div>' : ''}
    ${tickets.length ? `${section('Tichete din raport')}${tickets.map(ticketLink).join('')}` : ''}`;

  const from = `Din raportul: ${r.report_topic}`;
  if (md) {
    $$('[data-proposal]', body).forEach(b => b.onclick = () => {
      const p = md.proposals[+b.dataset.proposal];
      newTicket({ title: p.title, notes: p.why, report_task_id: r.id, from });
    });
    $('#repTicket', body).onclick = () => newTicket({ title: '', report_task_id: r.id, from });
  }
  $('#repCancel', body)?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
    if (!confirm('Oprești raportul?')) return;
    await api('claude.cancel', { task: r.id });
    toast('Se oprește.');
    await renderReportSheet(body, id);
  }));
}

// ─── Trafic ───────────────────────────────────────────────

async function renderTraffic(view) {
  view.innerHTML = `${seg('days', [[7, '7 zile'], [30, '30 de zile'], [90, '90 de zile'], [365, 'Un an']], state.days)}<div id="trBody">${skeleton(4)}</div>`;
  const r = await api('traffic', { days: state.days });
  const box = $('#trBody', view);
  const t = r.totals, f = r.funnel, p = r.previous || {};

  if (!t.visitors && !r.last_event) {
    box.innerHTML = `<div class="ad-card ad-empty">Încă nu s-a numărat nicio vizită.<br><span class="ad-small">Contorul pornește după ce site-ul e publicat cu js/vizite.js.</span></div>
      ${campaignBuilder()}`;
    bindCampaignBuilder(view);
    return;
  }

  const funnel = [
    ['Vizitatori', f.visitors], ['Au deschis aplicația', f.app], ['Au ajuns la cont și abonament', f.cont],
    ['Conturi noi', f.signups], ['Abonamente noi', f.subscriptions],
  ];
  box.innerHTML = `
    <div class="ad-kpis">
      ${kpi({ k: 'Vizitatori', v: num(t.visitors), s: delta(t.visitors, p.totals?.visitors) })}
      ${kpi({ k: 'Pagini văzute', v: num(t.views), s: delta(t.views, p.totals?.views) })}
      ${kpi({ k: 'Au deschis aplicația', v: num(f.app), s: f.visitors ? `${Math.round((f.app / f.visitors) * 100)}% din vizitatori` : '' })}
      ${kpi({ k: 'Conturi noi', v: num(f.signups), s: delta(f.signups, p.funnel?.signups) })}
      ${kpi({ k: 'Abonamente noi', v: num(f.subscriptions), s: delta(f.subscriptions, p.funnel?.subscriptions) })}
      ${kpi({ k: 'Deschideri desktop', v: num(t.desktop), s: 'aplicația instalată' })}
    </div>
    ${section(state.days <= 30 ? 'Vizitatori pe zi' : state.days <= 90 ? 'Vizitatori pe săptămână' : 'Vizitatori pe lună')}
    <div class="ad-card"><div class="ad-chart" id="trChart"></div></div>
    <p class="ad-note">Un vizitator e numărat o dată pe zi, după o amprentă care se schimbă zilnic (fără cookie-uri).</p>

    ${section('De la vizită la abonament')}
    <div class="ad-card"><ul class="ad-funnel">${funnel.map(([name, v], i) => `
      <li><div class="ad-row"><span class="name">${esc(name)}</span><span class="num">${num(v)}</span>
        ${i ? `<span class="num sub">${funnel[0][1] ? `${Math.round((v / funnel[0][1]) * 1000) / 10}%` : '—'}</span>` : ''}</div>
        <div class="ad-meter"><i style="width:${funnel[0][1] ? Math.max(0.5, (v / funnel[0][1]) * 100) : 0}%"></i></div></li>`).join('')}
    </ul></div>
    <p class="ad-note">Primii trei pași vin din vizite; conturile și abonamentele din baza de date, pentru aceeași perioadă.</p>

    ${section('De unde vin')}
    <div class="ad-card">${rows(r.sources, {
      name: (s) => esc(sourceName(s.source)), value: (s) => s.visitors,
      sub: (s) => `${num(s.app)} au deschis aplicația · ${num(s.cont)} au ajuns la cont`,
    })}</div>

    ${section('Campanii (linkuri cu utm)')}
    <div class="ad-card">${r.campaigns.length ? rows(r.campaigns, {
      name: (c) => esc([c.source, c.medium, c.campaign].filter(Boolean).join(' · ')), value: (c) => c.visitors,
      sub: (c) => `${num(c.app)} au deschis aplicația · ${num(c.cont)} au ajuns la cont`,
    }) : '<p class="ad-muted ad-small">Nicio vizită din linkuri de campanie. Fă-ți unul mai jos.</p>'}</div>
    ${campaignBuilder()}

    <div class="ad-cols">
      <div>${section('Pagini văzute')}<div class="ad-card">${rows(r.pages, { name: (x) => pageName(x.path), value: (x) => x.views })}</div></div>
      <div>${section('Prima pagină văzută')}<div class="ad-card">${rows(r.landing, { name: (x) => pageName(x.path), value: (x) => x.visitors })}</div></div>
      <div>${section('Dispozitive')}<div class="ad-card">${rows(r.devices, { name: (x) => esc(DEVICES[x.device] || x.device), value: (x) => x.visitors })}</div></div>
      ${r.countries.some(x => x.country !== '?') ? `<div>${section('Țări')}<div class="ad-card">${rows(r.countries, { name: (x) => esc(countryName(x.country)), value: (x) => x.visitors })}</div></div>` : ''}
    </div>
    <p class="ad-note">Ultima vizită numărată: ${esc(when(r.last_event))}.</p>`;

  drawBars($('#trChart', view), seriesFor(state.days, r));
  bindCampaignBuilder(view);
}

function campaignBuilder() {
  return `${section('Fă un link de campanie')}
    <div class="ad-card">
      <label class="ad-field"><span>Unde duce linkul</span>
        <select id="cbPage"><option value="/">Acasă</option><option value="/download.html">Descarcă</option><option value="/account.html">Cont și abonament</option><option value="/app.html">Aplicația</option></select></label>
      <label class="ad-field"><span>Sursa (unde pui linkul)</span><input id="cbSource" placeholder="facebook, instagram, newsletter"></label>
      <label class="ad-field"><span>Tipul</span><input id="cbMedium" placeholder="reclama, postare, email"></label>
      <label class="ad-field"><span>Campania</span><input id="cbCampaign" placeholder="lansare-octombrie"></label>
      <div class="ad-out"><code id="cbOut">https://cnc.motif.ro/</code><button type="button" class="btn btn-outline" id="cbCopy" style="padding:8px 14px">Copiază</button></div>
    </div>`;
}

function bindCampaignBuilder(view) {
  const val = (id) => $(id, view).value.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^\w\-.]/g, '');
  const update = () => {
    const q = new URLSearchParams();
    if (val('#cbSource')) q.set('utm_source', val('#cbSource'));
    if (val('#cbMedium')) q.set('utm_medium', val('#cbMedium'));
    if (val('#cbCampaign')) q.set('utm_campaign', val('#cbCampaign'));
    $('#cbOut', view).textContent = `https://cnc.motif.ro${$('#cbPage', view).value}${q.toString() ? `?${q}` : ''}`;
  };
  $$('#cbPage, #cbSource, #cbMedium, #cbCampaign', view).forEach(el => el.addEventListener('input', update));
  $('#cbCopy', view).onclick = async () => {
    try { await navigator.clipboard.writeText($('#cbOut', view).textContent); toast('Linkul e copiat.'); }
    catch (e) { toast('Nu am putut copia; ține apăsat pe link.', true); }
  };
}

// ─── Clienți ──────────────────────────────────────────────

async function renderClients(view) {
  view.innerHTML = `${seg('clients', [['subs', 'Abonamente'], ['users', 'Conturi'], ['refs', 'Recomandări']], state.clients)}<div id="clBody">${skeleton(4)}</div>`;
  const box = $('#clBody', view);

  if (state.clients === 'refs') { await renderReferrals(box); return; }

  if (state.clients === 'users') {
    const r = await api('users');
    box.innerHTML = `
      <div class="ad-kpis">
        ${kpi({ k: 'Conturi', v: num(r.counts.total) })}
        ${kpi({ k: 'Noi în 7 zile', v: num(r.counts.week) })}
        ${kpi({ k: 'Noi în 30 de zile', v: num(r.counts.month) })}
        ${kpi({ k: 'Fără abonament activ', v: num(r.counts.without) })}
      </div>
      ${section('Cele mai noi')}
      ${r.items.map(u => `
        <div class="ad-card">
          <div class="ad-row"><span class="name"><b>${esc(u.email)}</b></span></div>
          <div class="ad-tags" style="margin-top:6px">
            ${u.plan ? `<span class="ad-tag plain">${esc(u.plan.replace('basic', 'Basic').replace('pro', 'Pro').replace('monthly', 'lunar').replace('annual', 'anual'))}</span>${subTag(u.status)}` : '<span class="ad-tag plain">fără abonament</span>'}
            ${u.confirmed ? '' : '<span class="ad-tag wait">email neconfirmat</span>'}
          </div>
          <div class="ad-row-sub">Cont făcut ${esc(when(u.created_at))} · ultima intrare ${esc(when(u.last_sign_in_at))}</div>
        </div>`).join('')}`;
    return;
  }

  const r = await api('subscriptions');
  const c = r.counts;
  box.innerHTML = `
    ${r.mode === 'sandbox' ? '<div class="ad-warn" style="margin-bottom:12px">Stripe e pe chei de sandbox: abonamentele de aici sunt de probă.</div>' : ''}
    ${r.stripe_error ? `<div class="ad-warn" style="margin-bottom:12px">${esc(r.stripe_error)} Stările sunt cele din baza de date.</div>` : ''}
    <div class="ad-kpis">
      ${kpi({ k: 'Venit lunar', v: num(r.mrr), unit: 'lei', s: 'abonamentele plătite, anualul împărțit la 12' })}
      ${kpi({ k: 'Active', v: num(c.active) })}
      ${kpi({ k: 'În probă', v: num(c.trialing), s: c.trialing ? `+${lei(r.trial_mrr)}/lună după probă` : '' })}
      ${kpi({ k: 'Restante', v: num(c.past_due), alert: c.past_due > 0, s: c.past_due ? 'cardul n-a mers' : '' })}
      ${kpi({ k: 'Anulate', v: num(c.canceled) })}
    </div>
    ${section('Abonamente')}
    ${r.items.length ? r.items.map(s => {
      const ends = s.cancel_at_period_end || s.status === 'canceled';
      const date = s.status === 'trialing' && s.trial_end ? `proba se termină pe ${shortDate(s.trial_end)}`
        : s.period_end ? `${ends ? 'se oprește' : 'se reînnoiește'} pe ${shortDate(s.period_end)}` : '';
      return `
      <div class="ad-card">
        <div class="ad-row"><span class="name"><b>${esc(s.email || 'cont șters')}</b></span><span class="num">${num(s.amount)} ${esc(s.currency === 'RON' ? 'lei' : s.currency)}<span class="ad-muted" style="font-weight:400">/${s.interval === 'year' ? 'an' : 'lună'}</span></span></div>
        <div class="ad-tags" style="margin-top:6px">
          <span class="ad-tag plain">${esc(PLAN[s.plan] || s.plan)} · ${esc(BILLING[s.billing] || s.billing)}</span>${subTag(s.status)}
          ${s.cancel_at_period_end && s.status !== 'canceled' ? '<span class="ad-tag wait">anulat la final</span>' : ''}
          ${s.in_stripe ? '' : '<span class="ad-tag plain">negăsit în Stripe</span>'}
        </div>
        ${date ? `<div class="ad-row-sub">${esc(date)} · început ${esc(shortDate(s.created_at))}</div>` : ''}
      </div>`;
    }).join('') : '<div class="ad-empty">Niciun abonament încă.</div>'}`;
}

// „Recomandă Motif": lista e doar de citit. Regula se schimbă din Supabase →
// Table Editor → referral_settings; aici se vede cum iese.
const REF_STATE = {
  pending: ['în așteptare', 'wait'], credited: ['credit pus', 'ok'], capped: ['plafon atins', 'plain'],
  reversed: ['credit retras', 'bad'], rejected: ['nu contează', 'plain'],
};
const leiExact = (n) => `${new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 2 }).format(n ?? 0)} lei`;

async function renderReferrals(box) {
  const r = await api('referrals');
  const p = r.preview, s = p.settings;
  const kind = { months: 'luni din planul celui care recomandă', percent_months: '% din câteva luni', fixed_ron: 'lei, sumă fixă' }[s.reward_kind];
  box.innerHTML = `
    ${r.mode === 'sandbox' ? '<div class="ad-warn" style="margin-bottom:12px">Stripe e pe chei de sandbox: creditele de aici sunt de probă.</div>' : ''}
    ${section('Regula activă')}
    <div class="ad-card">
      <div class="ad-tags">${s.active ? '<span class="ad-tag ok">pornit</span>' : '<span class="ad-tag plain">oprit: codurile noi nu contează</span>'}</div>
      <p style="margin:8px 0 4px">Pe site: „primești <b>${esc(p.text.ro)}</b>”</p>
      <p class="ad-small ad-muted">${esc(String(s.reward_value))} ${esc(kind)}${s.reward_kind === 'percent_months' ? `, pe ${esc(String(s.reward_months))} luni` : ''} ·
        plafon ${s.cap_months_year ? `${esc(String(s.cap_months_year))} luni pe an` : 'fără'} ·
        ${s.cap_first_payment ? 'cel mult prima plată a clientului adus' : 'fără limită la prima plată'} · linkul ținut minte ${esc(String(s.cookie_days))} de zile</p>
      <ul class="ad-rows" style="margin-top:10px">${p.cases.map(c => `
        <li><div class="ad-row"><span class="name">Cine are ${esc(PLAN[c.plan])} ${esc(BILLING[c.billing])}</span><span class="num">${esc(leiExact(c.credit_ron))}</span></div></li>`).join('')}
      </ul>
      <p class="ad-note">Cât primește cel care recomandă când clientul adus plătește prima lună de Basic (${esc(leiExact(p.first_payment_ron))}). Regula se schimbă din Supabase → Table Editor → referral_settings; cine s-a abonat deja păstrează regula de atunci.</p>
    </div>
    ${section('Recomandări')}
    ${r.items.length ? r.items.map(x => `
      <div class="ad-card">
        <div class="ad-row"><span class="name"><b>${esc(x.referrer || 'cont șters')}</b> <span class="ad-muted">a adus</span> ${esc(x.referred || 'cont șters')}</span>
          <span class="num">${x.amount_ron != null ? esc(leiExact(x.amount_ron)) : '—'}</span></div>
        <div class="ad-tags" style="margin-top:6px">${tag(REF_STATE[x.state] || [x.state, 'plain'])}
          <span class="ad-tag plain">${esc(x.code)}</span><span class="ad-tag plain">${esc(x.rule)}</span>
          ${x.state === 'pending' && !x.subscribed ? '<span class="ad-tag plain">plata neterminată</span>' : ''}</div>
        <div class="ad-row-sub">${esc([
          `început ${shortDate(x.created_at)}`,
          x.paid_at ? `plătit ${shortDate(x.paid_at)}` : '',
          x.credited_at ? `credit ${shortDate(x.credited_at)}` : '',
          x.reversed_at ? `retras ${shortDate(x.reversed_at)}` : '',
          x.reason || '',
        ].filter(Boolean).join(' · '))}</div>
        ${x.state === 'credited' || x.state === 'pending' ? `<div class="ad-actions"><button type="button" class="btn btn-outline btn-danger" data-ref-reverse="${esc(x.id)}">Retrage creditul</button></div>` : ''}
      </div>`).join('') : '<div class="ad-empty">Nicio recomandare încă.</div>'}`;

  box.querySelectorAll('[data-ref-reverse]').forEach(btn => {
    btn.onclick = () => busy(btn, async () => {
      if (!confirm('Retragi creditul? Nu se mai socotește; dacă l-a folosit deja pe o factură, se scade din creditele lui următoare.')) return;
      await api('referral.reverse', { id: btn.dataset.refReverse });
      toast('Creditul e retras.');
      await renderReferrals(box);
    });
  });
}

// ─── Aplicația ────────────────────────────────────────────

async function renderApp(view) {
  view.innerHTML = skeleton(3);
  const [rel, health, siteVersion] = await Promise.all([
    api('release.get'),
    api('health'),
    fetch(`${SITE}/js/app-gate.js`, { cache: 'no-store' }).then(r => r.text())
      .then(t => (t.match(/APP_VERSION\s*=\s*'([^']+)'/) || [])[1] || null).catch(() => null),
  ]);
  setBadges({ health });
  const r = rel.release || {};
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;

  view.innerHTML = `
    ${section('Stare și configurare')}
    <div class="ad-card"><ul class="ad-checks">${health.checks.map(c => `
      <li><span class="dot ${c.ok === true ? 'ok' : c.ok === false ? 'bad' : 'warn'}" aria-label="${c.ok === true ? 'în regulă' : c.ok === false ? 'lipsește' : 'de verificat'}">${c.ok === true ? '✓' : c.ok === false ? '✕' : '!'}</span>
        <div><b>${esc(c.label)}</b><span>${esc(c.at ? c.detail.replace(c.at, when(c.at)) : c.detail)}</span></div></li>`).join('')}
    </ul></div>

    ${section('Versiunea aplicației')}
    <form class="ad-card" id="relForm">
      <p class="ad-small ad-muted">Pe site acum: <b style="color:var(--text)">${esc(siteVersion || '—')}</b> (APP_VERSION din js/app-gate.js). Ce scrii aici e ce află aplicațiile deja instalate.</p>
      <label class="ad-field"><span>Ultima versiune (anunțată tuturor)</span><input name="latest_version" inputmode="decimal" value="${esc(r.latest_version || '')}" placeholder="1.2.1" required></label>
      <label class="ad-field"><span>Versiunea minimă (cine e sub ea nu mai poate lucra până nu actualizează)</span><input name="min_version" inputmode="decimal" value="${esc(r.min_version || '')}" placeholder="1.0.0"></label>
      <label class="ad-field"><span>Ce e nou</span><textarea name="changelog" rows="4">${esc(r.changelog || '')}</textarea></label>
      <label class="ad-field"><span>Linkul de descărcare</span><input name="download_url" type="url" value="${esc(r.download_url || '')}" placeholder="https://cnc.motif.ro/download.html"></label>
      <div class="ad-actions"><button type="submit" class="btn btn-primary">Salvează versiunea</button></div>
    </form>

    ${section('Vizitele tale')}
    <div class="ad-card">
      <p class="ad-small" style="margin:0">Ca vizitele tale pe cnc.motif.ro să nu intre în trafic, deschide linkul de mai jos o dată în fiecare browser în care intri pe site (Safari, Chrome, telefon, calculator). Browserul ține minte.</p>
      <div class="ad-actions">
        <a class="btn btn-outline" href="${SITE}/?vizite=nu" target="_blank" rel="noopener">Nu mă număra</a>
        <a class="btn btn-outline" href="${SITE}/?vizite=da" target="_blank" rel="noopener">Numără-mă din nou</a>
      </div>
    </div>

    ${section('Pe acest dispozitiv')}
    <div class="ad-card">
      ${standalone ? '' : '<p class="ad-note" style="margin-top:0">Ca să ai panoul ca aplicație: în Safari, Partajează → Adaugă pe ecranul principal (pe Android, meniul Chrome → Instalează aplicația).</p>'}
      <p class="ad-note"${standalone ? ' style="margin-top:0"' : ''}>Template-urile globale și fișierele din Tools le gestionezi din <a href="${SITE}/app.html" target="_blank" rel="noopener">aplicație</a>.</p>
      <div class="ad-actions"><button type="button" class="btn btn-outline" id="signOut">Ieși din cont (${esc(state.email)})</button></div>
    </div>`;

  $('#relForm', view).onsubmit = (e) => {
    e.preventDefault();
    const btn = $('button[type=submit]', e.currentTarget);
    const data = Object.fromEntries(new FormData(e.currentTarget));
    busy(btn, async () => {
      if (data.min_version && data.min_version !== (r.min_version || '') &&
        !confirm(`Cine are o versiune mai veche decât ${data.min_version} nu mai poate lucra până nu actualizează. Salvez?`)) return;
      await api('release.save', data);
      toast('Versiunea e salvată.');
      await renderApp(view);
    });
  };
  $('#signOut', view).onclick = async () => {
    if (!confirm('Ieși din cont?')) return;
    if (sb) await sb.auth.signOut();
    showLogin();
  };
}

// ─── Navigare ─────────────────────────────────────────────

function markTabs() {
  $$('.ad-tabs button').forEach(b => b.classList.toggle('is-on',
    b.dataset.tab === state.tab || (b.dataset.tab === 'mai' && EXTRA.has(state.tab))));
}

async function load() {
  const tab = TABS[state.tab];
  // Fiecare încărcare are cutia ei: dacă între timp ai trecut pe altă filă,
  // răspunsul întârziat se scrie într-o cutie care nu mai e pe ecran.
  const view = document.createElement('div');
  $('#view').replaceChildren(view);
  $('#viewTitle').textContent = tab.title;
  markTabs();
  $('#refreshBtn').classList.add('is-busy');
  try {
    await tab.render(view);
    if (view.isConnected) state.loadedAt = Date.now();
  } catch (e) {
    if (view.isConnected) view.innerHTML = errorBox(e);
  } finally {
    if (view.isConnected) $('#refreshBtn').classList.remove('is-busy');
  }
}

function go(tab, { push = true } = {}) {
  if (!TABS[tab]) tab = 'acasa';
  if (state.sheet) hideSheet();
  state.tab = tab;
  if (push) history.pushState({ tab }, '', `#${tab}`);
  window.scrollTo(0, 0);
  load();
}

// ─── Foaia de deasupra (o sesizare, un raport, un tichet) ─

const isSheet = (tab, id) => state.sheet?.tab === tab && state.sheet?.id === id;

async function openSheet(tab, id, { push = true } = {}) {
  const def = SHEETS[tab];
  if (!def) return;
  const fromSheet = !!state.sheet;
  state.sheet = { tab, id };
  if (push) history.pushState({ sheet: `${tab}/${id}` }, '', `#${tab}/${id}`);
  const sheet = $('#sheet'), body = $('#sheetBody');
  // Din altă foaie (un tichet din sesizare) Înapoi duce la ea, nu la listă.
  $('#sheetBackLabel').textContent = fromSheet && push ? 'Înapoi' : def.back;
  sheet.hidden = false;
  sheet.scrollTop = 0;
  document.body.style.overflow = 'hidden';
  document.body.classList.add('has-sheet');
  body.innerHTML = skeleton(3);
  try {
    await def.render(body, id);
  } catch (e) {
    if (isSheet(tab, id)) body.innerHTML = errorBox(e);
  }
}

function hideSheet() {
  state.sheet = null;
  $('#sheet').hidden = true;
  document.body.style.overflow = '';
  document.body.classList.remove('has-sheet');
}

// Foaia se închide, iar lista de dedesubt se ia din nou (poate s-a schimbat).
function closeSheet() {
  hideSheet();
  load();
}

// După salvare: înapoi de unde ai venit (altă foaie sau lista).
function closeOrBack() {
  if (history.state?.sheet) history.back();
  else { const tab = state.sheet?.tab || state.tab; closeSheet(); history.replaceState({ tab }, '', `#${tab}`); }
}

function refreshSheet() {
  const { tab, id } = state.sheet;
  SHEETS[tab].render($('#sheetBody'), id).catch(e => toast(e.message, true));
}

function route() {
  const [tab, id] = location.hash.replace(/^#/, '').split('/');
  const base = TABS[tab] ? tab : 'acasa';
  if (base !== state.tab || !$('#view').firstChild) { state.tab = base; load(); }
  if (SHEETS[tab] && id) openSheet(tab, decodeURIComponent(id), { push: false });
  else if (state.sheet) closeSheet();
}

document.addEventListener('click', (e) => {
  const tabBtn = e.target.closest('.ad-tabs button');
  if (tabBtn) { go(tabBtn.dataset.tab); return; }
  const goBtn = e.target.closest('[data-go]');
  if (goBtn) { go(goBtn.dataset.go); return; }
  const open = e.target.closest('[data-sheet]');
  if (open) { const [tab, id] = open.dataset.sheet.split('/'); openSheet(tab, id); return; }
  const segBtn = e.target.closest('.ad-seg button');
  if (segBtn && !segBtn.closest('#sheet')) {
    const name = segBtn.parentElement.dataset.seg;
    state[name] = ['days', 'repDays'].includes(name) ? +segBtn.dataset.v : segBtn.dataset.v;
    load();
  }
});

$('#refreshBtn').onclick = () => { if (state.sheet) refreshSheet(); else load(); };
$('#sheetBack').onclick = () => {
  if (history.state?.sheet) history.back();
  else { const tab = state.tab; closeSheet(); history.replaceState({ tab }, '', `#${tab}`); }
};
window.addEventListener('popstate', route);

// Când revii în panou după o vreme, datele se iau din nou.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || $('#app').hidden) return;
  if (Date.now() - state.loadedAt < 60000) return;
  if (state.sheet) refreshSheet(); else load();
});

// Doar lățimea contează: în Safari, bara de adrese care se ascunde la
// derulare schimbă înălțimea și n-ar trebui să redeseneze nimic.
let resizeTimer = 0, lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return;
  lastWidth = window.innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    for (const c of [...charts]) {
      charts.delete(c);
      if (c.box.isConnected) drawBars(c.box, c.points);
    }
  }, 200);
});

// ─── Login ────────────────────────────────────────────────

function showLogin(message) {
  liveStop();
  $('#app').hidden = true;
  $('#sheet').hidden = true;
  $('#login').hidden = false;
  const err = $('#loginErr');
  err.textContent = message || '';
  err.hidden = !message;
}

function showApp(email) {
  state.email = email || '';
  $('#login').hidden = true;
  $('#app').hidden = false;
  liveStart();
}

// ─── Pe loc ───────────────────────────────────────────────
// Baza de date anunță canalul privat „admin” când se schimbă ceva (o sesizare
// nouă, un tichet, o eroare, starea unei sarcini Veghe). Anunțul nu duce
// conținut: panoul își citește din nou datele prin funcția admin. Dacă scrii
// ceva în clipa aceea, nu se atinge nimic, ca să nu pierzi textul: apare doar
// un mesaj. Dacă canalul nu merge, panoul rămâne cum era (↻ și revenirea în
// pagină). Ce s-a întâmplat cât conexiunea a fost căzută se ia la reconectare.
let liveChannel = null, liveTimer = 0, liveWasDown = false;

function liveBusyTyping() {
  const el = document.activeElement;
  return !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !!el.closest('#app, #sheet') && (el.value || '').length > 0;
}

function liveRefresh() {
  if ($('#app').hidden) return;
  if (document.visibilityState !== 'visible') { state.loadedAt = 0; return; }   // la revenire se reia singur
  if (liveBusyTyping()) { toast('Date noi. Apasă ↻ după ce termini de scris.'); return; }
  if (state.sheet) refreshSheet(); else load();
}

async function liveStart() {
  if (DEMO || !sb || liveChannel) return;
  const s = await session();
  if (!s) return;
  sb.realtime.setAuth(s.access_token);
  liveChannel = sb.channel('admin', { config: { private: true } })
    .on('broadcast', { event: 'schimbat' }, () => {
      clearTimeout(liveTimer);
      liveTimer = setTimeout(liveRefresh, 700);   // mai multe schimbări deodată, o singură citire
    })
    .subscribe(status => {
      if (status === 'SUBSCRIBED') {
        if (liveWasDown) liveRefresh();
        liveWasDown = false;
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        liveWasDown = true;
      }
    });
}

function liveStop() {
  clearTimeout(liveTimer);
  if (liveChannel && sb) sb.removeChannel(liveChannel);
  liveChannel = null;
}

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#loginBtn');
  btn.disabled = true;
  $('#loginErr').hidden = true;
  try {
    const { data, error } = await sb.auth.signInWithPassword({
      email: $('#loginEmail').value.trim(), password: $('#loginPass').value,
    });
    if (error) throw new Error(/invalid/i.test(error.message) ? 'Email sau parolă greșită.' : error.message);
    showApp(data.user.email);
    $('#view').replaceChildren();
    route();
  } catch (err) {
    showLogin(err.message);
  } finally {
    btn.disabled = false;
  }
});

(async function boot() {
  if ('serviceWorker' in navigator && !DEMO) navigator.serviceWorker.register('sw.js').catch(() => {});
  const s = await session();
  if (!s) { showLogin(); return; }
  showApp(s.user?.email);
  route();
})();
