"""Runs sim_reference.py and writes the golden fixture used by the league engine tests.

Usage (from the repository root):
    python reference/make_golden.py [seed] [sponsor_eur_month]

Writes packages/league-engine/test/fixtures/golden_s<seed>_p<sponsor>.json with
per-agent results (amounts converted to cents) and the monthly table.
Requires numpy and pandas (see reference/README.md).
"""
import json
import pathlib
import subprocess
import sys
import tempfile

import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parent.parent
seed = int(sys.argv[1]) if len(sys.argv) > 1 else 7
sponsor = int(sys.argv[2]) if len(sys.argv) > 2 else 0

with tempfile.TemporaryDirectory() as tmp:
    subprocess.run([sys.executable, str(ROOT / "reference" / "sim_reference.py"), str(seed), str(sponsor)],
                   cwd=tmp, check=True, capture_output=True)
    agents = pd.read_csv(pathlib.Path(tmp) / f"agentes_s{seed}_p{sponsor}.csv")
    monthly = pd.read_csv(pathlib.Path(tmp) / f"mensual_s{seed}_p{sponsor}.csv")

EMBLEM_KEYS = {"asp": "aspirant", "con": "constancy", "mej": "improvement",
               "rac": "streak", "reto": "challenge", "logros": "achievements"}
fixture = {
    "seed": seed,
    "sponsorEurMonth": sponsor,
    "source": "reference/sim_reference.py",
    "agents": [
        {
            "profile": row.perfil,
            "prizeCents": round(row.premios * 100, 6),
            "balanceCents": round(row.saldo_n0 * 100, 6),
            "monthsWon": int(row.meses_premiado),
            "monthsTier1": int(row.meses_nivel1),
            "emblems": {name: round(float(getattr(row, f"emb_{key}")), 9) for key, name in EMBLEM_KEYS.items()},
        }
        for row in agents.itertuples(index=False)
    ],
    "monthly": [
        {
            "month": int(row.mes),
            "active": int(row.activos),
            "complied": int(row.cumplen),
            "winners": int(row.premiados),
            "poolCents": round(row.bolsa * 100, 4),
        }
        for row in monthly.itertuples(index=False)
    ],
}
out = ROOT / "packages" / "league-engine" / "test" / "fixtures" / f"golden_s{seed}_p{sponsor}.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(fixture, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"Wrote {out.relative_to(ROOT)} ({len(fixture['agents'])} agents)")
