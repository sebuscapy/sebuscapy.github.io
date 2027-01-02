# Relatórios estratégicos

Os 55 relatórios do painel (aba «Relatórios estratégicos»). Cada um mede, compara, mostra até 3 alertas e até 3 recomendações, sempre com o número que os justifica.

**Regras que não mudam**
- Nenhum número é inventado. O que não existe aparece como «Falta medir», «Sem registros no período» ou «Pendente de integração».
- Todo alerta e toda dica citam a evidência. Sem evidência, não aparecem.
- Menos de 10 registros, menos de 30 dias de histórico ou sem período anterior: o relatório avisa que é sinal preliminar.
- Um documento nunca mistura português e espanhol.
- Este repositório é público: metas, textos da equipe e números reais ficam na base, nunca aqui.

## Gerar um relatório em português ou espanhol
1. No painel, abra «Relatórios estratégicos» e escolha o relatório (ou digite o código, como `GES-50`, e Enter).
2. Preencha as condições: período, área, cidade, e o que mais ele pedir.
3. Em «Idioma do relatório», escolha português ou espanhol.
4. Em «Entregar como», escolha tela, PDF, planilha ou Markdown, e toque em «Gerar relatório».

No espanhol, as tabelas do anexo que só existem em português não são mostradas. Os 6 blocos saem completos nos dois idiomas.

## Atualizar os snapshots (fotos do histórico)
Não é preciso fazer nada. A base tira sozinha uma foto por semana (segunda-feira) e uma por mês (dia 1º), com nova tentativa no dia seguinte, na tabela `relatorio_snapshots`. O formato está em `snapshots/formato.json`. Movimento (visitas, leituras, cliques) é recalculado para qualquer período; a foto guarda o que some com o tempo, como as vagas no ar.

Para tirar uma foto à mão, na base: `select agendador.relatorio_fotografar('semanal');` (ou `'mensal'`). Ela cobre a última semana ou o último mês completo.

## Mudar um limiar
No painel, abra «Dados e limiares», mude «Atenção» ou «Ação» e guarde. Vale na hora, para todos. `insightsEngine/thresholds.json` guarda só os valores de partida e a faixa aceita de cada um. As metas ficam no Início do painel.

## Preencher os dados qualitativos
Comparativo, premissas de receita, riscos, conformidade e roteiro são escritos pela equipe.
1. Em «Dados e limiares», baixe o arquivo atual ou o modelo em branco (os modelos estão em `modelos/`).
2. Edite e envie de volta. O painel confere o formato, aponta o campo com erro e mostra quanto está preenchido.

## Como está organizado
| Pasta | O que faz |
|---|---|
| `metrics/` | Mede: valor, período anterior, variação, amostra e fonte de cada indicador |
| `insightsEngine/rules/` | Regras: condição, título, evidência e dica, em português e espanhol |
| `insightsEngine/lenses/` | As 5 lentes (investidor, empresa e RH, parceiro comercial, candidato e comunidade, técnico e gestão) e a leitura estratégica de cada assunto |
| `insightsEngine/motor.js` | Junta tudo, ordena por impacto e esforço, define o selo |
| `templates/` | Os 6 blocos em HTML (tela e PDF) e Markdown |
| `catalogo.js` | O que cada relatório mostra: lente, indicadores e assuntos |

A tela fica em `src/assets/js/admin-estrategicos.js`, e o dicionário do anexo em espanhol em `admin-relatorios-es.js`. Um rótulo novo de tabela precisa entrar nesse dicionário; sem isso, ele não aparece no espanhol.

### Acrescentar uma regra
Em `insightsEngine/rules/`, acrescente `{ id, temas, t: [pt, es], f, ev: [pt, es], dica }`. `f` recebe as medidas e devolve `null` ou `{ nivel, amostra, … }`, com nível `acao`, `atencao` ou `info`. A evidência precisa de um número. Use `fato: 1` só quando a regra não depende de amostra, como um link quebrado.

### Ordem e selo
O assunto principal do relatório vem primeiro. O selo é o pior resultado entre indicadores e sinais, com duas travas: assunto secundário não gera «Ação imediata», e resultado de público ou mercado com base preliminar também não. Metas, prazos e itens técnicos, que são fatos, podem gerar.

## Testes
```
node testes/relatorios.mjs          # medidas, limiares e textos
node testes/motor-relatorios.mjs    # regras, lentes e os 55 relatórios nos dois idiomas
npm run build:demo && (cd dist && python3 -m http.server 8765 &) && node testes/telas.cjs
```

## Pendente de integração
Páginas indexadas e buscas no Google dependem de ligar o Search Console.
