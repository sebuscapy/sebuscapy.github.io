// Confiabilidade de um conjunto de indicadores: período, fontes, amostra, cobertura e o que ainda depende de integração.
// Regra do projeto: com menos de 10 registros, menos de 30 dias de histórico ou sem período anterior, o aviso aparece sozinho.
export const AVISO = {
  pt: 'Base inicial em consolidação — interpretar como sinal preliminar',
  es: 'Base inicial en consolidación — interpretar como señal preliminar',
};
// Fontes externas. «pendente» aparece como «Pendente de integração»; as outras não fazem falta.
export const INTEGRACOES = {
  search_console: { nome: 'Google Search Console', situacao: 'pendente', motivo: 'páginas indexadas e buscas no Google' },
  ga4: { nome: 'Google Analytics 4', situacao: 'nao_usa', motivo: 'traria cookies do Google; a medição é própria e só com permissão' },
  cloudflare: { nome: 'Cloudflare', situacao: 'nao_se_aplica', motivo: 'o site fica no GitHub Pages, sem Cloudflare na frente' },
  disponibilidade: { nome: 'Disponibilidade', situacao: 'propria', motivo: 'verificação própria a cada 5 minutos' },
};
const DIA = 86400000;
export const dias = (de, ate) => Math.round((Date.parse(`${ate}T12:00Z`) - Date.parse(`${de}T12:00Z`)) / DIA) + 1;

// medidas: as que o relatório usa. registros: tamanho do recorte principal (vagas, empresas…); sem ele vale a menor amostra.
export function confiabilidade({ medidas, bruto, limiares, registros, integracoes = [] }) {
  const l = Object.values(medidas), boas = l.filter((x) => x.valor != null), amostras = boas.map((x) => x.amostra).filter((x) => x != null);
  const amostra = registros ?? (amostras.length ? Math.min(...amostras) : 0);
  const historico = bruto.historico_desde ? dias(bruto.historico_desde, bruto.atual.ate) : 0, anterior = !!bruto.anterior.movimento || !!bruto.anterior.situacao;
  const motivos = [];
  if (amostra < limiares.amostra_min.valor) motivos.push({ id: 'amostra', valor: amostra, minimo: limiares.amostra_min.valor });
  if (historico < limiares.historico_min.valor) motivos.push({ id: 'historico', valor: historico, minimo: limiares.historico_min.valor });
  if (!anterior) motivos.push({ id: 'sem_anterior', valor: 0, minimo: 1 });
  return {
    periodo: { de: bruto.atual.de, ate: bruto.atual.ate, dias: dias(bruto.atual.de, bruto.atual.ate), em_curso: bruto.atual.ate === bruto.hoje },
    comparacao: anterior ? { de: bruto.anterior.de, ate: bruto.anterior.ate, foto: bruto.anterior.foto || null } : null,
    historico, amostra, cobertura: l.length ? boas.length / l.length : 0,
    fontes: [...new Set(boas.map((x) => x.fonte))],
    pendentes: [...l.filter((x) => x.valor == null).map((x) => ({ id: x.id, motivo: x.pendencia })), ...integracoes.filter((k) => INTEGRACOES[k]?.situacao === 'pendente').map((k) => ({ id: k, motivo: 'integracao' }))],
    preliminar: motivos.length > 0, motivos,
  };
}
