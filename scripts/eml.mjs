// Arma un correo (texto + HTML) listo para enviar con curl. Los destinatarios van solo en el sobre: nadie ve el correo de los demás.
import { randomBytes } from 'node:crypto';
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
const cab = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const validos = (l) => (l || []).filter((d) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(d));
export function armarEml({ remetente, assunto, texto, html }) {
  const limite = 'sbpy-' + randomBytes(8).toString('hex');
  const parte = (tipo, s) => [`--${limite}`, `Content-Type: ${tipo}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', b64(s)];
  return [
    `From: ${cab('Se Busca PY - Avisos')} <${remetente}>`, `To: ${cab('Equipe Se Busca PY')} <${remetente}>`,
    `Subject: ${cab(assunto)}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${Date.now()}.${randomBytes(6).toString('hex')}@sebuscapy.github.io>`, 'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${limite}"`, '',
    ...parte('text/plain', texto), ...parte('text/html', html), `--${limite}--`, '',
  ].join('\r\n');
}
