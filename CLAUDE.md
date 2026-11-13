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
