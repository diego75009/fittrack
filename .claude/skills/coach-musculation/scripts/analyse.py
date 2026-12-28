#!/usr/bin/env python3
"""Analyse des séances pour le coach : séries par muscle et par semaine, et par exercice
la dernière séance avec l'objectif suivant (même règle que suggest() de l'app).

Lecture seule, par la synchro du serveur (./run.sh doit tourner).
Usage : python3 analyse.py [--semaines 4]
"""
import argparse
import datetime as dt
import json
import pathlib
import re
import sys

RACINE = pathlib.Path(__file__).resolve().parents[4]
sys.path.insert(0, str(RACINE))
import coach_mcp  # noqa: E402

# repères par défaut de l'app (REP_TYPES, 06-bibliotheque.js)
TYPES = {"p": {"rep_min": 8, "rep_max": 12, "increment": 2.5}, "i": {"rep_min": 8, "rep_max": 15, "increment": 1}}


def bibliotheque():
    """Exercice -> (muscle, type), lus dans le LIB de l'app pour ne pas le recopier."""
    js = (RACINE / "static/coach/06-bibliotheque.js").read_text(encoding="utf-8")
    bloc = re.search(r"const LIB = \{(.*?)\n\};", js, re.S).group(1)
    return {x[2:]: (muscle, x[0]) for muscle, liste in re.findall(r"'([^']+)': '([^']*)'", bloc) for x in liste.split("|")}


def analyse(db, semaines, aujourdhui):
    lib = bibliotheque()
    seances, vues, doublons = [], set(), []
    for (kind, _), w in db.items():
        if kind != "workouts":
            continue
        empreinte = json.dumps([w.get("date"), w.get("name"), w.get("sets")], sort_keys=True)
        if empreinte in vues:
            doublons.append(f"{w.get('date')} {w.get('name')}")
            continue
        vues.add(empreinte)
        seances.append(w)
    seances.sort(key=lambda w: (w.get("date", ""), w.get("created", 0)))

    def reglage(cle):
        return db.get(("settings", cle)) or {}

    def muscle(nom):
        m = reglage("muscle:" + nom).get("g") or reglage("myex:" + nom).get("muscle") or lib.get(nom, (None,))[0]
        return "Dos" if m == "Dorsaux" else m or "Non classé"

    def config(nom):
        t = lib.get(nom, (None, None))[1] or reglage("myex:" + nom).get("type") or "i"
        return {**TYPES["p" if t == "p" else "i"], **(db.get(("exercises", nom)) or {})}

    lundi = aujourdhui - dt.timedelta(days=aujourdhui.weekday())
    volume = []
    for i in range(semaines - 1, -1, -1):
        debut = lundi - dt.timedelta(weeks=i)
        fin = debut + dt.timedelta(days=6)
        compte, n = {}, 0
        for w in seances:
            if debut.isoformat() <= w.get("date", "") <= fin.isoformat():
                n += 1
                for s in w.get("sets", []):
                    m = muscle(s["exercise"])
                    compte[m] = compte.get(m, 0) + 1
        volume.append({"semaine_du": debut.isoformat(), "en_cours": i == 0, "seances": n,
                       "series_par_muscle": dict(sorted(compte.items(), key=lambda x: -x[1]))})

    exercices, suspects = {}, []
    depuis = (lundi - dt.timedelta(weeks=semaines - 1)).isoformat()
    for w in seances:
        for nom in dict.fromkeys(s["exercise"] for s in w.get("sets", [])):
            sets = [s for s in w["sets"] if s["exercise"] == nom]
            exercices.setdefault(nom, []).append((w.get("date"), sets))
            suspects += [f"{w.get('date')} {nom} : {s.get('weight')} kg × {s.get('reps')}" for s in sets
                         if w.get("date", "") >= depuis and (s.get("reps") or 0) > 40]

    progression = []
    for nom, hist in exercices.items():
        date, sets = hist[-1]
        if date < depuis:
            continue
        haut = max(s.get("weight") or 0 for s in sets)
        mini = min(s.get("reps") or 0 for s in sets if (s.get("weight") or 0) == haut)
        c = config(nom)
        objectif = (f"toutes les séries ≥ {c['rep_max']} reps → passe à {haut + c['increment']:g} kg" if mini >= c["rep_max"]
                    else f"garde {haut:g} kg et vise {mini + 1} reps sur chaque série")

        def rm(ss):  # 1RM estimé (Epley), comme e1rm() de l'app
            return round(max((s.get("weight") or 0) * (1 + (s.get("reps") or 0) / 30) for s in ss), 1)

        progression.append({
            "exercice": nom, "muscle": muscle(nom), "derniere_date": date, "objectif_app": objectif,
            "dernieres_fois": [{"date": d, "series": " · ".join(
                f"{s.get('weight'):g}×{s.get('reps')}" + ("" if s.get("rpe") is None else f" (RIR {10 - s['rpe']:g})") for s in ss),
                "1rm_estime": rm(ss)} for d, ss in hist[-4:]],
        })
    progression.sort(key=lambda x: x["derniere_date"], reverse=True)
    return {"volume_hebdo": volume, "exercices": progression, "seances_en_double_ignorees": doublons, "series_suspectes": suspects}


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--semaines", type=int, default=4)
    args = ap.parse_args()
    print(json.dumps(analyse(coach_mcp.load(), max(1, args.semaines), dt.date.today()), ensure_ascii=False, indent=1))
