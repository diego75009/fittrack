"use strict";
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
        h('div', {}, h('b', {}, x.name), h('small', {}, `${longDate(x.date)}${x.duration_min ? ' · ' + fmtDur(x.duration_min) : ''} · ${g.length} exercices · ${x.sets.length} séries`)), SVG(I.chev, 'chev')));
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
      const sets = h('div', { class: 'sets2' }, h('div', { class: 'st-h' }, h('span', {}, '#'), h('span', {}, 'Avant'), h('span', {}, 'kg'), h('span', {}, 'reps'), h('span', {}, 'RIR'), h('span', {})));
      ex.sets.forEach((s, j) => {
        const p0 = prev[j], q = (s.tw != null || s.tr != null) ? { weight: s.tw ?? (p0 ? p0.weight : ''), reps: s.tr ?? (p0 ? p0.reps : '') } : p0;
        const row = h('div', { class: 'st-r' }), ck = h('button', { type: 'button', class: 'ck', 'aria-label': 'Valider la série' }, SVG('<path d="M5 12.5l4.5 4.5L19 7.5"/>'));
        const paint = () => { row.classList.toggle('done', !!s.done); upd(); chk(); };
        const wIn = h('input', { inputmode: 'decimal', placeholder: q && q.weight !== '' ? String(q.weight) : '–', value: s.weight, oninput: e => { s.weight = e.target.value.replace(',', '.'); s.done = s.weight !== '' && s.reps !== ''; paint(); } });
        const rIn = h('input', { inputmode: 'numeric', placeholder: q && q.reps !== '' ? String(q.reps) : '–', value: s.reps, oninput: e => { s.reps = e.target.value; s.done = s.weight !== '' && s.reps !== ''; paint(); } });
        ck.onclick = () => { if (!s.done) { if (s.weight === '' && q) s.weight = q.weight; if (s.reps === '' && q) s.reps = q.reps; wIn.value = s.weight; rIn.value = s.reps; s.done = s.weight !== '' && s.reps !== ''; if (s.done) startRest(ex.name); } else s.done = false; paint(); };
        // RIR : touche pour passer de – à 0, 1, 2, puis échauffement
        const RC = [undefined, 0, 1, 2, 'w'], rb = h('button', { type: 'button', class: 'st-rir', 'aria-label': 'RIR' });
        const paintR = () => { rb.className = 'st-rir' + (s.rir === undefined ? '' : ' r' + s.rir); rb.textContent = s.rir === undefined ? '–' : s.rir === 'w' ? 'Éch.' : String(s.rir); };
        rb.onclick = () => { s.rir = RC[(RC.indexOf(s.rir) + 1) % RC.length]; paintR(); upd(); }; paintR();
        row.append(h('span', { class: 'st-no num' }, String(j + 1)), h('span', { class: 'st-prev' }, p0 ? `${fmt(p0.weight, 2)}×${p0.reps}` : '–'),
          h('label', { class: 'slant' }, wIn), h('label', { class: 'slant' }, rIn), rb, ck);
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
  // durée : du début de la séance à son enregistrement (une séance modifiée garde la sienne)
  const dur = draft.id ? draft.duration : draft.started ? Math.min(600, Math.max(1, Math.round((Date.now() - draft.started) / 60000))) : draft.duration;
  act(async () => { if (D.settings.get('hideprog:' + draft.name.trim())) await delDoc('settings', 'hideprog:' + draft.name.trim());
    await api('POST', '/api/workouts', { id: draft.id, date: draft.date, name: draft.name.trim(), notes: draft.notes, duration_min: dur === '' ? null : dur, sets });
    for (const ex of draft.exercises) { const n = ex.name.trim(), e = D.exercises.get(n); if (!n || ex.setup === undefined || (ex.setup || '') === ((e && !e.deleted && e.data.setup) || '')) continue;
      const base = e && !e.deleted ? { ...e.data } : { rep_min: 6, rep_max: 12, increment: 2.5 }; if (ex.setup.trim()) base.setup = ex.setup.trim().slice(0, 500); else delete base.setup; await putDoc('exercises', n, base); }
    draft = null; }, draft.id ? 'Modifications enregistrées' : `Séance enregistrée${dur ? ' · ' + fmtDur(dur) : ''}`);
}

/* ====== Profil ====== */
function expenditureSheet() {
  const p = coach(), e = expenditure(p), dx = dataExpenditure(), ov = overlay('flow');
  const r = (t, v, cls) => h('div', { class: 'exp-r ' + (cls || '') }, h('span', {}, t), h('b', {}, v));
  ov.append(h('div', { class: 'f-in' }, h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Ma dépense'), circBtn('info', openSources, 'Mes sources')),
    e ? h('div', { class: 'cbox' }, r('Métabolisme de repos', `${Math.round(e.rmr)} kcal`), r('Vie quotidienne hors marche', `${Math.round(e.neat)} kcal`), r(`Marche (${num(p.steps) || 15000} pas)`, `${Math.round(e.walk)} kcal`),
      r(`Musculation (${num(p.sessions) || 0} séances / sem.)`, `${Math.round(e.train)} kcal`), r('Digestion', `${Math.round(e.tef)} kcal`), r('Dépense estimée', `${r10(e.total)} kcal`, 'tot'))
      : h('p', { class: 'note' }, 'Il me manque ta taille, ton âge ou une pesée pour estimer ta dépense.'),
    dx ? h('div', { class: 'cbox' }, r('Lue sur tes données (14 jours)', `${dx} kcal`, 'tot')) : h('p', { class: 'note' }, 'Note tes calories quelques jours et pèse-toi au moins 4 fois en 14 jours : je lirai aussi ta dépense réelle.'),
    num(p.maint) ? h('p', { class: 'note' }, `Ta maintenance optimisée retenue : ${p.maint} kcal. Elle bouge avec tes paliers, pas avec cette estimation.`) : '',
    h('div', { class: 'f-foot' }, cta('Fermer', () => ov.close()))));
}
function viewProfil() {
  const p = coach(), w = h('div', { class: 'profil' }), goTo = k => () => { location.hash = k; };
  const card = (cls, icon, title, chips, items) => h('button', { type: 'button', class: `pf-card tap gb ${cls}`, onclick: () => actions(title, items) },
    h('h4', {}, SVG(icon), title, SVG(I.chev, 'chev')), h('div', { class: 'pf-chips' }, chips.filter(Boolean).map(c => h('span', { class: 'pf-chip' }, c))));
  const ICP = { fork: '<path d="M7 3v8a2 2 0 0 0 2 2v8M5 3v5M9 3v5M17 3c-2 2-2 6 0 8v10"/>', heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
    sync: '<path d="M20 11a8 8 0 0 0-14.4-4"/><path d="M4 13a8 8 0 0 0 14.4 4"/><path d="M5 3v4h4M19 21v-4h-4"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
    cam: '<rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="3.5"/><path d="M9 6l1.5-2h3L15 6"/>' };
  const share = () => { const t = `FitTrack · ${phaseOf(p.phase)[1]} · ${kcalOf(p)} kcal · série de ${streak()} jours`; if (navigator.share) navigator.share({ title: 'FitTrack', text: t }).catch(() => {}); else msg(t); };
  w.append(h('section', { class: 'pf' },
    h('div', { class: 'pf-top' }, circBtn('back', () => { location.hash = 'weight'; }, 'Retour'),
      h('div', { class: 'pill' }, h('button', { type: 'button', 'aria-label': 'Modifier mon prénom', onclick: () => sheet('Ton prénom', p.name || '', '', v => saveCoach({ ...coach(), name: v.slice(0, 40) }).then(render), { text: true }) }, SVG('<path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/><path d="M17.5 3.5l3 3L12 15l-4 1 1-4z"/>')),
        h('button', { type: 'button', 'aria-label': 'Partager', onclick: share }, SVG('<path d="M12 3v13M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>')))),
    h('div', { class: 'avatar xxl' }, initials(p.name)), h('h2', { class: 'pf-name' }, p.name || 'Toi'), h('div', { class: 'pf-handle' }, '@' + (p.name || 'toi').toLowerCase().split(/\s+/)[0])));
  // moi, pour le système
  const sx = p.sex === 'f' ? 'Féminin' : 'Masculin';
  w.append(h('section', { class: 'pf-card gb c-cream' }, h('h4', {}, 'Moi, pour le système'),
    h('div', { class: 'pf-sys' },
      h('button', { type: 'button', onclick: () => sheet('Séances par semaine', p.sessions, 'séances', v => v !== null && saveCoach({ ...coach(), sessions: Math.round(v) }).then(render), { min: 0, max: 14 }) }, h('small', {}, 'Rythme'), h('b', {}, String(num(p.sessions) || 0), h('span', {}, '/ sem.'))),
      h('button', { type: 'button', onclick: () => nutritionFlow(render, 2) }, h('small', {}, 'Corps ', h('span', { class: 'sx' }, sx)), h('b', {}, String(num(p.height) || '–'), h('span', {}, 'cm'))),
      h('button', { type: 'button', onclick: () => phaseSheet('maint', true) }, h('small', {}, 'Maintenance optimisée'), h('b', {}, String(num(p.maint) || '–'), h('span', {}, 'kcal')))),
    cta('Estimer ma dépense', expenditureSheet, 'ghost')));
  // les domaines, chacun sa couleur
  const progs = progList().length, n = streak();
  w.append(
    card('c-teal', ICP.fork, 'Nutrition', [phaseOf(p.phase)[1], `${kcalOf(p) || '–'} kcal`, p.macroManual ? 'Macros à la main' : 'Macros conseillées', `Eau ${fmt(num(p.water) || 2, 1)} L`], [
      ['Ma phase', phaseHub], ['Mes objectifs (pas, calories, macros)', myGoals], ['Calories selon les pas', goTo('steps')],
      ['Eau par jour', () => sheet('Eau par jour', String(num(p.water) || 2).replace('.', ','), 'L', v => v && saveCoach({ ...coach(), water: v }).then(render), { min: 0.5, max: 8 })],
      ['Mon concept de l’alimentation', () => nutritionConcept()], ['Refaire mes réglages', () => nutritionFlow(render, 0)]]),
    card('c-orange', I.dumb, 'Musculation', [`${progs} séance${progs > 1 ? 's' : ''}`, `Record : ${RECORDS.find(r => r[0] === p.record)[1]}`, `${LIBX.length} exercices`], [
      ['Animation de record', () => recordFlow(render)], ['Bibliothèque d’exercices', goTo('library')], ['Progression', goTo('progress')], ['Mon concept d’entraînement', () => trainingConcept()]]),
    card('c-gold', ICP.cam, 'Suivi', [`${S.weights.length} pesées`, `${S.photos.filter(x => x.pose !== 'exercise').length} photos`, `Série de ${n} jour${n > 1 ? 's' : ''}`], [
      ['Photos', goTo('photos')], ['Progression', goTo('progress')], ['Mes repères du corps', () => { const ov = overlay('flow'); ov.append(h('div', { class: 'f-in' }, h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Mes repères'), h('span', { class: 'circ-ph' })), bodyMarks())); }],
      ['Mes paliers', () => { const ov = overlay('flow'); ov.append(h('div', { class: 'f-in' }, h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Mes paliers'), h('span', { class: 'circ-ph' })),
        h('div', { class: 'cbox' }, ...((coach().paliers || []).length ? coach().paliers.slice().reverse().map(x => h('div', { class: 'cb-r' }, h('span', {}, `${fmtDate(x.date).slice(0, 5)} · ${phaseOf(x.phase)[1]}`), h('b', {}, x.kcal + ' kcal'))) : [h('p', { class: 'note' }, 'Aucun palier pour l’instant.')])))); }]]),
    card('c-green', ICP.sync, 'Synchronisation', [{ ok: 'Synchronisé', sync: 'En cours', offline: 'Hors ligne', auth: 'Code requis', init: '…' }[SYNC.status], pendingCount() ? `${pendingCount()} en attente` : 'Rien en attente'], [['Ouvrir la synchronisation', goTo('sync')]]),
    card('c-rose', ICP.gear, 'Appli', ['Thème sombre', 'Version 1.0'], [['Mes sources', openSources],
      ['Tout refaire à zéro', () => { if (!confirm('Refaire tous tes réglages depuis le début ? Tes pesées et tes séances restent.')) return; saveCoach({ ...coach(), nutriDone: false, trainDone: false }).then(() => nutritionFlow(() => nutritionConcept(render), 0)); }]]));
  return w;
}
