// Modelos de carta: copiar al portapapeles.
import { boot } from './app.js';
import { t } from './i18n.js';
import { toast } from './lib.js';

boot({ page: 'guia' });
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copiar]'); if (!b) return;
  const carta = b.parentElement.querySelector('.carta');
  try { await navigator.clipboard.writeText(carta.textContent); toast(t('Texto copiado')); }
  catch { getSelection().selectAllChildren(carta); toast(t('Copialo con el menú de tu teléfono o con Ctrl+C.')); }
});
