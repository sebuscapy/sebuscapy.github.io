// Configuración pública del sitio. Estos valores NO son secretos: la clave "anon" de Supabase
// está pensada para el navegador y la seguridad la dan las reglas (RLS) de la base de datos.
// Mientras estén vacíos, el sitio funciona en modo demostración con vacancias de ejemplo.
export const CONFIG = {
  SUPABASE_URL: 'https://zjmtwfiubzjkhaowovwp.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_5wqKi-311ZnTIf49MWu_nw_0Uw4as69',
  TURNSTILE_SITE_KEY: '',
  SITE_URL: 'https://willianbritolisboa.github.io/sebuscapy.github.io', // cambiar a https://sebuscapy.github.io al transferir el repositorio
  CONTACT_EMAIL: '',
};
// ?demo=1 en la dirección fuerza el modo demostración (para pruebas sin tocar la base real)
export const DEMO = !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY || new URLSearchParams(location.search).has('demo');
