#!/usr/bin/env python3
"""Fabrique `public/cuisine-data.json`, le catalogue que l'app lit.

L'app ne possède pas les recettes : elle lit ce vidage. C'est ce qui garantit
que les cartes à l'écran sont exactement celles que le modèle Python distribue,
et qu'aucun plat n'est inventé côté interface.

  npm run catalogue            # depuis la racine du dépôt
  npm run catalogue:verifie    # vérifie le corpus PUIS que le JSON commité est à jour

CE DOCSTRING A MENTI PENDANT DEUX SEMAINES. Il annonçait « the visual proto
lives in another repo (chapellu/flagship, apps/proto-shell) » — l'app a
déménagé, deux fois, et personne n'a corrigé la ligne. Pendant ce temps le JSON
commité restait à 51 plats quand le corpus en portait 86, et le créneau
`dessert` n'a jamais atteint l'écran. Un export manuel dont la doc pointe
ailleurs est un export qui ne se fait pas : d'où `catalogue:verifie`, joué en
CI, qui échoue si le fichier commité diverge du corpus.
"""

import json
import sys
from pathlib import Path

import yaml

import anticipation as an
import catalogue
import chainage as ch
import compile as rc  # masque le `compile` natif dans ce module seulement
import fond as fd
import garde_manger as gm
import noeuds as nd

HERE = Path(__file__).parent


def _qty(bloc):
    """`{'amount': 700, 'unit': 'g'}` ou `None` — la forme que le JS relira."""
    amount, unit = ch.quantite(bloc)
    return {"amount": amount, "unit": unit} if amount is not None else None


def _remplacants(i, alias, equivalences):
    """Les champs `remplacants` et `potager` d'une ligne, ou rien.

    D'abord les `subs` de la ligne qui portent un `id` (T167 : les autres sont
    une note de livre), puis les entrées de `equivalences.yaml` qui s'appliquent
    à son unité (T178). Un id n'y figure qu'une fois, et jamais l'original.
    `equivalences: false` sur la ligne refuse la table, pas ses propres `subs`.
    """
    cid = alias.get(i["id"], i["id"])
    liste = [{"id": s["id"], "nom": s["name"], "ratio": s.get("ratio", 1.0)}
             for s in i.get("subs") or [] if "id" in s]
    # Une ligne `from_accepts` est une base chaînée, pas un achat : la table
    # ne la concerne pas.
    refus = i.get("equivalences") is False or i.get("from_accepts")
    entree = {} if refus else equivalences.get(cid) or {}
    for e in entree.get("par") or []:
        if "unites" in e and i["unit"] not in e["unites"]:
            continue
        liste.append({"id": e["id"], "nom": e["nom"], "ratio": e.get("ratio", 1.0)})
    vus, propres = {cid}, []
    for x in liste:
        xid = alias.get(x["id"], x["id"])
        if xid not in vus:
            vus.add(xid)
            propres.append(x)
    out = {"remplacants": propres} if propres else {}
    # `evite` (T198) se lit comme `potager` : ni l'un ni l'autre ne part au
    # panier, c'est le premier remplaçant qui s'achète. L'app n'a qu'un champ
    # pour cette règle, et c'est celui-là.
    if (entree.get("potager") or entree.get("evite")) and propres:
        out["potager"] = True
    return out


def _bebe_apres(r):
    """L'id de l'étape après laquelle le prélèvement bébé se fait, ou `None`
    quand la recette ne dit pas d'où il sort — auquel cas l'écran retombe sur
    la porte d'assaisonnement, en devinant comme le fait `compile.py`."""
    bp = r.get("baby_portion") or {}
    depuis = set(bp.get("depuis") or [])
    rangs = [i for i, s in enumerate(r.get("steps", [])) if s.get("id") in depuis]
    return r["steps"][max(rangs)]["id"] if rangs else None


def _ouvert(contenant, espace, capacites):
    """Ce contenant compte-t-il dans cet espace, vu ce que le foyer sait faire ?"""
    besoin = (contenant.get("needs_pour") or {}).get(espace)
    return not besoin or besoin in capacites


def main():
    cat = catalogue.charger_recettes(HERE / "recipes")
    foyer = yaml.safe_load((HERE / "household.yaml").read_text())["household"]
    rayons = yaml.safe_load((HERE / "rayons.yaml").read_text())
    equilibre = yaml.safe_load((HERE / "equilibre.yaml").read_text())
    noeuds = nd.charger()
    conserv = nd.resoudre_conservation(
        yaml.safe_load((HERE / "conservation.yaml").read_text()), noeuds)
    stock = yaml.safe_load((HERE / "stock.yaml").read_text())
    creneaux = yaml.safe_load((HERE / "creneaux.yaml").read_text())
    rules = yaml.safe_load((HERE / "rules.yaml").read_text())
    pantry = gm.charger(HERE / "garde-manger.yaml")
    _zones = {z["id"]: z for z in pantry["zones"]}
    fond = fd.charger_fond(HERE / "fond.yaml")
    saisons = fd.charger_saisons(HERE / "saisons.yaml")
    _garde = fd.famille_par_id(conserv)
    _alias = rayons.get("aliases") or {}
    equivalences = (yaml.safe_load((HERE / "equivalences.yaml").read_text()) or {}).get("equivalences") or {}

    # Tout ce que le foyer sait faire — l'union des capacités de ses outils et
    # des chaînes de dégradation. C'est ce qui décide si un bocal est une place
    # de placard ou seulement une boîte de frigo.
    capacites = set(rules.get("capabilities", {}))
    for eq in foyer.get("equipment", []):
        capacites |= set(eq.get("capabilities", []))

    # CHAQUE CAPACITÉ, RÉSOLUE UNE FOIS SUR L'OUTIL QUE CE FOYER POSSÈDE.
    # `needs:` est en capacités et jamais en outils — c'est le pari anti-explosion
    # de #31, et il tient. Mais du coup l'écran ne pouvait pas nommer la poêle :
    # il lisait « pan-fry ». Or au moment de démarrer le geste, ce qu'on veut lire
    # c'est « sauteuse 28 cm », et pour `chop-coarse` c'est la RÉÉCRITURE qui est
    # la vraie instruction — « au couteau, sur une planche ». La table se calcule
    # ici parce qu'elle ne dépend que du foyer, qui est statique côté proto.
    #
    # L'`id` SORT AUSSI, ET PAS SEULEMENT POUR FAIRE JOLI : c'est lui qui dit si
    # l'outil retenu est un RÉCIPIENT — il se retrouve alors dans `vaisselle`,
    # la liste des équipements à contenance — ou un appareil. L'écran s'en sert
    # pour départager une étape qui déclare deux capacités : `bake` nomme le
    # four, `gratin-vessel` nomme le plat à gratin, et c'est le plat qu'on veut
    # lire puisque la chauffe dit déjà « Four ». Il vaut `null` quand la
    # résolution n'atterrit sur aucun outil du foyer (une réécriture « au
    # couteau », un outil non possédé).
    par_label = {(eq.get("label") or eq["id"]): eq["id"]
                 for eq in foyer.get("equipment", [])}
    outils = {}
    for cap in sorted({c for r in cat.values() for s in r.get("steps", [])
                       for c in s.get("needs", [])}):
        label, reecrit, delta = rc.resolve_capability(cap, foyer, rules)
        outils[cap] = {"id": par_label.get(label), "label": label,
                       "reecrit": reecrit, "deltaMin": delta}

    plats = []
    for rid, r in cat.items():
        # La contenance du récipient le plus contraignant, précalculée : elle ne
        # dépend que du catalogue et du foyer, tous deux statiques ici. Le JS
        # n'a pas à refaire la résolution capacité -> outil pour l'afficher.
        vaisselle, fmax = ch.facteur_max_vaisselle(r, foyer)
        plats.append({
            "id": rid,
            "titre": r["title"],
            "minutes": r.get("time_min_total", 0),
            # Ce que le plat coûte À L'HEURE DU REPAS, et de combien il faut
            # s'y prendre à l'avance. Deux grandeurs, deux décisions : la
            # première dit si on a le temps ce soir, la seconde si c'est encore
            # possible du tout.
            "minutesSurPlace": an.minutes_sur_place(r),
            "avanceMin": an.duree_totale(r),
            "anticipations": [
                {"gestes": [e.get("id") for e in s.etapes],
                 "minutes": s.gestes_min, "attente": s.attente_min,
                 "avantMin": s.debut_avant_min, "raison": s.raison}
                for s in an.anticipations(r)
            ],
            "portions": r.get("yields", {}).get("portions_eq", 4),
            # LA PROVENANCE, ET CRÉDITER N'EST PAS REPUBLIER. Le cadre de
            # licence de la carte #26 interdit de recopier la prose et les
            # photos — jamais de nommer l'auteur ; chaque recette porte
            # d'ailleurs la trace de sa conformité dans `encoding`. Les 5 `url`
            # pointent là où #26 a délibérément laissé la prose : « les étapes
            # restent donc à leur place — sur le blog, derrière le champ `url` ».
            #
            # `work` EST DÉJÀ UNE PHRASE AFFICHABLE, page comprise — « La cuisine
            # bio du quotidien, Terre vivante, p. 116 ». Donc pas de gabarit à
            # composer côté app, et `page` reste ici sans sortir : il double
            # `work`, et deux orthographes du même nombre finiraient par
            # diverger. `source_id` non plus — c'est une clé de corpus, pas une
            # chose à lire.
            #
            # `saison` sort, et NE DOIT RIEN PILOTER. 64 valeurs entrent dans le
            # modèle ; Workspace#41 a tranché que la saisonnalité roule sur le
            # plancher (#43) et pas sur la planification. C'est un no-op DÉCLARÉ
            # — sans ce commentaire, le prochain lecteur le branchera au score en
            # croyant bien faire.
            #
            # LA SAISON QUI PEUT SERVIR EST AILLEURS (2026-10-18). L'utilisateur
            # a redemandé d'encourager les légumes de saison ; la réponse est
            # `saisons.yaml`, une saison par INGRÉDIENT, qui note aussi les plats
            # du foyer. Celle-ci reste ce qu'elle est : où un livre range sa
            # recette.
            "source": (lambda s: None if not s else {
                "auteur": s.get("author"),
                "ouvrage": s.get("work"),
                "url": s.get("url"),
                "saison": s.get("saison"),
            })(r.get("source")),
            "apports": r.get("apports", {}),
            "ingredients": [
                # `ref` est la clé de LIGNE (défaut : l'id), celle que `uses:`
                # vise. L'`id` reste la clé d'ACHAT, commune aux deux lignes
                # d'huile d'olive d'une même recette — deux clés parce que ce
                # sont deux questions.
                # `central` est la SURCHARGE de la ligne sur son rayon : la
                # centralité se lit dans `rayons.centraux`, et une recette qui
                # tient vraiment sur un ingrédient secondaire le dit ici. Elle
                # ne se pose que là où elle change une question — absente, le
                # rayon décide, ce qui est le bon défaut sur 86 plats.
                {"id": i["id"], "ref": i.get("ref") or i["id"],
                 "nom": i["name"], "qty": i["qty"],
                 "unit": i["unit"], "base": bool(i.get("from_accepts")),
                 "assaisonnement": bool(i.get("seasoning")),
                 "central": bool(i.get("central")),
                 # T186 — le plat se fait sans : dit, jamais compté.
                 **({"facultatif": True} if i.get("optional") else {}),
                 # T167 — LES REMPLAÇANTS QUI S'ACHÈTENT : les `subs` qui
                 # portent un `id`, puis (T178) les équivalences du commerce.
                 **_remplacants(i, _alias, equivalences)}
                for i in r.get("ingredients", [])
            ],
            # LE RÔLE — ce que ce plat EST dans un repas, et ce qui décide
            # s'il se propose pour un dîner. Le défaut est résolu ICI et pas
            # dans l'app : 121 recettes sur 138 ne portent pas le champ, et le
            # chargeur doit lire une valeur, pas deviner une absence.
            "role": r.get("role", "plat"),
            # LE FORMAT — la forme du plat sur la table (quiche, soupe,
            # gratin…). `None` hors des dîners : le vérificateur ne l'exige que
            # là, et un dessert n'a pas à se faire inventer une forme.
            "format": r.get("format"),
            # L'ASSIETTE — ce qui se sert À CÔTÉ pour que ce plat soit un
            # repas. Même forme qu'un ingrédient parce que c'est le même
            # voyage : mis à l'échelle du foyer, puis au panier. Sans `base`
            # ni `assaisonnement` — on n'assaisonne pas un accompagnement et
            # aucune chaîne ne le produit — et sans `ref`, qu'aucun `uses:` ne
            # vise puisque l'accompagnement n'entre dans aucune étape.
            "avec": [
                {"id": i["id"], "nom": i["name"], "qty": i["qty"], "unit": i["unit"]}
                for i in r.get("avec", [])
            ],
            # Les étapes, pour que l'écran puisse montrer la recette et pas
            # seulement la carte. `needs` reste en CAPACITÉS : c'est l'outil du
            # foyer qui s'y branche, jamais l'inverse.
            "steps": [
                {"id": s.get("id"), "action": s.get("action"),
                 "minutes": s.get("time_min"), "needs": s.get("needs", []),
                 "surveille": s.get("attended", True),
                 # LE POURQUOI DU GESTE, SÉPARÉ DU GESTE. 196 étapes le
                 # portaient soudé à `action`, après un « : » ou un « — »,
                 # faute d'un champ où le mettre — et l'écran de cuisine rend
                 # `action` en gros titre, donc la moitié du titre n'était pas
                 # l'instruction. `null` quand l'étape n'a rien à ajouter : se
                 # taire est une réponse, remplir serait un ornement.
                 "astuce": s.get("astuce"),
                 # Ce que CETTE étape réclame, en références de ligne. Sans ce
                 # lien un écran de cuisson guidée ne peut pas montrer les
                 # quantités au moment où elles servent : il renvoie à la liste
                 # complète à chaque geste, ce qui est précisément ce qu'un
                 # déroulé pas-à-pas existe pour éviter. `null` (et non `[]`)
                 # quand la recette n'a pas encore le lien — l'écran doit
                 # pouvoir distinguer « rien à verser ici » de « on ne sait pas ».
                 "uses": s.get("uses"),
                 # L'étape qu'on mène EN MÊME TEMPS qu'une autre. La pâte se
                 # pétrit pendant que la poêlée refroidit : deux gestes, une
                 # seule tranche de temps, et le déroulé doit les présenter
                 # ensemble au lieu de les mettre à la queue leu leu.
                 "enParallele": s.get("parallel_with"),
                 # L'attente : la seconde horloge. Sans elle l'écran ne peut
                 # pas dire à quelle heure s'y mettre, ni ce qui se lance la
                 # veille — cf. `anticipation.py`.
                 "attente": s.get("attente_min"),
                 "attenteRaison": s.get("attente_raison"),
                 "attenteSouple": s.get("attente_souple", True),
                 "rattrapage": s.get("rattrapage"),
                 "enfant": (s.get("kid") or {}).get("task"),
                 "enfantDes": (s.get("kid") or {}).get("age_min_months"),
                 "porteAssaisonnement": bool(s.get("seasoning_gate"))}
                for s in r.get("steps", [])
            ],
            "bebe": (r.get("baby_portion") or {}).get("take"),
            "bebePrep": (r.get("baby_portion") or {}).get("prep"),
            # APRÈS QUELLE ÉTAPE prélever, et c'est rarement la porte de sel.
            # `depuis:` nomme les étapes d'où sort la portion ; la dernière est
            # le plus tard où il reste du nature à prendre. Faute de ce champ
            # l'écran n'avait que « avant d'assaisonner », ce qui sur la tourte
            # place le prélèvement APRÈS les 100 g de parmesan — salant, et
            # qu'aucun champ ne déclare assaisonnement. Voir `compile.py`.
            "bebeApres": _bebe_apres(r),
            "actifMin": r.get("active_min"),
            # `accepts` matches either one exact output (`type`) or a whole
            # class of them (`kind`) — the latter is what lets a single
            # « reste de la veille » eat any leftover dish. `qty` dit COMBIEN
            # l'arête réclame : sans elle le chaînage n'est qu'un jeton, et le
            # même bocal couvre autant de plats qu'on veut.
            "accepts": [
                {"type": a.get("type"), "kind": a.get("kind"),
                 "requis": bool(a.get("required")),
                 "qty": _qty(a),
                 # L'autre bout de l'axe du temps : « pas plus de N heures
                 # après », pour une base qui ne se garde pas (la mousse encore
                 # tiède qu'on coule dans le gâteau).
                 "delaiMaxH": an.delai_max_h(a),
                 "mere": a.get("fallback_recipe")}
                for a in r.get("accepts", [])
            ],
            "creneaux": r.get("creneaux") or ["dejeuner", "diner"],
            "transportable": r.get("transportable", True),
            "sansReste": (
                {"minutes": r["sans_reste"].get("temps_min", 0),
                 "ingredients": [
                     {"id": i["id"], "nom": i["name"], "qty": i["qty"],
                      "unit": i["unit"]}
                     for i in r["sans_reste"].get("ingredients", [])]}
                if r.get("sans_reste") else None
            ),
            "emits": [
                {"type": e["type"], "kind": e.get("kind"),
                 "qty": _qty(e), "band": e.get("qty_band"),
                 "espace": ch.espace_de(e), "note": e.get("note"),
                 "gardeFrigo": (e.get("keeps") or {}).get("frigo_days"),
                 "congelo": bool(e.get("keeps", {}).get("congelo")),
                 # T108 — ce que la table ne mange pas : un sous-produit (une
                 # carcasse, un bouillon) ou une préparation qui sort entière
                 # (une pâte, un pain). Les invités n'y touchent pas.
                 "horsTable": bool(e.get("hors_table"))}
                for e in r.get("emits", [])
            ],
            # Un lot qui ne se coupe pas en deux : « faire 0,42 poulet rôti »
            # n'est pas une quantité. `calibre` dit jusqu'où le même lot unique
            # peut être pris plus gros avant qu'il faille en faire deux.
            "lotEntier": bool(r.get("lot_entier")),
            "calibreMax": (r.get("lot_calibre") or {}).get("facteur_max"),
            "vaisselle": ({"id": vaisselle["id"],
                           "label": vaisselle.get("label") or vaisselle["id"],
                           "facteurMax": round(fmax, 3)}
                          if vaisselle else None),
            "gainChainage": ch.gain_du_chainage(r),
            "cuisinable": catalogue.est_cuisinable(r),
        })

    # Preservation methods, with what the household can actually do today.
    caps = {c for eq in foyer["equipment"] for c in eq.get("capabilities", [])}
    methodes = []
    for m in conserv["methodes"]:
        need = m.get("needs")
        noeud = m.get("noeud_competence") or {}
        methodes.append({
            "id": m["id"], "label": m["label"],
            "acquis": need is None or need in caps,
            # LA FENÊTRE CESSE D'ÊTRE JETÉE ICI, et c'est ce que T55 attendait
            # pour exister. Elle sort en JOURS et non en « 3 mois » : le dépôt
            # compare des âges, et une chaîne ne se compare à rien. C'est la même
            # valeur que le garde-manger reçoit en texte juste en dessous — deux
            # formes du même fait, parce que l'une s'affiche et l'autre se
            # calcule. `None` sur un multiplicateur (le sous-vide).
            "fenetreJours": gm.fenetre_jours(m.get("fenetre")),
            "manque": noeud.get("kit_manquant") or need,
            "noeud": noeud.get("titre"),
            "besoin": need,
            "acideSeulement": m.get("exige_acidite") == "haute",
        })

    # La cuisine est FINIE. Deux plafonds par espace, tous deux réels : les
    # étagères et les boîtes. Le plus bas commande, et savoir lequel change le
    # geste — dégager une étagère, ou laver des boîtes.
    places = ch.capacites_stockage(foyer, equilibre)
    boites = ch.contenants_par_espace(foyer, capacites)
    espaces = {}
    for e in ch.ESPACES:
        cap = places.get(e)
        if not cap:
            continue
        pool = boites.get(e) or 0
        espaces[e] = {
            "places": cap,
            "contenants": pool or None,
            "limite": pool if pool and pool < cap else cap,
            "cause": "contenant" if pool and pool < cap else "place",
        }

    # T193 — ce qu'un plat produit, dit en français (`types.yaml`). Le titre
    # du plat quand un seul plat émet le type et n'émet que lui ; le libellé
    # écrit sinon. `verifier.py` tient qu'aucun type émis ne reste sans nom.
    libelles = (yaml.safe_load((HERE / "types.yaml").read_text()) or {}).get("libelles", {})
    emetteurs = {}
    for p in plats:
        for e in p.get("emits", []):
            emetteurs.setdefault(e["type"], []).append(p)
    types_lisibles = {}
    for t, ps in emetteurs.items():
        if t in libelles:
            types_lisibles[t] = libelles[t]
        elif len(ps) == 1 and len({e["type"] for e in ps[0]["emits"]}) == 1:
            # Le titre se lit en milieu de phrase (« Sortir les lasagnes du
            # congélo ») : sans sa majuscule initiale.
            titre = ps[0]["titre"]
            i = next((k for k, ch in enumerate(titre) if ch.isalpha()), 0)
            types_lisibles[t] = titre[:i] + titre[i:i + 1].lower() + titre[i + 1:]
    for t, l in libelles.items():
        types_lisibles.setdefault(t, l)

    json.dump({
        "typesLisibles": types_lisibles,
        "foyer": {
            "nom": foyer["name"],
            "parts": sum(e["portion_eq"] for e in foyer["eaters"]
                         if e.get("diet") != "baby"),
            "fenetreFrigo": foyer["fridge_window_days"],
            "tiroirs": foyer["freezer_drawers"],
            # De quoi les parts sont faites. Le bébé compte pour 0 dans le
            # total : sa portion est PRÉLEVÉE sur le plat avant salage, elle ne
            # s'ajoute pas au dimensionnement.
            "mangeurs": [
                {"id": e["id"], "genre": e["kind"], "parts": e["portion_eq"],
                 "bebe": e.get("diet") == "baby"}
                for e in foyer["eaters"]
            ],
            "espaces": espaces,
            "outils": outils,
            "contenants": [
                {"id": c["id"], "label": c.get("label") or c["id"],
                 "nombre": c.get("nombre", 0), "portions": c.get("portions", 0),
                 # T109 — le volume d'UNE boîte, en ml ; None quand le label
                 # n'en dit rien (les sacs).
                 "volumeMl": c.get("volume_ml"),
                 # Un bocal ne devient une place de placard que si la
                 # stérilisation est acquise ; sinon il reste une boîte de
                 # frigo, ce qui est exactement la vérité physique.
                 "espaces": [esp for esp in c.get("espaces", [])
                             if _ouvert(c, esp, capacites)],
                 "consommable": c.get("reutilisable") is False}
                for c in foyer.get("contenants", [])
            ],
            "vaisselle": [
                {"id": eq["id"], "label": eq.get("label") or eq["id"],
                 "contenance": eq["contenance"],
                 "exemplaires": eq.get("exemplaires", 1)}
                for eq in foyer.get("equipment", []) if eq.get("contenance")
            ],
        },
        "plats": plats,
        "creneaux": creneaux,
        "rayons": rayons,
        "equilibre": equilibre,
        "conservation": methodes,
        # Les nœuds de savoir-faire, et de quoi recalculer une étape avec un
        # outil de plus : les chaînes de repli, et ce que le foyer possède
        # hors nœuds (les nœuds se déduisent de `acquis`).
        "noeuds": nd.exporter(noeuds, foyer),
        "chaines": nd.chaines(rules, foyer, noeuds),
        "capacitesNatives": sorted(nd.capacites_natives(foyer, noeuds)),
        "capacitesConnues": sorted(nd.vocabulaire(rules, foyer, conserv)),
        "stock": stock.get("outputs", []),
        # LE GARDE-MANGER, ET SES DEUX GRANDEURS DÉRIVÉES ICI.
        # `volumeL` et `poidsG` se calculent des dimensions et des quantités —
        # jamais saisis, donc jamais divergents. L'app les affiche sans refaire
        # l'arithmétique, comme elle le fait déjà de `facteurMax`.
        "gardeManger": {
            # LA DATE DU RELEVÉ, ET POURQUOI ELLE SORT DANS L'EXPORT.
            # T25 traite ce relevé comme la première OBSERVATION du journal.
            # Une observation sans date ne restaure aucune confiance et ne
            # permet pas de calculer « je n'ai rien vu depuis » : la date est
            # donc une donnée du modèle, pas une note de bas de page.
            "releve": pantry.get("releve"),
            "zones": [
                {"id": z["id"], "label": z.get("label") or z["id"],
                 "espace": z["espace"],
                 # T143 — LA DATE DU RELEVÉ DE CETTE ZONE : celle du fichier,
                 # sauf pour une zone qu'un relevé plus récent n'a pas couverte.
                 # Le rejeu fait gagner, zone par zone, le relevé le plus récent
                 # sur les observations plus anciennes de l'appareil.
                 "releve": (z["releve"].isoformat() if hasattr(z.get("releve"), "isoformat")
                            else z.get("releve")) or pantry.get("releve"),
                 "niveaux": z.get("niveaux", 1),
                 "dimensions": z.get("dimensions") or {},
                 "forme": z.get("forme", "rectangle"),
                 "volumeL": gm.volume_litres(z),
                 "exposition": z["exposition"],
                 "hygrometrie": z["hygrometrie"],
                 "chaleur": bool(z.get("chaleur")),
                 "note": z.get("note")}
                for z in pantry["zones"]
            ],
            # LE PLAN DE LA CUISINE — T141. Une liste à plat de ce qu'on touche,
            # zones et appareils mêlés, dans l'ordre du fichier ; le décor à
            # part, parce qu'il ne se touche pas.
            "plan": {
                "murs": {m: {"w": v["w"], "h": v["h"], "label": v.get("label") or m}
                         for m, v in (pantry["plan"].get("murs") or {}).items()},
                "rangements": [
                    {"id": r["id"], "zone": r["zone"], "espace": r["espace"],
                     "label": r["label"], "court": r["court"], "mur": r["mur"],
                     "x": r["x"], "y": r["y"], "w": r["w"], "h": r["h"],
                     "teinte": r["teinte"]}
                    for r in gm.rangements_du_plan(pantry)
                ],
                "decor": [
                    {"mur": d["mur"], "x": d["x"], "y": d["y"], "w": d["w"], "h": d["h"],
                     "label": d.get("label") or "", "teinte": d.get("teinte", "mur")}
                    for d in pantry["plan"].get("decor") or []
                ],
            },
            "denrees": [
                {"ingredient": d["ingredient"], "zone": d["zone"],
                 "unites": d.get("unites", 1),
                 "parUnite": d.get("par_unite"),
                 "poidsG": gm.poids_g(d),
                 "etat": d["etat"],
                 "sensible": d.get("sensible") or [],
                 "incompatibles": d.get("incompatibles") or [],
                 # L'urgence dépend de la denrée ET de sa zone : le même sachet
                 # de pignons est « basse » dans un placard fermé et « haute »
                 # sur l'étagère au soleil. Elle se calcule donc ici, où les deux
                 # sont sous la main, et pas dans le YAML où seule la denrée est.
                 "urgence": gm.urgence(d, _zones[d["zone"]]),
                 "nature": d.get("nature", "autre"),
                 # À QUOI ÇA SERT, QUAND CE N'EST PAS À FAIRE UN PLAT — T40.
                 # `None` pour l'immense majorité, et c'est la bonne réponse :
                 # une denrée sans usage déclaré sert à cuisiner. Exporté même
                 # vide plutôt qu'omis, pour que le type côté app soit
                 # `usage: Usage | null` et non un champ optionnel de plus.
                 "usage": d.get("usage"),
                 # T142 — UN PRODUIT INDUSTRIEL QUE LE FOYER NE RACHÈTE PLUS. Le
                 # lot reste au stock (on ne jette pas ce qu'on a), mais aucune
                 # proposition ne le remet dans un panier.
                 "industriel": bool(d.get("industriel")),
                 # CE QU'ON PEUT EN FAIRE POUR ARRÊTER SON HORLOGE — la seconde
                 # réponse au gaspillage, celle que `conservation.yaml` porte
                 # depuis le prototype. Les méthodes verrouillées sont incluses :
                 # un nœud de compétence qu'on ne possède pas n'est pas une
                 # erreur à taire, c'est ce qu'il faudrait acquérir.
                 "conservations": gm.conservations(d, conserv["methodes"], capacites),
                 # LA FAMILLE DE GARDE, POUR QUE LE CONSEIL S'AFFICHE LÀ OÙ LA
                 # DENRÉE EST RANGÉE. L'id seulement : la famille elle-même sort
                 # une fois, dans `garde`, et cinquante copies du même conseil
                 # finiraient par ne plus dire la même chose. `None` quand
                 # aucune famille ne la nomme — l'écran se tait.
                 "garde": (_garde.get(_alias.get(d["ingredient"], d["ingredient"]))
                           or {}).get("id"),
                 # T224 — la sorte, pour qui compte ; les recettes l'ignorent.
                 "variete": d.get("variete"),
                 "note": d.get("note")}
                for d in pantry["denrees"]
            ],
            # SEULEMENT LES ERREURS DE RANGEMENT. Le vérificateur en signale
            # d'autres — un tiroir non coté, par exemple — mais celles-là parlent
            # du fichier, et l'app n'a rien à en faire : elle s'adresse à qui
            # habite la cuisine, pas à qui tient le corpus.
            #
            # Calculées ici, jamais recopiées du YAML : une alerte figée dans les
            # données mentirait le jour où on déplace le sachet sans l'effacer.
            "alertes": gm.alertes_rangement(pantry),
        },
        # LA GARDE DES DENRÉES — combien une matière première tient, rangée
        # comme il faut, et le geste qui la fait tenir. La même horloge que
        # `conservation` juste au-dessus (Workspace#50), pour ce qu'on range
        # au lieu de le transformer. Voir `conservation.yaml:familles`.
        "garde": fd.exporter_familles(conserv),
        # LE FOND DE ROULEMENT — ce qu'on veut toujours avoir, en unités
        # d'achat. Une intention, pas un relevé : le relevé reste
        # `gardeManger`, le niveau reste le rejeu du journal.
        "fond": fd.exporter_fond(fond),
        # LE CALENDRIER DES SAISONS, par ingrédient. Ne pilote rien ici : c'est
        # la donnée du moteur de suggestion, pas un poids caché de l'export.
        "saisons": saisons,
        # Une seule table de libellés pour les deux modèles : le Python et sa
        # transcription JS ne peuvent pas diverger sur ce que « à cuisiner
        # d'avance » veut dire.
        "provenances": ch.ETIQUETTES,
        "horsCourses": list(ch.HORS_COURSES),
    }, sys.stdout, ensure_ascii=False, indent=1, default=str)


if __name__ == "__main__":
    main()
