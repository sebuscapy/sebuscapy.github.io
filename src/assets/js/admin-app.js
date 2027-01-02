// O painel como aplicativo no celular e os avisos para a equipe (web push, grátis, um por aparelho).
import { adminPushAtivar, adminPushAtivo, adminPushSair, adminPushTeste, pushChave } from './api.js';
import { $$, esc, toast, storage } from './lib.js';

const ADIAR = 'sebuscapy-painel-app';
const iOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const serve = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = (b64) => Uint8Array.from(atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
let inscricao = null, convite = null, abre = () => {};
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); convite = e; pinta(); });
window.addEventListener('appinstalled', () => { convite = null; pinta(); });

function pinta() {
  const passos = iOS() && !instalado();
  const html = passos
    ? '<strong style="font-size:18px">Painel no seu iPhone</strong><p style="margin-top:6px">Instale o painel como aplicativo para receber os avisos no celular:</p><ol style="margin:8px 0 0;padding-left:22px;line-height:1.7"><li>No Safari, com esta página aberta, toque em <strong>Compartilhar</strong> (o quadrado com a seta para cima).</li><li>Escolha <strong>Adicionar à Tela de Início</strong> e toque em <strong>Adicionar</strong>.</li><li>Abra o <strong>Painel PY</strong> pelo ícone novo e entre com a sua conta.</li><li>Toque em <strong>Ativar avisos neste aparelho</strong>.</li></ol>'
    : `<strong style="font-size:18px">Avisos no celular</strong><p style="margin-top:6px">${!serve() ? 'Este navegador não recebe avisos. No celular, use o Safari (iPhone) ou o Chrome (Android).'
      : Notification.permission === 'denied' ? 'Os avisos estão bloqueados. Libere nos ajustes do aparelho, em Notificações, e abra o painel de novo.'
      : inscricao ? '<strong>Ativados neste aparelho.</strong> Você recebe o resultado de cada busca, o início das que pedir aqui, os erros e o que espera a sua análise.'
      : 'Receba o resultado de cada busca de vagas, os erros e o que espera a sua análise, mesmo com o painel fechado.'}</p>
      <p class="row" style="gap:8px;margin-top:10px">${serve() && Notification.permission !== 'denied' ? (inscricao ? '<button type="button" class="btn btn-dark btn-sm" data-app="teste">Enviar um teste</button><button type="button" class="btn btn-line btn-sm" data-app="sair">Desativar</button>' : '<button type="button" class="btn btn-dark btn-sm" data-app="ativar">Ativar avisos neste aparelho</button>') : ''}${convite && !instalado() ? '<button type="button" class="btn btn-line btn-sm" data-app="instalar">Instalar o painel</button>' : ''}</p>`;
  $$('[data-painel-app]').forEach((c) => {
    const inicio = c.dataset.painelApp === 'inicio';
    c.hidden = inicio && (!!inscricao || storage(ADIAR) === '1' || (!passos && !serve()));
    c.innerHTML = html + (inicio ? '<p style="margin-top:8px"><button type="button" data-app="depois" style="background:none;border:0;padding:6px 0;font:inherit;font-size:14px;text-decoration:underline;cursor:pointer">Agora não (fica em Sistema)</button></p>' : '');
  });
}
export async function iniciarApp(abrirAba) {
  abre = abrirAba;
  try {
    if (serve()) {
      navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.aba) abre(e.data.aba); });
      const s = await (await navigator.serviceWorker.getRegistration('./'))?.pushManager.getSubscription();
      inscricao = s && (await adminPushAtivo(s.endpoint)) ? s : null;
    }
  } catch { inscricao = null; }
  pinta();
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-app]'); if (!b) return;
  const que = b.dataset.app;
  if (que === 'depois') { storage(ADIAR, '1'); pinta(); return; }
  b.disabled = true;
  try {
    if (que === 'instalar') { await convite.prompt(); convite = null; }
    if (que === 'teste') toast((await adminPushTeste(inscricao.endpoint)) === 'ok' ? 'Teste pedido: chega em um ou dois minutos' : 'Espere um minuto para pedir outro teste');
    if (que === 'sair') { await adminPushSair(inscricao.endpoint); await inscricao.unsubscribe(); inscricao = null; toast('Avisos desativados'); }
    if (que === 'ativar') {
      if ((await Notification.requestPermission()) !== 'granted') { pinta(); toast('Sem a sua permissão o celular não mostra os avisos.'); return; }
      const chave = await pushChave(); if (!chave) throw new Error('sem chave');
      await navigator.serviceWorker.register('sw.js');
      const reg = await navigator.serviceWorker.ready;
      const s = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(chave) }));
      await adminPushAtivar(s); inscricao = s;
      await adminPushTeste(s.endpoint).catch(() => {});
      toast('Avisos ativados: um teste chega em um ou dois minutos');
    }
    pinta();
  } catch { b.disabled = false; toast('Não foi possível. Tente de novo.'); }
});
