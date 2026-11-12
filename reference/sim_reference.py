"""REFERENCIA PARA LOS TESTS DORADOS DEL MOTOR DE LIGA (N0Loss, 12/11/2026)
Uso: python3 sim_reference.py <semilla> <patrocinio_eur_mes>
Diferencias con SPEC.md que los tests dorados deben fijar en el motor TS:
- Sin pérdida guionizada del día 22 (desactivarla en el test).
- Patrocinio por argumento (0 en el test dorado).
- La hora de cumplimiento se genera en días del mes (0-5 temprano, 5-30 tarde); en la demo son horas. Solo afecta al orden de desempate.
- Importes en euros con decimales; el motor TS usa céntimos enteros (tolerancia de 1 céntimo).
"""
import json, sys
import numpy as np
import pandas as pd

SEED = int(sys.argv[1]) if len(sys.argv) > 1 else 7
SPONSOR = float(sys.argv[2]) if len(sys.argv) > 2 else 0.0   # € al mes que aporta el patrocinador
rng = np.random.default_rng(SEED)

# ---------- Parámetros cerrados ----------
MONTHS = 24
Y_ANUAL = 0.045
INVESTED = 0.90                    # 10% de colchón sin invertir
SPLIT_USER, SPLIT_POOL, SPLIT_N0 = 0.60, 0.30, 0.10
AD_EUR = 0.01                      # € por anuncio visto (eCPM ~10 $)
AD_POOL = 0.90                     # 90% a la bolsa
SPONSOR_POOL = 0.85
CAP = 1000.0                       # tope por persona, fase 1
MIN_BAL_PRIZE = 50.0
CUT = 0.20                         # 20% de la liga cobra
TIERS = [(0.01, 5), (0.05, 3), (0.10, 2), (0.20, 1)]   # (hasta percentil, peso)
EMB_PER_WINNER = 20
EMB_SPLIT = dict(asp=0.40, con=0.35, mej=0.15, rac=0.10)
EMB_CAP = 0.40 * EMB_PER_WINNER    # 8 por persona y categoría
DOUBLE_MONTHS = {3, 12, 21}        # emblemas dobles
RETO_EMB = 10                      # reto de calendario
LOGROS = dict(primer_mes=5, racha3=5, racha6=10, racha12=20, mejora_max=5, nivel1=10)
EMB_VALUE = 0.05                   # € por emblema en el catálogo (supuesto del modelo de emblemas)
FUND_Y = 0.045                     # fondo comparable, 100% invertido, sin comisiones

# ---------- Perfiles ----------
PROFILES = [
    # nombre, peso, objetivo, depósito inicial, mes de entrada, anuncios/día, prob. de ahorrar temprano
    ("Constante", 0.30, 50, 100, 1, 1.0, 0.7),
    ("Mejorador", 0.10, 40, 100, 1, 1.0, 0.6),
    ("Irregular", 0.25, 50, 100, 1, 0.6, 0.3),
    ("Frágil", 0.15, 30, 50, 1, 0.6, 0.3),
    ("A tope", 0.10, 30, 1000, 1, 0.3, 0.5),
    ("Llega en el mes 13", 0.10, 50, 100, 13, 1.0, 0.7),
]
N = 1000
names, objs, init, entry, ads, early = [], [], [], [], [], []
for p, w, o, i0, e, a, er in PROFILES:
    k = int(round(N * w))
    names += [p] * k; objs += [o] * k; init += [i0] * k; entry += [e] * k; ads += [a] * k; early += [er] * k
names = np.array(names); obj = np.array(objs, float); init = np.array(init, float)
entry = np.array(entry); ads = np.array(ads); early = np.array(early)
n = len(names)

def intended_flow(i, m, base_obj):
    """Movimiento neto que la persona quiere hacer este mes (antes del tope)."""
    p = names[i]
    if m == entry[i]:
        return init[i]
    if p in ("Constante", "Llega en el mes 13"):
        return base_obj if rng.random() > 0.03 else base_obj * 0.5
    if p == "Mejorador":
        step = 1 + 0.10 * ((m - 1) // 3)             # sube un 10% cada trimestre
        return base_obj * step * rng.uniform(1.0, 1.15)
    if p == "Irregular":
        r = rng.random()
        return base_obj if r < 0.70 else (base_obj * 0.5 if r < 0.90 else 0.0)
    if p == "Frágil":
        if rng.random() < 1 / 8:
            return -120.0
        return base_obj if rng.random() < 0.80 else base_obj * 0.5
    if p == "A tope":
        return base_obj
    return 0.0

# ---------- Estado ----------
bal = np.zeros(n)                  # saldo N0Loss (principal + 60% del rendimiento)
fund = np.zeros(n)                 # mismo flujo en un fondo al 4,5%
hist = [[] for _ in range(n)]      # ahorro neto por mes
racha = np.zeros(n, int)
cash_prize = np.zeros(n); emb = np.zeros(n)
emb_src = {k: np.zeros(n) for k in ["asp", "con", "mej", "rac", "reto", "logros"]}
got = {k: np.zeros(n, bool) for k in LOGROS}
flows = np.zeros((n, MONTHS))      # aportaciones (+) / retiradas (-) del usuario
won_months = np.zeros(n, int); tier1 = np.zeros(n, int)
monthly = []

for m in range(1, MONTHS + 1):
    active = entry <= m
    # 1. Rendimiento del mes sobre el saldo al inicio
    gross = bal * INVESTED * Y_ANUAL / 12
    bal += gross * SPLIT_USER
    pool_yield = gross.sum() * SPLIT_POOL
    n0_yield = gross.sum() * SPLIT_N0
    fund += fund * FUND_Y / 12
    # 2. Movimientos del mes
    net = np.zeros(n)
    for i in np.where(active)[0]:
        want = intended_flow(i, m, obj[i])
        if want > 0:
            want = min(want, max(0.0, CAP - bal[i]))
        else:
            want = max(want, -bal[i])
        net[i] = want
        bal[i] += want; fund[i] += want; flows[i, m - 1] = want
    # 3. Puntuación
    at_cap = bal >= CAP - 1e-6
    cumple = active & ((net >= obj - 1e-9) | (at_cap & (net >= 0)))
    const_pts = np.where(net > 0, 50 * np.minimum(net / obj, 1), 0.0)
    const_pts = np.where(at_cap & (net >= 0), 50.0, const_pts)
    mej_pts = np.zeros(n); ratio = np.zeros(n)
    for i in np.where(active)[0]:
        prev = hist[i][-3:]
        ref = np.mean(prev) if prev and np.mean(prev) > 0 else obj[i]
        r = 1.0 if (at_cap[i] and net[i] >= 0 and m != entry[i]) else net[i] / ref
        ratio[i] = r
        mej_pts[i] = 30 * np.clip((r - 0.5) / 1.0, 0, 1)
        hist[i].append(net[i])
    racha = np.where(cumple, racha + 1, 0)
    rac_pts = 20 * np.minimum(racha, 12) / 12
    score = np.where(active, const_pts + mej_pts + rac_pts, 0)
    # 4. Bolsa del mes
    ads_month = (ads * 30 * AD_EUR * active).sum()
    pool_ads = ads_month * AD_POOL
    pool = pool_yield + pool_ads + SPONSOR * SPONSOR_POOL
    n0_rev = n0_yield + ads_month * (1 - AD_POOL) + SPONSOR * (1 - SPONSOR_POOL)
    # 5. Ranking: elegibles = cumplen y saldo >= 50
    elig = np.where(cumple & (bal >= MIN_BAL_PRIZE))[0]
    hour = np.where(rng.random(n) < early, rng.uniform(0, 5, n), rng.uniform(5, 30, n))  # día del mes en que cumple
    order = elig[np.lexsort((hour[elig], -score[elig]))]
    n_active = active.sum()
    slots = int(round(n_active * CUT))
    winners = order[:slots]
    weights = np.zeros(len(winners))
    for k, w_i in enumerate(winners):
        pct = (k + 1) / n_active
        for lim, wt in TIERS:
            if pct <= lim + 1e-12:
                weights[k] = wt; break
    if len(winners):
        prize = pool * weights / weights.sum()
        cash_prize[winners] += prize
        won_months[winners] += 1
        t1 = winners[weights == 5]; tier1[t1] += 1
    # 6. Emblemas para quien cumple sin cobrar
    mult = 2 if m in DOUBLE_MONTHS else 1
    E = len(winners) * EMB_PER_WINNER * mult
    cap = EMB_CAP * mult
    nonwin = order[slots:]                         # elegibles que no cobran
    zone = nonwin[:min(len(winners), len(nonwin))]
    if len(zone):
        z = len(zone); lin = np.arange(z, 0, -1, dtype=float)
        a = E * EMB_SPLIT["asp"] * lin / lin.sum()
        emb_src["asp"][zone] += a
    def spread(group, budget, key):
        if len(group) == 0: return
        per = min(budget / len(group), cap)
        emb_src[key][group] += per
    nonwin_all = np.where(cumple & ~np.isin(np.arange(n), winners))[0]
    spread(nonwin_all, E * EMB_SPLIT["con"], "con")
    spread(nonwin_all[ratio[nonwin_all] >= 1.1], E * EMB_SPLIT["mej"], "mej")
    spread(nonwin_all[racha[nonwin_all] >= 3], E * EMB_SPLIT["rac"], "rac")
    # 7. Reto de calendario: cumplir sin retirar
    reto = cumple & (net >= 0)
    emb_src["reto"][reto] += RETO_EMB
    # 8. Logros (una vez)
    def logro(cond, k):
        new = cond & ~got[k]; got[k] |= new; emb_src["logros"][new] += LOGROS[k]
    logro(cumple, "primer_mes"); logro(racha >= 3, "racha3"); logro(racha >= 6, "racha6")
    logro(racha >= 12, "racha12"); logro(active & (mej_pts >= 30 - 1e-9) & (m != entry), "mejora_max")
    t1mask = np.zeros(n, bool)
    if len(winners): t1mask[winners[weights == 5]] = True
    logro(t1mask, "nivel1")
    monthly.append(dict(mes=m, activos=int(n_active), cumplen=int(cumple.sum()), premiados=len(winners),
                        bolsa=round(pool, 2), bolsa_rendimiento=round(pool_yield, 2), bolsa_anuncios=round(pool_ads, 2),
                        bolsa_patrocinio=round(SPONSOR * SPONSOR_POOL, 2), ingreso_n0loss=round(n0_rev, 2),
                        saldo_total=round(bal.sum(), 2), premio_max=round(float(prize.max()) if len(winners) else 0, 2),
                        premio_min=round(float(prize.min()) if len(winners) else 0, 2),
                        emblemas_emitidos=round(E + reto.sum() * RETO_EMB, 0)))

emb_total = sum(emb_src.values())

def irr_annual(cf_monthly, final_value):
    """TIR anual: flujos del usuario (aportación negativa) + valor final positivo."""
    # el movimiento del mes m ocurre al final del mes m (tras el rendimiento de ese mes)
    cfs = np.concatenate([[0.0], -cf_monthly]); cfs[-1] += final_value
    if np.allclose(cf_monthly, 0): return np.nan
    lo, hi = -0.5, 0.5
    def npv(r): return sum(c / (1 + r) ** t for t, c in enumerate(cfs))
    f_lo, f_hi = npv(lo), npv(hi)
    if f_lo * f_hi > 0: return np.nan
    for _ in range(200):
        mid = (lo + hi) / 2; f = npv(mid)
        if f_lo * f < 0: hi = mid
        else: lo, f_lo = mid, f
    return (1 + mid) ** 12 - 1

rows = []
for i in range(n):
    dep = flows[i]
    nl_cash = bal[i] + cash_prize[i]
    nl_all = nl_cash + emb_total[i] * EMB_VALUE
    rows.append(dict(perfil=names[i], aportado_neto=dep.sum(), saldo_n0=bal[i], premios=cash_prize[i],
                     emblemas=emb_total[i], emb_eur=emb_total[i] * EMB_VALUE,
                     meses_premiado=won_months[i], meses_nivel1=tier1[i], fondo=fund[i],
                     ganancia_n0_dinero=nl_cash - dep.sum(), ganancia_n0_total=nl_all - dep.sum(),
                     ganancia_fondo=fund[i] - dep.sum(),
                     tir_n0_dinero=irr_annual(dep, nl_cash), tir_n0_total=irr_annual(dep, nl_all),
                     tir_fondo=irr_annual(dep, fund[i]),
                     **{f"emb_{k}": v[i] for k, v in emb_src.items()}))
df = pd.DataFrame(rows)
df.to_csv(f"./agentes_s{SEED}_p{int(SPONSOR)}.csv", index=False)
pd.DataFrame(monthly).to_csv(f"./mensual_s{SEED}_p{int(SPONSOR)}.csv", index=False)

order_p = [p[0] for p in PROFILES]
summ = df.groupby("perfil").agg(
    personas=("perfil", "size"), aportado=("aportado_neto", "median"), saldo=("saldo_n0", "median"),
    premios_med=("premios", "median"), premios_p90=("premios", lambda s: s.quantile(.9)),
    premios_media=("premios", "mean"), cobra_alguna=("meses_premiado", lambda s: (s > 0).mean()),
    meses_premiado=("meses_premiado", "mean"),
    emblemas=("emblemas", "median"), emb_eur=("emb_eur", "median"),
    gan_n0_dinero=("ganancia_n0_dinero", "median"), gan_n0_total=("ganancia_n0_total", "median"),
    gan_fondo=("ganancia_fondo", "median"),
    tir_n0_dinero=("tir_n0_dinero", "median"), tir_n0_total=("tir_n0_total", "median"), tir_fondo=("tir_fondo", "median"),
).reindex(order_p)
pd.set_option("display.width", 250); pd.set_option("display.max_columns", 30)
print(summ.round(3).to_string())
mdf = pd.DataFrame(monthly)
print("\nBolsa total 24m:", round(mdf.bolsa.sum(), 2), "| ingreso N0Loss 24m:", round(mdf.ingreso_n0loss.sum(), 2),
      "| premios repartidos:", round(df.premios.sum(), 2))
print(mdf[["mes", "activos", "cumplen", "premiados", "bolsa", "premio_max", "premio_min", "ingreso_n0loss"]].iloc[[0, 5, 11, 12, 17, 23]].to_string(index=False))
summ.to_csv(f"./resumen_s{SEED}_p{int(SPONSOR)}.csv")
