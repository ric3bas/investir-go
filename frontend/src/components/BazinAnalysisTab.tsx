import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Activity,
  BadgeCheck,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  Download,
  FileJson,
  Gauge,
  HeartPulse,
  Info,
  Landmark,
  Scale,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { Ativo } from '../types';
import { analyzeBazin, compareBazin } from '../domain/bazin/engine';
import { BAZIN_DEMO_DATASETS, buildPartialBazinDatasets, isBazinDataset } from '../domain/bazin/demoData';
import { BazinAnalysis, BazinDataset, BazinMetric, BazinMetricKey } from '../domain/bazin/types';

interface FundamentalAnalysisTabProps {
  ativos: Ativo[];
}

const percentage = new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const number = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
const scoreNumber = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 1 });

interface IndicatorExplanation {
  title: string;
  description: string;
  formula?: string;
  formulaNotation?: string;
  formulaTerms?: Array<{ term: string; meaning: string }>;
  interpretation: string;
  example?: string;
  calculationData?: Array<{ label: string; value: string }>;
  calculationExpression?: string;
  disclaimer?: string;
}

type HealthBand = {
  label: 'Ótimo' | 'Saudável' | 'Atenção' | 'Frágil' | 'Sem dados' | 'Referência' | 'Informativo';
  className: string;
  dotClassName: string;
};

const SCORE_EXPLANATION: IndicatorExplanation = {
  title: 'Como entender a nota da empresa',
  description: 'A nota resume a qualidade do negócio, a situação financeira, os dividendos, o preço e a administração da empresa em uma escala de 0 a 10.',
  interpretation: '0–2,9: frágil. 3–4,9: atenção. 5–7,9: saudável. 8–10: ótimo resultado. Sem nota significa que menos de 60% dos dados necessários estão disponíveis.',
  disclaimer: 'A nota é comparativa e educacional. Ela não substitui análise dos riscos nem representa recomendação de compra ou venda.',
};

const SCORE_BAND_EXPLANATIONS: Array<{
  range: string;
  label: string;
  textClassName: string;
  dotClassName: string;
  explanation: IndicatorExplanation;
}> = [
  {
    range: '0–2,9',
    label: 'Frágil',
    textClassName: 'text-rose-700 dark:text-rose-300',
    dotClassName: 'bg-rose-500 dark:bg-rose-400',
    explanation: {
      title: 'Resultado frágil',
      description: 'A empresa atende poucos critérios ou apresenta fragilidades relevantes nos dados analisados.',
      interpretation: 'Examine com atenção dívida, geração de caixa, estabilidade dos lucros e riscos antes de tirar uma conclusão.',
      disclaimer: 'Uma nota baixa não prevê queda do preço; ela mostra que poucos critérios deste modelo foram atendidos.',
    },
  },
  {
    range: '3–4,9',
    label: 'Atenção',
    textClassName: 'text-violet-700 dark:text-violet-300',
    dotClassName: 'bg-violet-600 dark:bg-violet-400',
    explanation: {
      title: 'Resultado que exige atenção',
      description: 'Há pontos positivos, mas também limitações que reduzem a qualidade ou a segurança da análise.',
      interpretation: 'Veja quais partes puxaram a nota para baixo e confira se o problema é permanente, temporário ou apenas falta de dados.',
      disclaimer: 'Veja cada parte separadamente; a nota geral não explica sozinha todos os riscos.',
    },
  },
  {
    range: '5–7,9',
    label: 'Saudável',
    textClassName: 'text-cyan-700 dark:text-cyan-300',
    dotClassName: 'bg-cyan-600 dark:bg-cyan-400',
    explanation: {
      title: 'Resultado saudável',
      description: 'A empresa atende uma parte relevante dos critérios de qualidade, finanças, dividendos e preço.',
      interpretation: 'O conjunto é equilibrado, mas ainda pode haver riscos ou categorias com desempenho inferior que merecem revisão.',
      disclaimer: 'Resultado saudável não significa preço atrativo nem elimina a necessidade de comparar empresas do mesmo setor.',
    },
  },
  {
    range: '8–10',
    label: 'Ótimo',
    textClassName: 'text-emerald-700 dark:text-emerald-300',
    dotClassName: 'bg-emerald-600 dark:bg-emerald-400',
    explanation: {
      title: 'Ótimo resultado',
      description: 'A empresa atende a maior parte dos critérios disponíveis neste modelo.',
      interpretation: 'Confirme a qualidade das fontes, a quantidade de dados disponíveis e os riscos próprios do negócio antes de decidir.',
      disclaimer: 'Nota alta não é recomendação de compra e não garante valorização ou pagamento futuro de dividendos.',
    },
  },
  {
    range: 'Sem nota',
    label: 'Dados insuficientes',
    textClassName: 'text-slate-600 dark:text-slate-300',
    dotClassName: 'bg-slate-500 dark:bg-slate-400',
    explanation: {
      title: 'Sem nota geral',
      description: 'Menos de 60% dos dados necessários estão disponíveis. Por isso, o sistema não mostra uma nota que poderia levar a uma conclusão errada.',
      interpretation: 'Importe ou complete as informações financeiras e administrativas antes de comparar com outras empresas.',
      disclaimer: 'Os números disponíveis continuam visíveis, mas mostram apenas uma parte da situação.',
    },
  },
];

const DCF_EXPLANATION: IndicatorExplanation = {
  title: 'Valor estimado pelo caixa futuro',
  description: 'Estima quanto a empresa pode valer hoje com base no dinheiro que ela poderá gerar no futuro.',
  formula: 'Valor atual do caixa futuro estimado + valor após o período projetado − dívida líquida',
  interpretation: 'Os cenários mudam a previsão de crescimento e o custo do dinheiro usado pela empresa. Quanto mais incertas as estimativas, maior deve ser a cautela.',
  disclaimer: 'Pequenas mudanças nas estimativas podem alterar bastante o resultado. O valor calculado não é um preço garantido.',
};

const CATEGORY_GUIDANCE: Record<string, IndicatorExplanation> = {
  quality: { title: 'Qualidade do negócio', description: 'Avalia crescimento, retorno e estabilidade dos resultados.', interpretation: 'Notas mais altas indicam crescimento contínuo, resultados estáveis e bom retorno sobre o dinheiro investido.' },
  health: { title: 'Saúde financeira', description: 'Verifica dinheiro disponível, geração de caixa, dívida e capacidade de pagar juros.', interpretation: 'Notas mais altas sugerem uma empresa mais preparada para enfrentar dificuldades. Bancos usam regras próprias do setor.' },
  dividends: { title: 'Qualidade dos dividendos', description: 'Considera se os pagamentos se repetem, quanto rendem e qual parte do lucro é distribuída.', interpretation: 'Um rendimento alto sozinho não basta: a frequência e a capacidade de manter o pagamento têm o mesmo peso.' },
  valuation: { title: 'Preço e valor estimado', description: 'Compara o preço atual com o lucro, o patrimônio, o caixa gerado e os valores estimados por diferentes métodos.', interpretation: 'Nota alta indica mais folga nos critérios usados, mas não garante valorização.' },
  governance: { title: 'Administração e riscos', description: 'Reúne as informações disponíveis sobre a administração e os riscos do negócio.', interpretation: 'Sem informações confiáveis sobre esses pontos, esta parte fica sem nota.' },
};

const METRIC_GUIDANCE: Record<BazinMetricKey, Omit<IndicatorExplanation, 'formula'>> = {
  revenueCagr: {
    title: 'Crescimento médio da receita',
    description: 'Mostra quanto as vendas da empresa cresceram, em média, por ano.',
    interpretation: 'Crescimento positivo e contínuo costuma ser melhor que uma alta isolada. Compare com empresas do mesmo setor.',
    example: 'Se a receita passou de R$ 100 milhões para R$ 121 milhões em dois anos, o crescimento médio foi de cerca de 10% ao ano.',
  },
  netIncomeCagr: {
    title: 'Crescimento médio do lucro',
    description: 'Mostra quanto o lucro final da empresa cresceu, em média, por ano.',
    interpretation: 'Lucro crescendo junto com a receita é um bom sinal. Oscilações muito grandes pedem atenção.',
    example: 'Se o lucro passou de R$ 20 milhões para R$ 24,2 milhões em dois anos, o crescimento médio foi de cerca de 10% ao ano.',
  },
  ebitdaMargin: {
    title: 'Margem da operação',
    description: 'Mostra quanto sobra das vendas antes de juros, impostos e ajustes contábeis.',
    interpretation: 'Quanto maior e mais estável, melhor tende a ser a eficiência da operação. Compare somente empresas parecidas.',
    example: 'Margem de 20% significa que, a cada R$ 100 vendidos, R$ 20 sobram nessa etapa da operação.',
  },
  netMargin: {
    title: 'Margem líquida',
    description: 'Mostra quanto realmente virou lucro depois de todas as despesas e impostos.',
    interpretation: 'Margem positiva e estável indica que a empresa consegue transformar vendas em lucro.',
    example: 'Margem líquida de 12% significa R$ 12 de lucro para cada R$ 100 vendidos.',
  },
  eps: {
    title: 'Lucro por ação',
    description: 'Mostra qual parte do lucro da empresa corresponde a cada ação existente.',
    interpretation: 'Ajuda a comparar o lucro com o preço da ação. Não significa que esse valor será pago ao acionista.',
    example: 'Lucro de R$ 100 milhões dividido por 50 milhões de ações resulta em R$ 2 de lucro por ação.',
  },
  roe: {
    title: 'Retorno sobre o dinheiro dos acionistas',
    description: 'Mostra quanto lucro a empresa gerou usando o dinheiro que pertence aos acionistas.',
    interpretation: 'Um retorno alto pode ser positivo, mas também pode estar aumentado por muita dívida. Leia os dois números juntos.',
    example: 'Retorno de 15% significa que cada R$ 100 dos acionistas gerou R$ 15 de lucro no período.',
  },
  roic: {
    title: 'Retorno sobre todo o dinheiro investido',
    description: 'Mostra o resultado da operação em relação ao dinheiro dos acionistas e ao dinheiro emprestado.',
    interpretation: 'Quanto maior, melhor tende a ser o uso do dinheiro investido. Este cálculo não é adequado para bancos.',
    example: 'Retorno de 12% significa que cada R$ 100 investidos no negócio gerou cerca de R$ 12 na operação.',
  },
  currentRatio: {
    title: 'Capacidade de pagar as contas mais próximas',
    description: 'Compara os recursos que podem virar dinheiro em até um ano com as contas que vencem no mesmo período.',
    interpretation: 'Acima de 1 geralmente indica recursos suficientes. Muito abaixo de 1 pode indicar dificuldade de curto prazo.',
    example: 'Resultado de 1,5 significa R$ 1,50 disponível para cada R$ 1 de conta de curto prazo.',
  },
  netDebtEbitda: {
    title: 'Peso da dívida sobre o resultado da operação',
    description: 'Estima quantos anos do resultado atual da operação seriam necessários para cobrir a dívida, descontando o dinheiro em caixa.',
    interpretation: 'Quanto menor, melhor. Acima de 3 vezes merece atenção. Um valor negativo pode significar mais dinheiro em caixa do que dívida.',
    example: 'Resultado de 2 vezes indica que a dívida equivale a aproximadamente dois anos do resultado atual da operação.',
  },
  interestCoverage: {
    title: 'Capacidade de pagar os juros',
    description: 'Compara o resultado da operação com o valor gasto em juros das dívidas.',
    interpretation: 'Acima de 3 vezes costuma ser confortável. Abaixo de 2 vezes pode indicar pouco espaço para pagar juros.',
    example: 'Resultado de 4 vezes significa que a operação gerou quatro vezes o valor necessário para pagar os juros.',
  },
  freeCashFlow: {
    title: 'Dinheiro que sobrou no caixa',
    description: 'Mostra quanto dinheiro restou depois de manter a operação e fazer os investimentos necessários.',
    interpretation: 'Valor positivo e frequente ajuda a pagar dívidas, dividendos ou novos investimentos. Um ano negativo isolado pode ocorrer por investimento elevado.',
    example: 'A operação gerou R$ 50 milhões e os investimentos consumiram R$ 20 milhões: sobraram R$ 30 milhões.',
  },
  fcff: {
    title: 'Dinheiro disponível para financiar a empresa',
    description: 'Estima o dinheiro gerado pelo negócio antes de separar o que irá para bancos ou acionistas.',
    interpretation: 'É usado para estimar o valor da empresa pelo caixa futuro. Resultados instáveis tornam essa estimativa menos confiável.',
    example: 'Depois de impostos, investimentos e necessidades do dia a dia, restaram R$ 40 milhões para financiar a empresa.',
  },
  pe: {
    title: 'Preço em relação ao lucro',
    description: 'Compara o preço de uma ação com o lucro correspondente a essa ação.',
    interpretation: 'Um número menor pode indicar preço mais baixo, mas também pode refletir risco ou lucro que não deve se repetir.',
    example: 'Resultado de 8 vezes significa que o preço equivale a oito anos do lucro atual por ação. Isso não garante retorno em oito anos.',
  },
  evEbitda: {
    title: 'Valor total da empresa em relação à operação',
    description: 'Compara o valor da empresa, incluindo suas dívidas, com o resultado gerado pela operação.',
    interpretation: 'É mais útil quando comparado com empresas do mesmo setor. Um número menor não significa automaticamente uma empresa melhor.',
    example: 'Resultado de 6 vezes significa que o valor total da empresa equivale a seis anos do resultado operacional atual.',
  },
  priceBook: {
    title: 'Preço em relação ao patrimônio',
    description: 'Compara o valor pago pelas ações com o valor contábil dos bens e recursos dos acionistas.',
    interpretation: 'Abaixo de 1 indica preço menor que o patrimônio contábil; isso pode ser oportunidade ou sinal de problemas.',
    example: 'Resultado de 1,2 significa pagar R$ 1,20 por cada R$ 1 de patrimônio contábil.',
  },
  priceFcf: {
    title: 'Preço em relação ao dinheiro gerado',
    description: 'Compara o valor de mercado da empresa com o dinheiro que sobrou no caixa após os investimentos.',
    interpretation: 'Quanto menor, mais baixo está o preço em relação ao caixa atual. Compare com o histórico e com empresas semelhantes.',
    example: 'Resultado de 10 vezes significa que o valor de mercado equivale a dez anos do caixa livre atual.',
  },
  dps: {
    title: 'Dividendo total por ação',
    description: 'Mostra quanto foi pago em dividendos para cada ação, incluindo pagamentos que podem não se repetir.',
    interpretation: 'Use com cuidado quando houver pagamentos extraordinários, pois eles podem aumentar o resultado apenas naquele ano.',
    example: 'R$ 1 por ação significa que alguém com 100 ações recebeu R$ 100 no período.',
  },
  recurringDps: {
    title: 'Dividendo recorrente por ação',
    description: 'Mostra quanto foi pago por ação somente com dividendos que fazem parte do pagamento habitual da empresa.',
    interpretation: 'É uma base mais prudente para estimar renda futura, embora nenhum dividendo seja garantido.',
    example: 'Se o total foi R$ 1,20 por ação, mas R$ 0,30 foi extraordinário, o dividendo recorrente foi R$ 0,90.',
  },
  dividendYield: {
    title: 'Rendimento com dividendos',
    description: 'Mostra quanto os dividendos representam em relação ao preço atual da ação.',
    interpretation: 'Um percentual alto só é positivo quando o pagamento consegue se repetir e a empresa permanece saudável.',
    example: 'Uma ação de R$ 20 que pagou R$ 1 no período teve rendimento de 5% com dividendos.',
  },
  payout: {
    title: 'Parte do lucro distribuída aos acionistas',
    description: 'Mostra qual percentual do lucro foi usado para pagar dividendos.',
    interpretation: 'Muito baixo pode significar que a empresa prefere reinvestir. Muito alto pode dificultar a manutenção dos pagamentos.',
    example: 'Resultado de 60% significa que R$ 60 de cada R$ 100 de lucro foram distribuídos aos acionistas.',
  },
  bazinPrice: {
    title: 'Preço máximo pelo método Bazin',
    description: 'Estima um preço máximo com base nos dividendos pagos e no rendimento mínimo desejado.',
    interpretation: 'Preço atual abaixo desse valor indica folga dentro do método. Não é uma previsão nem uma ordem de compra.',
    example: 'Dividendo de R$ 1 por ação e rendimento mínimo de 6% resultam em preço máximo de aproximadamente R$ 16,67.',
  },
  advancedBazinPrice: {
    title: 'Preço máximo conservador',
    description: 'Repete o método Bazin usando o menor valor entre o dividendo recorrente atual e o valor central dos últimos anos.',
    interpretation: 'Evita que um pagamento excepcional aumente demais o preço calculado. Ainda assim, não garante dividendos futuros.',
    example: 'Se o dividendo atual é R$ 1,20 e o valor central histórico é R$ 0,90, o cálculo usa R$ 0,90.',
  },
  grahamPrice: {
    title: 'Valor estimado pelo método Graham',
    description: 'Calcula uma referência de valor usando o lucro e o patrimônio correspondentes a cada ação.',
    interpretation: 'Funciona melhor para empresas com lucro e patrimônio positivos. Pode representar mal negócios com poucos bens físicos.',
    example: 'O sistema multiplica 22,5 pelo lucro por ação e pelo patrimônio por ação; depois calcula a raiz quadrada do resultado.',
  },
  grahamMarginOfSafety: {
    title: 'Diferença para o valor de Graham',
    description: 'Mostra a distância percentual entre o valor calculado pelo método Graham e o preço atual.',
    interpretation: 'Resultado positivo indica preço abaixo da referência; resultado negativo indica preço acima dela.',
    example: 'Valor de Graham de R$ 25 e preço atual de R$ 20 representam uma diferença positiva de 25%.',
  },
  marginOfSafety: {
    title: 'Diferença para o preço máximo conservador',
    description: 'Mostra a distância percentual entre o preço máximo conservador e o preço atual.',
    interpretation: 'Quanto maior e positiva, maior a folga dentro das estimativas usadas. Valor negativo indica preço acima do limite calculado.',
    example: 'Preço máximo de R$ 15 e preço atual de R$ 12 representam uma diferença positiva de 25%.',
  },
};

const FORMULA_GUIDANCE: Record<BazinMetricKey, {
  notation: string;
  terms?: Array<{ term: string; meaning: string }>;
}> = {
  revenueCagr: {
    notation: 'Crescimento médio = (Receita final ÷ Receita inicial)^(1 ÷ número de anos) − 1',
  },
  netIncomeCagr: {
    notation: 'Crescimento médio = (Lucro final ÷ Lucro inicial)^(1 ÷ número de anos) − 1',
  },
  ebitdaMargin: {
    notation: 'Margem EBITDA = (EBITDA ÷ Receita) × 100',
    terms: [
      { term: 'EBITDA', meaning: 'resultado da operação antes de juros, impostos e ajustes contábeis' },
      { term: 'Receita', meaning: 'valor total vendido pela empresa' },
    ],
  },
  netMargin: {
    notation: 'Margem líquida = (Lucro líquido ÷ Receita) × 100',
    terms: [
      { term: 'Lucro líquido', meaning: 'valor que sobra depois de todas as despesas e impostos' },
      { term: 'Receita', meaning: 'valor total vendido pela empresa' },
    ],
  },
  eps: {
    notation: 'LPA = Lucro líquido ÷ Número de ações',
    terms: [
      { term: 'LPA', meaning: 'lucro por ação' },
      { term: 'Número de ações', meaning: 'quantidade total de ações usada na divisão do lucro' },
    ],
  },
  roe: {
    notation: 'ROE = (Lucro líquido ÷ Patrimônio líquido) × 100',
    terms: [
      { term: 'ROE', meaning: 'retorno sobre o dinheiro dos acionistas' },
      { term: 'Patrimônio líquido', meaning: 'bens e recursos que pertencem aos acionistas, descontadas as obrigações' },
    ],
  },
  roic: {
    notation: 'ROIC = (NOPAT ÷ Capital investido) × 100',
    terms: [
      { term: 'ROIC', meaning: 'retorno sobre todo o dinheiro investido no negócio' },
      { term: 'NOPAT', meaning: 'lucro da operação depois dos impostos' },
      { term: 'Capital investido', meaning: 'dinheiro dos acionistas e credores usado no negócio' },
    ],
  },
  currentRatio: {
    notation: 'Liquidez corrente = Ativo circulante ÷ Passivo circulante',
    terms: [
      { term: 'Ativo circulante', meaning: 'recursos que podem virar dinheiro em até um ano' },
      { term: 'Passivo circulante', meaning: 'contas que vencem em até um ano' },
    ],
  },
  netDebtEbitda: {
    notation: 'Dívida líquida / EBITDA = (Dívida bruta − Caixa) ÷ EBITDA',
    terms: [
      { term: 'Dívida líquida', meaning: 'dívida total depois de descontar o dinheiro em caixa' },
      { term: 'EBITDA', meaning: 'resultado da operação antes de juros, impostos e ajustes contábeis' },
    ],
  },
  interestCoverage: {
    notation: 'Cobertura de juros = EBIT ÷ Despesa com juros',
    terms: [
      { term: 'EBIT', meaning: 'resultado da operação antes dos juros e impostos' },
      { term: 'Despesa com juros', meaning: 'valor gasto para pagar os juros das dívidas' },
    ],
  },
  freeCashFlow: {
    notation: 'FCL = Caixa gerado pela operação − Investimentos',
    terms: [
      { term: 'FCL', meaning: 'fluxo de caixa livre, ou dinheiro que sobrou depois dos investimentos' },
    ],
  },
  fcff: {
    notation: 'FCFF = Lucro operacional após impostos + Ajustes contábeis − Investimentos − Aumento do capital de giro',
    terms: [
      { term: 'FCFF', meaning: 'dinheiro disponível para financiar a empresa, seus credores e acionistas' },
      { term: 'Capital de giro', meaning: 'dinheiro necessário para manter as atividades do dia a dia' },
    ],
  },
  pe: {
    notation: 'P/L = Preço da ação ÷ LPA',
    terms: [
      { term: 'P/L', meaning: 'preço em relação ao lucro' },
      { term: 'LPA', meaning: 'lucro por ação' },
    ],
  },
  evEbitda: {
    notation: 'EV/EBITDA = (Valor de mercado + Dívida líquida) ÷ EBITDA',
    terms: [
      { term: 'EV', meaning: 'valor total da empresa, incluindo a dívida líquida' },
      { term: 'EBITDA', meaning: 'resultado da operação antes de juros, impostos e ajustes contábeis' },
    ],
  },
  priceBook: {
    notation: 'P/VP = Valor de mercado ÷ Patrimônio líquido',
    terms: [
      { term: 'P/VP', meaning: 'preço em relação ao valor do patrimônio' },
      { term: 'Patrimônio líquido', meaning: 'bens e recursos que pertencem aos acionistas, descontadas as obrigações' },
    ],
  },
  priceFcf: {
    notation: 'P/FCL = Valor de mercado ÷ FCL',
    terms: [
      { term: 'P/FCL', meaning: 'preço em relação ao dinheiro livre gerado' },
      { term: 'FCL', meaning: 'fluxo de caixa livre, ou dinheiro que sobrou depois dos investimentos' },
    ],
  },
  dps: {
    notation: 'DPA = Dividendos totais ÷ Número de ações',
    terms: [
      { term: 'DPA', meaning: 'dividendos por ação' },
    ],
  },
  recurringDps: {
    notation: 'DPA recorrente = Dividendos recorrentes ÷ Número de ações',
    terms: [
      { term: 'DPA', meaning: 'dividendos por ação' },
      { term: 'Recorrente', meaning: 'pagamento que faz parte do histórico habitual da empresa' },
    ],
  },
  dividendYield: {
    notation: 'DY = (DPA ÷ Preço atual) × 100',
    terms: [
      { term: 'DY', meaning: 'Dividend Yield, chamado aqui de rendimento com dividendos' },
      { term: 'DPA', meaning: 'dividendos por ação' },
      { term: 'Preço atual', meaning: 'preço de uma ação na data informada' },
    ],
  },
  payout: {
    notation: 'Payout = (Dividendos distribuídos ÷ Lucro líquido) × 100',
    terms: [
      { term: 'Payout', meaning: 'percentual do lucro distribuído aos acionistas' },
    ],
  },
  bazinPrice: {
    notation: 'Preço-teto Bazin = DPA ÷ DY mínimo',
    terms: [
      { term: 'DPA', meaning: 'dividendos por ação' },
      { term: 'DY mínimo', meaning: 'rendimento mínimo com dividendos escolhido para a análise' },
    ],
  },
  advancedBazinPrice: {
    notation: 'Preço-teto conservador = Menor DPA recorrente ÷ DY mínimo',
    terms: [
      { term: 'DPA recorrente', meaning: 'dividendos habituais pagos por ação' },
      { term: 'DY mínimo', meaning: 'rendimento mínimo com dividendos escolhido para a análise' },
    ],
  },
  grahamPrice: {
    notation: 'Valor de Graham = √(22,5 × LPA × VPA)',
    terms: [
      { term: 'LPA', meaning: 'lucro por ação' },
      { term: 'VPA', meaning: 'valor do patrimônio correspondente a cada ação' },
      { term: '√', meaning: 'raiz quadrada do resultado da multiplicação' },
    ],
  },
  grahamMarginOfSafety: {
    notation: 'Diferença Graham = ((Valor de Graham ÷ Preço atual) − 1) × 100',
  },
  marginOfSafety: {
    notation: 'Diferença conservadora = ((Preço-teto conservador ÷ Preço atual) − 1) × 100',
  },
};

const getScoreBand = (score: number | null): HealthBand => {
  if (score === null) return { label: 'Sem dados', className: 'border-slate-500/20 bg-slate-500/10 text-slate-400', dotClassName: 'bg-slate-500' };
  const normalized = score / 10;
  if (normalized >= 8) return { label: 'Ótimo', className: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300', dotClassName: 'bg-emerald-400' };
  if (normalized >= 5) return { label: 'Saudável', className: 'border-cyan-400/25 bg-cyan-400/10 text-cyan-300', dotClassName: 'bg-cyan-400' };
  if (normalized >= 3) return { label: 'Atenção', className: 'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:border-violet-400/30 dark:bg-violet-400/10 dark:text-violet-300', dotClassName: 'bg-violet-600 dark:bg-violet-400' };
  return { label: 'Frágil', className: 'border-rose-400/25 bg-rose-400/10 text-rose-300', dotClassName: 'bg-rose-400' };
};

const getMetricBand = (metric: BazinMetric): HealthBand => {
  if (metric.value === null) return getScoreBand(null);
  const value = metric.value;
  const thresholds: Partial<Record<BazinMetricKey, [number, number]>> = {
    dividendYield: [0.04, 0.06], marginOfSafety: [0, 0.25], revenueCagr: [0.03, 0.08],
    ebitdaMargin: [0.12, 0.22], roe: [0.1, 0.18], roic: [0.08, 0.15], interestCoverage: [2, 4],
  };
  const inverseThresholds: Partial<Record<BazinMetricKey, [number, number]>> = {
    netDebtEbitda: [3, 2], pe: [18, 12], evEbitda: [10, 7],
  };
  if (metric.key === 'advancedBazinPrice' || metric.key === 'grahamPrice') return { label: 'Referência', className: 'border-cyan-400/25 bg-cyan-400/10 text-cyan-300', dotClassName: 'bg-cyan-400' };
  const threshold = thresholds[metric.key];
  if (threshold) return value >= threshold[1] ? getScoreBand(80) : value >= threshold[0] ? getScoreBand(60) : getScoreBand(25);
  const inverse = inverseThresholds[metric.key];
  if (inverse) return value <= inverse[1] && value > 0 ? getScoreBand(80) : value <= inverse[0] && value > 0 ? getScoreBand(60) : getScoreBand(25);
  return { label: 'Informativo', className: 'border-slate-500/20 bg-slate-500/10 text-slate-300', dotClassName: 'bg-slate-400' };
};

const formatSourceDate = (value: string) => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : new Date(value).toLocaleDateString('pt-BR');
};

const formatMetric = (metric: BazinMetric) => {
  if (metric.value === null) return 'Sem dados';
  if (metric.format === 'percent') return percentage.format(metric.value);
  if (metric.format === 'multiple') return `${number.format(metric.value)}×`;
  if (metric.format === 'currency') {
    if (metric.key === 'freeCashFlow' || metric.key === 'fcff') return `${currency.format(metric.value)} milhões`;
    return currency.format(metric.value);
  }
  return number.format(metric.value);
};

const getMetricExplanation = (metric: BazinMetric, analysis: BazinAnalysis): IndicatorExplanation => {
  const guide = METRIC_GUIDANCE[metric.key];
  const explanation: IndicatorExplanation = {
    title: guide.title,
    description: guide.description,
    formula: metric.formula,
    formulaNotation: FORMULA_GUIDANCE[metric.key].notation,
    formulaTerms: FORMULA_GUIDANCE[metric.key].terms,
    interpretation: guide.interpretation,
    example: guide.example,
    disclaimer: metric.value === null
      ? 'Este número não foi calculado porque faltam informações financeiras para fazer a conta.'
      : guide.disclaimer ?? 'Este número ajuda na análise, mas não deve ser usado sozinho para decidir uma compra ou venda.',
  };

  if (metric.key === 'dividendYield') {
    const dividendosPorAcao = analysis.metrics.dps.value;
    const precoAtual = analysis.dataset.price;
    const periodosOrdenados = [...analysis.dataset.periods].sort((a, b) => a.year - b.year);
    const ultimoAno = periodosOrdenados[periodosOrdenados.length - 1]?.year;

    if (dividendosPorAcao !== null && precoAtual > 0 && metric.value !== null) {
      explanation.calculationData = [
        {
          label: `Dividendos por ação${ultimoAno ? ` em ${ultimoAno}` : ''}`,
          value: currency.format(dividendosPorAcao),
        },
        {
          label: `Preço da ação em ${formatSourceDate(analysis.dataset.asOf)}`,
          value: currency.format(precoAtual),
        },
        {
          label: 'Rendimento calculado',
          value: percentage.format(metric.value),
        },
      ];
      explanation.calculationExpression = `${currency.format(dividendosPorAcao)} ÷ ${currency.format(precoAtual)} × 100 = ${percentage.format(metric.value)}`;
    }
  }

  return explanation;
};

const IndicatorTooltip: React.FC<{
  explanation: IndicatorExplanation;
  ariaLabel?: string;
  buttonClassName?: string;
  trigger?: React.ReactNode;
}> = ({ explanation, ariaLabel, buttonClassName = '', trigger }) => {
  const tooltipId = React.useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState<{
    left: number;
    top: number;
    width: number;
    maxHeight: number;
    placement: 'top' | 'bottom';
  } | null>(null);

  const updatePosition = useCallback(() => {
    const button = triggerRef.current;
    if (!button) return;

    const triggerRect = button.getBoundingClientRect();
    const pageRect = button.closest('.fundamental-analysis-page')?.getBoundingClientRect();
    const viewportPadding = 12;
    const gap = 8;
    const contentLeft = Math.max(viewportPadding, pageRect?.left ?? viewportPadding);
    const contentRight = Math.min(window.innerWidth - viewportPadding, pageRect?.right ?? window.innerWidth - viewportPadding);
    const availableWidth = Math.max(0, contentRight - contentLeft);
    const width = Math.min(380, availableWidth);
    const left = Math.min(
      Math.max(triggerRect.right - width, contentLeft),
      Math.max(contentLeft, contentRight - width),
    );
    const tooltipHeight = tooltipRef.current?.scrollHeight ?? 320;
    const availableAbove = triggerRect.top - gap - viewportPadding;
    const availableBelow = window.innerHeight - triggerRect.bottom - gap - viewportPadding;
    const placement = availableAbove >= Math.min(tooltipHeight, 280) || availableAbove > availableBelow ? 'top' : 'bottom';
    const availableHeight = placement === 'top' ? availableAbove : availableBelow;

    setPosition({
      left,
      top: placement === 'top' ? triggerRect.top - gap : triggerRect.bottom + gap,
      width,
      maxHeight: Math.max(120, availableHeight),
      placement,
    });
  }, []);

  useLayoutEffect(() => {
    if (isOpen) updatePosition();
    else setPosition(null);
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleViewportChange = () => updatePosition();
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || tooltipRef.current?.contains(target)) return;
      setIsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, updatePosition]);

  const tooltip = isOpen && typeof document !== 'undefined' ? createPortal(
    <span
      ref={tooltipRef}
      id={tooltipId}
      role="tooltip"
      style={{
        left: position?.left ?? 0,
        top: position?.top ?? 0,
        width: position?.width ?? 380,
        maxHeight: position?.maxHeight ?? 380,
        transform: position?.placement === 'top' ? 'translateY(-100%)' : undefined,
        visibility: position ? 'visible' : 'hidden',
      }}
      className="pointer-events-auto fixed z-[200] overflow-y-auto rounded-2xl border border-[var(--border-ui)] bg-[var(--surface-primary)] p-4 text-left opacity-100 shadow-2xl"
    >
      <span className="block text-xs font-extrabold uppercase tracking-[0.1em] text-emerald-400">Explicação simples</span>
      <strong className="mt-1 block text-base font-black text-slate-100">{explanation.title}</strong>
      <span className="mt-2 block text-sm font-medium leading-relaxed text-slate-300">{explanation.description}</span>
      {(explanation.formulaNotation || explanation.formula) && (
        <span className="mt-2.5 block rounded-xl border border-cyan-400/15 bg-cyan-400/[0.06] p-2.5">
          <span className="block text-xs font-extrabold uppercase tracking-wider text-cyan-400">Fórmula</span>
          {explanation.formulaNotation && (
            <strong className="mt-1.5 block rounded-lg bg-black/15 px-2.5 py-2 font-mono text-sm font-black leading-relaxed text-slate-100">
              {explanation.formulaNotation}
            </strong>
          )}
          {explanation.formulaTerms && explanation.formulaTerms.length > 0 && (
            <span className="mt-2 block border-t border-cyan-400/10 pt-2">
              <span className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-400">Significado das siglas e dos termos</span>
              <span className="mt-1.5 grid gap-1">
                {explanation.formulaTerms.map((item) => (
                  <span key={item.term} className="grid grid-cols-[auto_1fr] gap-2 text-xs leading-relaxed">
                    <strong className="font-mono text-cyan-300">{item.term}</strong>
                    <span className="text-slate-300">= {item.meaning}</span>
                  </span>
                ))}
              </span>
            </span>
          )}
          {explanation.formula && (
            <span className="mt-2 block text-xs leading-relaxed text-slate-300">
              <b className="text-slate-200">Em palavras:</b> {explanation.formula}.
            </span>
          )}
        </span>
      )}
      {explanation.calculationData && (
        <span className="mt-2.5 block rounded-xl border border-white/[0.08] bg-black/15 p-2.5">
          <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-400">Dados usados nesta conta</span>
          <span className="mt-2 grid gap-1.5">
            {explanation.calculationData.map((item) => (
              <span key={item.label} className="flex items-start justify-between gap-4 text-xs leading-relaxed">
                <span className="text-slate-400">{item.label}</span>
                <strong className="shrink-0 font-mono tabular-nums text-slate-100">{item.value}</strong>
              </span>
            ))}
          </span>
          {explanation.calculationExpression && (
            <strong className="mt-2 block rounded-lg bg-white/[0.045] px-2.5 py-2 text-center font-mono text-sm tabular-nums text-emerald-300">
              {explanation.calculationExpression}
            </strong>
          )}
        </span>
      )}
      <span className="mt-2.5 block text-sm leading-relaxed text-slate-300"><b>Como ler o resultado:</b> {explanation.interpretation}</span>
      {explanation.example && (
        <span className="mt-2.5 block rounded-xl border border-emerald-400/15 bg-emerald-400/[0.055] p-2.5 text-sm leading-relaxed text-slate-300">
          <b className="text-emerald-300">Exemplo simples:</b> {explanation.example}
        </span>
      )}
      {explanation.disclaimer && <span className="mt-2 block text-xs font-semibold leading-relaxed text-cyan-700 dark:text-cyan-300">{explanation.disclaimer}</span>}
    </span>,
    document.querySelector('.theme-shell') ?? document.body,
  ) : null;

  return (
    <span className="relative inline-flex shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel ?? `Entender ${explanation.title}`}
        aria-controls={isOpen ? tooltipId : undefined}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className={`inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/40 ${buttonClassName}`}
      >
        {trigger ?? <Info className="h-3.5 w-3.5" />}
      </button>
      {tooltip}
    </span>
  );
};

const MetricCell: React.FC<{
  metric: BazinMetric;
  analysis: BazinAnalysis;
}> = ({ metric, analysis }) => {
  const band = getMetricBand(metric);
  return (
    <div className="min-w-0 rounded-xl border border-white/[0.065] bg-[#070c16]/65 p-3">
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-xs font-extrabold leading-tight text-slate-300">{metric.label}</span>
        <IndicatorTooltip
          explanation={getMetricExplanation(metric, analysis)}
          ariaLabel={`Entender ${metric.label}`}
          buttonClassName="h-8 w-8 rounded-lg border border-white/[0.07] text-slate-400 transition hover:border-emerald-400/30 hover:bg-emerald-400/10 hover:text-emerald-300"
        />
      </div>
      <div className="mt-1.5 truncate font-mono text-base font-extrabold tabular-nums text-slate-100">{formatMetric(metric)}</div>
      <span className={`mt-2 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${band.className}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${band.dotClassName}`} />{band.label}
      </span>
    </div>
  );
};

const ScoreCard: React.FC<{
  analysis: BazinAnalysis;
  label: string;
  isWinner: boolean;
}> = ({ analysis, label, isWinner }) => {
  const { dataset, categories } = analysis;
  const band = getScoreBand(analysis.totalScore);
  const scoreOnTen = analysis.totalScore === null ? null : analysis.totalScore / 10;
  return (
    <article className={`relative min-w-0 rounded-2xl border p-4 ${isWinner ? 'border-emerald-400/40 bg-emerald-400/[0.055]' : 'border-white/[0.08] bg-[#090f1b]/80'}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-slate-500">{label}</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="font-mono text-xl font-black tracking-tight text-white">{dataset.ticker}</span>
            <span className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase ${dataset.dataKind === 'demonstration' ? 'border-cyan-400/20 bg-cyan-400/10 text-cyan-300' : dataset.dataKind === 'imported' ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300' : 'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:border-violet-400/30 dark:bg-violet-400/10 dark:text-violet-300'}`}>
              {dataset.dataKind === 'demonstration' ? 'dados de exemplo' : dataset.dataKind === 'imported' ? 'dados importados' : 'faltam dados'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.035] px-2 py-0.5">
              <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-500">Valor atual</span>
              <strong className="font-mono text-xs font-black tabular-nums text-slate-100">
                {dataset.price > 0 ? currency.format(dataset.price) : 'Sem dados'}
              </strong>
            </span>
          </div>
          <div className="mt-0.5 truncate text-xs font-medium text-slate-400">{dataset.name}</div>
        </div>
        <div className="flex items-center gap-2">
          {isWinner && <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-extrabold text-emerald-300"><BadgeCheck className="h-3.5 w-3.5" /> Melhor resultado</span>}
          <IndicatorTooltip explanation={SCORE_EXPLANATION} ariaLabel="Entender a nota" buttonClassName="h-8 w-8 rounded-lg border border-white/[0.08] text-slate-400 transition hover:border-emerald-400/30 hover:text-emerald-300" trigger={<Info className="h-4 w-4" />} />
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-[160px_1fr]">
        <div className={`flex min-h-32 flex-col justify-between rounded-xl border p-3.5 ${band.className}`}>
          <div>
            <div className="text-xs font-extrabold">Nota geral</div>
            <div className="mt-2 font-mono text-3xl font-black leading-none tabular-nums">
              {scoreOnTen === null ? 'Sem nota' : scoreNumber.format(scoreOnTen)}
              {scoreOnTen !== null && <span className="text-sm opacity-70">/10</span>}
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs font-extrabold"><span className={`h-2 w-2 rounded-full ${band.dotClassName}`} />{band.label}</div>
        </div>
        <div className="grid grid-cols-1 gap-2 min-[460px]:grid-cols-2">
          <MetricCell metric={analysis.metrics.dividendYield} analysis={analysis} />
          <MetricCell metric={analysis.metrics.advancedBazinPrice} analysis={analysis} />
          <MetricCell metric={analysis.metrics.grahamPrice} analysis={analysis} />
          <MetricCell metric={analysis.metrics.marginOfSafety} analysis={analysis} />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {categories.map((category) => (
          <div key={category.id} className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-2.5 text-left transition hover:border-emerald-400/25 hover:bg-emerald-400/[0.05]">
            <div className="flex items-start justify-between gap-1.5">
              <span className="truncate text-[10px] font-extrabold text-slate-400">{category.label}</span>
              <IndicatorTooltip explanation={CATEGORY_GUIDANCE[category.id]} buttonClassName="h-5 w-5 rounded-md text-slate-500 hover:text-emerald-300" trigger={<Info className="h-3 w-3" />} />
            </div>
            <div className="mt-1.5 font-mono text-sm font-black text-slate-100">{category.score === null ? 'Sem dados' : `${scoreNumber.format(category.score / category.weight * 10)}/10`}</div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400"
                style={{ width: `${category.score === null ? 0 : Math.min(100, category.score / category.weight * 100)}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span className="font-medium">{dataset.sector}{dataset.subsector ? ` · ${dataset.subsector}` : ''}</span>
        <div className="flex min-w-48 items-center gap-2">
          <span className="whitespace-nowrap font-semibold">Dados disponíveis: {percentage.format(analysis.dataCoverage)}</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-cyan-400" style={{ width: `${analysis.dataCoverage * 100}%` }} /></div>
        </div>
      </div>
    </article>
  );
};

const SelectBox: React.FC<{
  label: string;
  value: string;
  options: BazinDataset[];
  onChange: (ticker: string) => void;
}> = ({ label, value, options, onChange }) => (
  <label className="min-w-0 flex-1">
    <span className="sr-only">{label}</span>
    <div className="relative">
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="ig-input h-11 w-full appearance-none pl-3 pr-9 font-mono text-xs font-bold uppercase"
        aria-label={label}
      >
        {options.map((item) => (
          <option key={`${item.dataKind}-${item.ticker}`} value={item.ticker}>
            {item.ticker} · {item.name} · {item.dataKind === 'partial' ? 'faltam alguns dados' : item.sector}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
    </div>
  </label>
);

const detailMetrics: BazinMetricKey[] = [
  'revenueCagr', 'ebitdaMargin', 'roe', 'roic',
  'netDebtEbitda', 'interestCoverage', 'pe', 'evEbitda',
];

export const FundamentalAnalysisTab: React.FC<FundamentalAnalysisTabProps> = ({ ativos }) => {
  const [importedDatasets, setImportedDatasets] = useState<BazinDataset[]>([]);
  const [primaryTicker, setPrimaryTicker] = useState(BAZIN_DEMO_DATASETS[0].ticker);
  const [peerTicker, setPeerTicker] = useState(BAZIN_DEMO_DATASETS[1].ticker);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const datasets = useMemo(() => {
    const all = [...BAZIN_DEMO_DATASETS, ...importedDatasets, ...buildPartialBazinDatasets(ativos)];
    const unique = new Map<string, BazinDataset>();
    all.forEach((item) => {
      const key = item.ticker.toUpperCase();
      if (!unique.has(key) || item.dataKind === 'imported') unique.set(key, item);
    });
    return [...unique.values()].sort((a, b) => {
      const priority = { imported: 0, demonstration: 1, partial: 2 } as const;
      return priority[a.dataKind] - priority[b.dataKind] || a.ticker.localeCompare(b.ticker);
    });
  }, [ativos, importedDatasets]);

  const primaryDataset = datasets.find((item) => item.ticker === primaryTicker) ?? datasets[0];
  const peerOptions = useMemo(
    () => datasets.filter((item) => item.ticker !== primaryDataset.ticker && item.sector.trim().toLowerCase() === primaryDataset.sector.trim().toLowerCase()),
    [datasets, primaryDataset],
  );

  useEffect(() => {
    if (!peerOptions.some((item) => item.ticker === peerTicker)) setPeerTicker(peerOptions[0]?.ticker ?? '');
  }, [peerOptions, peerTicker]);

  const peerDataset = datasets.find((item) => item.ticker === peerTicker) ?? null;
  const primaryAnalysis = useMemo(() => analyzeBazin(primaryDataset), [primaryDataset]);
  const peerAnalysis = useMemo(() => peerDataset ? analyzeBazin(peerDataset) : null, [peerDataset]);
  const comparison = useMemo(() => compareBazin(primaryAnalysis, peerAnalysis), [primaryAnalysis, peerAnalysis]);

  const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text()) as unknown;
      const candidates = Array.isArray(raw) ? raw : [raw];
      if (!candidates.length || !candidates.every(isBazinDataset)) throw new Error('Estrutura incompatível');
      const normalized = candidates.map((item) => ({ ...item, ticker: item.ticker.toUpperCase(), dataKind: 'imported' as const }));
      setImportedDatasets((current) => [...current.filter((item) => !normalized.some((next) => next.ticker === item.ticker)), ...normalized]);
      setPrimaryTicker(normalized[0].ticker);
      setImportMessage(`${normalized.length} empresa${normalized.length > 1 ? 's' : ''} importada${normalized.length > 1 ? 's' : ''} com sucesso.`);
    } catch {
      setImportMessage('Não foi possível importar. Baixe o arquivo modelo e mantenha os nomes e os formatos dos campos.');
    }
  };

  const handleDownloadTemplate = () => {
    const template: BazinDataset = {
      ...BAZIN_DEMO_DATASETS[0],
      ticker: 'EMPRESA3',
      name: 'Nome da empresa',
      source: 'Informe a fonte e a data de consulta',
      dataKind: 'imported',
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(template, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'modelo-analise-fundamentalista-investirgo.json';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const winnerIsPrimary = comparison.winnerTicker === primaryAnalysis.dataset.ticker;
  const winnerIsPeer = comparison.winnerTicker === peerAnalysis?.dataset.ticker;

  return (
    <div className="ig-page fundamental-analysis-page lg:min-h-[calc(100dvh-6rem)]">
      <header className="ig-page-header">
        <div className="flex min-w-0 items-center gap-3">
          <div className="ig-icon-tile"><Scale className="h-5 w-5" /></div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">Raio-X <span className="text-emerald-400">da Empresa</span></h2>
              <span className="rounded-full border border-emerald-400/20 bg-emerald-400/[0.08] px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.12em] text-emerald-300">vários métodos</span>
            </div>
            <p className="mt-1 max-w-3xl text-sm font-medium leading-relaxed text-slate-400">Entenda a qualidade, as finanças, os dividendos e o preço da empresa com os métodos Bazin, Graham e projeções de caixa.</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <input ref={fileInputRef} type="file" accept="application/json,.json" className="hidden" onChange={handleImport} />
          <button type="button" className="ig-secondary-button hidden sm:inline-flex" onClick={handleDownloadTemplate}>
            <Download className="h-3.5 w-3.5" /> Baixar modelo de dados
          </button>
          <button type="button" className="ig-secondary-button" onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" /> Importar dados
          </button>
        </div>
      </header>

      <section className="ig-command-bar px-2.5 py-2" aria-label="Seleção das empresas">
        <div className="hidden items-center gap-2 px-1 text-[10px] font-black uppercase tracking-[0.12em] text-slate-500 xl:flex">
          <Landmark className="h-3.5 w-3.5" /> empresas
        </div>
        <SelectBox label="Empresa principal" value={primaryDataset.ticker} options={datasets} onChange={setPrimaryTicker} />
        <div className="flex h-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.035] px-2 text-[10px] font-black text-slate-500">COMPARAR</div>
        {peerOptions.length ? (
          <SelectBox label="Empresa comparável do mesmo setor" value={peerTicker} options={peerOptions} onChange={setPeerTicker} />
        ) : (
          <div className="ig-input flex h-11 flex-1 items-center border-rose-500/30 bg-rose-500/[0.07] px-3 text-xs font-bold text-rose-700 dark:border-rose-400/25 dark:bg-rose-400/[0.08] dark:text-rose-300">Nenhuma empresa do mesmo setor disponível.</div>
        )}
        <div className="hidden items-center gap-1.5 rounded-lg border border-white/[0.055] bg-white/[0.025] px-2.5 py-2 text-[10px] font-semibold text-slate-400 2xl:flex">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> somente empresas do mesmo setor
        </div>
      </section>

      {importMessage && (
        <div className="flex items-center justify-between rounded-xl border border-cyan-400/15 bg-cyan-400/[0.06] px-3 py-2 text-xs font-semibold text-cyan-200">
          <span>{importMessage}</span>
          <button type="button" onClick={() => setImportMessage(null)} className="font-bold text-cyan-300">Fechar</button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-400"><Activity className="h-4 w-4 text-emerald-400" /> Leitura da nota</div>
        <div className="flex flex-wrap items-center justify-end gap-x-1 gap-y-1 text-[10px] font-bold">
          {SCORE_BAND_EXPLANATIONS.map((band) => (
            <IndicatorTooltip
              key={band.range}
              explanation={band.explanation}
              ariaLabel={`Entender a faixa ${band.range}: ${band.label}`}
              buttonClassName={`gap-1.5 rounded-lg px-2 py-1 transition hover:bg-white/[0.05] ${band.textClassName}`}
              trigger={(
                <>
                  <i className={`inline-block h-2 w-2 shrink-0 rounded-full ${band.dotClassName}`} />
                  <span>{band.range} {band.label}</span>
                  <Info className="h-3 w-3 opacity-70" />
                </>
              )}
            />
          ))}
        </div>
      </div>

      <section className="grid min-w-0 gap-3 xl:grid-cols-[1fr_1fr]">
        <ScoreCard analysis={primaryAnalysis} label="Empresa principal" isWinner={winnerIsPrimary} />
        {peerAnalysis ? (
          <ScoreCard analysis={peerAnalysis} label="Empresa comparada" isWinner={winnerIsPeer} />
        ) : (
          <div className="flex min-h-48 items-center justify-center rounded-2xl border border-dashed border-white/[0.08] bg-white/[0.015] px-6 text-center text-xs text-slate-500">Importe ou cadastre outra empresa do setor {primaryDataset.sector} para comparar.</div>
        )}
      </section>

      <section className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${comparison.winnerTicker ? 'border-emerald-400/20 bg-emerald-400/[0.055]' : 'border-cyan-600/30 bg-cyan-500/[0.07] dark:border-cyan-400/25 dark:bg-cyan-400/[0.07]'}`}>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${comparison.winnerTicker ? 'bg-emerald-400/10 text-emerald-300' : 'bg-cyan-500/10 text-cyan-700 dark:bg-cyan-400/10 dark:text-cyan-300'}`}>
          {comparison.winnerTicker ? <Sparkles className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-500">Resultado da comparação · confiança {comparison.confidence === 'high' ? 'alta' : comparison.confidence === 'medium' ? 'média' : 'insuficiente'}</div>
          <p className="mt-1 text-sm font-bold text-slate-200">{comparison.reason}</p>
        </div>
      </section>

      <section className="grid min-w-0 gap-2.5 xl:grid-cols-[1.25fr_0.9fr_0.9fr]">
        <article className="ig-surface min-w-0 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-200"><HeartPulse className="h-4 w-4 text-cyan-300" /> Números da empresa</div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">passe o mouse no ⓘ para entender</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {detailMetrics.map((key) => <MetricCell key={key} metric={primaryAnalysis.metrics[key]} analysis={primaryAnalysis} />)}
          </div>
        </article>

        <article className="ig-surface min-w-0 p-4">
          <div className="mb-3 flex items-center justify-between gap-2 text-sm font-extrabold text-slate-200"><span className="flex items-center gap-2"><TrendingUp className="h-4 w-4 text-emerald-300" /> Valor estimado pelo caixa futuro</span><IndicatorTooltip explanation={DCF_EXPLANATION} ariaLabel="Entender o valor estimado pelo caixa futuro" buttonClassName="h-7 w-7 rounded-lg border border-white/[0.07] text-slate-400 hover:text-emerald-300" /></div>
          <div className="space-y-2">
            {primaryAnalysis.dcfScenarios.map((scenario) => (
              <div key={scenario.id} className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#070c16]/65 px-3 py-2.5">
                <div>
                  <div className="text-xs font-extrabold text-slate-300">{scenario.label}</div>
                  <div className="mt-0.5 text-[10px] font-semibold text-slate-500">Crescimento anual estimado: {percentage.format(scenario.growth)} · retorno mínimo usado: {percentage.format(scenario.wacc)}</div>
                </div>
                <span className="font-mono text-sm font-extrabold tabular-nums text-slate-100">{scenario.fairPrice === null ? 'Sem dados' : currency.format(scenario.fairPrice)}</span>
              </div>
            ))}
          </div>
        </article>

        <article className="ig-surface min-w-0 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-extrabold text-slate-200"><Gauge className="h-4 w-4 text-rose-600 dark:text-rose-300" /> Alertas e informações usadas</div>
          <div className="space-y-2">
            {primaryAnalysis.alerts.slice(0, 3).map((alert) => (
              <div key={alert} className="flex items-start gap-2.5 rounded-xl border border-white/[0.06] bg-[#070c16]/65 px-3 py-2.5 text-xs font-medium leading-relaxed text-slate-400">
                {alert.startsWith('Nenhum') ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300" />}
                <span>{alert}</span>
              </div>
            ))}
            <div className="flex items-start gap-2 px-1 pt-1 text-[10px] font-medium leading-relaxed text-slate-500">
              <FileJson className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{primaryDataset.source} · informações de {formatSourceDate(primaryDataset.asOf)}</span>
            </div>
          </div>
        </article>
      </section>

      <footer className="mt-auto rounded-2xl border border-white/[0.065] bg-[#080d17]/75 px-4 py-3.5">
        <div className="flex min-w-0 items-start gap-3">
          <BookOpenCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
          <div>
            <div className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-400">Métodos utilizados na comparação</div>
            <p className="mt-1 text-xs font-medium leading-relaxed text-slate-500">Métodos Bazin e Graham; três estimativas para o dinheiro que a empresa pode gerar; comparação do preço com lucro, bens e dinheiro em caixa; crescimento das vendas e do lucro; retorno sobre o dinheiro investido; capacidade de pagar dívidas e juros; dividendos e uma nota ajustada à quantidade de informações disponíveis.</p>
          </div>
        </div>
      </footer>
    </div>
  );
};
