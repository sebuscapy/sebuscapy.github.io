// Proceso aparte para WhatsApp: recibe un pedido por la entrada y contesta con líneas JSON. No conoce la base ni ningún secreto,
// porque corre una biblioteca de terceros (baileys). Nunca escribe en el registro: la salida la lee solo canais.mjs.
import { mkdtemp, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';

const di = (x) => process.stdout.write(JSON.stringify(x) + '\n');
let entrada = ''; for await (const c of process.stdin) entrada += c;
const p = JSON.parse(entrada);
const B = await import(process.env.BAILEYS || 'baileys');
const pasta = await mkdtemp(join(tmpdir(), 'wa-'));
for (const [n, t] of Object.entries(p.arquivos || {})) await writeFile(join(pasta, basename(n)), t);
const mudo = new Proxy({}, { get: (_, k) => (k === 'child' ? () => mudo : k === 'level' ? 'silent' : () => {}) });
const { state, saveCreds } = await B.useMultiFileAuthState(pasta);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const arquivos = async () => Object.fromEntries(await Promise.all((await readdir(pasta)).map(async (n) => [n, await readFile(join(pasta, n), 'utf8')])));

// Un cero de más después de 595 impide el vínculo. En Brasil, muchas cuentas siguen sin el noveno dígito: se prueba de las dos formas.
const numeros = (t) => {
  const n = t.replace(/^(595|54)0+/, '$1');
  const br = n.match(/^55(\d{2})(9?)(\d{8})$/);
  return br ? [`55${br[1]}9${br[3]}`, `55${br[1]}${br[3]}`] : [n];
};
// Abre la conexión. Después de aceptar el código, WhatsApp cierra con 515 y hay que volver a entrar con las mismas credenciales.
// Si nadie escribe el código, WhatsApp cierra a los 160 segundos: se pide otro, hasta tres veces.
async function conecta() {
  const lista = p.telefone ? numeros(p.telefone) : [];
  for (let i = 0, codigos = 0; i < 6; i++) {
    const r = await new Promise((fim) => {
      const s = B.makeWASocket({ auth: state, logger: mudo, syncFullHistory: false, markOnlineOnConnect: false });
      let pediu = false;
      const limite = setTimeout(() => { s.end?.(); fim({ codigo: 408 }); }, 200000);
      s.ev.on('creds.update', async (c) => { if (c?.registered) di({ passo: 'codigo aceptado' }); await saveCreds(); });
      s.ev.on('connection.update', async (u) => {
        if (u.qr && p.telefone && !pediu && !state.creds.registered) {
          pediu = true;
          try { di({ codigo: await s.requestPairingCode(lista[codigos++ % lista.length]) }); }
          catch (e) { clearTimeout(limite); s.end?.(); fim({ codigo: e?.output?.statusCode || 400, recusado: true }); }
        }
        if (u.connection === 'open') { clearTimeout(limite); fim({ s }); }
        if (u.connection === 'close') { clearTimeout(limite); fim({ codigo: u.lastDisconnect?.error?.output?.statusCode || 0 }); }
      });
    });
    if (r.s) return r.s;
    di({ passo: `${r.recusado ? 'pedido rechazado' : 'conexión cerrada'} ${Number(r.codigo) || 0}` });
    if (!p.telefone && [401, 403].includes(r.codigo)) { di({ caiu: r.codigo }); return null; }
    if (p.telefone && !state.creds.registered && codigos >= 3) break;
    await espera(r.codigo === 515 ? 1500 : 3000);
  }
  di({ erro: 'sem conexão com o WhatsApp' });
  return null;
}

const s = await conecta();
if (s) {
  try {
    if (p.telefone) { await espera(8000); di({ ligado: true }); }
    // Comunidad solo con el grupo de avisos: escribe el robô y los miembros no ven los números de los demás.
    if (p.criarGrupo) {
      const r = await s.query({ tag: 'iq', attrs: { type: 'set', xmlns: 'w:g2', to: '@g.us' }, content: [{ tag: 'create', attrs: { subject: p.criarGrupo.nome }, content: [
        { tag: 'description', attrs: { id: String(Date.now()) }, content: [{ tag: 'body', attrs: {}, content: Buffer.from(p.criarGrupo.descricao) }] },
        { tag: 'parent', attrs: { default_membership_approval_mode: 'request_required' } }] }] });
      const id = r?.content?.find?.((x) => x.tag === 'group')?.attrs?.id;
      if (!id) throw new Error('o WhatsApp não criou o grupo');
      const mae = id.includes('@') ? id : `${id}@g.us`;
      await espera(3000);
      const avisos = (await s.communitySubgroups(mae)).find((x) => x.defaultSubgroup)?.id, convite = await s.communityInviteCode(mae);
      if (!avisos || !convite) throw new Error('o grupo ficou incompleto');
      di({ grupo: { id: avisos, mae, convite } });
    }
    // Entrar por el enlace no debe esperar la aprobación de nadie: no hay una persona mirando los pedidos.
    if (p.grupoAberto) {
      const m = await s.communityMetadata(p.grupoAberto);
      di({ passo: m?.joinApprovalMode ? 'grupo con aprobacion' : 'grupo abierto' });
      if (m?.joinApprovalMode) { await s.groupJoinApprovalMode(p.grupoAberto, 'off'); di({ passo: 'aprobacion apagada' }); }
      di({ passo: `miembros ${Number(m?.size || m?.participants?.length) || 0}` });
    }
    // Un destino que falla no impide los otros.
    for (const d of p.envios || []) {
      try {
        const para = d.convite ? (await s.newsletterMetadata('invite', d.convite))?.id : d.id;
        if (!para) throw new Error('canal não encontrado');
        const m = await s.sendMessage(para, { image: { url: p.imagem }, caption: p.texto });
        if (!m?.key?.id) throw new Error('o WhatsApp não confirmou o post');
        await espera(5000);
        di({ [d.destino]: 'ok' });
      } catch (e) { di({ [d.destino]: String(e?.message || 'erro').slice(0, 150) }); }
    }
  } catch (e) { di({ erro: String(e?.message || 'erro').slice(0, 150) }); }
  await saveCreds();
  di({ arquivos: await arquivos() });
  s.end?.();
}
await rm(pasta, { recursive: true, force: true });
process.exit(0);
