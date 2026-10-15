// Genera las páginas secundarias (/faq, /seguridad, /patrocinadores, /guias/...)
// y el sitemap a partir de la portada y de los contenidos de content/.
//
//   npm run build:pages
//
// La portada (frontend/index.html) es la plantilla: de ella se toman la
// cabecera, el menú, la lista de espera, los avisos, el pie y los modales,
// así que un cambio en el menú o en el pie solo se hace allí. Después hay
// que volver a ejecutar este script y subir los archivos generados.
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
    title: 'Preguntas frecuentes | N0Loss, app de ahorro con premios',
    description: 'Dudas sobre N0Loss: cómo funciona el ahorro, de dónde salen el rendimiento y los premios, si tu dinero está garantizado y qué riesgos existen.',
    crumb: 'Preguntas frecuentes',
    updated: '2026-10-12',
  },
  {
    slug: 'seguridad',
    content: 'pages/seguridad.html',
    title: 'Seguridad y riesgos | N0Loss',
    description: 'Cómo protege N0Loss el sistema (contratos abiertos, auditoría, tope por persona, KYC) y qué riesgos tiene ahorrar en una cartera de deuda tokenizada, préstamos y pools.',
    crumb: 'Seguridad',
    updated: '2026-10-12',
  },
  {
    slug: 'patrocinadores',
    content: 'pages/patrocinadores.html',
    title: 'Patrocina premios para ahorradores | N0Loss',
    description: 'Empresas que financian premios para familias que ahorran: capital protegido en una bóveda propia o pago directo de premios, con visibilidad y transparencia on-chain.',
    crumb: 'Patrocinadores',
    updated: '2026-10-12',
  },
];

const GUIDES = [
  {
    slug: 'colchon-de-ahorro-familiar',
    title: 'Cómo crear un colchón de ahorro familiar | N0Loss',
    h1: 'Cómo crear un colchón de ahorro familiar: cuánto, dónde y en cinco pasos',
    description: 'Qué es un colchón de ahorro o fondo de emergencia, cuánto dinero conviene tener, dónde guardarlo y un plan de cinco pasos para construirlo en familia.',
    lead: 'Qué es un fondo de emergencia, cuánto dinero conviene tener, dónde guardarlo y cómo construirlo paso a paso.',
    crumb: 'Colchón de ahorro familiar',
    published: '2026-10-12',
    updated: '2026-10-12',
  },
  {
    slug: 'que-es-eurc',
    title: 'Qué es EURC y en qué se diferencia del euro digital | N0Loss',
    h1: 'Qué es EURC: el euro en versión stablecoin (y en qué se diferencia del euro digital)',
    description: 'EURC es una stablecoin en euros emitida por Circle y regulada por MiCA. Qué es, qué la respalda, sus riesgos y en qué se diferencia del euro digital del BCE.',
    lead: 'Qué es EURC, cómo funciona, qué riesgos tiene y por qué no es lo mismo que el euro digital del BCE.',
    crumb: 'Qué es EURC',
    published: '2026-10-12',
    updated: '2026-10-12',
  },
  {
    slug: 'letras-del-tesoro-tokenizadas',
    title: 'Letras del Tesoro tokenizadas: qué son y sus riesgos | N0Loss',
    h1: 'Letras del Tesoro tokenizadas: qué son, cómo funcionan y qué riesgos tienen',
    description: 'Las letras del Tesoro tokenizadas llevan la deuda pública a corto plazo a una blockchain. Qué son, cómo funcionan, quién puede comprarlas y qué riesgos tienen.',
    lead: 'La deuda pública a corto plazo, ahora en forma de token: qué es, cómo funciona y qué debes tener en cuenta.',
    crumb: 'Letras del Tesoro tokenizadas',
    published: '2026-10-12',
    updated: '2026-10-12',
  },
];

const GUIDES_INDEX = {
  slug: 'guias',
  title: 'Guías de ahorro para familias | N0Loss',
  description: 'Guías sencillas para ahorrar mejor: cómo crear un colchón de ahorro, qué es EURC y qué son las letras del Tesoro tokenizadas.',
  updated: '2026-10-12',
};

// ---------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------
const read = p => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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
const readingMinutes = html => Math.max(1, Math.round(html.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length / 200));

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
const bottom = index.slice(mainClose);

function seoBlock({ url, title, description, type, jsonld }) {
  return `  <!-- Generado por scripts/build-pages.js: no editar a mano -->
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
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
${JSON.stringify(jsonld, null, 2).replace(/^/gm, '  ')}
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

// ---------------------------------------------------------------------
// Generación
// ---------------------------------------------------------------------
console.log('Generando páginas…');
const sitemap = [
  { loc: `${SITE}/`, lastmod: '2026-10-12' },
];

for (const p of PAGES) {
  const url = `${SITE}/${p.slug}`;
  const body = read(path.join(CONTENT, p.content)).trim().replace(/^/gm, '    ');
  write(`${p.slug}.html`, renderPage({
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
    mainHtml: body,
  }));
  sitemap.push({ loc: url, lastmod: p.updated });
}

// Tarjetas de guías (índice /guias y bloque de la portada)
const guideCards = (heading, indent) => GUIDES.map(g => `<a class="guide-card" href="/guias/${g.slug}">
  <span class="guide-card-tag">Guía · ${readingMinutes(read(path.join(CONTENT, 'guias', `${g.slug}.html`)))} min</span>
  <${heading}>${esc(g.h1)}</${heading}>
  <p>${esc(g.lead)}</p>
  <span class="guide-card-more">Leer la guía →</span>
</a>`).join('\n').replace(/^/gm, indent);

// Índice de guías
{
  const url = `${SITE}/guias`;
  const cards = guideCards('h2', '      ');
  const main = `    <section class="sec page-sec guides-index">
      ${crumbsHtml([['Inicio', '/'], ['Guías', '/guias']])}
      <div class="sec-head">
        <div class="eyebrow">Guías</div>
        <h1>Guías de ahorro para familias</h1>
        <p class="lead">Explicaciones sencillas para ahorrar mejor y entender cómo funcionan las nuevas formas de ahorro digital, con sus ventajas y sus riesgos.</p>
      </div>
      <div class="guide-cards">
${cards}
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
  sitemap.push({ loc: url, lastmod: GUIDES_INDEX.updated });
}

// Artículos
for (const g of GUIDES) {
  const url = `${SITE}/guias/${g.slug}`;
  const body = read(path.join(CONTENT, 'guias', `${g.slug}.html`)).trim();
  const minutes = readingMinutes(body);
  const related = GUIDES.filter(o => o.slug !== g.slug)
    .map(o => `          <li><a href="/guias/${o.slug}">${esc(o.h1)}</a></li>`).join('\n');
  const main = `    <article class="sec page-sec guide">
      ${crumbsHtml([['Inicio', '/'], ['Guías', '/guias'], [g.crumb, `/guias/${g.slug}`]])}
      <header class="guide-head">
        <div class="eyebrow">Guía</div>
        <h1>${esc(g.h1)}</h1>
        <p class="lead">${esc(g.lead)}</p>
        <p class="guide-meta">Por <a href="${AUTHOR.url}" rel="author noopener" target="_blank">${AUTHOR.name}</a> · Actualizado el <time datetime="${g.updated}">${longDate(g.updated)}</time> · ${minutes} min de lectura</p>
      </header>
      <div class="prose">
${body.replace(/^/gm, '        ')}
      </div>
      <aside class="guide-cta">
        <h2>Ahorra con N0Loss</h2>
        <p>Cobra cada semana el 60% del rendimiento de tu saldo y participa gratis en premios. Estamos en fase de pre-lanzamiento: apúntate a la lista de espera y te avisaremos cuando abramos.</p>
        <button class="btn btn-lg" type="button" data-scroll="#waitlist">Únete a la lista de espera</button>
      </aside>
      <p class="guide-disclaimer">Esta guía es información general y no constituye asesoramiento financiero, fiscal ni legal. N0Loss está en fase de pre-lanzamiento y no acepta depósitos reales. El rendimiento es variable y no está garantizado.</p>
      <nav class="guide-related" aria-label="Otras guías">
        <h2>Otras guías</h2>
        <ul>
${related}
        </ul>
      </nav>
    </article>`;
  write(`guias/${g.slug}.html`, renderPage({
    url,
    seo: {
      title: g.title,
      description: g.description,
      type: 'article',
      jsonld: {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'Article', '@id': `${url}#article`, mainEntityOfPage: url, headline: g.h1, description: g.description,
            inLanguage: 'es', datePublished: g.published, dateModified: g.updated, image: OG_IMAGE,
            author: { '@type': 'Person', name: AUTHOR.name, url: AUTHOR.url },
            publisher: { '@id': `${SITE}/#organization` } },
          breadcrumbLd([['Inicio', `${SITE}/`], ['Guías', `${SITE}/guias`], [g.crumb, url]]),
        ],
      },
    },
    mainHtml: main,
  }));
  sitemap.push({ loc: url, lastmod: g.updated });
}

// Bloque de guías de la portada: se sustituye lo que haya entre los marcadores.
{
  const START = '<!-- GUIDES:START (lo rellena scripts/build-pages.js) -->';
  const END = '<!-- GUIDES:END -->';
  const a = index.indexOf(START);
  const b = index.indexOf(END, a);
  if (a < 0 || b < 0) throw new Error('No se encuentran los marcadores GUIDES en la portada');
  const updated = `${index.slice(0, a + START.length)}\n${guideCards('h3', '        ')}\n        ${index.slice(b)}`;
  if (updated !== index) write('index.html', updated);
}

sitemap.push({ loc: `${SITE}/whitepaper`, lastmod: '2026-10-12' });
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap.map(u => `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n  </url>`).join('\n')}
</urlset>
`);
console.log('Listo.');
