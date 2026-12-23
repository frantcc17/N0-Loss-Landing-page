"""REFERENCIA DEL MODELO TRIMESTRAL (params v3) PARA LOS TESTS DORADOS DEL MOTOR DE LIGA (N0Loss, 21/12/2026)

Uso: python3 reference/sim_reference_v3.py <semilla>  -> imprime el resumen
     python3 reference/make_golden_v3.py <semilla>    -> escribe el fixture del test dorado

Reproduce el reto completo con config/params.v3.json, sin participantes reales: 1.000 simulados,
30 días-mes, 10 trimestres, patrocinador y pérdida del día 22 incluidos. A diferencia de
sim_reference.py (v1), trabaja en céntimos enteros y con un generador por participante y día
(SeedSequence(semilla, spawn_key=(día, índice))), igual que closeMonth en la demo, así que el
motor TS debe coincidir al céntimo.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
P = json.loads((ROOT / "config" / "params.v3.json").read_text())


def use_params(version):
    """Cambia los parámetros de la referencia (v3 por defecto; v4 para el test dorado v4)."""
    global P
    P = json.loads((ROOT / "config" / f"params.{version}.json").read_text())
BPS = 10_000
DAYS_PER_MONTH = 30
CAP_TOL = 1

# Perfiles simulados (packages/league-engine/src/profiles.ts y SPEC.md, "Participantes simulados").
PROFILES = [
    # id, nombre, peso, objetivo (céntimos), primer depósito, mes de entrada, anuncios/día
    ("constant", "Constante", 0.30, 5000, 10000, 1, 1.0),
    ("improver", "Mejorador", 0.10, 4000, 10000, 1, 1.0),
    ("irregular", "Irregular", 0.25, 5000, 10000, 1, 0.6),
    ("fragile", "Frágil", 0.15, 3000, 5000, 1, 0.6),
    ("atCap", "A tope", 0.10, 3000, 100000, 1, 0.3),
    ("lateJoiner", "Llega en el mes 13", 0.10, 5000, 10000, 13, 1.0),
]


def js_round(x):
    """Math.round de JavaScript: la mitad redondea hacia arriba."""
    return math.floor(x + 0.5)


def round_half_even(x):
    f = math.floor(x)
    d = x - f
    if d > 0.5:
        return f + 1
    if d < 0.5:
        return f
    return f if f % 2 == 0 else f + 1


def profile_counts(total):
    exact = [total * p[2] for p in PROFILES]
    counts = [math.floor(x + 1e-9) for x in exact]
    missing = total - sum(counts)
    order = sorted(range(len(PROFILES)), key=lambda i: (-(exact[i] - math.floor(exact[i] + 1e-9)), i))
    for i in order:
        if missing <= 0:
            break
        counts[i] += 1
        missing -= 1
    return counts


def intended_flow(profile, month, rng):
    pid, _, _, obj_c, init_c, entry, _ = profile
    if month == entry:
        return init_c
    obj = obj_c / 100
    if pid in ("constant", "lateJoiner"):
        e = obj if rng.random() > 0.03 else obj * 0.5
    elif pid == "improver":
        step = 1 + 0.1 * ((month - 1) // 3)
        e = obj * step * rng.uniform(1.0, 1.15)
    elif pid == "irregular":
        r = rng.random()
        e = obj if r < 0.7 else (obj * 0.5 if r < 0.9 else 0)
    elif pid == "fragile":
        if rng.random() < 1 / 8:
            return -12000
        e = obj if rng.random() < 0.8 else obj * 0.5
    else:  # atCap
        e = obj
    return js_round(e * 100)


class Vault:
    def __init__(self):
        self.assets = 0
        self.shares = 0.0
        self.hwp = 1.0

    def price(self):
        return self.assets / self.shares if self.shares > 0 else 1.0

    def apply_yield(self):
        y = P["yield"]
        if self.shares <= 0:
            return 0, 0
        gross = (self.assets * y["investedBps"] * y["annualBps"]) // (BPS * BPS * 12)
        if gross <= 0:
            return 0, 0
        above = math.floor(self.assets + gross - self.hwp * self.shares)
        dist = max(0, min(gross, above))
        to_pool = (dist * y["splitPoolBps"]) // BPS
        to_treasury = (dist * y["splitTreasuryBps"]) // BPS
        self.assets += gross - to_pool - to_treasury
        self.hwp = max(self.hwp, self.assets / self.shares)
        return to_pool, to_treasury

    def loss(self, bps):
        lost = (self.assets * bps) // BPS
        self.assets -= lost
        return lost

    def deposit(self, cents):
        shares = cents / self.price()
        self.assets += cents
        self.shares += shares
        return shares

    def withdraw(self, cents):
        shares = cents / self.price()
        self.assets -= cents
        self.shares = max(0.0, self.shares - shares)
        return shares


def rung_of(streak):
    rung = 0
    for i, r in enumerate(P["quarterly"]["rungs"]):
        if streak >= r["fromMonths"]:
            rung = i + 1
    return rung


def after_failure(streak):
    rung = rung_of(streak)
    return P["quarterly"]["rungs"][rung - 2]["fromMonths"] if rung >= 2 else 0


def divide_slots(total, counts):
    s = sum(counts)
    slots = [0] * len(counts)
    if s == 0 or total <= 0:
        return slots
    capped = min(total, s)
    exact = [capped * n / s for n in counts]
    for i, x in enumerate(exact):
        slots[i] = min(counts[i], math.floor(x + 1e-9))
    missing = capped - sum(slots)
    order = sorted(range(len(counts)), key=lambda i: (-(exact[i] - math.floor(exact[i] + 1e-9)), -i))
    while missing > 0:
        moved = False
        for i in order:
            if missing <= 0:
                break
            if slots[i] < counts[i]:
                slots[i] += 1
                missing -= 1
                moved = True
        if not moved:
            break
    return slots


def run(seed, total=1000):
    q = P["quarterly"]
    stars_p = P["stars"]
    habit = stars_p.get("scheme") == "habit"
    cap = P["caps"]["perAccountCents"]
    league = next(l for l in P["leagues"] if l["id"] == q["league"])
    agents = []
    for profile, count in zip(PROFILES, profile_counts(total)):
        for _ in range(count):
            agents.append(dict(
                profile=profile, idx=len(agents), joined=profile[5], obj=profile[3], shares=0.0, streak=0,
                history=[], achievements=set(), qwp=0, recycled=0, cm=0, om=0, minobj=None, baseobj=None,
                last_regreso=None, prizes=0, prize_cents=0,
                objhist=[],
                stars=(dict(mesCumplido=0, racha=0, paciencia=0, liston=0) if habit
                       else dict(orbita=0, puntoPartida=0, constelacion=0, liston=0, regreso=0, fundador=0)),
            ))
    vault = Vault()
    carry = 0
    treasury = 0
    sponsor = (P["sponsor"]["monthlyCents"] * P["sponsor"]["poolShareBps"]) // BPS if P["sponsor"]["enabled"] else 0
    monthly, quarters = [], []
    for day in range(1, P["demo"]["days"] + 1):
        to_pool, to_tr = vault.apply_yield()
        treasury += to_tr
        for s in P["events"]["shocks"]:
            if s["type"] == "vault_loss" and s["day"] == day:
                vault.loss(s["bps"])
        active = [a for a in agents if a["joined"] <= day]
        work = {}
        for a in active:
            rng = np.random.Generator(np.random.PCG64(np.random.SeedSequence(seed, spawn_key=(day, a["idx"]))))
            want = intended_flow(a["profile"], day, rng)
            value = a["shares"] * vault.price()
            dep = wd = 0
            if want > 0:
                dep = min(want, max(0, math.floor(cap - value)))
                a["shares"] += vault.deposit(dep)
            elif want < 0:
                wd = min(-want, math.floor(value))
                a["shares"] = max(0.0, a["shares"] - vault.withdraw(wd))
            work[a["idx"]] = dict(dep=dep, wd=wd, net=dep - wd)
        price = vault.price()
        complied_n = 0
        for a in active:
            w = work[a["idx"]]
            sav = a["shares"] * price
            at_cap = sav >= cap - CAP_TOL
            repaid = min(w["dep"], a["recycled"])
            counted = w["dep"] - repaid - w["wd"]
            a["recycled"] = a["recycled"] - repaid + w["wd"]
            complied = counted >= a["obj"] or (at_cap and w["wd"] == 0 and w["net"] >= 0)
            orbita = complied  # los simulados siempre entran
            failed_before = len(a["history"]) > 0 and a["history"][-1] is False
            a["streak"] = a["streak"] + 1 if complied else after_failure(a["streak"])
            a["history"].append(complied)
            a["cm"] += 1 if complied else 0
            a["om"] += 1 if orbita else 0
            a["minobj"] = a["obj"] if a["minobj"] is None else min(a["minobj"], a["obj"])
            if habit:
                a["objhist"] = (a["objhist"] + [a["obj"]])[-(stars_p["listonLookbackMonths"] + q["monthsPerQuarter"]):]
            if complied and habit:
                complied_n += 1
                if orbita:
                    a["stars"]["mesCumplido"] += stars_p["mesCumplido"]
                if a["streak"] % stars_p["racha"]["everyMonths"] == 0:
                    a["stars"]["racha"] += stars_p["racha"]["stars"]
            elif complied:
                complied_n += 1
                if "firstMonth" not in a["achievements"]:
                    a["achievements"].add("firstMonth")
                    a["stars"]["puntoPartida"] += stars_p["puntoPartida"]
                for i, c in enumerate(stars_p["constelacion"]):
                    key = ["streak3", "streak6", "streak12"][i]
                    if a["streak"] >= c["months"] and key not in a["achievements"]:
                        a["achievements"].add(key)
                        a["stars"]["constelacion"] += c["stars"]
                if failed_before and (a["last_regreso"] is None or day - a["last_regreso"] >= stars_p["regresoEveryMonths"]):
                    a["last_regreso"] = day
                    a["stars"]["regreso"] += stars_p["regreso"]
            w.update(sav=sav)
        sim_ads = 0.0
        for a in active:
            sim_ads += a["profile"][6] * DAYS_PER_MONTH * P["ads"]["realValueCentsPerView"]
        ads_to_pool = math.floor((sim_ads * P["ads"]["poolShareBps"]) / BPS)
        treasury += math.floor(sim_ads) - ads_to_pool
        if P["sponsor"]["enabled"]:
            treasury += P["sponsor"]["monthlyCents"] - sponsor
        pool_total = to_pool + ads_to_pool + sponsor + carry
        distributed = 0
        if day % q["monthsPerQuarter"] == 0:
            aspirants = []
            for a in active:
                if habit:
                    before = a["objhist"][:-q["monthsPerQuarter"]][-stars_p["listonLookbackMonths"]:]
                    base = max(before) if before else None
                else:
                    base = a["baseobj"]
                a["liston"] = (a["cm"] == q["monthsPerQuarter"] and base is not None and a["minobj"] is not None
                               and a["minobj"] * BPS >= base * (BPS + q["listonRaiseBps"]))
                if a["cm"] == q["monthsPerQuarter"] and rung_of(a["streak"]) >= 1 and work[a["idx"]]["sav"] >= P["caps"]["minBalanceForPrizeCents"]:
                    aspirants.append(a)
            asp_ids = {a["idx"] for a in aspirants}
            by_rung = [[a for a in aspirants if rung_of(a["streak"]) == i + 1] for i in range(len(q["rungs"]))]
            for g in by_rung:
                g.sort(key=lambda a: (-a["qwp"], a["joined"], a["idx"]))
            for a in aspirants:
                a["weight"] = q["rungs"][rung_of(a["streak"]) - 1]["weight"] * (q["listonWeightBps"] if a["liston"] else BPS) / BPS
            base_slots = round_half_even(len(active) * league["slotsBps"] / BPS)
            base_winners = min(base_slots, len(aspirants))
            sponsor_q = min(pool_total, sponsor * q["monthsPerQuarter"]) if q["sponsorBuysSlots"] else 0
            base_pool = pool_total - sponsor_q
            avg = base_pool / base_winners if base_winners > 0 else 0
            extra = math.floor(sponsor_q / avg) if avg > 0 else 0
            total_w = min(len(aspirants), base_winners + extra)
            extra_used = total_w - base_winners
            pool_used = 0 if base_winners == 0 else (pool_total if extra_used == extra else base_pool + math.floor(extra_used * avg))
            slots = divide_slots(total_w, [len(g) for g in by_rung])
            winners = []
            for i, g in enumerate(by_rung):
                winners += g[:slots[i]]
            wsum = 0.0
            for a in winners:
                wsum += a["weight"]
            win_ids = set()
            for a in winners:
                prize = math.floor(pool_used * a["weight"] / wsum) if wsum > 0 else 0
                a["prize_cents"] += prize
                distributed += prize
                win_ids.add(a["idx"])
            for a in active:
                if a["idx"] in win_ids:
                    a["qwp"] = 0
                    a["prizes"] += 1
                else:
                    a["qwp"] += 1
                    if habit:
                        if a["idx"] in asp_ids:
                            a["stars"]["paciencia"] += stars_p["paciencia"]
                    else:
                        a["stars"]["orbita"] += a["om"] * stars_p["orbita"]
                if a["liston"]:
                    a["stars"]["liston"] += stars_p["liston"]
                a["cm"] = 0
                a["om"] = 0
                a["minobj"] = None
                a["baseobj"] = a["obj"]
            quarters.append(dict(quarter=day // q["monthsPerQuarter"], poolCents=pool_total, aspirants=len(aspirants),
                                 baseSlots=base_slots, extraSlots=extra_used, winners=len(winners), distributedCents=distributed,
                                 divisions=[dict(rung=i + 1, aspirants=len(g), slots=slots[i]) for i, g in enumerate(by_rung)]))
        carry = pool_total - distributed
        monthly.append(dict(month=day, active=len(active), complied=complied_n, poolCents=pool_total))
    price = vault.price()
    out_agents = [dict(profile=a["profile"][1], prizeCents=a["prize_cents"], quartersWon=a["prizes"], streak=a["streak"],
                       balanceCents=math.floor(a["shares"] * price), stars=a["stars"]) for a in agents]
    return dict(seed=seed, params=P["version"], agents=out_agents, monthly=monthly, quarters=quarters,
                vault=dict(assetsCents=vault.assets, carryCents=carry, treasuryCents=treasury))


def summary(res):
    by = {}
    for a in res["agents"]:
        b = by.setdefault(a["profile"], dict(n=0, prize=0, won=0, stars=0, wonAny=0))
        b["n"] += 1
        b["prize"] += a["prizeCents"]
        b["won"] += a["quartersWon"]
        b["stars"] += sum(a["stars"].values())
        b["wonAny"] += 1 if a["quartersWon"] > 0 else 0
    print(f"{'perfil':<20}{'premio medio':>14}{'trimestres':>12}{'cobra alguna':>14}{'estrellas':>11}")
    for p, b in by.items():
        print(f"{p:<20}{b['prize'] / b['n'] / 100:>13.2f}€{b['won'] / b['n']:>12.2f}{b['wonAny'] / b['n']:>14.0%}{b['stars'] / b['n']:>11.1f}")
    for q in res["quarters"]:
        print(q["quarter"], "bolsa", q["poolCents"] / 100, "aspirantes", q["aspirants"], "plazas", q["baseSlots"], "+", q["extraSlots"], "ganan", q["winners"])


if __name__ == "__main__":
    summary(run(int(sys.argv[1]) if len(sys.argv) > 1 else 7))
