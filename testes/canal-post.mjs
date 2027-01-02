// Uso: node testes/canal-post.mjs
globalThis.location = { hostname: 'x', search: '' };
const { elegir, textoWhatsapp, textoTelegram } = await import('../src/assets/js/canal-post.js');
let falhas = 0; const ok = (n, c) => { console.log(`  ${c ? 'OK   ' : 'FALHA'} ${n}`); if (!c) falhas++; };
const v = (id, city, company_name, modality = 'presencial') => ({ id, slug: `s-${id}`, title: `Cargo *${id}*`, city, company_name, modality, source: 'daily' });
const l = [v(1, 'Asunción', 'A', 'remoto'), v(2, 'Asunción', 'B'), v(3, 'Asunción', 'C'), v(4, 'Luque', 'D'), v(5, 'Luque', 'b ')];
const e = elegir(l);
ok('Uma por empresa, cidades diferentes antes, remotas no fim', e.map((x) => x.id).join() === '2,4,3,1');
ok('Respeita o máximo', elegir(l, 2).length === 2);
ok('Vaga confidencial não mostra a empresa', !textoWhatsapp([{ ...v(6, 'Pilar', 'Secreta'), confidential: true }], 'https://x/').includes('Secreta'));
const t = textoWhatsapp(e, 'https://x/');
ok('Link próprio, com a origem', t.includes('https://x/vacancia/s-2/?utm_source=whatsapp') && t.includes('*Cargo 2*') && t.includes('\nRemoto · A\n'));
const g = textoTelegram(Array.from({ length: 12 }, (_, i) => ({ ...v(i, 'Asunción', `Empresa <${i}> & Cía`), title: 'Cargo con un nombre bastante largo para probar el límite de letras' })), 'https://x/');
ok('Telegram: cabe no limite e escapa os sinais', g.vagas.length < 12 && g.vagas.length > 3 && g.texto.includes('&lt;0&gt; &amp; Cía') && !g.texto.includes('<0>'));
process.exit(falhas ? 1 : 0);
