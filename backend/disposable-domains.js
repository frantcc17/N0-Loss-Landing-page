// disposable-domains.js — Dominios de email temporal o desechable que no se
// aceptan en la lista de espera ni en las cuentas. Se comprueba el dominio y
// sus dominios padre (p. ej. "x.mailinator.com" → "mailinator.com").
// Lista de proveedores conocidos; ampliable sin tocar el resto del código.
const DISPOSABLE_DOMAINS = new Set([
  '10minutemail.com', '10minutemail.net', '10minemail.com', '20minutemail.com', '33mail.com',
  'anonaddy.me', 'burnermail.io', 'byom.de', 'mailtemp.net', 'deadaddress.com',
  'discard.email', 'disposablemail.com', 'dispostable.com', 'dropmail.me', 'emailondeck.com',
  'emailfake.com', 'emailtemporanea.com', 'emailtemporanea.net', 'fakeinbox.com', 'fakemail.net',
  'fakemailgenerator.com', 'getairmail.com', 'getnada.com', 'guerrillamail.biz', 'guerrillamail.com',
  'guerrillamail.de', 'guerrillamail.info', 'guerrillamail.net', 'guerrillamail.org', 'guerrillamailblock.com',
  'grr.la', 'harakirimail.com', 'inboxbear.com', 'inboxkitten.com', 'incognitomail.org',
  'jetable.org', 'kasmail.com', 'maildrop.cc', 'mailcatch.com', 'maildax.com',
  'mailinator.com', 'mailinator.net', 'mailinator2.com', 'mailnesia.com', 'mailpoof.com',
  'mailsac.com', 'mailtothis.com', 'mintemail.com', 'moakt.com', 'mohmal.com',
  'mytemp.email', 'mytrashmail.com', 'nada.email', 'notmailinator.com', 'nowmymail.com',
  'one-time.email', 'owlymail.com', 'sharklasers.com', 'spam4.me', 'spambog.com',
  'spambox.us', 'spamgourmet.com', 'spamex.com', 'tempail.com', 'tempinbox.com',
  'tempmail.com', 'tempmail.dev', 'tempmail.net', 'tempmail.plus', 'tempmailo.com',
  'temp-mail.io', 'temp-mail.org', 'tempr.email', 'tempmailaddress.com', 'throwawaymail.com',
  'trash-mail.com', 'trashmail.com', 'trashmail.de', 'trashmail.io', 'trashmail.net',
  'yopmail.com', 'yopmail.fr', 'yopmail.net', 'cool.fr.nf', 'jetable.fr.nf',
  'courriel.fr.nf', 'moncourrier.fr.nf', 'monemail.fr.nf', 'monmail.fr.nf', 'mail-temp.com',
  'luxusmail.org', 'minuteinbox.com', 'emailnax.com', 'fexbox.org', 'mailbox.in.ua',
  'tmail.ws', 'tmpmail.org', 'tmpmail.net', 'tmpeml.com', 'linshiyouxiang.net',
]);

function emailDomain(email) {
  const at = String(email || '').lastIndexOf('@');
  return at === -1 ? '' : String(email).slice(at + 1).trim().toLowerCase();
}

function isDisposableEmail(email) {
  const parts = emailDomain(email).split('.').filter(Boolean);
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (DISPOSABLE_DOMAINS.has(parts.slice(i).join('.'))) return true;
  }
  return false;
}

module.exports = { isDisposableEmail, DISPOSABLE_DOMAINS };
