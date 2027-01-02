# N0Loss — Especificación de construcción de la demo para Claude Code

Nov 12, 2026 · @fran

Este documento basta para construir la demo de N0Loss con Claude Code: una simulación de 30 meses de ahorro en 30 días, con liga, eventos, métricas, grupo de control y dos contratos mínimos en Stellar testnet. Recoge los parámetros cerrados el 12 de noviembre de 2026 y el cambio de modelo del 21 de diciembre de 2026 (premio trimestral por escalera de rachas, params v3); si algo aquí contradice otro documento, manda este.

## Cómo usar este documento en Claude Code

1. Exporta este documento a Markdown y guárdalo en la raíz del repositorio como `SPEC.md`.
2. Copia el bloque siguiente como `CLAUDE.md` en la raíz. Claude Code lo lee en cada sesión.
3. Pon el archivo de referencia de la simulación en `reference/sim_reference.py`. El motor de liga en TypeScript debe reproducir sus resultados.
4. Trabaja por fases (sección de fases): una orden por fase, y no se pasa a la siguiente sin cumplir sus criterios de aceptación.

```markdown
# CLAUDE.md — N0Loss demo

- La especificación completa está en SPEC.md. Si algo no está ahí, pregunta antes de inventarlo.
- Idioma de la interfaz: español de España. Código, nombres y comentarios en inglés.
- TypeScript estricto en todo el código de Node. Rust con soroban-sdk en contracts/.
- Todo número de la liga sale de packages/league-engine y de config/params.v1.json. Nunca escribas un parámetro a mano en otro sitio.
- El motor de liga es puro y determinista: mismas entradas y misma semilla dan el mismo resultado.
- Importes como enteros en céntimos de nEUR (1 nEUR = 100) fuera de la cadena; en la cadena, 7 decimales.
- Cada cambio lleva tests. No se da por terminada una tarea con tests en rojo.
- No hay dinero real: nada de rampas, KYC ni mainnet en este repositorio.
- Antes de tocar contratos, lee la sección de contratos de SPEC.md entera.
```

## Alcance

| Dentro | Fuera, para la hoja de ruta de mainnet |
| --- | --- |
| Web de la demo con acceso por email | Wallets con passkey y relayer de comisiones |
| Nómina, objetivo, ahorro, retirada, imprevistos y eventos | Router de estrategias y adaptador de DeFindex |
| Motor de liga, cohortes y participantes simulados | Governance con multifirma y timelock |
| Emblemas, logros y reto de calendario | SponsorVault y patrocinadores reales |
| Anuncios y patrocinador simulados | Modo pérdida con cola de retiradas en la cadena |
| Grupo de control, eventos de métricas, encuestas y panel | EURC, KYC, rampas y mainnet |
| Invitaciones válidas (ya existen en la web) | Auditoría externa |
| Contratos DemoVault y LeaguePool en testnet, con cuentas custodiadas por el backend |  |
| Página pública para recalcular cada reparto |  |

## Stack y estructura del repositorio

Se amplía el repositorio actual de la landing (Express y Postgres en Vercel) en un monorepo con pnpm. La web de la demo puede vivir dentro del frontend actual o como app aparte; lo que no cambia es que toda la lógica de liga está en un paquete puro.

```text
/
├─ SPEC.md, CLAUDE.md
├─ config/
│  └─ params.v1.json          # parámetros versionados (sección de parámetros)
├─ reference/
│  └─ sim_reference.py        # simulación de referencia en Python
├─ packages/
│  ├─ league-engine/           # TypeScript puro: puntos, ranking, premios, emblemas, simulados
│  ├─ merkle/                  # construcción del árbol y pruebas, compatible con el contrato
│  └─ stellar-client/          # cuentas custodiadas, llamadas a DemoVault y LeaguePool
├─ apps/
│  ├─ api/                     # Express (existente): endpoints de la demo y del panel
│  ├─ web/                     # web de la demo (PWA, móvil primero)
│  └─ keeper/                  # cierre nocturno, ejecutado por cron
├─ contracts/                  # workspace de Rust
│  ├─ demo_vault/
│  └─ league_pool/
└─ db/migrations/              # SQL
```

| Pieza | Elección |
| --- | --- |
| Lenguaje | TypeScript estricto en Node 20 o superior |
| Base de datos | Postgres, con migraciones SQL versionadas |
| Aleatoriedad del motor | Generador con semilla, por ejemplo `seedrandom`; la semilla de cada cohorte se guarda |
| Tests | Vitest en TypeScript; `cargo test` con el entorno de pruebas de soroban-sdk en contratos |
| Stellar | `@stellar/stellar-sdk` en Node; Stellar CLI para compilar y desplegar |
| Contratos | Rust con soroban-sdk y la librería de OpenZeppelin para Stellar |
| Cron | Vercel Cron o un worker aparte. Ojo: Vercel Cron va en UTC y hay que convertir las 00:00 de Madrid según horario de invierno o verano |
| Métricas | Tabla propia de eventos en Postgres; sin terceros, para simplificar la protección de datos |

## Parámetros versionados

Un solo archivo, `config/params.v1.json`. Cada cohorte guarda la versión con la que arrancó y la usa hasta el final. Importes en céntimos de nEUR; porcentajes en puntos básicos (10.000 = 100%). Los valores son los cerrados el 12 de noviembre; los del bloque `antiAttack` vienen desactivados y sirven para probar los arreglos de la auditoría entre cohortes.

```json
{
  "version": "v1",
  "demo": {
    "days": 30,
    "firstSimulatedMonth": 1,
    "timezone": "Europe/Madrid",
    "closeHourLocal": 0,
    "payrollCents": 10000,
    "sessionExpiryDays": 30,
    "participantsPerLeague": 1000,
    "cohortCadence": "daily",
    "controlShareBps": 5000
  },
  "yield": {
    "annualBps": 450,
    "investedBps": 9000,
    "splitUserBps": 6000,
    "splitPoolBps": 3000,
    "splitTreasuryBps": 1000,
    "minUserBps": 6000
  },
  "caps": {
    "perAccountCents": 100000,
    "vaultTotalCents": 75000000,
    "minObjectiveCents": 3000,
    "minBalanceForPrizeCents": 5000
  },
  "ads": {
    "maxPerDay": 3,
    "poolCentsPerDemoAd": 27,
    "realValueCentsPerView": 1,
    "poolShareBps": 9000
  },
  "sponsor": {
    "enabled": true,
    "name": "Patrocinador de prueba",
    "monthlyCents": 50000,
    "poolShareBps": 8500
  },
  "score": {
    "constancyMax": 50,
    "improvementMax": 30,
    "streakMax": 20,
    "streakCapMonths": 12,
    "improvementLookbackMonths": 3,
    "improvementZeroRatio": 0.5,
    "improvementFullRatio": 1.5
  },
  "prizes": {
    "cutBps": 2000,
    "tiers": [
      { "upToBps": 100, "weight": 5 },
      { "upToBps": 500, "weight": 3 },
      { "upToBps": 1000, "weight": 2 },
      { "upToBps": 2000, "weight": 1 }
    ],
    "tieBreak": "earliest_completion",
    "claimWindowDays": 7
  },
  "emblems": {
    "perWinner": 20,
    "split": { "aspirant": 0.40, "constancy": 0.35, "improvement": 0.15, "streak": 0.10 },
    "capPerPersonCategoryShare": 0.40,
    "improvementMinRatio": 1.1,
    "streakMinMonths": 3,
    "doubleDays": [3, 12, 21],
    "calendarChallenge": 10,
    "achievements": {
      "firstMonth": 5, "streak3": 5, "streak6": 10, "streak12": 20,
      "firstMaxImprovement": 5, "firstTier1": 10
    }
  },
  "events": {
    "shocks": [
      { "day": 8, "type": "expense", "cents": -6000, "label": "Avería del coche" },
      { "day": 15, "type": "bonus", "cents": 10000, "label": "Paga extra" },
      { "day": 22, "type": "vault_loss", "bps": 500, "label": "La estrategia pierde un 5%" }
    ],
    "calendar": ["Cuesta de enero", "Rebajas", "Colchón de un mes", "Declaración de la renta", "Bodas y comuniones", "Verano", "Rebajas de verano", "Vacaciones", "Vuelta al cole", "Día Mundial del Ahorro", "Black Friday", "Navidad"]
  },
  "antiAttack": {
    "tieBreakEqualSplit": false,
    "objectiveFloorOfAvgBps": 0,
    "improvementVsHighWater": false
  }
}
```

`tieBreak` admite `earliest_completion` (lo decidido) o `equal_split`. `objectiveFloorOfAvgBps` a 5000 impide fijar un objetivo por debajo del 50% de tu ahorro medio de 3 meses. `improvementVsHighWater` a `true` mide la mejora contra tu mejor media y solo cuenta el ahorro que supera tu saldo máximo anterior.

**params v2** (`config/params.v2.json`) es v1 con la versión `v2` y los cambios de este bloque, que se mezclan campo a campo sobre v1: reparto a partes iguales en los empates, racha flexible, mejora por hábito, emblemas de regreso, la cadena del tope y el experimento en `antiAttack`. Las cohortes nuevas usan v2; las que empezaron con v1 terminan con v1, y v1 sigue siendo la base del test contra `reference/sim_reference.py`.

```json
{
  "prizes": { "tieBreak": "equal_split" },
  "score": { "streakGracePerQuarter": 1, "habitImprovement": true },
  "emblems": { "comeback": 5 },
  "founderPot": { "requiredActiveDays": 7 },
  "antiAttack": {
    "tieBreakEqualSplit": false,
    "objectiveFloorOfAvgBps": 5000,
    "improvementVsHighWater": true,
    "assignment": "alternate_by_cohort",
    "experiment": ["objectiveFloorOfAvgBps"]
  },
  "chain": {
    "enabled": true,
    "size": 12,
    "months": 12,
    "minMonths": 2,
    "sponsorShare": "per_capita",
    "unchosenTurn": "latest_free",
    "achievements": { "chainTurn": 10, "chainComplete": 20 },
    "floor": "league_complier_average"
  }
}
```

Con `assignment` a `alternate_by_cohort`, los arreglos que lista `experiment` se aplican solo a las cohortes pares; las impares los llevan desactivados, como en v1. Los demás valores de `antiAttack` valen para todas las cohortes: en v2, la mejora contra tu máximo (`improvementVsHighWater`) está activa siempre, porque sin ella, con la racha flexible, fallar a propósito un día de cada cuatro cobraba seis veces más que cumplir siempre. El reparto a partes iguales en los empates tampoco forma parte del experimento: va en `prizes.tieBreak` y se aplica a todas las cohortes v2.

**params v3** (`config/params.v3.json`, 21 de diciembre de 2026) es un archivo completo, no una mezcla sobre v1: cambia el modelo de la liga (`"model": "quarterly"`) y deja de usar los bloques `score`, `prizes` (salvo el plazo para reclamar), `emblems`, `antiAttack` y `chain`. Las cohortes nuevas usan v3; las que empezaron con v1 o v2 terminan con su versión. Las reglas están en la sección «Modelo trimestral (params v3)».

```json
{
  "version": "v3",
  "model": "quarterly",
  "demo": {
    "days": 30,
    "firstSimulatedMonth": 1,
    "timezone": "Europe/Madrid",
    "closeHourLocal": 0,
    "payrollCents": 10000,
    "sessionExpiryDays": 30,
    "participantsPerLeague": 1000,
    "cohortCadence": "daily",
    "controlShareBps": 0
  },
  "yield": {
    "annualBps": 300,
    "investedBps": 9000,
    "splitUserBps": 6000,
    "splitPoolBps": 3000,
    "splitTreasuryBps": 1000,
    "minUserBps": 6000
  },
  "caps": {
    "perAccountCents": 100000,
    "vaultTotalCents": 75000000,
    "minObjectiveCents": 3000,
    "minBalanceForPrizeCents": 5000
  },
  "ads": {
    "maxPerDay": 3,
    "poolCentsPerDemoAd": 27,
    "realValueCentsPerView": 1,
    "poolShareBps": 9000
  },
  "founderPot": {
    "requiredActiveDays": 7
  },
  "sponsor": {
    "enabled": true,
    "name": "Patrocinador de prueba",
    "monthlyCents": 15000,
    "poolShareBps": 8500
  },
  "prizes": {
    "claimWindowDays": 7
  },
  "quarterly": {
    "monthsPerQuarter": 3,
    "league": "inicial",
    "rungs": [
      { "fromMonths": 3, "weight": 1 },
      { "fromMonths": 6, "weight": 2 },
      { "fromMonths": 9, "weight": 4 },
      { "fromMonths": 12, "weight": 8 }
    ],
    "listonRaiseBps": 1000,
    "listonWeightBps": 12500,
    "weeklyMinBps": 2500,
    "sponsorBuysSlots": true
  },
  "leagues": [
    { "id": "inicial", "name": "Liga inicial", "fromCents": 0, "upToCents": 100000, "slotsBps": 3000 },
    { "id": "liga1", "name": "Liga 1", "fromCents": 100000, "upToCents": 300000, "slotsBps": 1500 },
    { "id": "liga2", "name": "Liga 2", "fromCents": 300000, "upToCents": 600000, "slotsBps": 1000 }
  ],
  "stars": {
    "orbita": 1,
    "puntoPartida": 5,
    "constelacion": [
      { "months": 3, "stars": 5 },
      { "months": 6, "stars": 10 },
      { "months": 12, "stars": 20 }
    ],
    "liston": 5,
    "regreso": 5,
    "regresoEveryMonths": 12,
    "fundador": 10
  },
  "events": {
    "shocks": [
      { "day": 8, "type": "expense", "cents": -6000, "label": "Avería del coche" },
      { "day": 15, "type": "bonus", "cents": 10000, "label": "Paga extra" },
      { "day": 22, "type": "vault_loss", "bps": 500, "label": "La estrategia pierde un 5%" }
    ],
    "calendar": ["Cuesta de enero", "Rebajas", "Colchón de un mes", "Declaración de la renta", "Bodas y comuniones", "Verano", "Rebajas de verano", "Vacaciones", "Vuelta al cole", "Día Mundial del Ahorro", "Black Friday", "Navidad"]
  }
}
```

**params v4** (`config/params.v4.json`, 23 de diciembre de 2026) es v3 con cinco cambios y nada más: las estrellas pasan a ser cuatro que premian el hábito (`stars.scheme = "habit"`), llegan las insignias (`badges`), en los empates de un escalón las personas reales van antes que los participantes simulados (`quarterly.realFirstOnTies`), los vídeos dejan de sumar a la bolsa (`ads.poolCentsPerDemoAd` y `ads.poolShareBps` a 0) y quien empieza antes del 1 de enero de 2027 reserva plaza en la cohorte de ese día (`demo.scheduledStart`). Además, el reto dura 21 días en lugar de 30 (`demo.days`), con los eventos en los días 7, 12 y 18 (ver «Reto de 21 días»). Las cohortes nuevas usan v4; las de v1, v2 y v3 terminan con su versión. Las reglas están en «Estrellas e insignias (params v4)» y «Cohorte de enero (params v4)».

```json
{
  "version": "v4",
  "model": "quarterly",
  "demo": {
    "days": 21,
    "firstSimulatedMonth": 1,
    "timezone": "Europe/Madrid",
    "closeHourLocal": 0,
    "payrollCents": 10000,
    "sessionExpiryDays": 30,
    "participantsPerLeague": 1000,
    "cohortCadence": "daily",
    "controlShareBps": 0,
    "scheduledStart": "2027-01-01"
  },
  "yield": {
    "annualBps": 300,
    "investedBps": 9000,
    "splitUserBps": 6000,
    "splitPoolBps": 3000,
    "splitTreasuryBps": 1000,
    "minUserBps": 6000
  },
  "caps": {
    "perAccountCents": 100000,
    "vaultTotalCents": 75000000,
    "minObjectiveCents": 3000,
    "minBalanceForPrizeCents": 5000
  },
  "ads": {
    "maxPerDay": 3,
    "poolCentsPerDemoAd": 0,
    "realValueCentsPerView": 1,
    "poolShareBps": 0
  },
  "founderPot": {
    "requiredActiveDays": 7
  },
  "sponsor": {
    "enabled": true,
    "name": "Patrocinador de prueba",
    "monthlyCents": 15000,
    "poolShareBps": 8500
  },
  "prizes": {
    "claimWindowDays": 7
  },
  "quarterly": {
    "monthsPerQuarter": 3,
    "league": "inicial",
    "rungs": [
      {
        "fromMonths": 3,
        "weight": 1
      },
      {
        "fromMonths": 6,
        "weight": 2
      },
      {
        "fromMonths": 9,
        "weight": 4
      },
      {
        "fromMonths": 12,
        "weight": 8
      }
    ],
    "listonRaiseBps": 1000,
    "listonWeightBps": 12500,
    "weeklyMinBps": 2500,
    "sponsorBuysSlots": true,
    "realFirstOnTies": true
  },
  "leagues": [
    {
      "id": "inicial",
      "name": "Liga inicial",
      "fromCents": 0,
      "upToCents": 100000,
      "slotsBps": 3000
    },
    {
      "id": "liga1",
      "name": "Liga 1",
      "fromCents": 100000,
      "upToCents": 300000,
      "slotsBps": 1500
    },
    {
      "id": "liga2",
      "name": "Liga 2",
      "fromCents": 300000,
      "upToCents": 600000,
      "slotsBps": 1000
    }
  ],
  "stars": {
    "scheme": "habit",
    "mesCumplido": 1,
    "racha": {
      "everyMonths": 3,
      "stars": 2
    },
    "paciencia": 3,
    "liston": 3,
    "listonLookbackMonths": 12
  },
  "events": {
    "shocks": [
      {
        "day": 7,
        "type": "expense",
        "cents": -6000,
        "label": "Avería del coche"
      },
      {
        "day": 12,
        "type": "bonus",
        "cents": 10000,
        "label": "Paga extra"
      },
      {
        "day": 18,
        "type": "vault_loss",
        "bps": 500,
        "label": "La estrategia pierde un 5%"
      }
    ],
    "calendar": [
      "Cuesta de enero",
      "Rebajas",
      "Colchón de un mes",
      "Declaración de la renta",
      "Bodas y comuniones",
      "Verano",
      "Rebajas de verano",
      "Vacaciones",
      "Vuelta al cole",
      "Día Mundial del Ahorro",
      "Black Friday",
      "Navidad"
    ]
  },
  "badges": {
    "embajadorMonths": 3
  }
}
```

Respecto a v2 cambian también dos valores del mundo de la demo: el rendimiento supuesto baja al 3% anual (`yield.annualBps`), el del modelo económico, y el patrocinador de prueba aporta 150 nEUR al mes en lugar de 500 (`sponsor.monthlyCents`). Con 500 nEUR, el patrocinador compraba tantas plazas extra que cobraban casi todos los aspirantes y el reto no enseñaba la rotación. En las primeras semanas del reto el premio medio es tan pequeño que las plazas extra aún pueden llegar a todos los aspirantes: la web lo dice (FAQ, Ligas y reglas).

**Correos del reto** (decisión del fundador, 2 de enero de 2027; migración `009_reto_emails.sql`). Solo a quien los pide, en la pantalla del objetivo (casilla sin marcar), en la tarjeta de Hoy tras cumplir o en «Cómo funciona».

- `/cron/reto-emails` corre una vez al día a las 18:00 UTC (19:00 en Madrid en invierno, 20:00 en verano).
- Aviso: a quien ese día no tiene ningún ahorro y no está en el tope. Uno al día como mucho. Tras 3 días seguidos sin entrar se dejan de enviar, hasta que vuelva a entrar.
- Resultado: al terminar el reto, una vez, con los meses cumplidos, el Ahorro, los premios, las estrellas y el enlace para invitar.
- Se marca antes de enviar, así que repetir la ejecución no duplica correos; si un lote falla, se desmarca: el resultado se reintenta hasta 2 días después y el aviso de ese día se pierde, salvo que se repita la ejecución.
- Cada correo lleva un enlace para dejar de recibirlos sin iniciar sesión (`/demo/emails/off?t=…`) y las cabeceras de baja con un clic. Abrir el enlace no cambia nada: la baja es con el botón (POST).
- API: `PUT /demo/emails` `{ enabled }`; `GET /demo/state` devuelve `emailUpdates`.

**Nombres en la web** (2 de enero de 2027): el ranking de invitaciones da «puntos», no emblemas; los emblemas son solo los del reto (Punto de partida, Constelación, Fundador y Embajador). En la API y la base de datos siguen los nombres `emblems_*`. En los textos se dice «el reto», no «la demo».

## Mundo de la demo

Cada día real es un mes. El usuario tiene dos saldos: la **Cuenta**, donde entra la nómina y se pagan los gastos, y el **Ahorro**, que son sus participaciones en DemoVault.

### Reglas

| Elemento | Regla |
| --- | --- |
| Cohorte | Una liga nueva cada día a las 00:00 de Madrid. Quien se registra ese día entra en ella y su día 1 dura hasta el primer cierre. Los participantes simulados completan hasta 1.000 |
| Grupo | Todo el mundo juega en la liga (desde el 2 de enero de 2027). Antes, sorteo con semilla: 50% liga, 50% control |
| Día y mes | El día n de la cohorte es el mes n de la simulación; el día 1 es enero |
| Nómina | 100 nEUR a la Cuenta, una vez por día, la primera vez que entra en el reto ese día, sin pulsar nada. Si no entra, no cobra y su racha se corta si no cumple |
| Objetivo | Al empezar, mínimo 30 nEUR al mes. Puede subirlo cuando quiera; bajarlo solo vale desde el día siguiente |
| Ahorro | Mover de la Cuenta al Ahorro. Tope de 1.000 nEUR en el Ahorro por persona. Se guarda la hora en que el ahorro neto del día alcanza el objetivo |
| Retirada | Mover del Ahorro a la Cuenta, con motivo opcional. Resta del ahorro neto del día |
| Anuncios | Hasta 3 al día. Cada anuncio completado suma 0,27 nEUR a la bolsa de su liga y no da puntos |
| Patrocinador | Tarjeta fija del patrocinador de prueba en la liga; aporta 425 nEUR a la bolsa cada cierre |
| Reto de calendario | Cada día muestra el reto del mes que representa. Se completa cumpliendo el objetivo sin retirar nada ese día |
| Emblemas dobles | Días 3, 12 y 21 |
| Imprevisto del día 8 | Gasto de 60 nEUR. Si la Cuenta no llega, el usuario elige cuánto sacar del Ahorro para cubrirlo |
| Paga extra del día 15 | 100 nEUR más en la Cuenta |
| Pérdida del día 22 | En el cierre de ese día, el DemoVault de la cohorte pierde un 5% y entra en modo pérdida hasta recuperar su máximo |
| Premio | Se reclama en el resultado del día y llega a la Cuenta. Plazo de 7 días en la demo |
| Fin | Tras el cierre del día 30, pantalla final con resumen y encuesta. La sesión caduca a los 30 días de inactividad |

**Sin grupo de control** (decisión del fundador, 2 de enero de 2027). Con pocos participantes la comparación no decía nada y la mitad se quedaba sin lo que anuncia la portada. `demo.controlShareBps` pasa a 0 en v3 y v4, así que todas las altas van a la liga. Quien ya estaba en control pasa a la liga en el cierre nocturno (`moveControlToLeague`), antes de cerrar el día:

- Conserva el valor de su Ahorro (se redondea al céntimo hacia abajo) y sus meses cumplidos. Los meses cerrados se recalculan con el motor de la liga para darle la racha, el trimestre y las estrellas que habría tenido, sin premios de trimestres ya cerrados. Los resultados publicados de esos días no cambian.
- En testnet se encolan dos operaciones por persona: `group_exit` saca todo de la hucha de control y `group_enter` ingresa el mismo importe en la de la liga.
- Si falla, el día se cierra como siempre y se reintenta la noche siguiente. Repetirlo no cambia nada.
- En Hoy ve una tarjeta que explica el cambio (`participants.league_from_day`).

El panel deja de poder comparar grupos mientras esté así. Para recuperar el experimento basta con volver a subir `controlShareBps` en unos parámetros nuevos. Lo que sigue describe el grupo de control cuando existe.

**Grupo de control.** Mismas pantallas y reglas de dinero, sin liga, ranking, premios, emblemas, logros ni reto. Su 30% del rendimiento va a una bolsa que no se reparte, para que su ahorro rinda lo mismo que el del grupo con liga.

**Cambio respecto al documento de arquitectura.** Allí se proponían cohortes de lunes; aquí son diarias, para que nadie espere hasta una semana a empezar. Con pocos usuarios al día, cada liga tendrá sobre todo participantes simulados.

### Cadena del tope (params v2)

Solo en las cohortes v2. En v3 no hay cadena: quien tiene el Ahorro en el tope cumple si no retira, y para sumar Órbita ese mes tiene que entrar (cobrar la nómina) o ahorrar.

Con las reglas v1, quien tiene el Ahorro en el tope cumple sin entrar y puntúa igual que quien ahorra su objetivo, así que ocupa plazas de premio sin hacer lo que la liga promueve. En v2, quien llega al tope entra en una **cadena**: un grupo de 12 que funciona como una tanda. Cada mes el bote de la cadena va a un miembro distinto, según el turno que eligió al entrar, y en 12 meses cobran los 12. Además sigue en la liga con la **regla de mantenimiento**: cumple si entra y no retira, y no puntúa mejora, así que compite por detrás de quien todavía construye su ahorro.

| Elemento | Regla |
| --- | --- |
| Entrada | Al cierre en que el Ahorro de un participante del grupo liga está en el tope, entra en la cola de cadenas por orden de llegada (hora en que alcanzó el tope). Con 12 en la cola se forma una cadena. Si en la cola hay algún participante real y no llegan a 12, se completa con participantes simulados nuevos del perfil «A tope», que depositan 1.000 nEUR ese día |
| Duración | 12 meses, uno por turno. Las cadenas se forman mientras queden al menos 12 meses de demo; después, con tantos meses como queden, con un mínimo de 2. Quien llega al tope cuando ya no cabe una cadena de 2 se queda en la liga general con las reglas v1 |
| Turno | Se elige al entrar, entre los libres, por orden de llegada. Los reales eligen durante el primer día de la cadena; quien no elige recibe el último turno libre. Los simulados reciben los turnos que queden, por sorteo con la semilla de la cohorte |
| Bote del mes | El 30% del rendimiento del Ahorro de sus miembros (lo que en v1 iría a la bolsa) más su parte del patrocinador: la aportación del patrocinador × miembros activos de la cadena / (participantes activos de la liga + miembros activos de todas las cadenas). Los anuncios de los miembros siguen sumando a la bolsa general |
| Cobro | Al cierre del mes de su turno, el titular cobra el bote si ese día entró (cobró la nómina) y no retiró nada, es decir, si sigue en la cadena. La pérdida del día 22 no le saca de la cadena aunque su Ahorro baje del tope. Se reclama igual que un premio de la liga, por Merkle |
| Turno fallido | Si el titular no cumple ese día, o ya salió de la cadena, el bote pasa al mes siguiente. El bote que quede tras el último mes pasa a la bolsa general del día siguiente |
| Salida | Retirar cualquier importe saca de la cadena desde ese cierre y devuelve a la liga general. Quien sale sin haber cobrado pierde su turno; lo que aportó se queda en la cadena. Quien sale tras cobrar no devuelve nada; su Ahorro deja de aportar al bote |
| Volver | Quien sale de una cadena no vuelve a la cola hasta que esa cadena termine. Después, para volver necesita un ingreso ese día que le deje en el tope; seguir en el tope sin ingresar no basta. Mientras tanto juega en la liga, pero no cumple por estar en el tope: tiene que ahorrar su objetivo como los demás. Así no se puede cobrar el primer turno, salir y sacar ventaja |
| Suelo del bote | Cuando el titular cobra, el bote vale al menos el premio medio de un cumplidor de la liga ese día (lo repartido entre los que cumplen) por el número de miembros de la cadena. Lo que falte sale de la parte del patrocinador que va a la tesorería (el 15%), hasta agotarla; nunca de la bolsa de la liga |
| Regla de mantenimiento | Desde el día siguiente a entrar en la cola, y mientras siga en ella o en una cadena, juega la liga con esta regla: cumple si ese día entró (cobró la nómina), no retiró nada y su ahorro neto no es negativo. Constancia 50 si cumple; mejora siempre 0; racha, racha flexible, emblemas, reto de calendario y premios como cualquiera. Máximo 70 puntos: por detrás de quien ahorra su objetivo y mejora |
| Logros de la cadena | Una sola vez cada uno: cobrar tu turno 10 emblemas; terminar una cadena sin salir 20 |
| Cobros del mismo día | Si el mismo día gana premio de liga y cobra su turno, recibe una sola hoja de Merkle y una reclamación con la suma (`source = both`) |
| Rendimiento propio | El 60% de su rendimiento sigue subiendo su Ahorro como el de todos |

Las cadenas se guardan como las deja el motor tras cada cierre (`cohort_chain_state`), los turnos elegidos en `chain_turn_choices`, la situación de cada participante en `month_results` y los cobros en `claims` con `source = chain` (migración `002_chain.sql`). El panel de métricas cuenta los usuarios que han entrado en una cadena y lo cobrado.

El grupo de control no tiene cadenas. Las cadenas no necesitan cambios en los contratos: el bote sale del 30% que DemoVault ya envía a LeaguePool y los cobros son hojas más en la raíz de Merkle del cierre.

**Experimento de los arreglos antiataque.** Con params v2, las cohortes de número par se crean con el suelo del objetivo activado y las impares sin él. La variante se guarda en la cohorte y el panel de métricas compara ambas. La cadena del tope, el reparto a partes iguales en los empates, la mejora contra tu máximo y la protección del hábito están activos en todas las cohortes v2.

### Protección del hábito (params v2)

Solo en las cohortes v2. En v3 la escalera de rachas sustituye a la racha flexible: un mes fallido te baja un escalón, no a cero.

Para no castigar a quien está construyendo el hábito y falla de vez en cuando:

| Elemento | Regla |
| --- | --- |
| Empates | Los empatados se reparten a partes iguales el premio de los puestos que ocupan, también en el corte. La hora de cumplimiento solo ordena la tabla; no da dinero |
| Racha flexible | El primer mes sin cumplir de cada trimestre simulado (meses 1 a 3, 4 a 6…) congela la racha: no suma, pero no vuelve a 0. El segundo fallo del mismo trimestre la rompe |
| Emblemas de regreso | 5 emblemas al cumplir después de que la racha se rompiera, como mucho una vez por trimestre. Salen aparte del reparto de emblemas de la liga |
| Mejora por hábito | Desde el sexto mes de liga, si cumples este mes y cumpliste el anterior, y en los 3 meses previos a esos dos cumpliste como mucho uno (una mala racha), el cociente de mejora es el mayor entre el de importes y el de hábito: meses cumplidos en los 3 últimos (este incluido) entre los cumplidos en la mala racha (mínimo 1). Volver a cumplir tras una mala racha da puntos de mejora aunque el importe no crezca; alternar meses o fallar uno de vez en cuando a propósito no los da |

### Premio fundador (vídeos reales, params v2)

Decisión del fundador (23 de noviembre de 2026): los anuncios del reto pasan a ser vídeos reales. Cambio del 21 de diciembre de 2026: lo que pagan los anunciantes es un **ingreso de N0Loss**, no un bote de los participantes, y N0Loss da con sus propios fondos el **Premio fundador** (antes «Bote fundador») al menos una vez al año, según los parámetros que fije y publique antes de cada reparto. Solo pueden optar quienes hayan hecho el reto. El código mantiene el nombre interno `founderPot`.

| Elemento | Regla |
| --- | --- |
| Vídeos | Hasta 3 al día, en los dos grupos del experimento. Anuncios bonificados de Google Ad Manager (el formato que permite recompensar la visualización; los anuncios normales de AdSense lo prohíben), con el mensaje de consentimiento de Google antes de cargarlos. Cuentan solo cuando la red concede la recompensa; el servidor rechaza los completados en menos de 5 segundos |
| Sin Ad Manager configurado | El anuncio sigue siendo el simulado de 15 segundos y no genera ingresos |
| En la liga | Cada vídeo sigue sumando 0,27 nEUR a la bolsa de prueba; en control solo cuenta como actividad del reto |
| Importe | Lo decide N0Loss y lo anuncia un administrador desde el panel antes de cada reparto (`founder_pot_updates`). No depende de lo cobrado por los vídeos, y la web nunca promete euros por vídeo |
| Requisito | Email verificado y al menos `founderPot.requiredActiveDays` (7) días reales distintos en que haya ahorrado (un ingreso en el Ahorro). Recibir la nómina no cuenta, porque llega sola. Ver vídeos no cuenta, porque Google no permite recompensarlos con dinero, ni da ventaja: en la web no se puede verificar desde el servidor que un vídeo se vio entero. Las cuentas del equipo no cuentan |
| Reparto | Al menos uno al año, sin azar, fuera de este repositorio, con los parámetros que N0Loss publique antes (importe, quién cobra y cómo) y las bases de la sección 15 de `/bases` revisadas por asesoría jurídica y fiscal. Es dinero real de N0Loss, aparte de la demo; los nEUR siguen sin valor |
| Configuración | `AD_MANAGER_REWARDED_UNIT` (ruta de la unidad bonificada) y `AD_MANAGER_CMP_PUBLISHER_ID` (identificador del mensaje de consentimiento) |

**Semilla.** Al crear la cohorte se publica el hash SHA-256 de su semilla; la semilla solo se publica en `/verify` cuando la cohorte ha terminado. Así nadie puede calcular durante la demo lo que harán los participantes simulados, y al final cualquiera puede comprobar que la semilla coincide con el hash y repetir todos los cierres.

## Modelo trimestral (params v3)

Decisión del fundador (21 de diciembre de 2026). El objetivo es premiar el hábito, no ganar a los demás: pocos cobran dinero cada trimestre, y nunca por suerte; quien cumple y no cobra suma estrellas canjeables; y todo resultado forma un historial que se puede enseñar a una entidad. Sustituye al ranking mensual por puntos, a los emblemas por premiado y a la cadena del tope.

En el reto, cada día sigue siendo un mes y un trimestre son 3 días: 30 días son 10 trimestres (21 días y 7 trimestres con params v4).

| Elemento | Regla |
| --- | --- |
| Cumplir el mes | El ahorro nuevo del mes llega al objetivo. Ahorro nuevo = ingresos − retiradas, sin contar lo que solo devuelve dinero retirado antes: cada retirada queda pendiente y los ingresos siguientes la devuelven primero. También cumple quien tiene el Ahorro en el tope y ese mes no retira nada |
| Racha | +1 cada mes cumplido. Un mes sin cumplir la baja al principio del escalón inferior: de 12 o más a 9, de 9-11 a 6, de 6-8 a 3 y de 3-5 a 0 |
| Escalones | Racha de 3 a 5 meses: escalón 1, peso 1. De 6 a 8: escalón 2, peso 2. De 9 a 11: escalón 3, peso 4. De 12 en adelante: escalón 4, peso 8 (`quarterly.rungs`) |
| Bolsa | Cada cierre suma el 30% del rendimiento, los anuncios y el patrocinador, como en v1. No se reparte hasta el último mes del trimestre; lo que queda pasa al siguiente |
| Aspirantes | Al cierre del trimestre: cumplió sus 3 meses, tiene racha de al menos 3 (escalón 1) y al menos 50 nEUR en el Ahorro. Las cuentas del equipo nunca aspiran |
| Plazas | El 30% de los participantes activos de la liga (`leagues[].slotsBps` de la Liga inicial), redondeo al par, como mucho tantas como aspirantes |
| Divisiones | Las plazas se reparten entre escalones en proporción a sus aspirantes, por el mayor resto; los empates de resto van al escalón más alto |
| Orden dentro del escalón | Primero quien lleva más trimestres sin premio (turno), después quien entró antes en la liga, después el orden estable de la cohorte. Sin azar y sin hora de cumplimiento |
| Premio | Bolsa × peso / suma de pesos de los premiados, redondeado a céntimos hacia abajo. Peso = peso del escalón × 1,25 si cumple el listón |
| Listón | Subir el objetivo al menos un 10% sobre el que tenías al cerrar el trimestre anterior y mantenerlo los 3 meses, cumpliéndolos. Da 5 estrellas y multiplica el peso por 1,25. El primer trimestre no hay listón |
| Patrocinador | Su parte de la bolsa del trimestre (85% de lo que aporta) compra plazas extra al premio medio de la liga: premio medio = (bolsa − parte del patrocinador) / plazas cubiertas. Las plazas extra se reparten entre escalones como las demás. Si no hay aspirantes para llenarlas, su dinero pasa al trimestre siguiente. El 15% va a N0Loss |
| Turno | Quien cobra vuelve a 0 trimestres sin premio; el resto de activos suma uno |
| Ligas | Liga inicial hasta 1.000 € (30% de plazas), Liga 1 de 1.000 a 3.000 € (15%) y Liga 2 de 3.000 a 6.000 € (10%). Ninguna liga paga los premios de otra. Con un tope de 1.000 nEUR, el reto solo juega la Liga inicial; las otras dos se explican en la web como el modelo real |
| Semanas | En el producto real, una semana cuenta si ingresas al menos el 25% del objetivo del mes, o si estás en el tope sin retirar (`quarterly.weeklyMinBps`), y las semanas cumplidas ordenan dentro del escalón antes que el turno. En el reto un mes dura un día, así que no hay semanas |
| Una persona, una cuenta | En el reto, una cuenta por email verificado. En el producto real, con verificación de identidad |

**Estrellas.** Sustituyen a los emblemas en v3. No se transfieren ni se cambian por dinero; en el producto real se canjean en un catálogo de premios, descuentos y mejoras en productos financieros de entidades socias. En el reto no se pueden canjear.

| Estrella | Cuándo | Cuántas |
| --- | --- | --- |
| Punto de partida | Primer mes cumplido, una vez | 5 |
| Órbita | Cada mes cumplido del trimestre, al cierre del trimestre, salvo si ese trimestre cobras premio. En el tope, solo los meses en que entraste (cobraste la nómina) o ahorraste | 1 por mes |
| Constelación | Rachas de 3, 6 y 12 meses, una vez cada una | 5, 10 y 20 |
| Listón | Trimestre con el listón cumplido | 5 |
| Regreso | Cumplir el mes después de uno fallido, como mucho una vez cada 12 meses | 5 |
| Fundador | Primer mes cumplido de un participante real del reto, una vez | 10 |

**Historial.** Cada cierre guarda meses cumplidos, racha, escalón, trimestres de aspirante y premios. Es la base del certificado de hábito; las ofertas de socios, el mini-préstamo con garantía del ahorro y el préstamo pignorado quedan fuera del reto y del repositorio. N0Loss no presta: el crédito lo dan entidades autorizadas.

**Atajos que cierra.** Simulados en el modelo económico: fallar a propósito para cobrar Regreso (una vez al año), sacar y volver a meter el mismo dinero (no cuenta), varias cuentas (una persona, una cuenta), microdepósitos semanales (mínimo del 25%, solo en el producto real) y quedarse en el tope sin entrar (Órbita pide una acción).

### Cierre con params v3

`closeMonth` llama a `closeQuarterMonth` (`packages/league-engine/src/quarterly.ts`) cuando `params.model` es `quarterly`. Recibe y devuelve lo mismo que en v1; cada participante lleva además su estado del trimestre (`quarter`: trimestres sin premio, dinero pendiente de devolver, meses cumplidos y meses de Órbita del trimestre, objetivo mínimo del trimestre y objetivo al cerrar el anterior, último Regreso y premios cobrados), y cada resultado su trimestre (`quarter`) y sus estrellas por origen (`stars`). Los puntos, el nivel, los emblemas y el reto de calendario quedan a 0. Debe reproducir `reference/sim_reference_v3.py` al céntimo (`test/golden-v3.test.ts`).

1. Rendimiento, pérdida guionizada y movimientos, como en v1. Cada participante simulado usa su propio generador: `SeedSequence(semilla, spawn_key=(día, índice))`.
2. Cumplimiento, racha y estrellas del mes: Punto de partida, Constelación, Regreso y Fundador.
3. Bolsa del mes: 30% del rendimiento + anuncios + patrocinador + lo que viene del cierre anterior.
4. Si el día cierra el trimestre (día 3, 6… 30): aspirantes, plazas, plazas del patrocinador, divisiones, orden, premios, turnos, Órbita y Listón; el trimestre siguiente empieza de cero.
5. Hojas de Merkle: una por premiado real con cuenta en testnet, solo en los cierres de trimestre. Los cobros siguen el mismo camino que en v1 (`claims`, `source = league`).

## Estrellas y emblemas (params v4)

Decisión del fundador (23 de diciembre de 2026). Seis estrellas eran demasiadas y algunas premiaban fallar (Regreso) o llegar (Punto de partida, Fundador). v4 deja cuatro, todas ligadas al hábito, y saca lo que no es hábito a insignias que no se canjean. Lo demás del modelo trimestral sigue igual.

Decisión del fundador (28 de diciembre de 2026): las estrellas son lo único canjeable. Las insignias pasan a llamarse **emblemas** (`badges` en el código): son un reconocimiento que queda en el historial y, en el producto real, algunos dan acceso a premios exclusivos.

| Estrella | Cuándo | Cuántas |
| --- | --- | --- |
| Mes cumplido | Cada mes cumplido. En el tope, solo si ese mes entraste (cobraste la nómina) o ahorraste | 1 |
| Racha | Cada vez que la racha llega a un múltiplo de 3 meses (3, 6, 9...). Si la racha baja y vuelve a subir, vuelve a contar | 2 |
| Paciencia | Al cierre de cada trimestre en que fuiste aspirante y no te tocó plaza | 3 |
| Listón | Trimestre cumplido entero cuyo objetivo más bajo es al menos un 10% más alto que el objetivo más alto de los 12 meses anteriores al trimestre. El primer trimestre no hay listón. También multiplica el peso del premio por 1,25 | 3 |

Órbita, Punto de partida, Constelación, Regreso y Fundador desaparecen como estrellas en v4. Los logros `founder`, `firstMonth`, `streak3`, `streak6` y `streak12` se guardan sin estrellas y dan emblemas.

**Emblemas.** Se enseñan en la pestaña Estrellas, con los meses cumplidos y la racha del historial. No son dinero, no se transfieren, no se canjean y no se gastan, ni en el reto ni en el producto real. En el producto real, un premio exclusivo del catálogo pide un emblema y se canjea con estrellas. Por definir: qué premios son y qué emblema pide cada uno.

**Invitaciones válidas.** Una invitación cuenta para la cola de la beta y el ranking cuando la persona invitada completa 7 días distintos del reto: días ya cerrados en los que ahorró (la nómina sola no cuenta). Los apunta el cierre nocturno en `challenge_period_days`, que también da el número de edición de Fundador por orden de llegada.

**Imágenes.** Las estrellas son redondas y doradas (`frontend/estrellas/`); los emblemas, cuadrados (`frontend/emblemas/`), con su versión bloqueada si aún no se tienen.

| Emblema | Cuándo |
| --- | --- |
| Punto de partida | Primer mes cumplido (logro `firstMonth`) |
| Constelación 3, 6 y 12 | Racha de 3, 6 y 12 meses (logros `streak3`, `streak6` y `streak12`). Se conserva aunque la racha baje |
| Fundador | Primer mes cumplido de un participante real del reto (logro `founder`) |
| Embajador | Uno por cada persona invitada (su alta en la lista lleva tu `ref_code` en `referred_by`) que cumple 3 meses del reto (`badges.embajadorMonths`). La da el cierre nocturno de la cohorte de la persona invitada |

**Empates.** Dentro de un escalón: primero más trimestres sin premio, después las personas reales antes que los simulados, después quien entró antes, después el orden estable. Así una persona real nunca pierde plaza frente a un participante simulado con el mismo turno.

**Vídeos.** Lo que pagan los anunciantes es un ingreso del proyecto. Los vídeos no suman a la bolsa de prueba, no dan estrellas ni emblemas y no cuentan para el Premio fundador. La web nunca pide verlos para apoyar a N0Loss: lo prohíben las normas de anuncios bonificados de Google. Por definir antes de activarlos: la recompensa, no económica, de quien ve uno.

**Páginas sencillas.** Decisión del fundador (29 de diciembre de 2026): «Cómo funciona», «Ligas» y «Patrocinadores» explican lo básico con pasos cortos, iconos propios (`frontend/iconos.svg`, nunca emojis) y calculadoras; el detalle va en desplegables y en `/bases`. Siempre queda a la vista que se usa dinero de prueba y que nada está garantizado. Las calculadoras usan los parámetros y siguen las reglas del motor.

**AdSense.** Las páginas generadas desde la portada cargan el código de AdSense y `/ads.txt` declara la cuenta. `/cuenta` y `/reto` no lo cargan, y tampoco `/privacidad` ni `/terminos`: Google pide que la página enlazada en su mensaje de consentimiento no tenga scripts que lo necesiten. Decisión del fundador (29 de diciembre de 2026): solo hay anuncios en los vídeos del reto. Por eso las peticiones de anuncios de AdSense van en pausa (`pauseAdRequests = 1`, antes del código) y ninguna página las reactiva.

**Tarjeta para compartir.** Al ver el resultado de un mes cumplido, la web ofrece una tarjeta (PNG de 1080×1350) con «Llevo X meses de racha en N0Loss», las estrellas y, si cerraste un trimestre entero, «Trimestre N cumplido». Ninguna cantidad. Se comparte con el menú del sistema (Web Share) o se descarga.

**Cierre con params v4.** `closeQuarterMonth` lee `stars.scheme`: con `habit` aplica la tabla de arriba y guarda en el estado del trimestre los objetivos de los últimos 15 meses (`objectiveHistoryCents`) para el listón. Debe reproducir `reference/sim_reference_v3.py` con `use_params("v4")` al céntimo (`test/golden-v4.test.ts`, fixture de `reference/make_golden_v4.py`).

## Reto de 21 días (params v4)

Decisión del fundador (23 de diciembre de 2026): el reto pasa de 30 a 21 días. Tiene que ser múltiplo de 3 para terminar en un cierre de trimestre, y 21 días son 7 trimestres («reto de 3 semanas»). Se cambia en v4 porque ninguna cohorte v4 ha empezado todavía: la primera es la del 1 de enero de 2027, con las reservas dentro. Las cohortes de v1 a v3 terminan con 30 días.

| Qué | 30 días (v1 a v3) | 21 días (v4) |
| --- | --- | --- |
| Imprevisto de 60 nEUR | Día 8 | Día 7 |
| Paga extra de 100 nEUR | Día 15 | Día 12 (diciembre) |
| Pérdida guionizada del 5% y encuesta de riesgo | Día 22 | Día 18 |
| Fin, pantalla final y encuesta final | Día 30 | Día 21 |
| Escalón más alto de la escalera (12 meses) | Desde el día 12 | Desde el día 12 |

- Los días de las encuestas salen de los parámetros de la cohorte: día 1, el día de la pérdida (`events.shocks` de tipo `vault_loss`) y el último día (`demo.days`). Las respuestas se guardan con el día real en que se contestan.
- En el panel, «Retención D30» pasa a «Retención el último día»: para cada persona cuenta el último día de su cohorte. Igual en el embudo («Último día») y en la intención de depósito, que se lee por pregunta y no por día.

## Cohorte de enero (params v4)

- Quien empieza el reto antes de `demo.scheduledStart` (2027-01-01, hora de Madrid) reserva plaza: se crea su perfil en la cohorte de esa fecha, pero nada se mueve hasta ese día. La API responde `409 not_started` («Tu reto empieza el 1 de enero.») a cualquier operación, y `GET /demo/state` devuelve `reserved: true`, `startsOn`, el objetivo y las reglas.
- La web enseña la pantalla «Plaza reservada» con la cuenta atrás, el objetivo y el enlace para invitar.
- El cierre nocturno de las 00:05 de Madrid del 1 de enero envía «Hoy empieza tu reto» a cada reserva, una vez (`demo_profiles.start_email_sent_at`). Si el envío falla, se reintenta en la siguiente ejecución, como mucho 2 días después.
- `GET /demo/reservations` (público, sin sesión) devuelve `startsOn` y cuántas cuentas confirmadas tienen plaza. La portada lo enseñaba a partir de 100 hasta el 1 de enero; desde entonces devuelve `startsOn: null` y la web ya no lo usa.
- Desde el 1 de enero, quien empieza lo hace ese mismo día, como antes.
- Toda cuenta del reto ya está en la lista de espera: el alta de la cuenta crea su entrada (`source = 'account_signup'`, o `account_signup|ref:canal` si llegó con `?ref=` o `utm_source`) y confirmar la cuenta la confirma.

## Motor de liga

`packages/league-engine` expone una función pura que cierra un día-mes de una cohorte. No lee la base de datos ni la cadena: recibe el estado y devuelve el estado nuevo y los resultados. Debe reproducir `reference/sim_reference.py` con los mismos perfiles y la misma semilla, con una tolerancia de un céntimo.

```ts
export function closeMonth(input: {
  params: Params;               // config/params.v1.json
  cohort: { id: string; seed: string; day: number };
  vault: { assetsCents: number; shares: number; highWaterPrice: number };
  participants: ParticipantState[];   // reales y simulados, grupo liga
  realActivity: Record<string, DayActivity>; // por participante real
}): {
  vault: VaultState;
  participants: ParticipantState[];
  results: MonthResult[];       // una fila por participante
  pool: { yieldCents: number; adsCents: number; sponsorCents: number; totalCents: number };
  treasuryCents: number;
  merkleLeaves: { index: number; account: string; amountStroops: bigint }[];
}
```

### Pasos del cierre, en este orden

1. **Simulados.** Generar el movimiento del mes de cada participante simulado con el generador de la cohorte (sección de participantes simulados).
2. **Rendimiento.** Bruto del mes = valor del Ahorro de todos al cierre anterior × 90% × 4,5% / 12.
   - Si el valor de cuota está por debajo de la marca de agua, todo el bruto se queda en el Vault (modo pérdida) y no hay 30% ni 10%.
   - Si no, el 60% se queda en el Vault, el 30% va a la bolsa y el 10% a la tesorería. Si el bruto cruza la marca de agua, solo se reparte la parte por encima.
   - La marca de agua sube al nuevo valor de cuota cuando lo supera.
3. **Pérdida guionizada.** El día 22, tras el rendimiento, el Vault pierde un 5% de sus activos. La marca de agua no baja.
4. **Bolsa.** Bolsa = 30% del rendimiento + 27 céntimos por anuncio completado de los reales + anuncios de los simulados + 425 nEUR del patrocinador.
5. **Cumplimiento.** Ahorro neto del mes N = ahorros − retiradas. Cumple si N ≥ objetivo, o si su Ahorro está en el tope y N ≥ 0.
6. **Puntos.**
   - Constancia = 50 × mín(N / objetivo, 1) si N > 0; 50 si está en el tope con N ≥ 0; si no, 0.
   - Mejora: referencia = media de N de los 3 meses anteriores, o el objetivo si no hay historia o la media es ≤ 0. Cociente = N / referencia; si está en el tope con N ≥ 0 y no es su primer mes, cociente = 1. Puntos = 30 × recorte((cociente − 0,5) / 1, 0, 1).
   - Racha = racha + 1 si cumple, 0 si no. Puntos = 20 × mín(racha, 12) / 12.
   - Total = constancia + mejora + racha, sobre 100.
7. **Elegibles.** Cumplen y tienen al menos 50 nEUR en el Ahorro tras el cierre.
8. **Orden.** Elegibles por total descendente; a igualdad, quien cumplió antes en el día. Los simulados tienen una hora de cumplimiento generada.
9. **Premiados.** Plazas = redondeo(20% de los participantes activos de la liga). Premiados = las primeras plazas del orden.
10. **Niveles y premio.** Para el puesto k sobre N activos: k/N ≤ 1% peso 5; ≤ 5% peso 3; ≤ 10% peso 2; ≤ 20% peso 1. Premio = bolsa × peso / suma de pesos. Redondeo a céntimos hacia abajo; el resto pasa a la bolsa del día siguiente.
11. **Emblemas para quien cumple sin cobrar.** E = premiados × 20, por 2 en días de emblemas dobles. Tope por persona y categoría = 40% de 20 (por 2 en días dobles).
    - Aspirante, 40% de E: los siguientes elegibles tras el corte, tantos como premiados, con pesos lineales decrecientes.
    - Constancia, 35% de E: a partes iguales entre todos los que cumplen y no cobran, con tope.
    - Mejora, 15% de E: igual, entre los que cumplen sin cobrar con cociente ≥ 1,1.
    - Racha, 10% de E: igual, entre los que cumplen sin cobrar con racha ≥ 3.
    - Lo que el tope deja sin repartir no se emite.
12. **Reto de calendario.** 10 emblemas a quien cumple sin retirar nada ese día.
13. **Logros**, una sola vez cada uno: primer mes cumplido 5; racha de 3, 6 y 12 meses: 5, 10 y 20; primera mejora de 30 puntos 5; primera vez en el nivel 1: 10.
14. **Hojas de Merkle.** Una por premiado real con cuenta en testnet: índice, cuenta e importe en stroops (1 céntimo = 100.000 stroops). Las simuladas no van a la cadena.

Con `antiAttack.tieBreakEqualSplit`, los empatados se reparten a partes iguales el premio de los puestos que ocupan, también en el corte. Con `objectiveFloorOfAvgBps`, el objetivo efectivo es el mayor entre el elegido y ese porcentaje de la media de 3 meses. Con `improvementVsHighWater`, la referencia de la mejora es la mejor media de 3 meses alcanzada y N solo cuenta lo que lleve el Ahorro por encima de su máximo anterior.

## Participantes simulados

Rellenan cada liga hasta 1.000 con estos perfiles, en este reparto. Cada uno tiene su propio flujo aleatorio derivado de la semilla de la cohorte y de su índice, para que el resultado sea reproducible.

| Perfil | Peso | Objetivo | Depósito inicial | Comportamiento mensual | Anuncios al día | Cumple temprano |
| --- | --- | --- | --- | --- | --- | --- |
| Constante | 30% | 50 | 100 | Ahorra el objetivo; un 3% de los meses, la mitad | 1,0 | 70% |
| Mejorador | 10% | 40 | 100 | Objetivo × (1 + 0,10 por cada trimestre transcurrido) × aleatorio entre 1,00 y 1,15 | 1,0 | 60% |
| Irregular | 25% | 50 | 100 | 70% el objetivo, 20% la mitad, 10% nada | 0,6 | 30% |
| Frágil | 15% | 30 | 50 | Uno de cada 8 meses retira 120; si no, 80% el objetivo y 20% la mitad | 0,6 | 30% |
| A tope | 10% | 30 | 1.000 | Ahorra el objetivo mientras quepa | 0,3 | 50% |
| Llega tarde | 10% | 50 | 100 | Como Constante, pero entra en el mes 13 | 1,0 | 70% |

Importes en nEUR. El depósito inicial es el movimiento de su primer mes. Los ingresos se recortan al tope de 1.000 y las retiradas al saldo disponible. «Cumple temprano» es la probabilidad de que su hora de cumplimiento caiga en las primeras 5 horas del día; si no, cae entre la hora 5 y la 24. Sus anuncios suman a la bolsa a razón de anuncios al día × 30 × 1 céntimo × 90% al mes.

Los simulados aparecen en la liga con un alias generado y sin indicar que lo son, salvo en la página de verificación, donde se marcan. La web explica en «Cómo funciona» que la liga se completa con participantes simulados.

## Modelo de datos

Migración inicial en `db/migrations/001_demo.sql`. Se apoya en la tabla `users` que ya tiene la landing; si su clave primaria no es `uuid`, adaptar los tipos.

```sql
create table demo_profiles (
  user_id uuid primary key references users(id),
  experiment_group text not null check (experiment_group in ('league','control')),
  cohort_id uuid not null,
  objective_cents int not null check (objective_cents >= 3000),
  objective_next_cents int,                -- bajadas: se aplican al día siguiente
  stellar_account text,                    -- G..., custodiada por el backend
  stellar_secret_enc bytea,                -- cifrada con clave de entorno
  utm_source text, utm_campaign text, referred_by uuid,
  consent_metrics boolean not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table cohorts (
  id uuid primary key,
  seq serial unique,                       -- número de cohorte, para la época
  start_date date not null unique,         -- día de Madrid
  params_version text not null,
  seed text not null,
  vault_contract text,                     -- C..., un DemoVault por cohorte
  current_day int not null default 1,
  closed boolean not null default false
);

create table participants (
  id uuid primary key,
  cohort_id uuid not null references cohorts(id),
  user_id uuid references users(id),       -- null si es simulado
  sim_profile text,                        -- null si es real
  sim_index int,
  alias text not null,
  group_name text not null default 'league',
  joined_day int not null default 1,
  league_from_day int,                     -- primer día en la liga de quien empezó en control; null si no cambió
  objective_cents int not null,
  shares numeric not null default 0,
  streak int not null default 0,
  net_history_cents int[] not null default '{}',
  best_avg3_cents int not null default 0,
  max_savings_cents int not null default 0,
  achievements text[] not null default '{}'
);

create table cohort_vault_state (
  cohort_id uuid not null references cohorts(id),
  day int not null,
  assets_cents bigint not null,
  total_shares numeric not null,
  high_water_price numeric not null,
  loss_mode boolean not null,
  primary key (cohort_id, day)
);

create table movements (
  id uuid primary key,
  participant_id uuid not null references participants(id),
  day int not null,
  kind text not null check (kind in ('payroll','deposit','withdrawal','expense','bonus','prize')),
  cents int not null,
  reason text,
  occurred_at timestamptz not null default now(),
  tx_hash text
);

create table month_results (
  participant_id uuid not null references participants(id),
  day int not null,
  net_cents int not null,
  complied boolean not null,
  completion_at timestamptz,
  pts_constancy numeric not null, pts_improvement numeric not null, pts_streak numeric not null,
  pts_total numeric not null,
  rank int, tier int, prize_cents int not null default 0,
  emblems jsonb not null default '{}',     -- por origen
  challenge_done boolean not null default false,
  primary key (participant_id, day)
);

create table pools (
  cohort_id uuid not null references cohorts(id),
  day int not null,
  yield_cents int not null, ads_cents int not null, sponsor_cents int not null,
  carry_in_cents int not null, total_cents int not null,
  treasury_cents int not null,
  merkle_root text, epoch bigint, publish_tx text,
  primary key (cohort_id, day)
);

create table claims (
  participant_id uuid not null references participants(id),
  day int not null,
  amount_cents int not null,
  leaf_index int not null,
  proof text[] not null,
  claimed_at timestamptz, tx_hash text,
  primary key (participant_id, day)
);

create table ad_views (
  id uuid primary key, participant_id uuid not null, day int not null,
  ad_id text not null, completed boolean not null, at timestamptz not null default now()
);

create table survey_answers (
  user_id uuid not null, day int not null, question text not null, answer text not null,
  at timestamptz not null default now(), primary key (user_id, day, question)
);

create table product_events (
  id bigserial primary key,
  anon_id text not null,                   -- hash del user_id con sal
  event text not null,
  props jsonb not null default '{}',
  group_name text, cohort_id uuid, day int,
  at timestamptz not null default now()
);

create table close_runs (
  cohort_id uuid not null, day int not null,
  status text not null check (status in ('running','db_done','chain_done','failed')),
  started_at timestamptz not null default now(), finished_at timestamptz, error text,
  primary key (cohort_id, day)
);
```

**params v4** (migración `007_habit.sql`): `badges` guarda los emblemas Embajador (quién la recibe, por qué persona invitada y cuándo); Fundador sale del logro `founder`. `demo_profiles.start_email_sent_at` marca el email «Hoy empieza tu reto».

**params v3** (migración `006_quarterly.sql`): `participants.quarter_state` guarda el estado del trimestre de cada participante tal como lo deja el motor; `month_results.quarter` y `month_results.stars`, el trimestre y las estrellas de cada cierre; y `pools.quarter`, las plazas, las plazas del patrocinador y las divisiones del trimestre en su cierre. Las cohortes v1 y v2 los dejan a `null`.

## API

Express, JSON, sesión por cookie del login actual. Todas las rutas de la demo comprueban que la sesión tiene perfil de demo y que la cohorte no está cerrando (si `close_runs` está en `running`, devuelven 409 y la web muestra «Cerrando el mes»). Cada ruta que cambia algo registra su evento de métricas.

| Método y ruta | Qué hace | Reglas |
| --- | --- | --- |
| POST /demo/start | Crea el perfil, sortea el grupo, asigna la cohorte del día y crea la cuenta de testnet en segundo plano | Cuerpo: objetivo ≥ 30, consentimiento. Una vez por usuario |
| GET /demo/state | Día, mes simulado, Cuenta, Ahorro (participaciones y valor), objetivo, neto del día, meses cerrados y si cumpliste cada uno, evento, anuncios restantes, posición provisional, emblemas, logros y, en v2, la cadena del tope (en cola, miembros, turnos, bote del mes) | En control no devuelve nada de liga |
| POST /demo/payroll | Ingresa 100 nEUR en la Cuenta | Una vez por día |
| POST /demo/deposit | Mueve de la Cuenta al Ahorro | Importe ≤ Cuenta; Ahorro final ≤ 1.000. Guarda la hora si alcanza el objetivo |
| POST /demo/withdraw | Mueve del Ahorro a la Cuenta | Importe ≤ valor del Ahorro; motivo opcional |
| PUT /demo/objective | Cambia el objetivo | Subida: inmediata. Bajada: desde el día siguiente. Mínimo 30 |
| POST /demo/ads/:id/complete | Marca un anuncio completado | Máximo 3 al día; mínimo 15 segundos desde que se sirvió |
| POST /demo/shock/resolve | Cubre el imprevisto del día 8 | Elige cuánto sale de la Cuenta y cuánto del Ahorro |
| POST /demo/chain/turn | Elige el turno en la cadena del tope (v2) | Solo el primer día de la cadena; turno entre 1 y los meses de la cadena; si alguien que llegó antes al tope ya eligió ese turno, 409 |
| GET /demo/league | Ranking provisional del día: los 20 primeros, tu puesto y los 3 de arriba y abajo | Solo grupo liga. Alias, nunca emails |
| GET /demo/results/:day | Resultado del cierre: lo que generó el Ahorro ese mes (`earnedCents`, solo liga), puntos, puesto, nivel, premio, emblemas, logros, bolsa por fuentes | Solo días cerrados |
| GET /demo/movements | Tus movimientos, del más reciente al más antiguo (como mucho 300): tipo, importe, día, motivo, hora y hash de su transacción en testnet (un premio cobrado toma el de su reclamación). Indica si la demo está registrando en testnet y tu cuenta | Los dos grupos; solo los movimientos propios |
| POST /demo/claims/:day | Reclama el premio en LeaguePool con la prueba guardada | Dentro de los 7 días; idempotente |
| POST /demo/survey | Guarda respuestas | Solo en los días de encuesta |
| POST /events | Lote de eventos de la web | Máximo 50 por llamada; lista blanca de nombres |
| GET /verify/:cohort/:day | Público: parámetros, hash de la semilla (la semilla, cuando la cohorte ha terminado), datos anonimizados del mes, hojas y raíz | Sin autenticación; sin datos personales |
| GET /admin/metrics | Panel interno | Rol administrador |

Las operaciones de dinero escriben primero en Postgres y encolan la transacción de testnet. Si la cadena falla, se reintenta; la demo no se bloquea por la red, y el panel muestra las transacciones pendientes.

## Pantallas de la web

Móvil primero, español de España, con el sistema de diseño de N0Loss. Cada pantalla con dinero lleva el aviso fijo de riesgo (sección de textos). Lo marcado «solo liga» no existe para el grupo de control.

| Pantalla | Contenido | Eventos |
| --- | --- | --- |
| Bienvenida | Inicio guiado en cuatro pasos: cada día es un mes, cómo se cumple un mes (entrar y recibir la nómina, un toque en «Ahorrar», volver mañana), los imprevistos y que es dinero de prueba; en el último paso, objetivo inicial y consentimiento de métricas. Después, encuesta del día 1 | demo\_started, survey\_answered |
| Hoy | Día y mes simulado; esfera de los 30 meses (cumplidos, no cumplidos, hoy y por venir, agrupados por trimestre en v3) con el progreso del objetivo de hoy en el centro; guía de los primeros días (hasta el día 3: ahorrar el objetivo, ver Movimientos y, en la liga, ver Liga; se puede ocultar); nómina del día ya ingresada, botón «Ahorrar» con lo que falta para el objetivo, Cuenta y Ahorro, evento del día, otro importe o retirar | session\_started, payroll\_claimed, event\_viewed |
| Movimientos | Tus movimientos por mes con su importe y dirección (Cuenta, Ahorro), totales de lo que ha entrado, lo ahorrado neto y los imprevistos; con testnet activo, el enlace de cada transacción al explorador de Stellar testnet y de tu cuenta; si no, que el registro en testnet está en pausa. Los dos grupos | — |
| Ahorrar y retirar | Importe con atajos (objetivo, todo), motivo de la retirada, aviso si se rompe la racha (solo liga) | deposit\_made, withdrawal\_made |
| Liga (solo liga) | Puesto provisional, puntos por componente, distancia al corte, bolsa del mes por fuentes, tarjeta del patrocinador | league\_viewed, sponsor\_viewed, sponsor\_clicked |
| Anuncio | Anuncio simulado de 15 segundos con contador; al terminar, «Has sumado 0,27 nEUR a la bolsa de tu liga» | ad\_completed |
| Resultado del mes (solo liga) | Puntos, puesto, nivel, premio con botón «Reclamar», emblemas por origen, logros nuevos, reto | result\_viewed, prize\_claimed, emblem\_earned, achievement\_earned |
| Emblemas (solo liga) | Saldo por categoría, logros conseguidos y pendientes; «no canjeables en la demo» | emblems\_viewed |
| Imprevisto, día 8 | Explicación y elección de cómo pagarlo | shock\_resolved |
| Pérdida, día 22 | Qué ha pasado, tu Ahorro antes y ahora, con lo ahorrado ese día aparte del resultado de la estrategia, qué es el modo pérdida; después, encuesta de 3 preguntas | loss\_viewed, survey\_answered |
| Invitar | Enlace personal y estado de cada invitación | invite\_sent, invite\_valid |
| Cómo funciona | Reglas, reparto 60/30/10, que la liga se completa con participantes simulados, enlace a la verificación | howto\_viewed |
| Final, día 30 | Resumen: ahorrado, rendimiento, premios, emblemas; comparación con un fondo al 4,5%; encuesta final e intención de depósito real | demo\_finished, survey\_answered, beta\_intent |

**Con params v3** cambian estas pantallas; las demás siguen igual:

| Pantalla | Contenido con params v3 |
| --- | --- |
| Hoy | Franja del trimestre (mes 1, 2 o 3, si vas cumpliendo todos y cuándo se reparte la bolsa) en lugar del reto de calendario. El aviso de retirada explica que el dinero retirado queda pendiente y que un mes sin cumplir baja un escalón |
| Liga (solo liga) | Trimestre y mes, tu racha, tu escalón, meses cumplidos del trimestre y tu turno; si vas en camino, tu puesto en tu escalón y las plazas que le tocarían con los datos de hoy (sin las del patrocinador); el listón; tabla de escalones con aspirantes en camino y plazas previstas; bolsa acumulada del trimestre; resumen del trimestre anterior; patrocinador que compra plazas |
| Resultado del mes (solo liga) | Trimestre, meses cumplidos, escalón, ahorro nuevo que contó y dinero pendiente de devolver. En el cierre del trimestre: si cobras, si eras aspirante y te toca esperar, o por qué no aspiraste, con aspirantes y plazas de la liga. Estrellas de ese cierre |
| Estrellas (solo liga) | Sustituye a Emblemas: estrellas por origen, cómo se consigue cada una y que en la demo no se canjean. Con v4, también los emblemas y el historial |
| Cómo funciona | Reglas del trimestre, la escalera, el turno, el listón, el ahorro nuevo y las estrellas, con las cifras de los parámetros |
| Final, día 30 | Estrellas en lugar de emblemas; comparación con un fondo al 3% |

**Hoy, con el estilo de los vídeos.** Un panel oscuro mientras falta ahorrar y verde al cumplir, con el mes, el titular y el avance del objetivo. Dentro, la tarjeta de cifras: un punto por mes agrupado de tres en tres, lo ahorrado, el escalón (multiplicador de la racha), lo generado («Para ti», `totals.earnedCents`), los premios cobrados (`totals.prizeCents`), las estrellas y la Cuenta. El grupo de control ve meses cumplidos y objetivo en lugar de escalón, premios y estrellas.

**Un toque al día** (decisión del fundador, 31 de diciembre de 2026). La nómina llega sola la primera vez que se entra cada día: la web la pide al cargar (`POST /demo/payroll`) y, si falla, ofrece volver a intentarlo. El panel de Hoy lleva un solo botón, «Ahorrar», con lo que falta para el objetivo o, si no cabe, lo que quede en la Cuenta o hasta el tope; ahorrar nunca es automático. Un imprevisto sin pagar va antes que ese botón. «Otro importe o retirar» y «Más» (vídeos, Premio fundador y cambiar el objetivo) están plegados. El resultado del mes enseña lo que deja el mes y «Continuar»; el resto va en «Ver detalle». Si la página sigue abierta de un día para otro, se recarga al volver a ella. Para el Premio fundador solo cuentan los días con ahorro, no la nómina. La primera nómina del embudo mide la primera entrada.

**Tarjetas y salida.** Cada operación (ahorro, retirada, imprevisto y cobro) muestra una tarjeta animada con el importe y de dónde a dónde va el dinero; sale abajo, sin tapar la cabecera, y desaparece sola. El resultado del mes abre con «Lo que te deja» el mes: rendimiento simulado, premio y estrellas; si hay premio, va antes en una tarjeta propia, con su botón «Reclamar». «Salir» está en todas las pantallas con sesión: cierra la sesión, no borra nada y avisa de que los meses se siguen cerrando. Con movimiento reducido no hay animaciones.

La página pública de verificación muestra en los cierres de trimestre los aspirantes, las plazas de la liga y del patrocinador y, por participante, su escalón, sus trimestres sin premio y si aspiraba.

En el resultado y en la pantalla final, cada cifra de rendimiento dice «simulado». La comparación con el fondo usa la misma fórmula que el panel de simulación.

## Cierre nocturno

`apps/keeper` corre cada noche a las 00:00 de Madrid. Procesa cada cohorte abierta por separado; un fallo en una no detiene las demás. Es idempotente: si se relanza, retoma desde el último estado de `close_runs`.

1. Marcar `close_runs` como `running` para (cohorte, día). Si ya está en `db_done`, saltar al paso 6; si en `chain_done`, no hacer nada.
2. Cargar parámetros, estado del Vault de la cohorte, participantes y actividad real del día.
3. Llamar a `closeMonth` del motor.
4. En una sola transacción de Postgres: guardar resultados, bolsa, estado del Vault, nuevos estados de participantes y hojas de Merkle con sus pruebas.
5. Marcar `db_done`. A partir de aquí la web ya muestra el resultado.
6. En testnet, con la clave del keeper:
   1. Transferir al DemoVault de la cohorte el rendimiento bruto del mes sobre los activos que tiene el contrato, en nEUR, y llamar a `report_yield`. El contrato envía el 30% a LeaguePool y el 10% a la tesorería.
   2. El día 22, llamar a `simulate_loss(500)`.
   3. Completar LeaguePool con `fund` hasta cubrir el total de las hojas reales de la época: anuncios, patrocinio y la parte de los simulados.
   4. Publicar la raíz con `publish_root(epoch, root, total)`. La época es el número de la cohorte (`cohorts.seq`) × 100 + día.
7. Marcar `chain_done` con los hashes. Si falla un paso de la cadena, marcar `failed`, avisar y reintentar en el siguiente pase, sin repetir lo que ya se hizo.
8. Avanzar `current_day`. Tras el día 30, cerrar la cohorte.

El keeper también extiende cada noche la vida de las entradas de almacenamiento de los contratos que usan las cohortes activas, para que no se archiven.

### Conexión con testnet (fase 6)

Postgres manda y testnet lo refleja. Cada operación de dinero se guarda en Postgres y, en la misma transacción, encola su transacción de testnet en `chain_jobs` (migración `003_chain_jobs.sql`). La API responde sin esperar y envía lo encolado justo después, en la misma función (`waitUntil` de Vercel). Un workflow de GitHub Actions (`.github/workflows/chain-queue.yml`) llama cada 10 minutos a `/api/cron/chain-jobs` como red de seguridad, y el cierre nocturno también vacía la cola.

| Elemento | Regla |
| --- | --- |
| Activación | `TESTNET_ENABLED=true` y las variables de `.env.example`. Sin ella, la demo funciona solo con Postgres |
| Cuenta custodiada | Al empezar la demo se genera la clave, se guarda cifrada (AES-256-GCM con `DEMO_KEY_ENCRYPTION_KEY`) y se encolan su creación por el keeper, con 5 XLM para comisiones, y su línea de confianza a nEUR |
| Vaults | Al crear la cohorte se encolan dos DemoVault, liga y control, cada uno con el depósito semilla de 1 nEUR del keeper. El vault de control envía su 30% a la época `seq × 100 + 0`, que nunca se publica: es la bolsa que no se reparte |
| Movimientos | Nómina y paga extra: el emisor acuña a la cuenta. Ahorrar y retirar: la cuenta firma contra el vault de su grupo. Imprevisto del día 8: la cuenta devuelve los nEUR al emisor. Cada movimiento guarda su hash |
| Orden y reintentos | Una transacción por trabajo. Los trabajos de un mismo carril (un participante, una cohorte) van en orden. Si falla, se reintenta con espera creciente; tras 8 intentos queda fallido y lo muestra el panel. Si lo que necesita aún no existe (el vault de la cohorte, la raíz del día), espera sin gastar intentos |
| Sin duplicados | El trabajo guarda el hash antes de esperar la confirmación; si se interrumpe, al retomarlo consulta ese hash en vez de enviar otra vez |
| Cierre | El paso 4 guarda la raíz de Merkle y la prueba de cada hoja. El paso 6 se encola en la misma transacción que `db_done`; el último trabajo marca `chain_done` con los hashes |
| Cobro | `POST /demo/claims/:day` abona el premio en la Cuenta al momento y encola el `claim` en LeaguePool. Plazo: 7 días de la demo desde el cierre. Idempotente |
| Verificación | `/reto/verificar?cohorte=N&dia=D` recalcula la raíz en el navegador con las hojas públicas de `/api/verify` (índice, cuenta de testnet e importe) y la compara con la publicada. La cuenta se guarda con la reclamación, así que la verificación sigue funcionando aunque el usuario borre sus datos |
| Transacciones | `/transacciones` lista todas las de `chain_jobs` ya registradas en testnet, con enlace al explorador y totales separados: participantes, equipo y automáticas. Lee `GET /demo/transactions` (pública, `origin` y `before`), que nunca da emails, alias, identificadores internos ni importes. Se entra desde la portada, el pie y `/verificalo` |
| Página pública | `/verificalo` reúne el código, las direcciones de testnet y las transacciones del ciclo grabado, y dice qué no demuestran (cierres automáticos, participantes simulados, cuentas gestionadas por N0Loss, sin auditoría). Un test compara sus enlaces con `contracts/README.md` |

Los importes de testnet salen del contrato y pueden diferir en céntimos de los de Postgres: el vault de testnet tiene únicamente los depósitos reales y el semilla, no los de los participantes simulados, que solo existen fuera de la cadena. La web muestra siempre los de Postgres.

## Contratos Soroban

Workspace de Rust en `contracts/` con soroban-sdk y la librería de OpenZeppelin para Stellar ([documentación](https://docs.openzeppelin.com/stellar-contracts)): control de acceso para el administrador y el verificador de pruebas de Merkle. Si la versión estable de la librería incluye su módulo de bóveda, úsalo para la contabilidad de participaciones y añade encima los topes y el reparto; si no, impleméntala a mano con la interfaz de abajo. El repositorio es público desde el primer commit.

### nEUR

Activo clásico de testnet emitido por una cuenta emisora de N0Loss y desplegado como contrato de activo de Stellar (`stellar contract asset deploy`). Siete decimales. El backend acuña la nómina con la cuenta emisora. Sin código propio.

### DemoVault

Uno por cohorte, desplegado por el keeper desde el mismo wasm al crear la cohorte.

```rust
pub const MIN_USER_BPS: u32 = 6_000;      // suelo del ahorrador: constante, no configurable
pub const PRICE_SCALE: i128 = 10_000_000;  // valor de cuota con 7 decimales

#[contract]
pub struct DemoVault;

#[contractimpl]
impl DemoVault {
    pub fn __constructor(e: Env, admin: Address, asset: Address, league_pool: Address,
        treasury: Address, pool_bps: u32, treasury_bps: u32,
        cap_account: i128, cap_total: i128);

    /// El usuario firma. Emite participaciones al valor de cuota actual (redondeo hacia abajo).
    pub fn deposit(e: Env, from: Address, amount: i128) -> i128;
    /// El usuario firma. Quema participaciones y devuelve activos (redondeo hacia abajo).
    pub fn withdraw(e: Env, from: Address, shares: i128) -> i128;
    /// Admin. Reparte la ganancia desde el último informe, solo por encima de la marca de agua.
    /// Llama a LeaguePool.fund(vault, epoch, al_pool). Devuelve (a_vault, a_pool, a_tesoreria).
    pub fn report_yield(e: Env, epoch: u64) -> (i128, i128, i128);
    /// Admin, solo con la feature "demo". Saca bps de los activos a la tesorería.
    pub fn simulate_loss(e: Env, bps: u32);
    /// Admin. Falla si 10_000 - pool_bps - treasury_bps < MIN_USER_BPS.
    pub fn set_split(e: Env, pool_bps: u32, treasury_bps: u32);

    pub fn share_price(e: Env) -> i128;
    pub fn shares_of(e: Env, account: Address) -> i128;
    pub fn value_of(e: Env, account: Address) -> i128;
    pub fn total_assets(e: Env) -> i128;
    pub fn high_water_price(e: Env) -> i128;
}
```

**report\_yield, paso a paso.** Saldo = saldo del contrato en nEUR. Ganancia = saldo − activos contabilizados. Si el valor de cuota con el saldo nuevo no supera la marca de agua, todo se queda y se contabiliza. Si la supera, lo repartible es la parte del saldo por encima de marca de agua × participaciones, sin pasar de la ganancia; se envían pool\_bps y treasury\_bps de lo repartible, se contabiliza el resto y la marca de agua sube al nuevo valor de cuota.

**Reglas.** Valor del ahorro de la cuenta tras el depósito ≤ cap\_account; activos tras el depósito ≤ cap\_total. Contra el ataque del primer depositante, el keeper hace un depósito semilla de 1 nEUR al desplegar, cuyas participaciones no se retiran nunca. Lo que alguien transfiera directamente al contrato cuenta como rendimiento en el siguiente informe.

**Eventos.** `deposit(from) → (amount, shares)`, `withdraw(from) → (shares, amount)`, `yield(epoch) → (gain, to_pool, to_treasury, hwm)`, `loss → (amount)`.

### LeaguePool

Uno para toda la demo. Cada época es un cierre de una cohorte y tiene su propia raíz.

```rust
#[contracttype]
pub struct EpochInfo { pub root: Option<BytesN<32>>, pub total: i128, pub funded: i128,
                       pub claimed: i128, pub expires_at: u64 }

#[contractimpl]
impl LeaguePool {
    pub fn __constructor(e: Env, admin: Address, asset: Address);
    /// from firma. Suma fondos a la época. La llama DemoVault con su 30% y el keeper con el resto.
    pub fn fund(e: Env, from: Address, epoch: u64, amount: i128);
    /// Admin. Una sola vez por época. Falla si funded < total.
    pub fn publish_root(e: Env, epoch: u64, root: BytesN<32>, total: i128, expires_at: u64);
    /// Cualquiera puede llamarla; el dinero va siempre a account.
    pub fn claim(e: Env, epoch: u64, index: u32, account: Address, amount: i128,
                 proof: Vec<BytesN<32>>);
    /// Admin, tras expires_at. Pasa lo no reclamado a otra época.
    pub fn sweep_expired(e: Env, epoch: u64, to_epoch: u64);

    pub fn epoch_info(e: Env, epoch: u64) -> EpochInfo;
    pub fn is_claimed(e: Env, epoch: u64, index: u32) -> bool;
}
```

**Hoja y árbol.** Hoja = hash SHA-256 de la serialización XDR del struct `{ index: u32, account: Address, amount: i128 }`; pares ordenados al combinar. Verificación con el verificador de Merkle de OpenZeppelin. `packages/merkle` construye el árbol en TypeScript con exactamente la misma codificación; un test cruzado genera un árbol en TypeScript y lo verifica en el test de Rust. Tomar como referencia el ejemplo de airdrop por Merkle de la librería.

### Tests obligatorios

| Contrato | Test |
| --- | --- |
| DemoVault | Depósito y retirada devuelven lo mismo salvo redondeo, siempre a favor del contrato |
| DemoVault | Rechaza superar 1.000 nEUR por cuenta y 750.000 nEUR en total |
| DemoVault | Con una ganancia de 100, envía 30 a LeaguePool y 10 a la tesorería, y el valor de cuota sube por los 60 restantes |
| DemoVault | set\_split rechaza cualquier reparto que deje al ahorrador por debajo del 60% |
| DemoVault | Tras simulate\_loss(500), report\_yield no envía nada hasta recuperar la marca de agua, y al cruzarla solo reparte lo que queda por encima |
| DemoVault | Solo el titular puede retirar; solo el admin puede informar y cambiar el reparto |
| LeaguePool | Un premio válido se cobra una vez; el segundo intento falla |
| LeaguePool | Prueba incorrecta, importe alterado o época caducada fallan |
| LeaguePool | publish\_root falla si la época no está financiada; lo reclamado nunca supera el total |
| Ambos | Árbol construido en TypeScript verificado en Rust |
| Ambos | Las entradas persistentes extienden su vida al escribirse |

### Despliegue en testnet

Script `contracts/deploy.sh` con Stellar CLI: crear y fondear con friendbot las cuentas de admin, keeper, emisor y tesorería; emitir nEUR y desplegar su contrato de activo; desplegar LeaguePool; subir el wasm de DemoVault y guardar su hash para que el keeper despliegue uno por cohorte. Direcciones y claves en variables de entorno, nunca en el repositorio.

## Métricas, experimento y encuestas

Cada evento se guarda en `product_events` con identificador seudonimizado, grupo, cohorte y día. Los nombres permitidos son los de la tabla de pantallas más `invite_valid` y `beta_intent`; la API rechaza cualquier otro.

### Indicadores del panel

| Indicador | Cálculo | Umbral de éxito propuesto |
| --- | --- | --- |
| Retención D1, D7, D30 | Usuarios con `session_started` en el día n de su cohorte / usuarios que empezaron, por grupo | D30: liga 8 puntos o más por encima de control |
| Días cumplidos | Media de días con objetivo cumplido por usuario activo, por grupo | Liga 10 puntos o más por encima de control |
| Tasa de ahorro | Ahorro neto / nóminas cobradas, por grupo | Comparativa |
| Embudo | Visita, lista de espera, inicio, primera nómina, primer ahorro, día 7, día 30, intención de beta; por canal y campaña | Lista a demo 25%; inicio a primer ahorro 60% |
| Comprensión del riesgo | Aciertos en las 3 preguntas del día 22 | 80% o más aciertan las 3 |
| Invitaciones | Invitaciones válidas por usuario activo | 0,3 o más |
| Anuncios | Anuncios completados por usuario y día, solo grupo liga | 0,8 o más |
| Patrocinio | Impresiones y clics de la tarjeta del patrocinador | Para la propuesta a patrocinadores |
| Intención de depósito | Porcentaje que deja intención y mediana del importe | 30% y 300 € |
| Concentración y empates | Parte de la bolsa que se lleva el 10% que más cobra; premiados que entran por desempate | Alertas de la auditoría: 40% y 20% |

### Experimento

Asignación 50/50 al empezar, con semilla guardada. Con unas 360 personas por grupo se detectan 10 puntos de diferencia en D30 sobre una base del 30% (potencia del 80%). El análisis compara por grupo y por cohorte; las variantes de `antiAttack` se comparan entre cohortes, nunca dentro de una misma liga.

### Encuestas

| Día | Preguntas |
| --- | --- |
| 1 | Cuando cobras, ¿qué haces con el ahorro? · ¿Cuánto ahorras al mes hoy? (tramos) · ¿Para qué ahorras? · ¿Qué te lo pone más difícil? (una a una, con «Ahora no») |
| Día de la pérdida (22 con 30 días; 18 con params v4) | ¿Quién custodia tu dinero en la demo? · ¿Está garantizado el rendimiento? · ¿Puedes perder parte de lo ahorrado? (cada una con respuesta correcta) |
| Último día (30; 21 con params v4) | ¿Recomendarías N0Loss? (0 a 10) · ¿Cuánto pondrías con dinero real? (tramos, incluido 0) · ¿Qué te hizo volver cada día? (texto) |

La encuesta del día 1 termina con el perfil: cuatro formas de ahorrar según la primera pregunta (Constante, De lo que sobra, A rachas, En la salida) y un consejo según la última. Es orientativo: nunca cambia premios, liga ni reglas. El panel compara por perfil meses cumplidos, actividad el día 7 e intención de depósito.

### Tutorial

Los primeros tres días, la primera vez que se abre Hoy, Cero (el 0 de N0Loss, con una casilla por mes) guía siete pasos sobre la pantalla real: ilumina el botón, dice qué pulsar y qué ocurre. Las operaciones son las del participante. «Saltar tutorial» y Escape lo cierran, «Más tarde» pasa un paso y se puede repetir desde Cómo funciona. Es igual en los dos grupos, salvo la mención a la liga. Eventos: `tutorial_started`, `tutorial_step`, `tutorial_completed`, `tutorial_skipped` (con el paso) y `survey_skipped`.

## Textos obligatorios, privacidad y seguridad

### Textos

| Dónde | Texto |
| --- | --- |
| Cabecera de toda pantalla con dinero | Demo con dinero de prueba (nEUR) sin valor. No es un producto financiero ni acepta depósitos reales. |
| Junto a todo rendimiento | Rendimiento simulado del 4,5% anual (3% con params v3; la cifra sale de `yield.annualBps`). En la realidad es variable y no está garantizado; puedes perder parte de lo ahorrado. |
| Lema | N0Loss: no pierdas el hábito. |
| Cómo funciona | La liga se completa con participantes simulados hasta 1.000. Tus movimientos se registran en Stellar testnet en una cuenta que gestiona N0Loss por ti. |
| Premios y emblemas (v1, v2) | Los premios son nEUR de prueba. Los emblemas no son dinero y no se pueden canjear en la demo. |
| Premios y estrellas (v3) | Los premios son nEUR de prueba. Las estrellas no son dinero, no se transfieren y no se pueden canjear en la demo. |
| Emblemas (v4) | Los emblemas no son dinero, no se canjean y no se gastan: quedan en tu historial. En N0Loss, algunos te darán acceso a premios exclusivos, que se canjearán con estrellas. |

La interfaz habla de ahorro, constancia y recompensa; nunca de lotería, sorteo ni apuesta.

### Privacidad

- Consentimiento expreso de métricas en la bienvenida; sin él, la demo funciona y no se registran eventos.
- `anon_id` es un hash del usuario con sal secreta; ningún email ni nombre en `product_events`, en la liga ni en la cadena.
- Botón de borrar mis datos, que elimina perfil, eventos y respuestas, y deja los resultados anonimizados para no romper las raíces publicadas.
- La página de verificación solo publica alias, importes y puntos, y las cuentas de testnet de las hojas del árbol, sin las que no se puede recalcular la raíz (aceptado por el fundador).

### Seguridad

- Claves de testnet de los usuarios cifradas en reposo con una clave de entorno; claves de admin y keeper solo en el entorno del keeper.
- Límite de peticiones con almacén compartido, no en memoria: en funciones sin servidor el contador en memoria apenas protege.
- Orígenes CORS explícitos; nada de comodines del tipo `*.vercel.app`.
- Las cuentas del equipo se marcan y no cobran premios.
- Los endpoints de dinero son idempotentes con una clave por petición.

## Fases de construcción

Siete fases. Cada una tiene la orden que se pega en Claude Code y lo que debe cumplirse antes de pasar a la siguiente. Las fases 1 a 4 dan una demo medible sin contratos; la 5 y la 6 añaden la cadena.

### Fase 0 · Repositorio

```text
Lee SPEC.md y CLAUDE.md. Convierte el repositorio en un monorepo pnpm con la estructura de la sección "Stack y estructura del repositorio", sin romper la landing actual. Añade config/params.v1.json tal cual aparece en SPEC.md, Vitest, ESLint, tsconfig estricto y un workflow de CI que ejecute lint y tests en cada PR. No escribas lógica de negocio todavía.
```

- La landing sigue desplegando igual. CI en verde con un test vacío por paquete.

### Fase 1 · Motor de liga

```text
Implementa packages/league-engine según las secciones "Motor de liga" y "Participantes simulados" de SPEC.md. Funciones puras, sin E/S, generador aleatorio con semilla. Porta la lógica de reference/sim_reference.py y escribe tests dorados: con la misma semilla y los mismos perfiles, 24 meses de una liga de 1.000 deben dar los mismos premios y emblemas por perfil que la referencia, con un céntimo de tolerancia, sin patrocinio y sin la pérdida del día 22, como indica la cabecera de la referencia. Añade tests unitarios de cada paso del cierre, de la marca de agua y de las tres opciones de antiAttack.
```

- Tests dorados en verde. Cobertura del paquete del 90% o más.

### Fase 2 · Base de datos, API y cierre en modo base de datos

```text
Crea la migración de la sección "Modelo de datos" y los endpoints de la sección "API" en apps/api, salvo /demo/claims. Implementa apps/keeper con los pasos 1 a 5 y 8 de "Cierre nocturno" (sin cadena), idempotente y con close_runs. Todo importe en céntimos. Añade tests de integración con una base de datos de prueba que simulen 30 días de una cohorte con 3 usuarios reales.
```

- Un script crea una cohorte, simula 30 días y deja resultados coherentes con el motor. Relanzar el cierre no duplica nada.

### Fase 3 · Web

```text
Construye las pantallas de la sección "Pantallas de la web" en apps/web, móvil primero, con los textos obligatorios de SPEC.md. Grupo control sin nada de liga. Registra cada evento de la columna Eventos a través de POST /events. Usa datos reales de la API, nunca valores escritos a mano.
```

- Un usuario de cada grupo completa los 30 días en un entorno de pruebas con el reloj acelerado. Todos los textos obligatorios están en su sitio.

### Fase 4 · Métricas y panel

```text
Implementa el consentimiento, la seudonimización, las encuestas y el panel /admin/metrics con los indicadores de la sección de métricas, separados por grupo, cohorte y canal, y con los umbrales en verde o rojo. Añade la exportación CSV de product_events y el borrado de datos de un usuario.
```

- El panel muestra el embudo y la retención de una cohorte de prueba. **Aquí se puede abrir la demo a la lista de espera.**

### Fase 5 · Contratos

```text
Implementa contracts/demo_vault y contracts/league_pool según la sección "Contratos Soroban", con soroban-sdk y la librería de OpenZeppelin para Stellar. Escribe todos los tests de la tabla de tests obligatorios. Implementa packages/merkle con la misma codificación de hojas y un test cruzado TypeScript-Rust. Escribe contracts/deploy.sh para testnet. No toques apps/ en esta fase.
```

- `cargo test` en verde con todos los tests obligatorios. Contratos desplegados en testnet y direcciones en el README.

### Fase 6 · Conexión con testnet

```text
Implementa packages/stellar-client y conecta: cuenta custodiada al empezar la demo, nómina acuñando nEUR, depósitos y retiradas contra el DemoVault de la cohorte, el paso 6 del cierre nocturno y POST /demo/claims. La cadena va detrás de Postgres con cola y reintentos; si falla, la demo sigue. Añade /verify/:cohort/:day y una página pública que recalcule la raíz en el navegador.
```

- Un ciclo completo grabado en testnet: depósito, cierre, cobro del premio y retirada, con los hashes visibles en un explorador. La página de verificación recalcula la misma raíz que la publicada.

### Fase 7 · Puesta a punto

```text
Revisa SPEC.md sección por sección contra el código y lista lo que falte. Corrige CORS, límite de peticiones con almacén compartido, idempotencia de endpoints de dinero y extensión de vida de las entradas de los contratos. Escribe el README con cómo desplegar y cómo verificar un reparto.
```

- La lista de faltas está vacía o aceptada por escrito.

**Revisión de la fase 7** (SPEC.md contra el código, 15 de noviembre de 2026):

| Falta encontrada | Estado |
| --- | --- |
| CORS admitía comodines (`*.vercel.app`) y, sin lista, cualquier origen | Corregido: orígenes explícitos, el propio sitio (también las vistas previas de Vercel) y rechazo por defecto (`apps/api/cors.js`) |
| Límite de peticiones en memoria | Corregido: almacén compartido en Postgres (`apps/api/rate-limit-store.js`, tabla `rate_limits`) |
| Endpoints de dinero sin clave de idempotencia | Corregido: cabecera `Idempotency-Key` en toda escritura (migración `004_idempotency.sql`); la web la envía siempre |
| Extensión de vida solo de los vaults | Corregido: también LeaguePool, el contrato de nEUR y el código de cada contrato, leído de su instancia |
| El panel no mostraba las transacciones pendientes | Corregido: pendientes y fallidas de la cola de testnet |
| Las cuentas del equipo no se marcaban | Corregido: `ADMIN_EMAILS` y `TEAM_EMAILS` empiezan sin derecho a premio |
| La sesión caducaba a los 30 días del inicio de sesión | Corregido: caduca a los 30 días de inactividad (`apps/api/sessions.js`) |
| La verificación no mostraba la clasificación anonimizada | Corregido: alias, puntos, premios y participantes simulados marcados |
| «Invitar» muestra el número de invitaciones válidas, no el estado de cada una | Aceptado por el fundador (15 de noviembre de 2026): listar a cada invitado expondría datos de terceros; «Invitar» muestra cuántas están registradas y cuántas son válidas |
| La verificación publica las cuentas de testnet de las hojas, además de alias, importes y puntos | Aceptado por el fundador (15 de noviembre de 2026): sin la cuenta no se puede recalcular la raíz; son direcciones custodiadas, sin email ni nombre, y no se enlazan con el alias |
| El estimador de `/ligas` usa un 95% invertido y un reparto lineal 5:1; la demo, un 90% y niveles 5/3/2/1 | Alineado: el estimador usa las reglas de params v2 (90% invertido, clasifica el 20%, niveles 5, 3, 2 y 1, empates a partes iguales) y un test lo comprueba contra `config/params.v2.json` |

## Hoja de ruta: cuentas en cascada (fuera de la demo)

La liga premia el flujo (ahorrar cada mes), y en el tope ya no hay flujo. Además, el 30% del rendimiento que va a la bolsa crece con el saldo y el premio esperado no: con saldos grandes, la bolsa actúa como un impuesto y los grandes ahorradores tendrían motivos para irse (selección adversa). Para el producto se propone separar construir el hábito de mantener y hacer crecer el ahorro, con huchas en cascada y un reparto que deja más al ahorrador cuanto más alto es el tramo:

| Hucha | Tramo | Ahorrador / bolsa / N0Loss | Juego |
| --- | --- | --- | --- |
| 1 · Colchón | Hasta 1.000 | 60 / 30 / 10 | Liga completa |
| 2 · Objetivos | 1.000 a 5.000 | 75 / 15 / 10 | Metas con fecha e hitos |
| 3 · Largo plazo | Más de 5.000 | 85 / 5 / 10 | Sin juego: rendimiento y antigüedad |

Con 10.000, la aportación anual a la bolsa bajaría de unos 121 a unos 47 y el ahorrador pasaría de unos 243 a unos 318 (interés simple, 4,5% con el 90% invertido), y la diferencia crece con los años porque la parte del ahorrador se reinvierte cada mes. Cada hucha sería un DemoVault con su propio reparto; el contrato ya garantiza el mínimo del 60% para el ahorrador. Ideas que acompañan a la cascada: rendimiento por antigüedad (más parte para el ahorrador cuantos más meses sin retirar), rol de mentor para quien está en el tope y ventajas de patrocinadores. Se descartan los premios por sorteo proporcionales al saldo (son lotería) y los premios de liga proporcionales al saldo. Tramos y repartos: punto de partida, a decidir por el fundador.

## Supuestos y decisiones pendientes

| Tema | Supuesto en esta especificación | Quién decide |
| --- | --- | --- |
| Cohortes | Diarias, no de lunes | Fundador |
| Participantes simulados | Se anuncian en «Cómo funciona», no junto a cada alias | Fundador |
| Dinero sin ahorrar | Se queda en la Cuenta. Como no hay gasto de vida, ahorrar no cuesta renunciar a nada y la tasa de ahorro de la demo dice poco; la retención y la diferencia con control sí son informativas | Fundador |
| Arreglos antiataque | Desactivados en v1. En v2, la mejora contra tu máximo y el reparto igual en empates valen para todas las cohortes; el suelo del objetivo, solo en las pares, para compararlo | Fundador, con datos |
| Cadena del tope | Bote = su 30% + parte del patrocinador por número de miembros; turno elegido al entrar; grupos de 12 completados con simulados. Por confirmar: el reparto del patrocinador por cabeza, el último turno libre para quien no elige, las cadenas cortas al final de la demo, los logros de 10 y 20 emblemas y que quien sale tras cobrar no devuelva nada | Fundador |
| Web de la demo | Dentro del repositorio actual; puede ir dentro del frontend existente o como app aparte | Socio técnico |
| Módulo de bóveda de OpenZeppelin | Se usa si está en la versión estable; si no, contabilidad propia con la misma interfaz | Socio técnico |
| Valor del anuncio en la demo | 27 céntimos por anuncio, como un mes viendo uno al día | Cerrado |
| Modelo trimestral (v3) | Plazas del 30% en la liga inicial, escalones 3/6/9/12 con pesos 1/2/4/8, listón del 10% (×1,25), turno por trimestres sin premio. Cerrado el 21 de diciembre de 2026 | Fundador |
| Desempate final dentro del escalón | En el reto, tras el turno y la antigüedad, el orden estable de la cohorte (simulados por índice, después los reales). En el producto lo ordenan antes las semanas cumplidas. Por confirmar si el reto necesita otro criterio | Fundador |
| Patrocinador de prueba en v3 | 150 nEUR al mes, para que sus plazas extra no lleguen a casi todos los aspirantes | Fundador |
| Semanas | El mínimo semanal del 25% solo aplica al producto: en el reto un mes dura un día | Cerrado |
| Estrellas | Sin canje en el reto. Catálogo, valor y socios por definir; revisión legal pendiente (programa de fidelización, MiCA art. 50) | Fundador y asesoría |

Fuentes de esta especificación: el [registro de decisiones](https://claude.ai/artifact/CFNrDHAdEafm6rmNH7Vb5A), la [arquitectura](https://claude.ai/artifact/BC29Q8Wms9exwmVkRUZxVn), la [auditoría](https://claude.ai/artifact/QzgFZ96dHT7KiVS3tVkc5z) y el [panel de simulación](https://claude.ai/artifact/Pv462kDug6Ssip1PjR2t7M).
