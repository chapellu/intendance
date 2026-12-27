"""Les nœuds de savoir-faire : charger, vérifier, déduire ce qui est acquis.

Un nœud est un outil qu'on possède ou un savoir-faire qu'on maîtrise
(`noeuds.yaml`). Rien ici ne parle de recettes : ce qu'un nœud OUVRE se calcule
côté app (`src/model/noeuds.ts`) à partir des chaînes de capacités exportées.
"""

from pathlib import Path

import yaml

HERE = Path(__file__).parent

GENRES = ("outil", "savoir-faire")
DOMAINES = ("cuisine", "jardin")


def charger(chemin=HERE / "noeuds.yaml") -> list:
    return (yaml.safe_load(Path(chemin).read_text()) or {}).get("noeuds") or []


def par_id(noeuds: list) -> dict:
    return {n["id"]: n for n in noeuds}


def vocabulaire(rules: dict, foyer: dict, conserv: dict) -> set:
    """Les capacités que le catalogue connaît : chaînes de repli, équipement du
    foyer, et ce que les méthodes de conservation demandent."""
    vocab = set(rules.get("capabilities", {}))
    for eq in foyer.get("equipment", []):
        vocab |= set(eq.get("capabilities", []))
    for m in conserv.get("methodes") or []:
        if m.get("needs"):
            vocab.add(m["needs"])
    return vocab


def verifier(noeuds: list, vocab: set, conserv: dict) -> tuple:
    """(erreurs, avertissements). Un prérequis ou une capacité inconnus, un cycle,
    une méthode de conservation qui renvoie à un nœud absent."""
    err, warn = [], []
    ids = {}
    for i, n in enumerate(noeuds):
        nid = n.get("id")
        ou = f"nœud « {nid or f'#{i}'} »"
        if not nid:
            err.append(f"{ou} : `id` manquant")
            continue
        if nid in ids:
            err.append(f"{ou} : id en double")
        ids[nid] = n
        if not n.get("titre"):
            err.append(f"{ou} : `titre` manquant")
        if n.get("genre") not in GENRES:
            err.append(f"{ou} : genre {n.get('genre')!r} inconnu — attendu {list(GENRES)}")
        if n.get("domaine") not in DOMAINES:
            err.append(f"{ou} : domaine {n.get('domaine')!r} inconnu — attendu {list(DOMAINES)}")
        if n.get("kit") is not None and (n.get("genre") != "outil" or not str(n["kit"]).strip()):
            err.append(f"{ou} : `kit` ne nomme qu'un outil, et ne peut être vide")
        if not (n.get("acte") or "").strip():
            err.append(f"{ou} : `acte` manquant — à quoi reconnaît-on qu'on sait faire ?")
        cout = n.get("cout")
        if cout is not None:
            ok = (isinstance(cout, list) and len(cout) == 2
                  and all(isinstance(x, (int, float)) and not isinstance(x, bool) and x >= 0
                          for x in cout) and cout[0] <= cout[1])
            if not ok:
                err.append(f"{ou} : `cout` doit être null ou une fourchette [min, max] en euros")
        elif n.get("genre") == "outil":
            warn.append(f"{ou} : un outil sans `cout` — null est réservé au savoir-faire gratuit")
        for c in n.get("capacites") or []:
            if c not in vocab:
                err.append(f"{ou} : capacité inconnue « {c} » "
                           "(ni dans rules.yaml, ni dans le foyer, ni dans conservation.yaml)")
    for nid, n in ids.items():
        for p in n.get("prerequis") or []:
            if p not in ids:
                err.append(f"nœud « {nid} » : prérequis inconnu « {p} »")
    err.extend(_cycles(ids))
    for m in (conserv or {}).get("methodes") or []:
        ref = (m.get("noeud_competence") or {}).get("noeud")
        if m.get("noeud_competence") and not ref:
            err.append(f"méthode « {m['id']} » : `noeud_competence` doit renvoyer à un nœud "
                       "(`noeud: <id>`), pas répéter son titre")
        elif ref and ref not in ids:
            err.append(f"méthode « {m['id']} » : nœud inconnu « {ref} »")
        elif ref and m.get("needs") and m["needs"] not in (ids[ref].get("capacites") or []):
            err.append(f"méthode « {m['id']} » : le nœud « {ref} » n'apporte pas la capacité "
                       f"« {m['needs']} » qu'elle demande")
    return err, warn


def _cycles(ids: dict) -> list:
    err, etat = [], {}

    def visite(nid, chemin):
        if etat.get(nid) == 2:
            return
        if etat.get(nid) == 1:
            boucle = chemin[chemin.index(nid):] + [nid]
            err.append("cycle de prérequis : " + " → ".join(boucle))
            return
        etat[nid] = 1
        for p in ids[nid].get("prerequis") or []:
            if p in ids:
                visite(p, chemin + [nid])
        etat[nid] = 2

    for nid in ids:
        visite(nid, [])
    return err


def equipements_hors_noeuds(foyer: dict, noeuds: list) -> list:
    """L'équipement du foyer que le modèle de nœuds ne gouverne pas : un outil qui
    a son nœud passe par `acquis`, pas par la possession directe."""
    ids = {n["id"] for n in noeuds}
    return [eq for eq in foyer.get("equipment", []) if eq["id"] not in ids]


def capacites_natives(foyer: dict, noeuds: list) -> set:
    return {c for eq in equipements_hors_noeuds(foyer, noeuds)
            for c in eq.get("capabilities", [])}


def acquis(noeuds: list, foyer: dict) -> set:
    """Les nœuds que l'équipement du foyer possède déjà, sans qu'on l'écrive deux
    fois : l'id d'un outil est celui d'un équipement ; un savoir-faire dont toutes
    les capacités sont portées par le foyer (et dont les prérequis sont acquis) l'est
    avec lui."""
    equip = {eq["id"] for eq in foyer.get("equipment", [])}
    natives = {c for eq in foyer.get("equipment", []) for c in eq.get("capabilities", [])}
    ids = par_id(noeuds)
    memo = {}

    def a(nid):
        if nid in memo:
            return memo[nid]
        memo[nid] = False  # coupe un cycle éventuel, que le vérificateur refuse
        n = ids[nid]
        caps = n.get("capacites") or []
        direct = nid in equip or (bool(caps) and set(caps) <= natives)
        memo[nid] = direct and all(p in ids and a(p) for p in n.get("prerequis") or [])
        return memo[nid]

    return {nid for nid in ids if a(nid)}


def _kit(nid: str, ids: dict, vus=None):
    """Le premier outil, en profondeur, dont ce nœud dépend (ou lui-même)."""
    vus = vus if vus is not None else set()
    if nid in vus or nid not in ids:
        return None
    vus.add(nid)
    n = ids[nid]
    if n["genre"] == "outil":
        return n
    for p in n.get("prerequis") or []:
        k = _kit(p, ids, vus)
        if k:
            return k
    return None


def nom_du_kit(outil: dict) -> str:
    """Comment dire l'outil qui manque : son `kit` s'il le précise, sinon son
    titre court en minuscule."""
    if outil.get("kit"):
        return outil["kit"]
    t = outil["titre"]
    return t[:1].lower() + t[1:]


def resoudre_conservation(conserv: dict, noeuds: list) -> dict:
    """Remplit `titre` et `kit_manquant` des `noeud_competence` depuis le nœud
    qu'ils nomment : les consommateurs gardent leur forme, la donnée n'est écrite
    qu'une fois. Modifie `conserv` et le rend."""
    ids = par_id(noeuds)
    for m in conserv.get("methodes") or []:
        nc = m.get("noeud_competence")
        if not nc or nc.get("noeud") not in ids:
            continue
        nc["titre"] = ids[nc["noeud"]]["titre"]
        kit = _kit(nc["noeud"], ids)
        if kit:
            nc["kit_manquant"] = nom_du_kit(kit)
    return conserv


def charger_conservation(chemin=HERE / "conservation.yaml") -> dict:
    return resoudre_conservation(yaml.safe_load(Path(chemin).read_text()), charger())


def exporter(noeuds: list, foyer: dict) -> list:
    a = acquis(noeuds, foyer)
    return [{
        "id": n["id"], "titre": n["titre"], "genre": n["genre"], "domaine": n["domaine"],
        "capacites": list(n.get("capacites") or []),
        "prerequis": list(n.get("prerequis") or []),
        "cout": ({"min": n["cout"][0], "max": n["cout"][1]} if n.get("cout") else None),
        "acte": n["acte"],
        "acquis": n["id"] in a,
    } for n in noeuds]


def chaines(rules: dict, foyer: dict, noeuds: list) -> dict:
    """Les chaînes de repli de `rules.yaml`, avec pour chaque outil candidat ce
    que le foyer en possède — hors nœuds, qui passent par `acquis` — pour que
    l'app recalcule une étape avec un outil de plus."""
    hors = equipements_hors_noeuds(foyer, noeuds)
    outils = {eq["id"] for eq in hors}
    natives = capacites_natives(foyer, noeuds)
    sortie = {}
    for cap, chaine in sorted(rules.get("capabilities", {}).items()):
        sortie[cap] = [{
            "outil": c["tool"],
            "possede": c["tool"] in outils or c["tool"] in natives,
            "reecrit": c.get("rewrite"),
            "deltaMin": c.get("time_delta_min", 0),
            "avanceH": c.get("avance_h"),
        } for c in chaine]
    return sortie
