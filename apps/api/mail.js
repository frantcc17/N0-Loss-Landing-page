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

// Envío por lotes (hasta 100 correos en una sola petición a Resend).
async function sendBatch(emails) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('Falta RESEND_API_KEY');
  if (!emails.length) return [];

  const response = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(emails.map(({ to, subject, html, text, headers }) => ({ from: FROM, to: [to], reply_to: REPLY_TO, subject, html, text, ...(headers ? { headers } : {}) }))),
    signal: AbortSignal.timeout(20_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Resend ${response.status}: ${result.message || 'error desconocido'}`);
  return result.data || [];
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

function accountConfirmationEmail(token) {
  const link = `${SITE}/cuenta?confirm=${encodeURIComponent(token)}&next=%2Freto`;
  const subject = 'Confirma tu email para activar tu cuenta de N0Loss';
  const html = layout({
    preheader: 'Confirma tu email para activar tu cuenta y entrar en el reto.',
    title: subject,
    bodyHtml: `
      <h1 style="margin:16px 0 12px;font-size:24px;line-height:1.25;color:#10160F">Activa tu cuenta</h1>
      <p style="margin:0">Hemos recibido una solicitud para crear una cuenta en N0Loss. Confirma que este email es tuyo:</p>
      ${button(link, 'Confirmar email y activar cuenta')}
      <p style="margin:0;font-size:14px;color:#62665C">El enlace caduca en 48 horas. Si el botón no funciona, copia y pega esta dirección en tu navegador:<br><a href="${esc(link)}" style="color:#2E6B45;word-break:break-all">${esc(link)}</a></p>
      <p style="margin:20px 0 0;font-size:14px;color:#62665C">Si no solicitaste esta cuenta, ignora el correo. No se activará sin confirmar el email.</p>`,
  });
  const text = `Activa tu cuenta de N0Loss

Confirma que este email es tuyo y activa tu cuenta abriendo este enlace (caduca en 48 horas):

${link}

Si no solicitaste esta cuenta, ignora el correo. No se activará sin confirmar el email.

Dudas: ${REPLY_TO}`;
  return { subject, html, text };
}

function accountWelcomeEmail(code) {
  const link = inviteLink(code);
  const subject = 'Tu cuenta de N0Loss está activa';
  const html = layout({
    preheader: 'Tu email está confirmado y ya puedes entrar en el reto.',
    title: subject,
    bodyHtml: `
      <h1 style="margin:16px 0 12px;font-size:24px;line-height:1.25;color:#10160F">Tu cuenta está activa</h1>
      <p style="margin:0 0 14px">Tu email está confirmado. Ya puedes iniciar sesión y entrar en el reto de 21 días.</p>
      ${button(`${SITE}/reto`, 'Entrar en el reto')}
      <p style="margin:0 0 8px"><strong>Tu código personal para invitar:</strong></p>
      <p style="margin:0 0 14px;padding:16px;background:#EEF5EF;border-radius:12px;font-size:24px;font-weight:bold;letter-spacing:2px;color:#10160F">${esc(code)}</p>
      <p style="margin:0;font-size:14px;color:#62665C">El reto usa euros de prueba: no mueve dinero real.</p>`,
  });
  const text = `Tu cuenta de N0Loss está activa

Tu email está confirmado. Ya puedes iniciar sesión y entrar en el reto de 21 días:
${SITE}/reto

Tu código personal para invitar: ${code}
Enlace de invitación: ${link}

El reto usa euros de prueba: no mueve dinero real.
Dudas: ${REPLY_TO}`;
  return { subject, html, text };
}

// Único recordatorio a quien empezó el alta y no confirmó su email.
function reminderEmail(token) {
  const link = `${SITE}/confirmar?token=${encodeURIComponent(token)}`;
  const subject = 'Te falta un paso para entrar en la lista de N0Loss';
  const html = layout({
    preheader: 'Confirma tu email para guardar tu plaza en la beta.',
    title: subject,
    bodyHtml: `
      <h1 style="margin:16px 0 12px;font-size:24px;line-height:1.25;color:#10160F">Te falta un paso</h1>
      <p style="margin:0">Hace unos días empezaste a apuntarte a la beta de N0Loss, la app de ahorro que premia la constancia, pero tu email está sin confirmar. Sin confirmarlo no podemos guardarte la plaza:</p>
      ${button(link, 'Confirmar mi email')}
      <p style="margin:0;font-size:14px;color:#62665C">El enlace caduca en 48 horas. Si el botón no funciona, copia y pega esta dirección en tu navegador:<br><a href="${esc(link)}" style="color:#2E6B45;word-break:break-all">${esc(link)}</a></p>
      <p style="margin:20px 0 0;font-size:14px;color:#62665C">Es el único recordatorio: si no confirmas, no te volveremos a escribir. Y si no te apuntaste tú, ignora este correo.</p>`,
  });
  const text = `Te falta un paso

Hace unos días empezaste a apuntarte a la beta de N0Loss, pero tu email está sin confirmar. Sin confirmarlo no podemos guardarte la plaza. Confírmalo aquí (el enlace caduca en 48 horas):

${link}

Es el único recordatorio: si no confirmas, no te volveremos a escribir. Y si no te apuntaste tú, ignora este correo.

Dudas: ${REPLY_TO}`;
  return { subject, html, text };
}

// Enlace propio para invitar y página para ver la posición en la cola.
const inviteLink = code => `${SITE}/?invita=${encodeURIComponent(code)}`;
const myPlaceLink = code => `${SITE}/mi-plaza?codigo=${encodeURIComponent(code)}`;

function welcomeEmail(code) {
  const subject = 'Ya estás en la lista de espera de N0Loss';
  const invite = code ? `
      <div style="margin:24px 0;padding:18px 20px;background:#EEF5EF;border-radius:14px">
        <p style="margin:0 0 8px;font-weight:bold;color:#10160F">Adelanta tu plaza en la beta</p>
        <p style="margin:0 0 10px">La beta tiene 1.000–2.000 plazas. Cada persona que se registra con tu enlace, confirma su email y completa 7 días reales del reto te adelanta en la cola:</p>
        <p style="margin:0 0 10px"><a href="${esc(inviteLink(code))}" style="color:#2E6B45;font-weight:bold;word-break:break-all">${esc(inviteLink(code))}</a></p>
        <p style="margin:0;font-size:14px">Consulta tu posición cuando quieras: <a href="${esc(myPlaceLink(code))}" style="color:#2E6B45">tu plaza en la beta</a>.</p>
      </div>` : '';
  const html = layout({
    preheader: 'Tu email está confirmado. Te avisaremos cuando abramos la beta.',
    title: subject,
    bodyHtml: `
      <h1 style="margin:16px 0 12px;font-size:24px;line-height:1.25;color:#10160F">¡Bienvenido a N0Loss!</h1>
      <p style="margin:0 0 14px">Tu email está confirmado y ya estás en la lista de espera.</p>
      <p style="margin:0 0 14px"><strong>Qué viene ahora:</strong> abriremos una beta por invitación, por fases, con un tope de ahorro de 1.000 € por persona. Te escribiremos en cuanto puedas acceder. Apuntarte no supone ningún compromiso ni garantiza una fecha de acceso.</p>
      <p style="margin:0 0 14px"><strong>Cómo funciona:</strong> el 60% de lo que genera tu ahorro es siempre para ti y puedes competir, gratis y de forma voluntaria, en ligas de constancia con gente de saldo parecido. Sin azar: los premios van a la constancia, no a la suerte ni a lo que tienes.</p>
      ${invite}
      ${button(`${SITE}/ligas`, 'Ver cómo funcionan las ligas')}
      <p style="margin:0 0 14px">Mientras tanto, puedes empezar por lo básico: <a href="${SITE}/guias/colchon-de-ahorro-familiar" style="color:#2E6B45">cómo crear un colchón de ahorro familiar</a>.</p>
      <p style="margin:0;font-size:14px;color:#62665C">Lo que genera tu ahorro es variable y no está garantizado, y N0Loss no está cubierto por el Fondo de Garantía de Depósitos. Te lo explicamos en <a href="${SITE}/seguridad" style="color:#2E6B45">Seguridad</a>. Si quieres salir de la lista, responde a este correo y te daremos de baja.</p>`,
  });
  const text = `¡Bienvenido a N0Loss!

Tu email está confirmado y ya estás en la lista de espera.

Qué viene ahora: abriremos una beta por invitación, por fases, con un tope de ahorro de 1.000 € por persona. Te escribiremos en cuanto puedas acceder. Apuntarte no supone ningún compromiso ni garantiza una fecha de acceso.
${code ? `
Adelanta tu plaza: cada persona que se registra con tu enlace, confirma su email y completa 7 días reales del reto te adelanta en la cola de la beta.
Tu enlace: ${inviteLink(code)}
Tu posición: ${myPlaceLink(code)}
` : ''}
Cómo funcionan las ligas: ${SITE}/ligas
Cómo crear un colchón de ahorro familiar: ${SITE}/guias/colchon-de-ahorro-familiar

Lo que genera tu ahorro es variable y no está garantizado, y N0Loss no está cubierto por el Fondo de Garantía de Depósitos: ${SITE}/seguridad
Si quieres salir de la lista, responde a este correo y te daremos de baja.

N0Loss está en fase de pre-lanzamiento: no acepta depósitos reales ni cuenta todavía con licencia o autorización de ningún supervisor.`;
  return { subject, html, text };
}

// El 1 de enero (o el primer día de una cohorte con fecha común), a quien reservó plaza.
function retoStartEmail() {
  const link = `${SITE}/reto`;
  const subject = 'Hoy empieza tu reto';
  const html = layout({
    preheader: 'Tu reto de 21 días en N0Loss empieza hoy. Entra, recibe tu nómina de prueba y ahorra tu objetivo.',
    title: subject,
    bodyHtml: `
      <h1 style="margin:16px 0 12px;font-size:24px;line-height:1.25;color:#10160F">Hoy empieza tu reto</h1>
      <p style="margin:0 0 14px">Reservaste plaza y hoy arranca. Durante 21 días, cada día es un mes: al entrar recibes tu nómina de prueba, pasas tu objetivo al Ahorro y mantienes la racha.</p>
      <p style="margin:0 0 14px">Empiezas a la vez que el resto de tu cohorte, así que todos jugáis con las mismas reglas desde el primer día.</p>
      ${button(link, 'Empezar mi reto')}
      <p style="margin:0;font-size:14px;color:#62665C">El reto usa nEUR de prueba en la testnet de Stellar: no mueve dinero real. Los premios y las estrellas no son dinero.</p>`,
  });
  const text = `Hoy empieza tu reto

Reservaste plaza y hoy arranca. Durante 21 días, cada día es un mes: al entrar recibes tu nómina de prueba, pasas tu objetivo al Ahorro y mantienes la racha.

Empieza aquí: ${link}

El reto usa nEUR de prueba en la testnet de Stellar: no mueve dinero real. Los premios y las estrellas no son dinero.
Dudas: ${REPLY_TO}`;
  return { subject, html, text };
}

const nEUR = cents => `${(cents / 100).toLocaleString('es-ES', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })} nEUR`;
const plural = (n, one, many) => `${n.toLocaleString('es-ES')} ${n === 1 ? one : many}`;

// Los correos del reto solo van a quien los pide: todos llevan cómo dejar de recibirlos,
// también con el botón del propio programa de correo (RFC 8058).
function stopEmails(token) {
  const link = `${SITE}/api/demo/emails/off?t=${encodeURIComponent(token)}`;
  return {
    headers: { 'List-Unsubscribe': `<${link}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    html: `<p style="margin:20px 0 0;font-size:14px;color:#62665C">El reto usa nEUR de prueba, sin valor: no mueve dinero real. Recibes este correo porque lo pediste en el reto. <a href="${esc(link)}" style="color:#2E6B45">Dejar de recibir estos correos</a>.</p>`,
    text: `El reto usa nEUR de prueba, sin valor: no mueve dinero real. Recibes este correo porque lo pediste en el reto.\nDejar de recibir estos correos: ${link}`,
  };
}

// Por la tarde, a quien aún no ha ahorrado ese día.
function retoReminderEmail({ token, day, days, objectiveCents, streak, closesQuarter }) {
  const link = `${SITE}/reto`;
  const stop = stopEmails(token);
  const subject = day === days ? 'Hoy es el último día de tu reto' : 'Hoy aún no has ahorrado';
  const why = [
    streak > 0 ? `Llevas ${plural(streak, 'mes seguido', 'meses seguidos')}.` : '',
    closesQuarter ? 'Esta noche se cierra el trimestre.' : '',
  ].filter(Boolean).join(' ');
  const main = `Es el día ${day} de ${days}. Tienes hasta las 00:00, hora peninsular, para ahorrar tu objetivo de ${nEUR(objectiveCents)}.`;
  const html = layout({
    preheader: main,
    title: subject,
    bodyHtml: `
      <h1 style="margin:16px 0 12px;font-size:24px;line-height:1.25;color:#10160F">${esc(subject)}</h1>
      <p style="margin:0 0 14px">${esc(main)}</p>
      ${why ? `<p style="margin:0">${esc(why)}</p>` : ''}
      ${button(link, 'Entrar y ahorrar')}
      ${stop.html}`,
  });
  const text = `${subject}

${main}${why ? `\n${why}` : ''}

Entrar y ahorrar: ${link}

${stop.text}`;
  return { subject, html, text, headers: stop.headers };
}

// Al acabar los 21 días: el resultado y, si tiene código, el enlace para invitar.
function retoFinishEmail({ token, days, complied, savingsCents, prizeCents, stars, inviteCode }) {
  const stop = stopEmails(token);
  const subject = `Tu reto ha terminado: ${complied} de ${days} meses cumplidos`;
  const rows = [['Meses cumplidos', `${complied} de ${days}`], ['Tu Ahorro final', nEUR(savingsCents)], ['Premios', nEUR(prizeCents)], ['Estrellas', stars.toLocaleString('es-ES')]];
  const invite = inviteCode ? inviteLink(inviteCode) : null;
  const html = layout({
    preheader: `Así te ha ido en los ${days} días del reto.`,
    title: subject,
    bodyHtml: `
      <h1 style="margin:16px 0 12px;font-size:24px;line-height:1.25;color:#10160F">Has terminado el reto</h1>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px">${rows.map(([k, v]) => `
        <tr><td style="padding:10px 0;border-bottom:1px solid #E4DED1">${esc(k)}</td><td align="right" style="padding:10px 0;border-bottom:1px solid #E4DED1;font-weight:bold;color:#10160F">${esc(v)}</td></tr>`).join('')}
      </table>
      ${button(`${SITE}/reto`, 'Ver mi resultado')}
      ${invite ? `<p style="margin:0">¿Conoces a alguien a quien le vendría bien? Este es tu enlace para invitar: <a href="${esc(invite)}" style="color:#2E6B45;word-break:break-all">${esc(invite)}</a></p>` : ''}
      ${stop.html}`,
  });
  const text = `Has terminado el reto

${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}

Ver mi resultado: ${SITE}/reto
${invite ? `\n¿Conoces a alguien a quien le vendría bien? Tu enlace para invitar: ${invite}\n` : ''}
${stop.text}`;
  return { subject, html, text, headers: stop.headers };
}

function affiliateCodeEmail(code) {
  const subject = 'Tu código de afiliado de N0Loss';
  const link = inviteLink(code);
  const html = layout({
    preheader: 'Tu código personal para invitar a la lista de espera de N0Loss.',
    title: subject,
    bodyHtml: `
      <h1 style="margin:16px 0 12px;font-size:24px;line-height:1.25;color:#10160F">Tu código de afiliado</h1>
      <p style="margin:0 0 14px">Este es el código vinculado a tu email confirmado en la lista de espera:</p>
      <p style="margin:0 0 14px;padding:16px;background:#EEF5EF;border-radius:12px;font-size:24px;font-weight:bold;letter-spacing:2px;color:#10160F">${esc(code)}</p>
      <p style="margin:0 0 14px">También puedes compartir directamente este enlace. Las invitaciones cuentan cuando la persona se registra con tu código, confirma su email y completa 7 días reales del reto:</p>
      <p style="margin:0 0 14px"><a href="${esc(link)}" style="color:#2E6B45;word-break:break-all">${esc(link)}</a></p>
      <p style="margin:0;font-size:14px;color:#62665C">Actualmente, el código sirve para invitar a la lista de espera y ordenar la cola. No hay comisiones ni beneficios económicos definidos.</p>`,
  });
  const text = `Tu código de afiliado de N0Loss: ${code}

Comparte este enlace para invitar a N0Loss. Las invitaciones cuentan cuando la persona se registra con tu código, confirma su email y completa 7 días reales del reto:
${link}

Actualmente, el código sirve para invitar a la lista de espera y ordenar la cola. No hay comisiones ni beneficios económicos definidos.

Dudas: ${REPLY_TO}`;
  return { subject, html, text };
}

module.exports = { sendEmail, sendBatch, confirmationEmail, accountConfirmationEmail, accountWelcomeEmail, reminderEmail, welcomeEmail, affiliateCodeEmail, retoStartEmail, retoReminderEmail, retoFinishEmail };
