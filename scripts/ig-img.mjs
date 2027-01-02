// Imágenes para Instagram (JPEG: es el único formato que acepta). Por cada vacancia reciente, una publicación (1080x1350) y una historia (1080x1920);
// además, la portada del carrusel en 24 versiones. El visual (tonos, motivos y dibujos) está en arte.mjs.
import { writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';
import { elegir } from '../src/assets/js/canal-post.js';
import { vacanciaPost, vacanciaHistoria, resumenPortada, fraseArte, RESUMENES } from './arte.mjs';
import { diaPY, rutaFrase } from './frases.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

export async function imagenesInstagram(jobs, OUT, max = 100) {
  const { Resvg } = await import('@resvg/resvg-js');
  const font = { fontFiles: [join(HERE, 'fonts/Bricolage-ExtraBold.ttf'), join(HERE, 'fonts/InstrumentSans-SemiBold.ttf')], loadSystemFonts: false };
  const jpg = (svg) => { const r = new Resvg(svg, { font, fitTo: { mode: 'width', value: 1080 } }).render(); return jpeg.encode({ data: r.pixels, width: r.width, height: r.height }, 84).data; };
  const pasta = join(OUT, 'assets/img/ig');
  await mkdir(pasta, { recursive: true });
  for (let n = 1; n <= RESUMENES; n++) await writeFile(join(pasta, `portada-${n}.jpg`), jpg(resumenPortada(n)));
  await writeFile(join(pasta, 'portada.jpg'), jpg(resumenPortada(1)));
  // Mensaje del día: el de hoy y el de mañana, para que ya esté en el sitio cuando toque publicarlo.
  await mkdir(join(OUT, 'assets/img/frases'), { recursive: true });
  for (const dia of [diaPY(), diaPY(Date.now(), 1)]) for (const [red, alto] of [['whatsapp', 1080], ['telegram', 1350], ['historia', 1920]]) await writeFile(join(OUT, rutaFrase(dia, red)), jpg(fraseArte(dia, alto)));
  const nuevas = jobs.filter((j) => Date.now() - new Date(j.published_at) < 72 * 3600e3).sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)));
  const lista = elegir(nuevas, max);
  for (const j of lista) {
    await writeFile(join(pasta, `${j.slug}.jpg`), jpg(vacanciaPost(j)));
    await writeFile(join(pasta, `${j.slug}-historia.jpg`), jpg(vacanciaHistoria(j)));
  }
  return lista.length;
}
