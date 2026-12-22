"use strict";
/* ====== Phases guidées : chaque phase, sa règle chaque matin, quand arrêter, et après ======
   Termes et règles repris de la méthode de l'utilisateur. « En pause » (Diet Break) : plus aucun
   objectif ni jugement jusqu'à ce qu'il reprenne. Pesées ignorées : hors de la tendance jusqu'à reprise. */
const ignoredW = d => { const ig = coach().ignore; return !!(ig && d >= ig.from && (!ig.until || d <= ig.until)); };
// Diet Break : en cours le jour d, ou prévu à l'avance avec des dates (from → to, reprise automatique après to)
const pauseOn = (d = today()) => { const ps = coach().pause; return !!(ps && !ps.until && (!ps.from || d >= ps.from) && (!ps.to || d <= ps.to)); };
const pausePlanned = () => { const ps = coach().pause; return !!(ps && !ps.until && ps.from && ps.from > today()); };
const paused = d => { const ps = coach().pause; return !!(ps && ps.from && pauseOn(d)); };
const shortDate = d => { const [, m, j] = d.split('-'); return `${+j} ${['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'][+m - 1]}`; };
const pauseDates = ps => ps.to ? `du ${shortDate(ps.from)} au ${shortDate(ps.to)}` : `depuis le ${shortDate(ps.from)}`;
// prévoir ou annuler une pause : seules les dates changent (pas de nouveau palier, le compteur de jours continue)
async function setPause(pause) { const np = { ...coach(), pause }; if (!pause) delete np.pause; await putDocs([['settings', CP_KEY, np]]); await loadAll(); render(); }
// fin d'une pause prévue : je remets tes objectifs d'avant, une seule fois
let PAUSE_END_BUSY = false;
function endPlannedPause() {
  const p = coach(), ps = p.pause; if (PAUSE_END_BUSY || !ps || ps.until || !ps.to || today() <= ps.to) return;
  PAUSE_END_BUSY = true; const b = ps.back || {};
  applyKcal(b.kcal || num(p.kcal), { pause: null, phase: b.phase || p.phase, lastDecision: today() }, 'fin de la pause prévue').then(() => msg('Ta pause est finie : tu reprends tes objectifs d’avant')).finally(() => { PAUSE_END_BUSY = false; });
}
const FOOT = 'Un palier, c’est 200 kcal (exemple : +50 g de glucides). Après chaque changement de palier, j’attends d’avoir assez de jours sur ce palier avant de juger.';
const SOUFFLER = ['Tu as besoin de souffler', 'Le Diet Break met tout en pause.'];
const PH_GUIDE = {
  search: { cta: 'Chercher ma maintenance', head: ['Tu cherches ta ', ['maintenance optimisée'], '.'],
    small: 'C’est le plus haut total calorique que tu peux manger sans prendre de poids. On monte de 200 kcal chaque fois que le poids s’arrête, jusqu’à ce qu’il se mette à monter — ta maintenance est alors le palier d’avant.',
    rules: [['baisse', 'on ne touche à rien'], ['stagne', '+200 kcal'], ['monte', 'ta maintenance est le palier d’avant']],
    foot: 'Un palier, c’est 200 kcal (exemple : +50 g de glucides). Commence par ton cap pratique de pas : c’est l’étape 1 de ma méthode, et c’est elle qui rend tout le reste lisible. Après chaque changement de palier, j’attends d’avoir assez de jours sur ce palier avant de juger.',
    after: [['Ton poids monte', 'Ta maintenance optimisée était le palier d’avant : tu peux vivre là.'], ['Tu veux perdre du gras', 'La Descente calorique part de ta maintenance moins 200.'], ['Tu veux prendre du poids', 'La Prise de masse commence à ta maintenance optimisée + 200 kcal.']] },
  cut: { cta: 'Commencer ma descente', head: ['Tu ', ['perds du gras'], ' en mangeant le plus possible.'],
    small: 'On part de ta maintenance optimisée et on enlève 200 kcal, puis on ne descend d’un palier que quand le poids ne bouge plus.',
    rules: [['baisse', 'on ne touche à rien'], ['stagne', '−200 kcal'], ['monte', '−200 kcal']],
    foot: 'Un palier, c’est 200 kcal (exemple : +50 g de glucides). Protéines et lipides ne bougent qu’avec ton poids. Après chaque changement de palier, j’attends d’avoir assez de jours sur ce palier avant de juger.',
    stop: [['Tu as retrouvé la composition que tu voulais', 'Tu arrêtes là : le régime inversé comble le déficit jusqu’à ta maintenance.'], ['Tu es épuisé et tu ne perds plus', 'Tu arrêtes là : la remontée calorique te ramène vers ta maintenance.'], ['Ton rythme dépasse 1 % par semaine', 'Tu ne t’arrêtes pas, mais je te préviens : tu peux remonter d’un palier pour garder ton muscle.']],
    after: [['Tu as retrouvé la composition que tu voulais', 'Le régime inversé comble le déficit jusqu’à ta maintenance.'], ['Tu es épuisé et tu ne perds plus', 'La remontée calorique te ramène vers ta maintenance, 200 kcal à la fois.'], SOUFFLER] },
  up: { cta: 'Remonter mes calories', head: ['Tu ', ['remontes vers ta maintenance'], ' optimisée, 200 kcal à la fois.'],
    small: 'Quand tu as retrouvé ta maintenance optimisée, la descente peut reprendre — et ce cycle peut se répéter autant qu’il faut.',
    rules: [['baisse', 'on ne touche à rien'], ['stagne', '+200 kcal'], ['monte', [['Je ne touche à rien'], ' jusqu’à ce que ton poids stagne, sauf à 200 kcal près de ta maintenance optimisée : là, ', ['ta maintenance est le palier d’avant']]]],
    foot: FOOT, after: [['Ton poids remonte près de ta maintenance optimisée', 'La remontée est finie : la descente reprend.'], ['Tu as retrouvé la composition que tu voulais', 'Le régime inversé comble le déficit jusqu’à ta maintenance.'], SOUFFLER] },
  reverse: { cta: 'Commencer mon régime inversé', head: ['Tu ', ['combles le déficit'], ' jusqu’à ta maintenance, 200 kcal à la fois.'],
    small: 'C’est la phase la plus délicate de ma méthode : la rigueur alimentaire y est cruciale, évite au maximum l’à-peu-près sur le total.',
    rules: [['baisse', '+200 kcal'], ['stagne', '+200 kcal'], ['monte', [['Je ne touche à rien'], ' jusqu’à ce que ton poids stagne, sauf à 200 kcal près de ta maintenance optimisée : là, ', ['je te propose +200 pour vérifier'], ', encore et encore, jusqu’à ce que tu me dises que c’est ta maintenance']]],
    foot: 'Un palier, c’est 200 kcal (exemple : +50 g de glucides). Les fluctuations d’eau après une hausse peuvent masquer ce que fait vraiment ton poids : j’attends d’avoir assez de jours sur ce palier avant de juger.',
    after: [['Ton poids remonte près de ta maintenance optimisée', 'Ta maintenance optimisée était le palier d’avant. Tu peux vivre là, ou prendre du poids.'], SOUFFLER] },
  bulk: { cta: 'Commencer ma prise de masse', head: ['Tu ', ['prends du poids'], ' en partant de ta maintenance optimisée + 200 kcal.'],
    small: 'On ne monte que si le poids se met à baisser ; tout le reste du temps, on ne touche à rien.',
    rules: [['baisse', '+200 kcal'], ['stagne', 'on ne touche à rien'], ['monte', 'on ne touche à rien']],
    foot: 'Un palier, c’est 200 kcal (exemple : +50 g de glucides). La phase dure 4 à 8 mois : ce n’est pas un poids sur la balance qui l’arrête, c’est ta zone de stockage. Je fais le point tous les 28 jours.',
    stop: [['Tu arrives entre 4 et 8 mois', 'C’est la durée d’une prise de masse : au-delà, le gras monte plus vite que le muscle.'], ['Tu sors de ta zone de stockage', 'Quand tu sens que tu stockes surtout du gras, tu arrêtes, même avant 4 mois.']],
    after: [['Tu veux sécher', 'La Descente calorique part de ta maintenance moins 200.'], ['Tu veux garder ton poids', 'La Maintenance te stabilise à ta maintenance optimisée.']] },
  maint: { cta: 'Passer en maintenance', head: ['Tu ', ['vis à ta maintenance'], ' optimisée.'],
    small: 'C’est le plus haut total calorique que tu peux manger sans prendre de poids : le repos de la boucle, et la valeur autour de laquelle tout le reste tourne.',
    rules: [['baisse', '+200 kcal'], ['stagne', 'on ne touche à rien'], ['monte', '−200 kcal']],
    foot: 'Un palier, c’est 200 kcal (exemple : +50 g de glucides). Un palier posé ici met ta maintenance optimisée à jour : c’est elle qui vient de bouger.',
    after: [['Tu veux perdre du gras', 'La Descente calorique part de ta maintenance moins 200.'], ['Tu veux prendre du poids', 'La Prise de masse commence à ta maintenance optimisée + 200 kcal.'], ['Tu ne la reconnais plus', 'La recherche de maintenance optimisée la cherche à nouveau, depuis l’étape zéro.']] },
};
const rich = parts => parts.map(x => Array.isArray(x) ? h('b', {}, ...rich(x)) : x);
// manual : changement de phase choisi par toi, le palier ne bouge pas (« Vers quelle phase ? »)
function phaseSheet(target, manual) {
  const p = coach(), k = num(p.kcal) || kcalOf(p), to = manual ? k : startKcal(p, target), G = PH_GUIDE[target], ph = phaseOf(target);
  const ov = overlay('flow phs-ov'); let tab = 0;
  const adv = adviceMacros({ ...p, phase: target, kcal: to }, to) || { P: 0, L: 0, F: 0 };
  const M = p.macroManual && num(p.P) !== null ? { P: num(p.P), L: num(p.L) ?? adv.L, F: num(p.F) ?? adv.F } : { ...adv };
  const carbs = () => Math.max(0, Math.round((to - 4 * M.P - 9 * M.L) / 4));
  const b = bodyOf(p), per = g => b && b.ref ? `${fmt(g / b.ref, 1)} g par kilo` : '';
  const tabs = ['Chaque matin', ...(G.stop ? ['Quand arrêter'] : []), 'Et après'];
  const list = arr => h('div', { class: 'cbox phs-after' }, arr.map(([t, x]) => h('div', { class: 'phs-a' }, h('b', {}, t), h('p', {}, x))));
  const draw = () => {
    const cg = h('b', { class: 'num' }, String(carbs()));
    const mrow = (label, key, sub) => h('div', { class: 'row' }, h('div', {}, h('b', {}, label), h('small', {}, sub)), h('label', { class: 'slant' },
      h('input', { inputmode: 'numeric', value: String(M[key]), oninput: e => { const v = num(e.target.value); if (v !== null && v >= 0 && v < 1000) { M[key] = Math.round(v); cg.textContent = String(carbs()); } } }), h('span', {}, 'g')));
    const t = tabs[tab];
    ov.replaceChildren(h('div', { class: 'f-in' },
      h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('span', {}, ''), circBtn('info', openSources, 'Mes sources')),
      h('section', { class: 'phs-hero' }, h('h2', { class: 'fo-name' }, ph[1]), h('div', { class: 'pe-type' }, ph[2]),
        h('p', { class: 'phs-now' }, h('b', {}, 'Dès aujourd’hui'), ' : les jours déjà vécus gardent leurs objectifs.'),
        manual ? h('div', { class: 'phs-k' }, h('b', { class: 'num' }, String(k)), h('small', {}, 'kcal'))
          : h('div', { class: 'phs-k' }, h('span', { class: 'num dim' }, String(k)), h('span', { class: 'phs-arr' }, '→'), h('b', { class: 'num' }, String(to)), h('small', {}, 'kcal')),
        manual ? h('p', { class: 'note' }, 'Ton palier ne bouge pas : c’est la règle de la phase qui change.') : ''),
      manual ? h('p', { class: 'note' }, 'Tu changes de phase sans tenir compte de mes conseils. Je jugerai la suite avec les règles de cette phase : les pesées qui suivent refléteront ton choix, et non une erreur de ma part.') : '',
      h('p', { class: 'note' }, 'Je te conseille cette répartition de tes calories. Touche un chiffre pour l’ajuster.'),
      h('div', { class: 'rows' }, mrow('Protéines', 'P', per(adv.P)), mrow('Lipides', 'L', per(adv.L)),
        h('div', { class: 'row' }, h('div', {}, h('b', {}, 'Glucides'), h('small', {}, 'le reste de tes calories')), h('span', { class: 'rv' }, cg, ' g')),
        mrow('Fibres', 'F', '15 g pour 1000 kcal')),
      M.P !== adv.P || M.L !== adv.L ? h('button', { type: 'button', class: 'lnk', onclick: () => { Object.assign(M, adv); draw(); } }, `Reprendre les macros conseillées (${adv.P} g · ${adv.L} g)`) : '',
      h('p', { class: 'mp-say phs-say' }, ...G.head.map(x => Array.isArray(x) ? h('em', { class: 'teal' }, x[0]) : x)), h('p', { class: 'note' }, G.small),
      h('div', { class: 'ctabs' }, tabs.map((x, i) => h('button', { type: 'button', class: i === tab ? 'on' : '', onclick: () => { tab = i; draw(); } }, x))),
      t === 'Chaque matin' ? h('div', { class: 'cbox phs-rules' }, G.rules.map(([wd, tx]) => h('div', { class: 'phs-r' },
          h('span', { class: 'phs-w ' + wd + (target === 'cut' || target === 'maint' ? ' x' : '') }, { baisse: '↓', stagne: '→', monte: '↑' }[wd], ' Le poids ', wd), h('span', { class: 'phs-t' }, ...(Array.isArray(tx) ? rich(tx) : [h('b', {}, tx)])))),
        h('p', { class: 'cb-f' }, G.foot))
        : list(t === 'Quand arrêter' ? G.stop : G.after),
      disclaimer('Je ne suis pas un dispositif médical : ces chiffres sont des estimations, pas un avis médical.'),
      h('div', { class: 'f-foot' }, cta(manual ? 'Confirmer' : G.cta, async () => {
        const mine = M.P !== adv.P || M.L !== adv.L || M.F !== adv.F;
        await applyKcal(to, { phase: target, phaseStart: today(), pause: pausePlanned() ? coach().pause : null, reset: null, ...(mine ? { macroManual: true, P: M.P, L: M.L, F: M.F } : { macroManual: false, P: null, L: null, F: null }) }, ph[1] + (manual ? ' (mon choix)' : ''));
        document.querySelectorAll('.ov').forEach(o => o.close()); }), cta('Pas maintenant', () => ov.close(), 'ghost'))));
  };
  draw();
}
// « Depuis quand ? »
function sinceSheet(o) {
  const ov = overlay('flow'), days = Array.from({ length: o.n }, (_, i) => addDays(today(), i - o.n + 1)); let sel = today();
  const vals = days.map(o.val), ok = vals.filter(v => v != null), max = Math.max(1, ...ok), min = o.kind === 'kg' && ok.length ? Math.min(...ok) - .5 : 0;
  const draw = () => ov.replaceChildren(h('div', { class: 'f-in' },
    h('div', { class: 'f-head' }, h('div', { class: 'f-top' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, o.title), h('span', { class: 'circ-ph' })), o.steps ? segBar(o.steps, 0) : ''),
    h('div', { class: 'ask' }, h('h3', { class: 'q' }, o.q), h('p', { class: 'qs' }, o.sub)),
    h('div', { class: 'since ' + o.kind }, days.map((d, i) => { const v = vals[i], on = d >= sel;
      return h('button', { type: 'button', class: 'sc-d' + (on ? ' on' : '') + (d === sel ? ' first' : ''), onclick: () => { sel = d; draw(); } },
        h('span', { class: 'sc-bar' }, v == null ? '' : o.kind === 'kg' ? h('i', { class: 'dot', style: `bottom:${((v - min) / ((max - min) || 1)) * 80 + 5}%` }, h('em', {}, fmt(v, 1))) : h('i', { style: `height:${v / max * 100}%` })),
        h('small', {}, ['D', 'L', 'M', 'M', 'J', 'V', 'S'][new Date(d + 'T00:00:00').getDay()]), h('b', {}, String(+d.slice(8)))); })),
    h('p', { class: 'note' }, o.hint),
    h('div', { class: 'f-foot' }, cta(sel === today() ? 'À partir d’aujourd’hui' : `À partir du ${fmtDate(sel).slice(0, 5)}`, () => { ov.close(); o.done(sel); }), cta('Pas maintenant', () => ov.close(), 'ghost'))));
  draw();
}
// Diet Break : tout en pause, sans fin fixée — ou prévu à l'avance avec des dates
function dietBreak() { actions('Diet Break', [['Dès maintenant (sans date de fin)', dietBreakNow], ['Prévoir des dates (vacances…)', () => planBreak()]]); }
function planBreak(cur) {
  const ov = overlay('flow'), from = h('input', { type: 'date', class: 'qa-name', min: today(), value: cur ? cur.from : addDays(today(), 1) }), to = h('input', { type: 'date', class: 'qa-name', min: today(), value: cur ? cur.to : addDays(today(), 8) });
  ov.append(h('div', { class: 'f-in' }, h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Pause prévue'), h('span', { class: 'circ-ph' })),
    h('div', { class: 'ask' }, h('h3', { class: 'q' }, 'Tes dates de pause'), h('p', { class: 'qs' }, 'Vacances, voyage, fêtes : pendant ces jours, plus aucun objectif, régulation ni proposition. Tu n’as rien à noter.')),
    h('div', { class: 'fo-k' }, 'Premier jour'), from, h('div', { class: 'fo-k' }, 'Dernier jour'), to,
    h('p', { class: 'note' }, 'Le lendemain du dernier jour, tu reprends tout seul tes objectifs d’avant la pause.'),
    h('div', { class: 'f-foot' }, cta(cur ? 'Enregistrer les dates' : 'Prévoir ma pause', async () => {
      const a = from.value, b = to.value; if (!a || !b) return msg('Choisis les deux dates'); if (b < a) return msg('Le dernier jour doit être après le premier'); if (b < today()) return msg('Ces dates sont déjà passées');
      // pas de « back » figé : pendant la pause rien ne bouge, donc au retour je reprends ta phase et ton palier du moment
      await setPause({ from: a, to: b, back: {} }); document.querySelectorAll('.ov').forEach(o => o.close()); msg(`Pause prévue ${pauseDates({ from: a, to: b })}`); }),
      cur ? cta('Annuler ma pause prévue', async () => { await setPause(null); msg('Pause annulée'); document.querySelectorAll('.ov').forEach(o => o.close()); }, 'ghost danger') : cta('Pas maintenant', () => ov.close(), 'ghost'))));
}
function dietBreakNow() {
  sinceSheet({ title: 'Diet Break', steps: 2, q: 'Depuis quand es-tu en pause ?', sub: 'Tes 14 derniers jours de calories.', n: 14, kind: 'kcal', val: d => dayData(d).kcal ?? baseTarget(d),
    hint: 'Touche le premier jour de ta pause.', done: from => {
      const ov = overlay('flow');
      ov.append(h('div', { class: 'f-in' }, h('div', { class: 'f-head' }, h('div', { class: 'f-top' }, circBtn('back', () => { ov.close(); dietBreak(); }, 'Retour'), h('div', { class: 'f-title' }, 'Diet Break'), h('span', { class: 'circ-ph' })), segBar(2, 1)),
        h('div', { class: 'ask' }, h('h3', { class: 'q' }, from === today() ? 'Tout en pause, dès aujourd’hui.' : `Tout en pause, depuis le ${fmtDate(from).slice(0, 5)}.`),
          h('p', { class: 'qs' }, 'Plus aucun objectif ni jugement, jusqu’à ce que tu reprennes : où tu en étais, ou en cherchant ta nouvelle maintenance optimisée.')),
        h('p', { class: 'note' }, 'Plus de régulation.'), h('p', { class: 'note' }, 'Tes objectifs restent ceux d’avant la pause : c’est ce que tu retrouves en reprenant.'),
        h('div', { class: 'f-foot' }, cta('Commencer ma pause', async () => { const p = coach(), k = num(p.kcal) || kcalOf(p);
          await applyKcal(k, { pause: { from, back: { phase: p.phase, kcal: k, since: p.phaseStart || today() } } }, 'Diet Break'); ov.close(); }), cta('Pas maintenant', () => ov.close(), 'ghost'))));
    } });
}
function pauseSheet() {
  const p = coach(), ps = p.pause, b = ps.back || {}, n = dayNum(today()) - dayNum(ps.from) + 1, wk = b.since ? Math.floor((dayNum(ps.from) - dayNum(b.since)) / 7) + 1 : 1;
  const ov = overlay('flow'), back = async (patch, why) => { await applyKcal(b.kcal || num(p.kcal), { pause: null, ...patch }, why); document.querySelectorAll('.ov').forEach(o => o.close()); };
  ov.append(h('div', { class: 'f-in' }, h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Ma pause'), h('span', { class: 'circ-ph' })),
    h('div', { class: 'pg-k' }, 'Diet Break'), h('p', { class: 'mt-stats' }, ps.to ? `${pauseDates(ps)} · ${n === 1 ? '1er' : n + 'e'} jour` : `depuis le ${longDate(ps.from)} · ${n === 1 ? '1er' : n + 'e'} jour`),
    h('p', { class: 'mp-say phs-say' }, 'En pause.'), h('p', { class: 'note' }, 'Plus aucun objectif ni jugement. Juste une pause.'),
    h('div', { class: 'rows' }, h('div', { class: 'row' }, h('div', {}, h('small', {}, 'AVANT LA PAUSE'), h('b', {}, `${phaseOf(b.phase || p.phase)[1]} · ${b.kcal || p.kcal} kcal · ${wk === 1 ? '1re' : wk + 'e'} semaine`))),
      h('div', { class: 'row' }, h('div', {}, h('small', {}, 'AU RETOUR'), h('b', {}, ps.to ? `Tu reprends tes objectifs d’avant la pause le ${shortDate(addDays(ps.to, 1))}, tout seul.` : `Tu reprends tes objectifs d’avant la pause, dès aujourd’hui.`)))),
    h('div', { class: 'f-foot' }, cta('Reprendre où je me suis arrêté', () => back({ phase: b.phase || p.phase, lastDecision: today() }, 'fin de la pause')),
      cta('Me préparer à perdre du gras', () => { ov.close(); phaseSheet('cut'); }, 'ghost'),
      cta('Rechercher ma nouvelle maintenance optimisée', () => { ov.close(); phaseSheet('search'); }, 'ghost'))));
}
function ignoreWeights() {
  sinceSheet({ title: 'Pesées', q: 'Depuis quand ?', sub: 'Tes 7 derniers jours de pesées.', n: 7, kind: 'kg', val: d => (S.weights.find(r => r.date === d) || {}).kg ?? null,
    hint: 'Touche le premier jour à ignorer : celui où ton poids a commencé à monter, ou aujourd’hui. Je te propose aujourd’hui.',
    done: from => { const p = coach(); applyKcal(num(p.kcal) || kcalOf(p), { ignore: { from } }, 'pesées ignorées'); } });
}
function resumeWeights() {
  const p = coach(), k = num(p.kcal) || kcalOf(p);
  actions('Reprendre dès aujourd’hui ?', [
    ['Reprendre · je compte ta pesée de ce matin et je peux te proposer d’ajuster tes calories tout de suite', () => applyKcal(k, { ignore: { ...p.ignore, until: addDays(today(), -1) } }, 'pesées reprises')],
    ['Attendre demain · si ton poids n’est pas encore revenu', () => applyKcal(k, { ignore: { ...p.ignore, until: today() } }, 'pesées reprises demain')]]);
}
// Modifier mes objectifs moi-même : pas, calories, macros
function myGoals() {
  const p = coach(), st = { steps: num(p.steps) || 15000, kcal: num(p.kcal) || kcalOf(p) || 2000 }; let i = 0;
  const ov = overlay('flow');
  const big = (key, unit, step, q, sub) => { const v = h('b', { class: 'num' }, String(st[key]));
    const set = n => { st[key] = Math.max(0, n); v.textContent = String(st[key]); };
    return [h('div', { class: 'ask' }, h('h3', { class: 'q' }, q), h('p', { class: 'qs' }, sub)),
      h('div', { class: 'mg-big' }, h('button', { type: 'button', class: 'mg-v', onclick: () => sheet(q, st[key], unit, x => x != null && set(Math.round(x)), { min: 0, max: key === 'kcal' ? 8000 : 60000 }) }, v, h('span', {}, unit)),
        h('div', { class: 'mg-pm' }, h('button', { type: 'button', class: 'chip', onclick: () => set(st[key] - step) }, `−${step}`), h('button', { type: 'button', class: 'chip', onclick: () => set(st[key] + step) }, `+${step}`)))]; };
  const draw = () => {
    const head = t => h('div', { class: 'f-head' }, h('div', { class: 'f-top' }, circBtn('back', () => i ? (i--, draw()) : ov.close(), 'Retour'), h('div', { class: 'f-title' }, t), h('span', { class: 'circ-ph' })), segBar(3, i));
    const nx = h('div', { class: 'f-foot' }, cta('Continuer', () => { i++; draw(); }), cta('Pas maintenant', () => ov.close(), 'ghost'));
    if (i === 0) return ov.replaceChildren(h('div', { class: 'f-in' }, head('Pas'), ...big('steps', 'pas', 500, 'Ton objectif de pas ?', 'La moyenne de pas que tu vises chaque jour.'), nx));
    if (i === 1) return ov.replaceChildren(h('div', { class: 'f-in' }, head('Calories'), ...big('kcal', 'kcal', 50, 'Ton objectif de calories ?', 'L’apport énergétique que tu vises chaque jour.'), nx));
    const q = { ...p, kcal: st.kcal }, adv = adviceMacros(q, st.kcal) || { P: 0, L: 0, F: 0 }, M = p.macroManual && num(p.P) !== null ? { P: num(p.P), L: num(p.L), F: num(p.F) ?? adv.F } : { ...adv };
    const cg = h('b', { class: 'num' }), upd = () => { cg.textContent = String(Math.max(0, Math.round((st.kcal - 4 * M.P - 9 * M.L) / 4))); }; upd();
    const b = bodyOf(p), mrow = (label, key, sub) => h('div', { class: 'row' }, h('div', {}, h('b', {}, label), h('small', {}, sub)), h('label', { class: 'slant' },
      h('input', { inputmode: 'numeric', value: String(M[key]), oninput: e => { const v = num(e.target.value); if (v !== null && v >= 0) { M[key] = Math.round(v); upd(); } } }), h('span', {}, 'g')));
    ov.replaceChildren(h('div', { class: 'f-in' }, head('Macros'),
      h('div', { class: 'rows' }, h('div', { class: 'row' }, h('div', {}, h('b', {}, 'Calories'), h('small', {}, 'par jour')), h('span', { class: 'rv' }, h('b', { class: 'num' }, String(st.kcal)), ' kcal'))),
      h('p', { class: 'note' }, `${lastKg() ? `D’après ton dernier poids connu (${fmt(lastKg(), 2)} kg), j` : 'J'}e te conseille cette répartition calorique. Touche un chiffre pour l’ajuster.`),
      h('div', { class: 'rows' }, mrow('Protéines', 'P', b && b.ref ? `${fmt(adv.P / b.ref, 1)} g par kilo` : ''), mrow('Lipides', 'L', b && b.ref ? `${fmt(adv.L / b.ref, 1)} g par kilo` : ''),
        h('div', { class: 'row' }, h('div', {}, h('b', {}, 'Glucides'), h('small', {}, 'le reste de tes calories')), h('span', { class: 'rv' }, cg, ' g')), mrow('Fibres', 'F', '15 g pour 1000 kcal')),
      h('p', { class: 'note' }, 'Tes nouveaux objectifs s’appliquent dès aujourd’hui.'),
      disclaimer('Je ne suis pas un dispositif médical : ces chiffres sont des estimations, pas un avis médical.'),
      h('div', { class: 'f-foot' }, cta('Enregistrer', async () => { const mine = M.P !== adv.P || M.L !== adv.L || M.F !== adv.F;
        await applyKcal(st.kcal, { steps: st.steps, ...(mine ? { macroManual: true, P: M.P, L: M.L, F: M.F } : { macroManual: false, P: null, L: null, F: null }) }, 'mes objectifs'); ov.close(); }), cta('Pas maintenant', () => ov.close(), 'ghost'))));
  };
  draw();
}
function toPhase() {
  const ov = overlay('flow'), p = coach();
  ov.append(h('div', { class: 'f-in' }, h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Ma phase'), h('span', { class: 'circ-ph' })),
    h('div', { class: 'ask' }, h('h3', { class: 'q' }, 'Vers quelle phase ?'), h('p', { class: 'qs' }, 'Je poserai ton palier selon la règle de la phase choisie, et je jugerai la suite avec elle.')), h('div', { class: 'gap' }),
    h('div', { class: 'rows' }, ['cut', 'bulk', 'maint', 'reverse', 'search'].filter(k => k !== p.phase).map(k => h('button', { type: 'button', class: 'row pick', onclick: () => phaseSheet(k, true) }, h('div', {}, h('b', {}, phaseOf(k)[1]), h('small', {}, phaseOf(k)[2]))))),
    h('div', { class: 'f-foot' }, cta('Pas maintenant', () => ov.close(), 'ghost'))));
}
// les choix, selon ta phase et ton état
function phaseChoiceList() {
  const p = coach(), ph = p.phase, ig = p.ignore && !p.ignore.until, k = num(p.kcal) || kcalOf(p);
  const o = (t, s, fn) => h('button', { type: 'button', class: 'mp-o', onclick: fn }, h('b', {}, t), s ? h('small', {}, s) : '');
  if (pauseOn()) return [o('Voir ma pause', 'Reprendre où je me suis arrêté, ou changer de cap', pauseSheet)];
  const list = [];
  if (pausePlanned()) list.push(o('Ma pause prévue', `${pauseDates(p.pause)} · modifier ou annuler`, () => planBreak(p.pause)));
  if (ph === 'up') list.push(o('Reprendre ma descente calorique', 'Ma remontée est finie', () => phaseSheet('cut')));
  if (ph === 'cut') list.push(o('Remonter mes calories', 'Je suis épuisé et je ne perds plus', () => phaseSheet('up')));
  if (ph === 'cut' || ph === 'up') list.push(o('Commencer mon régime inversé', 'J’ai retrouvé la composition que je voulais', () => phaseSheet('reverse')));
  if (ph === 'reverse') list.push(o('C’est ma maintenance', 'Mon poids est stable à ce palier', () => applyKcal(k, { phase: 'maint', maint: k, phaseStart: today() }, 'maintenance trouvée')));
  if (ph === 'maint' || ph === 'search') list.push(o('Perdre du gras', 'Commencer une descente calorique', () => phaseSheet('cut')), o('Prendre du poids', 'Commencer une prise de masse', () => phaseSheet('bulk')));
  if (ph === 'bulk') list.push(o('Finir ma prise de masse', 'Sécher ou me stabiliser', () => actions('Et maintenant ?', [['Une descente calorique', () => phaseSheet('cut')], ['La maintenance', () => phaseSheet('maint')]])));
  if (!pausePlanned()) list.push(o('Diet Break', 'J’ai besoin d’une pause, maintenant ou à des dates prévues', dietBreak));
  if (ph === 'cut' && !p.reset) list.push(o('Reset', 'Une descente puis une remontée', () => actions('Reset', [4, 6].map(n => [`Sur ${n} semaines`, () => applyKcal(k - PALIER, { reset: { start: today(), base: k, weeks: n } }, 'Reset')]))));
  list.push(ig ? o('Reprendre mes pesées', 'C’est passé', resumeWeights) : o('Ignorer mes pesées', 'Je suis blessé, malade, en voyage…', ignoreWeights));
  list.push(o('Modifier mes objectifs moi-même', 'Mes pas, mes calories, mes macros, ou ma phase', () => actions('Modifier moi-même', [['Mes pas, calories et macros', myGoals], ['Ma phase', toPhase]])));
  return list;
}
function phaseChoices() {
  const p = coach();
  return h('section', { class: 'mp-choices' }, h('div', { class: 'mp-k' }, 'Ma phase'), ...phaseChoiceList(),
    h('button', { type: 'button', class: 'lnk', onclick: () => phaseSheet(p.phase) }, `Revoir comment marche la ${phaseOf(p.phase)[1].toLowerCase()}`));
}
// la page « Ma phase », en touchant le nom de la phase sur l'accueil
function phaseHub() {
  const p = coach(), ov = overlay('flow'), c = coachPoint(), ig = p.ignore && !p.ignore.until, pz = pauseOn();
  const tr = trend(today(), 7), r = tr ? tr.rate : null;
  const say = pz ? ['En pause.', 'Plus aucun objectif ni jugement. Juste une pause.'] : ig ? [['Ton poids est ', h('em', { class: 'o' }, 'ignoré'), '.'], 'J’ignore tes pesées jusqu’à ce que tu me dises de reprendre.']
    : r === null ? [['J’', h('em', { class: 'teal' }, 'observe'), '.'], 'Il me manque encore des données pour t’accompagner.'] : [[`Ton poids ${r < -0.25 ? 'baisse' : r > 0.25 ? 'monte' : 'stagne'}.`], c ? c.text : ''];
  ov.append(h('div', { class: 'f-in' }, h('div', { class: 'pg-bar' }, circBtn('back', () => ov.close(), 'Retour'), h('div', { class: 'f-title' }, 'Ma phase'), circBtn('info', () => phaseSheet(p.phase), 'Comment marche ma phase')),
    h('div', { class: 'pg-k' }, pz ? 'Diet Break' : phaseOf(p.phase)[1]), h('p', { class: 'mt-stats' }, pz ? `pause · ${pauseDates(p.pause)}` : ig ? `ce matin · pesées ignorées depuis le ${fmtDate(p.ignore.from).slice(0, 5)}` : 'ce matin'),
    h('p', { class: 'mp-say phs-say' }, ...[].concat(say[0])), h('p', { class: 'note' }, say[1]), h('div', { class: 'gap' }),
    ...phaseChoiceList(), disclaimer('Je ne suis pas un dispositif médical : ces chiffres sont des estimations, pas un avis médical.')));
}
