"use strict";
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
  if (p.pause) {
    if (t < p.pause.until) return { ...base, prop: { kcal: k, patch: {} }, wait: dayNum(p.pause.until) - dayNum(t), title: 'Pause en cours', text: `Tu manges à ta maintenance jusqu’au ${fmtDate(p.pause.until).slice(0, 5)}. Ensuite je te ramène à ${p.pause.back} kcal.` };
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

/* ====== Phases guidées : ce que je fais chaque matin, et après ====== */
// pesées ignorées (blessure, maladie, voyage) : elles ne comptent plus dans la tendance
const ignoredW = d => { const ig = coach().ignore; return !!(ig && d >= ig.from && (!ig.until || d <= ig.until)); };
const PH_GUIDE = {
  up: { cta: 'Remonter mes calories', head: ['Tu ', ['remontes vers ta maintenance'], ' optimisée, 200 kcal à la fois.'],
    small: 'Avec le protocole de la Pré-préparation. Quand ton palier l’a rejointe, la descente peut reprendre — et ce cycle peut se répéter autant qu’il faut.',
    rules: [['baisse', 'on ne touche à rien'], ['stagne', '+200 kcal'], ['monte', [['Je ne touche à rien'], ' jusqu’à ce que ton poids stagne, sauf à 200 kcal près de ta maintenance optimisée : là, ', ['ta maintenance est le palier d’avant']]]],
    after: [['Ton poids remonte près de ta maintenance optimisée', 'La remontée est finie : la descente reprend.'], ['Tu as retrouvé la composition que tu voulais', 'Le régime inversé comble le déficit jusqu’à ta maintenance.'], ['Tu as besoin de souffler', 'Le Diet Break met tout en pause.']] },
  reverse: { cta: 'Commencer mon régime inversé', head: ['Tu ', ['combles le déficit'], ' jusqu’à ta maintenance, 200 kcal à la fois.'],
    small: 'C’est la phase la plus délicate de ma méthode : la rigueur alimentaire y est cruciale, évite au maximum l’à-peu-près sur le total.',
    rules: [['baisse', '+200 kcal'], ['stagne', '+200 kcal'], ['monte', [['Je ne touche à rien'], ' jusqu’à ce que ton poids stagne, sauf à 200 kcal près de ta maintenance optimisée : là, ', ['je te propose +200 pour vérifier'], ', encore et encore, jusqu’à ce que tu me dises que c’est ta maintenance.']]],
    after: [['Ton poids remonte près de ta maintenance optimisée', 'Ta maintenance optimisée était le palier d’avant. Tu peux vivre là, ou prendre du poids.'], ['Tu as besoin de souffler', 'Le Diet Break met tout en pause.']] },
  cut: { cta: 'Commencer ma descente', head: ['Tu ', ['descends à ton rythme'], ', 0,5 à 1 % de ton poids par semaine.'],
    small: 'Tu pars de ta maintenance moins 200 kcal, et je ne descends d’un palier que quand ton poids stagne.',
    rules: [['baisse', 'on ne touche à rien'], ['stagne', '−200 kcal'], ['monte', '−200 kcal']],
    after: [['Tu es épuisé et tu ne perds plus', 'La remontée calorique te ramène vers ta maintenance, 200 kcal à la fois.'], ['Tu as retrouvé la composition que tu voulais', 'Le régime inversé comble le déficit jusqu’à ta maintenance.'], ['Tu as besoin de souffler', 'Le Diet Break met tout en pause.']] },
  search: { cta: 'Chercher ma maintenance', head: ['Tu cherches ', ['le plus haut apport'], ' avec lequel ton poids reste stable.'],
    small: 'Je monte par paliers de 200 kcal (50 g de glucides) tant que ton poids ne monte pas.',
    rules: [['baisse', '+200 kcal'], ['stagne', '+200 kcal'], ['monte', [['Ta maintenance optimisée est le palier d’avant'], ' : je te propose de passer en Maintenance.']]],
    after: [['Ton poids monte', 'Ta maintenance optimisée est le palier d’avant : tu peux vivre là.'], ['Tu veux perdre du gras', 'La descente part de ta maintenance moins 200 kcal.'], ['Tu veux prendre du poids', 'La prise de masse se fait à ta maintenance plus 200 kcal.']] },
  maint: { cta: 'Passer en maintenance', head: ['Tu vis à ', ['ta maintenance optimisée'], '.'],
    small: 'Tu manges au plus haut apport où ton poids reste stable. Je ne corrige que s’il dérive.',
    rules: [['baisse', '+200 kcal'], ['stagne', 'on ne touche à rien'], ['monte', '−200 kcal']],
    after: [['Tu veux perdre du gras', 'La descente part de ta maintenance moins 200 kcal.'], ['Tu veux prendre du poids', 'La prise de masse se fait à ta maintenance plus 200 kcal.']] },
  bulk: { cta: 'Commencer ma prise de masse', head: ['Tu prends du poids ', ['doucement'], ', 200 kcal au-dessus de ta maintenance.'],
    small: 'Sur 4 à 8 mois, avec un point tous les 28 jours.',
    rules: [['baisse', 'on ne touche à rien'], ['stagne', 'on ne touche à rien'], ['monte', 'on ne touche à rien : on fait le point tous les 28 jours']],
    after: [['Tu as fini ta prise de masse (4 à 8 mois)', 'La descente part de ta maintenance moins 200 kcal.'], ['Tu veux garder ton poids', 'La maintenance te stabilise à ta maintenance optimisée.']] },
};
const rich = parts => parts.map(x => Array.isArray(x) ? h('b', {}, ...rich(x)) : x);
function phaseSheet(target) {
  const p = coach(), k = num(p.kcal) || kcalOf(p), to = startKcal(p, target), G = PH_GUIDE[target], ph = phaseOf(target);
  const ov = overlay('flow phs-ov'); let tab = 0;
  const adv = adviceMacros({ ...p, phase: target, kcal: to }, to) || { P: 0, L: 0, F: 0 }, M = { ...adv };
  const carbs = () => Math.max(0, Math.round((to - 4 * M.P - 9 * M.L) / 4));
  const b = bodyOf(p), per = (g, ref) => ref ? `${fmt(g / ref, 1)} g par kilo` : '';
  const draw = () => {
    const cg = h('b', { class: 'num' }, String(carbs()));
    const mrow = (label, key, sub) => h('div', { class: 'row' }, h('div', {}, h('b', {}, label), h('small', {}, sub)), h('label', { class: 'slant' },
      h('input', { inputmode: 'numeric', value: String(M[key]), oninput: e => { const v = num(e.target.value); if (v !== null && v >= 0 && v < 1000) { M[key] = Math.round(v); cg.textContent = String(carbs()); } } }), h('span', {}, 'g')));
    ov.replaceChildren(h('div', { class: 'f-in' },
      h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('span', {}, ''), circBtn('info', openSources, 'Mes sources')),
      h('section', { class: 'phs-hero' }, h('h2', { class: 'fo-name' }, ph[1]), h('div', { class: 'pe-type' }, ph[2]),
        h('p', { class: 'phs-now' }, h('b', {}, 'Dès aujourd’hui'), ' : les jours déjà passés gardent leurs objectifs.'),
        h('div', { class: 'phs-k' }, h('span', { class: 'num dim' }, String(k)), h('span', { class: 'phs-arr' }, '→'), h('b', { class: 'num' }, String(to)), h('small', {}, 'kcal'))),
      h('p', { class: 'note' }, 'Je te conseille cette répartition de tes calories. Touche un chiffre pour l’ajuster.'),
      h('div', { class: 'rows' }, mrow('Protéines', 'P', per(adv.P, b && b.ref)), mrow('Lipides', 'L', per(adv.L, b && b.ref)),
        h('div', { class: 'row' }, h('div', {}, h('b', {}, 'Glucides'), h('small', {}, 'le reste de tes calories')), h('span', { class: 'rv' }, cg, ' g')),
        mrow('Fibres', 'F', '15 g pour 1000 kcal')),
      h('p', { class: 'mp-say phs-say' }, ...G.head.map(x => Array.isArray(x) ? h('em', { class: 'teal' }, x[0]) : x)), h('p', { class: 'note' }, G.small),
      h('div', { class: 'ctabs' }, ['Chaque matin', 'Et après'].map((t, i) => h('button', { type: 'button', class: i === tab ? 'on' : '', onclick: () => { tab = i; draw(); } }, t))),
      tab === 0 ? h('div', { class: 'cbox phs-rules' }, G.rules.map(([w, t]) => h('div', { class: 'phs-r' },
          h('span', { class: 'phs-w ' + w }, { baisse: '↓', stagne: '→', monte: '↑' }[w], ' Le poids ', w), h('span', { class: 'phs-t' }, ...(Array.isArray(t) ? rich(t) : [h('b', {}, t)])))),
        h('p', { class: 'cb-f' }, 'Un palier, c’est 200 kcal (par exemple +50 g de glucides). Après chaque changement, laisse passer quelques jours avant de juger : l’eau peut masquer la vraie tendance de ton poids.'))
        : h('div', { class: 'cbox phs-after' }, G.after.map(([t, x]) => h('div', { class: 'phs-a' }, h('b', {}, t), h('p', {}, x)))),
      disclaimer('Je ne suis pas un dispositif médical : ces chiffres sont des estimations, pas un avis médical.'),
      h('div', { class: 'f-foot' }, cta(G.cta, async () => {
        const manual = M.P !== adv.P || M.L !== adv.L || M.F !== adv.F;
        await applyKcal(to, { phase: target, phaseStart: today(), pause: null, reset: null, ...(manual ? { macroManual: true, P: M.P, L: M.L, F: M.F } : { macroManual: false, P: null, L: null, F: null }) }, ph[1]);
        ov.close(); }), cta('Pas maintenant', () => ov.close(), 'ghost'))));
  };
  draw();
}
// « Depuis quand ? » : je touche le premier jour (pause ou pesées à ignorer)
function sinceSheet(o) {
  const ov = overlay('flow'), days = Array.from({ length: o.n }, (_, i) => addDays(today(), i - o.n + 1)); let sel = today();
  const vals = days.map(o.val), max = Math.max(1, ...vals.filter(v => v != null)), min = o.kind === 'kg' ? Math.min(...vals.filter(v => v != null)) - .5 : 0;
  const draw = () => ov.replaceChildren(h('div', { class: 'f-in' },
    h('div', { class: 'f-head' }, h('div', { class: 'f-top' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, o.title), h('span', { class: 'circ-ph' }))),
    h('div', { class: 'ask' }, h('h3', { class: 'q' }, o.q), h('p', { class: 'qs' }, o.sub)),
    h('div', { class: 'since ' + o.kind }, days.map((d, i) => { const v = vals[i], on = d >= sel;
      return h('button', { type: 'button', class: 'sc-d' + (on ? ' on' : '') + (d === sel ? ' first' : ''), onclick: () => { sel = d; draw(); } },
        h('span', { class: 'sc-bar' }, v == null ? '' : o.kind === 'kg' ? h('i', { class: 'dot', style: `bottom:${((v - min) / ((max - min) || 1)) * 80 + 5}%` }, h('em', {}, fmt(v, 1))) : h('i', { style: `height:${v / max * 100}%` })),
        h('small', {}, ['D', 'L', 'M', 'M', 'J', 'V', 'S'][new Date(d + 'T00:00:00').getDay()]), h('b', {}, String(+d.slice(8)))); })),
    h('p', { class: 'note' }, o.hint),
    h('div', { class: 'f-foot' }, cta(sel === today() ? 'À partir d’aujourd’hui' : `À partir du ${fmtDate(sel).slice(0, 5)}`, () => { ov.close(); o.done(sel); }), cta('Pas maintenant', () => ov.close(), 'ghost'))));
  draw();
}
function dietBreak() {
  const p = coach(), k = num(p.kcal) || kcalOf(p), m = num(p.maint) || k + PALIER;
  sinceSheet({ title: 'Diet Break', q: 'Depuis quand es-tu en pause ?', sub: 'Tes 14 derniers jours de calories.', n: 14, kind: 'kcal', val: d => dayData(d).kcal ?? baseTarget(d),
    hint: `Touche le premier jour de ta pause. Pendant 2 semaines, tu manges à ta maintenance (${m} kcal), puis je te ramène à ${k} kcal.`,
    done: from => applyKcal(m, { pause: { from, until: addDays(from, 14), back: k } }, 'Diet Break') });
}
function ignoreWeights() {
  sinceSheet({ title: 'Pesées', q: 'Depuis quand ?', sub: 'Tes 7 derniers jours de pesées.', n: 7, kind: 'kg', val: d => (S.weights.find(r => r.date === d) || {}).kg ?? null,
    hint: 'Touche le premier jour à ignorer : celui où ton poids a commencé à monter, ou aujourd’hui. Je ne les compte plus dans ta tendance jusqu’à ce que tu reprennes.',
    done: from => { const p = coach(); applyKcal(num(p.kcal) || kcalOf(p), { ignore: { from } }, 'pesées ignorées'); } });
}
function phaseChoices() {
  const p = coach(), ph = p.phase, ig = p.ignore && !p.ignore.until;
  const o = (t, s, fn) => h('button', { type: 'button', class: 'mp-o', onclick: fn }, h('b', {}, t), s ? h('small', {}, s) : '');
  const list = [];
  if (ph === 'cut') list.push(o('Remonter mes calories', 'Je suis épuisé et je ne perds plus', () => phaseSheet('up')), o('Commencer mon régime inversé', 'J’ai retrouvé la composition que je voulais', () => phaseSheet('reverse')));
  if (ph === 'cut' && !p.pause && !p.reset) list.push(o('Diet Break', 'J’ai besoin d’une pause', dietBreak), o('Reset', 'Une descente puis une remontée', () => actions('Reset', [4, 6].map(n => [`Sur ${n} semaines`, () => { const k = num(p.kcal) || kcalOf(p); applyKcal(k - PALIER, { reset: { start: today(), base: k, weeks: n } }, 'Reset'); }]))));
  if (ph === 'up' || ph === 'reverse') list.push(o('C’est ma maintenance', 'Mon poids est stable à ce palier', () => phaseSheet('maint')), o('Reprendre ma descente', 'Je suis prêt à repartir', () => phaseSheet('cut')));
  if (ph === 'maint' || ph === 'search') list.push(o('Commencer une descente', 'Perdre du gras en mangeant moins', () => phaseSheet('cut')), o('Commencer une prise de masse', 'Prendre du poids', () => phaseSheet('bulk')));
  if (ph === 'bulk') list.push(o('Finir ma prise de masse', 'Passer en descente ou en maintenance', () => actions('Et maintenant ?', [['Une descente', () => phaseSheet('cut')], ['La maintenance', () => phaseSheet('maint')]])));
  list.push(ig ? o('Reprendre mes pesées', `Ignorées depuis le ${fmtDate(p.ignore.from).slice(0, 5)}`, () => applyKcal(num(p.kcal) || kcalOf(p), { ignore: { ...p.ignore, until: addDays(today(), -1) } }, 'pesées reprises'))
    : o('Ignorer mes pesées', 'Je suis blessé, malade, en voyage…', ignoreWeights));
  list.push(o('Modifier mes objectifs moi-même', '', () => nutritionFlow(render, 4)));
  return h('section', { class: 'mp-choices' }, h('div', { class: 'mp-k' }, 'Ma phase'), ...list,
    h('button', { type: 'button', class: 'lnk', onclick: () => phaseSheet(ph) }, `Revoir comment marche la ${phaseOf(ph)[1].toLowerCase()}`));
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
    if (c.isMaint) box.append(opt('C’est ma maintenance', `Je reste à ${k} kcal`, () => applyKcal(k, { phase: 'maint', maint: k }, 'maintenance trouvée')));
    box.append(opt('Ne rien changer', `Je garde mes ${k} kcal`, () => applyKcal(k, {}, 'gardé')));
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
