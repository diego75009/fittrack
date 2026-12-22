"use strict";
/* ====== écran Aujourd'hui ====== */
let dayView = null;
const DOW = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'], MON = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const longDate = d => { const x = new Date(d + 'T00:00:00'); return `${DOW[x.getDay()]} ${x.getDate()} ${MON[x.getMonth()]}`; };
const initials = n => (n || '').trim().split(/[\s-]+/).filter(Boolean).slice(0, 2).map(s => s[0].toUpperCase()).join('') || 'FT';
function topBar() {
  const p = coach(), n = streak();
  return h('div', { class: 'topbar' }, h('div', { class: 'logo' }, 'FT'), h('div', { class: 'tb-r' },
    h('button', { type: 'button', class: 'streak' + (n ? ' on' : ''), 'aria-label': `Série de ${n} jours`, onclick: () => { const si = streakInfo();
      actions(`${si.n} jour${si.n > 1 ? 's' : ''} d’affilée`, [[si.text, () => {}], [`Un jour compte quand tu fais tes ${stepGoal()} pas`, () => {}]]); } }, SVG(I.flame), h('b', {}, String(n))),
    h('a', { class: 'avatar', href: '#profil', 'aria-label': 'Profil' }, initials(p.name))));
}
/* ====== Moteur des paliers : je propose, tu décides ====== */
const PALIER = 200;
const lipidGpk = p => { const m = num(p.maint), k = num(p.kcal);
  if (p.phase !== 'cut' || !m || !k || k >= m) return 1;
  return clamp(1 - 0.2 * (m - k) / 600, 0.8, 1); };              // le déficit se creuse → lipides vers 0,8 g/kg
// Objectif du jour sans régulation : ta base (au cap de pas) + les pas en plus ou en moins
function baseTarget(d) {
  const p = coach(), k = num(p.kcal) || kcalOf(p); if (!k || paused(d)) return null;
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
  const win = e => S.weights.filter(r => r.date > addDays(e, -7) && r.date <= e && !ignoredW(r.date)).map(r => r.kg);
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
  if (pauseOn()) return null;   // Diet Break : plus aucun objectif ni jugement
  if (p.ignore && !p.ignore.until) return { ...base, prop: { kcal: k, patch: {} }, title: 'On garde', text: 'Tes pesées sont ignorées : je garde ton palier jusqu’à ce que tu reprennes.' };
  if (p.reset) {
    const w = Math.floor((dayNum(t) - dayNum(p.reset.start)) / 7), L = p.reset.weeks || 4, plan = L === 6 ? [-PALIER, -2 * PALIER, -3 * PALIER, -2 * PALIER, -PALIER, 0] : [-PALIER, -2 * PALIER, -PALIER, 0], next = w + 1;
    if (since < 7) return { ...base, wait: 7 - since, title: `Reset · semaine ${Math.min(w + 1, L)} sur ${L}`, text: 'Une descente puis une remontée : je te propose le palier suivant chaque semaine.' };
    if (next >= plan.length) return { ...base, prop: { kcal: p.reset.base, patch: { reset: null } }, title: 'Fin du Reset', text: `Le Reset est fini : tu reviens à ${p.reset.base} kcal.` };
    return { ...base, prop: { kcal: p.reset.base + plan[next], patch: {} }, title: `Reset · semaine ${next + 1} sur ${L}`, text: next < L / 2 ? 'On descend encore d’un palier.' : 'On remonte d’un palier.' };
  }
  // après un changement de palier, j'attends 7 jours (28 en prise de masse) avant de juger : avant, la moyenne des
  // 7 derniers jours contient encore surtout des jours à l'ancien palier
  const pals = p.paliers || []; let changed = null;
  for (let i = pals.length - 1; i > 0; i--) if (pals[i].kcal !== pals[i - 1].kcal) { changed = pals[i].date; break; }
  const onIt = changed ? dayNum(t) - dayNum(changed) : 999;
  if (onIt < every) { const left = every - onIt;
    return { ...base, wait: left, prop: { kcal: k, patch: {} }, title: 'On garde',
      text: `Tu es à ${k} kcal depuis le ${shortDate(changed)} : j’attends ${every} jours sur ce palier avant de juger. Prochain point dans ${left} jour${left > 1 ? 's' : ''}.` }; }
  const tr = trend(t, every === 28 ? 28 : 7), adh = adherence(t);
  if (!tr) return { ...base, prop: { kcal: k, patch: {} }, title: 'On garde', text: 'Pèse-toi au moins 3 matins par semaine : je compare la moyenne de cette semaine à celle d’avant.' };
  if (adh && Math.abs(adh.diff) > 150) return { ...base, tr, adh, prop: { kcal: k, patch: {} }, title: 'Tes calories d’abord',
    text: `Cette semaine tu étais en moyenne à ${sign(adh.diff, 0)} kcal de ton objectif. Je ne change pas de palier tant que ton total n’est pas respecté : ton poids ne me dirait rien de fiable.` };
  const r = tr.rate, rs = `${sign(tr.delta, 2)} kg (${sign(r, 2)} %/sem.)`;
  const P = (kcal, text, patch = {}) => ({ ...base, tr, adh, prop: { kcal, patch }, title: kcal > k ? `+${PALIER} kcal` : kcal < k ? `−${PALIER} kcal` : 'On garde', text: `${rs}. ${text}` });
  switch (p.phase) {
    case 'search':
      if (r < -0.25) return P(k, 'Ton poids baisse : on ne touche à rien.');
      return r <= 0.25 ? P(k + PALIER, 'Ton poids s’arrête : je monte d’un palier pour chercher plus haut.')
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
      if (r < -0.25) return P(k, 'Ton poids baisse : on ne touche à rien.');
      if (r <= 0.25) return P(k + PALIER, 'Ton poids stagne : je remonte d’un palier.');
      if (m && k + PALIER >= m) return P(k - 2 * PALIER, `Ton poids remonte près de ta maintenance optimisée : elle était le palier d’avant, ${k - PALIER} kcal. La remontée est finie : la descente reprend à ${k - 2 * PALIER} kcal.`, { maint: k - PALIER, phase: 'cut' });
      return P(k, 'Ton poids monte : je ne touche à rien jusqu’à ce qu’il stagne.');
    case 'reverse':
      if (r <= 0.25) return P(k + PALIER, r < -0.25 ? 'Ton poids baisse : je comble le déficit d’un palier de plus.' : 'Ton poids stagne : je comble le déficit d’un palier de plus.');
      if (m && k + PALIER >= m) return { ...P(k + PALIER, 'Ton poids monte, à 200 kcal de ta maintenance : je te propose +200 pour vérifier. Si c’est ta maintenance, dis-le-moi.'), isMaint: true };
      return P(k, 'Ton poids monte : je ne touche à rien jusqu’à ce qu’il stagne.');
    case 'bulk': {
      const mo = weeksIn(p) / 4.35, end = mo >= 8 ? ' Ça fait 8 mois : ta prise de masse arrive à son terme.' : mo < 4 ? ` Mois ${Math.floor(mo) + 1} sur 4 à 8.` : ` Mois ${Math.floor(mo) + 1} : tu peux finir entre 4 et 8 mois.`;
      if (r < -0.05) return P(k + PALIER, `Point des 28 jours : ${sign(tr.delta, 2)} kg sur le mois. Ton poids baisse : je monte d’un palier.` + end);
      return P(k, `Point des 28 jours : ${sign(tr.delta, 2)} kg sur le mois : on ne touche à rien.` + end);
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
    applyKcal(nk, { phase: k, phaseStart: today(), pause: pausePlanned() ? coach().pause : null, reset: null }, 'changement de phase');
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
  endPlannedPause();
  const d = dayView || today(), isToday = d === today(), x = dayData(d), p = coach();
  const w = h('div', { class: 'mp' });
  const go = nd => { if (nd > today()) return; dayView = nd === today() ? null : nd; render(); };
  w.append(topBar(),
    h('div', { class: 'mp-ph' }, circBtn('back', () => go(addDays(d, -1)), 'Jour précédent'),
      h('button', { type: 'button', class: 'ph', onclick: phaseHub }, h('div', { class: 'ph-t' }, (pauseOn(d) ? 'Diet Break' : (p.reset ? 'Reset · ' : '') + phaseOf(p.phase)[1])),
        h('div', { class: 'ph-s' }, (isToday ? 'ce matin' : longDate(d)) + ' · tendance de 7 jours')),
      isToday ? circBtn('info', openSources, 'Mes sources') : circBtn('chev', () => go(addDays(d, 1)), 'Jour suivant')));
  // les quatre lignes
  const goalSt = p.nutriDone && !paused(d) ? num(p.steps) : null, goalK = p.nutriDone ? dayTarget(d) : null, eaten = x.kcal ?? goalK;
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
  w.append(h('button', { type: 'button', class: 'mp-hist', onclick: () => historyView() }, SVG(ICO.avg), 'Historique', h('small', {}, 'poids · pas · calories'), SVG(I.chev)));
  // la phrase
  const tr = trend(d, 7), r = tr ? tr.rate : null;
  const say = pauseOn(d) ? ['En ', h('em', { class: 'teal' }, 'pause'), '.'] : p.ignore && !p.ignore.until ? ['Ton poids est ', h('em', { class: 'o' }, 'ignoré'), '.']
    : r === null ? ['Il me faut ', h('em', { class: 'gold' }, '3 pesées'), ' par semaine pour lire ta tendance.']
    : r < -0.25 ? ['Ton poids ', h('em', { class: 'gold' }, 'baisse'), ' encore.'] : r > 0.25 ? ['Ton poids ', h('em', { class: 'o' }, 'monte'), '.'] : ['Ton poids ', h('em', { class: 'teal' }, 'stagne'), '.'];
  w.append(h('p', { class: 'mp-say' }, ...say));
  if (pausePlanned()) w.append(h('p', { class: 'note' }, `Pause prévue ${pauseDates(p.pause)} : pendant ces jours, plus d’objectif ni de proposition.`));
  if (isToday && p.nutriDone) { const si = streakInfo(); w.insertBefore(h('p', { class: 'streak-l' + (si.done ? ' ok' : '') }, SVG(I.flame), si.text), w.querySelector('.mp-say')); }
  // je te propose
  const c = coachPoint();
  if (c && p.nutriDone) {
    const k = c.k, nk = c.prop ? c.prop.kcal : k, up = nk > k, dn = nk < k;
    // une phrase claire : on garde, je te propose de descendre à…, je te propose de monter à…
    const box = h('div', { class: 'mp-prop' }, h('div', { class: 'mp-k' }, up ? 'Je te propose de monter à' : dn ? 'Je te propose de descendre à' : 'On garde tes calories'),
      h('div', { class: 'mp-big' }, h('b', { class: 'num' }, String(nk)), h('span', {}, up || dn ? ` kcal par jour, au lieu de ${k} (${up ? '+' : '−'}${Math.abs(nk - k)})` : ' kcal par jour, comme maintenant')),
      h('p', { class: 'mp-why' }, c.text));
    const opt = (t, s2, fn, main) => h('button', { type: 'button', class: 'mp-o' + (main ? ' main' : ''), onclick: fn }, h('b', {}, t), s2 ? h('small', {}, s2) : '');
    if (c.prop && (up || dn)) box.append(opt(up ? `Monter à ${nk} kcal` : `Descendre à ${nk} kcal`, `${k} → ${nk} kcal`, () => applyKcal(nk, c.prop.patch, c.title), true));
    else if (c.prop && c.prop.patch && Object.keys(c.prop.patch).length) box.append(opt('Valider', c.title, () => applyKcal(nk, c.prop.patch, c.title), true));
    if (c.isMaint) box.append(opt('C’est ma maintenance', `Je reste à ${k} kcal`, () => applyKcal(k, { phase: 'maint', maint: k }, 'maintenance trouvée')));
    box.append(opt(up || dn ? 'Ne rien changer' : 'D’accord, on garde', `Je garde mes ${k} kcal`, () => applyKcal(k, {}, 'gardé'), !(up || dn) && !(c.prop && c.prop.patch && Object.keys(c.prop.patch).length)));
    box.append(h('div', { class: 'mp-man' }, h('button', { type: 'button', class: 'lnk', onclick: () => applyKcal(k - PALIER, {}, 'à la main') }, `−${PALIER} kcal`),
      h('span', { class: 'muted' }, 'à la main'), h('button', { type: 'button', class: 'lnk', onclick: () => applyKcal(k + PALIER, {}, 'à la main') }, `+${PALIER} kcal`)));
    w.append(box);
  }
  if (p.nutriDone) w.append(phaseChoices());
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
