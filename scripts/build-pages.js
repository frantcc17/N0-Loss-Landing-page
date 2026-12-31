// Genera las páginas secundarias (/faq, /seguridad, /patrocinadores, /guias/...)
// y el sitemap a partir de la portada y de los contenidos de content/.
//
//   npm run build:pages
//
// La portada (frontend/index.html) es la plantilla: de ella se toman la
// cabecera, el menú, la lista de espera, los avisos, el pie y los modales,
// así que un cambio en el menú o en el pie solo se hace allí. Después hay
// que volver a ejecutar este script y subir los archivos generados.
//
// Guías: cada archivo de content/guias/ empieza con un bloque
// <script type="application/json" id="meta">…</script> con sus datos
// (título, descripción, bloque, fechas, preguntas frecuentes, fuentes…)
// seguido del texto del artículo. Para añadir una guía basta con crear
// un archivo nuevo con ese formato.
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FRONTEND = path.join(ROOT, 'frontend');
const CONTENT = path.join(ROOT, 'content');
const SITE = 'https://n0loss.com';
const OG_IMAGE = `${SITE}/og-image.png`;

const AUTHOR = {
  name: 'Francisco Dylan Sánchez Angulo',
  url: 'https://www.linkedin.com/in/francisco-dylan-s%C3%A1nchez-a-939060343/',
};

// ---------------------------------------------------------------------
// Páginas
// ---------------------------------------------------------------------
const PAGES = [
  {
    slug: 'faq',
    content: 'pages/faq.html',
    title: 'Preguntas frecuentes | N0Loss',
    description: 'Dudas sobre N0Loss: cómo funciona el ahorro, de dónde sale lo que genera tu ahorro, cómo funcionan las ligas de constancia, si tu dinero está garantizado y qué riesgos existen.',
    crumb: 'Preguntas frecuentes',
    updated: '2026-11-23',
  },
  {
    slug: 'como-funciona',
    content: 'pages/como-funciona.html',
    title: 'Cómo funciona N0Loss | Ahorro y ligas de constancia',
    description: 'Cómo funciona N0Loss: ahorras, tu dinero genera y lo generado se reparte en ligas que premian la constancia, no el saldo. Reparto, reglas, comparativa y riesgos.',
    crumb: 'Cómo funciona',
    updated: '2026-12-29',
    indentBlankLines: false,
  },
  {
    slug: 'seguridad',
    content: 'pages/seguridad.html',
    title: 'Seguridad y riesgos | N0Loss',
    description: 'Cómo protege N0Loss el sistema (contratos abiertos, auditoría, tope por persona, KYC) y qué riesgos tiene ahorrar en préstamos con garantía a través de DeFindex.',
    crumb: 'Seguridad',
    updated: '2026-11-23',
  },
  {
    slug: 'verificalo',
    content: 'pages/verificalo.html',
    title: 'Verifícalo tú mismo: contratos y transacciones | N0Loss',
    description: 'Comprueba el reto de N0Loss: código público, contratos en Stellar testnet y las transacciones de un ciclo completo, del depósito a la retirada.',
    crumb: 'Verifícalo tú mismo',
    updated: '2026-12-29',
  },
  {
    slug: 'transacciones',
    content: 'pages/transacciones.html',
    title: 'Transacciones del reto en Stellar testnet | N0Loss',
    description: 'Todas las transacciones del reto de N0Loss en Stellar testnet, con enlace al explorador: las de participantes, separadas de las automáticas y las del equipo.',
    crumb: 'Transacciones',
    updated: '2026-12-31',
  },
  {
    slug: 'ligas',
    content: 'pages/ligas.html',
    title: 'Ligas de constancia | N0Loss',
    description: 'Una liga hasta 1.000 € en testnet y beta. En mainnet se prevé ampliar el tope a 6.000 € y abrir dos ligas más, de 1.000 € a 3.000 € y de 3.000 € a 6.000 €.',
    crumb: 'Ligas',
    updated: '2026-12-29',
  },
  {
    slug: 'nosotros',
    content: 'pages/nosotros.html',
    title: 'Equipo y estrategia de producto | N0Loss',
    description: 'Conoce al equipo y la estrategia de producto de N0Loss: N0Loss Save, N0Loss Corporate y N0Loss Protocol.',
    crumb: 'Nosotros',
    updated: '2026-11-23',
  },
  {
    slug: 'confirmar',
    content: 'pages/confirmar.html',
    title: 'Confirma tu email | N0Loss',
    description: 'Confirma tu email para entrar en la lista de espera de N0Loss.',
    crumb: 'Confirmar email',
    updated: '2026-10-20',
    noindex: true,
  },
  {
    slug: 'mi-plaza',
    content: 'pages/mi-plaza.html',
    title: 'Tu plaza en la beta | N0Loss',
    description: 'Consulta tu posición en la cola de la beta de N0Loss y comparte tu enlace de invitación.',
    crumb: 'Tu plaza',
    updated: '2026-10-29',
    noindex: true,
  },
  {
    slug: 'patrocinadores',
    content: 'pages/patrocinadores.html',
    title: 'Colabora con N0Loss | Marcas y hábitos de ahorro',
    description: 'Conoce las colaboraciones B2B que N0Loss diseña para apoyar hábitos de ahorro con retos, ligas de constancia y un futuro catálogo de ofertas. Proyecto en pre-lanzamiento; sin depósitos ni canjes.',
    crumb: 'Patrocinadores',
    updated: '2026-12-29',
  },
];

// Documentos legales con URL propia. El texto está en los modales de frontend/index.html;
// al cambiarlo allí, actualiza aquí la fecha.
const LEGAL_PAGES = [
  {
    slug: 'privacidad',
    modal: 'modal-privacy',
    title: 'Política de privacidad | N0Loss',
    description: 'Qué datos personales trata N0Loss, para qué, con quién los comparte, cuánto tiempo los conserva y cómo ejercer tus derechos.',
    crumb: 'Política de privacidad',
    updated: '2026-12-30',
  },
  {
    slug: 'terminos',
    modal: 'modal-terms',
    title: 'Términos de servicio | N0Loss',
    description: 'Términos de servicio de la web de N0Loss durante el pre-lanzamiento: fines informativos, sin servicios financieros ni depósitos reales.',
    crumb: 'Términos de servicio',
    updated: '2026-12-30',
  },
];

// Llamada a la acción de las guías: el reto de 21 días (registro solo con email, sin código).
const DEMO_CTA_HREF = '/cuenta?next=/reto';
const DEMO_CTA_MICRO = 'Gratis y sin dinero real: usa euros de prueba sin valor en Stellar testnet. Solo necesitas un email, sin código de invitación.';
const DEMO_CTA_TEXT = {
  'euro-digital': 'Mientras se decide el euro digital, puedes probar ya cómo es ahorrar en euros digitales: el reto de N0Loss dura 21 días y cada día equivale a un mes de ahorro.',
  stablecoins: '¿Quieres ver un euro tokenizado funcionando sin arriesgar nada? En el reto de N0Loss ahorras con euros de prueba durante 21 días, y cada día equivale a un mes.',
  ahorro: 'Pon a prueba tu plan de ahorro: en el reto de N0Loss cada día equivale a un mes, y en 21 días ves cómo responde tu constancia.',
  habitos: 'Convierte esta guía en hábito: el reto de N0Loss dura 21 días, cada día equivale a un mes de ahorro y la constancia se premia sin sorteos.',
  'tecnologia-financiera': 'Míralo funcionando: el reto de N0Loss usa contratos inteligentes en Stellar testnet con euros de prueba, y cada cierre se puede verificar en la cadena.',
};

// Bloques temáticos de las guías, en el orden en que se muestran.
const BLOCKS = [
  { id: 'euro-digital', name: 'Euro digital', intro: 'Qué es, cuándo llega y cómo funcionará la moneda digital del Banco Central Europeo.' },
  { id: 'stablecoins', name: 'Stablecoins en euros', intro: 'Las monedas digitales privadas en euros, cómo las regula MiCA y qué riesgos tienen.' },
  { id: 'ahorro', name: 'Euros tokenizados y ahorro', intro: 'Dónde puede rendir el ahorro digital y cómo construir un colchón para imprevistos.' },
  { id: 'habitos', name: 'Hábitos y planificación del ahorro', intro: 'Métodos sencillos, retos y decisiones de comportamiento para ahorrar con continuidad.' },
  { id: 'tecnologia-financiera', name: 'Tecnología e infraestructura financiera', intro: 'Cómo funcionan las finanzas descentralizadas, los activos tokenizados y los sistemas financieros digitales.' },
];

const GUIDES_INDEX = {
  title: 'Guías de ahorro, hábitos y tecnología financiera | N0Loss',
  description: 'Guías prácticas para crear hábitos de ahorro y explicaciones sobre DeFi, Stellar, contratos inteligentes e infraestructura financiera.',
};

const GUIDE_ROADMAP = [
  {
    id: 'adquisicion',
    title: 'Línea A · Adquisición de usuarios',
    intro: 'Guías prácticas para empezar a ahorrar, adaptarlo a cada economía doméstica y mantener el hábito.',
    topics: [
      { title: 'Cómo ahorrar 100 € al mes', slug: 'ahorrar-100-euros-al-mes' },
      { title: 'Cómo crear un fondo de emergencia', slug: 'crear-fondo-emergencia' },
      { title: 'Cómo mantener el hábito de ahorrar', slug: 'mantener-habito-ahorro' },
      { title: 'Retos de ahorro de 30 días', slug: 'reto-ahorro-30-dias' },
      { title: 'Cómo ahorrar con ingresos variables', slug: 'ahorrar-ingresos-variables' },
      { title: 'Cómo organizar el ahorro familiar', slug: 'organizar-ahorro-familiar' },
    ],
  },
  {
    id: 'autoridad',
    title: 'Línea B · Autoridad tecnológica e institucional',
    intro: 'Guías para comprender las tecnologías, los modelos de seguridad y las instituciones de las finanzas digitales.',
    topics: [
      { title: 'DeFi lending en Stellar', slug: 'defi-lending-stellar' },
      { title: 'Arquitectura no custodial', slug: 'arquitectura-no-custodial' },
      { title: 'Economía conductual aplicada al ahorro', slug: 'economia-conductual-ahorro' },
      { title: 'Tokenización de activos monetarios', slug: 'tokenizacion-activos-monetarios' },
      { title: 'Transparencia de contratos inteligentes', slug: 'transparencia-contratos-inteligentes' },
      { title: 'Infraestructura financiera europea', slug: 'infraestructura-financiera-europea' },
    ],
  },
];

// ---------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------
const read = p => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

// Parámetros de la liga (CLAUDE.md: ningún número de la liga se escribe a mano). Se usa la versión
// vigente de la demo (CURRENT_PARAMS_VERSION); v2 se mezcla campo a campo sobre v1 y v3 va completo.
// En el contenido: {{param:quarterly.rungs.0.fromMonths}}, {{param:leagues.0.slotsBps|pct}} o
// {{param:caps.minObjectiveCents|eur}}; con |raw, el número sin formato. Una clave que no existe rompe el build.
const PARAMS = (() => {
  const merge = (a, b) => {
    if (!b || typeof b !== 'object' || Array.isArray(b)) return b;
    const out = { ...a };
    for (const [k, v] of Object.entries(b)) out[k] = merge(a?.[k], v);
    return out;
  };
  const version = /CURRENT_PARAMS_VERSION\s*=\s*'(v\d+)'/.exec(read(path.join(ROOT, 'apps', 'api', 'src', 'demo', 'params.ts')))?.[1];
  if (!version) throw new Error('No encuentro CURRENT_PARAMS_VERSION');
  const v1 = JSON.parse(read(path.join(ROOT, 'config', 'params.v1.json')));
  if (version === 'v1') return v1;
  const current = JSON.parse(read(path.join(ROOT, 'config', `params.${version}.json`)));
  // v3 (modelo trimestral) es un archivo completo: no hereda puntos, emblemas ni cadena de v1.
  return current.model === 'quarterly' ? current : merge(v1, current);
})();
const fmtNum = n => n.toLocaleString('es-ES', { maximumFractionDigits: 2, useGrouping: 'always' });
const withParams = html => html.replace(/\{\{param:([\w.]+)(?:\|(pct|eur|raw|euros|mult10|mult))?\}\}/g, (_m, key, fmt) => {
  const value = key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), PARAMS);
  if (typeof value !== 'number') throw new Error(`Parámetro desconocido en el contenido: ${key}`);
  // raw: el número tal cual, para atributos data-* que lee el script de la web.
  if (fmt === 'raw') return String(value);
  // euros: céntimos como número de euros sin formato, para atributos (3000 → 30).
  if (fmt === 'euros') return String(value / 100);
  // mult: puntos básicos como multiplicador (12500 → «1,25»).
  if (fmt === 'mult') return fmtNum(value / 10000);
  // mult10: puntos básicos aplicados a 10 (6000 → «6»), para el ejemplo de los 10 €.
  if (fmt === 'mult10') return fmtNum(value / 1000);
  if (fmt === 'pct') return `${fmtNum(value / 100)}%`;
  if (fmt === 'eur') return `${fmtNum(value / 100)} €`;
  return fmtNum(value);
});
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const stripTags = s => String(s).replace(/<[^>]+>/g, '');
const write = (rel, html) => {
  const out = path.join(FRONTEND, rel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html.replace(/\n/g, '\r\n'));
  console.log('  ✓', rel);
};
const between = (s, start, end, label) => {
  const a = s.indexOf(start);
  const b = s.indexOf(end, a);
  if (a < 0 || b < 0) throw new Error(`No se encuentra «${label}» en la plantilla`);
  return [a, b + end.length];
};
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const longDate = iso => { const [y, m, d] = iso.split('-').map(Number); return `${d} de ${MONTHS[m - 1]} de ${y}`; };
const readingMinutes = html => Math.max(1, Math.round(stripTags(html).split(/\s+/).filter(Boolean).length / 200));
const indent = (s, n, indentBlankLines = true) =>
  s.replace(indentBlankLines ? /^/gm : /^(?=.)/gm, ' '.repeat(n));

// ---------------------------------------------------------------------
// Guías: lectura de content/guias/*.html
// ---------------------------------------------------------------------
const META_RE = /^\s*<script type="application\/json" id="meta">([\s\S]*?)<\/script>\s*/;
const REQUIRED = ['title', 'h1', 'description', 'lead', 'crumb', 'block', 'order', 'published', 'updated'];

const GUIDES = fs.readdirSync(path.join(CONTENT, 'guias'))
  .filter(f => f.endsWith('.html'))
  .map(f => {
    const raw = withParams(read(path.join(CONTENT, 'guias', f)));
    const m = raw.match(META_RE);
    if (!m) throw new Error(`content/guias/${f}: falta el bloque <script type="application/json" id="meta">`);
    let meta;
    try { meta = JSON.parse(m[1]); } catch (e) { throw new Error(`content/guias/${f}: JSON de meta inválido (${e.message})`); }
    for (const k of REQUIRED) if (meta[k] === undefined) throw new Error(`content/guias/${f}: falta "${k}" en meta`);
    if (!BLOCKS.some(b => b.id === meta.block)) throw new Error(`content/guias/${f}: bloque desconocido "${meta.block}"`);
    return { slug: f.replace(/\.html$/, ''), body: raw.slice(m[0].length).trim(), faq: [], sources: [], ...meta };
  })
  .sort((a, b) => a.order - b.order);

const PILLAR = GUIDES.find(g => g.pillar);
const bySlug = Object.fromEntries(GUIDES.map(g => [g.slug, g]));
for (const g of GUIDES) {
  if (g.parent && !bySlug[g.parent]) throw new Error(`Guía ${g.slug}: parent "${g.parent}" no existe`);
}
for (const line of GUIDE_ROADMAP) {
  for (const topic of line.topics) {
    if (!bySlug[topic.slug]) throw new Error(`Tema editorial "${topic.title}": guía "${topic.slug}" no existe`);
  }
}

// Sustituye <!-- ARTICLES:bloque --> o <!-- ARTICLES --> del pilar por la lista de artículos.
const articleList = (blockId) => {
  const items = GUIDES.filter(g => !g.pillar && (!blockId || g.block === blockId));
  return `<ul class="pillar-list">\n${items.map(g => `  <li><a href="/guias/${g.slug}">${esc(g.h1)}</a><span>${esc(g.lead)}</span></li>`).join('\n')}\n</ul>`;
};
const expandArticles = body => body
  .replace(/<!-- ARTICLES:([\w-]+) -->/g, (_m, id) => articleList(id))
  .replace(/<!-- ARTICLES -->/g, () => articleList());

// ---------------------------------------------------------------------
// Plantilla a partir de la portada
// ---------------------------------------------------------------------
const index = read(path.join(FRONTEND, 'index.html'));
const [seoA, seoB] = between(index, '  <!-- SEO:START', '<!-- SEO:END -->\n', 'SEO:START/END');
const headBefore = index.slice(0, seoA);
const headAfter = index.slice(seoB, index.indexOf('<body>'));
const bodyOpen = index.indexOf('<body>');
const mainOpen = index.indexOf('  <main>');
const mainClose = index.indexOf('  </main>');
if (bodyOpen < 0 || mainOpen < 0 || mainClose < 0) throw new Error('Plantilla sin <body> o <main>');
let top = index.slice(bodyOpen, mainOpen);
// La portada ya no tiene pantalla de carga; si se recupera, se quita del resto de páginas.
if (top.includes('<!-- LOADER:START')) {
  const [ldA, ldB] = between(top, '  <!-- LOADER:START', '<!-- LOADER:END -->\n', 'LOADER:START/END');
  top = top.slice(0, ldA) + top.slice(ldB);
}
const bottom = index.slice(mainClose)
  .replace(/<!-- HOMEPAGE:(?:REFERRAL-RANKING|AFFILIATE-CODE):START -->[\s\S]*?<!-- HOMEPAGE:(?:REFERRAL-RANKING|AFFILIATE-CODE):END -->\s*/g, '');

// Quita el código de AdSense de la cabecera. Google pide que la página de la política de privacidad
// enlazada en su mensaje de consentimiento no cargue scripts que necesiten ese consentimiento.
function withoutAdSense(html) {
  const [a, b] = between(html, '  <!-- Google AdSense:', 'adsbygoogle.js', 'código de AdSense');
  const end = html.indexOf('</script>\n', b) + '</script>\n'.length;
  return html.slice(0, a) + html.slice(end);
}

// Texto de un modal de la portada, sin el botón de cerrar ni el título, con los apartados como <h2>.
function legalText(id) {
  const [a, b] = between(index, `<div class="modal-bg" id="${id}"`, '\n  </div>\n', id);
  const html = index.slice(a, b);
  const inner = html.slice(html.indexOf('</h3>') + '</h3>'.length, html.lastIndexOf('\n    </div>'))
    .replace(/^\s*<div class="modal-scroll">\n([\s\S]*)\n\s*<\/div>\s*$/, '$1')
    .replace(/<(\/?)h4>/g, '<$1h2>');
  return inner.replace(/^ +/gm, '').trim();
}

function seoBlock({ url, title, description, type, jsonld, noindex }) {
  return `  <!-- Generado por scripts/build-pages.js: no editar a mano -->
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">${noindex ? '\n  <meta name="robots" content="noindex">' : ''}
  <link rel="canonical" href="${url}">
  <meta name="theme-color" content="#10160F">

  <!-- Iconos -->
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/favicon-48.png" type="image/png" sizes="48x48">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="manifest" href="/site.webmanifest">

  <!-- Al compartir en redes (Open Graph / X) -->
  <meta property="og:type" content="${type}">
  <meta property="og:site_name" content="N0Loss">
  <meta property="og:locale" content="es_ES">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:image" content="${OG_IMAGE}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">

  <!-- Datos estructurados para buscadores -->
  <script type="application/ld+json">
${indent(JSON.stringify(jsonld, null, 2), 2)}
  </script>
`;
}

function breadcrumbLd(items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: url })),
  };
}

function renderPage({ url, seo, mainHtml }) {
  return `${headBefore}${seoBlock({ url, ...seo })}${headAfter}${top}  <main class="page-main">
${mainHtml}
${bottom}`;
}

const crumbsHtml = items => `<nav class="crumbs" aria-label="Migas de pan">${items
  .map(([name, href], i) => (i < items.length - 1 ? `<a href="${href}">${esc(name)}</a>` : `<span aria-current="page">${esc(name)}</span>`))
  .join('<span class="crumbs-sep" aria-hidden="true">›</span>')}</nav>`;

// Ruta de migas de una guía: Inicio › Guías › [pilar] › guía
const trail = g => {
  const items = [['Inicio', '/'], ['Guías', '/guias']];
  if (g.parent) items.push([bySlug[g.parent].crumb, `/guias/${g.parent}`]);
  items.push([g.crumb, `/guias/${g.slug}`]);
  return items;
};

// Tarjeta de guía (índice, portada)
const guideCard = (g, heading) => `<a class="guide-card${g.pillar ? ' guide-card-pillar' : ''}" href="/guias/${g.slug}">
  <span class="guide-card-tag">${g.pillar ? 'Guía completa' : esc(BLOCKS.find(b => b.id === g.block).name)} · ${readingMinutes(g.body)} min</span>
  <${heading}>${esc(g.h1)}</${heading}>
  <p>${esc(g.lead)}</p>
  <span class="guide-card-more">${g.pillar ? 'Ver la guía completa →' : 'Leer la guía →'}</span>
</a>`;

// ---------------------------------------------------------------------
// Generación
// ---------------------------------------------------------------------
console.log('Generando páginas…');
const today = GUIDES.map(g => g.updated).sort().pop();
const sitemap = [{ loc: `${SITE}/`, lastmod: today }];

for (const p of PAGES) {
  const url = `${SITE}/${p.slug}`;
  const body = indent(withParams(read(path.join(CONTENT, p.content))).trim(), 4, p.indentBlankLines);
  write(`${p.slug}.html`, renderPage({
    url,
    seo: {
      title: p.title,
      description: p.description,
      type: 'website',
      noindex: p.noindex,
      jsonld: {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'WebPage', '@id': `${url}#webpage`, url, name: p.title, description: p.description, inLanguage: 'es',
            isPartOf: { '@id': `${SITE}/#website` }, dateModified: p.updated },
          breadcrumbLd([['Inicio', `${SITE}/`], [p.crumb, url]]),
        ],
      },
    },
    mainHtml: body,
  }));
  if (!p.noindex) sitemap.push({ loc: url, lastmod: p.updated });
}

// Páginas legales: el texto se toma de los modales de la portada, para que solo exista una versión.
// Dan una URL propia a cada documento (la piden, por ejemplo, los mensajes de privacidad de AdSense).
for (const p of LEGAL_PAGES) {
  const url = `${SITE}/${p.slug}`;
  write(`${p.slug}.html`, withoutAdSense(renderPage({
    url,
    seo: {
      title: p.title,
      description: p.description,
      type: 'website',
      jsonld: {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'WebPage', '@id': `${url}#webpage`, url, name: p.title, description: p.description, inLanguage: 'es',
            isPartOf: { '@id': `${SITE}/#website` }, dateModified: p.updated },
          breadcrumbLd([['Inicio', `${SITE}/`], [p.crumb, url]]),
        ],
      },
    },
    mainHtml: `    <section class="sec page-sec">
      <article class="guide">
        ${crumbsHtml([['Inicio', '/'], [p.crumb, `/${p.slug}`]])}
        <header class="guide-head">
          <h1>${esc(p.crumb)}</h1>
        </header>
        <div class="prose">
${indent(legalText(p.modal), 10, false)}
        </div>
      </article>
    </section>`,
  })));
  sitemap.push({ loc: url, lastmod: p.updated });
}

// Índice de guías: guía completa destacada y artículos agrupados por bloque
{
  const url = `${SITE}/guias`;
  const blocksHtml = BLOCKS.map(b => {
    const items = GUIDES.filter(g => !g.pillar && g.block === b.id);
    if (!items.length) return '';
    return `      <section class="guides-block" aria-labelledby="bloque-${b.id}">
        <h2 id="bloque-${b.id}">${esc(b.name)}</h2>
        <p class="guides-block-intro">${esc(b.intro)}</p>
        <div class="guide-cards">
${indent(items.map(g => guideCard(g, 'h3')).join('\n'), 10)}
        </div>
      </section>`;
  }).filter(Boolean).join('\n');
  const roadmapHtml = GUIDE_ROADMAP.map(line => `      <section class="guides-block guide-roadmap" aria-labelledby="linea-${line.id}">
        <h2 id="linea-${line.id}">${esc(line.title)}</h2>
        <p class="guides-block-intro">${esc(line.intro)}</p>
        <ul class="guide-roadmap-list">
${indent(line.topics.map(topic => `  <li><a href="/guias/${topic.slug}">${esc(topic.title)}</a><span class="guide-roadmap-status">Leer guía →</span></li>`).join('\n'), 10)}
        </ul>
      </section>`).join('\n');
  const main = `    <section class="sec page-sec guides-index">
      ${crumbsHtml([['Inicio', '/'], ['Guías', '/guias']])}
      <div class="sec-head">
        <div class="eyebrow">Guías</div>
        <h1>Guías para ahorrar mejor y entender la tecnología financiera</h1>
        <p class="lead">Ideas prácticas para construir hábitos de ahorro y explicaciones claras sobre dinero digital, DeFi e infraestructura financiera europea.</p>
      </div>
${PILLAR ? indent(guideCard(PILLAR, 'h2'), 6) : ''}
${blocksHtml}
      <div class="guide-roadmap">
        <div class="guides-block">
          <div class="eyebrow">Guías temáticas</div>
          <h2>Explora las líneas de contenido</h2>
          <p class="guides-block-intro">Las doce guías están disponibles aquí, organizadas en dos líneas editoriales complementarias.</p>
        </div>
${roadmapHtml}
      </div>
    </section>`;
  write('guias/index.html', renderPage({
    url,
    seo: {
      title: GUIDES_INDEX.title,
      description: GUIDES_INDEX.description,
      type: 'website',
      jsonld: {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'CollectionPage', '@id': `${url}#webpage`, url, name: GUIDES_INDEX.title, description: GUIDES_INDEX.description,
            inLanguage: 'es', isPartOf: { '@id': `${SITE}/#website` } },
          breadcrumbLd([['Inicio', `${SITE}/`], ['Guías', url]]),
        ],
      },
    },
    mainHtml: main,
  }));
  sitemap.push({ loc: url, lastmod: today });
}

// Artículos y página pilar
for (const g of GUIDES) {
  const url = `${SITE}/guias/${g.slug}`;
  const body = expandArticles(g.body);
  const minutes = readingMinutes(body);
  const block = BLOCKS.find(b => b.id === g.block);

  const faqHtml = g.faq.length ? `
<section class="guide-faq" aria-labelledby="faq-${g.slug}">
  <h2 id="faq-${g.slug}">Preguntas frecuentes</h2>
${g.faq.map(f => `  <div class="guide-faq-item">\n    <h3>${esc(f.q)}</h3>\n    <p>${esc(f.a)}</p>\n  </div>`).join('\n')}
</section>` : '';

  // Llamada a la acción: el reto de 21 días, con un texto según el tema de la guía. Va en mitad
  // del artículo (antes del apartado más cercano a la mitad), al final y, si la guía lo pide
  // («ctaTop»), también tras la respuesta corta.
  const demoCtaHtml = () => `
<aside class="guide-cta-box" aria-label="Prueba el reto de ahorro de N0Loss">
  <p class="guide-cta-text">${esc(g.ctaDemo || DEMO_CTA_TEXT[g.block] || DEMO_CTA_TEXT.ahorro)}</p>
  <a class="btn" href="${DEMO_CTA_HREF}" data-cta="reto" data-source="guia:${g.slug}">Probar el reto de 21 días</a>
  <p class="guide-cta-micro">${esc(DEMO_CTA_MICRO)}</p>
</aside>`.trim();
  const withDemoCtas = html => {
    let out = html;
    const heads = [...out.matchAll(/^<h2[\s>]/gm)].map(m => m.index).filter(i => i > 0);
    if (heads.length >= 2) {
      const mid = heads.reduce((best, i) => (Math.abs(i - out.length / 2) < Math.abs(best - out.length / 2) ? i : best));
      out = `${out.slice(0, mid)}${demoCtaHtml()}\n${out.slice(mid)}`;
    }
    if (g.ctaTop && out.startsWith('<div class="callout">')) {
      const end = out.indexOf('</div>') + '</div>'.length;
      out = `${out.slice(0, end)}\n${demoCtaHtml()}${out.slice(end)}`;
    }
    return out;
  };

  const bridgeHtml = g.bridge ? `
<aside class="guide-bridge">
  <p>${esc(g.bridge.text)} <a href="${g.bridge.href}">${esc(g.bridge.label)}</a></p>
</aside>` : '';

  const sourcesHtml = g.sources.length ? `
<section class="guide-sources" aria-labelledby="fuentes-${g.slug}">
  <h2 id="fuentes-${g.slug}">Fuentes</h2>
  <ul>
${g.sources.map(s => `    <li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a></li>`).join('\n')}
  </ul>
</section>` : '';

  // Sigue leyendo: el pilar, los artículos del mismo bloque y, si faltan, del resto.
  const pool = [
    ...(g.parent ? [bySlug[g.parent]] : []),
    ...GUIDES.filter(o => o.slug !== g.slug && !o.pillar && o.block === g.block),
    ...GUIDES.filter(o => o.slug !== g.slug && !o.pillar && o.block !== g.block),
  ].filter((o, i, arr) => o.slug !== g.slug && arr.indexOf(o) === i).slice(0, 5);
  const related = pool.map(o => `          <li><a href="/guias/${o.slug}">${esc(o.h1)}</a></li>`).join('\n');

  const dates = g.published === g.updated
    ? `Actualizado el <time datetime="${g.updated}">${longDate(g.updated)}</time>`
    : `Publicado el <time datetime="${g.published}">${longDate(g.published)}</time> · Actualizado el <time datetime="${g.updated}">${longDate(g.updated)}</time>`;

  const main = `    <article class="sec page-sec guide${g.pillar ? ' guide-pillar' : ''}">
      ${crumbsHtml(trail(g))}
      <header class="guide-head">
        <div class="eyebrow">${g.pillar ? 'Guía completa' : esc(block.name)}</div>
        <h1>${esc(g.h1)}</h1>
        <p class="lead">${esc(g.lead)}</p>
        <p class="guide-meta">Por <a href="${AUTHOR.url}" rel="author noopener" target="_blank">${AUTHOR.name}</a> · ${dates} · ${minutes} min de lectura</p>
      </header>
      <div class="prose">
${indent(withDemoCtas(body), 8, g.indentBlankLines !== false)}
${indent(faqHtml.trim(), 8)}
${indent(demoCtaHtml(), 8)}
      </div>
${indent(bridgeHtml.trim(), 6)}
${indent(sourcesHtml.trim(), 6)}
      <p class="guide-disclaimer">Contenido informativo y educativo; no es una recomendación de compra ni asesoramiento financiero, fiscal o legal. Algunos aspectos están en negociación y pueden cambiar: revisamos estas guías periódicamente.</p>
      <nav class="guide-related" aria-label="Sigue leyendo">
        <h2>Sigue leyendo</h2>
        <ul>
${related}
        </ul>
      </nav>
    </article>`;

  const crumbs = trail(g).map(([name, href]) => [name, `${SITE}${href}`]);
  const graph = [
    { '@type': 'Article', '@id': `${url}#article`, mainEntityOfPage: url, headline: g.h1, description: g.description,
      inLanguage: 'es', datePublished: g.published, dateModified: g.updated, image: OG_IMAGE,
      author: { '@type': 'Person', name: AUTHOR.name, url: AUTHOR.url },
      publisher: { '@id': `${SITE}/#organization` },
      ...(g.sources.length ? { citation: g.sources.map(s => s.url) } : {}) },
    breadcrumbLd(crumbs),
  ];
  if (g.faq.length) {
    graph.push({
      '@type': 'FAQPage', '@id': `${url}#faq`,
      mainEntity: g.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    });
  }

  const renderedPage = renderPage({
    url,
    seo: { title: g.title, description: g.description, type: 'article', jsonld: { '@context': 'https://schema.org', '@graph': graph } },
    mainHtml: main,
  });
  write(`guias/${g.slug}.html`, g.indentBlankLines === false
    ? renderedPage.replace(/[ \t]+$/gm, '')
    : renderedPage);
  sitemap.push({ loc: url, lastmod: g.updated });
}

// Bloque de guías de la portada: guías marcadas como "featured" (máx. 3).
{
  const START = '<!-- GUIDES:START (lo rellena scripts/build-pages.js) -->';
  const END = '<!-- GUIDES:END -->';
  const a = index.indexOf(START);
  const b = index.indexOf(END, a);
  if (a >= 0 && b >= 0) {
  const featured = GUIDES.filter(g => g.featured).slice(0, 3);
  const cards = indent(featured.map(g => guideCard(g, 'h3')).join('\n'), 8);
  const updated = `${index.slice(0, a + START.length)}\n${cards}\n        ${index.slice(b)}`;
  if (updated !== index) write('index.html', updated);
  }
}

sitemap.push({ loc: `${SITE}/whitepaper`, lastmod: '2026-10-22' });
sitemap.push({ loc: `${SITE}/whitepaper-en`, lastmod: '2026-10-22' });
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap.map(u => `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n  </url>`).join('\n')}
</urlset>
`);
console.log(`Listo: ${GUIDES.length} guías.`);
