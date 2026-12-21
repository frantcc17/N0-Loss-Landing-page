"""Escribe el fixture del test dorado del modelo trimestral (params v3).

Uso: python3 reference/make_golden_v3.py <semilla>
Salida: packages/league-engine/test/fixtures/golden_v3_s<semilla>.json
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from sim_reference_v3 import ROOT, run  # noqa: E402

seed = int(sys.argv[1]) if len(sys.argv) > 1 else 7
out = ROOT / "packages" / "league-engine" / "test" / "fixtures" / f"golden_v3_s{seed}.json"
out.write_text(json.dumps(run(seed), ensure_ascii=False, separators=(",", ":")) + "\n")
print(out.relative_to(ROOT))
