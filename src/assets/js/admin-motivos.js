// Por que uma vaga foi retida ou retirada, em uma frase curta (painel da equipe, em português).
const VIAGEM = /alojamiento|pasaje|exterior|viaje/;
const lista = (w) => w.map((x) => `«${x}»`).join(', ');
function palavras(flags) {
  const viagem = flags.filter((w) => VIAGEM.test(w)), dinheiro = flags.filter((w) => !VIAGEM.test(w));
  return [
    dinheiro.length ? `O texto pode estar pedindo dinheiro ao candidato: aparece ${lista(dinheiro)}` : '',
    viagem.length ? `O texto promete viagem ou moradia, comum em golpes: aparece ${lista(viagem)}` : '',
  ];
}
// Quem retém escreve o motivo em admin_note: «robô: …» (em espanhol) ou «claude: …» (em português). Frase nova sem tradução aparece como ele escreveu.
const NOTAS = [
  [/pide dinero o .*no pagarse/i, 'O anúncio original pede dinheiro ao candidato ou diz que o trabalho pode não ser pago'],
  [/no pagarse/i, 'O anúncio original diz que o trabalho pode não ser pago'],
  [/pide dinero/i, 'O anúncio original pede dinheiro ao candidato'],
  [/pala(?:bras|vras) de (?:alerta|riesgo|risco)/i, 'O texto tem palavras de risco'],
  [/residir fuera|vivir .*otro pa[ií]s/i, 'O anúncio exige morar fora do Paraguai'],
  [/no acepta postulantes de Paraguay/i, 'O anúncio não aceita candidatos do Paraguai'],
  [/sali[oó] del sitio/i, 'A vaga saiu do site da empresa'],
];
export function motivoRobo(nota) {
  const m = String(nota || '').match(/^\s*(?:rob[oôó]|claude|busca di[aá]ria)\s*:\s*([\s\S]+)/i);
  if (!m) return '';
  return NOTAS.find(([re]) => re.test(m[1]))?.[1] || m[1].trim().replace(/\.+$/, '').replace(/^./, (x) => x.toUpperCase());
}
export function motivosRetida(j) {
  const flags = j.flags || [], robo = motivoRobo(j.admin_note) || (j.source === 'daily' ? String(j.admin_note || '').trim() : '');
  const r = [
    flags.length && /pala(?:bras|vras) de (?:alerta|riesgo|risco)/i.test(j.admin_note || '') ? '' : robo,
    ...palavras(flags),
    j.companies && j.companies.status && j.companies.status !== 'approved' ? 'A empresa ainda não foi aprovada' : '',
    j.review_reason === 'edit' ? 'A empresa alterou a vaga depois de publicada: confira o texto e o link' : '',
    j.review_reason === 'link' ? 'É uma das primeiras vagas desta empresa com link externo: abra com cuidado e confira' : '',
    j.review_reason === 'first' ? 'É a primeira vaga de uma empresa aprovada sozinha pelo e-mail corporativo: confira a empresa (RUC e site) e o texto. Depois de publicar esta, as próximas saem direto' : '',
  ].filter(Boolean);
  return r.length ? r : ['O motivo não ficou registrado: confira o texto e o anúncio original'];
}
