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
const active = d => { const x = dayData(d); return x.kg !== null || x.steps !== null || x.kcal !== null || x.workouts.length > 0; };
function streak() {
  let d = today(), n = 0; if (!active(d)) d = addDays(d, -1);
  while (active(d) && n < 3650) { n++; d = addDays(d, -1); }
  return n;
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

/* ====== Réglages alimentation (6 étapes) ====== */
function nutritionFlow(onDone, startAt = 0) {
  const p = coach(); if (!p.kg && lastKg()) p.kg = lastKg();
  const ov = overlay('flow'); let i = startAt;
  const steps = [stPhase, stYou, stBody, stActivity, stGoals, stWater], N = steps.length;
  const go = d => { i += d; draw(); ov.scrollTop = 0; };
  const finish = async () => {
    const m = macrosOf(p), kcal = kcalOf(p);
    p.nutriDone = true; if (!p.kcalManual) p.kcal = kcal;
    if (!num(p.maint)) { const e = expenditure(p); if (e) p.maint = r10(e.total); }
    p.phaseStart = p.phaseStart || today(); p.lastDecision = today();
    const np = { ...nutriProfile(), base: String(kcal || ''), refSteps: String(num(p.steps) || 15000), sex: p.sex, age: p.age, height: p.height, sessions: String(p.sessions) };
    await putDocs([['settings', CP_KEY, { ...p }], ['settings', 'nutri:profile', np]]);
    await loadAll(); ov.close(); onDone && onDone();
  };
  function head(title, closable) {
    return h('div', { class: 'f-head' }, h('div', { class: 'f-top' },
      i > 0 ? circBtn('back', () => go(-1), 'Retour') : closable ? circBtn('close', () => ov.close(), 'Fermer') : h('span', { class: 'circ-ph' }),
      h('div', { class: 'f-title' }, title), h('span', { class: 'circ-ph' })), segBar(N, i));
  }
  const ask = (q, s) => h('div', { class: 'ask' }, h('h3', { class: 'q' }, q), s ? h('p', { class: 'qs' }, s) : '');
  const next = (ok, label = 'Continuer') => h('div', { class: 'f-foot' }, cta(label, () => { const e = ok(); if (e) return msg(e); i === N - 1 ? finish() : go(1); }));
  function stPhase() {
    return [head('Phase', !!coachDoc()), ask('Dans quelle phase es-tu ?', 'Je reprends ta phase exactement où tu en es.'), h('div', { class: 'gap' }),
      h('div', { class: 'rows' }, PHASES.map(([k, t, s]) => h('button', { type: 'button', class: 'row pick' + (p.phase === k ? ' sel' : ''), onclick: () => { p.phase = k; go(1); } },
        h('div', {}, h('b', {}, t), h('small', {}, s)))))];
  }
  const field = (label, sub, key, unit, o = {}) => {
    const inp = h('input', { inputmode: o.text ? 'text' : 'decimal', value: p[key] ?? '', placeholder: o.ph || '', oninput: e => { p[key] = e.target.value.trim(); o.on && o.on(); } });
    return h('div', { class: 'row' }, h('div', {}, h('b', {}, label), sub ? h('small', {}, sub) : ''), h('label', { class: 'slant' + (o.wide ? ' wide' : '') }, inp, unit ? h('span', {}, unit) : ''));
  };
  function stYou() {
    const sx = k => h('button', { type: 'button', class: 'chip' + (p.sex === k ? ' sel' : ''), onclick: () => { p.sex = k; draw(); } }, k === 'h' ? 'Homme' : 'Femme');
    return [head('Toi'), ask('Parle-moi de toi.', 'Je calcule ta dépense à partir de ça.'),
      h('div', { class: 'rows' }, field('Prénom', 'pour te saluer', 'name', '', { text: true, wide: true, ph: 'Ton prénom' }),
        h('div', { class: 'row' }, h('div', {}, h('b', {}, 'Sexe'), h('small', {}, 'pour les formules')), h('div', { class: 'chips' }, sx('h'), sx('f'))),
        field('Âge', '', 'age', 'ans')),
      next(() => { const a = num(p.age); return !a || a < 14 || a > 100 ? 'Indique ton âge (14 à 100 ans)' : null; })];
  }
  function stBody() {
    const est = h('p', { class: 'note' });
    const upd = () => { const b = bodyOf({ ...p, bf: '' }); est.textContent = b && b.bfEst !== null ? `Sans mesure, je l’estime à ${fmt(b.bfEst, 0)} % (équation de Deurenberg). Un corps musclé est lu plus gras qu’il ne l’est : une mesure vaut toujours mieux.` : 'Sans mesure, je l’estime à partir de ta taille, ton poids et ton âge.'; };
    upd();
    return [head('Ton corps'), ask('Ton corps aujourd’hui.', 'Ton poids du matin, à jeun.'),
      h('div', { class: 'rows' }, field('Taille', '', 'height', 'cm', { on: upd }), field('Poids', lastKg() ? 'ta dernière pesée' : '', 'kg', 'kg', { on: upd }),
        field('Masse grasse', 'si tu la connais', 'bf', '%', { ph: '–' })), est,
      next(() => { const t = num(p.height), k = num(p.kg), bf = p.bf === '' ? 0 : num(p.bf);
        return !t || t < 120 || t > 230 ? 'Indique ta taille (120 à 230 cm)' : !k || k < 30 || k > 300 ? 'Indique ton poids (30 à 300 kg)' : bf === null || bf < 0 || bf > 60 ? 'Masse grasse invalide (3 à 60 %)' : null; })];
  }
  function stActivity() {
    const n = num(p.sessions) || 0;
    return [head('Activité'), ask('Combien de séances par semaine ?', 'Une séance, c’est environ une heure de musculation.'),
      h('div', { class: 'grid7' }, Array.from({ length: 8 }, (_, k) => h('button', { type: 'button', class: 'chip big' + (n === k ? ' sel' : ''), onclick: () => { p.sessions = k; draw(); } }, k === 7 ? '7+' : String(k)))),
      h('p', { class: 'note' }, n >= 3 ? 'Avec trois séances ou plus, je te propose 2 g de protéines par kg.' : `Je te propose ${fmt(Math.min(2, 1 + n / 3), 1)} g de protéines par kg.`),
      next(() => null)];
  }
  function stGoals() {
    const kcal = kcalOf(p), m = macrosOf(p), e = expenditure(p), dx = dataExpenditure();
    const setMacro = (k, v) => { if (!p.macroManual) { const a = m.adv; p.P = a.P; p.L = a.L; p.F = a.F; } p.macroManual = true; p[k] = v; carbs.textContent = fmt(macrosOf(p).C, 0); note.textContent = MANUAL; reset.hidden = false; };
    const MANUAL = 'Réglées à la main : je garde tes protéines, tes lipides et tes fibres, et tes glucides prennent le reste de tes calories.';
    const note = h('p', { class: 'note' }, p.macroManual ? MANUAL : 'Conseillées pour toi : tes glucides prennent le reste de tes calories.');
    const carbs = h('b', { class: 'num' }, m ? fmt(m.C, 0) : '–');
    const mIn = (label, k) => h('div', { class: 'row' }, h('b', {}, label), h('label', { class: 'slant' },
      h('input', { inputmode: 'numeric', value: m ? String(m[k]) : '', oninput: ev => { const v = num(ev.target.value); if (v !== null && v >= 0 && v < 1000) setMacro(k, v); } }), h('span', {}, 'g')));
    const reset = cta('Reprendre les macros conseillées', () => { p.macroManual = false; p.P = p.L = p.F = null; draw(); }, 'ghost');
    reset.hidden = !p.macroManual;
    const link = (label, sub, val, unit, fn) => h('button', { type: 'button', class: 'row link', onclick: fn },
      h('div', {}, h('b', {}, label), h('small', {}, sub)), h('span', { class: 'rv' }, h('b', { class: 'num' }, val), ' ', unit), SVG(I.chev, 'chev'));
    return [head('Objectifs'),
      h('div', { class: 'rows' },
        link('Pas', 'ton cap pratique', fmt(num(p.steps) || 15000, 0).replace(/\s/g, ''), 'pas', () => sheet('Ton cap de pas', p.steps, 'pas', v => { p.steps = v ?? 15000; draw(); }, { min: 1000, max: 40000, hint: 'Je situe le cap pratique entre 12000 et 20000 pas par jour.' })),
        link('Calories', 'ce que tu manges aujourd’hui', kcal ? String(kcal) : '–', 'kcal', () => sheet('Tes calories', kcal, 'kcal', v => { if (v === null) { p.kcalManual = false; p.kcal = null; } else { p.kcalManual = true; p.kcal = Math.round(v); } draw(); },
          { min: 800, max: 8000, hint: (e ? `Ta dépense estimée : ${fmt(r10(e.total), 0)} kcal` + (phaseOf(p.phase)[3] ? `, ${phaseOf(p.phase)[1].toLowerCase()} ${sign(phaseOf(p.phase)[3], 0)} kcal` : '') + '.' : '') + (dx ? ` Lue sur tes données : ${fmt(dx, 0)} kcal.` : ''),
            extra: p.kcalManual ? ['Reprendre mon calcul', () => { p.kcalManual = false; p.kcal = null; draw(); }] : null })),
        note, mIn('Protéines', 'P'), mIn('Lipides', 'L'),
        h('div', { class: 'row' }, h('div', {}, h('b', {}, 'Glucides'), h('small', {}, 'le reste de tes calories')), h('span', { class: 'rv' }, carbs, ' g')),
        mIn('Fibres', 'F')),
      m ? h('p', { class: 'note' }, `Mon conseil : ${m.adv.P} g de protéines, ${m.adv.L} g de lipides, ${m.adv.F} g de fibres.`) : '', reset,
      disclaimer('Je te donne des repères, pas un avis médical. Si tu as un souci de santé, une grossesse ou un trouble alimentaire, parles-en d’abord à un médecin.'),
      next(() => kcal ? null : 'Il me manque tes calories')];
  }
  function stWater() {
    const l = num(p.water) || 2, glasses = h('small', {}, `${fmt(l * 4, 0)} verres de 250 ml`);
    return [head('Eau'), ask('Combien d’eau par jour ?', 'Je te propose 2 litres au départ, tu changes à ton gré.'),
      h('div', { class: 'rows' }, h('div', { class: 'row' }, h('div', {}, h('b', {}, 'Eau'), glasses),
        h('label', { class: 'slant' }, h('input', { inputmode: 'decimal', value: String(l).replace('.', ','), oninput: ev => { const v = num(ev.target.value); if (v && v > 0 && v < 10) { p.water = v; glasses.textContent = `${fmt(v * 4, 0)} verres de 250 ml`; } } }), h('span', {}, 'L')))),
      h('p', { class: 'note' }, 'Les apports de référence européens sont de 2 litres par jour pour une femme et 2,5 litres pour un homme, eau des aliments comprise.'),
      next(() => null, 'Terminer')];
  }
  function draw() { ov.replaceChildren(h('div', { class: 'f-in' }, steps[i]())); }
  draw();
}

/* ====== Mon concept ====== */
function conceptScreen(o) {
  const ov = overlay('concept'); let t = 0;
  const box = h('div', { class: 'cbox' }), tabs = h('div', { class: 'ctabs' });
  const drawTab = () => {
    tabs.replaceChildren(...o.tabs.map((x, k) => h('button', { type: 'button', class: k === t ? 'on' : '', onclick: () => { t = k; drawTab(); } }, x.label)));
    const x = o.tabs[t];
    box.replaceChildren(h('p', { class: 'cb-h' }, ...x.head), ...x.rows.map(([a, b]) => h('div', { class: 'cb-r' }, h('span', {}, a), h('b', {}, b))), x.foot ? h('p', { class: 'cb-f' + (x.footBig ? ' big' : '') }, ...x.foot) : '');
  };
  drawTab();
  const end = () => { ov.close(); o.onDone && o.onDone(); };
  ov.append(h('div', { class: 'c-hero', style: o.media ? `background-image:url(${o.media})` : '' },
      h('div', { class: 'c-hero-in' }, o.eyebrow ? h('div', { class: 'eyebrow' }, o.eyebrow) : '', h('h2', { class: 'c-title' }, ...o.title), h('div', { class: 'c-sub' }, o.sub))),
    h('div', { class: 'c-stats' }, o.stats.map(([k, v, u, s]) => h('div', {}, h('div', { class: 'cs-k' }, k), h('div', { class: 'cs-v' }, v, u ? h('span', {}, ' ' + u) : ''), s ? h('div', { class: 'cs-s' }, s) : ''))),
    h('div', { class: 'c-body' }, h('p', { class: 'say' }, o.intro), h('p', { class: 'say xl' }, h('em', { style: `color:${o.color}` }, o.accent), o.rest), h('p', { class: 'qs' }, o.tagline),
      o.lead ? h('p', { class: 'say' }, o.lead) : '', tabs, box,
      disclaimer('Je ne suis pas un dispositif médical : ces chiffres sont des estimations, pas un avis médical.'),
      cta('Continuer', end), o.later ? cta('Pas maintenant', () => { ov.close(); o.later(); }, 'ghost') : ''));
}
const dash = s => s.replace(/-/g, ' – ');
function nutritionConcept(onDone) {
  conceptScreen({ eyebrow: 'Maintenant que vous avez fait vos réglages', title: ['Bienvenue dans', h('br'), 'l’alimentation'], sub: 'Mon concept de l’alimentation',
    stats: [['Protéines', dash('1.6-2.2'), 'g/kg'], ['Lipides', dash('0.8-1.2'), 'g/kg'], ['Fibres', '15', 'g / 1000 kcal']],
    intro: 'Avant tout, je t’explique comment je pense l’alimentation.', accent: 'Tes calories d’abord', rest: ', la répartition des macros ensuite.', color: 'var(--teal)',
    tagline: 'Je te recommande les deux, mais le respect de ton total calorique passe toujours en premier.',
    tabs: [
      { label: 'Les macronutriments', head: [h('b', {}, 'Par jour'), ', selon ton poids de corps :'],
        rows: [['Protéines', dash('1.6-2.2') + ' g/kg'], ['Lipides', dash('0.8-1.2') + ' g/kg'], ['Fibres', '15 g / 1000 kcal'], ['Glucides', 'le reste']],
        footBig: true, foot: ['Plus ton déficit se creuse, plus tu peux te permettre de ', h('b', {}, 'descendre tes lipides'), ' au fur et à mesure, jusqu’à 0.8 g/kg en fin de descente.'] },
      { label: 'La règle d’ajustement', head: [h('b', {}, 'Par palier'), ', selon ton poids :'],
        rows: [['Un palier', '200 kcal'], ['Soit', '50 g de glucides'], ['Descente', '0.5 – 1 %/sem.'], ['Prise de masse', '+200 kcal']],
        footBig: true, foot: ['Je ne change ton palier que quand ', h('b', {}, 'ton poids me le dit'), ' : il stagne en descente, il ne monte pas en recherche de maintenance.'] },
      { label: 'La régulation', head: [h('b', {}, 'Sur la semaine'), ', je lis tes calories :'],
        rows: [['En total', 'sur 7 jours'], ['En moyenne', 'par jour'], ['Un écart', 'se régule'], ['Par jour, au plus', '¼ – ½ journée']],
        footBig: true, foot: ['Un écart se rattrape ', h('b', {}, 'sur les jours suivants'), ', jamais d’un coup.'] }],
    onDone });
}
function trainingConcept(onDone, later) {
  conceptScreen({ title: ['Bienvenue dans', h('br'), 'l’entraînement'], sub: 'Mon concept d’entraînement',
    stats: [['Le volume', dash('6-12'), 'séries', 'Modéré'], ['Répétitions', dash('5-15')], ['Effort', dash('0-2'), 'RIR']],
    intro: 'Avant tout, je t’explique comment je pense l’entraînement.', accent: 'Aime', rest: ' ton entraînement.', color: 'var(--orange)',
    tagline: 'C’est comme ça que tu le feras bien, et longtemps.', lead: 'Je règle ton entraînement avec trois choses : le volume, l’intensité et la fréquence.',
    tabs: [
      { label: 'Le volume', head: ['En séries, ', h('b', {}, 'par muscle et par semaine'), ' :'], rows: [['Maintenance', dash('3-5') + ' séries'], ['Modéré', dash('6-12') + ' séries'], ['Priorité', '13+ séries']], foot: ['Tout ne peut pas être prioritaire.'] },
      { label: 'L’intensité', head: [h('b', {}, 'Par série'), ' :'], rows: [['Répétitions', dash('5-15')], ['Effort', dash('0-2') + ' RIR']], foot: ['Le RIR, ce sont les répétitions que tu gardes en réserve à la fin de la série.'] },
      { label: 'Le repos', head: [h('b', {}, 'Entre deux séries'), ', selon l’exercice :'], rows: [['Isolation', '1 min 30 – 2 min'], ['Polyarticulaire', dash('3-5') + ' min']] }],
    onDone, later });
}

/* ====== Animation de record ====== */
const RECORDS = [['choc', 'Choc', 'Une onde de choc, en plein écran.'], ['stade', 'Stade', 'L’ambiance du stade, la vraie.'], ['none', 'Aucune', 'Je ne joue rien.']];
function sfx(kind) {
  try {
    wakeAudio(); if (!AC) return; const t = AC.currentTime, out = AC.createGain(); out.gain.value = .9; out.connect(AC.destination);
    if (kind === 'choc') {
      const o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(38, t + .5);
      g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(.001, t + .7); o.connect(g); g.connect(out); o.start(t); o.stop(t + .75);
      [[784, .12], [1175, .22]].forEach(([f, d]) => { const s = AC.createOscillator(), sg = AC.createGain(); s.type = 'triangle'; s.frequency.value = f; sg.gain.setValueAtTime(0, t + d); sg.gain.linearRampToValueAtTime(.25, t + d + .02); sg.gain.exponentialRampToValueAtTime(.001, t + d + .6); s.connect(sg); sg.connect(out); s.start(t + d); s.stop(t + d + .65); });
    } else if (kind === 'stade') {
      const len = 3.2, buf = AC.createBuffer(1, AC.sampleRate * len, AC.sampleRate), ch = buf.getChannelData(0);
      for (let k = 0; k < ch.length; k++) ch[k] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(k / AC.sampleRate * 23));
      const n = AC.createBufferSource(), bp = AC.createBiquadFilter(), g = AC.createGain(); n.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = .6;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.55, t + .5); g.gain.setValueAtTime(.55, t + 2); g.gain.linearRampToValueAtTime(0, t + len);
      n.connect(bp); bp.connect(g); g.connect(out); n.start(t);
      [[0, .55], [.65, 1.4]].forEach(([d, l]) => [233, 294, 349].forEach(f => { const o = AC.createOscillator(), og = AC.createGain(); o.type = 'sawtooth'; o.frequency.value = f;
        og.gain.setValueAtTime(0, t + d); og.gain.linearRampToValueAtTime(.07, t + d + .04); og.gain.setValueAtTime(.07, t + d + l - .05); og.gain.linearRampToValueAtTime(0, t + d + l); o.connect(og); og.connect(out); o.start(t + d); o.stop(t + d + l + .02); }));
    }
    if (navigator.vibrate) navigator.vibrate(kind === 'choc' ? [60, 40, 180] : [80, 60, 80, 60, 200]);
  } catch (e) { }
}
function sparkles(host, n) {
  for (let k = 0; k < n; k++) host.append(h('i', { class: 'spk', style: `left:${Math.random() * 100}%;top:${Math.random() * 100}%;animation-delay:${(Math.random() * 1.6).toFixed(2)}s;font-size:${8 + Math.random() * 16}px` }, '✦'));
}
function playRecord(rec, kind) {
  kind = kind || coach().record; if (kind === 'none') return;
  const ov = h('div', { class: 'rec rec-' + kind, onclick: () => ov.remove() }, h('div', { class: 'rec-glow' }),
    h('div', { class: 'rec-band' }, h('div', { class: 'rec-k' }, '★ RECORD'), h('div', { class: 'rec-v' }, `${rec.reps} × ${fmt(rec.weight, 2)} kg`)));
  sparkles(ov, 22);
  if (kind === 'stade') for (let k = 0; k < 60; k++) ov.append(h('i', { class: 'conf', style: `left:${Math.random() * 100}%;background:${['#f3d36b', '#f0973a', '#f3eee4', '#5fb8b1'][k % 4]};animation-delay:${(Math.random() * .8).toFixed(2)}s;animation-duration:${(1.8 + Math.random() * 1.4).toFixed(2)}s` }));
  document.body.append(ov); sfx(kind);
  setTimeout(() => ov.classList.add('out'), 3200); setTimeout(() => ov.remove(), 3700);
}
function recordFlow(onDone, steps = 1) {
  const p = coach(), ov = overlay('flow');
  const draw = () => ov.replaceChildren(h('div', { class: 'f-in' },
    h('div', { class: 'f-head' }, h('div', { class: 'f-top' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Record'), h('span', { class: 'circ-ph' })), segBar(steps, steps - 1)),
    h('div', { class: 'ask' }, h('h3', { class: 'q' }, 'Quelle animation veux-tu pour un record ?'), h('p', { class: 'qs' }, 'Quand tu bats un record, je joue une animation. Touche une animation pour la voir.')),
    h('div', { class: 'gap' }),
    h('div', { class: 'rows' }, RECORDS.map(([k, t, s]) => h('button', { type: 'button', class: 'row pick' + (p.record === k ? ' sel' : ''), onclick: () => { p.record = k; draw(); playRecord({ reps: 8, weight: 80 }, k); } },
      h('div', {}, h('b', {}, t), h('small', {}, s))))),
    h('p', { class: 'note' }, 'Tu pourras la changer dans Profil › Musculation.'),
    h('div', { class: 'f-foot' }, cta('C’est parti', async () => { await saveCoach({ ...coach(), record: p.record, trainDone: true }); ov.close(); onDone && onDone(); }))));
  draw();
}

/* ====== Mes sources ====== */
const SRC = [
  ['La dépense estimée (le calcul)', [
    'Ta dépense d’une journée est la somme de cinq parts, à partir de ton poids, ta taille, ton sexe, ton % de masse grasse, tes pas et tes séances.',
    ['Métabolisme de repos', ' : Katch-McArdle, sur la masse maigre : 370 + 21,6 × masse maigre (kg).'],
    ['Digestion', ' : 10 % de la dépense totale (effet thermique d’une alimentation mixte).'],
    ['Vie quotidienne hors marche', ' : 20 % du métabolisme de repos.'],
    ['Marche', ' : 0,5 kcal par kg et par km ; longueur de pas 0,415 × taille (homme), 0,413 × taille (femme).'],
    ['Musculation', ' : une séance d’une heure à 5 METs, soit (5 − 1) × poids (kg) kcal par séance, ramenée par jour.']], [
    ['Cunningham JJ. A reanalysis of the factors influencing basal metabolic rate in normal adults. Am J Clin Nutr, 1980.', 'doi:10.1093/ajcn/33.11.2372'],
    ['Tinsley GM et al. Resting metabolic rate in muscular physique athletes: validity of existing methods and development of new prediction equations. Appl Physiol Nutr Metab, 2019.', 'doi:10.1139/apnm-2018-0412'],
    ['Westerterp KR. Diet induced thermogenesis. Nutr Metab, 2004.', 'doi:10.1186/1743-7075-1-5'],
    ['FAO/WHO/UNU. Human energy requirements, 2004 (méthode factorielle, niveaux d’activité physique).', 'www.fao.org', 'https://www.fao.org/4/y5686e/y5686e00.htm'],
    ['American College of Sports Medicine. ACSM’s Guidelines for Exercise Testing and Prescription (équations métaboliques de la marche).', 'www.acsm.org', 'https://www.acsm.org'],
    ['Hoeger WWK et al. One-mile step count at walking and running speeds. ACSM’s Health & Fitness Journal, 2008.', 'doi:10.1249/01.FIT.0000298459.30006.8d'],
    ['Herrmann SD et al. 2024 Adult Compendium of Physical Activities. J Sport Health Sci, 2024 (codes 02050–02052).', 'doi:10.1016/j.jshs.2023.10.010']]],
  ['La dépense lue sur tes données', [
    'Sur une fenêtre de jours notés, ta dépense est ton apport moyen moins l’énergie que la variation de ton poids représente : la pente de tes pesées (au moins 4 pesées sur 14 jours) × 7700 kcal par kg.',
    'Au-delà de 1,5 % du poids par semaine, la variation est surtout de l’eau : je ne donne pas de chiffre.'], [
    ['Wishnofsky M. Caloric equivalents of gained or lost weight. Am J Clin Nutr, 1958.', 'doi:10.1093/ajcn/6.5.542'],
    ['Hall KD. What is the required energy deficit per unit weight loss? Int J Obes, 2008.', 'doi:10.1038/sj.ijo.0803720'],
    ['Helms ER, Aragon AA, Fitschen PJ. Evidence-based recommendations for natural bodybuilding contest preparation: nutrition and supplementation. J Int Soc Sports Nutr, 2014.', 'doi:10.1186/1550-2783-11-20']]],
  ['Le % de masse grasse estimé', [
    'Quand tu ne connais pas ton % de masse grasse, je l’estime par l’équation de Deurenberg : 1,20 × IMC + 0,23 × âge − 10,8 × (1 pour un homme, 0 pour une femme) − 5,4, borné entre 8 et 40 % pour un homme, 15 et 50 % pour une femme.',
    'Un corps musclé est lu plus gras qu’il ne l’est : une mesure (impédancemètre, DEXA) vaut toujours mieux.'], [
    ['Deurenberg P, Weststrate JA, Seidell JC. Body mass index as a measure of body fatness: age- and sex-specific prediction formulas. Br J Nutr, 1991.', 'doi:10.1079/BJN19910073']]],
  ['Les repères du corps', [
    ['Poids de référence', ' : je montre le poids idéal comme une fourchette, celle des formules de Hamwi, Devine, Robinson et Miller pour ta taille et ton sexe. Pour un corps en surpoids, je compte les protéines et les lipides sur le poids de Devine (50 kg pour un homme, 45,5 kg pour une femme à 1,52 m, plus 2,3 kg par pouce de 2,54 cm au-dessus) plutôt que sur le poids réel.'],
    ['IMC', ' : poids (kg) ÷ taille (m)², lu avec les seuils adultes de l’OMS : moins de 18,5 maigreur, de 18,5 à 25 normal, de 25 à 30 surpoids, 30 et plus obésité.'],
    ['Potentiel musculaire', ' : le poids le plus lourd qu’une taille peut porter en muscle sans dopage. Homme : taille (cm) − 100 en kg, à 5–6 % de masse grasse, et environ 5 % de plus à 10 %. Femme : un indice de masse non grasse (FFMI) de 21 kg/m², lu à 15 % et à 20 % de masse grasse. C’est un ordre de grandeur, pas une limite physiologique.']], [
    ['Hamwi GJ. Therapy: changing dietary concepts. In : Danowski TS (dir.), Diabetes Mellitus: Diagnosis and Treatment, vol. 1. American Diabetes Association, 1964.'],
    ['Devine BJ. Gentamicin therapy. Drug Intell Clin Pharm, 1974 ; 8:650–655.'],
    ['Robinson JD et al. Determination of ideal body weight for drug dosage calculations. Am J Hosp Pharm, 1983 ; 40:1016–1019.'],
    ['Miller DR et al. Determining ideal body weight. Am J Hosp Pharm, 1983 ; 40:1622.'],
    ['Pai MP, Paloucek FP. The origin of the « ideal » body weight equations. Ann Pharmacother, 2000.', 'doi:10.1345/aph.19381'],
    ['Organisation mondiale de la santé. Obesity: preventing and managing the global epidemic. WHO Technical Report Series 894, 2000.', 'iris.who.int', 'https://iris.who.int/handle/10665/42330'],
    ['Berkhan M. Maximum muscular potential of drug-free athletes. Leangains, 2010.', 'leangains.com', 'https://leangains.com'],
    ['Kouri EM et al. Fat-Free Mass Index in Users and Nonusers of Anabolic-Androgenic Steroids. Clin J Sport Med, 1995.', 'doi:10.1097/00042752-199510000-00003']]],
  ['Les macronutriments', [
    ['Mon concept', ' : protéines 1,6 à 2,2 g par kg, lipides 0,8 à 1,2 g par kg (jusqu’à 0,8 g par kg en fin de descente), fibres 15 g pour 1000 kcal, glucides le reste de l’énergie (4 kcal par gramme de protéines ou de glucides, 9 par gramme de lipides).'],
    ['Ce que je te propose', ' : protéines de 1 g par kg sans entraînement à 2 g par kg avec trois séances ou plus par semaine, lipides 1 g par kg, glucides le reste, fibres 15 g pour 1000 kcal. Sans poids connu : 20 % de protéines, 30 % de lipides, 50 % de glucides. Pour un corps en surpoids, je compte les grammes par kg sur le poids de référence.']], [
    ['Morton RW et al. A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength in healthy adults. Br J Sports Med, 2018 (plateau vers 1,6 g/kg, jusqu’à 2,2 g/kg).', 'doi:10.1136/bjsports-2017-097608'],
    ['Jäger R et al. International Society of Sports Nutrition Position Stand: protein and exercise. J Int Soc Sports Nutr, 2017.', 'doi:10.1186/s12970-017-0177-8'],
    ['Helms ER et al. 2014 (lipides 15 à 30 % de l’énergie en préparation).', 'doi:10.1186/1550-2783-11-20'],
    ['Institute of Medicine. Dietary Reference Intakes for Energy, Carbohydrate, Fiber, Fat, Fatty Acids, Cholesterol, Protein, and Amino Acids. National Academies Press, 2005.', 'doi:10.17226/10490']]],
  ['La méthode des paliers', [
    ['Ta maintenance optimisée', ' est le plus haut apport calorique avec lequel ton poids reste stable. Je la cherche en montant par paliers de 200 kcal (50 g de glucides) tant que ton poids ne monte pas.'],
    [['La descente', ' part de ta maintenance − 200 kcal et ne descend d’un palier que quand ton poids stagne, pour rester autour de 0,5 à 1 % du poids par semaine. '], ['La remontée', ' après une descente se fait par paliers de +200 kcal. '], ['La prise de masse', ' se fait à ta maintenance + 200 kcal, sur 4 à 8 mois, avec un point tous les 28 jours. '], ['Le Reset', ' (une descente puis une remontée sur 4 à 6 semaines) et '], ['la pause', ' (diet break) répondent à la fatigue d’un déficit.']],
    'Je lis tes calories en total et en moyenne sur la semaine : un écart se régule sur les jours suivants, d’un quart à une demi-journée au plus par jour.',
    'Le pas de 200 kcal, ces durées et la régulation sont des choix de ma méthode ; les publications ci-dessous en fondent le principe.'], [
    ['Helms ER et al. 2014 (0,5 à 1 % du poids par semaine pour garder le muscle).', 'doi:10.1186/1550-2783-11-20'],
    ['Trexler ET, Smith-Ryan AE, Norton LE. Metabolic adaptation to weight loss: implications for the athlete. J Int Soc Sports Nutr, 2014.', 'doi:10.1186/1550-2783-11-7'],
    ['Byrne NM et al. Intermittent energy restriction improves weight loss efficiency in obese men: the MATADOR study. Int J Obes, 2018.', 'doi:10.1038/ijo.2017.206'],
    ['Iraki J et al. Nutrition Recommendations for Bodybuilders in the Off-Season: A Narrative Review. Sports, 2019.', 'doi:10.3390/sports7070154'],
    ['Forbes GB. Body fat content influences the body composition response to nutrition and exercise. Ann N Y Acad Sci, 2000.', 'doi:10.1111/j.1749-6632.2000.tb06482.x'],
    ['Hall KD. Body fat and fat-free mass inter-relationships: Forbes’s theory revisited. Br J Nutr, 2007.', 'doi:10.1017/S0007114507691946']]],
  ['Les pas', [
    'Ton cap de pas est un objectif quotidien que tu choisis ; je situe le cap pratique entre 12000 et 20000 pas par jour : au-delà, la marche prend une place que peu de journées tiennent, et il est possible de trop marcher.',
    'Les bénéfices pour la santé augmentent avec les pas puis se stabilisent autour de 8000 à 10000 pas par jour chez l’adulte.'], [
    ['Tudor-Locke C et al. How many steps/day are enough? for adults. Int J Behav Nutr Phys Act, 2011.', 'doi:10.1186/1479-5868-8-79'],
    ['Paluch AE et al. Daily steps and all-cause mortality: a meta-analysis of 15 international cohorts. Lancet Public Health, 2022.', 'doi:10.1016/S2468-2667(21)00302-9']]],
  ['L’entraînement', [
    ['Mon concept d’entraînement', ' : par muscle et par semaine, 3 à 5 séries pour l’entretenir, 6 à 12 pour le faire progresser, 13 et plus pour une priorité ; des séries de 5 à 15 répétitions, arrêtées à 0 à 2 répétitions de l’échec (RIR) ; 1 min 30 à 2 min de repos sur un exercice d’isolation, 3 à 5 min sur un exercice polyarticulaire.']], [
    ['Schoenfeld BJ, Ogborn D, Krieger JW. Dose-response relationship between weekly resistance training volume and increases in muscle mass: a systematic review and meta-analysis. J Sports Sci, 2017.', 'doi:10.1080/02640414.2016.1210197'],
    ['Schoenfeld BJ et al. Strength and Hypertrophy Adaptations Between Low- vs. High-Load Resistance Training: A Systematic Review and Meta-analysis. J Strength Cond Res, 2017.', 'doi:10.1519/JSC.0000000000002200'],
    ['Refalo MC et al. Influence of Resistance Training Proximity-to-Failure on Skeletal Muscle Hypertrophy: A Systematic Review with Meta-analysis. Sports Med, 2023.', 'doi:10.1007/s40279-022-01784-y'],
    ['Schoenfeld BJ et al. Longer Interset Rest Periods Enhance Muscle Strength and Hypertrophy in Resistance-Trained Men. J Strength Cond Res, 2016.', 'doi:10.1519/JSC.0000000000001272'],
    ['Grgic J et al. The effects of short versus long inter-set rest intervals in resistance training on measures of muscle hypertrophy: A systematic review. Eur J Sport Sci, 2017.', 'doi:10.1080/17461391.2017.1340524']]],
  ['Les minéraux et vitamines', [
    'Je montre les minéraux et vitamines en % des valeurs nutritionnelles de référence de l’Union européenne, celles des étiquettes ; les macronutriments et les fibres en % de tes objectifs.'], [
    ['Règlement (UE) n° 1169/2011 du Parlement européen et du Conseil du 25 octobre 2011 concernant l’information des consommateurs sur les denrées alimentaires, annexe XIII.', 'eur-lex.europa.eu', 'https://eur-lex.europa.eu/eli/reg/2011/1169/oj']]],
  ['Les images', [
    'Les silhouettes de muscles viennent de react-body-highlighter (licence MIT, © 2020 GV79). Les photos d’exercices viennent de free-exercise-db (domaine public).'], [
    ['react-body-highlighter, licence MIT.', 'github.com/giavinh79/react-body-highlighter', 'https://github.com/giavinh79/react-body-highlighter'],
    ['free-exercise-db, domaine public (Unlicense).', 'github.com/yuhonas/free-exercise-db', 'https://github.com/yuhonas/free-exercise-db']]],
  ['L’eau', [
    'Je te propose au départ 2 litres d’eau par jour (8 verres de 250 ml), que tu changes à ton gré. Les apports de référence européens sont de 2 litres par jour pour une femme et 2,5 litres pour un homme, eau des aliments comprise.'], [
    ['EFSA Panel on Dietetic Products, Nutrition, and Allergies. Scientific Opinion on Dietary Reference Values for water. EFSA Journal, 2010.', 'doi:10.2903/j.efsa.2010.1459']]],
];
function sourcesBody() {
  const para = x => typeof x === 'string' ? h('p', { class: 'sp' }, x)
    : Array.isArray(x[0]) ? h('p', { class: 'sp' }, x.map(([b, t]) => [h('b', {}, b), t])) : h('p', { class: 'sp' }, h('b', {}, x[0]), x[1]);
  const ref = ([t, label, url]) => h('div', { class: 'ref' }, h('p', {}, t), label ? h('a', { href: url || 'https://doi.org/' + label.replace(/^doi:/, ''), target: '_blank', rel: 'noopener' }, label, SVG(I.ext)) : '');
  return [h('p', { class: 'sp' }, 'Chaque chiffre que je te donne vient d’une publication ou d’un choix de ma méthode. Quand une règle est un choix de ma méthode plutôt qu’un résultat publié, je le dis.'),
    ...SRC.map(([t, ps, refs]) => h('section', { class: 'src' }, h('h4', {}, t), ps.map(para), refs.map(ref)))];
}
function openSources() {
  const ov = overlay('sources');
  ov.append(h('div', { class: 's-head' }, circBtn('close', () => ov.close(), 'Fermer'), h('div', { class: 'f-title' }, 'Mes sources'), h('span', { class: 'circ-ph' })), h('div', { class: 's-body' }, sourcesBody()));
}

/* ====== détection d'un record à l'enregistrement d'une séance ====== */
let REC_PENDING = null;
const _api = api;
api = async function (method, path, body, headers) {
  let rec = null;
  if (method === 'POST' && path === '/api/workouts' && body && Array.isArray(body.sets)) {
    const best = {};
    for (const w of S.workouts) if (w.id !== body.id) for (const s of w.sets) best[s.exercise] = Math.max(best[s.exercise] || 0, e1rm(s.weight, s.reps));
    let gain = 0;
    for (const s of body.sets) { const ex = String(s.exercise || '').trim(), wt = num(s.weight) || 0, rp = Math.round(num(s.reps) || 0), b = best[ex];
      if (!b || !wt || !rp) continue; const g = e1rm(wt, rp) / b - 1; if (g > 1e-9 && g > gain) { gain = g; rec = { weight: wt, reps: rp, exercise: ex }; } }
  }
  const out = await _api(method, path, body, headers);
  if (rec) REC_PENDING = rec;
  return out;
};
const _act = act;
act = async function (fn, okMsg) { await _act(fn, okMsg); if (REC_PENDING) { const r = REC_PENDING; REC_PENDING = null; setTimeout(() => playRecord(r), 250); } };

/* ====== écran Aujourd'hui ====== */
let dayView = null;
const DOW = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'], MON = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const longDate = d => { const x = new Date(d + 'T00:00:00'); return `${DOW[x.getDay()]} ${x.getDate()} ${MON[x.getMonth()]}`; };
const initials = n => (n || '').trim().split(/[\s-]+/).filter(Boolean).slice(0, 2).map(s => s[0].toUpperCase()).join('') || 'FT';
function topBar() {
  const p = coach(), n = streak();
  return h('div', { class: 'topbar' }, h('div', { class: 'logo' }, 'FT'), h('div', { class: 'tb-r' },
    h('div', { class: 'streak' + (n ? ' on' : ''), title: `${n} jour(s) d’affilée` }, SVG(I.flame), h('b', {}, String(n))),
    h('a', { class: 'avatar', href: '#profil', 'aria-label': 'Profil' }, initials(p.name))));
}
/* ====== Moteur des paliers : je propose, tu décides ====== */
const PALIER = 200;
const lipidGpk = p => { const m = num(p.maint), k = num(p.kcal);
  if (p.phase !== 'cut' || !m || !k || k >= m) return 1;
  return clamp(1 - 0.2 * (m - k) / 600, 0.8, 1); };              // le déficit se creuse → lipides vers 0,8 g/kg
// Objectif du jour sans régulation : ta base (au cap de pas) + les pas en plus ou en moins
function baseTarget(d) {
  const p = coach(), k = num(p.kcal) || kcalOf(p); if (!k) return null;
  const ref = num(p.steps) || 15000, st = dayData(d).steps;
  return Math.round(k + ((st ?? ref) - ref) * kcalPerStep());
}
// Régulation sur la semaine (lundi → dimanche) : l'écart se rattrape sur les jours qui restent, ¼ de journée au plus par jour
function regulation(d) {
  const dow = (new Date(d + 'T00:00:00').getDay() + 6) % 7, mon = addDays(d, -dow);
  let ecart = 0, n = 0;
  for (let i = 0; i < dow; i++) { const x = addDays(mon, i), k = dayData(x).kcal, t = baseTarget(x); if (k !== null && t) { ecart += k - t; n++; } }
  const t = baseTarget(d); if (!t || !n) return { adj: 0, ecart, t };
  const left = 7 - dow, cap = 0.25 * t;
  return { adj: Math.round(clamp(-ecart / left, -cap, cap) / 10) * 10, ecart: Math.round(ecart), t };
}
const dayTarget = d => { const r = regulation(d); return r.t ? r.t + r.adj : null; };
// Tendance : moyenne des 7 derniers jours contre celle d'il y a `span` jours (au moins 3 pesées de chaque côté)
function trend(end, span = 7) {
  const win = e => S.weights.filter(r => r.date > addDays(e, -7) && r.date <= e).map(r => r.kg);
  const a = win(end), b = win(addDays(end, -span));
  if (a.length < 3 || b.length < 3) return null;
  const m1 = mean(a), m0 = mean(b), wk = (m1 - m0) / (span / 7);
  return { m0, m1, delta: m1 - m0, rate: wk / m0 * 100 };      // rate : % du poids par semaine
}
function adherence(end) {
  const ds = []; for (let i = 0; i < 7; i++) { const d = addDays(end, -i), k = dayData(d).kcal, t = baseTarget(d); if (k !== null && t) ds.push(k - t); }
  return ds.length >= 4 ? { n: ds.length, diff: Math.round(mean(ds)) } : null;
}
const weeksIn = p => p.phaseStart ? Math.floor((dayNum(today()) - dayNum(p.phaseStart)) / 7) : 0;
function startKcal(p, phase) {
  const k = num(p.kcal) || kcalOf(p), m = num(p.maint) || k;
  return { search: k, maint: m, cut: m - PALIER, up: k + PALIER, reverse: k + PALIER, bulk: m + PALIER }[phase];
}
// Le point de la semaine : ce que les principes disent de faire maintenant
function coachPoint() {
  const p = coach(), t = today(), k = num(p.kcal) || kcalOf(p), m = num(p.maint);
  if (!p.nutriDone || !k) return null;
  const every = p.phase === 'bulk' ? 28 : 7, since = p.lastDecision ? dayNum(t) - dayNum(p.lastDecision) : 999;
  const base = { p, k, m, every };
  if (p.pause) {
    if (t < p.pause.until) return { ...base, wait: dayNum(p.pause.until) - dayNum(t), title: 'Pause en cours', text: `Tu manges à ta maintenance jusqu’au ${fmtDate(p.pause.until).slice(0, 5)}. Ensuite je te ramène à ${p.pause.back} kcal.` };
    return { ...base, prop: { kcal: p.pause.back, patch: { pause: null } }, title: 'Fin de la pause', text: `Ta pause est finie : je te propose de reprendre ta descente à ${p.pause.back} kcal.` };
  }
  if (p.reset) {
    const w = Math.floor((dayNum(t) - dayNum(p.reset.start)) / 7), L = p.reset.weeks || 4, plan = L === 6 ? [-PALIER, -2 * PALIER, -3 * PALIER, -2 * PALIER, -PALIER, 0] : [-PALIER, -2 * PALIER, -PALIER, 0], next = w + 1;
    if (since < 7) return { ...base, wait: 7 - since, title: `Reset · semaine ${Math.min(w + 1, L)} sur ${L}`, text: 'Une descente puis une remontée : je te propose le palier suivant chaque semaine.' };
    if (next >= plan.length) return { ...base, prop: { kcal: p.reset.base, patch: { reset: null } }, title: 'Fin du Reset', text: `Le Reset est fini : tu reviens à ${p.reset.base} kcal.` };
    return { ...base, prop: { kcal: p.reset.base + plan[next], patch: {} }, title: `Reset · semaine ${next + 1} sur ${L}`, text: next < L / 2 ? 'On descend encore d’un palier.' : 'On remonte d’un palier.' };
  }
  const tr = trend(t, every === 28 ? 28 : 7), adh = adherence(t);
  if (!tr) return { ...base, prop: { kcal: k, patch: {} }, title: 'On garde', text: 'Pèse-toi au moins 3 matins par semaine : je compare la moyenne de cette semaine à celle d’avant.' };
  if (adh && Math.abs(adh.diff) > 150) return { ...base, tr, adh, prop: { kcal: k, patch: {} }, title: 'Tes calories d’abord',
    text: `Cette semaine tu étais en moyenne à ${sign(adh.diff, 0)} kcal de ton objectif. Je ne change pas de palier tant que ton total n’est pas respecté : ton poids ne me dirait rien de fiable.` };
  const r = tr.rate, rs = `${sign(tr.delta, 2)} kg (${sign(r, 2)} %/sem.)`;
  const P = (kcal, text, patch = {}) => ({ ...base, tr, adh, prop: { kcal, patch }, title: kcal > k ? `+${PALIER} kcal` : kcal < k ? `−${PALIER} kcal` : 'On garde', text: `${rs}. ${text}` });
  switch (p.phase) {
    case 'search':
      return r <= 0.1 ? P(k + PALIER, 'Ton poids ne monte pas : je monte d’un palier pour chercher plus haut.')
        : P(k - PALIER, `Ton poids monte : ta maintenance optimisée est le palier d’avant, ${k - PALIER} kcal. Je te propose de passer en maintenance.`, { maint: k - PALIER, phase: 'maint' });
    case 'maint':
      return r > 0.25 ? P(k - PALIER, 'Ton poids monte : je redescends d’un palier.', { maint: k - PALIER }) : r < -0.25 ? P(k + PALIER, 'Ton poids baisse : tu peux manger plus, je monte d’un palier.', { maint: k + PALIER }) : P(k, 'Ton poids est stable : tu es à ta maintenance.');
    case 'cut': {
      const wk = weeksIn(p), tired = wk >= 12 ? ' Ça fait ' + wk + ' semaines de déficit : une pause ou un Reset peut t’aider si tu es fatigué.' : '';
      // on ne descend d'un palier que quand le poids stagne (moins de 0,25 %/sem.)
      if (r > -0.25) return P(k - PALIER, 'Ton poids stagne : je descends d’un palier pour revenir autour de 0,5 à 1 % par semaine.' + tired);
      if (r < -1) return P(k, 'Tu perds plus de 1 % par semaine, au-dessus du rythme visé : je ne descends pas. À toi de voir si tu remontes d’un palier.' + tired);
      return P(k, r > -0.5 ? 'Ton poids baisse encore : on garde ce palier tant qu’il ne stagne pas.' + tired : 'Tu es dans le rythme de 0,5 à 1 % par semaine : on garde ce palier.' + tired);
    }
    case 'up':
      return r <= 0.1 ? P(k + PALIER, 'Ton poids ne remonte pas : je remonte d’un palier.') : P(k - PALIER, `Ton poids monte : ta maintenance est le palier d’avant, ${k - PALIER} kcal.`, { maint: k - PALIER, phase: 'maint' });
    case 'reverse':
      if (m && k + PALIER >= m) return P(m, `Tu as comblé ton déficit : tu arrives à ta maintenance, ${m} kcal.`, { phase: 'maint' });
      return r <= 0.1 ? P(k + PALIER, 'Ton poids ne monte pas : je comble le déficit d’un palier de plus.') : P(k, 'Ton poids monte un peu : on garde ce palier une semaine de plus.');
    case 'bulk': {
      const mo = weeksIn(p) / 4.35, end = mo >= 8 ? ' Ça fait 8 mois : ta prise de masse arrive à son terme.' : mo < 4 ? ` Mois ${Math.floor(mo) + 1} sur 4 à 8.` : ` Mois ${Math.floor(mo) + 1} : tu peux finir entre 4 et 8 mois.`;
      return P(k, `Point des 28 jours : ${sign(tr.delta, 2)} kg sur le mois. Tu restes à ta maintenance + 200 kcal.` + end);
    }
  }
  return null;
}
async function applyKcal(kcal, patch = {}, reason = '') {
  const p = coach(), t = today(), np = { ...p, ...patch, kcal: Math.round(kcal), kcalManual: true, lastDecision: t,
    paliers: [...(p.paliers || []), { date: t, kcal: Math.round(kcal), phase: patch.phase || p.phase, why: reason }].slice(-60) };
  if (patch.phase && patch.phase !== p.phase) np.phaseStart = t;
  Object.keys(np).forEach(k => np[k] === null && delete np[k]);
  await putDocs([['settings', CP_KEY, np], ['settings', 'nutri:profile', { ...nutriProfile(), base: String(np.kcal), refSteps: String(num(np.steps) || 15000) }]]);
  await loadAll(); render(); msg(`Nouvel objectif : ${np.kcal} kcal`);
}
function phasePicker() {
  const p = coach();
  actions('Changer de phase', PHASES.map(([k, t]) => [t + (k === p.phase ? ' ✓' : ''), () => {
    if (k === p.phase) return;
    const nk = startKcal(p, k);
    if (!confirm(`Passer en ${t.toLowerCase()} ? Ton objectif deviendrait ${nk} kcal.`)) return;
    applyKcal(nk, { phase: k, phaseStart: today(), pause: null, reset: null }, 'changement de phase');
  }]));
}
function coachCard() {
  const c = coachPoint(); if (!c) return '';
  const p = c.p, box = h('section', { class: 'pc coach' }, h('div', { class: 'pc-k' }, 'Mon point', h('span', { class: 'muted' }, `${c.k} kcal · ${phaseOf(p.phase)[1].toLowerCase()}`)),
    h('div', { class: 'co-t num' }, c.title), h('p', { class: 'co-x' }, c.text));
  if (c.prop) box.append(h('div', { class: 'co-b' },
    cta(c.prop.kcal === c.k ? 'D’accord, on garde' : `Passer à ${c.prop.kcal} kcal`, () => applyKcal(c.prop.kcal, c.prop.patch, c.title)),
    c.prop.kcal !== c.k ? cta(`Garder ${c.k} kcal`, () => applyKcal(c.k, {}, 'gardé'), 'ghost') : ''));
  if (c.keep) box.append(cta('Compris, je refais le point dans 7 jours', () => applyKcal(c.k, {}, 'calories à respecter'), 'ghost'));
  const dx = dataExpenditure(); if (dx) box.append(h('p', { class: 'pc-s' }, `Ta dépense lue sur tes données : ${dx} kcal par jour.`));
  if (p.phase === 'cut' && !p.pause && !p.reset) box.append(h('div', { class: 'co-b' },
    cta('Pause (diet break)', () => actions('Pause à ta maintenance', [1, 2].map(n => [`${n} semaine${n > 1 ? 's' : ''} à ${num(p.maint) || c.k + PALIER} kcal`, () => applyKcal(num(p.maint) || c.k + PALIER, { pause: { until: addDays(today(), 7 * n), back: c.k } }, 'pause')])), 'ghost sm'),
    cta('Reset', () => actions('Reset : une descente puis une remontée', [4, 6].map(n => [`Sur ${n} semaines`, () => applyKcal(c.k - PALIER, { reset: { start: today(), base: c.k, weeks: n } }, 'reset')])), 'ghost sm')));
  // tu gardes la main : changer d'un palier quand tu veux
  if (c.wait || c.prop) box.append(h('div', { class: 'co-b' }, cta(`+${PALIER} kcal`, () => applyKcal(c.k + PALIER, {}, 'à la main'), 'ghost sm'), cta(`−${PALIER} kcal`, () => applyKcal(c.k - PALIER, {}, 'à la main'), 'ghost sm')));
  return box;
}
// Ton poids vs le jour comparable le plus proche (7 à 21 jours avant), où tes pas et tes calories ressemblaient le plus
function compareDay(d) {
  const x = dayData(d); if (x.kg === null) return null;
  let best = null;
  for (const r of S.weights) {
    const n = dayNum(d) - dayNum(r.date); if (n < 7 || n > 21) continue;
    const y = dayData(r.date); let sc = Math.abs(n - 14) / 14;
    if (x.steps && y.steps) sc += Math.abs(x.steps - y.steps) / x.steps; else sc += .5;
    if (x.kcal && y.kcal) sc += Math.abs(x.kcal - y.kcal) / x.kcal; else sc += .5;
    if (!best || sc < best.sc) best = { sc, date: r.date, kg: r.kg, matched: !!(x.steps && y.steps && x.kcal && y.kcal) };
  }
  return best;
}

/* ====== écran d'accueil ====== */
function viewHome() {
  const d = dayView || today(), isToday = d === today(), x = dayData(d), p = coach();
  const w = h('div', { class: 'mp' });
  const go = nd => { if (nd > today()) return; dayView = nd === today() ? null : nd; render(); };
  w.append(topBar(),
    h('div', { class: 'mp-ph' }, circBtn('back', () => go(addDays(d, -1)), 'Jour précédent'),
      h('button', { type: 'button', class: 'ph', onclick: phasePicker }, h('div', { class: 'ph-t' }, (p.pause ? 'Pause · ' : p.reset ? 'Reset · ' : '') + phaseOf(p.phase)[1]),
        h('div', { class: 'ph-s' }, (isToday ? 'ce matin' : longDate(d)) + ' · tendance de 7 jours')),
      isToday ? circBtn('info', openSources, 'Mes sources') : circBtn('chev', () => go(addDays(d, 1)), 'Jour suivant')));
  // les quatre lignes
  const goalSt = p.nutriDone ? num(p.steps) : null, goalK = p.nutriDone ? dayTarget(d) : null, eaten = x.kcal ?? goalK;
  const cmp = compareDay(d);
  const wk = (() => { const dow = (new Date(d + 'T00:00:00').getDay() + 6) % 7, mon = addDays(d, -dow);
    const a = S.weights.filter(r => r.date >= mon && r.date <= d).map(r => r.kg), b = S.weights.filter(r => r.date >= addDays(mon, -7) && r.date < mon).map(r => r.kg);
    return { cur: mean(a), prev: mean(b) }; })();
  const col = dl => dl === null ? '' : dl < -0.05 ? 'g' : dl > 0.05 ? 'o' : '';
  const ICO = { pas: '<circle cx="13" cy="4" r="2"/><path d="M10 21l2-6-3-3 2-5 3 3h3M9 12l-3 2"/>', kcal: I.flame, kg: '<path d="M6 20h12l-2-11H8z"/><circle cx="12" cy="6" r="2"/>', avg: '<path d="M4 18h16M4 18l5-6 4 3 6-8"/>' };
  const line = (ic, cls, label, val, fn) => h('button', { type: 'button', class: 'mp-r', onclick: fn }, h('span', { class: 'mp-l ' + cls }, SVG(ICO[ic]), label), h('span', { class: 'mp-v' }, val));
  const of = (v, g) => [h('b', { class: 'num' }, v === null || v === undefined ? '–' : String(Math.round(v))), g ? h('small', {}, ' / ' + Math.round(g)) : ''];
  const arrow = (a, b, unit) => b === null ? [h('b', { class: 'num dim' }, '–'), h('small', {}, ' ' + unit)] :
    [a !== null ? h('span', { class: 'num dim' }, fmt(a, 2) + ' → ') : '', h('b', { class: 'num ' + col(a === null ? null : b - a) }, fmt(b, 2)), h('small', {}, ' ' + unit)];
  w.append(h('div', { class: 'mp-rows' },
    line('pas', 'gold', 'Pas', of(x.steps, goalSt), () => sheet('Pas · ' + longDate(d), x.steps, 'pas', v => {
      const st = v === null ? null : Math.round(v);
      (x.kg !== null && st !== null ? act(() => api('POST', '/api/weights', { date: d, kg: x.kg, steps: st })) : Promise.resolve()).then(() => setDay(d, { steps: st })).then(render);
    }, { min: 0, max: 200000 })),
    line('kcal', 'teal', 'Calories', of(eaten, goalK), () => sheet('Calories · ' + longDate(d), x.kcal ?? '', 'kcal', v => setDay(d, { kcal: v === null ? null : Math.round(v) }).then(render),
      { min: 0, max: 15000, ph: goalK ? String(goalK) : '', hint: 'Laisse vide : je compte que tu as mangé ton objectif. Note un chiffre seulement les jours où tu as mangé autrement.' })),
    line('kg', '', 'Poids', arrow(cmp ? cmp.kg : null, x.kg, 'kg'), () => sheet('Pesée · ' + longDate(d), x.kg === null ? '' : String(x.kg).replace('.', ','), 'kg', v => {
      if (v !== null) act(() => api('POST', '/api/weights', { date: d, kg: v, steps: x.steps ?? '' }), 'Pesée enregistrée'); }, { min: 20, max: 400, hint: 'Le matin, à jeun.' })),
    line('avg', '', 'Moy. semaine', arrow(wk.prev, wk.cur, 'kg'), () => { const f = document.querySelector('.pc-hist details'); if (f) { f.open = true; f.scrollIntoView({ behavior: 'smooth' }); } })));
  // la phrase
  const tr = trend(d, 7), r = tr ? tr.rate : null;
  const say = r === null ? ['Il me faut ', h('em', { class: 'gold' }, '3 pesées'), ' par semaine pour lire ta tendance.']
    : r < -0.25 ? ['Ton poids ', h('em', { class: 'gold' }, 'baisse'), ' encore.'] : r > 0.25 ? ['Ton poids ', h('em', { class: 'o' }, 'monte'), '.'] : ['Ton poids ', h('em', { class: 'teal' }, 'stagne'), '.'];
  w.append(h('p', { class: 'mp-say' }, ...say));
  // je te propose
  const c = coachPoint();
  if (c && p.nutriDone) {
    const k = c.k, nk = c.prop ? c.prop.kcal : k, up = nk > k, dn = nk < k;
    const box = h('div', { class: 'mp-prop' }, h('div', { class: 'mp-k' }, 'Je te propose'),
      h('div', { class: 'mp-big' }, h('b', { class: 'num' }, String(nk)), h('span', {}, nk === k ? ' kcal par jour, comme maintenant' : ` kcal par jour, au lieu de ${k}`)),
      h('p', { class: 'mp-why' }, c.text));
    const opt = (t, s2, fn, main) => h('button', { type: 'button', class: 'mp-o' + (main ? ' main' : ''), onclick: fn }, h('b', {}, t), s2 ? h('small', {}, s2) : '');
    if (c.prop && (up || dn)) box.append(opt(up ? 'Monter mes calories' : 'Baisser mes calories', `${k} → ${nk} kcal`, () => applyKcal(nk, c.prop.patch, c.title), true));
    else if (c.prop && c.prop.patch && Object.keys(c.prop.patch).length) box.append(opt('Valider', c.title, () => applyKcal(nk, c.prop.patch, c.title), true));
    box.append(opt('Ignorer mes pesées', 'Je suis blessé, malade, en voyage…', () => applyKcal(k, {}, 'pesées ignorées')),
      opt('Ne rien changer', `Je garde mes ${k} kcal`, () => applyKcal(k, {}, 'gardé')));
    if (p.phase === 'cut' && !p.pause && !p.reset) box.append(
      opt('Diet Break', 'J’ai besoin d’une pause', () => actions('Pause à ta maintenance', [1, 2].map(n => [`${n} semaine${n > 1 ? 's' : ''} à ${num(p.maint) || k + PALIER} kcal`, () => applyKcal(num(p.maint) || k + PALIER, { pause: { until: addDays(today(), 7 * n), back: k } }, 'pause')]))),
      opt('Reset', 'Une descente puis une remontée', () => actions('Reset', [4, 6].map(n => [`Sur ${n} semaines`, () => applyKcal(k - PALIER, { reset: { start: today(), base: k, weeks: n } }, 'reset')]))));
    box.append(h('div', { class: 'mp-man' }, h('button', { type: 'button', class: 'lnk', onclick: () => applyKcal(k - PALIER, {}, 'à la main') }, `−${PALIER} kcal`),
      h('span', { class: 'muted' }, 'à la main'), h('button', { type: 'button', class: 'lnk', onclick: () => applyKcal(k + PALIER, {}, 'à la main') }, `+${PALIER} kcal`)));
    w.append(box);
  }
  // historique replié
  const old = VIEW_WEIGHT_OLD(); [old.querySelector('form.bigform'), old.querySelector('.hero')].forEach(e => e && e.remove());
  w.append(h('section', { class: 'pc pc-hist' }, ...old.childNodes));
  return w;
}

/* ====== repères du corps ====== */
function bodyMarks() {
  const p = coach(), b = bodyOf(p); if (!b) return h('p', { class: 'note' }, 'Indique ta taille dans tes réglages pour voir tes repères.');
  const inch = Math.max(0, (b.ht - 152.4) / 2.54), M = b.male;
  const f = [M ? 48 + 2.7 * inch : 45.5 + 2.2 * inch, M ? 50 + 2.3 * inch : 45.5 + 2.3 * inch, M ? 52 + 1.9 * inch : 49 + 1.7 * inch, M ? 56.2 + 1.41 * inch : 53.1 + 1.36 * inch];
  const cat = b.bmi < 18.5 ? 'maigreur' : b.bmi < 25 ? 'normal' : b.bmi < 30 ? 'surpoids' : 'obésité';
  const pot = M ? [b.ht - 100, (b.ht - 100) * 1.05, '5–6 %', '10 %'] : (() => { const l = 21 * (b.ht / 100) ** 2; return [l / 0.85, l / 0.8, '15 %', '20 %']; })();
  const r = (a, v) => h('div', { class: 'cb-r' }, h('span', {}, a), h('b', {}, v));
  return h('div', { class: 'cbox' }, r('Poids de référence', `${fmt(Math.min(...f), 1)} – ${fmt(Math.max(...f), 1)} kg`), r('IMC', `${fmt(b.bmi, 1)} · ${cat}`),
    r('Masse grasse', b.bf === null ? '–' : `${fmt(b.bf, 0)} %${num(p.bf) === null ? ' (estimée)' : ''}`),
    r(`Potentiel à ${pot[2]}`, `${fmt(pot[0], 0)} kg`), r(`Potentiel à ${pot[3]}`, `${fmt(pot[1], 0)} kg`),
    h('p', { class: 'cb-f' }, 'Le potentiel musculaire est un ordre de grandeur, pas une limite physiologique.'));
}

/* ====== Musculation ====== */
function actions(title, list) {
  const ov = h('div', { class: 'sh-ov', onclick: e => { if (e.target === ov) ov.remove(); } },
    h('div', { class: 'sh' }, h('div', { class: 'sh-t' }, title), ...list.map(([t, fn, cls]) => cta(t, () => { ov.remove(); fn(); }, 'ghost ' + (cls || ''))), cta('Fermer', () => ov.remove())));
  document.body.append(ov);
}
const progList = () => { const ps = []; for (const x of S.workouts) if (!ps.includes(x.name)) ps.push(x.name); for (const r of S.routines) if (!ps.includes(r.name)) ps.push(r.name);
  for (const d of live('settings')) if (d.key.startsWith('progmeta:') && !ps.includes(d.key.slice(9))) ps.push(d.key.slice(9));
  const hid = hiddenProgs(), o = n => { const m = progMeta(n); return m ? [m.day ?? 9, m.order ?? 0] : [9, 1e15]; };
  return ps.filter(n => !hid.has(n)).map((n, i) => [n, i]).sort((a, b) => { const x = o(a[0]), y = o(b[0]); return x[0] - y[0] || (x[1] === y[1] ? a[1] - b[1] : x[1] - y[1]); }).map(x => x[0]); };
const progExs = name => { const r = routineOf(name), last = S.workouts.filter(x => x.name === name).pop();
  return r ? r.exercises.map(e => ({ name: e.name, sets: e.sets.map(t => ({ ...t })) })) : last ? groupSets(last.sets).map(([n, ss]) => ({ name: n, sets: ss.map(t => ({ weight: t.weight, reps: t.reps })) })) : []; };
function startProg(name) {
  if (!progExs(name).length) return openProgram(name);
  const r = routineOf(name), last = S.workouts.filter(x => x.name === name).pop();
  draft = { id: null, date: today(), name, notes: '', duration: '',
    exercises: r ? r.exercises.map(e => ({ name: e.name, sets: e.sets.map(t => ({ weight: '', reps: '', done: false, tw: t.weight, tr: t.reps })) })) : last ? exsOf(last, false) : [] };
  render(); scrollTo(0, 0);
}
function muscuHome() {
  const w = h('div', { class: 'mu' }), progs = progList();
  w.append(h('p', { class: 'say' }, 'Quelle séance fais-tu aujourd’hui ?'));
  const list = h('div', { class: 'mu-list' });
  progs.forEach(n => {
    const exs = progExs(n), last = S.workouts.filter(x => x.name === n).pop(), nSets = sum(exs.map(e => e.sets.length));
    const menu = () => actions(n, [
      ['Modifier la séance', () => openProgram(n)],
      ['Dupliquer', () => { let nn = n + ' (copie)', k = 2; while (progs.includes(nn)) nn = `${n} (copie ${k++})`;
        act(async () => { if (progExs(n).length) await api('POST', '/api/routines', { name: nn, exercises: progExs(n) }); await putDoc('settings', 'progmeta:' + nn, { ...(progMeta(n) || {}), order: Date.now() }); }, 'Séance dupliquée').then(() => openProgram(nn)); }],
      ['Supprimer', () => { if (confirm(`Supprimer le programme « ${n} » ? Tes séances passées restent dans l’historique.`)) deleteProg(n); }, 'danger']]);
    list.append(h('div', { class: 'mu-card' },
      h('button', { type: 'button', class: 'mu-main', onclick: () => startProg(n) },
        h('div', { class: 'mu-n' }, n, (progMeta(n) || {}).day != null ? h('span', { class: 'mu-day' }, DAYS[progMeta(n).day]) : ''), h('div', { class: 'mu-e' }, exs.length ? exs.map(e => e.name).join(' · ') : 'Aucun exercice'),
        h('div', { class: 'mu-meta' }, `${exs.length} exercices · ${nSets} séries` + (last ? ` · dernière fois le ${fmtDate(last.date).slice(0, 5)}` : ''))),
      h('div', { class: 'mu-side' }, h('button', { type: 'button', class: 'mu-go', onclick: () => startProg(n), 'aria-label': 'Commencer' }, SVG('<path d="M8 5l11 7-11 7z"/>')),
        h('button', { type: 'button', class: 'mu-more', onclick: menu, 'aria-label': 'Options' }, '•••'))));
  });
  if (!progs.length) list.append(h('p', { class: 'note' }, 'Crée ton premier programme : je le rouvrirai avec tes derniers poids à chaque séance.'));
  w.append(list,
    h('div', { class: 'mu-actions' }, cta('+ Nouvelle séance', newProgramsFlow, 'ghost'),
      cta('+ Séance libre', () => { draft = newDraft(); render(); }, 'ghost')),
    h('div', { class: 'rows' }, h('a', { class: 'row link', href: '#library' }, h('div', {}, h('b', {}, 'Bibliothèque d’exercices'), h('small', {}, `${LIBX.length} exercices par muscle · mes exos`)), SVG(I.chev, 'chev')), h('a', { class: 'row link', href: '#progress' }, h('div', {}, h('b', {}, 'Progression'), h('small', {}, 'tes records et tes courbes')), SVG(I.chev, 'chev'))));
  if (S.workouts.length) {
    const hist = h('details', { class: 'fold' }, h('summary', {}, 'Historique'));
    for (const x of S.workouts.slice().reverse().slice(0, 60)) {
      const g = groupSets(x.sets);
      hist.append(h('button', { type: 'button', class: 'row link', onclick: () => actions(`${x.name} · ${fmtDate(x.date)}`, [
        ['Modifier cette séance', () => { draft = { id: x.id, date: x.date, name: x.name, notes: x.notes || '', duration: x.duration_min ?? '', exercises: exsOf(x) }; render(); scrollTo(0, 0); }],
        ['Supprimer cette séance', () => { if (confirm('Supprimer cette séance ?')) act(() => api('DELETE', '/api/workouts/' + x.id)); }, 'danger']]) },
        h('div', {}, h('b', {}, x.name), h('small', {}, `${longDate(x.date)} · ${g.length} exercices · ${x.sets.length} séries`)), SVG(I.chev, 'chev')));
    }
    w.append(hist);
  }
  return w;
}
function sessionView() {
  const w = h('div', { class: 'mu ses' }), host = h('div');
  const draw = () => {
    host.replaceChildren();
    const orig = draft.id ? S.workouts.find(x => x.id === draft.id) : null;
    const done = () => draft.exercises.flatMap(e => e.sets.filter(t => t.done));
    const vSets = h('b', { class: 'num' }), vVol = h('b', { class: 'num' });
    const upd = () => { const ds = done(); vSets.textContent = `${ds.length}/${sum(draft.exercises.map(e => e.sets.length))}`; vVol.textContent = fmt(sum(ds.map(t => (parseFloat(t.weight) || 0) * (parseFloat(t.reps) || 0))), 0); };
    host.append(h('datalist', { id: 'exlist' }, S.exercises.map(e => h('option', { value: e.name }))),
      h('div', { class: 'ses-top' }, h('input', { class: 'ses-name', value: draft.name, placeholder: 'Nom de la séance', oninput: e => { draft.name = e.target.value; } }),
        h('input', { class: 'ses-date', type: 'date', value: draft.date, oninput: e => { draft.date = e.target.value; }, onchange: draw })),
      draft.id ? h('p', { class: 'note' }, `Tu modifies la séance du ${fmtDate(orig ? orig.date : draft.date)} : tes changements remplaceront l’ancienne version.`) : '',
      h('div', { class: 'ses-stats' }, h('div', {}, h('div', { class: 'cs-k' }, 'Séries'), vSets), h('div', {}, h('div', { class: 'cs-k' }, 'Volume'), vVol, h('span', {}, ' kg')), h('div', {}, h('div', { class: 'cs-k' }, 'Exercices'), h('b', { class: 'num' }, String(draft.exercises.length)))));
    draft.exercises.forEach((ex, i) => {
      const box = h('section', { class: 'ex' });
      const sg = () => suggest(ex.name.trim(), draft.id, draft.date);
      const hint = h('p', { class: 'ex-hint' }); const setHint = () => { const s = sg(); hint.textContent = s ? `Dernière fois : ${s.text}` : 'Première fois sur cet exercice.'; goal.textContent = s ? '→ ' + s.goal : ''; };
      const goal = h('p', { class: 'ex-goal' });
      const nameIn = h('input', { class: 'ex-name', list: 'exlist', placeholder: 'Exercice', value: ex.name, oninput: e => { ex.name = e.target.value; setHint(); if (!ex.touched) { ex.setup = exCfg(ex.name.trim()).setup || ''; setupIn.value = ex.setup; } } });
      if (ex.setup === undefined) ex.setup = exCfg(ex.name.trim()).setup || '';
      const setupIn = h('textarea', { rows: 2, placeholder: 'Niveau de poulie, siège, repères…', oninput: e => { ex.setup = e.target.value; ex.touched = true; } }); setupIn.value = ex.setup;
      const move = d => { const j = i + d; if (j < 0 || j >= draft.exercises.length) return; [draft.exercises[i], draft.exercises[j]] = [draft.exercises[j], draft.exercises[i]]; draw(); };
      const r = restDur(ex.name);
      box.append(h('div', { class: 'ex-head' }, h('span', { class: 'ex-no num' }, pad(i + 1)), nameIn,
        h('button', { type: 'button', class: 'mu-more', 'aria-label': 'Options de l’exercice', onclick: () => actions(ex.name || 'Exercice', [['Monter', () => move(-1)], ['Descendre', () => move(1)], ['Retirer de la séance', () => { draft.exercises.splice(i, 1); draw(); }, 'danger']]) }, '•••')),
        hint, goal, h('div', { class: 'ex-tags' }, h('span', {}, `Repos ${Math.floor(r / 60)} min${r % 60 ? ' ' + pad(r % 60) : ''}`), h('span', {}, `${exCfg(ex.name.trim()).rep_min}–${exCfg(ex.name.trim()).rep_max} reps`)),
        h('details', { class: 'ex-setup' }, h('summary', {}, 'Réglage de la machine'), setupIn));
      setHint();
      const prev = (() => { let last = null; for (const x of S.workouts) { if (x.id === draft.id || x.date > draft.date) continue; if (x.sets.some(t => t.exercise === ex.name.trim())) last = x; } return last ? last.sets.filter(t => t.exercise === ex.name.trim()) : []; })();
      const up = h('p', { class: 'ex-up', hidden: true });
      let built = false;
      const chk = () => { const sv = ex.sets.filter(t => t.weight !== '' && t.reps !== ''), c = exCfg(ex.name.trim());
        const ok = sv.length && ex.sets.every(t => t.done) && sv.every(t => parseFloat(t.reps) >= c.rep_max) && Math.max(...sv.map(t => parseFloat(t.weight))) > 0;
        if (ok) { const top = Math.max(...sv.map(t => parseFloat(t.weight))); up.hidden = false; up.textContent = `Objectif atteint : la prochaine fois, passe à ${fmt(top + c.increment, 2)} kg.`; if (built && !ex.reached) ding(); } else up.hidden = true; ex.reached = !!ok; };
      const sets = h('div', { class: 'sets2' }, h('div', { class: 'st-h' }, h('span', {}, '#'), h('span', {}, 'Avant'), h('span', {}, 'kg'), h('span', {}, 'reps'), h('span', {})));
      ex.sets.forEach((s, j) => {
        const p0 = prev[j], q = (s.tw != null || s.tr != null) ? { weight: s.tw ?? (p0 ? p0.weight : ''), reps: s.tr ?? (p0 ? p0.reps : '') } : p0;
        const row = h('div', { class: 'st-r' }), ck = h('button', { type: 'button', class: 'ck', 'aria-label': 'Valider la série' }, SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>'));
        const paint = () => { row.classList.toggle('done', !!s.done); upd(); chk(); };
        const wIn = h('input', { inputmode: 'decimal', placeholder: q && q.weight !== '' ? String(q.weight) : '–', value: s.weight, oninput: e => { s.weight = e.target.value.replace(',', '.'); s.done = s.weight !== '' && s.reps !== ''; paint(); } });
        const rIn = h('input', { inputmode: 'numeric', placeholder: q && q.reps !== '' ? String(q.reps) : '–', value: s.reps, oninput: e => { s.reps = e.target.value; s.done = s.weight !== '' && s.reps !== ''; paint(); } });
        ck.onclick = () => { if (!s.done) { if (s.weight === '' && q) s.weight = q.weight; if (s.reps === '' && q) s.reps = q.reps; wIn.value = s.weight; rIn.value = s.reps; s.done = s.weight !== '' && s.reps !== ''; if (s.done) startRest(ex.name); } else s.done = false; paint(); };
        row.append(h('span', { class: 'st-no num' }, String(j + 1)), h('span', { class: 'st-prev' }, p0 ? `${fmt(p0.weight, 2)}×${p0.reps}` : '–'),
          h('label', { class: 'slant' }, wIn), h('label', { class: 'slant' }, rIn), ck);
        let tx = 0; row.addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
        row.addEventListener('touchend', e => { if (tx - e.changedTouches[0].clientX > 90 && confirm(`Retirer la série ${j + 1} ?`)) { ex.sets.splice(j, 1); draw(); } });
        sets.append(row); paint();
      });
      built = true; chk();
      box.append(up, sets, h('div', { class: 'ex-foot' },
        h('button', { type: 'button', class: 'lnk', onclick: () => { ex.sets.push({ weight: '', reps: '', done: false }); draw(); } }, '+ Ajouter une série'),
        ex.sets.length > 1 ? h('button', { type: 'button', class: 'lnk muted', onclick: () => { ex.sets.pop(); draw(); } }, '− Retirer la dernière') : ''));
      host.append(box);
    });
    upd();
    host.append(cta('+ Depuis la bibliothèque', () => pickExos(es => { es.forEach(e => draft.exercises.push({ name: e.name, sets: [1, 2, 3].map(() => ({ weight: '', reps: '', done: false })) })); render(); }), 'ghost'));
    if (draft.exercises.length) host.append(cta('Reprendre la séance', () => { draft.list = false; render(); scrollTo(0, 0); }));
    host.append(cta('+ Ajouter un exercice', () => { draft.exercises.push({ name: '', sets: [{ weight: '', reps: '', done: false }] }); draw(); }, 'ghost'),
      cta(draft.id ? 'Enregistrer les modifications' : 'Enregistrer la séance', saveSession),
      cta('Annuler', () => { if (done().length && !draft.id && !confirm('Abandonner cette séance ? Rien ne sera enregistré.')) return; draft = null; render(); scrollTo(0, 0); }, 'ghost'));
  };
  w.append(host); draw(); return w;
}
function saveSession() {
  const sets = [];
  for (const ex of draft.exercises) for (const s of ex.sets) if (s.done && s.rir !== 'w') sets.push({ exercise: ex.name.trim(), weight: s.weight === '' ? 0 : s.weight, reps: s.reps, rpe: typeof s.rir === 'number' ? 10 - s.rir : null });
  if (!draft.name.trim()) return msg('Donne un nom à la séance');
  act(async () => { if (D.settings.get('hideprog:' + draft.name.trim())) await delDoc('settings', 'hideprog:' + draft.name.trim());
    await api('POST', '/api/workouts', { id: draft.id, date: draft.date, name: draft.name.trim(), notes: draft.notes, duration_min: draft.duration, sets });
    for (const ex of draft.exercises) { const n = ex.name.trim(), e = D.exercises.get(n); if (!n || ex.setup === undefined || (ex.setup || '') === ((e && !e.deleted && e.data.setup) || '')) continue;
      const base = e && !e.deleted ? { ...e.data } : { rep_min: 6, rep_max: 12, increment: 2.5 }; if (ex.setup.trim()) base.setup = ex.setup.trim().slice(0, 500); else delete base.setup; await putDoc('exercises', n, base); }
    draft = null; }, draft.id ? 'Modifications enregistrées' : 'Séance enregistrée');
}

/* ====== Profil ====== */
function viewProfil() {
  const p = coach(), w = h('div', { class: 'profil' });
  const row = (t, s, fn) => h('button', { type: 'button', class: 'row link', onclick: fn }, h('div', {}, h('b', {}, t), s ? h('small', {}, s) : ''), SVG(I.chev, 'chev'));
  const goTo = k => () => { location.hash = k; };
  w.append(h('div', { class: 'p-id' }, h('div', { class: 'avatar xl' }, initials(p.name)), h('div', {}, h('b', {}, p.name || 'Toi'), h('small', {}, phaseOf(p.phase)[1]))),
    h('h4', { class: 'p-h' }, 'Suivi'), h('div', { class: 'rows' }, row('Calories selon les pas', 'le détail du bonus de pas', goTo('steps')), row('Progression', 'tes exercices', goTo('progress')), row('Photos', 'avant / après', goTo('photos'))),
    h('h4', { class: 'p-h' }, 'Alimentation'), h('div', { class: 'rows' }, row('Phase', phaseOf(p.phase)[1], phasePicker), row('Objectifs', `${kcalOf(p) || '–'} kcal · ${num(p.steps) || 15000} pas`, () => nutritionFlow(render, 4)),
      row('Refaire mes réglages', 'les six étapes', () => nutritionFlow(render, 0)), row('Eau', `${fmt(num(p.water) || 2, 1)} L par jour`, () => sheet('Eau par jour', String(num(p.water) || 2).replace('.', ','), 'L', v => v && saveCoach({ ...coach(), water: v }).then(render), { min: 0.5, max: 8 })),
      row('Mon concept de l’alimentation', '', () => nutritionConcept())),
    h('h4', { class: 'p-h' }, 'Mes repères'), bodyMarks(),
    (coach().paliers || []).length ? h('details', { class: 'fold' }, h('summary', {}, 'Mes paliers'), ...(coach().paliers || []).slice().reverse().map(x => h('div', { class: 'cb-r' }, h('span', {}, `${fmtDate(x.date).slice(0, 5)} · ${phaseOf(x.phase)[1]}`), h('b', {}, x.kcal + ' kcal')))) : '',
    h('h4', { class: 'p-h' }, 'Musculation'), h('div', { class: 'rows' }, row('Animation de record', RECORDS.find(r => r[0] === p.record)[1], () => recordFlow(render)), row('Mon concept d’entraînement', '', () => trainingConcept())),
    h('h4', { class: 'p-h' }, 'Appli'), h('div', { class: 'rows' }, row('Synchronisation', document.getElementById('sync').textContent, goTo('sync')), row('Mes sources', 'formules et publications', openSources),
      row('Tout refaire à zéro', 'reprendre les réglages du début', () => { if (!confirm('Refaire tous tes réglages depuis le début ? Tes pesées et tes séances restent.')) return; saveCoach({ ...coach(), nutriDone: false, trainDone: false }).then(() => nutritionFlow(() => nutritionConcept(render), 0)); })));
  return w;
}
/* ====== Séance en plein écran : un exercice à la fois ====== */
let FOCUS_T = null;
const ROW = 68;
function wheel(values, cur, label, onChange) {
  const el = h('div', { class: 'wh' }), list = h('div', { class: 'wh-l' });
  values.forEach((v, i) => list.append(h('div', { class: 'wh-i', onclick: () => { el.scrollTo({ top: i * ROW, behavior: 'smooth' }); } }, label(v))));
  el.append(list);
  let idx = Math.max(0, values.indexOf(cur)), t = null;
  const mark = () => [...list.children].forEach((c, i) => c.classList.toggle('on', i === idx));
  el.addEventListener('scroll', () => { const i = clamp(Math.round(el.scrollTop / ROW), 0, values.length - 1); if (i !== idx) { idx = i; mark(); }
    clearTimeout(t); t = setTimeout(() => onChange(values[idx]), 90); }, { passive: true });
  requestAnimationFrame(() => { el.scrollTop = idx * ROW; mark(); });
  el.set = v => { idx = Math.max(0, values.indexOf(v)); el.scrollTop = idx * ROW; mark(); };
  return el;
}
const REPS = [null, ...Array.from({ length: 50 }, (_, i) => i + 1)];
const KGS = Array.from({ length: 801 }, (_, i) => i / 2);
function prevSets(ex) { let last = null; for (const x of S.workouts) { if (x.id === draft.id || x.date > draft.date) continue; if (x.sets.some(t => t.exercise === ex.name.trim())) last = x; }
  return last ? last.sets.filter(t => t.exercise === ex.name.trim()) : []; }
function focusView() {
  if (!draft.started) draft.started = Date.now();
  if (draft.cur == null) { draft.cur = 0; draft.curSet = 0; }
  if (!draft.exercises.length) { draft.list = true; return sessionView(); }
  draft.cur = clamp(draft.cur, 0, draft.exercises.length - 1);
  const ex = draft.exercises[draft.cur]; draft.curSet = clamp(draft.curSet, 0, ex.sets.length - 1);
  const s = ex.sets[draft.curSet], prev = prevSets(ex), p0 = prev[draft.curSet] || prev[prev.length - 1];
  const w = h('div', { class: 'fo' });
  const redraw = () => render();
  // en-tête : fermer · nom + chrono · liste · terminer
  const clock = h('div', { class: 'fo-clock num' });
  const tick = () => { const sec = Math.floor((Date.now() - draft.started) / 1000); clock.textContent = `${Math.floor(sec / 60)}:${pad(sec % 60)}`; };
  clearInterval(FOCUS_T); FOCUS_T = setInterval(() => { if (!document.body.contains(clock)) return clearInterval(FOCUS_T); tick(); }, 1000); tick();
  const doneN = draft.exercises.flatMap(e => e.sets).filter(t => t.done).length;
  w.append(h('div', { class: 'fo-head' },
    circBtn('close', () => { if (doneN && !draft.id && !confirm('Abandonner cette séance ? Rien ne sera enregistré.')) return; draft = null; stopRest(); render(); }, 'Abandonner'),
    h('div', { class: 'fo-tt' }, h('div', { class: 'f-title' }, draft.name || 'Séance libre'), clock),
    h('div', { class: 'fo-hr' }, h('button', { type: 'button', class: 'circ', 'aria-label': 'Modifier la séance', onclick: () => { draft.list = true; render(); } }, SVG('<path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/><path d="M17.5 3.5l3 3L12 15l-4 1 1-4z"/>')),
      h('button', { type: 'button', class: 'circ', 'aria-label': 'Terminer la séance', onclick: () => { if (!doneN) return msg('Valide au moins une série'); if (!draft.name.trim()) draft.name = 'Séance libre'; saveSession(); } }, SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>')))));
  // vignettes des exercices
  const strip = h('div', { class: 'fo-strip' });
  draft.exercises.forEach((e, i) => strip.append(h('button', { type: 'button', class: 'fo-th' + (i === draft.cur ? ' on' : '') + (exoImgs(e.name).length ? ' img' : ''), onclick: () => { draft.cur = i; const k = e.sets.findIndex(t => !t.done); draft.curSet = k < 0 ? 0 : k; redraw(); } },
    exoImgs(e.name).length ? h('img', { class: 'th-img', src: '/exo/' + exoImgs(e.name)[0], alt: '' }) : '', h('span', { class: 'th-n num' }, pad(i + 1)), h('span', { class: 'th-x' }, e.name || 'Exercice'), h('span', { class: 'th-b' }, e.sets.map(t => h('i', { class: t.done ? 'd' : '' }))))));
  strip.append(h('button', { type: 'button', class: 'fo-th add', 'aria-label': 'Ajouter un exercice', onclick: () => pickExos(es => { es.forEach(e => draft.exercises.push({ name: e.name, sets: [1, 2, 3].map(() => ({ weight: '', reps: '', done: false })) })); draft.cur = draft.exercises.length - es.length; draft.curSet = 0; render(); }) }, '+'));
  w.append(strip);
  requestAnimationFrame(() => { const on = strip.querySelector('.on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' }); });
  // l'exercice
  const mus = typeof muscleOf === 'function' ? muscleOf(ex.name.trim()) : null, cfg = exCfg(ex.name.trim()), sg = suggest(ex.name.trim(), draft.id, draft.date);
  w.append(exoHero(h('div', { class: 'fo-hero', onclick: ev => { if (!ev.target.closest('button') && ex.name) exoDetail(ex.name.trim()); } }, h('div', { class: 'fo-hero-in' }, h('h2', { class: 'fo-name' }, ex.name || 'Exercice'),
      h('button', { type: 'button', class: 'circ', 'aria-label': 'Options', onclick: () => actions(ex.name || 'Exercice', [
        ['Ajouter une série', () => { const l = ex.sets[ex.sets.length - 1]; ex.sets.push({ weight: l ? l.weight : '', reps: '', done: false }); draft.curSet = ex.sets.length - 1; redraw(); }],
        ['Retirer cette série', () => { if (ex.sets.length > 1) { ex.sets.splice(draft.curSet, 1); draft.curSet = Math.max(0, draft.curSet - 1); redraw(); } }],
        ['Réglage de la machine', () => sheet('Réglage · ' + ex.name, ex.setup ?? cfg.setup ?? '', '', v => { ex.setup = v; ex.touched = true; redraw(); }, { text: true, ph: 'Niveau de poulie, siège, repères…' })],
        ['Modifier la séance', () => { draft.list = true; render(); }]]) }, SVG('<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>', 'dots')))), ex.name),
    h('div', { class: 'fo-mus' }, mus || `${cfg.rep_min}–${cfg.rep_max} reps`),
    sg ? h('p', { class: 'fo-last' }, `Dernière fois : ${sg.text}`, h('br'), h('span', {}, '→ ' + sg.goal)) : h('p', { class: 'fo-last' }, 'Première fois sur cet exercice.'),
    (ex.setup ?? cfg.setup) ? h('p', { class: 'fo-setup' }, ex.setup ?? cfg.setup) : '', (((progMeta(draft.name) || {}).ex || {})[ex.name] || {}).notes ? h('p', { class: 'fo-setup' }, progMeta(draft.name).ex[ex.name].notes) : '');
  // onglets des séries
  w.append(h('div', { class: 'fo-sets' }, ex.sets.map((t, j) => h('button', { type: 'button', class: (j === draft.curSet ? 'on ' : '') + (t.done ? 'd' : ''), onclick: () => { draft.curSet = j; redraw(); } },
    t.done ? `${t.reps}×${fmt(t.weight, 2)}` : `Série ${j + 1}`))));
  // molettes reps × kg
  if (s.weight === '' || s.weight == null) s.weight = s.tw ?? (p0 ? p0.weight : (ex.sets[draft.curSet - 1] || {}).weight ?? 0);
  const kgv = Math.round((parseFloat(s.weight) || 0) * 2) / 2, repv = s.reps === '' || s.reps == null ? null : Math.round(parseFloat(s.reps));
  const go = h('button', { type: 'button', class: 'cta fo-go' });
  const paintGo = () => { const ok = s.reps !== '' && s.reps != null; go.disabled = !ok;
    const last = draft.curSet === ex.sets.length - 1 && draft.cur === draft.exercises.length - 1;
    go.textContent = !ok ? 'Choisis tes reps' : s.done ? 'Mettre à jour la série' : last ? 'Valider et terminer' : 'Valider la série'; };
  const wr = wheel(REPS, repv, v => v === null ? h('i', { class: 'dash' }) : String(v), v => { s.reps = v === null ? '' : v; paintGo(); });
  const wk = wheel(KGS, kgv, v => fmt(v, 1), v => { s.weight = v; });
  const typeKg = () => sheet('Charge', String(s.weight).replace('.', ','), 'kg', v => { if (v === null) return; s.weight = v; wk.set(Math.round(v * 2) / 2); }, { min: 0, max: 1000 });
  w.append(h('div', { class: 'fo-pick' }, h('div', { class: 'fp-band' }),
    h('div', { class: 'fp-col' }, wr, h('span', { class: 'fp-u' }, 'reps')), h('div', { class: 'fp-x' }, '×'),
    h('div', { class: 'fp-col kg' }, wk, h('button', { type: 'button', class: 'fp-u', onclick: typeKg }, 'kg'))));
  if (p0 || s.tr != null) w.append(h('p', { class: 'fo-hint' }, `Avant : ${p0 ? `${p0.reps} × ${fmt(p0.weight, 2)} kg` : ''}${s.tr != null ? ` · prévu ${s.tr} reps` : ''}`));
  // RIR ressenti
  const rirs = [[0, '0'], [1, '1'], [2, '2'], ['w', 'Échauffement']];
  w.append(h('div', { class: 'fo-k' }, 'RIR ressenti'), h('div', { class: 'fo-rir' }, rirs.map(([v, t]) => h('button', { type: 'button', class: `r${v}` + (s.rir === v ? ' on' : ''), onclick: e => { s.rir = s.rir === v ? undefined : v; [...e.currentTarget.parentNode.children].forEach((b, i) => b.classList.toggle('on', rirs[i][0] === s.rir)); } }, t))));
  go.onclick = () => {
    if (s.reps === '' || s.reps == null) return;
    const was = s.done; s.done = true; if (!was) startRest(ex.name);
    const c = exCfg(ex.name.trim()), sv = ex.sets.filter(t => t.done && t.rir !== 'w');
    if (!ex.reached && ex.sets.every(t => t.done) && sv.length && sv.every(t => t.reps >= c.rep_max)) { ex.reached = true; ding(); msg(`${ex.name} : la prochaine fois, passe à ${fmt(Math.max(...sv.map(t => +t.weight)) + c.increment, 2)} kg`); }
    const pm = (progMeta(draft.name) || {}).ex || {}, nxt = draft.exercises[draft.cur + 1], prv = draft.exercises[draft.cur - 1];
    if ((pm[ex.name] || {}).superset && nxt && nxt.sets[draft.curSet] && !nxt.sets[draft.curSet].done) { draft.cur++; stopRest(); redraw(); return scrollTo(0, 0); }
    if (prv && (pm[prv.name] || {}).superset) { const k = prv.sets.findIndex(t => !t.done); if (k >= 0) { draft.cur--; draft.curSet = k; redraw(); return scrollTo(0, 0); } }
    const nx = ex.sets.findIndex((t, j) => j > draft.curSet && !t.done);
    if (nx >= 0) draft.curSet = nx;
    else { const ne = draft.exercises.findIndex((e, i) => i > draft.cur && e.sets.some(t => !t.done));
      if (ne >= 0) { draft.cur = ne; draft.curSet = draft.exercises[ne].sets.findIndex(t => !t.done); }
      else if (!was) { if (!draft.name.trim()) draft.name = 'Séance libre'; return saveSession(); } }
    redraw(); scrollTo(0, 0);
  };
  paintGo(); w.append(go);
  return w;
}

// une photo qui ne charge pas : je réessaie 2 fois, puis je la masque (plus d'icône « ? »)
document.addEventListener('error', ev => {
  const im = ev.target; if (!(im instanceof HTMLImageElement) || !/\/exo\//.test(im.src)) return;
  const n = +(im.dataset.retry || 0);
  if (n < 2) { im.dataset.retry = n + 1; setTimeout(() => { im.src = im.src.split('?')[0] + '?r=' + (n + 1) + Date.now() % 1000; }, 600 * (n + 1)); }
  else im.style.visibility = 'hidden';
}, true);
/* ====== Fiche détaillée d'un exercice (photos et exécution de free-exercise-db) ====== */
const TR = { level: { beginner: 'Débutant', intermediate: 'Intermédiaire', expert: 'Avancé' },
  equip: { barbell: 'Barre', dumbbell: 'Haltères', machine: 'Machine', other: 'Autre', 'body only': 'Poids du corps', cable: 'Poulie', 'e-z curl bar': 'Barre EZ', kettlebells: 'Kettlebell', 'medicine ball': 'Médecine-ball' },
  force: { push: 'Poussée', pull: 'Tirage', static: 'Statique (gainage)' } };
function exoDetail(name, onAdd) {
  const info = exoInfo(name), db = (typeof EXODB !== 'undefined' && EXODB[name]) || {}, cfg = exCfg(name);
  const poly = info ? info.type === 'p' : db.mech === 'compound';
  const main = libMuscle(name) || (muscleOf(name) === 'Dos' ? 'Dorsaux' : muscleOf(name)), secs = secOf(name, main, poly).filter(m => m !== main);
  const ov = overlay('flow exd');
  const hist = sessionsOf(name), best = hist.length ? hist.reduce((a, b) => b.est > a.est ? b : a) : null, last = hist[hist.length - 1];
  const bestSet = best ? best.sets.reduce((a, b) => e1rm(b.weight, b.reps) > e1rm(a.weight, a.reps) ? b : a) : null;
  const im = exoImgs(name), shots = h('div', { class: 'exd-shots' }, im.map((f, k) => h('figure', {}, h('img', { src: '/exo/' + f, alt: '' }), h('figcaption', {}, 'Position ' + (k + 1)))));
  const rowI = (k, v) => v ? h('div', { class: 'cb-r' }, h('span', {}, k), h('b', {}, v)) : '';
  ov.append(h('div', { class: 'f-in' },
    h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Exercice'), onAdd ? circBtn('chev', () => { ov.close(); onAdd(); }, 'Ajouter') : h('span', { class: 'circ-ph' })),
    exoHero(h('div', { class: 'fo-hero pe-hero' }, h('div', { class: 'pe-hero-in' }, h('h2', { class: 'fo-name' }, name), h('div', { class: 'pe-type' }, poly ? 'Polyarticulaire' : 'Isolation'),
      info && !info.mine ? h('span', { class: 'badge' }, '★ Recommandé') : info && info.mine ? h('span', { class: 'badge mine' }, 'Mon exo') : '')), name),
    main ? [h('div', { class: 'fo-k' }, 'Muscles'), h('div', { class: 'mts' }, muscleTile(main, 'main'), ...secs.slice(0, 2).map(m => muscleTile(m, 'sec')))] : '',
    h('div', { class: 'fo-k' }, 'En bref'),
    h('div', { class: 'cbox' }, rowI('Type', poly ? 'Polyarticulaire' : 'Isolation'), rowI('Mouvement', TR.force[db.force]), rowI('Matériel', TR.equip[db.equip] || db.equip), rowI('Niveau', TR.level[db.level]),
      rowI('Répétitions conseillées', `${cfg.rep_min} – ${cfg.rep_max}`), rowI('Repos conseillé', poly ? '3 – 5 min' : '1 min 30 – 2 min'), rowI('Effort', '0 – 2 RIR')),
    im.length ? [h('div', { class: 'fo-k' }, 'Exécution'), shots] : '',
    db.steps && db.steps.length ? [h('div', { class: 'fo-k row-k' }, h('span', {}, 'Étapes'), h('small', {}, 'en anglais, free-exercise-db')),
      h('ol', { class: 'exd-steps' }, db.steps.map(t => h('li', {}, t)))] : h('p', { class: 'note' }, 'Pas de description pour cet exercice.'),
    cfg.setup ? [h('div', { class: 'fo-k' }, 'Mon réglage'), h('p', { class: 'note' }, cfg.setup)] : '',
    h('div', { class: 'fo-k' }, 'Mon historique'),
    hist.length ? h('div', { class: 'cbox' }, rowI('Séances', String(hist.length)), rowI('Dernière fois', `${fmtDate(last.date)} · ${sets2txt(last.sets)}`),
      rowI('Meilleure série', bestSet ? `${bestSet.reps} × ${fmt(bestSet.weight, 2)} kg` : ''), rowI('1RM estimé', best ? `${fmt(best.est, 1)} kg` : ''))
      : h('p', { class: 'note' }, 'Tu n’as pas encore fait cet exercice.'),
    onAdd ? h('div', { class: 'f-foot' }, cta('Ajouter cet exercice', () => { ov.close(); onAdd(); })) : '',
    db.en ? h('p', { class: 'exd-src' }, `Photos et étapes : free-exercise-db (domaine public), fiche « ${db.en} ».`) : ''));
  const ok = ov.querySelector('.pg-bar > .circ:last-child'); if (onAdd && ok) ok.replaceChildren(SVG('<path d="M12 5v14M5 12h14"/>'));
}

/* ====== Bibliothèque d'exercices par muscle ====== */
// p = polyarticulaire (repos 3 min, 5–10 reps) · i = isolation (repos 1 min 30, 8–15 reps)
const LIB_MUSCLES = ['Pectoraux', 'Épaules', 'Dorsaux', 'Trapèzes', 'Biceps', 'Triceps', 'Avant-bras', 'Abdos', 'Lombaires', 'Fessiers', 'Quadriceps', 'Ischios', 'Adducteurs', 'Mollets'];
const LIB = {
  'Pectoraux': 'p Développé couché barre|p Développé couché haltères|p Développé incliné barre|p Développé incliné haltères|p Développé incliné (Smith machine)|p Développé décliné barre|p Développé couché machine|p Dips (buste penché)|p Pompes|i Écarté haltères|i Écarté incliné haltères|i Pec fly (machine)|i Écarté poulie vis-à-vis|i Écarté poulie basse',
  'Épaules': 'p Développé militaire barre|p Développé haltères assis|p Développé épaules machine|p Développé Arnold|i Élévations latérales haltères|i Élévations latérales poulie|i Élévations latérales machine|i Élévations frontales|i Oiseau haltères|i Reverse pec deck|i Face pull',
  'Dorsaux': 'p Tractions pronation|p Tractions supination|p Tirage vertical prise large|p Tirage vertical prise serrée|p Tirage vertical prise serrée (V)|p Rowing barre|p Rowing haltère unilatéral|p Rowing poulie assis|p Rowing T-bar|p Rowing machine|p Rowing poulie prise large|p Rowing poulie prise serrée (V)|p Rowing prise large|i Pull-over poulie|i Tirage bras tendus',
  'Trapèzes': 'i Shrug barre|i Shrug haltères|i Shrug machine|p Rowing menton|i Shrug poulie',
  'Biceps': 'i Curl barre|i Curl barre EZ|i Curl haltères|i Curl incliné haltères|i Curl marteau|i Curl marteau poulie|i Curl marteau barre|i Curl haltères assis|i Curl pupitre|i Curl poulie|i Curl concentré|i Curl Bayesian (poulie)',
  'Triceps': 'p Dips (buste droit)|p Développé couché prise serrée|i Extension triceps poulie haute (corde)|i Extension triceps poulie haute (barre)|i Barre au front|i Extension nuque haltère|i Extension nuque poulie|i Kickback poulie',
  'Avant-bras': 'i Curl poignets|i Curl poignets inversé|i Curl inversé barre|i Farmer walk|i Suspension barre fixe',
  'Abdos': 'i Crunch|i Crunch lesté|i Crunch décliné|i Crunch poulie|i Crunch machine|i Relevé de jambes suspendu|i Relevé de jambes chaise romaine|i Roue abdominale|i Gainage|i Gainage latéral|i Rotation poulie (woodchop)',
  'Lombaires': 'i Extension lombaire (banc 45°)|i Extension lombaire machine|i Good morning|i Superman',
  'Fessiers': 'p Hip thrust barre|p Hip thrust machine|p Fentes bulgares|p Fentes marchées|i Abduction machine|i Kickback poulie (fessiers)|i Glute bridge',
  'Quadriceps': 'p Squat barre|p Squat avant|p Hack squat|p Presse à cuisses|p Squat Smith machine|p Fentes avant|p Goblet squat|i Leg extension|i Sissy squat',
  'Ischios': 'p Soulevé de terre roumain|p Soulevé de terre jambes tendues|p Soulevé de terre|i Leg curl allongé|i Leg curl assis|i Leg curl debout unilatéral|i Nordic curl',
  'Adducteurs': 'i Adduction machine|i Adduction poulie|p Squat sumo|i Gainage Copenhague',
  'Mollets': 'i Mollets debout machine|i Mollets assis|i Mollets à la presse|i Mollets Smith machine|i Mollets unilatéral haltère',
};
const LIBX = Object.entries(LIB).flatMap(([m, s]) => s.split('|').map(x => ({ name: x.slice(2), muscle: m, type: x[0] })));
const myExos = () => live('settings').filter(d => d.key.startsWith('myex:')).map(d => ({ name: d.key.slice(5), muscle: d.data.muscle, type: d.data.type || 'i', mine: true }));
const allExos = () => [...LIBX, ...myExos()];
const exoInfo = n => allExos().find(e => e.name === n);
// muscle : celui de la bibliothèque passe avant la devinette
const _muscleOf = muscleOf;
// le tableau « séries par muscle » appelle le dos « Dos » : je garde ce nom, et j'y ajoute les nouveaux groupes
['Trapèzes', 'Avant-bras', 'Lombaires', 'Adducteurs'].forEach(m => { if (!MUSCLES.includes(m)) MUSCLES.push(m); });
muscleOf = n => { const d = D.settings.get('muscle:' + n); const g = d && !d.deleted && d.data.g ? d.data.g : (exoInfo(n) || {}).muscle || _muscleOf(n); return g === 'Dorsaux' ? 'Dos' : g; };
// à l'ajout : je crée sa fiche (repos et plage de reps selon le type) si elle n'existe pas
async function ensureExo(e) {
  const cur = D.exercises.get(e.name); if (cur && !cur.deleted) return;
  const poly = e.type === 'p';
  await putDoc('exercises', e.name, { rep_min: poly ? 5 : 8, rep_max: poly ? 10 : 15, increment: poly ? 2.5 : 1, rest: poly ? 180 : 90 });
}
function customExoForm(onDone, preset) {
  const ov = overlay('flow'), x = { name: preset || '', muscle: LIB_MUSCLES[0], type: 'i' };
  const draw = () => ov.replaceChildren(h('div', { class: 'f-in' },
    h('div', { class: 'f-head' }, h('div', { class: 'f-top' }, circBtn('close', () => ov.close(), 'Fermer'), h('div', { class: 'f-title' }, 'Mon exo'), h('span', { class: 'circ-ph' }))),
    h('div', { class: 'rows' }, h('div', { class: 'row' }, h('b', {}, 'Nom'), h('label', { class: 'slant wide' }, h('input', { value: x.name, placeholder: 'ex : Rowing Hammer', oninput: e => { x.name = e.target.value; } })))),
    h('div', { class: 'fo-k' }, 'Muscle'), h('div', { class: 'chips wrap' }, LIB_MUSCLES.map(m => h('button', { type: 'button', class: 'chip' + (x.muscle === m ? ' sel' : ''), onclick: () => { x.muscle = m; draw(); } }, m))),
    h('div', { class: 'fo-k' }, 'Type'), h('div', { class: 'chips' }, [['p', 'Polyarticulaire'], ['i', 'Isolation']].map(([k, t]) => h('button', { type: 'button', class: 'chip' + (x.type === k ? ' sel' : ''), onclick: () => { x.type = k; draw(); } }, t))),
    h('p', { class: 'note' }, x.type === 'p' ? 'Repos 3 min, 5 à 10 reps.' : 'Repos 1 min 30, 8 à 15 reps.'),
    h('div', { class: 'f-foot' }, cta('Créer l’exercice', async () => {
      const n = x.name.trim(); if (!n) return msg('Donne un nom à ton exercice'); if (n.length > 80) return msg('80 caractères max');
      if (LIBX.some(e => e.name.toLowerCase() === n.toLowerCase())) return msg('Cet exercice existe déjà dans la bibliothèque');
      await putDocs([['settings', 'myex:' + n, { muscle: x.muscle, type: x.type }], ['settings', 'muscle:' + n, { g: x.muscle }]]);
      await ensureExo({ name: n, type: x.type }); await loadAll(); ov.close(); onDone && onDone({ name: n, muscle: x.muscle, type: x.type });
    }))));
  draw();
}
// la bibliothèque : en page (#library) ou en sélecteur (pick → ajoute à un programme ou à la séance)
function libraryUI(host, pick) {
  const st = { m: null, q: '', sel: new Set() };
  const draw = () => {
    host.replaceChildren();
    const q = h('input', { class: 'lib-q', type: 'search', placeholder: 'Chercher un exercice', value: st.q, oninput: e => { st.q = e.target.value; list(); } });
    const tabs = h('div', { class: 'lib-m' }, ['Mes exos', ...LIB_MUSCLES].map(m => h('button', { type: 'button', class: (st.m === m ? 'on' : '') + (m === 'Mes exos' ? ' mine' : ''), onclick: () => { st.m = st.m === m ? null : m; draw(); } }, m)));
    const out = h('div', { class: 'lib-l' });
    const list = () => {
      out.replaceChildren();
      const used = new Set(S.workouts.flatMap(w => w.sets.map(s => s.exercise)));
      let xs = st.m === 'Mes exos' ? myExos() : allExos().filter(e => !st.m || e.muscle === st.m);
      const t = st.q.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      if (t) xs = allExos().filter(e => e.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(t));
      const groups = st.m || t ? [[st.m || 'Résultats', xs]] : LIB_MUSCLES.map(m => [m, xs.filter(e => e.muscle === m)]);
      if (st.m === 'Mes exos' && !xs.length) out.append(h('p', { class: 'note' }, 'Tu n’as pas encore d’exercice à toi. Crée ceux qui manquent à la bibliothèque.'));
      groups.forEach(([g, es]) => { if (!es.length) return; out.append(h('h4', { class: 'p-h' }, g));
        es.forEach(e => { const on = st.sel.has(e.name);
          const toggle = () => { on ? st.sel.delete(e.name) : st.sel.add(e.name); list(); bar(); };
          out.append(h('button', { type: 'button', class: 'row link lib-r' + (on ? ' sel' : ''), onclick: () => {
            if (!pick) return exoDetail(e.name); toggle(); } },
            exoImgs(e.name).length ? h('img', { class: 'lib-th', src: '/exo/' + exoImgs(e.name)[0], alt: '', loading: 'lazy' }) : h('span', { class: 'lib-th' }),
            h('div', { class: 'lib-tx' }, h('b', {}, e.name), h('small', {}, [e.type === 'p' ? 'Polyarticulaire' : 'Isolation', e.mine ? 'mon exo' : '', used.has(e.name) ? 'déjà fait' : ''].filter(Boolean).join(' · '))),
            pick ? h('span', { class: 'lib-act' }, h('span', { class: 'lib-i', role: 'button', 'aria-label': 'Voir la fiche', onclick: ev => { ev.stopPropagation(); exoDetail(e.name, on ? null : toggle); } }, 'i'), h('span', { class: 'lib-ck' + (on ? ' on' : '') }, on ? '✓' : '+')) : e.mine ? h('button', { type: 'button', class: 'mu-more', onclick: ev => { ev.stopPropagation();
              actions(e.name, [['Supprimer de mes exos', () => { if (confirm(`Supprimer « ${e.name} » de tes exos ? Tes séances passées le gardent.`)) delDoc('settings', 'myex:' + e.name).then(() => { loadAll(); draw(); }); }, 'danger']]); } }, '•••') : '')); }); });
      if (t && !xs.length) out.append(h('p', { class: 'note' }, `Aucun exercice « ${st.q.trim()} ».`));
    };
    const foot = h('div', { class: 'lib-foot' });
    const bar = () => { foot.replaceChildren(); if (pick && st.sel.size) foot.append(cta(`Ajouter ${st.sel.size} exercice${st.sel.size > 1 ? 's' : ''}`, async () => {
      const es = [...st.sel].map(n => exoInfo(n)).filter(Boolean); for (const e of es) await ensureExo(e); await loadAll(); pick(es); })); };
    if (!st.m && !st.q.trim()) { host.append(q, libraryGrid(m => { st.m = m; draw(); })); q.addEventListener('input', () => { if (st.q.trim()) draw(); }); const f0 = h('div', { class: 'lib-foot' }); host.append(f0); if (pick && st.sel.size) f0.append(cta(`Ajouter ${st.sel.size} exercice${st.sel.size > 1 ? 's' : ''}`, async () => { const es = [...st.sel].map(n => exoInfo(n)).filter(Boolean); for (const e of es) await ensureExo(e); await loadAll(); pick(es); })); return; }
    host.append(q, h('button', { type: 'button', class: 'lnk', onclick: () => { st.m = null; st.q = ''; draw(); } }, '‹ Tous les muscles'), tabs, cta('+ Créer mon exo', () => customExoForm(e => { if (pick) { st.sel.add(e.name); st.m = 'Mes exos'; } draw(); }, st.q.trim()), 'ghost'), out, foot);
    list(); bar();
  };
  draw();
}
function viewLibrary() { const w = h('div', { class: 'mu lib' }); libraryUI(w, null); return w; }
function pickExos(onPick) {
  const ov = overlay('flow lib-ov'), host = h('div', { class: 'f-in mu lib' });
  ov.append(h('div', { class: 's-head' }, circBtn('close', () => ov.close(), 'Fermer'), h('div', { class: 'f-title' }, 'Bibliothèque d’exercices'), h('span', { class: 'circ-ph' })), host);
  libraryUI(host, es => { ov.close(); onPick(es); });
}

/* ====== Silhouette : muscles colorés (principal orange, secondaires or) ====== */
const FIG = {
  front: { base: '<circle cx="50" cy="14" r="9"/><rect x="45" y="22" width="10" height="8" rx="3"/><rect x="30" y="30" width="40" height="62" rx="9"/><ellipse cx="39" cy="168" rx="6" ry="17"/><ellipse cx="61" cy="168" rx="6" ry="17"/>',
    m: { 'Épaules': '<ellipse cx="26" cy="38" rx="9" ry="8"/><ellipse cx="74" cy="38" rx="9" ry="8"/>', 'Pectoraux': '<ellipse cx="41" cy="47" rx="11" ry="9"/><ellipse cx="59" cy="47" rx="11" ry="9"/>',
      'Abdos': '<rect x="42" y="58" width="16" height="30" rx="5"/>', 'Biceps': '<ellipse cx="19" cy="58" rx="6" ry="13"/><ellipse cx="81" cy="58" rx="6" ry="13"/>',
      'Avant-bras': '<ellipse cx="15" cy="88" rx="5" ry="13"/><ellipse cx="85" cy="88" rx="5" ry="13"/>', 'Quadriceps': '<ellipse cx="38" cy="122" rx="9" ry="24"/><ellipse cx="62" cy="122" rx="9" ry="24"/>',
      'Adducteurs': '<ellipse cx="47" cy="114" rx="3" ry="14"/><ellipse cx="53" cy="114" rx="3" ry="14"/>' } },
  back: { base: '<circle cx="50" cy="14" r="9"/><rect x="45" y="22" width="10" height="8" rx="3"/><rect x="30" y="30" width="40" height="62" rx="9"/>',
    m: { 'Trapèzes': '<path d="M38 30h24l-12 22z"/>', 'Dorsaux': '<path d="M34 40l12 12v22l-10-6zM66 40l-12 12v22l10-6z"/>', 'Lombaires': '<rect x="43" y="74" width="14" height="14" rx="4"/>',
      'Épaules': '<ellipse cx="26" cy="38" rx="9" ry="8"/><ellipse cx="74" cy="38" rx="9" ry="8"/>', 'Triceps': '<ellipse cx="19" cy="58" rx="6" ry="13"/><ellipse cx="81" cy="58" rx="6" ry="13"/>',
      'Avant-bras': '<ellipse cx="15" cy="88" rx="5" ry="13"/><ellipse cx="85" cy="88" rx="5" ry="13"/>', 'Fessiers': '<ellipse cx="42" cy="98" rx="9" ry="9"/><ellipse cx="58" cy="98" rx="9" ry="9"/>',
      'Ischios': '<ellipse cx="40" cy="130" rx="9" ry="19"/><ellipse cx="60" cy="130" rx="9" ry="19"/>', 'Mollets': '<ellipse cx="39" cy="169" rx="6" ry="17"/><ellipse cx="61" cy="169" rx="6" ry="17"/>' } } };
// silhouettes de react-body-highlighter : je recadre sur le muscle pour les tuiles
const HAS_BODY = typeof BODY !== 'undefined';
const sideOf = m => HAS_BODY ? (BODY.front.some(x => x[0] === m) && !['Trapèzes', 'Triceps', 'Avant-bras', 'Mollets'].includes(m) ? 'front' : BODY.back.some(x => x[0] === m) ? 'back' : 'front')
  : (FIG.front.m[m] && !['Épaules', 'Avant-bras'].includes(m) ? 'front' : FIG.back.m[m] ? 'back' : 'front');
function cropBox(side, m) {
  const xs = [], ys = [];
  BODY[side].filter(x => x[0] === m).forEach(([, p]) => { const n = p.trim().split(/\s+/).map(Number); for (let i = 0; i < n.length; i += 2) { xs.push(n[i]); ys.push(n[i + 1]); } });
  if (!xs.length) return '0 0 1000 2000';
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, sz = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 1.35 + 80;
  return `${Math.round(cx - sz / 2)} ${Math.round(cy - sz / 2)} ${Math.round(sz)} ${Math.round(sz)}`;
}
function figSVG(side, main, sec, crop) {
  const mains = Array.isArray(main) ? main : main ? [main] : [], secs = sec || [];
  const col = m => mains.includes(m) ? 'mm' : secs.includes(m) ? 'ms' : 'm0';
  const el = document.createElement('div'); el.className = 'fig';
  if (!HAS_BODY) {
    const F = FIG[side]; el.innerHTML = `<svg viewBox="0 0 100 195"><g class="m0">${F.base}</g>${Object.entries(F.m).map(([m, x]) => `<g class="${col(m)}">${x}</g>`).join('')}</svg>`; return el;
  }
  el.innerHTML = `<svg viewBox="${crop ? cropBox(side, crop) : '0 0 1000 2000'}">${BODY[side].map(([m, p]) => `<polygon points="${p}" class="${m ? col(m) : 'm0 mh'}"/>`).join('')}</svg>`;
  return el;
}
// photos d'exercices (free-exercise-db) : les deux positions en alternance
const exoImgs = n => (typeof EXODB !== 'undefined' && EXODB[n] && EXODB[n].img) || [];
function exoHero(el, n) {
  const im = exoImgs(n); if (!im.length) return el;
  const a = h('img', { class: 'xh', src: '/exo/' + im[0], alt: '' }), b = im[1] ? h('img', { class: 'xh b', src: '/exo/' + im[1], alt: '' }) : null;
  el.classList.add('has-img'); el.prepend(...[a, b].filter(Boolean));
  return el;
}
const muscleTile = (m, role, onclick) => h('button', { type: 'button', class: 'mt', onclick }, h('div', { class: 'mt-i' }, figSVG(sideOf(m), role === 'sec' ? null : m, role === 'sec' ? [m] : [], m)), h('b', {}, m), role ? h('small', {}, role === 'sec' ? 'Secondaire' : 'Principal') : '');
// muscles secondaires d'un exercice polyarticulaire
const SECOND = { 'Pectoraux': ['Épaules', 'Triceps'], 'Épaules': ['Triceps', 'Trapèzes'], 'Dorsaux': ['Biceps', 'Trapèzes'], 'Quadriceps': ['Fessiers', 'Adducteurs'], 'Ischios': ['Fessiers', 'Lombaires'], 'Fessiers': ['Quadriceps', 'Ischios'], 'Triceps': ['Pectoraux', 'Épaules'], 'Trapèzes': ['Épaules'], 'Adducteurs': ['Fessiers'] };
const secOf = (n, m, poly) => { const x = typeof EXODB !== 'undefined' && EXODB[n]; if (x && x.sec.length) return x.sec.filter(k => k !== m); return poly ? SECOND[m] || [] : []; };
const libMuscle = n => { const d = D.settings.get('muscle:' + n); return d && !d.deleted && d.data.g ? d.data.g : (exoInfo(n) || {}).muscle || null; };

/* ====== Programmes : réglages en plus (jour, notes, muscles, superset) ====== */
const progMeta = n => { const d = D.settings.get('progmeta:' + n); return d && !d.deleted ? d.data : null; };
const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
let PED = null;   // programme en cours de modification
function openProgram(n) {
  const m = progMeta(n) || {};
  PED = { orig: n, name: n, exercises: progExs(n).map(e => ({ ...e, sets: e.sets.map(t => ({ ...t })) })), meta: JSON.parse(JSON.stringify({ day: m.day ?? null, notes: m.notes || '', ex: m.ex || {} })), idx: null };
  render(); scrollTo(0, 0);
}
async function saveProgram() {
  const n = PED.name.trim(); if (!n) return msg('Donne un nom à ta séance');
  const exs = PED.exercises.filter(e => e.name.trim());
  const list = [['settings', 'progmeta:' + n, { ...PED.meta, order: (progMeta(PED.orig) || {}).order ?? Date.now() }]];
  if (PED.orig && PED.orig !== n) list.push(['settings', 'hideprog:' + PED.orig, { t: Date.now() }]);
  await putDocs(list);
  if (D.settings.get('hideprog:' + n)) await delDoc('settings', 'hideprog:' + n);
  if (PED.orig && PED.orig !== n) { if (routineOf(PED.orig)) await api('DELETE', '/api/routines/' + encodeURIComponent(PED.orig)); await delDoc('settings', 'progmeta:' + PED.orig); }
  if (exs.length) await api('POST', '/api/routines', { name: n, exercises: exs });
  else if (routineOf(n)) await api('DELETE', '/api/routines/' + encodeURIComponent(n));
  for (const e of exs) { const r = PED.meta.ex[e.name] || {}; if (r.rest != null) { const c = exCfg(e.name); await putDoc('exercises', e.name, { ...(D.exercises.get(e.name) || {}).data, rep_min: c.rep_min, rep_max: c.rep_max, increment: c.increment, rest: r.rest }); } }
  PED = null; await loadAll(); render(); msg('Séance enregistrée');
}
// 1) combien de séances ? 2) quels jours ? → crée Séance 1…N
function newProgramsFlow() {
  const ov = overlay('flow'); let step = 0, n = 0; const days = new Set();
  const head = t => h('div', { class: 'f-head' }, h('div', { class: 'f-top' }, circBtn('back', () => step ? (step = 0, draw()) : ov.close(), 'Retour'), h('div', { class: 'f-title' }, t), h('span', { class: 'circ-ph' })), segBar(2, step));
  const create = async useDays => {
    const taken = new Set(progList()); const names = []; let k = 1;
    while (names.length < n) { const nm = `Séance ${k++}`; if (!taken.has(nm)) names.push(nm); }
    const ds = useDays ? [...days].sort((a, b) => a - b) : [];
    await putDocs(names.map((nm, i) => ['settings', 'progmeta:' + nm, { day: ds[i] ?? null, notes: '', ex: {}, order: Date.now() + i }]));
    for (const nm of names) if (D.settings.get('hideprog:' + nm)) await delDoc('settings', 'hideprog:' + nm);
    await loadAll(); ov.close(); openProgram(names[0]);
  };
  const draw = () => ov.replaceChildren(h('div', { class: 'f-in' }, ...(step === 0 ? [head('Séances'), h('div', { class: 'ask' }, h('h3', { class: 'q' }, 'Combien de séances par semaine ?')),
      h('div', { class: 'rows' }, [1, 2, 3, 4, 5, 6, 7].map(k => h('button', { type: 'button', class: 'row pick np', onclick: () => { n = k; days.clear(); step = 1; draw(); } },
        h('span', { class: 'np-n num' }, String(k)), h('b', {}, k > 1 ? 'séances' : 'séance'))))]
    : [head('Jours'), h('div', { class: 'ask' }, h('h3', { class: 'q' }, 'Quels jours ?'), h('p', { class: 'qs' }, `Choisis ${n} jour${n > 1 ? 's' : ''}.`)),
      h('div', { class: 'rows' }, DAYS.map((d, i) => h('button', { type: 'button', class: 'row pick' + (days.has(i) ? ' sel' : ''), onclick: () => { if (days.has(i)) days.delete(i); else if (days.size < n) days.add(i); draw(); } },
        h('b', {}, d), days.has(i) ? h('span', { class: 'lib-ck on' }, '✓') : ''))),
      h('p', { class: 'note' }, 'Tu pourras changer ça quand tu veux.'),
      h('div', { class: 'f-foot' }, cta('Pas de jours fixes', () => create(false), 'ghost'), (() => { const b = cta('Continuer', () => create(true)); b.disabled = days.size !== n; return b; })())])));
  draw();
}
function programView() {
  const P = PED, progs = progList(), pos = Math.max(0, progs.indexOf(P.orig)), w = h('div', { class: 'pg' });
  const nav = d => { const t = progs[pos + d]; if (!t) return; if (!confirm('Enregistrer avant de changer de séance ?')) return; saveProgram().then(() => openProgram(t)); };
  w.append(h('div', { class: 'pg-bar' }, circBtn('back', () => { PED = null; render(); }, 'Retour'),
    h('div', { class: 'pill' }, h('button', { type: 'button', 'aria-label': 'Notes de la séance', onclick: () => sheet('Notes de la séance', P.meta.notes, '', v => { P.meta.notes = v.slice(0, 500); render(); }, { text: true, ph: 'Échauffement, consignes…' }) }, SVG('<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>')),
      h('button', { type: 'button', 'aria-label': 'Séance précédente', disabled: pos <= 0, onclick: () => nav(-1) }, SVG('<path d="M6 15l6-6 6 6"/>')),
      h('button', { type: 'button', 'aria-label': 'Séance suivante', disabled: pos >= progs.length - 1, onclick: () => nav(1) }, SVG('<path d="M6 9l6 6 6-6"/>')),
      h('button', { type: 'button', 'aria-label': 'Enregistrer', onclick: saveProgram }, SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>')))));
  const mus = P.exercises.map(e => (P.meta.ex[e.name] || {}).muscle || libMuscle(e.name) || muscleOf(e.name)).filter(Boolean).map(m => m === 'Dos' ? 'Dorsaux' : m);
  const sec = [...new Set(P.exercises.flatMap(e => { const m = (P.meta.ex[e.name] || {}).muscle || libMuscle(e.name); const i = exoInfo(e.name); return secOf(e.name, m, i && i.type === 'p'); }))].filter(m => !mus.includes(m));
  w.append(h('div', { class: 'pg-k' }, `Séance ${pos + 1}`),
    h('button', { type: 'button', class: 'pg-title', onclick: () => sheet('Nom de la séance', P.name, '', v => { if (v.trim()) { P.name = v.trim().slice(0, 60); render(); } }, { text: true }) }, P.name),
    h('div', { class: 'pg-figs' }, figSVG('front', mus, sec), figSVG('back', mus, sec)),
    P.meta.notes ? h('p', { class: 'note' }, P.meta.notes) : '',
    h('div', { class: 'fo-k row-k' }, h('span', {}, 'Jour'), h('small', {}, 'facultatif')),
    h('div', { class: 'fo-rir days' }, ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'].map((d, i) => h('button', { type: 'button', class: P.meta.day === i ? 'on' : '', onclick: () => { P.meta.day = P.meta.day === i ? null : i; render(); } }, d))),
    h('div', { class: 'fo-k' }, 'Exercices'));
  const list = h('div', { class: 'pg-list' });
  P.exercises.forEach((e, i) => { const r = P.meta.ex[e.name] || {}, rest = r.rest ?? exCfg(e.name).rest ?? 90;
    list.append(h('button', { type: 'button', class: 'pg-ex' + (r.superset && i < P.exercises.length - 1 ? ' ss' : ''), onclick: () => { P.idx = i; render(); scrollTo(0, 0); } },
      h('span', { class: 'ex-no num' }, pad(i + 1)), h('div', {}, h('b', {}, e.name || 'Exercice'), h('small', {}, `${e.sets.length} série${e.sets.length > 1 ? 's' : ''} · repos ${Math.floor(rest / 60)} min${rest % 60 ? ' ' + pad(rest % 60) : ''}${r.superset && i < P.exercises.length - 1 ? ' · superset' : ''}`)), SVG(I.chev, 'chev'))); });
  w.append(list, h('div', { class: 'pg-add' }, cta('Ajouter un exercice', () => pickExos(es => { es.forEach(e => P.exercises.push({ name: e.name, sets: [1, 2, 3].map(() => ({ weight: null, reps: null })) })); render(); }))));
  return w;
}
function exerciseEditView() {
  const P = PED, i = P.idx, e = P.exercises[i], N = P.exercises.length, info = exoInfo(e.name), cfg = exCfg(e.name);
  const r = P.meta.ex[e.name] = P.meta.ex[e.name] || {}, poly = info ? info.type === 'p' : (cfg.rest || 90) >= 150;
  const w = h('div', { class: 'pg pe' }), go = d => { P.idx = clamp(i + d, 0, N - 1); render(); scrollTo(0, 0); };
  w.append(h('div', { class: 'pg-bar' }, h('div', { class: 'pe-l' }, circBtn('back', () => { P.idx = null; render(); }, 'Retour'), h('div', { class: 'f-title' }, `${i + 1} sur ${N}`)),
    h('div', { class: 'pill' }, h('button', { type: 'button', 'aria-label': 'Options', onclick: () => actions(e.name, [
        ['Remplacer par un autre', () => pickExos(es => { if (es[0]) { e.name = es[0].name; render(); } })],
        ['Monter', () => { if (i) { [P.exercises[i - 1], P.exercises[i]] = [P.exercises[i], P.exercises[i - 1]]; P.idx = i - 1; render(); } }],
        ['Descendre', () => { if (i < N - 1) { [P.exercises[i + 1], P.exercises[i]] = [P.exercises[i], P.exercises[i + 1]]; P.idx = i + 1; render(); } }],
        ['Retirer de la séance', () => { P.exercises.splice(i, 1); P.idx = null; render(); }, 'danger']]) }, SVG('<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>', 'dots')),
      h('button', { type: 'button', 'aria-label': 'Exercice précédent', disabled: i <= 0, onclick: () => go(-1) }, SVG('<path d="M6 15l6-6 6 6"/>')),
      h('button', { type: 'button', 'aria-label': 'Exercice suivant', disabled: i >= N - 1, onclick: () => go(1) }, SVG('<path d="M6 9l6 6 6-6"/>')),
      h('button', { type: 'button', 'aria-label': 'Valider', onclick: () => { P.idx = null; render(); } }, SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>')))));
  w.append(exoHero(h('div', { class: 'fo-hero pe-hero', onclick: ev => { if (!ev.target.closest('button')) exoDetail(e.name); } }, h('div', { class: 'pe-hero-in' }, h('h2', { class: 'fo-name' }, e.name), h('div', { class: 'pe-type' }, poly ? 'Polyarticulaire' : 'Isolation'),
    info && !info.mine ? h('span', { class: 'badge' }, '★ Recommandé') : '')), e.name));
  // muscles
  const main = r.muscle || libMuscle(e.name) || (muscleOf(e.name) === 'Dos' ? 'Dorsaux' : muscleOf(e.name)), base = libMuscle(e.name);
  const secs = [...new Set([...secOf(e.name, base || main, poly), ...(r.muscle && base && base !== r.muscle ? [base] : [])])].filter(m => m !== main);
  if (main) w.append(h('div', { class: 'fo-k' }, 'Muscles'), h('div', { class: 'mts' }, muscleTile(main, 'main'), ...secs.map(m => muscleTile(m, 'sec', () => { r.muscle = m === base ? undefined : m; render(); }))),
    secs.length ? h('p', { class: 'note' }, 'Touche un muscle secondaire pour en faire le principal de cet exercice dans ta séance.') : '');
  // séries
  r.rir = r.rir || [];
  const chips = h('div', { class: 'pe-sets' }, e.sets.map((t, j) => h('button', { type: 'button', class: 'sc', onclick: () => actions(`Série ${j + 1}`, [
      ['Reps visées', () => sheet(`Série ${j + 1} · reps visées`, t.reps ?? '', 'reps', v => { t.reps = v === null ? null : Math.round(v); render(); }, { min: 1, max: 100, hint: `Laisse vide pour viser ${cfg.rep_min}–${cfg.rep_max} reps.` })],
      ['Charge visée', () => sheet(`Série ${j + 1} · charge`, t.weight ?? '', 'kg', v => { t.weight = v; render(); }, { min: 0, max: 1000 })],
      ...[0, 1, 2].map(k => [`RIR ${k}`, () => { r.rir[j] = k; render(); }]),
      ['Supprimer la série', () => { if (e.sets.length > 1) { e.sets.splice(j, 1); r.rir.splice(j, 1); render(); } }, 'danger']]) },
    h('span', {}, t.reps ? String(t.reps) + (t.weight ? ` × ${fmt(t.weight, 2)}` : '') : `${cfg.rep_min}-${cfg.rep_max}`), h('span', { class: 'rir r' + (r.rir[j] ?? 0) }, String(r.rir[j] ?? 0)))),
    h('button', { type: 'button', class: 'sc add', 'aria-label': 'Ajouter une série', onclick: () => { const l = e.sets[e.sets.length - 1]; e.sets.push({ weight: l ? l.weight : null, reps: l ? l.reps : null }); render(); } }, '+'));
  w.append(h('div', { class: 'fo-k' }, 'Séries'), chips);
  // repos
  const rest = r.rest ?? cfg.rest ?? (poly ? 180 : 90);
  const mins = Array.from({ length: 11 }, (_, k) => k), secsV = Array.from({ length: 12 }, (_, k) => k * 5);
  let rm = Math.floor(rest / 60), rs = rest % 60 - rest % 5;
  const wm = wheel(mins, rm, String, v => { rm = v; r.rest = rm * 60 + rs; }), ws = wheel(secsV, rs, String, v => { rs = v; r.rest = rm * 60 + rs; });
  w.append(h('div', { class: 'fo-k row-k' }, h('span', {}, 'Repos'), h('small', {}, 'facultatif')),
    h('div', { class: 'fo-pick two' }, h('div', { class: 'fp-band' }), h('div', { class: 'fp-col' }, wm, h('span', { class: 'fp-u' }, 'min')), h('div', { class: 'fp-x' }), h('div', { class: 'fp-col' }, ws, h('span', { class: 'fp-u' }, 's'))),
    h('p', { class: 'fo-hint' }, poly ? 'Conseillé : 3 – 5 min (polyarticulaire)' : 'Conseillé : 1 min 30 – 2 min (isolation)'));
  // superset
  const sw = h('button', { type: 'button', class: 'sw' + (r.superset ? ' on' : ''), role: 'switch', 'aria-checked': r.superset ? 'true' : 'false', onclick: () => { r.superset = !r.superset; render(); } }, h('i'));
  w.append(h('div', { class: 'pe-ss' }, h('div', {}, h('b', {}, 'En superset avec le suivant'), h('small', {}, 'S’applique dès qu’un exercice est ajouté après celui-ci.')), sw));
  // notes
  const cnt = h('small', {}, `facultatif  ${(r.notes || '').length}/500`);
  const ta = h('textarea', { class: 'pe-notes', maxlength: 500, rows: 4, placeholder: 'Réglage, consigne, tempo…', oninput: ev => { r.notes = ev.target.value; cnt.textContent = `facultatif  ${r.notes.length}/500`; } }); ta.value = r.notes || '';
  w.append(h('div', { class: 'fo-k row-k' }, h('span', {}, 'Notes'), cnt), ta);
  return w;
}
// bibliothèque en grille de muscles
function libraryGrid(onMuscle) {
  const counts = m => m === 'Mes exos' ? myExos().length : allExos().filter(e => e.muscle === m).length;
  return h('div', { class: 'lib-g' }, LIB_MUSCLES.map(m => h('button', { type: 'button', class: 'mt', onclick: () => onMuscle(m) }, h('div', { class: 'mt-i' }, figSVG(sideOf(m), m, [], m)),
    h('b', {}, m), h('small', {}, `${counts(m)} exercice${counts(m) > 1 ? 's' : ''}`))),
    h('button', { type: 'button', class: 'mt', onclick: () => onMuscle('Mes exos') }, h('div', { class: 'mt-i mine' }, 'Mes exos'), h('b', {}, 'Mes exos'), h('small', {}, `${counts('Mes exos')} exercice${counts('Mes exos') > 1 ? 's' : ''}`)));
}

/* ====== Musculation : la séance du jour, son récap, le programme de la semaine ====== */
let RECAP = null, WEEK = false;
const dow0 = d => (new Date(d + 'T00:00:00').getDay() + 6) % 7;   // 0 = lundi
const weekMon = d => addDays(d, -dow0(d));
const progMain = (n, e) => { const r = ((progMeta(n) || {}).ex || {})[e] || {}; const m = r.muscle || libMuscle(e) || muscleOf(e); return m === 'Dos' ? 'Dorsaux' : m; };
function progStats(names) {
  const per = {}, sec = new Set(); let sets = 0, exs = 0;
  names.forEach(n => progExs(n).forEach(e => { exs++; sets += e.sets.length; const m = progMain(n, e.name); if (m) per[m] = (per[m] || 0) + e.sets.length;
    const i = exoInfo(e.name); secOf(e.name, m, i && i.type === 'p').forEach(x => sec.add(x)); }));
  const mains = Object.keys(per).sort((a, b) => per[b] - per[a]);
  return { sets, exs, per, mains, secs: [...sec].filter(m => !per[m]), muscles: new Set([...mains, ...sec]).size };
}
const doneOn = (n, from, to) => S.workouts.some(w => w.name === n && w.date >= from && w.date <= (to || from));
const listFr = a => a.length < 2 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' et ' + a[a.length - 1];
// progression sur 3 mois : 1RM estimé de la 1re séance contre la dernière, sur 90 jours
function exProg(name) {
  const lo = addDays(today(), -90), ss = sessionsOf(name).filter(s => s.date >= lo);
  if (ss.length < 2) return null;
  const a = ss[0].est, b = ss[ss.length - 1].est; return { pct: (b / a - 1) * 100, n: ss.length, from: a, to: b };
}
function progCard(items) {
  const ps = items.map(exProg).filter(Boolean), avg = ps.length ? mean(ps.map(x => x.pct)) : null;
  return h('button', { type: 'button', class: 'mt-card', onclick: () => { location.hash = 'progress'; } }, h('div', {}, h('b', {}, 'Progression'), h('small', {}, '3 mois')),
    avg === null ? h('span', { class: 'muted' }, 'Pas encore assez de séances') : h('span', { class: 'mt-pct ' + (avg >= 0 ? 'g' : 'o') }, `${avg >= 0 ? '+' : '−'}${fmt(Math.abs(avg), 1)} %`, h('small', {}, ' 1RM estimé')));
}
const figs = st => h('div', { class: 'pg-figs' }, figSVG('front', st.mains, st.secs), figSVG('back', st.mains, st.secs));
const goBtn = (t, fn) => h('button', { type: 'button', class: 'go-btn', onclick: fn }, SVG('<path d="M8 5l11 7-11 7z"/>'), t);
function muscuToday() {
  const d = today(), progs = progList(), todays = progs.filter(n => (progMeta(n) || {}).day === dow0(d));
  const w = h('div', { class: 'mtd' });
  w.append(h('div', { class: 'pg-bar' }, h('button', { type: 'button', class: 'circ', 'aria-label': 'Bibliothèque d’exercices', onclick: () => { location.hash = 'library'; } }, SVG(IC.shelf)),
    h('div', { class: 'f-title' }, 'Musculation'), circBtn('info', openSources, 'Mes sources')));
  if (todays.length) todays.forEach(n => {
    const st = progStats([n]), done = doneOn(n, d);
    w.append(h('section', { class: 'mt-hero' }, h('button', { type: 'button', class: 'mt-hero-b', onclick: () => { RECAP = n; render(); scrollTo(0, 0); } },
      h('div', { class: 'pg-k' }, `${DAYS[dow0(d)]} · ${st.sets} séries`), h('div', { class: 'pg-title' }, n), figs(st), done ? h('span', { class: 'stamp big' }, 'Fait') : '',
      st.mains.length ? h('p', { class: 'mt-sum' }, listFr(st.mains.slice(0, 2).map((m, i) => i ? m.toLowerCase() : m))) : '',
      h('div', { class: 'mt-stats' }, `${st.exs} exercices · ${st.muscles} muscles · ${st.sets} séries`)),
      goBtn(done ? 'Refaire la séance' : 'Démarrer la séance', () => startProg(n))));
  });
  else w.append(h('section', { class: 'mt-hero' }, h('div', { class: 'pg-title' }, 'Séance libre'), h('div', { class: 'mt-free' }, figSVG('front', [], [])), h('div', { class: 'mt-stats' }, 'Sans programme'),
    goBtn('Démarrer la séance', () => { draft = newDraft(); draft.name = 'Séance libre'; render(); })));
  const all = progs.flatMap(n => progExs(n).map(e => e.name));
  w.append(progCard([...new Set(all)]),
    h('button', { type: 'button', class: 'mt-card', onclick: () => { WEEK = true; render(); scrollTo(0, 0); } }, h('div', {}, h('b', {}, 'Mon programme'), h('small', {}, `${progs.length} séance${progs.length > 1 ? 's' : ''} · la semaine`)), weekDots()),
    h('div', { class: 'mu-actions' }, cta('+ Nouvelle séance', newProgramsFlow, 'ghost'), cta('+ Séance libre', () => { draft = newDraft(); render(); }, 'ghost')));
  const hist = muscuHome().querySelector('details.fold'); if (hist) w.append(hist);
  return w;
}
function weekDots() {
  const mon = weekMon(today()), box = h('span', { class: 'wk-dots' });
  for (let i = 0; i < 7; i++) { const d = addDays(mon, i), any = S.workouts.some(w => w.date === d), planned = progList().some(n => (progMeta(n) || {}).day === i);
    box.append(h('i', { class: any ? 'on' : planned ? 'pl' : '' })); }
  return box;
}
function programRecap(n) {
  const progs = progList(), pos = progs.indexOf(n), m = progMeta(n) || {}, st = progStats([n]), exs = progExs(n), w = h('div', { class: 'mtd recap' });
  w.append(h('div', { class: 'pg-bar' }, h('div', { class: 'pe-l' }, circBtn('back', () => { RECAP = null; render(); }, 'Retour'), h('div', { class: 'f-title trunc' }, n)),
    h('div', { class: 'pill' }, h('button', { type: 'button', 'aria-label': 'Options', onclick: () => actions(n, [['Modifier la séance', () => { RECAP = null; openProgram(n); }],
        ['Supprimer', () => { if (confirm(`Supprimer « ${n} » ? Tes séances passées restent dans l’historique.`)) { RECAP = null; deleteProg(n); } }, 'danger']]) }, SVG('<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>', 'dots')),
      h('button', { type: 'button', 'aria-label': 'Séance précédente', disabled: pos <= 0, onclick: () => { RECAP = progs[pos - 1]; render(); } }, SVG('<path d="M6 15l6-6 6 6"/>')),
      h('button', { type: 'button', 'aria-label': 'Séance suivante', disabled: pos >= progs.length - 1, onclick: () => { RECAP = progs[pos + 1]; render(); } }, SVG('<path d="M6 9l6 6 6-6"/>')))));
  w.append(h('section', { class: 'mt-hero' }, h('div', { class: 'pg-k' }, (m.day != null ? DAYS[m.day] + ' · ' : '') + `${st.sets} séries`), h('div', { class: 'pg-title' }, n), figs(st),
    (m.day != null ? doneOn(n, addDays(weekMon(today()), m.day)) : doneOn(n, weekMon(today()), today())) ? h('span', { class: 'stamp big' }, 'Fait') : '',
    st.mains.length ? h('p', { class: 'mt-sum' }, listFr(st.mains.slice(0, 2).map((x, i) => i ? x.toLowerCase() : x))) : '',
    h('div', { class: 'mt-stats' }, `${st.exs} exercices · ${st.muscles} muscles · ${st.sets} séries`)));
  w.append(progCard(exs.map(e => e.name)), h('div', { class: 'fo-k' }, 'Exercices · progression 3 mois'));
  exs.forEach(e => { const im = exoImgs(e.name), p = exProg(e.name), info = exoInfo(e.name);
    w.append(h('button', { type: 'button', class: 'mt-ex', onclick: () => exoDetail(e.name) },
      h('div', { class: 'mt-ex-i' }, im.length ? h('img', { src: '/exo/' + im[0], alt: '', loading: 'lazy' }) : '', info && !info.mine ? h('span', { class: 'mt-star' }, '★') : ''),
      h('div', { class: 'mt-ex-t' }, h('b', {}, e.name), h('small', {}, progMain(n, e.name) || ''), h('span', { class: 'mt-chip' }, `${e.sets.length} série${e.sets.length > 1 ? 's' : ''}`),
        h('div', { class: 'mt-ex-p' }, p ? [h('b', { class: p.pct >= 0 ? 'g' : 'o' }, `${p.pct >= 0 ? '+' : '−'}${fmt(Math.abs(p.pct), 1)} %`), ` · ${fmt(p.from, 1)} → ${fmt(p.to, 1)} kg (1RM estimé, ${p.n} séances)`] : 'Pas encore assez de séances')))); });
  if (!exs.length) w.append(h('p', { class: 'note' }, 'Aucun exercice : modifie la séance pour en ajouter.'));
  w.append(h('div', { class: 'go-sticky' }, goBtn('Démarrer la séance', () => { RECAP = null; startProg(n); })));
  return w;
}
function weekView() {
  const progs = progList(), st = progStats(progs), mon = weekMon(today()), w = h('div', { class: 'mtd week' });
  const lvl = (coach().sessions || 0) >= 5 || st.sets >= 110 ? 'Avancé' : st.sets >= 60 ? 'Intermédiaire' : 'Débutant';
  w.append(h('div', { class: 'pg-bar' }, circBtn('back', () => { WEEK = false; render(); }, 'Retour'), h('div', { class: 'f-title' }, 'Mon programme'), h('span', { class: 'circ-ph' })),
    h('section', { class: 'mt-hero' }, figs(st), h('p', { class: 'mt-sum' }, lvl), h('div', { class: 'mt-stats' }, `${progs.length} séances · ${st.muscles} muscles · ${st.sets} séries`)),
    progCard([...new Set(progs.flatMap(n => progExs(n).map(e => e.name)))]));
  progs.forEach(n => { const m = progMeta(n) || {}, s = progStats([n]), day = m.day, done = day != null ? doneOn(n, addDays(mon, day)) : doneOn(n, mon, today());
    w.append(h('div', { class: 'wk-card' }, h('button', { type: 'button', class: 'wk-main', onclick: () => { WEEK = false; RECAP = n; render(); scrollTo(0, 0); } },
      h('div', { class: 'wk-fig' }, figSVG(s.mains.some(x => sideOf(x) === 'back') && !s.mains.some(x => sideOf(x) === 'front') ? 'back' : 'front', s.mains, s.secs)),
      h('small', {}, day != null ? DAYS[day] : 'Sans jour'), h('b', {}, n), h('span', {}, `${s.sets} séries`), h('span', { class: 'stamp ' + (done ? '' : 'no') }, done ? 'Fait' : 'Pas fait')),
      h('button', { type: 'button', class: 'mu-go', 'aria-label': 'Démarrer', onclick: () => { WEEK = false; startProg(n); } }, SVG('<path d="M8 5l11 7-11 7z"/>')))); });
  return w;
}

function viewMuscu() {
  const p = coach();
  if (!p.trainDone && !document.querySelector('.ov')) setTimeout(() => trainingConcept(() => recordFlow(render, 2), () => saveCoach({ ...coach(), trainDone: true })), 0);
  if (PED) return PED.idx == null ? programView() : exerciseEditView();
  if (rdraft) { const w = routineEditor(); w.classList.add('mu', 'redit');
    const add = cta('+ Ajouter depuis la bibliothèque', () => pickExos(es => { rdraft.exercises = rdraft.exercises.filter(e => e.name.trim()); es.forEach(e => rdraft.exercises.push({ name: e.name, sets: [1, 2, 3].map(() => ({ weight: null, reps: null })) })); render(); }));
    const t = w.querySelector('.card') || w.lastChild; t.parentNode.insertBefore(add, t); return w; }
  if (draft) return draft.list ? sessionView() : focusView();
  if (RECAP && progList().includes(RECAP)) return programRecap(RECAP);
  if (WEEK) return weekView();
  RECAP = null; return muscuToday();
}

/* ====== Nutrition : journal des repas, Open Food Facts, recettes ======
   Rien n'est obligatoire : sans repas noté, je compte toujours que tu as mangé ton objectif.
   Dès qu'un repas est noté (ou un jeûne), c'est ton vrai total qui compte. */
const NUT = [['kcal', 'Énergie', 'kcal'], ['P', 'Protéines', 'g'], ['C', 'Glucides', 'g'], ['L', 'Lipides', 'g'], ['F', 'Fibres', 'g'], ['salt', 'Sel', 'g'], ['sugar', 'Sucres', 'g'], ['sat', 'Acides gras saturés', 'g'], ['sodium', 'Sodium', 'mg'], ['calcium', 'Calcium', 'mg'], ['iron', 'Fer', 'mg'], ['vitc', 'Vitamine C', 'mg'], ['potassium', 'Potassium', 'mg'], ['magnesium', 'Magnésium', 'mg']];
const NK = NUT.map(x => x[0]);
const foodDoc = d => { const x = D.settings.get('food:' + d); return x && !x.deleted ? { entries: [], ...x.data } : { entries: [] }; };
const saveFood = (d, f) => putDoc('settings', 'food:' + d, f);
const r1 = x => Math.round(x * 10) / 10;
const totals = es => Object.fromEntries(NK.map(k => [k, es.reduce((s, e) => s + (num(e[k]) || 0), 0)]));
const _dayData = dayData;
dayData = d => { const x = _dayData(d), f = foodDoc(d); if (f.fast) x.kcal = 0; else if (f.entries.length) x.kcal = Math.round(totals(f.entries).kcal); return x; };
function nutriTargets(d) {
  const p = coach(), k = dayTarget(d) || kcalOf(p) || num(nutriProfile().base) || 2000, m = macrosOf(p) || { P: Math.round(k * .2 / 4), L: Math.round(k * .3 / 9) };
  return { kcal: k, P: m.P, L: m.L, C: Math.max(0, Math.round((k - 4 * m.P - 9 * m.L) / 4)), F: Math.round(15 * k / 1000) };
}
// mes aliments déjà utilisés (pour Fréquents, Récents, Favoris, et hors ligne)
const foodLib = () => live('settings').filter(d => d.key.startsWith('foodlib:')).map(d => ({ key: d.key.slice(8), ...d.data }));
const recipes = () => live('settings').filter(d => d.key.startsWith('recipe:')).map(d => ({ id: d.key.slice(7), ...d.data })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
function remember(item, hour) {
  const k = 'foodlib:' + item.key, cur = D.settings.get(k), o = cur && !cur.deleted ? cur.data : {};
  const hours = { ...(o.hours || {}) }; hours[hour] = (hours[hour] || 0) + 1;
  return ['settings', k, { item: { ...item, img: item.img || o.item?.img }, n: (o.n || 0) + 1, last: Date.now(), fav: !!o.fav, hours }];
}
const recipePer = r => { const t = totals(r.items.map(i => scale(i.per100, i.g))), n = Math.max(1, num(r.portions) || 1); return Object.fromEntries(NK.map(k => [k, t[k] / n])); };
function scale(per, g) { return Object.fromEntries(NK.map(k => [k, per && per[k] != null ? per[k] * g / 100 : 0])); }
// Open Food Facts : recherche et code-barres (gratuit, sans compte)
const OFF = 'https://world.openfoodfacts.org';
const OFF_FIELDS = 'code,product_name,product_name_fr,brands,nutriments,serving_quantity,image_small_url,quantity';
function offItem(p) {
  const n = p.nutriments || {}, v = k => (n[k] === undefined || n[k] === '' ? null : num(n[k]));
  const kcal = v('energy-kcal_100g') ?? (v('energy_100g') != null ? v('energy_100g') / 4.184 : null);
  return { key: 'off:' + p.code, name: (p.product_name_fr || p.product_name || 'Produit sans nom').trim(), brand: (p.brands || '').split(',')[0].trim(), img: p.image_small_url || '', serving: num(p.serving_quantity) || null,
    per100: { kcal, P: v('proteins_100g'), C: v('carbohydrates_100g'), L: v('fat_100g'), F: v('fiber_100g'), salt: v('salt_100g'), sugar: v('sugars_100g'), sat: v('saturated-fat_100g'),
      sodium: v('sodium_100g') != null ? v('sodium_100g') * 1000 : null, calcium: v('calcium_100g') != null ? v('calcium_100g') * 1000 : null, iron: v('iron_100g') != null ? v('iron_100g') * 1000 : null,
      vitc: v('vitamin-c_100g') != null ? v('vitamin-c_100g') * 1000 : null, potassium: v('potassium_100g') != null ? v('potassium_100g') * 1000 : null, magnesium: v('magnesium_100g') != null ? v('magnesium_100g') * 1000 : null } };
}
async function offSearch(q) {
  // moteur de recherche d'Open Food Facts (l'ancien search.pl demande désormais un compte)
  const u = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=30&langs=fr&fields=${OFF_FIELDS}`;
  const r = await fetchT(u, {}, 15000); if (!r.ok) throw new Error('Open Food Facts ne répond pas');
  return ((await r.json()).hits || []).map(p => offItem({ ...p, brands: Array.isArray(p.brands) ? p.brands.map(b => String(b).replace(/^[a-z]{2}:/, '')).join(',') : p.brands })).filter(x => x.per100.kcal != null);
}
async function offBarcode(code) {
  const r = await fetchT(`${OFF}/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`, {}, 15000); if (!r.ok) throw new Error('Produit introuvable');
  const j = await r.json(); if (!j.product) throw new Error('Produit introuvable'); return offItem({ ...j.product, code });
}

/* ---- petits éléments ---- */
const macroBar = x => h('div', { class: 'mb3' }, h('span', { class: 'p' }, fmt(x.P || 0, 0)), h('span', { class: 'c' }, fmt(x.C || 0, 0)), h('span', { class: 'l' }, fmt(x.L || 0, 0)));
const emptyState = (icon, title, text) => h('div', { class: 'nu-empty' }, SVG(icon), h('b', {}, title), h('p', {}, text));
const IC = { book: '<path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1z"/><path d="M12 6v14"/>', bars: '<rect x="4" y="12" width="4" height="8" rx="1"/><rect x="10" y="8" width="4" height="12" rx="1"/><rect x="16" y="4" width="4" height="16" rx="1"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  scan: '<path d="M4 8V5h3M20 8V5h-3M4 16v3h3M20 16v3h-3"/><path d="M8 9v6M11 9v6M14 9v6M17 9v6"/>', bolt: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>', shelf: '<rect x="3" y="4" width="4" height="16" rx="1"/><rect x="9" y="4" width="4" height="16" rx="1"/><path d="M15.5 5l3.5-1 2 15-3.5 1z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>', moon: '<path d="M20 15A8 8 0 1 1 9 4a6 6 0 0 0 11 11z"/>', plus: '<path d="M12 5v14M5 12h14"/>' };

/* ====== scan du code-barres par la caméra (ZXing, licence MIT, chargé seulement au besoin) ====== */
function loadZXing() {
  if (window.ZXingBrowser) return Promise.resolve();
  return new Promise((ok, ko) => { const sc = document.createElement('script'); sc.src = '/zxing-browser.min.js'; sc.onload = ok; sc.onerror = () => ko(new Error('Lecteur de code-barres introuvable')); document.head.append(sc); });
}
async function scanBarcode(onCode, onType) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg('La caméra n’est disponible qu’en HTTPS : tape le code'); return onType(); }
  const video = h('video', { class: 'sc-v', playsinline: true, muted: true, autoplay: true });
  let controls = null, done = false;
  const close = () => { done = true; try { controls && controls.stop(); } catch (e) { } ov.remove(); document.body.classList.remove('lock'); };
  const ov = h('div', { class: 'scan-ov' }, video, h('div', { class: 'sc-frame' }, h('i')),
    h('div', { class: 'sc-top' }, circBtn('close', close, 'Fermer'), h('div', { class: 'f-title' }, 'Code-barres'), h('span', { class: 'circ-ph' })),
    h('div', { class: 'sc-bot' }, h('p', {}, 'Place le code-barres dans le cadre.'), cta('Taper le code', () => { close(); onType(); }, 'ghost')));
  document.body.append(ov); document.body.classList.add('lock');
  try {
    await loadZXing(); if (done) return;
    const reader = new ZXingBrowser.BrowserMultiFormatReader();
    controls = await reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } }, video, res => {
      if (!res || done) return; const code = String(res.getText()).replace(/\D/g, '');
      if (code.length < 8) return;
      try { navigator.vibrate && navigator.vibrate(80); } catch (e) { }
      close(); onCode(code);
    });
    if (done) controls.stop();
  } catch (e) {
    if (done) return; close();
    msg(e && e.name === 'NotAllowedError' ? 'Caméra refusée : autorise-la dans les réglages du navigateur, ou tape le code' : (e.message || 'Caméra indisponible') + ' : tape le code');
    onType();
  }
}

/* ====== page Nutrition ====== */
let nutriDay = null;
function viewNutri() {
  const d = nutriDay || today(), isToday = d === today(), f = foodDoc(d), t = totals(f.entries), tg = nutriTargets(d), w = h('div', { class: 'nu' });
  const go = n => { const nd = addDays(d, n); if (nd > today()) return; nutriDay = nd === today() ? null : nd; render(); };
  w.append(h('div', { class: 'pg-bar' }, circBtn('back', () => {}, ''), h('div', { class: 'f-title' }, 'Nutrition'),
    h('div', { class: 'pill' }, h('button', { type: 'button', 'aria-label': 'Mes sources', onclick: openSources }, SVG(I.info)), h('button', { type: 'button', 'aria-label': 'Ajouter', onclick: () => addMeal(d) }, SVG(IC.plus)))));
  const lib = w.querySelector('.pg-bar .circ'); lib.replaceChildren(SVG(IC.shelf)); lib.setAttribute('aria-label', 'Mes recettes'); lib.onclick = () => recipesView();
  w.append(h('div', { class: 'dnav' }, circBtn('back', () => go(-1), 'Jour précédent'), h('div', { class: 'dlabel' }, isToday ? 'Aujourd’hui' : longDate(d)),
    h('button', { type: 'button', class: 'circ', disabled: isToday, onclick: () => go(1), 'aria-label': 'Jour suivant' }, SVG(I.chev))));
  const left = (a, b) => { const r = Math.round(a - b); return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r); };
  const bar = (v, g, cls) => h('div', { class: 'nb ' + cls }, h('i', { style: `width:${g ? Math.min(100, v / g * 100) : 0}%` }));
  const mac = (k, label, cls) => h('div', { class: 'nm' }, h('div', {}, h('b', { class: 'num ' + cls }, fmt(t[k], 0)), h('small', {}, ` / ${tg[k]} g`)), bar(t[k], tg[k], cls), h('div', { class: 'nm-l' }, h('span', {}, label), h('b', { class: cls }, left(t[k], tg[k]))));
  w.append(h('section', { class: 'nu-sum' },
    h('div', { class: 'ns-k' }, h('div', {}, h('b', { class: 'num teal big' }, fmt(t.kcal, 0)), h('small', {}, ` / ${tg.kcal} kcal`)), h('b', { class: 'num teal' }, left(t.kcal, tg.kcal))), bar(t.kcal, tg.kcal, 'teal'),
    h('div', { class: 'nm3' }, mac('P', 'Protéines', 'p'), mac('C', 'Glucides', 'c'), mac('L', 'Lipides', 'l'))));
  w.append(h('div', { class: 'fo-k' }, 'Repas'));
  if (f.fast) w.append(h('p', { class: 'mp-say sm' }, 'Jour de jeûne. ', h('em', { class: 'teal' }, '0 kcal'), ' compté pour ce jour.'));
  else if (!f.entries.length) w.append(h('p', { class: 'mp-say sm' }, isToday ? 'Rien de noté aujourd’hui. Je compte ton objectif tant que tu ne notes rien.' : 'Rien de noté ce jour-là.'));
  const byH = {}; f.entries.forEach(e => { (byH[e.h] = byH[e.h] || []).push(e); });
  Object.keys(byH).sort((a, b) => a - b).forEach(hh => {
    const es = byH[hh], tt = totals(es);
    w.append(h('div', { class: 'nu-h' }, h('b', { class: 'num' }, `${hh}h`), h('span', {}, `${fmt(tt.kcal, 0)} kcal`), h('button', { type: 'button', class: 'lnk', onclick: () => addMeal(d, +hh) }, '+ Ajouter')));
    es.forEach(e => w.append(h('button', { type: 'button', class: 'nu-e', onclick: () => editEntry(d, e) },
      e.img ? h('img', { class: 'lib-th', src: e.img, alt: '', loading: 'lazy' }) : h('span', { class: 'lib-th' }),
      h('div', { class: 'lib-tx' }, h('b', {}, e.name), h('small', {}, e.portions ? `${fmt(e.portions, 2)} portion${e.portions > 1 ? 's' : ''}` : e.g ? `${fmt(e.g, 0)} g` : 'saisie rapide')),
      h('div', { class: 'nu-ek' }, h('b', { class: 'num' }, fmt(e.kcal, 0)), h('small', {}, 'kcal'), macroBar(e)))));
  });
  w.append(cta('+ Ajouter un repas', () => addMeal(d), 'ghost'),
    cta('Reprendre une journée', () => copyDay(d), 'ghost'),
    cta(f.fast ? 'Annuler le jeûne' : 'Jour de jeûne', () => { if (!f.fast && f.entries.length && !confirm('Marquer ce jour en jeûne ? Les repas notés restent, mais le jour compte 0 kcal.')) return; saveFood(d, { ...f, fast: !f.fast }).then(render); }, 'ghost'));
  return w;
}
function copyDay(d) {
  const days = []; for (let i = 1; i <= 30; i++) { const x = addDays(d, -i), f = foodDoc(x); if (f.entries.length) days.push([x, f]); }
  if (!days.length) return msg('Aucune journée notée sur les 30 derniers jours');
  actions('Reprendre une journée', days.slice(0, 12).map(([x, f]) => [`${longDate(x)} · ${fmt(totals(f.entries).kcal, 0)} kcal`, () => {
    const cur = foodDoc(d); saveFood(d, { ...cur, fast: false, entries: [...cur.entries, ...f.entries.map(e => ({ ...e, id: uid() }))] }).then(render).then(() => msg('Journée reprise'));
  }]));
}
function editEntry(d, e) {
  const f = foodDoc(d), upd = patch => saveFood(d, { ...f, entries: f.entries.map(x => x.id === e.id ? { ...x, ...patch } : x) }).then(render);
  const rescale = k => { const r = k / (e.portions || e.g); return Object.fromEntries(NK.map(n => [n, (num(e[n]) || 0) * r])); };
  actions(e.name, [
    ...(e.portions ? [['Changer les portions', () => sheet('Portions', String(e.portions).replace('.', ','), 'portion', v => v && upd({ ...rescale(v), portions: v }), { min: 0.1, max: 50 })]]
      : e.g ? [['Changer la quantité', () => sheet('Quantité', String(e.g), 'g', v => v && upd({ ...rescale(v), g: v }), { min: 1, max: 5000 })]] : []),
    ['Changer l’heure', () => actions('Heure', Array.from({ length: 24 }, (_, k) => [`${k}h`, () => upd({ h: k })]))],
    ['Supprimer', () => saveFood(d, { ...f, entries: f.entries.filter(x => x.id !== e.id) }).then(render), 'danger']]);
}

/* ====== ajouter un repas ====== */
// pick(item, grams|portions) : sert aussi à remplir une recette
function addMeal(d, hour, pick) {
  const ov = overlay('flow nu-addov'); let tab = pick ? 1 : 0, q = '', res = null, busy = false, hh = hour ?? new Date().getHours();
  const log = async (item, qty, isRecipe) => {
    const vals = isRecipe ? Object.fromEntries(NK.map(k => [k, (item.per[k] || 0) * qty])) : scale(item.per100, qty);
    if (pick) { ov.close(); return pick(item, qty); }
    const cur = foodDoc(d), e = { id: uid(), h: hh, key: item.key, name: item.name, img: item.img || '', ...(isRecipe ? { portions: qty } : { g: qty }), ...Object.fromEntries(NK.map(k => [k, r1(vals[k])])) };
    await putDocs([['settings', 'food:' + d, { ...cur, fast: false, entries: [...cur.entries, e] }], ...(isRecipe ? [] : [remember(item, hh)])]);
    msg(`${item.name} ajouté · ${fmt(vals.kcal, 0)} kcal`); draw();
  };
  const askQty = (item, isRecipe) => isRecipe
    ? sheet(item.name, '1', 'portion', v => v && log(item, v, true), { min: 0.1, max: 50, hint: `${fmt(item.per.kcal, 0)} kcal par portion` })
    : sheet(item.name, String(item.serving || 100), 'g', v => v && log(item, v), { min: 1, max: 5000, hint: `${fmt(item.per100.kcal, 0)} kcal pour 100 g` + (item.serving ? ` · portion : ${fmt(item.serving, 0)} g` : '') });
  const toggleFav = item => { const k = 'foodlib:' + item.key, c = D.settings.get(k), o = c && !c.deleted ? c.data : { item, n: 0, last: Date.now(), hours: {} }; putDoc('settings', k, { ...o, fav: !o.fav }).then(draw); };
  const isFav = item => { const c = D.settings.get('foodlib:' + item.key); return !!(c && !c.deleted && c.data.fav); };
  const row = (item, isRecipe) => {
    const per = isRecipe ? item.per : item.per100;
    return h('div', { class: 'nu-it' + (isRecipe ? ' rec' : '') },
      h('button', { type: 'button', class: 'nu-it-m', onclick: () => askQty(item, isRecipe) },
        item.img ? h('img', { class: 'lib-th', src: item.img, alt: '', loading: 'lazy' }) : h('span', { class: 'lib-th' }),
        h('div', { class: 'lib-tx' }, h('b', {}, item.name), h('small', {}, isRecipe ? `${item.portions} portion${item.portions > 1 ? 's' : ''}` : item.brand || '')),
        h('div', { class: 'nu-ek' }, h('b', { class: 'num' }, fmt(per.kcal, 0)), h('small', {}, isRecipe ? 'kcal / portion' : 'kcal / 100 g'), macroBar(per))),
      isRecipe ? '' : h('button', { type: 'button', class: 'nu-fav' + (isFav(item) ? ' on' : ''), 'aria-label': 'Favori', onclick: () => toggleFav(item) }, SVG(IC.star)),
      h('button', { type: 'button', class: 'nu-add', 'aria-label': 'Ajouter', onclick: () => isRecipe ? log(item, 1, true) : askQty(item) }, SVG(IC.plus)));
  };
  const runSearch = async v => { q = v.trim(); if (!q) { res = null; return draw(); } busy = true; draw();
    const t0 = q.toLowerCase(), local = foodLib().map(x => x.item).filter(x => x.name.toLowerCase().includes(t0));
    try { const r = await offSearch(q); res = [...local, ...r.filter(x => !local.some(l => l.key === x.key))]; } catch (e) { res = local; msg(navigator.onLine === false ? 'Hors ligne : seulement tes aliments déjà utilisés' : e.message); }
    busy = false; draw(); };
  const typeCode = () => sheet('Code-barres', '', '', async v => {
    const code = String(v || '').replace(/\D/g, ''); if (code.length < 8) return msg('Code-barres invalide');
    try { askQty(await offBarcode(code)); } catch (e) { msg(e.message); } }, { text: true, ph: 'Les chiffres sous le code-barres', hint: 'Tape les chiffres écrits sous le code-barres du produit.' });
  const scan = () => scanBarcode(async code => { try { askQty(await offBarcode(code)); } catch (e) { msg(e.message + ' (' + code + ')'); } }, typeCode);
  function draw() {
    const fl = foodLib(), body = h('div', { class: 'nu-list' });
    if (res !== null || busy) {
      body.append(h('div', { class: 'fo-k row-k' }, h('span', {}, busy ? 'Je cherche…' : `Résultats pour « ${q} »`), h('button', { type: 'button', class: 'lnk', onclick: () => { res = null; q = ''; draw(); } }, 'Fermer')));
      if (!busy && !res.length) body.append(emptyState(IC.search, 'Rien trouvé', 'Essaie un autre mot, ou ajoute-le en saisie rapide.'));
      (res || []).forEach(x => body.append(row(x)));
    } else if (tab === 3) {
      body.append(h('button', { type: 'button', class: 'nu-dash', onclick: () => recipeEditor(null, () => draw()) }, '+ Créer une recette'));
      const rs = recipes(); if (!rs.length) body.append(emptyState(IC.book, 'Aucune recette', 'Je rangerai tes recettes ici, de A à Z.'));
      rs.forEach(r => body.append(row({ key: 'recipe:' + r.id, name: r.name, portions: r.portions, per: recipePer(r), img: r.img || '' }, true)));
    } else {
      const list = tab === 0 ? fl.filter(x => x.n > 1).sort((a, b) => ((b.hours || {})[hh] || 0) - ((a.hours || {})[hh] || 0) || b.n - a.n)
        : tab === 1 ? fl.slice().sort((a, b) => b.last - a.last) : fl.filter(x => x.fav).sort((a, b) => a.item.name.localeCompare(b.item.name, 'fr'));
      if (!list.length) body.append(tab === 0 ? emptyState(IC.bars, 'Rien de fréquent', 'Ce que tu notes souvent reviendra ici, rangé pour chaque moment de la journée.')
        : tab === 1 ? emptyState(IC.clock, 'Rien de récent', 'Les aliments que tu notes apparaîtront ici.') : emptyState(IC.star, 'Aucun favori', 'Touche l’étoile d’un aliment pour le retrouver ici.'));
      list.slice(0, 40).forEach(x => body.append(row(x.item)));
    }
    const sIn = h('input', { type: 'search', placeholder: 'Chercher', value: q, enterkeyhint: 'search', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); sIn.blur(); runSearch(sIn.value); } } });
    ov.replaceChildren(h('div', { class: 'f-in' },
      h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'),
        pick ? h('div', { class: 'f-title' }, 'Ingrédient') : h('button', { type: 'button', class: 'nu-hour', onclick: () => actions('Moment du repas', Array.from({ length: 24 }, (_, k) => [`${k}h`, () => { hh = k; draw(); }])) }, h('b', { class: 'num' }, `${hh}H`), SVG('<path d="M6 9l6 6 6-6"/>')),
        circBtn('chev', () => { ov.close(); render(); }, 'Terminé')),
      pick ? '' : h('div', { class: 'ctabs' }, ['Fréquents', 'Récents', 'Favoris', 'Mes recettes'].map((t, k) => h('button', { type: 'button', class: k === tab ? 'on' : '', onclick: () => { tab = k; res = null; draw(); } }, t))),
      body,
      h('div', { class: 'nu-bar' }, h('label', { class: 'nu-s' }, SVG(IC.search), sIn),
        h('button', { type: 'button', class: 'nu-b nu-scan', 'aria-label': 'Code-barres', onclick: scan }, SVG(IC.scan)),
        h('button', { type: 'button', class: 'nu-b', 'aria-label': 'Saisie rapide', onclick: () => quickAdd(d, hh, pick ? (item, g) => { ov.close(); pick(item, g); } : null, () => draw()) }, SVG(IC.bolt)))));
    const done = ov.querySelector('.pg-bar > .circ:last-child'); done.replaceChildren(SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>'));
  }
  draw();
}
// saisie rapide : des calories (et macros si tu les connais), sans chercher d'aliment
function quickAdd(d, hh, pick, onDone) {
  const ov = overlay('flow'), v = { name: '', kcal: '', P: '', C: '', L: '', F: '', salt: '', sugar: '' }, extra = ['F', 'salt', 'sugar'];
  const inp = (k, cls, ph) => h('input', { class: cls || '', inputmode: 'decimal', placeholder: ph || '—', value: v[k], oninput: e => { v[k] = e.target.value; } });
  const draw = () => ov.replaceChildren(h('div', { class: 'f-in qa' },
    h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Rapide'), h('span', { class: 'circ-ph' })),
    h('div', { class: 'fo-k' }, 'Nom'), h('input', { class: 'qa-name', placeholder: 'Facultatif — part de gâteau, apéro…', value: v.name, oninput: e => { v.name = e.target.value; } }),
    h('div', { class: 'fo-k' }, 'Énergie'), h('label', { class: 'qa-k' }, inp('kcal'), h('span', {}, 'kcal')),
    h('div', { class: 'fo-k' }, 'Macros, si tu les connais'),
    h('div', { class: 'qa-m' }, [['P', 'Protéines', 'p'], ['C', 'Glucides', 'c'], ['L', 'Lipides', 'l']].map(([k, t, c]) => h('div', {}, h('label', { class: 'qa-b ' + c }, inp(k), h('span', {}, 'g')), h('small', {}, t)))),
    h('div', { class: 'fo-k' }, 'Autres nutriments'),
    ...extra.map(k => h('div', { class: 'qa-r' }, h('label', {}, h('span', {}, NUT.find(x => x[0] === k)[1]), inp(k), h('small', {}, NUT.find(x => x[0] === k)[2])),
      h('button', { type: 'button', class: 'ib', 'aria-label': 'Retirer', onclick: () => { extra.splice(extra.indexOf(k), 1); delete v[k]; draw(); } }, SVG(I.close)))),
    h('button', { type: 'button', class: 'nu-dash', onclick: () => actions('Ajouter un nutriment', NUT.slice(4).filter(x => !extra.includes(x[0])).map(([k, t]) => [t, () => { extra.push(k); v[k] = ''; draw(); }])) }, '+ Ajouter un nutriment'),
    h('div', { class: 'f-foot' }, cta('Ajouter', async () => {
      const kcal = num(v.kcal), P = num(v.P) || 0, C = num(v.C) || 0, L = num(v.L) || 0, k = kcal ?? (P || C || L ? 4 * P + 4 * C + 9 * L : null);
      if (!k || k < 0 || k > 10000) return msg('Indique les calories (ou au moins une macro)');
      const vals = Object.fromEntries(NK.map(n => [n, n === 'kcal' ? k : num(v[n]) || 0])), name = v.name.trim() || 'Rapide';
      if (pick) { ov.close(); return pick({ key: 'quick:' + uid(), name, per100: vals }, 100); }
      const cur = foodDoc(d); await saveFood(d, { ...cur, fast: false, entries: [...cur.entries, { id: uid(), h: hh, key: 'quick', name, ...Object.fromEntries(NK.map(n => [n, r1(vals[n])])) }] });
      ov.close(); msg(`${name} ajouté · ${fmt(k, 0)} kcal`); onDone && onDone(); render();
    }))));
  draw();
}

/* ====== recettes : un plat complet, ajouté d'un geste ====== */
function recipesView() {
  const ov = overlay('flow');
  const draw = () => ov.replaceChildren(h('div', { class: 'f-in' },
    h('div', { class: 'pg-bar' }, circBtn('close', () => { ov.close(); render(); }, 'Fermer'), h('div', { class: 'f-title' }, 'Mes recettes'), h('span', { class: 'circ-ph' })),
    h('button', { type: 'button', class: 'nu-dash', onclick: () => recipeEditor(null, draw) }, '+ Créer une recette'),
    recipes().length ? '' : emptyState(IC.book, 'Aucune recette', 'Je rangerai tes recettes ici, de A à Z.'),
    ...recipes().map(r => { const per = recipePer(r); return h('button', { type: 'button', class: 'nu-it-m card-r', onclick: () => recipeEditor(r, draw) },
      h('div', { class: 'lib-tx' }, h('b', {}, r.name), h('small', {}, `${r.portions} portion${r.portions > 1 ? 's' : ''} · ${r.items.length} ingrédient${r.items.length > 1 ? 's' : ''}`)),
      h('div', { class: 'nu-ek' }, h('b', { class: 'num' }, fmt(per.kcal, 0)), h('small', {}, 'kcal / portion'), macroBar(per))); })));
  draw();
}
function recipeEditor(r, onDone) {
  const ov = overlay('flow'), R = r ? JSON.parse(JSON.stringify(r)) : { id: uid(), name: '', portions: 1, items: [] };
  const draw = () => { const per = recipePer(R), tot = totals(R.items.map(i => scale(i.per100, i.g)));
    ov.replaceChildren(h('div', { class: 'f-in' },
      h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, r ? 'Ma recette' : 'Nouvelle recette'), h('span', { class: 'circ-ph' })),
      h('div', { class: 'fo-k' }, 'Nom'), h('input', { class: 'qa-name', placeholder: 'ex : Bowl poulet riz', value: R.name, oninput: e => { R.name = e.target.value; } }),
      h('div', { class: 'rows' }, h('div', { class: 'row' }, h('div', {}, h('b', {}, 'Portions'), h('small', {}, 'combien de fois tu manges ce plat')), h('label', { class: 'slant' }, h('input', { inputmode: 'decimal', value: String(R.portions), oninput: e => { const v = num(e.target.value); if (v && v > 0 && v <= 50) { R.portions = v; } }, onchange: draw })))),
      h('div', { class: 'nu-sum sm' }, h('div', { class: 'ns-k' }, h('div', {}, h('b', { class: 'num teal big' }, fmt(per.kcal, 0)), h('small', {}, ' kcal / portion')), h('small', {}, `${fmt(tot.kcal, 0)} kcal en tout`)), macroBar(per)),
      h('div', { class: 'fo-k' }, 'Ingrédients'),
      ...R.items.map((i, k) => h('button', { type: 'button', class: 'nu-e', onclick: () => actions(i.name, [
        ['Changer la quantité', () => sheet(i.name, String(i.g), 'g', v => { if (v) { i.g = v; draw(); } }, { min: 1, max: 10000 })],
        ['Retirer', () => { R.items.splice(k, 1); draw(); }, 'danger']]) },
        h('div', { class: 'lib-tx' }, h('b', {}, i.name), h('small', {}, `${fmt(i.g, 0)} g`)), h('div', { class: 'nu-ek' }, h('b', { class: 'num' }, fmt(scale(i.per100, i.g).kcal, 0)), h('small', {}, 'kcal')))),
      h('button', { type: 'button', class: 'nu-dash', onclick: () => addMeal(today(), null, (item, g) => { R.items.push({ key: item.key, name: item.name, g, per100: item.per100 }); draw(); }) }, '+ Ajouter un ingrédient'),
      h('div', { class: 'f-foot' }, cta('Enregistrer la recette', async () => {
        if (!R.name.trim()) return msg('Donne un nom à ta recette'); if (!R.items.length) return msg('Ajoute au moins un ingrédient');
        await putDoc('settings', 'recipe:' + R.id, { name: R.name.trim().slice(0, 80), portions: R.portions, items: R.items }); ov.close(); onDone && onDone(); }),
        r ? cta('Supprimer la recette', () => { if (confirm(`Supprimer « ${r.name} » ? Les repas déjà notés restent.`)) delDoc('settings', 'recipe:' + r.id).then(() => { ov.close(); onDone && onDone(); }); }, 'ghost danger') : '')));
  };
  draw();
}

/* ====== navigation : Aujourd'hui · Musculation · Profil ====== */
const OLD = { ...VIEWS }; const VIEW_WEIGHT_OLD = OLD.weight[1];
for (const k of Object.keys(VIEWS)) delete VIEWS[k];
Object.assign(VIEWS, { weight: ['Aujourd’hui', viewHome], workouts: ['Musculation', viewMuscu], profil: ['Profil', viewProfil], nutrition: ['Nutrition', viewNutri], steps: ['Calories selon les pas', OLD.nutrition[1]], progress: ['Progression', OLD.progress[1]], photos: ['Photos', OLD.photos[1]], sync: ['Synchro', OLD.sync[1]], library: ['Bibliothèque', viewLibrary] });
const NAV = ['weight', 'nutrition', 'workouts', 'profil'], PARENT = { progress: 'workouts', library: 'workouts', steps: 'profil', photos: 'profil', sync: 'profil' };
const navIcon = k => k === 'weight' ? h('span', { class: 'cal' }, String(new Date().getDate())) : SVG(k === 'workouts' ? I.dumb : k === 'nutrition' ? '<path d="M7 3v8a2 2 0 0 0 2 2v8M5 3v5M9 3v5M17 3c-2 2-2 6 0 8v10"/>' : I.user);
render = function () {
  SYNC.stale = false; FORM_DIRTY = false;
  if (!VIEWS[tab]) tab = 'weight';
  const cur = PARENT[tab] || tab, nav = document.getElementById('nav'); nav.replaceChildren();
  NAV.forEach(k => nav.append(h(k === cur ? 'b' : 'a', k === cur ? {} : { href: '#' + k }, navIcon(k), h('span', {}, VIEWS[k][0]))));
  const app = document.getElementById('app'), view = VIEWS[tab][1]();
  const h2 = view.querySelector(':scope > h2'); if (h2 && tab !== 'weight') h2.remove();
  document.body.dataset.view = tab; document.body.classList.toggle('focus', tab === 'workouts' && ((!!draft && !draft.list) || !!PED));
  app.replaceChildren(tab === 'weight' || tab === 'nutrition' || tab === 'workouts' || document.body.classList.contains('focus') ? '' : h('div', { class: 'pg-head' }, NAV.includes(tab) ? h('span', { class: 'circ-ph' }) : circBtn('back', () => { location.hash = PARENT[tab]; }, 'Retour'), h('div', { class: 'f-title' }, VIEWS[tab][0]), h('span', { class: 'circ-ph' })), view);
  app.querySelectorAll('table.stack').forEach(t => { const hs = [...t.querySelectorAll('thead th')].map(x => x.textContent);
    t.querySelectorAll('tbody tr').forEach(r => [...r.cells].forEach((c, i) => { c.dataset.l = hs[i] || ''; })); });
  updateBadge();
};

/* ====== Renommage unique : tes anciens exercices → leur nom dans la bibliothèque ======
   Un ancien nom = un nouveau nom, jamais deux sur le même. Seul le nom change :
   charges, répétitions, ordre et numéro des séries restent exactement les mêmes. */
const RENAME_V = 'migr:lib1';
const RENAME = {
  'Abdo': 'Crunch', 'Crunch lesté': 'Crunch lesté', 'Decline Crunch lesté': 'Crunch décliné', 'Crunch a la poulie': 'Crunch poulie',
  'Chest Dip lesté': 'Dips (buste penché)', 'Décline Bench Press barre': 'Développé décliné barre', 'Incline smith': 'Développé incliné (Smith machine)',
  'Pec fly': 'Pec fly (machine)', 'Low to high fly uni': 'Écarté poulie basse', 'Lateral Raise poulie': 'Élévations latérales poulie',
  'Triceps Pushdown': 'Extension triceps poulie haute (barre)',
  'Curl assis sur banc': 'Curl haltères assis', 'Curl barre ez': 'Curl barre EZ', 'Curl marteau barre droite': 'Curl marteau barre', 'Curl marteau cuff': 'Curl marteau poulie', 'Curl poigne': 'Curl poignets',
  'Rowing, prise V': 'Rowing poulie prise serrée (V)', 'Seated row serré': 'Rowing poulie assis', 'Rowing, prise laarge': 'Rowing prise large', 'Seated Cable Row prise large': 'Rowing poulie prise large',
  'Tirage laaarge': 'Tirage vertical prise large', 'Tirage prise serré prise V': 'Tirage vertical prise serrée (V)', 'Tirage serre neutre': 'Tirage vertical prise serrée',
  'Hip Abduction': 'Abduction machine', 'Leg Extension': 'Leg extension', 'Lying Leg Curl': 'Leg curl allongé',
};
async function renameToLibrary() {
  if (D.settings.get(RENAME_V)) return;
  const to = n => RENAME[n] || n, list = [], gone = [];
  // garde-fou : jamais deux anciens noms vers le même nouveau, ni vers un nom déjà utilisé par un autre exercice
  const used = new Set([...live('workouts').flatMap(w => w.data.sets.map(s => s.exercise)), ...live('exercises').map(e => e.key)]);
  const targets = Object.entries(RENAME).filter(([a]) => used.has(a)).map(([, b]) => b);
  if (new Set(targets).size !== targets.length || Object.entries(RENAME).some(([a, b]) => used.has(a) && a !== b && used.has(b))) { msg('Renommage annulé : deux exercices auraient le même nom'); return; }
  for (const w of live('workouts')) if (w.data.sets.some(s => to(s.exercise) !== s.exercise))
    list.push(['workouts', w.key, { ...w.data, sets: w.data.sets.map(s => ({ ...s, exercise: to(s.exercise) })) }]);
  for (const r of live('settings')) {
    if (r.key.startsWith('routine:') && Array.isArray(r.data.exercises) && r.data.exercises.some(e => to(e.name) !== e.name))
      list.push(['settings', r.key, { ...r.data, exercises: r.data.exercises.map(e => ({ ...e, name: to(e.name) })) }]);
    if (r.key.startsWith('progmeta:') && r.data.ex && Object.keys(r.data.ex).some(k => to(k) !== k))
      list.push(['settings', r.key, { ...r.data, ex: Object.fromEntries(Object.entries(r.data.ex).map(([k, v]) => [to(k), v])) }]);
    if (r.key.startsWith('muscle:') && to(r.key.slice(7)) !== r.key.slice(7)) { list.push(['settings', 'muscle:' + to(r.key.slice(7)), r.data]); gone.push(r.key); }
  }
  // ta fiche d'exercice (repos, réglage, plage de reps, incrément) suit le nouveau nom
  for (const e of live('exercises')) if (to(e.key) !== e.key) { list.push(['exercises', to(e.key), { ...e.data }]); gone.push('ex|' + e.key); }
  list.push(['settings', RENAME_V, { at: Date.now(), map: RENAME }]);
  await putDocs(list);
  for (const g of gone) g.startsWith('ex|') ? await delDoc('exercises', g.slice(3)) : await delDoc('settings', g);
  await loadAll(); render(); msg('Tes exercices portent maintenant les noms de la bibliothèque');
}

/* ====== démarrage ====== */
// Les réglages ne s'ouvrent qu'une fois : on attend la synchro (le PC a peut-être déjà ton profil),
// et un paramétrage déjà fait dans Nutrition compte comme fait.
/* ====== Séance en cours : survit au rechargement ======
   iOS ferme souvent une web app restée en arrière-plan ; au retour, la page repart de zéro.
   Je garde sur l'appareil (pas synchronisé) la séance en cours, le programme en cours d'édition,
   l'onglet et le chrono de repos, et je les remets en place au démarrage. */
const WIP_KEY = 'fittrack:en-cours';
function saveWip() {
  try {
    if (!draft && !PED && !rdraft) { localStorage.removeItem(WIP_KEY); return; }
    localStorage.setItem(WIP_KEY, JSON.stringify({ v: 1, at: Date.now(), tab, draft, PED, rdraft, rest: REST.tick ? { end: REST.end, beeped: REST.beeped } : null }));
  } catch (e) { }
}
function restoreWip() {
  try {
    const w = JSON.parse(localStorage.getItem(WIP_KEY) || 'null');
    if (!w || w.v !== 1 || Date.now() - w.at > 18 * 3600e3) return localStorage.removeItem(WIP_KEY);   // au-delà de 18 h, je considère la séance abandonnée
    draft = w.draft; PED = w.PED; rdraft = w.rdraft;
    if (w.tab) { tab = w.tab; history.replaceState(null, '', '#' + w.tab); }
    if (w.rest && w.rest.end > Date.now() - 300e3) { REST.end = w.rest.end; REST.beeped = w.rest.beeped; setTimeout(() => { restUI().hidden = false; clearInterval(REST.tick); REST.tick = setInterval(restTick, 250); restTick(); }, 0); }
  } catch (e) { }
}
restoreWip();
const _render2 = render;
render = function () { _render2(); saveWip(); };
['pagehide', 'blur'].forEach(ev => window.addEventListener(ev, saveWip));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveWip(); });
document.addEventListener('input', () => { clearTimeout(saveWip.t); saveWip.t = setTimeout(saveWip, 400); }, true);
setInterval(() => { if (draft || PED) saveWip(); }, 3000);   // les molettes changent la séance sans passer par render

// attend qu'une synchro complète soit finie (celle lancée par initApp peut déjà tourner)
async function syncDone() { const z = ms => new Promise(r => setTimeout(r, ms)); while (SYNC.running) await z(150); await syncNow(); while (SYNC.running) await z(150); }
// Appareil neuf (par ex. l'app ajoutée à l'écran d'accueil de l'iPhone, qui a son propre stockage, séparé de Safari) :
// je demande d'abord le code d'appairage pour tout récupérer depuis le PC, au lieu de repartir de zéro.
function askPairing() {
  return new Promise(done => {
    const ov = overlay('flow'), inp = h('input', { class: 'qa-name', value: META.token || '', placeholder: 'ex : abcd-efgh', autocapitalize: 'off', autocomplete: 'off' });
    const err = h('p', { class: 'note' });
    const tryIt = async () => { META.token = inp.value.trim(); await saveMeta(); err.textContent = 'Je me connecte au PC…'; await syncDone();
      if (SYNC.status === 'ok') { ov.close(); done(true); } else err.textContent = SYNC.status === 'auth' ? 'Code refusé : vérifie-le dans Synchro sur le PC.' : 'Le PC ne répond pas : même Wi-Fi, ./run.sh lancé ?'; };
    ov.append(h('div', { class: 'f-in' }, h('div', { class: 'f-head' }, h('div', { class: 'f-top' }, h('span', { class: 'circ-ph' }), h('div', { class: 'f-title' }, 'Synchro'), h('span', { class: 'circ-ph' }))),
      h('div', { class: 'ask' }, h('h3', { class: 'q' }, 'Je récupère tes données.'), h('p', { class: 'qs' }, 'Cet appareil est vide. Entre le code d’appairage affiché sur le PC (Profil › Synchronisation) : je reprends tout ce que tu avais.')),
      inp, err, h('div', { class: 'f-foot' }, cta('Récupérer mes données', tryIt), cta('Plus tard', () => { ov.close(); done(false); }, 'ghost'))));
    setTimeout(() => inp.focus(), 80);
  });
}
initApp().then(async () => {
  await syncDone();
  if (!META.lastSync && SYNC.status === 'auth') { if (!await askPairing()) return; }
  if (!META.lastSync && SYNC.status !== 'ok') return;   // jamais synchronisé et PC injoignable : je ne lance pas les réglages à l'aveugle
  if (SYNC.status === 'ok' && live('workouts').length) await renameToLibrary();   // seulement à jour avec le PC, sinon au prochain lancement
  const p = coach(); if (p.nutriDone) return;
  const np = nutriDoc();
  if (np && num(np.base)) return saveCoach({ ...p, nutriDone: true, kcal: num(np.base), kcalManual: true, steps: num(np.refSteps) || 15000,
    sex: np.sex || p.sex, age: np.age || p.age, height: np.height || p.height, sessions: num(np.sessions) ?? p.sessions, phaseStart: today(), lastDecision: today() });
  if (!document.querySelector('.ov')) nutritionFlow(() => nutritionConcept(render));
}).catch(e => { document.getElementById('app').textContent = 'Erreur de chargement : ' + e.message; });
