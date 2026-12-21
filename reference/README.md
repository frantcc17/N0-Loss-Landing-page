# reference

`sim_reference.py` is the reference simulation of the league (SPEC.md, "Cómo usar este documento", step 3).
The league engine in `packages/league-engine` reproduces it in its golden test (`test/golden.test.ts`).

## How the engine matches it

- The engine's random generator (`packages/league-engine/src/rng.ts`) is bit-compatible with NumPy's
  `default_rng` (SeedSequence + PCG64), and `closeMonth` draws in the same order as the script.
- The golden test runs with the differences listed in the script header: no scripted loss on day 22,
  no sponsor, and a 30-unit completion window instead of 24 hours.
- Amounts are integer cents in the engine and unrounded euros in the script, so the test compares
  per-profile means within one cent (emblems within 0.2, one cent at 0.05 € per emblem). Months won,
  tier-1 months and every rank-independent emblem match exactly per participant.

## Regenerating the golden fixture

Needs Python 3.12 with numpy and pandas. With [uv](https://docs.astral.sh/uv/), from the repository root:

```
uv run --no-project --python 3.12 --with numpy==2.1.3 --with pandas==2.2.3 python reference/make_golden.py 7 0
```

This writes `packages/league-engine/test/fixtures/golden_s7_p0.json`.

## Quarterly model (params v3)

`sim_reference_v3.py` is the reference of the quarterly model (SPEC.md, "Modelo trimestral"): the whole
30-day challenge with `config/params.v3.json`, 1,000 simulated participants, the sponsor and the day-22
loss. Unlike v1 it works in integer cents and draws each simulated participant's month from its own
stream (`SeedSequence(seed, spawn_key=(day, index))`), as `closeMonth` does in the demo, so the engine
matches it to the cent (`test/golden-v3.test.ts`).

```
python3 reference/sim_reference_v3.py 7     # summary by profile and quarter
python3 reference/make_golden_v3.py 7       # writes packages/league-engine/test/fixtures/golden_v3_s7.json
```
