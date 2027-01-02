// Configuración pública del sitio. Estos valores NO son secretos: la clave "anon" de Supabase
// está pensada para el navegador y la seguridad la dan las reglas (RLS) de la base de datos.
// Mientras estén vacíos, el sitio funciona en modo demostración con vacancias de ejemplo.
export const CONFIG = {
  SUPABASE_URL: 'https://zjmtwfiubzjkhaowovwp.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_5wqKi-311ZnTIf49MWu_nw_0Uw4as69',
  TURNSTILE_SITE_KEY: '0x4AAAAAAGqI0Cqfj0mZg5tu',
  SITE_URL: 'https://sebuscapy.github.io',
  WHATSAPP_CANAL: 'https://whatsapp.com/channel/0029Vb9Mf9BIt5ru6PkgfJ3d',   // enlace del canal (https://whatsapp.com/channel/...); vacío = el botón no aparece
  INSTAGRAM: 'https://www.instagram.com/sebuscapy/',   // perfil oficial; vacío = el botón no aparece
  TELEGRAM_CANAL: 'https://t.me/sebuscapy',   // enlace del canal (https://t.me/...)
  WHATSAPP_GRUPO: 'https://chat.whatsapp.com/HUziJ5RFz2N0AOTfqhHYcx',   // enlace para entrar al grupo; vacío = sin enlace en el sitio
  TELEGRAM_GRUPO: 'https://t.me/+wklkaeN97VE0NDYx',   // enlace para entrar al grupo; vacío = sin enlace en el sitio
};
// ?demo=1 en la dirección fuerza el modo demostración (para pruebas sin tocar la base real)
export const DEMO = !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY || (/^(localhost|127\.0\.0\.1)$/.test(globalThis.location?.hostname) && new URLSearchParams(location.search).has('demo'));
