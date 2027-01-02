// Llama a canal-whatsapp.mjs en un proceso aparte y sin secretos. Lo usan canais.mjs y pedidos.mjs.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function whatsapp(pedido, aoChegar) {
  return new Promise((fim) => {
    const r = {}, f = spawn(process.execPath, [fileURLToPath(new URL('./canal-whatsapp.mjs', import.meta.url))], { env: { PATH: process.env.PATH, HOME: process.env.HOME, ...(process.env.BAILEYS ? { BAILEYS: process.env.BAILEYS } : {}) }, stdio: ['pipe', 'pipe', 'ignore'] });
    let resto = '', fila = Promise.resolve();
    const mata = setTimeout(() => f.kill('SIGKILL'), 10 * 60e3);
    f.stdout.on('data', (d) => { resto += d; const l = resto.split('\n'); resto = l.pop(); for (const x of l) { let m; try { m = JSON.parse(x); } catch { continue; } if (/^[a-zó ]+\d*$/.test(m.passo || '')) console.log(`WhatsApp: ${m.passo}`); Object.assign(r, m); fila = fila.then(() => aoChegar?.(m)).catch(() => {}); } });
    f.on('close', async () => { clearTimeout(mata); await fila; fim(r); });
    f.stdin.end(JSON.stringify(pedido));
  });
}
