import mercado from './mercado.js';
import anuncios from './anuncios.js';
import audiencia from './audiencia.js';
import gestao from './gestao.js';
import tecnica from './tecnica.js';
export const REGRAS = [...mercado, ...anuncios, ...audiencia, ...gestao, ...tecnica];
