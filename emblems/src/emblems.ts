// GENERADO por emblems/tools/generate.mjs — no editar a mano.
export type EmblemFamily = 'constancia' | 'racha' | 'comunidad' | 'progreso' | 'aspirante' | 'especial';
export type EmblemKind = 'mensual' | 'hito' | 'especial';
export type EmblemId = 'orbita-75'
  | 'orbita-100'
  | 'ascenso-10'
  | 'ascenso-25'
  | 'a-un-paso-1'
  | 'a-un-paso-2'
  | 'a-un-paso-3'
  | 'enlace-101'
  | 'enlace-11-100'
  | 'enlace-2-10'
  | 'enlace-1'
  | 'constelacion-3'
  | 'constelacion-6'
  | 'constelacion-12'
  | 'constelacion-24'
  | 'constelacion-comodin-ejemplo'
  | 'punto-de-partida'
  | 'salto'
  | 'fundador'
  | 'fundador-edicion-ejemplo'
  | 'temporada-plantilla'
  | 'temporada-reto-testnet';
export type LockedEmblemId = 'orbita-bloqueado' | 'ascenso-bloqueado' | 'a-un-paso-bloqueado' | 'enlace-bloqueado' | 'constelacion-bloqueado' | 'punto-de-partida-bloqueado' | 'salto-bloqueado' | 'fundador-bloqueado' | 'temporada-bloqueado';

export interface Emblem {
  id: EmblemId;
  group: string;
  name: string;
  family: EmblemFamily;
  kind: EmblemKind;
  /** Cuándo se consigue. */
  when: string;
  /** Solo ilustrativo (no se concede). */
  example: boolean;
  lockedId: LockedEmblemId | null;
}

export const EMBLEM_COLORS = {
  "constancia": {
    "tone": "#C8F169",
    "bg": "#1F2C12",
    "label": "Constancia"
  },
  "racha": {
    "tone": "#7FE3D0",
    "bg": "#0F2A26",
    "label": "Racha"
  },
  "comunidad": {
    "tone": "#FF9EC4",
    "bg": "#2E1622",
    "label": "Comunidad"
  },
  "progreso": {
    "tone": "#FFB27A",
    "bg": "#2E1E12",
    "label": "Progreso"
  },
  "aspirante": {
    "tone": "#F4F6EF",
    "bg": "#263023",
    "label": "Aspirante"
  },
  "especial": {
    "tone": "#C8F169",
    "tone2": "#F4F6EF",
    "bg": "#10160F",
    "label": "Especiales"
  }
} as const;
export const EMBLEM_LOCKED_COLORS = {
  "dark": {
    "line": "#7D8978",
    "bg": "#141B13",
    "border": "#3A4636"
  },
  "light": {
    "line": "#5A6656",
    "bg": "#E9ECE3",
    "border": "#A9B4A3"
  }
} as const;

export const EMBLEMS: Record<EmblemId, Emblem> = {
  "orbita-75": {
    "id": "orbita-75",
    "group": "orbita",
    "name": "Órbita 75 %",
    "family": "constancia",
    "kind": "mensual",
    "when": "Plan de ahorro del mes cumplido al 75 % sin bajar del saldo medio.",
    "example": false,
    "lockedId": "orbita-bloqueado"
  },
  "orbita-100": {
    "id": "orbita-100",
    "group": "orbita",
    "name": "Órbita 100 %",
    "family": "constancia",
    "kind": "mensual",
    "when": "Plan de ahorro del mes cumplido al 100 % sin bajar del saldo medio.",
    "example": false,
    "lockedId": "orbita-bloqueado"
  },
  "ascenso-10": {
    "id": "ascenso-10",
    "group": "ascenso",
    "name": "Ascenso +10 %",
    "family": "progreso",
    "kind": "mensual",
    "when": "Ahorro neto del mes al menos un 10 % por encima de tu mejor mes de los 3 anteriores, sin retiradas netas en esa ventana.",
    "example": false,
    "lockedId": "ascenso-bloqueado"
  },
  "ascenso-25": {
    "id": "ascenso-25",
    "group": "ascenso",
    "name": "Ascenso +25 %",
    "family": "progreso",
    "kind": "mensual",
    "when": "Ahorro neto del mes al menos un 25 % por encima de tu mejor mes de los 3 anteriores, sin retiradas netas en esa ventana.",
    "example": false,
    "lockedId": "ascenso-bloqueado"
  },
  "a-un-paso-1": {
    "id": "a-un-paso-1",
    "group": "a-un-paso",
    "name": "A un paso · 1",
    "family": "aspirante",
    "kind": "mensual",
    "when": "Quedar en el tercio más alejado de la zona justo detrás de quienes clasifican (tantos puestos como la mitad de quienes clasifican, en tercios).",
    "example": false,
    "lockedId": "a-un-paso-bloqueado"
  },
  "a-un-paso-2": {
    "id": "a-un-paso-2",
    "group": "a-un-paso",
    "name": "A un paso · 2",
    "family": "aspirante",
    "kind": "mensual",
    "when": "Quedar en el tercio intermedio de la zona justo detrás de quienes clasifican (tantos puestos como la mitad de quienes clasifican, en tercios).",
    "example": false,
    "lockedId": "a-un-paso-bloqueado"
  },
  "a-un-paso-3": {
    "id": "a-un-paso-3",
    "group": "a-un-paso",
    "name": "A un paso · 3",
    "family": "aspirante",
    "kind": "mensual",
    "when": "Quedar en el tercio más cercano de la zona justo detrás de quienes clasifican (tantos puestos como la mitad de quienes clasifican, en tercios).",
    "example": false,
    "lockedId": "a-un-paso-bloqueado"
  },
  "enlace-101": {
    "id": "enlace-101",
    "group": "enlace",
    "name": "Enlace · puesto 101 o posterior",
    "family": "comunidad",
    "kind": "mensual",
    "when": "Puesto 101 o posterior del ranking mensual de invitaciones válidas.",
    "example": false,
    "lockedId": "enlace-bloqueado"
  },
  "enlace-11-100": {
    "id": "enlace-11-100",
    "group": "enlace",
    "name": "Enlace · puestos 11 a 100",
    "family": "comunidad",
    "kind": "mensual",
    "when": "Puestos 11 a 100 del ranking mensual de invitaciones válidas.",
    "example": false,
    "lockedId": "enlace-bloqueado"
  },
  "enlace-2-10": {
    "id": "enlace-2-10",
    "group": "enlace",
    "name": "Enlace · puestos 2 a 10",
    "family": "comunidad",
    "kind": "mensual",
    "when": "Puestos 2 a 10 del ranking mensual de invitaciones válidas.",
    "example": false,
    "lockedId": "enlace-bloqueado"
  },
  "enlace-1": {
    "id": "enlace-1",
    "group": "enlace",
    "name": "Enlace · primer puesto",
    "family": "comunidad",
    "kind": "mensual",
    "when": "Primer puesto del ranking mensual de invitaciones válidas.",
    "example": false,
    "lockedId": "enlace-bloqueado"
  },
  "constelacion-3": {
    "id": "constelacion-3",
    "group": "constelacion",
    "name": "Constelación 3",
    "family": "racha",
    "kind": "hito",
    "when": "3 meses seguidos con el plan cumplido (nivel Órbita).",
    "example": false,
    "lockedId": "constelacion-bloqueado"
  },
  "constelacion-6": {
    "id": "constelacion-6",
    "group": "constelacion",
    "name": "Constelación 6",
    "family": "racha",
    "kind": "hito",
    "when": "6 meses seguidos con el plan cumplido (nivel Órbita).",
    "example": false,
    "lockedId": "constelacion-bloqueado"
  },
  "constelacion-12": {
    "id": "constelacion-12",
    "group": "constelacion",
    "name": "Constelación 12",
    "family": "racha",
    "kind": "hito",
    "when": "12 meses seguidos con el plan cumplido (nivel Órbita).",
    "example": false,
    "lockedId": "constelacion-bloqueado"
  },
  "constelacion-24": {
    "id": "constelacion-24",
    "group": "constelacion",
    "name": "Constelación 24",
    "family": "racha",
    "kind": "hito",
    "when": "24 meses seguidos con el plan cumplido (nivel Órbita).",
    "example": false,
    "lockedId": "constelacion-bloqueado"
  },
  "constelacion-comodin-ejemplo": {
    "id": "constelacion-comodin-ejemplo",
    "group": "constelacion",
    "name": "Constelación con comodín (ejemplo)",
    "family": "racha",
    "kind": "hito",
    "when": "Ejemplo: racha de 12 meses con un mes salvado por comodín (estrella hueca). Se gana 1 comodín cada 6 meses seguidos a nivel Órbita (máximo 1 guardado); no salva meses con retirada neta.",
    "example": true,
    "lockedId": null
  },
  "punto-de-partida": {
    "id": "punto-de-partida",
    "group": "punto-de-partida",
    "name": "Punto de partida",
    "family": "constancia",
    "kind": "hito",
    "when": "Primer mes completo ahorrando.",
    "example": false,
    "lockedId": "punto-de-partida-bloqueado"
  },
  "salto": {
    "id": "salto",
    "group": "salto",
    "name": "Salto",
    "family": "progreso",
    "kind": "hito",
    "when": "Subir de liga por primera vez. Hay uno por liga y su nombre aparece debajo del emblema.",
    "example": false,
    "lockedId": "salto-bloqueado"
  },
  "fundador": {
    "id": "fundador",
    "group": "fundador",
    "name": "Fundador",
    "family": "especial",
    "kind": "especial",
    "when": "Cerrar tu primer periodo en testnet o en la beta. Número de edición por orden de llegada en cada fase, desde 0001; se asigna una vez y no se reutiliza.",
    "example": false,
    "lockedId": "fundador-bloqueado"
  },
  "fundador-edicion-ejemplo": {
    "id": "fundador-edicion-ejemplo",
    "group": "fundador",
    "name": "Fundador · edición 0042 (ejemplo)",
    "family": "especial",
    "kind": "especial",
    "when": "Ejemplo con número de edición. Úsalo a 96 px o más.",
    "example": true,
    "lockedId": null
  },
  "temporada-plantilla": {
    "id": "temporada-plantilla",
    "group": "temporada",
    "name": "Temporada (plantilla)",
    "family": "especial",
    "kind": "especial",
    "when": "Reservado para campañas con patrocinador.",
    "example": true,
    "lockedId": null
  },
  "temporada-reto-testnet": {
    "id": "temporada-reto-testnet",
    "group": "temporada",
    "name": "Temporada · Reto de testnet",
    "family": "especial",
    "kind": "especial",
    "when": "Completar el reto de testnet de 30 días cumpliendo tu objetivo al menos 20 días.",
    "example": false,
    "lockedId": "temporada-bloqueado"
  }
};

const SVG: Record<EmblemId | LockedEmblemId, string> = {
  "orbita-75": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Órbita 75 %\"><title>Órbita 75 %</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#1F2C12\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#C8F169\" stroke-opacity=\"0.22\" stroke-width=\"6\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#C8F169\" stroke-width=\"6\" stroke-linecap=\"round\" pathLength=\"100\" stroke-dasharray=\"75 100\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"8\" fill=\"#C8F169\"/><circle cx=\"60\" cy=\"38\" r=\"3\" fill=\"#C8F169\"/></svg>",
  "orbita-100": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Órbita 100 %\"><title>Órbita 100 %</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#1F2C12\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#C8F169\" stroke-opacity=\"0.22\" stroke-width=\"6\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#C8F169\" stroke-width=\"6\" stroke-linecap=\"round\" pathLength=\"100\" stroke-dasharray=\"100 0\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"8\" fill=\"#C8F169\"/><circle cx=\"60\" cy=\"38\" r=\"3\" fill=\"#C8F169\"/></svg>",
  "ascenso-10": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Ascenso +10 %\"><title>Ascenso +10 %</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#2E1E12\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FFB27A\" stroke-opacity=\"0.22\" stroke-width=\"6\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FFB27A\" stroke-width=\"6\" stroke-linecap=\"round\" pathLength=\"100\" stroke-dasharray=\"50 100\" transform=\"rotate(-90 48 48)\"/><path d=\"M48 36v24M38 46l10-10 10 10\" fill=\"none\" stroke=\"#FFB27A\" stroke-width=\"4.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>",
  "ascenso-25": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Ascenso +25 %\"><title>Ascenso +25 %</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#2E1E12\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FFB27A\" stroke-opacity=\"0.22\" stroke-width=\"6\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FFB27A\" stroke-width=\"6\" stroke-linecap=\"round\" pathLength=\"100\" stroke-dasharray=\"100 0\" transform=\"rotate(-90 48 48)\"/><path d=\"M48 36v24M38 46l10-10 10 10\" fill=\"none\" stroke=\"#FFB27A\" stroke-width=\"4.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>",
  "a-un-paso-1": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"A un paso · 1\"><title>A un paso · 1</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#263023\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#F4F6EF\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"28.33 71.67\" stroke-dashoffset=\"-2.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#F4F6EF\" stroke-opacity=\"0.22\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"28.33 71.67\" stroke-dashoffset=\"-35.83\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#F4F6EF\" stroke-opacity=\"0.22\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"28.33 71.67\" stroke-dashoffset=\"-69.17\" transform=\"rotate(-90 48 48)\"/><path d=\"M36 58h8v-8h8v-8h8\" fill=\"none\" stroke=\"#F4F6EF\" stroke-width=\"4.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"60\" cy=\"36\" r=\"2.6\" fill=\"#F4F6EF\"/></svg>",
  "a-un-paso-2": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"A un paso · 2\"><title>A un paso · 2</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#263023\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#F4F6EF\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"28.33 71.67\" stroke-dashoffset=\"-2.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#F4F6EF\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"28.33 71.67\" stroke-dashoffset=\"-35.83\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#F4F6EF\" stroke-opacity=\"0.22\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"28.33 71.67\" stroke-dashoffset=\"-69.17\" transform=\"rotate(-90 48 48)\"/><path d=\"M36 58h8v-8h8v-8h8\" fill=\"none\" stroke=\"#F4F6EF\" stroke-width=\"4.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"60\" cy=\"36\" r=\"2.6\" fill=\"#F4F6EF\"/></svg>",
  "a-un-paso-3": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"A un paso · 3\"><title>A un paso · 3</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#263023\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#F4F6EF\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"28.33 71.67\" stroke-dashoffset=\"-2.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#F4F6EF\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"28.33 71.67\" stroke-dashoffset=\"-35.83\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#F4F6EF\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"28.33 71.67\" stroke-dashoffset=\"-69.17\" transform=\"rotate(-90 48 48)\"/><path d=\"M36 58h8v-8h8v-8h8\" fill=\"none\" stroke=\"#F4F6EF\" stroke-width=\"4.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"60\" cy=\"36\" r=\"2.6\" fill=\"#F4F6EF\"/></svg>",
  "enlace-101": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Enlace · puesto 101 o posterior\"><title>Enlace · puesto 101 o posterior</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#2E1622\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-2.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"0.22\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-27.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"0.22\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-52.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"0.22\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-77.50\" transform=\"rotate(-90 48 48)\"/><g fill=\"none\" stroke=\"#FF9EC4\" stroke-width=\"4\" stroke-linecap=\"round\"><rect x=\"33\" y=\"42\" width=\"18\" height=\"12\" rx=\"6\"/><rect x=\"45\" y=\"42\" width=\"18\" height=\"12\" rx=\"6\"/></g></svg>",
  "enlace-11-100": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Enlace · puestos 11 a 100\"><title>Enlace · puestos 11 a 100</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#2E1622\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-2.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-27.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"0.22\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-52.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"0.22\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-77.50\" transform=\"rotate(-90 48 48)\"/><g fill=\"none\" stroke=\"#FF9EC4\" stroke-width=\"4\" stroke-linecap=\"round\"><rect x=\"33\" y=\"42\" width=\"18\" height=\"12\" rx=\"6\"/><rect x=\"45\" y=\"42\" width=\"18\" height=\"12\" rx=\"6\"/></g></svg>",
  "enlace-2-10": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Enlace · puestos 2 a 10\"><title>Enlace · puestos 2 a 10</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#2E1622\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-2.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-27.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-52.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"0.22\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-77.50\" transform=\"rotate(-90 48 48)\"/><g fill=\"none\" stroke=\"#FF9EC4\" stroke-width=\"4\" stroke-linecap=\"round\"><rect x=\"33\" y=\"42\" width=\"18\" height=\"12\" rx=\"6\"/><rect x=\"45\" y=\"42\" width=\"18\" height=\"12\" rx=\"6\"/></g></svg>",
  "enlace-1": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Enlace · primer puesto\"><title>Enlace · primer puesto</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#2E1622\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-2.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-27.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-52.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FF9EC4\" stroke-opacity=\"1\" stroke-width=\"6\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-77.50\" transform=\"rotate(-90 48 48)\"/><g fill=\"none\" stroke=\"#FF9EC4\" stroke-width=\"4\" stroke-linecap=\"round\"><rect x=\"33\" y=\"42\" width=\"18\" height=\"12\" rx=\"6\"/><rect x=\"45\" y=\"42\" width=\"18\" height=\"12\" rx=\"6\"/></g></svg>",
  "constelacion-3": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Constelación 3\"><title>Constelación 3</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#0F2A26\"/><path d=\"M48 12.8L49.344 15.656L52.2 17L49.344 18.344L48 21.2L46.656 18.344L43.8 17L46.656 15.656Z\" fill=\"#7FE3D0\"/><path d=\"M56.02 13.86L57.364000000000004 16.715999999999998L60.220000000000006 18.06L57.364000000000004 19.404L56.02 22.259999999999998L54.676 19.404L51.82 18.06L54.676 16.715999999999998Z\" fill=\"#7FE3D0\"/><path d=\"M63.5 16.95L64.844 19.805999999999997L67.7 21.15L64.844 22.494L63.5 25.349999999999998L62.156 22.494L59.3 21.15L62.156 19.805999999999997Z\" fill=\"#7FE3D0\"/><circle cx=\"69.92\" cy=\"26.08\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"74.85\" cy=\"32.5\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"77.94\" cy=\"39.98\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"79\" cy=\"48\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"77.94\" cy=\"56.02\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"74.85\" cy=\"63.5\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"69.92\" cy=\"69.92\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"63.5\" cy=\"74.85\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"56.02\" cy=\"77.94\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"48\" cy=\"79\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"39.98\" cy=\"77.94\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"32.5\" cy=\"74.85\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"26.08\" cy=\"69.92\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"21.15\" cy=\"63.5\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"18.06\" cy=\"56.02\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"17\" cy=\"48\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"18.06\" cy=\"39.98\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"21.15\" cy=\"32.5\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"26.08\" cy=\"26.08\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"32.5\" cy=\"21.15\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"39.98\" cy=\"18.06\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><path d=\"M48 38L51.2 44.8L58 48L51.2 51.2L48 58L44.8 51.2L38 48L44.8 44.8Z\" fill=\"#7FE3D0\"/></svg>",
  "constelacion-6": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Constelación 6\"><title>Constelación 6</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#0F2A26\"/><path d=\"M48 12.8L49.344 15.656L52.2 17L49.344 18.344L48 21.2L46.656 18.344L43.8 17L46.656 15.656Z\" fill=\"#7FE3D0\"/><path d=\"M56.02 13.86L57.364000000000004 16.715999999999998L60.220000000000006 18.06L57.364000000000004 19.404L56.02 22.259999999999998L54.676 19.404L51.82 18.06L54.676 16.715999999999998Z\" fill=\"#7FE3D0\"/><path d=\"M63.5 16.95L64.844 19.805999999999997L67.7 21.15L64.844 22.494L63.5 25.349999999999998L62.156 22.494L59.3 21.15L62.156 19.805999999999997Z\" fill=\"#7FE3D0\"/><path d=\"M69.92 21.88L71.264 24.735999999999997L74.12 26.08L71.264 27.424L69.92 30.279999999999998L68.57600000000001 27.424L65.72 26.08L68.57600000000001 24.735999999999997Z\" fill=\"#7FE3D0\"/><path d=\"M74.85 28.3L76.19399999999999 31.156L79.05 32.5L76.19399999999999 33.844L74.85 36.7L73.506 33.844L70.64999999999999 32.5L73.506 31.156Z\" fill=\"#7FE3D0\"/><path d=\"M77.94 35.779999999999994L79.28399999999999 38.635999999999996L82.14 39.98L79.28399999999999 41.324L77.94 44.18L76.596 41.324L73.74 39.98L76.596 38.635999999999996Z\" fill=\"#7FE3D0\"/><circle cx=\"79\" cy=\"48\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"77.94\" cy=\"56.02\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"74.85\" cy=\"63.5\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"69.92\" cy=\"69.92\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"63.5\" cy=\"74.85\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"56.02\" cy=\"77.94\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"48\" cy=\"79\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"39.98\" cy=\"77.94\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"32.5\" cy=\"74.85\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"26.08\" cy=\"69.92\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"21.15\" cy=\"63.5\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"18.06\" cy=\"56.02\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"17\" cy=\"48\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"18.06\" cy=\"39.98\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"21.15\" cy=\"32.5\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"26.08\" cy=\"26.08\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"32.5\" cy=\"21.15\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"39.98\" cy=\"18.06\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><path d=\"M48 38L51.2 44.8L58 48L51.2 51.2L48 58L44.8 51.2L38 48L44.8 44.8Z\" fill=\"#7FE3D0\"/></svg>",
  "constelacion-12": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Constelación 12\"><title>Constelación 12</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#0F2A26\"/><path d=\"M48 12.8L49.344 15.656L52.2 17L49.344 18.344L48 21.2L46.656 18.344L43.8 17L46.656 15.656Z\" fill=\"#7FE3D0\"/><path d=\"M56.02 13.86L57.364000000000004 16.715999999999998L60.220000000000006 18.06L57.364000000000004 19.404L56.02 22.259999999999998L54.676 19.404L51.82 18.06L54.676 16.715999999999998Z\" fill=\"#7FE3D0\"/><path d=\"M63.5 16.95L64.844 19.805999999999997L67.7 21.15L64.844 22.494L63.5 25.349999999999998L62.156 22.494L59.3 21.15L62.156 19.805999999999997Z\" fill=\"#7FE3D0\"/><path d=\"M69.92 21.88L71.264 24.735999999999997L74.12 26.08L71.264 27.424L69.92 30.279999999999998L68.57600000000001 27.424L65.72 26.08L68.57600000000001 24.735999999999997Z\" fill=\"#7FE3D0\"/><path d=\"M74.85 28.3L76.19399999999999 31.156L79.05 32.5L76.19399999999999 33.844L74.85 36.7L73.506 33.844L70.64999999999999 32.5L73.506 31.156Z\" fill=\"#7FE3D0\"/><path d=\"M77.94 35.779999999999994L79.28399999999999 38.635999999999996L82.14 39.98L79.28399999999999 41.324L77.94 44.18L76.596 41.324L73.74 39.98L76.596 38.635999999999996Z\" fill=\"#7FE3D0\"/><path d=\"M79 43.8L80.344 46.656L83.2 48L80.344 49.344L79 52.2L77.656 49.344L74.8 48L77.656 46.656Z\" fill=\"#7FE3D0\"/><path d=\"M77.94 51.82L79.28399999999999 54.676L82.14 56.02L79.28399999999999 57.364000000000004L77.94 60.220000000000006L76.596 57.364000000000004L73.74 56.02L76.596 54.676Z\" fill=\"#7FE3D0\"/><path d=\"M74.85 59.3L76.19399999999999 62.156L79.05 63.5L76.19399999999999 64.844L74.85 67.7L73.506 64.844L70.64999999999999 63.5L73.506 62.156Z\" fill=\"#7FE3D0\"/><path d=\"M69.92 65.72L71.264 68.57600000000001L74.12 69.92L71.264 71.264L69.92 74.12L68.57600000000001 71.264L65.72 69.92L68.57600000000001 68.57600000000001Z\" fill=\"#7FE3D0\"/><path d=\"M63.5 70.64999999999999L64.844 73.506L67.7 74.85L64.844 76.19399999999999L63.5 79.05L62.156 76.19399999999999L59.3 74.85L62.156 73.506Z\" fill=\"#7FE3D0\"/><path d=\"M56.02 73.74L57.364000000000004 76.596L60.220000000000006 77.94L57.364000000000004 79.28399999999999L56.02 82.14L54.676 79.28399999999999L51.82 77.94L54.676 76.596Z\" fill=\"#7FE3D0\"/><circle cx=\"48\" cy=\"79\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"39.98\" cy=\"77.94\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"32.5\" cy=\"74.85\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"26.08\" cy=\"69.92\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"21.15\" cy=\"63.5\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"18.06\" cy=\"56.02\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"17\" cy=\"48\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"18.06\" cy=\"39.98\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"21.15\" cy=\"32.5\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"26.08\" cy=\"26.08\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"32.5\" cy=\"21.15\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"39.98\" cy=\"18.06\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><path d=\"M48 38L51.2 44.8L58 48L51.2 51.2L48 58L44.8 51.2L38 48L44.8 44.8Z\" fill=\"#7FE3D0\"/></svg>",
  "constelacion-24": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Constelación 24\"><title>Constelación 24</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#0F2A26\"/><path d=\"M48 12.8L49.344 15.656L52.2 17L49.344 18.344L48 21.2L46.656 18.344L43.8 17L46.656 15.656Z\" fill=\"#7FE3D0\"/><path d=\"M56.02 13.86L57.364000000000004 16.715999999999998L60.220000000000006 18.06L57.364000000000004 19.404L56.02 22.259999999999998L54.676 19.404L51.82 18.06L54.676 16.715999999999998Z\" fill=\"#7FE3D0\"/><path d=\"M63.5 16.95L64.844 19.805999999999997L67.7 21.15L64.844 22.494L63.5 25.349999999999998L62.156 22.494L59.3 21.15L62.156 19.805999999999997Z\" fill=\"#7FE3D0\"/><path d=\"M69.92 21.88L71.264 24.735999999999997L74.12 26.08L71.264 27.424L69.92 30.279999999999998L68.57600000000001 27.424L65.72 26.08L68.57600000000001 24.735999999999997Z\" fill=\"#7FE3D0\"/><path d=\"M74.85 28.3L76.19399999999999 31.156L79.05 32.5L76.19399999999999 33.844L74.85 36.7L73.506 33.844L70.64999999999999 32.5L73.506 31.156Z\" fill=\"#7FE3D0\"/><path d=\"M77.94 35.779999999999994L79.28399999999999 38.635999999999996L82.14 39.98L79.28399999999999 41.324L77.94 44.18L76.596 41.324L73.74 39.98L76.596 38.635999999999996Z\" fill=\"#7FE3D0\"/><path d=\"M79 43.8L80.344 46.656L83.2 48L80.344 49.344L79 52.2L77.656 49.344L74.8 48L77.656 46.656Z\" fill=\"#7FE3D0\"/><path d=\"M77.94 51.82L79.28399999999999 54.676L82.14 56.02L79.28399999999999 57.364000000000004L77.94 60.220000000000006L76.596 57.364000000000004L73.74 56.02L76.596 54.676Z\" fill=\"#7FE3D0\"/><path d=\"M74.85 59.3L76.19399999999999 62.156L79.05 63.5L76.19399999999999 64.844L74.85 67.7L73.506 64.844L70.64999999999999 63.5L73.506 62.156Z\" fill=\"#7FE3D0\"/><path d=\"M69.92 65.72L71.264 68.57600000000001L74.12 69.92L71.264 71.264L69.92 74.12L68.57600000000001 71.264L65.72 69.92L68.57600000000001 68.57600000000001Z\" fill=\"#7FE3D0\"/><path d=\"M63.5 70.64999999999999L64.844 73.506L67.7 74.85L64.844 76.19399999999999L63.5 79.05L62.156 76.19399999999999L59.3 74.85L62.156 73.506Z\" fill=\"#7FE3D0\"/><path d=\"M56.02 73.74L57.364000000000004 76.596L60.220000000000006 77.94L57.364000000000004 79.28399999999999L56.02 82.14L54.676 79.28399999999999L51.82 77.94L54.676 76.596Z\" fill=\"#7FE3D0\"/><path d=\"M48 74.8L49.344 77.656L52.2 79L49.344 80.344L48 83.2L46.656 80.344L43.8 79L46.656 77.656Z\" fill=\"#7FE3D0\"/><path d=\"M39.98 73.74L41.324 76.596L44.18 77.94L41.324 79.28399999999999L39.98 82.14L38.635999999999996 79.28399999999999L35.779999999999994 77.94L38.635999999999996 76.596Z\" fill=\"#7FE3D0\"/><path d=\"M32.5 70.64999999999999L33.844 73.506L36.7 74.85L33.844 76.19399999999999L32.5 79.05L31.156 76.19399999999999L28.3 74.85L31.156 73.506Z\" fill=\"#7FE3D0\"/><path d=\"M26.08 65.72L27.424 68.57600000000001L30.279999999999998 69.92L27.424 71.264L26.08 74.12L24.735999999999997 71.264L21.88 69.92L24.735999999999997 68.57600000000001Z\" fill=\"#7FE3D0\"/><path d=\"M21.15 59.3L22.494 62.156L25.349999999999998 63.5L22.494 64.844L21.15 67.7L19.805999999999997 64.844L16.95 63.5L19.805999999999997 62.156Z\" fill=\"#7FE3D0\"/><path d=\"M18.06 51.82L19.404 54.676L22.259999999999998 56.02L19.404 57.364000000000004L18.06 60.220000000000006L16.715999999999998 57.364000000000004L13.86 56.02L16.715999999999998 54.676Z\" fill=\"#7FE3D0\"/><path d=\"M17 43.8L18.344 46.656L21.2 48L18.344 49.344L17 52.2L15.656 49.344L12.8 48L15.656 46.656Z\" fill=\"#7FE3D0\"/><path d=\"M18.06 35.779999999999994L19.404 38.635999999999996L22.259999999999998 39.98L19.404 41.324L18.06 44.18L16.715999999999998 41.324L13.86 39.98L16.715999999999998 38.635999999999996Z\" fill=\"#7FE3D0\"/><path d=\"M21.15 28.3L22.494 31.156L25.349999999999998 32.5L22.494 33.844L21.15 36.7L19.805999999999997 33.844L16.95 32.5L19.805999999999997 31.156Z\" fill=\"#7FE3D0\"/><path d=\"M26.08 21.88L27.424 24.735999999999997L30.279999999999998 26.08L27.424 27.424L26.08 30.279999999999998L24.735999999999997 27.424L21.88 26.08L24.735999999999997 24.735999999999997Z\" fill=\"#7FE3D0\"/><path d=\"M32.5 16.95L33.844 19.805999999999997L36.7 21.15L33.844 22.494L32.5 25.349999999999998L31.156 22.494L28.3 21.15L31.156 19.805999999999997Z\" fill=\"#7FE3D0\"/><path d=\"M39.98 13.86L41.324 16.715999999999998L44.18 18.06L41.324 19.404L39.98 22.259999999999998L38.635999999999996 19.404L35.779999999999994 18.06L38.635999999999996 16.715999999999998Z\" fill=\"#7FE3D0\"/><path d=\"M48 38L51.2 44.8L58 48L51.2 51.2L48 58L44.8 51.2L38 48L44.8 44.8Z\" fill=\"#7FE3D0\"/></svg>",
  "constelacion-comodin-ejemplo": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Constelación con comodín (ejemplo)\"><title>Constelación con comodín (ejemplo)</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#0F2A26\"/><path d=\"M48 12.8L49.344 15.656L52.2 17L49.344 18.344L48 21.2L46.656 18.344L43.8 17L46.656 15.656Z\" fill=\"#7FE3D0\"/><path d=\"M56.02 13.86L57.364000000000004 16.715999999999998L60.220000000000006 18.06L57.364000000000004 19.404L56.02 22.259999999999998L54.676 19.404L51.82 18.06L54.676 16.715999999999998Z\" fill=\"#7FE3D0\"/><path d=\"M63.5 16.95L64.844 19.805999999999997L67.7 21.15L64.844 22.494L63.5 25.349999999999998L62.156 22.494L59.3 21.15L62.156 19.805999999999997Z\" fill=\"#7FE3D0\"/><path d=\"M69.92 21.88L71.264 24.735999999999997L74.12 26.08L71.264 27.424L69.92 30.279999999999998L68.57600000000001 27.424L65.72 26.08L68.57600000000001 24.735999999999997Z\" fill=\"#7FE3D0\"/><path d=\"M74.85 28.3L76.19399999999999 31.156L79.05 32.5L76.19399999999999 33.844L74.85 36.7L73.506 33.844L70.64999999999999 32.5L73.506 31.156Z\" fill=\"#7FE3D0\"/><path d=\"M77.94 35.779999999999994L79.28399999999999 38.635999999999996L82.14 39.98L79.28399999999999 41.324L77.94 44.18L76.596 41.324L73.74 39.98L76.596 38.635999999999996Z\" fill=\"#7FE3D0\"/><circle cx=\"79\" cy=\"48\" r=\"2.6\" fill=\"none\" stroke=\"#7FE3D0\" stroke-width=\"1.4\"/><path d=\"M77.94 51.82L79.28399999999999 54.676L82.14 56.02L79.28399999999999 57.364000000000004L77.94 60.220000000000006L76.596 57.364000000000004L73.74 56.02L76.596 54.676Z\" fill=\"#7FE3D0\"/><path d=\"M74.85 59.3L76.19399999999999 62.156L79.05 63.5L76.19399999999999 64.844L74.85 67.7L73.506 64.844L70.64999999999999 63.5L73.506 62.156Z\" fill=\"#7FE3D0\"/><path d=\"M69.92 65.72L71.264 68.57600000000001L74.12 69.92L71.264 71.264L69.92 74.12L68.57600000000001 71.264L65.72 69.92L68.57600000000001 68.57600000000001Z\" fill=\"#7FE3D0\"/><path d=\"M63.5 70.64999999999999L64.844 73.506L67.7 74.85L64.844 76.19399999999999L63.5 79.05L62.156 76.19399999999999L59.3 74.85L62.156 73.506Z\" fill=\"#7FE3D0\"/><path d=\"M56.02 73.74L57.364000000000004 76.596L60.220000000000006 77.94L57.364000000000004 79.28399999999999L56.02 82.14L54.676 79.28399999999999L51.82 77.94L54.676 76.596Z\" fill=\"#7FE3D0\"/><circle cx=\"48\" cy=\"79\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"39.98\" cy=\"77.94\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"32.5\" cy=\"74.85\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"26.08\" cy=\"69.92\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"21.15\" cy=\"63.5\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"18.06\" cy=\"56.02\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"17\" cy=\"48\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"18.06\" cy=\"39.98\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"21.15\" cy=\"32.5\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"26.08\" cy=\"26.08\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"32.5\" cy=\"21.15\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><circle cx=\"39.98\" cy=\"18.06\" r=\"1.5\" fill=\"#7FE3D0\" fill-opacity=\"0.3\"/><path d=\"M48 38L51.2 44.8L58 48L51.2 51.2L48 58L44.8 51.2L38 48L44.8 44.8Z\" fill=\"#7FE3D0\"/></svg>",
  "punto-de-partida": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Punto de partida\"><title>Punto de partida</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#1F2C12\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#C8F169\" stroke-opacity=\"0.22\" stroke-width=\"6\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#C8F169\" stroke-width=\"6\" stroke-linecap=\"round\" pathLength=\"100\" stroke-dasharray=\"100 0\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"6.5\" fill=\"#C8F169\"/><path d=\"M48 19v9\" stroke=\"#C8F169\" stroke-width=\"4\" stroke-linecap=\"round\"/></svg>",
  "salto": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Salto\"><title>Salto</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#2E1E12\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FFB27A\" stroke-opacity=\"0.22\" stroke-width=\"6\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#FFB27A\" stroke-width=\"6\" stroke-linecap=\"round\" pathLength=\"100\" stroke-dasharray=\"100 0\" transform=\"rotate(-90 48 48)\"/><path d=\"M34 58c4-16 20-20 26-10\" fill=\"none\" stroke=\"#FFB27A\" stroke-width=\"4.5\" stroke-linecap=\"round\"/><path d=\"M56 42l5 6-7 2\" fill=\"none\" stroke=\"#FFB27A\" stroke-width=\"4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>",
  "fundador": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Fundador\"><title>Fundador</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#10160F\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#C8F169\" stroke-width=\"4\"/><circle cx=\"48\" cy=\"48\" r=\"24\" fill=\"none\" stroke=\"#F4F6EF\" stroke-width=\"1.5\" stroke-opacity=\"0.7\"/><path d=\"M48 35l11 11-11 11-11-11z\" fill=\"#C8F169\"/><path d=\"M38 62h20\" stroke=\"#F4F6EF\" stroke-width=\"3\" stroke-linecap=\"round\"/></svg>",
  "fundador-edicion-ejemplo": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Fundador BETA, edición 0042\"><title>Fundador BETA, edición 0042</title><defs><path id=\"fundador-arco-ejemplo\" d=\"M 48 48 m -36 0 a 36 36 0 1 1 72 0 a 36 36 0 1 1 -72 0\"/></defs><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#10160F\"/><circle cx=\"48\" cy=\"48\" r=\"25\" fill=\"none\" stroke=\"#C8F169\" stroke-width=\"3\"/><text font-family=\"'Space Grotesk', Inter, sans-serif\" font-size=\"8.5\" font-weight=\"700\" letter-spacing=\"1.6\" fill=\"#F4F6EF\"><textPath href=\"#fundador-arco-ejemplo\" startOffset=\"25%\" text-anchor=\"middle\">FUNDADOR · BETA</textPath></text><path d=\"M48 31l9 9-9 9-9-9z\" fill=\"#C8F169\"/><text x=\"48\" y=\"63\" text-anchor=\"middle\" font-family=\"'Space Grotesk', Inter, sans-serif\" font-size=\"9.5\" font-weight=\"700\" fill=\"#F4F6EF\">Nº 0042</text></svg>",
  "temporada-plantilla": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Temporada (plantilla de campaña)\"><title>Temporada (plantilla de campaña)</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#10160F\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#C8F169\" stroke-width=\"3\" stroke-dasharray=\"2 4\" stroke-linecap=\"round\"/><rect x=\"30\" y=\"38\" width=\"36\" height=\"20\" rx=\"6\" fill=\"none\" stroke=\"#F4F6EF\" stroke-width=\"1.5\" stroke-dasharray=\"3 3\"/><text x=\"48\" y=\"51\" text-anchor=\"middle\" font-family=\"Inter, sans-serif\" font-size=\"7.5\" font-weight=\"600\" fill=\"#F4F6EF\">MARCA</text><text x=\"48\" y=\"72\" text-anchor=\"middle\" font-family=\"'Space Grotesk', Inter, sans-serif\" font-size=\"7\" font-weight=\"700\" letter-spacing=\"1.2\" fill=\"#C8F169\">TEMPORADA</text></svg>",
  "temporada-reto-testnet": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Temporada · Reto de testnet\"><title>Temporada · Reto de testnet</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#10160F\"/><line x1=\"48\" y1=\"20\" x2=\"48\" y2=\"14\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"53.82\" y1=\"20.61\" x2=\"55.07\" y2=\"14.74\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"59.39\" y1=\"22.42\" x2=\"61.83\" y2=\"16.94\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"64.46\" y1=\"25.35\" x2=\"67.98\" y2=\"20.49\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"68.81\" y1=\"29.26\" x2=\"73.27\" y2=\"25.25\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"72.25\" y1=\"34\" x2=\"77.44\" y2=\"31\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"74.63\" y1=\"39.35\" x2=\"80.34\" y2=\"37.49\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"75.85\" y1=\"45.07\" x2=\"81.81\" y2=\"44.45\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"75.85\" y1=\"50.93\" x2=\"81.81\" y2=\"51.55\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"74.63\" y1=\"56.65\" x2=\"80.34\" y2=\"58.51\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"72.25\" y1=\"62\" x2=\"77.44\" y2=\"65\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"68.81\" y1=\"66.74\" x2=\"73.27\" y2=\"70.75\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"64.46\" y1=\"70.65\" x2=\"67.98\" y2=\"75.51\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"59.39\" y1=\"73.58\" x2=\"61.83\" y2=\"79.06\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"53.82\" y1=\"75.39\" x2=\"55.07\" y2=\"81.26\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"48\" y1=\"76\" x2=\"48\" y2=\"82\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"42.18\" y1=\"75.39\" x2=\"40.93\" y2=\"81.26\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"36.61\" y1=\"73.58\" x2=\"34.17\" y2=\"79.06\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"31.54\" y1=\"70.65\" x2=\"28.02\" y2=\"75.51\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"27.19\" y1=\"66.74\" x2=\"22.73\" y2=\"70.75\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"23.75\" y1=\"62\" x2=\"18.56\" y2=\"65\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"21.37\" y1=\"56.65\" x2=\"15.66\" y2=\"58.51\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"20.15\" y1=\"50.93\" x2=\"14.19\" y2=\"51.55\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"20.15\" y1=\"45.07\" x2=\"14.19\" y2=\"44.45\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"21.37\" y1=\"39.35\" x2=\"15.66\" y2=\"37.49\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"23.75\" y1=\"34\" x2=\"18.56\" y2=\"31\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"27.19\" y1=\"29.26\" x2=\"22.73\" y2=\"25.25\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"31.54\" y1=\"25.35\" x2=\"28.02\" y2=\"20.49\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"36.61\" y1=\"22.42\" x2=\"34.17\" y2=\"16.94\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><line x1=\"42.18\" y1=\"20.61\" x2=\"40.93\" y2=\"14.74\" stroke=\"#C8F169\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><text x=\"48\" y=\"54\" text-anchor=\"middle\" font-family=\"'Space Grotesk', Inter, sans-serif\" font-size=\"22\" font-weight=\"700\" fill=\"#F4F6EF\">30</text><text x=\"48\" y=\"66\" text-anchor=\"middle\" font-family=\"Inter, sans-serif\" font-size=\"6.5\" font-weight=\"700\" letter-spacing=\"1.4\" fill=\"#C8F169\">TESTNET</text></svg>",
  "orbita-bloqueado": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Órbita 75 % (aún no conseguido)\"><title>Órbita 75 % (aún no conseguido)</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#141B13\" stroke=\"#3A4636\" stroke-width=\"2\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#7D8978\" stroke-opacity=\"0.55\" stroke-width=\"2\" stroke-dasharray=\"3 5\"/><circle cx=\"48\" cy=\"48\" r=\"8\" fill=\"none\" stroke=\"#7D8978\" stroke-width=\"2\"/><circle cx=\"60\" cy=\"38\" r=\"2.5\" fill=\"none\" stroke=\"#7D8978\" stroke-width=\"1.6\"/></svg>",
  "ascenso-bloqueado": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Ascenso +10 % (aún no conseguido)\"><title>Ascenso +10 % (aún no conseguido)</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#141B13\" stroke=\"#3A4636\" stroke-width=\"2\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#7D8978\" stroke-opacity=\"0.55\" stroke-width=\"2\" stroke-dasharray=\"3 5\"/><path d=\"M48 36v24M38 46l10-10 10 10\" fill=\"none\" stroke=\"#7D8978\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>",
  "a-un-paso-bloqueado": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"A un paso · 1 (aún no conseguido)\"><title>A un paso · 1 (aún no conseguido)</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#141B13\" stroke=\"#3A4636\" stroke-width=\"2\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#7D8978\" stroke-opacity=\"0.55\" stroke-width=\"2\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"28.33 71.67\" stroke-dashoffset=\"-2.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#7D8978\" stroke-opacity=\"0.55\" stroke-width=\"2\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"28.33 71.67\" stroke-dashoffset=\"-35.83\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#7D8978\" stroke-opacity=\"0.55\" stroke-width=\"2\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"28.33 71.67\" stroke-dashoffset=\"-69.17\" transform=\"rotate(-90 48 48)\"/><path d=\"M36 58h8v-8h8v-8h8\" fill=\"none\" stroke=\"#7D8978\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>",
  "enlace-bloqueado": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Enlace · puesto 101 o posterior (aún no conseguido)\"><title>Enlace · puesto 101 o posterior (aún no conseguido)</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#141B13\" stroke=\"#3A4636\" stroke-width=\"2\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#7D8978\" stroke-opacity=\"0.55\" stroke-width=\"2\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-2.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#7D8978\" stroke-opacity=\"0.55\" stroke-width=\"2\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-27.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#7D8978\" stroke-opacity=\"0.55\" stroke-width=\"2\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-52.50\" transform=\"rotate(-90 48 48)\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#7D8978\" stroke-opacity=\"0.55\" stroke-width=\"2\" stroke-linecap=\"butt\" pathLength=\"100\" stroke-dasharray=\"20.00 80.00\" stroke-dashoffset=\"-77.50\" transform=\"rotate(-90 48 48)\"/><g fill=\"none\" stroke=\"#7D8978\" stroke-width=\"2\" stroke-linecap=\"round\"><rect x=\"33\" y=\"42\" width=\"18\" height=\"12\" rx=\"6\"/><rect x=\"45\" y=\"42\" width=\"18\" height=\"12\" rx=\"6\"/></g></svg>",
  "constelacion-bloqueado": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Constelación 3 (aún no conseguido)\"><title>Constelación 3 (aún no conseguido)</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#141B13\" stroke=\"#3A4636\" stroke-width=\"2\"/><circle cx=\"48\" cy=\"17\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"56.02\" cy=\"18.06\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"63.5\" cy=\"21.15\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"69.92\" cy=\"26.08\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"74.85\" cy=\"32.5\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"77.94\" cy=\"39.98\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"79\" cy=\"48\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"77.94\" cy=\"56.02\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"74.85\" cy=\"63.5\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"69.92\" cy=\"69.92\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"63.5\" cy=\"74.85\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"56.02\" cy=\"77.94\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"48\" cy=\"79\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"39.98\" cy=\"77.94\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"32.5\" cy=\"74.85\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"26.08\" cy=\"69.92\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"21.15\" cy=\"63.5\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"18.06\" cy=\"56.02\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"17\" cy=\"48\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"18.06\" cy=\"39.98\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"21.15\" cy=\"32.5\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"26.08\" cy=\"26.08\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"32.5\" cy=\"21.15\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><circle cx=\"39.98\" cy=\"18.06\" r=\"1.5\" fill=\"#7D8978\" fill-opacity=\"0.6\"/><path d=\"M48 38L51.2 44.8L58 48L51.2 51.2L48 58L44.8 51.2L38 48L44.8 44.8Z\" fill=\"none\" stroke=\"#7D8978\" stroke-width=\"2\" stroke-linejoin=\"round\"/></svg>",
  "punto-de-partida-bloqueado": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Punto de partida (aún no conseguido)\"><title>Punto de partida (aún no conseguido)</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#141B13\" stroke=\"#3A4636\" stroke-width=\"2\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#7D8978\" stroke-opacity=\"0.55\" stroke-width=\"2\" stroke-dasharray=\"3 5\"/><circle cx=\"48\" cy=\"48\" r=\"6\" fill=\"none\" stroke=\"#7D8978\" stroke-width=\"2\"/><path d=\"M48 20v8\" stroke=\"#7D8978\" stroke-width=\"2\" stroke-linecap=\"round\"/></svg>",
  "salto-bloqueado": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Salto (aún no conseguido)\"><title>Salto (aún no conseguido)</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#141B13\" stroke=\"#3A4636\" stroke-width=\"2\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#7D8978\" stroke-opacity=\"0.55\" stroke-width=\"2\" stroke-dasharray=\"3 5\"/><path d=\"M34 58c4-16 20-20 26-10\" fill=\"none\" stroke=\"#7D8978\" stroke-width=\"2\" stroke-linecap=\"round\"/><path d=\"M56 42l5 6-7 2\" fill=\"none\" stroke=\"#7D8978\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>",
  "fundador-bloqueado": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Fundador (aún no conseguido)\"><title>Fundador (aún no conseguido)</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#141B13\" stroke=\"#3A4636\" stroke-width=\"2\"/><circle cx=\"48\" cy=\"48\" r=\"31\" fill=\"none\" stroke=\"#7D8978\" stroke-opacity=\"0.55\" stroke-width=\"2\" stroke-dasharray=\"3 5\"/><path d=\"M48 35l11 11-11 11-11-11z\" fill=\"none\" stroke=\"#7D8978\" stroke-width=\"2\" stroke-linejoin=\"round\"/></svg>",
  "temporada-bloqueado": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 96 96\" width=\"96\" height=\"96\" role=\"img\" aria-label=\"Temporada · Reto de testnet (aún no conseguido)\"><title>Temporada · Reto de testnet (aún no conseguido)</title><rect x=\"1\" y=\"1\" width=\"94\" height=\"94\" rx=\"26\" fill=\"#141B13\" stroke=\"#3A4636\" stroke-width=\"2\"/><line x1=\"48\" y1=\"20\" x2=\"48\" y2=\"14\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"53.82\" y1=\"20.61\" x2=\"55.07\" y2=\"14.74\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"59.39\" y1=\"22.42\" x2=\"61.83\" y2=\"16.94\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"64.46\" y1=\"25.35\" x2=\"67.98\" y2=\"20.49\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"68.81\" y1=\"29.26\" x2=\"73.27\" y2=\"25.25\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"72.25\" y1=\"34\" x2=\"77.44\" y2=\"31\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"74.63\" y1=\"39.35\" x2=\"80.34\" y2=\"37.49\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"75.85\" y1=\"45.07\" x2=\"81.81\" y2=\"44.45\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"75.85\" y1=\"50.93\" x2=\"81.81\" y2=\"51.55\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"74.63\" y1=\"56.65\" x2=\"80.34\" y2=\"58.51\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"72.25\" y1=\"62\" x2=\"77.44\" y2=\"65\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"68.81\" y1=\"66.74\" x2=\"73.27\" y2=\"70.75\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"64.46\" y1=\"70.65\" x2=\"67.98\" y2=\"75.51\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"59.39\" y1=\"73.58\" x2=\"61.83\" y2=\"79.06\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"53.82\" y1=\"75.39\" x2=\"55.07\" y2=\"81.26\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"48\" y1=\"76\" x2=\"48\" y2=\"82\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"42.18\" y1=\"75.39\" x2=\"40.93\" y2=\"81.26\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"36.61\" y1=\"73.58\" x2=\"34.17\" y2=\"79.06\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"31.54\" y1=\"70.65\" x2=\"28.02\" y2=\"75.51\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"27.19\" y1=\"66.74\" x2=\"22.73\" y2=\"70.75\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"23.75\" y1=\"62\" x2=\"18.56\" y2=\"65\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"21.37\" y1=\"56.65\" x2=\"15.66\" y2=\"58.51\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"20.15\" y1=\"50.93\" x2=\"14.19\" y2=\"51.55\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"20.15\" y1=\"45.07\" x2=\"14.19\" y2=\"44.45\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"21.37\" y1=\"39.35\" x2=\"15.66\" y2=\"37.49\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"23.75\" y1=\"34\" x2=\"18.56\" y2=\"31\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"27.19\" y1=\"29.26\" x2=\"22.73\" y2=\"25.25\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"31.54\" y1=\"25.35\" x2=\"28.02\" y2=\"20.49\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"36.61\" y1=\"22.42\" x2=\"34.17\" y2=\"16.94\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><line x1=\"42.18\" y1=\"20.61\" x2=\"40.93\" y2=\"14.74\" stroke=\"#7D8978\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-opacity=\"0.7\"/><text x=\"48\" y=\"54\" text-anchor=\"middle\" font-family=\"'Space Grotesk', Inter, sans-serif\" font-size=\"22\" font-weight=\"700\" fill=\"none\" stroke=\"#7D8978\" stroke-width=\"1\">30</text><text x=\"48\" y=\"66\" text-anchor=\"middle\" font-family=\"Inter, sans-serif\" font-size=\"6.5\" font-weight=\"700\" letter-spacing=\"1.4\" fill=\"#7D8978\">TESTNET</text></svg>"
};

/** SVG inline del emblema (o de su variante bloqueada) al tamaño indicado. */
export function emblemSvg(id: EmblemId | LockedEmblemId, size = 96): string {
  return SVG[id].replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`);
}

/** Variante bloqueada en paleta clara (para pantallas claras). */
export function lockedLightSvg(id: LockedEmblemId, size = 96): string {
  const d = EMBLEM_LOCKED_COLORS.dark, l = EMBLEM_LOCKED_COLORS.light;
  return emblemSvg(id, size).split(d.line).join(l.line).split(d.bg).join(l.bg).split(d.border).join(l.border);
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

/** Fundador con número de edición. Úsalo a 96 px o más; por debajo, 'fundador'.
 *  Si pintas varios inline en la misma página, pasa un idSuffix único (el textPath usa un id). */
export function fundadorEdicionSvg(edition: string, phase: string, idSuffix = '', size = 160): string {
  return SVG['fundador-edicion-ejemplo']
    .split('fundador-arco-ejemplo').join(`fundador-arco${esc(idSuffix)}`)
    .split('Nº 0042').join(`Nº ${esc(edition)}`)
    .split('FUNDADOR · BETA').join(`FUNDADOR · ${esc(phase)}`)
    .split('edición 0042').join(`edición ${esc(edition)}`)
    .split('Fundador BETA').join(`Fundador ${esc(phase)}`)
    .replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`);
}

/** Nivel de Órbita según el % del plan cumplido (null si no llega al 75 %). */
export const orbitaId = (pct: number): EmblemId | null => (pct >= 100 ? 'orbita-100' : pct >= 75 ? 'orbita-75' : null);
/** Nivel de Ascenso según la mejora frente al mejor de los 3 meses anteriores (null si < 10 %). Exige no tener retiradas netas en esa ventana. */
export const ascensoId = (pct: number): EmblemId | null => (pct >= 25 ? 'ascenso-25' : pct >= 10 ? 'ascenso-10' : null);
/** A un paso según el tercio (3 = el más cercano a clasificar). */
export const aUnPasoId = (tercio: 1 | 2 | 3): EmblemId => `a-un-paso-${tercio}` as EmblemId;
/** Nivel de Enlace según el puesto en el ranking mensual de invitaciones válidas. */
export const enlaceId = (position: number): EmblemId =>
  position <= 1 ? 'enlace-1' : position <= 10 ? 'enlace-2-10' : position <= 100 ? 'enlace-11-100' : 'enlace-101';
/** Constelación más alta alcanzada con una racha de n meses (null si < 3). */
export const constelacionId = (months: number): EmblemId | null =>
  months >= 24 ? 'constelacion-24' : months >= 12 ? 'constelacion-12' : months >= 6 ? 'constelacion-6' : months >= 3 ? 'constelacion-3' : null;
