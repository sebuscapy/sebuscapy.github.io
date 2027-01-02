// Uso: node testes/canal-post.mjs
globalThis.location = { hostname: 'x', search: '' };
const { elegir, textoCanal } = await import('../src/assets/js/canal-post.js');
let falhas = 0; const ok = (n, c) => { console.log(`  ${c ? 'OK   ' : 'FALHA'} ${n}`); if (!c) falhas++; };
const v = (id, city, company_name, modality = 'presencial') => ({ id, slug: `s-${id}`, title: `Cargo *${id}*`, city, company_name, modality, source: 'daily' });
const l = [v(1, 'Asunción', 'A', 'remoto'), v(2, 'Asunción', 'B'), v(3, 'Asunción', 'C'), v(4, 'Luque', 'D'), v(5, 'Luque', 'b ')];
const e = elegir(l);
ok('Uma por empresa, cidades diferentes antes, remotas no fim', e.map((x) => x.id).join() === '2,4,3,1');
ok('Respeita o máximo', elegir(l, 2).length === 2);
ok('Vaga confidencial não mostra a empresa', !textoCanal([{ ...v(6, 'Pilar', 'Secreta'), confidential: true }], 'https://x/').includes('Secreta'));
const t = textoCanal(e, 'https://x/');
ok('Link próprio, com a origem', t.includes('https://x/vacancia/s-2/?utm_source=whatsapp') && t.includes('*Cargo 2*') && t.includes('\nRemoto · A\n'));
process.exit(falhas ? 1 : 0);
