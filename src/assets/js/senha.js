// ¿La contraseña ya apareció en una filtración? Consulta gratis la lista pública Pwned Passwords (Have I Been Pwned).
// La contraseña no sale del aparato: se mandan solo los 5 primeros caracteres de su huella SHA-1 y la comparación se hace aquí.
// Si el servicio no responde en 4 segundos, no se frena a nadie.
export async function vazada(senha) {
  try {
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(senha)))].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const r = await fetch(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' }, referrerPolicy: 'no-referrer', credentials: 'omit', signal: AbortSignal.timeout(4000) });
    if (!r.ok) return false;
    const resto = h.slice(5);
    return (await r.text()).split('\n').some((l) => { const [s, n] = l.trim().split(':'); return s === resto && Number(n) > 0; });   // con 0 son renglones de relleno
  } catch { return false; }
}
export const AVISO_VAZADA = 'Esa contraseña ya apareció en filtraciones de otros sitios y es fácil de adivinar. Elegí otra.';
