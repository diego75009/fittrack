"use strict";
/* =====================================================================
   FitTrack · « coach » : réglages au premier lancement, écrans Mon concept,
   calcul de dépense, mes sources, animation de record, écran Aujourd'hui,
   barre du bas (Aujourd'hui · Musculation · Profil).
   Se charge après index.html : réutilise h(), api(), putDoc(), S, D…
   ===================================================================== */

/* ---------------- profil ---------------- */
const CP_KEY = 'coach:profile';
const CP_DEF = { name: '', sex: 'h', age: '', height: '', kg: '', bf: '', sessions: 3, phase: 'search', steps: 15000, kcal: null, kcalManual: false,
  P: null, L: null, F: null, macroManual: false, water: 2, record: 'choc', nutriDone: false, trainDone: false };
const coachDoc = () => { const d = D.settings.get(CP_KEY); return d && !d.deleted ? d.data : null; };
const coach = () => ({ ...CP_DEF, ...(coachDoc() || {}) });
const saveCoach = p => putDoc('settings', CP_KEY, p);

const PHASES = [
  ['search', 'Recherche de maintenance optimisée', 'Trouver ma maintenance optimisée', 0],
  ['cut', 'Descente calorique', 'Perdre du gras en mangeant moins', -200],
  ['up', 'Remontée calorique', 'Perdre du gras en mangeant plus', -200],
  ['reverse', 'Régime inversé', 'Combler le déficit jusqu’à maintenance', -200],
  ['bulk', 'Prise de masse', 'Prendre du poids', 200],
  ['maint', 'Maintenance', 'Vivre à ma maintenance optimisée', 0],
];
const phaseOf = k => PHASES.find(x => x[0] === k) || PHASES[0];

/* ---------------- calcul (voir « Mes sources ») ---------------- */
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const r10 = x => Math.round(x / 10) * 10;
function bodyOf(p) {
  const kg = lastKg() || num(p.kg), ht = num(p.height), age = num(p.age), male = p.sex !== 'f';
  if (!kg || !ht) return null;
  const bmi = kg / ((ht / 100) ** 2);
  const bfEst = age ? clamp(1.2 * bmi + 0.23 * age - 10.8 * (male ? 1 : 0) - 5.4, male ? 8 : 15, male ? 40 : 50) : null;
  const bf = num(p.bf) ?? bfEst;
  const devine = (male ? 50 : 45.5) + 2.3 * Math.max(0, (ht - 152.4) / 2.54);
  return { kg, ht, age, male, bmi, bf, bfEst, devine, ref: bmi >= 25 ? devine : kg };
}
function expenditure(p, steps) {
  const b = bodyOf(p); if (!b || b.bf === null) return null;
  const lbm = b.kg * (1 - b.bf / 100);
  const rmr = 370 + 21.6 * lbm;                                     // Katch-McArdle
  const neat = 0.2 * rmr;                                           // vie quotidienne hors marche
  const km = (steps ?? num(p.steps) ?? 0) * (b.male ? 0.415 : 0.413) * b.ht / 100 / 1000;
  const walk = 0.5 * b.kg * km;                                     // 0,5 kcal / kg / km
  const train = (5 - 1) * b.kg * (num(p.sessions) || 0) / 7;         // 1 h à 5 METs, ramenée par jour
  const total = (rmr + neat + walk + train) / 0.9;                  // digestion = 10 % du total
  return { rmr, neat, walk, train, tef: total * 0.1, total };
}
const suggestedKcal = p => { const e = expenditure(p); return e ? r10(e.total + phaseOf(p.phase)[3]) : null; };
const kcalOf = p => (p.kcalManual && num(p.kcal)) || suggestedKcal(p) || num(p.kcal) || null;
function adviceMacros(p, kcal) {
  const b = bodyOf(p);
  if (!kcal) return null;
  if (!b) return { P: Math.round(kcal * .2 / 4), L: Math.round(kcal * .3 / 9), F: Math.round(15 * kcal / 1000) };
  const gpk = Math.min(2, 1 + (num(p.sessions) || 0) / 3);
  return { P: Math.round(b.ref * gpk), L: Math.round(b.ref * lipidGpk(p)), F: Math.round(15 * kcal / 1000) };
}
function macrosOf(p) {
  const kcal = kcalOf(p), adv = adviceMacros(p, kcal);
  if (!kcal || !adv) return null;
  const m = p.macroManual && num(p.P) !== null ? { P: num(p.P), L: num(p.L) ?? adv.L, F: num(p.F) ?? adv.F } : adv;
  return { ...m, C: Math.max(0, Math.round((kcal - 4 * m.P - 9 * m.L) / 4)), kcal, adv };
}
// Dépense lue sur les données : apport moyen − pente des pesées × 7700 (14 jours, ≥ 4 pesées)
function dataExpenditure(end = today()) {
  const lo = addDays(end, -13), ws = S.weights.filter(r => r.date >= lo && r.date <= end);
  const ks = []; for (let i = 0; i < 14; i++) { const dd = addDays(end, -i), k = dayData(dd).kcal ?? baseTarget(dd); if (k) ks.push(k); }
  if (ws.length < 4 || ks.length < 7 || !live('settings').some(x => x.key.startsWith('day:') && x.data && x.data.kcal != null && x.key.slice(4) >= lo)) return null;
  const xs = ws.map(r => dayNum(r.date)), ys = ws.map(r => r.kg), mx = mean(xs), my = mean(ys);
  const slope = sum(xs.map((x, i) => (x - mx) * (ys[i] - my))) / (sum(xs.map(x => (x - mx) ** 2)) || 1);
  if (Math.abs(slope * 7) / my > 0.015) return null;               // > 1,5 %/sem. : surtout de l'eau
  return r10(mean(ks) - slope * 7700);
}

/* ---------------- données du jour ---------------- */
const dayDoc = d => { const x = D.settings.get('day:' + d); return x && !x.deleted ? x.data : {}; };
function dayData(d) {
  const x = dayDoc(d), w = S.weights.find(r => r.date === d), ns = D.settings.get('nutri:steps');
  const steps = x.steps ?? (w && w.steps != null ? w.steps : null) ?? (ns && !ns.deleted && ns.data.date === d ? ns.data.steps : null);
  return { kg: w ? w.kg : null, why: w ? w.why : '', steps, kcal: x.kcal ?? null, workouts: S.workouts.filter(r => r.date === d) };
}
async function setDay(d, patch) {
  const cur = dayDoc(d), next = { ...cur, ...patch };
  Object.keys(next).forEach(k => next[k] === null && delete next[k]);
  const list = [['settings', 'day:' + d, next]];
  if ('steps' in patch && d === today() && patch.steps !== null) list.push(['settings', 'nutri:steps', { date: d, steps: patch.steps }]);
  await putDocs(list);
}
// La série : un jour compte quand tu atteins ton objectif de pas (celui de tes réglages).
// Tant que l'objectif du jour n'est pas atteint, la série tient jusqu'à minuit.
const stepGoal = () => num(coach().steps) || 15000;
const active = d => (dayData(d).steps || 0) >= stepGoal();
function streak() {
  let d = today(), n = 0; if (!active(d)) d = addDays(d, -1);
  while (active(d) && n < 3650) { n++; d = addDays(d, -1); }
  return n;
}
function streakInfo() {
  const n = streak(), done = active(today()), left = Math.max(0, stepGoal() - (dayData(today()).steps || 0));
  return { n, done, left, text: done ? `Objectif de pas atteint : ta série passe à ${n} jour${n > 1 ? 's' : ''}.`
    : n ? `Encore ${left} pas : ta série de ${n} jour${n > 1 ? 's' : ''} tient jusqu’à minuit.` : `Encore ${left} pas pour démarrer ta série.` };
}
const kcalGoal = d => { const p = nutriProfile(), base = num(p.base); if (!base) return null;
  const st = dayData(d).steps, ref = num(p.refSteps) || 15000; return Math.round(base + ((st ?? ref) - ref) * kcalPerStep()); };

/* ---------------- petits éléments ---------------- */
const SVG = (inner, cls) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); s.innerHTML = inner; return s; };
const I = {
  back: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', chev: '<path d="M9 6l6 6-6 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>', ext: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M10 14l6-6M11 8h5v5"/>',
  dumb: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  flame: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 1.5.8 2.5 2 2.5-1-3 0-6 1-8z"/>',
};
// durée en minutes → « 45 min » ou « 1 h 05 »
const fmtDur = m => { m = Math.max(0, Math.round(m)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${pad(m % 60)}`; };
const circBtn = (icon, fn, label) => h('button', { type: 'button', class: 'circ', onclick: fn, 'aria-label': label }, SVG(I[icon]));
const segBar = (n, i) => h('div', { class: 'segs' }, Array.from({ length: n }, (_, k) => h('i', { class: k <= i ? 'on' : '' })));
const cta = (t, fn, cls) => h('button', { type: 'button', class: 'cta ' + (cls || ''), onclick: fn }, t);
const disclaimer = t => h('div', { class: 'disc' }, h('p', {}, t), h('button', { type: 'button', class: 'ib', 'aria-label': 'Mes sources', onclick: openSources }, SVG(I.info)));
function sheet(title, value, unit, onSave, o = {}) {
  const inp = h('input', { inputmode: o.text ? 'text' : 'decimal', value: value ?? '', placeholder: o.ph || '' });
  const close = () => ov.remove();
  const save = () => {
    const raw = inp.value.trim(); if (o.text) { close(); return onSave(raw); }
    const v = raw === '' ? null : num(raw.replace(/\s/g, ''));
    if (raw !== '' && (v === null || v < (o.min ?? 0) || v > (o.max ?? 1e6))) return msg(`Valeur invalide (${o.min ?? 0}–${o.max ?? 1e6})`);
    close(); onSave(v);
  };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
  const ov = h('div', { class: 'sh-ov', onclick: e => { if (e.target === ov) close(); } },
    h('div', { class: 'sh' }, h('div', { class: 'sh-t' }, title), h('div', { class: 'sh-in slant' }, inp, h('span', {}, unit)),
      o.hint ? h('p', { class: 'muted it' }, o.hint) : '', cta('Enregistrer', save),
      o.extra ? cta(o.extra[0], () => { close(); o.extra[1](); }, 'ghost') : ''));
  document.body.append(ov); setTimeout(() => inp.focus(), 60);
}

/* ---------------- plein écran (réglages, concepts, sources) ---------------- */
function overlay(cls) {
  const ov = h('div', { class: 'ov ' + (cls || '') }); document.body.append(ov); document.body.classList.add('lock');
  ov.close = () => { ov.remove(); if (!document.querySelector('.ov')) document.body.classList.remove('lock'); };
  return ov;
}
