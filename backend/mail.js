// mail.js — Envío de correos con Resend (API HTTP, sin dependencias).
// Variables: RESEND_API_KEY (obligatoria), MAIL_FROM, MAIL_REPLY_TO y PUBLIC_URL.
'use strict';

const FROM     = process.env.MAIL_FROM     || 'N0Loss <no-reply@n0loss.com>';
const REPLY_TO = process.env.MAIL_REPLY_TO || 'contact@n0loss.com';
const SITE     = (process.env.PUBLIC_URL   || 'https://n0loss.com').replace(/\/+$/, '');

async function sendEmail({ to, subject, html, text }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('Falta RESEND_API_KEY');

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY_TO, subject, html, text }),
    signal: AbortSignal.timeout(10_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Resend ${response.status}: ${result.message || 'error desconocido'}`);
  return result; // { id }
}

// ---------------------------------------------------------------------
// Plantillas. HTML con estilos en línea (los clientes de correo ignoran
// las hojas de estilo) y versión en texto plano.
// ---------------------------------------------------------------------
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function layout({ preheader, title, bodyHtml }) {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#F2EEE5;font-family:Arial,Helvetica,sans-serif;color:#10160F">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F2EEE5;padding:32px 16px">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #E4DED1;border-radius:20px">
      <tr><td style="padding:32px 32px 8px;font-size:22px;font-weight:bold;letter-spacing:-0.5px"><span style="color:#2E6B45">N0</span>Loss</td></tr>
      <tr><td style="padding:8px 32px 32px;font-size:16px;line-height:1.6;color:#2B3029">${bodyHtml}</td></tr>
    </table>
    <p style="max-width:560px;margin:20px auto 0;font-size:12px;line-height:1.6;color:#62665C">
      N0Loss está en fase de pre-lanzamiento: no acepta depósitos reales ni cuenta todavía con licencia o autorización de ningún supervisor.
      Si tienes dudas, responde a este correo o escríbenos a <a href="mailto:${REPLY_TO}" style="color:#2E6B45">${REPLY_TO}</a>.
    </p>
  </td></tr>
</table>
</body></html>`;
}

const button = (href, label) =>
  `<p style="margin:28px 0"><a href="${esc(href)}" style="display:inline-block;background:#10160F;color:#ffffff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:999px">${esc(label)}</a></p>`;

function confirmationEmail(token) {
  const link = `${SITE}/confirmar?token=${encodeURIComponent(token)}`;
  const subject = 'Confirma tu email para la lista de espera de N0Loss';
  const html = layout({
    preheader: 'Un clic para confirmar tu email y entrar en la lista de espera.',
    title: subject,
    bodyHtml: `
      <h1 style="margin:16px 0 12px;font-size:24px;line-height:1.25;color:#10160F">Confirma tu email</h1>
      <p style="margin:0">Gracias por apuntarte a la lista de espera de N0Loss, la app de ahorro que premia la constancia. Para terminar, confirma que este email es tuyo:</p>
      ${button(link, 'Confirmar mi email')}
      <p style="margin:0;font-size:14px;color:#62665C">El enlace caduca en 48 horas. Si el botón no funciona, copia y pega esta dirección en tu navegador:<br><a href="${esc(link)}" style="color:#2E6B45;word-break:break-all">${esc(link)}</a></p>
      <p style="margin:20px 0 0;font-size:14px;color:#62665C">Si no te has apuntado tú, ignora este correo: no te añadiremos a la lista.</p>`,
  });
  const text = `Confirma tu email

Gracias por apuntarte a la lista de espera de N0Loss. Para terminar, confirma que este email es tuyo abriendo este enlace (caduca en 48 horas):

${link}

Si no te has apuntado tú, ignora este correo: no te añadiremos a la lista.

Dudas: ${REPLY_TO}`;
  return { subject, html, text };
}

function welcomeEmail() {
  const subject = 'Ya estás en la lista de espera de N0Loss';
  const html = layout({
    preheader: 'Tu email está confirmado. Te avisaremos cuando abramos la beta.',
    title: subject,
    bodyHtml: `
      <h1 style="margin:16px 0 12px;font-size:24px;line-height:1.25;color:#10160F">¡Bienvenido a N0Loss!</h1>
      <p style="margin:0 0 14px">Tu email está confirmado y ya estás en la lista de espera.</p>
      <p style="margin:0 0 14px"><strong>Qué viene ahora:</strong> abriremos una beta por invitación, por fases, con un tope de ahorro de 1.000 € por persona. Te escribiremos en cuanto puedas acceder. Apuntarte no supone ningún compromiso ni garantiza una fecha de acceso.</p>
      <p style="margin:0 0 14px"><strong>Cómo funciona:</strong> el 60% de lo que genera tu ahorro es siempre para ti y puedes competir, gratis y de forma voluntaria, en ligas de constancia con gente de saldo parecido. Sin azar: los premios van a la constancia, no a la suerte ni a lo que tienes.</p>
      ${button(`${SITE}/ligas`, 'Ver cómo funcionan las ligas')}
      <p style="margin:0 0 14px">Mientras tanto, puedes empezar por lo básico: <a href="${SITE}/guias/colchon-de-ahorro-familiar" style="color:#2E6B45">cómo crear un colchón de ahorro familiar</a>.</p>
      <p style="margin:0;font-size:14px;color:#62665C">Lo que genera tu ahorro es variable y no está garantizado, y N0Loss no está cubierto por el Fondo de Garantía de Depósitos. Te lo explicamos en <a href="${SITE}/seguridad" style="color:#2E6B45">Seguridad</a>. Si quieres salir de la lista, responde a este correo y te daremos de baja.</p>`,
  });
  const text = `¡Bienvenido a N0Loss!

Tu email está confirmado y ya estás en la lista de espera.

Qué viene ahora: abriremos una beta por invitación, por fases, con un tope de ahorro de 1.000 € por persona. Te escribiremos en cuanto puedas acceder. Apuntarte no supone ningún compromiso ni garantiza una fecha de acceso.

Cómo funcionan las ligas: ${SITE}/ligas
Cómo crear un colchón de ahorro familiar: ${SITE}/guias/colchon-de-ahorro-familiar

Lo que genera tu ahorro es variable y no está garantizado, y N0Loss no está cubierto por el Fondo de Garantía de Depósitos: ${SITE}/seguridad
Si quieres salir de la lista, responde a este correo y te daremos de baja.

N0Loss está en fase de pre-lanzamiento: no acepta depósitos reales ni cuenta todavía con licencia o autorización de ningún supervisor.`;
  return { subject, html, text };
}

module.exports = { sendEmail, confirmationEmail, welcomeEmail };
