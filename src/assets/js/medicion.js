// Medición de visitas, solo con permiso (cookies.js). Se mandan fechas y sumas, nunca un identificador:
//   visita_registrar  una vez por día: cuándo fue la visita anterior y la primera (para saber si la gente vuelve).
//                     La base estima ahí mismo la ciudad por la conexión y no anota la dirección IP.
//   pagina_medir      por página: tiempo a la vista y velocidad, ya convertida en buena, mejorable o mala
import { CONFIG, DEMO } from './config.js';
import { leer, poner, permiso } from './cookies.js';
import { browserCountry } from './timezones.js';
import { storage } from './lib.js';

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const FECHA = /^(\d{4}-\d\d-\d\d)\.(\d{4}-\d\d-\d\d)$/;
const idioma = () => (document.documentElement.dataset.lang === 'pt' ? 'pt' : 'es');
const aparato = matchMedia('(pointer: coarse)').matches ? 'celular' : 'computadora';
const medible = () => !DEMO && permiso().visitas && !navigator.webdriver && !/bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent) && storage('sebuscapy-admin') !== '1';
const rpc = (nombre, datos) => fetch(`${CONFIG.SUPABASE_URL}/rest/v1/rpc/${nombre}`, { method: 'POST', keepalive: true, headers: { apikey: CONFIG.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });

async function registrarVisita(fuente, perfil) {
  if (!medible()) return;
  const dia = hoy(), antes = leer('sbpy_visitas'), m = FECHA.exec(antes || '');
  if (m && m[2] >= dia) return;
  poner('sbpy_visitas', `${m ? m[1] : dia}.${dia}`, 180);
  try {
    const r = await rpc('visita_registrar', { p_primera: m ? m[1] : null, p_anterior: m ? m[2] : null, p_idioma: idioma(), p_pais: browserCountry(), p_aparato: aparato, p_fuente: fuente || 'directo', p_perfil: perfil, p_ciudad: true });
    if (!r.ok) throw new Error(r.status);
  } catch { if (permiso().visitas) poner('sbpy_visitas', antes || '', antes ? 180 : 0); }   // no se contó: se intenta en la próxima página
}

// Las vacancias, empresas y búsquedas por ciudad se suman juntas: no se anota cuál fue.
function pagina() {
  const p = location.pathname.replace(/index\.html$/, '');
  return /^\/(vacancia|empresas|trabajo)\/./.test(p) ? p.replace(/^(\/[^/]+\/).*/, '$1') : p;
}
const nivel = (v, buena, mala) => (v == null ? null : v <= buena ? 'b' : v <= mala ? 'm' : 'r');

export function iniciarMedicion({ fuente, perfil }) {
  registrarVisita(fuente, perfil);
  document.addEventListener('cookieschange', () => registrarVisita(fuente, perfil));
  let lcp = null, inp = null, cls = null, ventana = 0, ini = 0, fin = 0, desde = document.hidden ? null : performance.now(), visto = 0, contada = false;
  const oculta = document.hidden;   // abierta en otra pestaña: su velocidad no dice nada
  const mirar = (type, fn, extra) => { try { if (PerformanceObserver.supportedEntryTypes.includes(type)) new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch { /* navegador viejo */ } };
  mirar('largest-contentful-paint', (e) => { lcp = e.startTime; });
  mirar('event', (e) => { if (e.interactionId) inp = Math.max(inp || 0, e.duration); }, { durationThreshold: 40 });
  try { if (PerformanceObserver.supportedEntryTypes.includes('layout-shift')) cls = 0; } catch { /* idem */ }
  mirar('layout-shift', (e) => {
    if (e.hadRecentInput) return;
    if (ventana && e.startTime - fin < 1000 && e.startTime - ini < 5000) ventana += e.value; else { ventana = e.value; ini = e.startTime; }
    fin = e.startTime; cls = Math.max(cls, ventana);
  });
  const enviar = () => {
    if (desde !== null) { visto += performance.now() - desde; desde = null; }
    if (!medible()) { visto = 0; return; }
    const segundos = Math.min(1800, Math.round(visto / 1000));
    if (contada && !segundos) return;
    const v = contada || oculta ? {} : { lcp: nivel(lcp, 2500, 4000), inp: nivel(inp, 200, 500), cls: nivel(cls, 0.1, 0.25) };
    // sendBeacon con un formulario simple: sale aunque la persona cambie de página y no necesita consulta previa (CORS).
    const datos = { p_pagina: pagina(), p_idioma: idioma(), p_aparato: aparato, p_segundos: segundos, p_nueva: !contada, p_lcp: v.lcp, p_inp: v.inp, p_cls: v.cls };
    navigator.sendBeacon?.(`${CONFIG.SUPABASE_URL}/rest/v1/rpc/pagina_medir?apikey=${CONFIG.SUPABASE_ANON_KEY}`, new URLSearchParams(Object.entries(datos).filter(([, x]) => x != null)));
    contada = true; visto = 0;
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) enviar(); else desde = performance.now(); });
  addEventListener('pagehide', enviar);
}
