"use strict";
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
      { label: 'La régularité', head: [h('b', {}, 'Chaque jour'), ', le même objectif :'],
        rows: [['Ton objectif', 'ton palier'], ['Plus de pas', 'pas de bonus'], ['Un écart', 'ne se rattrape pas'], ['Le lendemain', 'on reprend']],
        footBig: true, foot: ['Un écart ', h('b', {}, 'ne se compense pas'), ' : le lendemain, tu reprends ton objectif normal.'] }],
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
    'Ton objectif du jour est ton palier, fixe : les pas ne donnent pas de calories en plus, et un écart ne se rattrape pas les jours suivants, tu reprends simplement ton objectif.',
    'Le pas de 200 kcal, ces durées et l’objectif fixe sont des choix de ma méthode ; les publications ci-dessous en fondent le principe.'], [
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
