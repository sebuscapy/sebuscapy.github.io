// Arma los correos para las empresas a partir de lo que devolvió la base (agendador.empresas_correos).
// Uso: node scripts/correos-empresas.mjs contenido.json salida/
// Graba por empresa: N.eml, N.rcpt (destinatarios) y N.ids (para registrar el envío).
// El registro del GitHub es público: acá solo se escriben cantidades, nunca nombres ni direcciones.
// Variables: REMETENTE (cuenta que envía) y, opcional, RESPONDER_A (a dónde llegan las respuestas).
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const [archivo, carpeta] = process.argv.slice(2);
const REMITENTE = process.env.REMETENTE;
const RESPONDER = process.env.RESPONDER_A || '';
const SITIO = 'https://sebuscapy.github.io';
const PANEL = `${SITIO}/empresa/panel.html`;
const FRASE = 'Nunca pagues por conseguir un empleo. ¡Publicar es gratis para las empresas y postularte es gratis para vos!';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const limpio = (s, max = 600) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const conPunto = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);

const APELAR = 'Si creés que fue un error, podés apelar desde tu panel con el botón «Apelar esta decisión».';

// Cada hecho: asunto, título, párrafos y botón.
function hecho(e, suspendida, yaSalieron) {
  const titulo = limpio(e.titulo, 140);
  const motivo = limpio(e.motivo);
  const apelar = APELAR;
  switch (e.tipo) {
    case 'cuenta_aprobada': {
      const n = Number(e.en_revision) || 0;
      return {
        asunto: 'Tu empresa fue aprobada',
        titulo: '¡Tu empresa fue aprobada!',
        parrafos: ['Ya podés publicar todas las vacancias que quieras, gratis y sin límite por día.',
          e.primera ? 'Revisamos tu primera vacancia antes de publicarla y te avisamos por correo cuando salga. Después, las siguientes salen al instante.'
            : n === 1 ? `${yaSalieron ? 'Otra vacancia que cargaste sigue' : 'La vacancia que ya cargaste está'} en revisión. Te avisamos por correo cuando esté lista.`
              : n > 1 ? `${yaSalieron ? `Otras ${n} vacancias que cargaste siguen` : `Las ${n} vacancias que ya cargaste están`} en revisión. Te avisamos por correo cuando estén listas.` : ''],
        boton: ['Publicar una vacancia', PANEL] };
    }
    case 'vacante_publicada': return {
      asunto: `Tu vacancia ya está publicada: ${titulo}`,
      titulo: 'Tu vacancia ya está publicada',
      parrafos: [`«${titulo}»${e.ciudad ? ` (${limpio(e.ciudad, 80)})` : ''} ya aparece en el sitio.`],
      boton: ['Ver la vacancia', `${SITIO}/vacancia/${encodeURIComponent(e.slug || '')}/`] };
    case 'vacante_rechazada': case 'vacante_retirada': {
      const retirada = e.tipo === 'vacante_retirada';
      return {
        asunto: `${retirada ? 'Retiramos tu vacancia' : 'No pudimos publicar tu vacancia'}: ${titulo}`,
        titulo: retirada ? 'Retiramos tu vacancia del sitio' : 'No pudimos publicar tu vacancia',
        parrafos: [`Vacancia: «${titulo}».`, conPunto(`Motivo: ${motivo || 'no cumple las reglas de publicación'}`),
          suspendida ? apelar : `Podés cargarla de nuevo, corregida. ${apelar}`],
        boton: ['Ir a mi panel', PANEL], reglas: true };
    }
    case 'cuenta_rechazada': return {
      asunto: 'No pudimos aprobar tu empresa',
      titulo: 'No pudimos aprobar la cuenta de tu empresa',
      parrafos: [conPunto(`Motivo: ${motivo || 'no pudimos verificar los datos de la empresa'}`), apelar],
      boton: ['Ir a mi panel', PANEL], reglas: true };
    case 'cuenta_suspendida': return {
      asunto: e.definitiva ? 'Tu empresa ya no puede publicar vacancias' : 'Tu empresa no puede publicar vacancias por ahora',
      titulo: e.definitiva ? 'Tu empresa ya no puede publicar vacancias' : `Tu empresa no puede publicar vacancias hasta el ${limpio(e.hasta, 20)}`,
      parrafos: [conPunto(`Motivo: ${motivo || 'no cumplió las reglas de publicación'}`),
        e.definitiva ? 'La suspensión es definitiva y tus vacancias ya no aparecen en el sitio.'
          : 'Tus otras vacancias publicadas siguen en el sitio. Cuando termine el plazo, podés volver a publicar.', apelar],
      boton: ['Ir a mi panel', PANEL], reglas: true };
    default: return {
      asunto: 'Prueba de los avisos a empresas',
      titulo: 'Correo de prueba',
      parrafos: ['Los avisos para las empresas están funcionando. Van a recibir correos con este formato cuando aprobemos su cuenta o revisemos una vacancia.'],
      boton: ['Ir al sitio', `${SITIO}/`] };
  }
}

export function correo({ empresa, eventos }) {
  const nombre = limpio(empresa, 120);
  const suspendida = eventos.some((e) => e.tipo === 'cuenta_suspendida');
  const publicadas = eventos.filter((e) => e.tipo === 'vacante_publicada');
  const hechos = eventos.filter((e) => e.tipo !== 'vacante_publicada' || publicadas.length === 1).map((e) => hecho(e, suspendida, publicadas.length > 0));
  // Varias vacancias publicadas juntas van en una sola lista.
  if (publicadas.length > 1) {
    const t = `${publicadas.length} de tus vacancias ya están publicadas`;
    hechos.push({ asunto: t, titulo: t, parrafos: [], boton: ['Ir a mi panel', PANEL],
      lista: publicadas.map((e) => [limpio(e.titulo, 140), `${SITIO}/vacancia/${encodeURIComponent(e.slug || '')}/`]) });
  }
  // Con varios hechos, el mismo botón y la misma indicación de apelar salen una sola vez, en el último.
  hechos.forEach((h, i) => {
    const despues = hechos.slice(i + 1);
    if (despues.some((o) => o.boton[1] === h.boton[1])) h.sinBoton = true;
    h.parrafos = h.parrafos.filter((p) => p && !(p === APELAR && despues.some((o) => o.parrafos.some((x) => x.includes(APELAR)))));
  });
  const asunto = `${hechos.length === 1 ? hechos[0].asunto : 'Novedades de tu cuenta de empresa'} | Se Busca PY`;
  const reglas = hechos.some((h) => h.reglas);
  const origen = 'Recibís este correo porque registraste tu empresa en Se Busca PY.';
  const dudas = ['¿Tenés dudas? Escribinos desde la página para empresas', `${SITIO}/empresas.html`];

  const texto = [`Hola, ${nombre}:`, '',
    ...hechos.flatMap((h) => [h.titulo.toUpperCase(), ...h.parrafos, ...(h.lista || []).map(([t, u]) => `• ${t}: ${u}`), ...(h.sinBoton ? [] : [`${h.boton[0]}: ${h.boton[1]}`]), '']),
    ...(reglas ? [`Reglas de publicación: ${SITIO}/legal.html#reglas`, ''] : []),
    '—', FRASE, '', `${dudas[0]}: ${dudas[1]}`, origen, ''].join('\r\n');

  const p = (s) => `<p style="margin:0 0 10px">${esc(s)}</p>`;
  const bloque = (h, i) => `<div style="${i ? 'border-top:1px solid #E4E8F1;padding-top:18px;' : ''}margin-bottom:20px">
<p style="margin:0 0 8px;font-size:19px;font-weight:bold;line-height:1.3">${esc(h.titulo)}</p>
${h.parrafos.map(p).join('\n')}
${h.lista ? `<ul style="margin:0 0 14px;padding-left:20px">${h.lista.map(([t, u]) => `<li style="margin-bottom:6px"><a href="${esc(u)}" style="color:#1D4ED8">${esc(t)}</a></li>`).join('')}</ul>` : ''}
${h.sinBoton ? '' : `<p style="margin:14px 0 0"><a href="${esc(h.boton[1])}" style="display:inline-block;background:#F76707;color:#10204A;font-weight:bold;padding:12px 20px;border-radius:8px;text-decoration:none">${esc(h.boton[0])}</a></p>`}</div>`;
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#F3F5FA;font-family:Arial,Helvetica,sans-serif;color:#10204A;font-size:16px;line-height:1.55">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
<div style="background:#10204A;color:#fff;border-radius:14px 14px 0 0;padding:18px 24px;font-size:20px;font-weight:bold">Se Busca <span style="color:#FFA94D">PY</span></div>
<div style="background:#fff;border-radius:0 0 14px 14px;padding:24px">
<p style="margin:0 0 16px">Hola, <strong>${esc(nombre)}</strong>:</p>
${hechos.map(bloque).join('\n')}
${reglas ? `<p style="margin:0;font-size:14px"><a href="${SITIO}/legal.html#reglas" style="color:#1D4ED8">Leer las reglas de publicación</a></p>` : ''}
</div>
<p style="margin:18px 8px 8px;font-size:14px;font-weight:bold">${esc(FRASE)}</p>
<p style="margin:0 8px;color:#5B6785;font-size:13px"><a href="${dudas[1]}" style="color:#5B6785">${esc(dudas[0])}</a>. ${esc(origen)}</p>
</div></body></html>`;
  return { asunto, texto, html };
}

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
// Encabezado con acentos: trozos cortos, como pide el estándar.
const cab = (s) => {
  if (/^[\x20-\x7e]*$/.test(s)) return s;
  const partes = []; let a = '';
  for (const ch of s) { if (Buffer.byteLength(a + ch) > 42) { partes.push(a); a = ''; } a += ch; }
  return [...partes, a].map((x) => `=?UTF-8?B?${Buffer.from(x, 'utf8').toString('base64')}?=`).join('\r\n ');
};
export function eml({ asunto, texto, html }, para) {
  const lim = 'sbpy-' + randomBytes(8).toString('hex');
  return [`From: Se Busca PY <${REMITENTE}>`, `To: <${para}>`, ...(RESPONDER ? [`Reply-To: Se Busca PY <${RESPONDER}>`] : []), `Subject: ${cab(asunto)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`, `Message-ID: <${Date.now()}.${randomBytes(6).toString('hex')}@sebuscapy.github.io>`,
    'Auto-Submitted: auto-generated', 'MIME-Version: 1.0', `Content-Type: multipart/alternative; boundary="${lim}"`, '',
    `--${lim}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(texto),
    `--${lim}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(html), `--${lim}--`, ''].join('\r\n');
}

if (archivo) {
  if (!REMITENTE) { console.error('Falta la cuenta que envía.'); process.exit(1); }
  const lista = JSON.parse(readFileSync(archivo, 'utf8').trim() || '[]');
  mkdirSync(carpeta, { recursive: true });
  let n = 0, hechos = 0;
  for (const x of lista) {
    const para = (x.correos || []).filter((d) => /^[^\s@<>,;:"\\]+@[^\s@<>,;:"\\]+\.[^\s@<>,;:"\\]+$/.test(d));
    const ids = (x.ids || []).filter(Number.isInteger);
    if (!para.length || !ids.length || !x.eventos?.length) continue;
    n++; hechos += x.eventos.length;
    writeFileSync(`${carpeta}/${n}.eml`, eml(correo(x), para.length === 1 ? para[0] : REMITENTE));
    writeFileSync(`${carpeta}/${n}.rcpt`, para.join('\n') + '\n');
    writeFileSync(`${carpeta}/${n}.ids`, ids.join(','));
  }
  console.log(`${n} correo(s) para enviar, ${hechos} novedad(es).`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `enviar=${n}\n`);
}
