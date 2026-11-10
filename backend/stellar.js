// stellar.js — Validación de direcciones Stellar (StrKey) sin dependencias.
// Una dirección tiene 56 caracteres en base32 (RFC 4648, sin relleno) que
// codifican 35 bytes: 1 byte de versión, 32 de clave y 2 de checksum
// CRC16-XModem en little-endian. Versiones: G = cuenta (ed25519),
// C = contrato (por ejemplo, una smart account con passkey).
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const VERSION_BYTES = { G: 6 << 3, C: 2 << 3 };

function crc16xmodem(bytes) {
  let crc = 0x0000;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

function base32Decode(input) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const char of input) {
    const index = BASE32.indexOf(char);
    if (index === -1) return null;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  // 56 caracteres × 5 bits = 280 bits = 35 bytes exactos: no puede sobrar nada.
  if (bits !== 0) return null;
  return Uint8Array.from(out);
}

// Devuelve true si `address` es una StrKey válida de alguno de los tipos indicados.
function isStellarAddress(address, kinds = ['G', 'C']) {
  if (typeof address !== 'string' || !/^[A-Z2-7]{56}$/.test(address)) return false;
  const kind = address[0];
  if (!kinds.includes(kind) || VERSION_BYTES[kind] === undefined) return false;
  const bytes = base32Decode(address);
  if (!bytes || bytes.length !== 35 || bytes[0] !== VERSION_BYTES[kind]) return false;
  const expected = crc16xmodem(bytes.subarray(0, 33));
  const actual = bytes[33] | (bytes[34] << 8);
  return expected === actual;
}

module.exports = { isStellarAddress };
