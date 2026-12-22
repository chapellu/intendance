"""Le chaos, niveau par niveau : ce que l'app tient quand le foyer n'est plus parfait.

usage : python3 sim/chaos.py <dossier des passages> [--json]

Chaque sous-dossier est un passage `annee.mjs` (PERSONA=moi) nommé
`c<niveau>-s<graine>` (le nom ne sert qu'à grouper ; le niveau se relit aussi
dans `notes.jsonl`). Le script lance `sim/croyance.ts` sur chaque passage
s'il n'a pas déjà son `croyance.json`, puis met les niveaux côte à côte —
moyenne des graines, et l'étendue min–max entre crochets.

Ce qu'on lit, et pourquoi :
  dîners      — par l'app, hors app (l'autre adulte, un trou, sans le guide,
                un changement d'avis, un enfant malade), repli pâtes, RIEN ;
  proposés infaisables — « Ce soir » disait « rien à acheter », la cuisine
                réelle n'avait pas l'ingrédient (`manque réel`) ;
  manques des repas — petit-déjeuner, goûter, dessert sans ce qu'il faut ;
  croyance    — l'écart moyen app/cuisine (unités d'achat), « croit à tort »
                (la liste ne rachète pas ce qui manque), « oublie » (elle
                rachète ce qui est là), et les restes fantômes / invisibles ;
  retour      — l'écart au retour d'un trou, puis une semaine après : l'app
                se remet-elle seule ?
  gestes      — avec GESTES=1, ce que le foyer a corrigé : « il en manque ? »
                sur la carte du soir, « pas ce midi » un midi dehors.
"""
import collections
import json
import os
import re
import statistics
import subprocess
import sys

D = sys.argv[1]
JSON_OUT = "--json" in sys.argv
ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(ICI)
HORS_APP = ("conjointe", "trou", "sans le guide", "changement d'avis", "enfant malade")
# La garde de chaque denrée (`conservation.yaml`) : le frais COURT (≤ 14 jours :
# salade, poireau, banane) d'un côté ; de l'autre ce qui tient des semaines
# (carottes et pommes au bac, pommes de terre et échalotes à la cave, laitier
# fermé, dates imprimées) — là, ce qui pourrit dit un plancher trop haut pour
# ce que le foyer mange.
_CAT = json.load(open(os.path.join(RACINE, "public", "cuisine-data.json")))
GARDE = {i: f["fenetreJours"] for f in _CAT.get("garde", []) for i in f["ids"]}
COURT = lambda i: GARDE.get(i, 7) <= 14


def croyance(out, sous="journal"):
    f = os.path.join(out, f"croyance-{sous}.json")
    if not os.path.exists(f):
        if not os.path.isdir(os.path.join(out, sous)):
            return None
        r = subprocess.run(["npx", "vite-node", "sim/croyance.ts", out, "--json", "--sous", sous], cwd=RACINE, capture_output=True, text=True)
        debut = r.stdout.find("{")
        if debut < 0:
            return None
        open(f, "w").write(r.stdout[debut:])
    return json.load(open(f))


def classe_diner(v):
    v = v or ""
    if v == "dehors":
        return "dehors"
    if "RIEN" in v:
        return "rien"
    if v.startswith(HORS_APP):
        return "hors app"
    if v.startswith(("repli", "malade")):
        return "pâtes"
    if v in ("", "rien", "-"):
        return "rien"
    return "app"


def passage(out):
    jours = [json.loads(l) for l in open(os.path.join(out, "jours.jsonl"))]
    etat = json.load(open(os.path.join(out, "etat.json")))
    c = etat["compte"]
    maison = [j for j in jours if not j.get("absent")]
    n = max(1, len(maison))
    din = collections.Counter(classe_diner(j.get("diner")) for j in maison)
    app = [j["diner"] for j in maison if classe_diner(j.get("diner")) == "app"]
    cr = croyance(out) or {}
    rs = (cr.get("resume") or {})
    sem = max(1, cr.get("semaines") or 1)
    tot = lambda k: sum(x.get(k, 0) for x in (cr.get("parId") or {}).values())
    # Le retour d'un trou : les exports vont par paires (retour, +7 jours).
    ret = croyance(out, "journal-retour")
    retours = []
    if ret:
        ps = ret["parSemaine"]
        for a, b in zip(ps[0::2], ps[1::2]):
            retours.append({"retour": a["jour"], "ecart": [a["ecart"], b["ecart"]], "croitATort": [len(a["croitATort"]), len(b["croitATort"])],
                            "fantomes": [(a["restes"] or {}).get("fantomes"), (b["restes"] or {}).get("fantomes")],
                            "invisibles": [(a["restes"] or {}).get("invisibles"), (b["restes"] or {}).get("invisibles")]})
    niveau = int(m.group(1)) if (m := re.match(r"c(\d+)", os.path.basename(out.rstrip("/")))) else None
    return {
        "nom": os.path.basename(out.rstrip("/")),
        "niveau": niveau,
        "jours": len(jours),
        "maison": len(maison),
        "diners": {k: round(100 * din[k] / n, 1) for k in ("app", "hors app", "pâtes", "rien", "dehors")},
        "dinersDistincts": len(set(app)),
        "infaisables": c.get("manquesReels", 0),
        "manquesRepasParJour": round(c.get("manquesRepas", 0) / n, 2),
        "gaspilleKg": round(c.get("gaspilleG", 0) / 1000, 1),
        "gaspilleCourtKg": round(sum(g for i, g in (c.get("jetesParId") or {}).items() if COURT(i)) / 1000, 1),
        "gaspilleLongKg": round(sum(g for i, g in (c.get("jetesParId") or {}).items() if not COURT(i)) / 1000, 1),
        "restesJetes": c.get("jetes", 0),
        "depenseSemaine": round(c.get("depense", 0) / max(1, len(jours) / 7), 1) if c.get("depense") else None,
        "tapsParJour": round(sum(j.get("taps", 0) for j in maison) / n, 1),
        "ecart": rs.get("ecart"),
        "fauxDUn": rs.get("fauxDUn"),
        "croitATortParSemaine": round(tot("croitATort") / sem, 2),
        "oublieParSemaine": round(tot("oublie") / sem, 2),
        "fantomes": rs.get("fantomes"),
        "invisibles": rs.get("invisibles"),
        "retours": retours,
        "chaos": c.get("chaos", {}),
        # GESTES=1 : ce que le foyer a dit à l'app (« il en manque ? », « pas ce midi »).
        "gestes": c.get("gestes", {}),
        "crashs": sum(1 for l in open(os.path.join(out, "notes.jsonl")) if '"type":"crash"' in l) if os.path.exists(os.path.join(out, "notes.jsonl")) else 0,
    }


def plat(d, prefixe=""):
    out = {}
    for k, v in d.items():
        if isinstance(v, dict) and k not in ("chaos", "gestes"):
            out.update(plat(v, f"{prefixe}{k}."))
        elif isinstance(v, (int, float)) and v is not None and not isinstance(v, bool):
            out[prefixe + k] = v
    return out


passages = [passage(os.path.join(D, x)) for x in sorted(os.listdir(D)) if os.path.exists(os.path.join(D, x, "etat.json"))]
par = collections.defaultdict(list)
for p in passages:
    par[p["niveau"]].append(p)

if JSON_OUT:
    print(json.dumps({"passages": passages}, ensure_ascii=False, indent=1))
    sys.exit(0)

NOMS = {0: "0 parfait", 1: "1 soigneux", 2: "2 réaliste", 3: "3 rude"}
LIGNES = [
    ("dîners par l'app (%)", "diners.app"), ("dîners hors app (%)", "diners.hors app"), ("dîners pâtes (%)", "diners.pâtes"), ("dîners RIEN (%)", "diners.rien"),
    ("dîners distincts (app)", "dinersDistincts"), ("proposés infaisables", "infaisables"), ("manques des repas / jour", "manquesRepasParJour"),
    ("gaspillage (kg)", "gaspilleKg"), ("  dont frais court ≤ 14 j (kg)", "gaspilleCourtKg"), ("  dont garde longue > 14 j (kg)", "gaspilleLongKg"), ("restes jetés", "restesJetes"), ("dépense / semaine (€)", "depenseSemaine"), ("taps / jour", "tapsParJour"),
    ("écart moyen (unités)", "ecart"), ("denrées fausses d'1 unité (part)", "fauxDUn"), ("croit à tort / semaine", "croitATortParSemaine"),
    ("oublie / semaine", "oublieParSemaine"), ("restes fantômes / semaine", "fantomes"), ("restes invisibles / semaine", "invisibles"), ("plantages", "crashs"),
]
niveaux = sorted(k for k in par if k is not None)
print(f"{'':34}" + "".join(f"{NOMS.get(n, n):>20}" for n in niveaux))
print(f"{'passages':34}" + "".join(f"{len(par[n]):>20}" for n in niveaux))
for titre, cle in LIGNES:
    cells = []
    for n in niveaux:
        xs = [plat(p).get(cle) for p in par[n]]
        xs = [x for x in xs if x is not None]
        if not xs:
            cells.append(f"{'—':>20}")
            continue
        m = statistics.mean(xs)
        cells.append(f"{m:>11.2f} [{min(xs):g}–{max(xs):g}]".rjust(20) if len(xs) > 1 else f"{m:>20.2f}")
    print(f"{titre:34}" + "".join(cells))

print("\nRetour d'un trou — écart moyen et « croit à tort » au retour → une semaine après :")
for n in niveaux:
    rs = [r for p in par[n] for r in p["retours"]]
    if not rs:
        continue
    e0 = statistics.mean(r["ecart"][0] for r in rs); e7 = statistics.mean(r["ecart"][1] for r in rs)
    c0 = statistics.mean(r["croitATort"][0] for r in rs); c7 = statistics.mean(r["croitATort"][1] for r in rs)
    f0 = [r["fantomes"][0] for r in rs if r["fantomes"][0] is not None]; f7 = [r["fantomes"][1] for r in rs if r["fantomes"][1] is not None]
    print(f"  {NOMS.get(n, n):12} {len(rs)} retours · écart {e0:.2f} → {e7:.2f} · croit à tort {c0:.1f} → {c7:.1f}" + (f" · fantômes {statistics.mean(f0):.1f} → {statistics.mean(f7):.1f}" if f0 and f7 else ""))

print("\nLe registre du chaos (moyenne par passage) :")
for n in niveaux:
    tot = collections.Counter()
    for p in par[n]:
        tot.update(p["chaos"])
    if tot:
        print(f"  {NOMS.get(n, n):12} " + ", ".join(f"{k} {v / len(par[n]):.0f}" for k, v in tot.most_common()))

gestes = {n: collections.Counter() for n in niveaux}
for n in niveaux:
    for p in par[n]:
        gestes[n].update(p["gestes"])
if any(gestes.values()):
    print("\nLes gestes du foyer (GESTES=1, moyenne par passage) :")
    for n in niveaux:
        g = gestes[n]
        if g:
            k = len(par[n])
            print(f"  {NOMS.get(n, n):12} « il en manque ? » {g['manques'] / k:.1f} (puces {g['puces'] / k:.1f}) · « pas ce midi » {g['pasCeMidi'] / k:.1f}"
                  + (f" (introuvable {g['pasCeMidiAbsent'] / k:.1f})" if g["pasCeMidiAbsent"] else ""))
