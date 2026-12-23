"""Escribe el fixture del test dorado con params v4 (estrellas de hábito, vídeos sin bolsa).

Uso: python3 reference/make_golden_v4.py <semilla>
Salida: packages/league-engine/test/fixtures/golden_v4_s<semilla>.json
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sim_reference_v3 as ref  # noqa: E402

ref.use_params("v4")
seed = int(sys.argv[1]) if len(sys.argv) > 1 else 7
out = ref.ROOT / "packages" / "league-engine" / "test" / "fixtures" / f"golden_v4_s{seed}.json"
out.write_text(json.dumps(ref.run(seed), ensure_ascii=False, separators=(",", ":")) + "\n")
print(out.relative_to(ref.ROOT))
