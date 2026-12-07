import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Activity,
  BookOpenCheck,
  Database,
  ExternalLink,
  Gauge,
  HeartPulse,
  Info,
  LoaderCircle,
  RefreshCw,
  Scale,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import { BazinAnalysis, BazinMetric, BazinMetricKey } from '../domain/bazin/types';
import { EmpresaPesquisaFundamentalista, InvestirApi } from '../services/api';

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
  resultReference?: {
    title: string;
    summary: string;
    bands: Array<{
      range: string;
      label: string;
      className: string;
      isCurrent: boolean;
    }>;
  };
  disclaimer?: string;
}

type HealthBand = {
  label: 'Favorável' | 'Neutra' | 'Não favorável' | 'Saudável' | 'Atenção' | 'Frágil' | 'Não disponível' | 'Referência' | 'Informativo' | 'Baixo' | 'Razoável' | 'Bom' | 'Alto';
  className: string;
  dotClassName: string;
};

const SCORE_EXPLANATION: IndicatorExplanation = {
  title: 'Como entender a nota da empresa',
  description: 'A nota resume os critérios disponíveis de qualidade, saúde financeira, dividendos, preço e governança em uma escala de 0 a 100.',
  interpretation: '70 a 100: favorável para aprofundar o estudo. 50 a 69: neutra. Abaixo de 50: não favorável. Sem nota significa que menos de 60% dos dados necessários estão disponíveis.',
  disclaimer: 'A nota é uma síntese educacional dos dados disponíveis. Ela não substitui análise dos riscos nem representa recomendação de compra ou venda.',
};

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
  dividends: { title: 'Qualidade dos dividendos', description: 'Considera se os pagamentos se repetem, o Dividend Yield e qual parte do lucro é distribuída.', interpretation: 'Um Dividend Yield alto sozinho não basta: a frequência e a capacidade de manter o pagamento têm o mesmo peso.' },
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
    title: 'Dividend Yield',
    description: 'Mostra quanto os dividendos representam em relação ao preço atual da ação.',
    interpretation: 'Neste modelo, 6% é o ponto de partida da faixa considerada boa. Acima de 8% o Dividend Yield é alto, mas exige conferir se o pagamento é recorrente e sustentável.',
    example: 'Uma ação de R$ 20 que pagou R$ 1 no período teve Dividend Yield de 5%.',
    disclaimer: 'As faixas são referências do modelo, não uma regra universal. Compare empresas do mesmo setor e verifique histórico, payout, recorrência e eventuais quedas no preço da ação.',
  },
  payout: {
    title: 'Parte do lucro distribuída aos acionistas',
    description: 'Mostra qual percentual do lucro foi usado para pagar dividendos.',
    interpretation: 'Muito baixo pode significar que a empresa prefere reinvestir. Muito alto pode dificultar a manutenção dos pagamentos.',
    example: 'Resultado de 60% significa que R$ 60 de cada R$ 100 de lucro foram distribuídos aos acionistas.',
  },
  bazinPrice: {
    title: 'Preço máximo pelo método Bazin',
    description: 'Estima um preço máximo com base nos dividendos pagos e no Dividend Yield mínimo desejado.',
    interpretation: 'Preço atual abaixo desse valor indica folga dentro do método. Não é uma previsão nem uma ordem de compra.',
    example: 'Dividendo de R$ 1 por ação e Dividend Yield mínimo de 6% resultam em preço máximo de aproximadamente R$ 16,67.',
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
    notation: 'DPA = Soma dos proventos verificados por ação nos últimos 12 meses',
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
      { term: 'DY', meaning: 'Dividend Yield' },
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
      { term: 'DY mínimo', meaning: 'Dividend Yield mínimo escolhido para a análise' },
    ],
  },
  advancedBazinPrice: {
    notation: 'Preço-teto conservador = Menor entre DPA atual e mediana histórica ÷ DY mínimo',
    terms: [
      { term: 'DPA atual', meaning: 'proventos verificados por ação nos últimos 12 meses' },
      { term: 'Mediana histórica', meaning: 'valor central dos cinco últimos anos completos com proventos' },
      { term: 'DY mínimo', meaning: 'Dividend Yield mínimo escolhido para a análise' },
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
  if (score === null) return { label: 'Não disponível', className: 'border-slate-500/20 bg-slate-500/10 text-slate-400', dotClassName: 'bg-slate-500' };
  if (score >= 70) return { label: 'Favorável', className: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300', dotClassName: 'bg-emerald-400' };
  if (score >= 50) return { label: 'Neutra', className: 'border-amber-400/25 bg-amber-400/10 text-amber-300', dotClassName: 'bg-amber-400' };
  return { label: 'Não favorável', className: 'border-rose-400/25 bg-rose-400/10 text-rose-300', dotClassName: 'bg-rose-400' };
};

const getMetricBand = (metric: BazinMetric): HealthBand => {
  if (metric.value === null) return getScoreBand(null);
  const value = metric.value;
  if (metric.key === 'dividendYield') {
    if (value > 0.08) return { label: 'Alto', className: 'border-amber-400/30 bg-amber-400/10 text-amber-300', dotClassName: 'bg-amber-400' };
    if (value >= 0.06) return { label: 'Bom', className: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300', dotClassName: 'bg-emerald-400' };
    if (value >= 0.04) return { label: 'Razoável', className: 'border-cyan-400/25 bg-cyan-400/10 text-cyan-300', dotClassName: 'bg-cyan-400' };
    return { label: 'Baixo', className: 'border-violet-400/30 bg-violet-400/10 text-violet-300', dotClassName: 'bg-violet-400' };
  }
  const thresholds: Partial<Record<BazinMetricKey, [number, number]>> = {
    marginOfSafety: [0, 0.25], revenueCagr: [0.03, 0.08],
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
  if (metric.value === null) return 'Não disponível';
  if (metric.format === 'percent') return percentage.format(metric.value);
  if (metric.format === 'multiple') return `${number.format(metric.value)}×`;
  if (metric.format === 'currency') {
    if (metric.key === 'freeCashFlow' || metric.key === 'fcff') return `${currency.format(metric.value)} milhões`;
    return currency.format(metric.value);
  }
  return number.format(metric.value);
};

const getMetricReference = (key: BazinMetricKey, analysis: BazinAnalysis): { value: string; basis: string } => {
  const scoring: Partial<Record<BazinMetricKey, string>> = {
    revenueCagr: '≥ 5% ao ano',
    netIncomeCagr: '≥ 5% ao ano',
    ebitdaMargin: '≥ 20% na média histórica',
    roe: '≥ 15%',
    currentRatio: '≥ 1,2×',
    netDebtEbitda: '≤ 2,5×',
    interestCoverage: '≥ 3×',
    freeCashFlow: '> R$ 0',
    pe: '> 0 e ≤ 12×',
    evEbitda: '> 0 e ≤ 8×',
    priceBook: '> 0 e ≤ 2×',
    priceFcf: '> 0 e ≤ 15×',
    dividendYield: '≥ 6%',
    payout: '> 0% e ≤ 85%',
  };
  if (scoring[key]) return { value: scoring[key], basis: 'Critério da nota' };
  if (key === 'advancedBazinPrice') return { value: `≥ cotação (${currency.format(analysis.dataset.price)})`, basis: 'Critério da nota' };
  if (key === 'bazinPrice' || key === 'grahamPrice') return { value: `≥ cotação (${currency.format(analysis.dataset.price)})`, basis: 'Comparação de preço' };
  if (key === 'grahamMarginOfSafety' || key === 'marginOfSafety') return { value: '≥ 0%', basis: 'Comparação de preço' };
  const positive: Partial<Record<BazinMetricKey, string>> = {
    netMargin: '> 0%', eps: '> R$ 0', roic: '> 0%', fcff: '> R$ 0', dps: '> R$ 0', recurringDps: '> R$ 0',
  };
  if (positive[key]) return { value: positive[key], basis: 'Ponto de partida' };
  return { value: 'Sem limite fixo', basis: 'Avaliar no contexto' };
};

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const formatFinancialAmount = (value: number) => `${currency.format(value)} milhões`;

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

  const periodosOrdenados = [...analysis.dataset.periods].sort((a, b) => a.year - b.year);
  const primeiroPeriodo = periodosOrdenados[0];
  const ultimoPeriodo = periodosOrdenados[periodosOrdenados.length - 1];
  const precoAtual = analysis.dataset.price;
  const setCalculation = (calculationData: Array<{ label: string; value: string }>, calculationExpression: string) => {
    explanation.calculationData = calculationData;
    explanation.calculationExpression = calculationExpression;
  };

  if (metric.value !== null && primeiroPeriodo && ultimoPeriodo) {
    const ano = ultimoPeriodo.year;
    switch (metric.key) {
      case 'revenueCagr': {
        const anos = ultimoPeriodo.year - primeiroPeriodo.year;
        if (isFiniteNumber(primeiroPeriodo.revenue) && isFiniteNumber(ultimoPeriodo.revenue) && anos > 0) {
          setCalculation([
            { label: `Receita em ${primeiroPeriodo.year}`, value: formatFinancialAmount(primeiroPeriodo.revenue) },
            { label: `Receita em ${ultimoPeriodo.year}`, value: formatFinancialAmount(ultimoPeriodo.revenue) },
            { label: 'Período analisado', value: `${anos} anos` },
            { label: 'Crescimento médio calculado', value: percentage.format(metric.value) },
          ], `(${formatFinancialAmount(ultimoPeriodo.revenue)} ÷ ${formatFinancialAmount(primeiroPeriodo.revenue)})^(1 ÷ ${anos}) − 1 = ${percentage.format(metric.value)}`);
        }
        break;
      }
      case 'netIncomeCagr': {
        const anos = ultimoPeriodo.year - primeiroPeriodo.year;
        if (isFiniteNumber(primeiroPeriodo.netIncome) && isFiniteNumber(ultimoPeriodo.netIncome) && anos > 0) {
          setCalculation([
            { label: `Lucro líquido em ${primeiroPeriodo.year}`, value: formatFinancialAmount(primeiroPeriodo.netIncome) },
            { label: `Lucro líquido em ${ultimoPeriodo.year}`, value: formatFinancialAmount(ultimoPeriodo.netIncome) },
            { label: 'Período analisado', value: `${anos} anos` },
          ], `(${formatFinancialAmount(ultimoPeriodo.netIncome)} ÷ ${formatFinancialAmount(primeiroPeriodo.netIncome)})^(1 ÷ ${anos}) − 1 = ${percentage.format(metric.value)}`);
        }
        break;
      }
      case 'ebitdaMargin':
        if (isFiniteNumber(ultimoPeriodo.ebitda) && isFiniteNumber(ultimoPeriodo.revenue)) {
          setCalculation([
            { label: `EBITDA em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.ebitda) },
            { label: `Receita em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.revenue) },
            { label: 'Margem da operação calculada', value: percentage.format(metric.value) },
          ], `${formatFinancialAmount(ultimoPeriodo.ebitda)} ÷ ${formatFinancialAmount(ultimoPeriodo.revenue)} × 100 = ${percentage.format(metric.value)}`);
        }
        break;
      case 'netMargin':
        if (isFiniteNumber(ultimoPeriodo.netIncome) && isFiniteNumber(ultimoPeriodo.revenue)) {
          setCalculation([
            { label: `Lucro líquido em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.netIncome) },
            { label: `Receita em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.revenue) },
          ], `${formatFinancialAmount(ultimoPeriodo.netIncome)} ÷ ${formatFinancialAmount(ultimoPeriodo.revenue)} × 100 = ${percentage.format(metric.value)}`);
        }
        break;
      case 'eps':
        if (isFiniteNumber(ultimoPeriodo.netIncome) && isFiniteNumber(ultimoPeriodo.dilutedShares)) {
          setCalculation([
            { label: `Lucro líquido em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.netIncome) },
            { label: `Ações diluídas em ${ano}`, value: `${number.format(ultimoPeriodo.dilutedShares)} milhões` },
          ], `${formatFinancialAmount(ultimoPeriodo.netIncome)} ÷ ${number.format(ultimoPeriodo.dilutedShares)} milhões = ${currency.format(metric.value)}`);
        }
        break;
      case 'roe':
        if (isFiniteNumber(ultimoPeriodo.netIncome) && isFiniteNumber(ultimoPeriodo.equity)) {
          setCalculation([
            { label: `Lucro líquido em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.netIncome) },
            { label: `Patrimônio líquido em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.equity) },
            { label: 'ROE calculado', value: percentage.format(metric.value) },
          ], `${formatFinancialAmount(ultimoPeriodo.netIncome)} ÷ ${formatFinancialAmount(ultimoPeriodo.equity)} × 100 = ${percentage.format(metric.value)}`);
        }
        break;
      case 'roic': {
        const taxaImposto = isFiniteNumber(ultimoPeriodo.effectiveTaxRate) ? ultimoPeriodo.effectiveTaxRate : 0.25;
        const nopat = isFiniteNumber(ultimoPeriodo.ebit) ? ultimoPeriodo.ebit * (1 - taxaImposto) : null;
        const capitalInvestido = isFiniteNumber(ultimoPeriodo.grossDebt) && isFiniteNumber(ultimoPeriodo.equity)
          ? ultimoPeriodo.grossDebt + ultimoPeriodo.equity - (ultimoPeriodo.cash ?? 0)
          : null;
        if (isFiniteNumber(nopat) && isFiniteNumber(capitalInvestido)) {
          setCalculation([
            { label: `NOPAT em ${ano}`, value: formatFinancialAmount(nopat) },
            { label: `Capital investido em ${ano}`, value: formatFinancialAmount(capitalInvestido) },
            { label: 'ROIC calculado', value: percentage.format(metric.value) },
          ], `${formatFinancialAmount(nopat)} ÷ ${formatFinancialAmount(capitalInvestido)} × 100 = ${percentage.format(metric.value)}`);
        }
        break;
      }
      case 'currentRatio':
        if (isFiniteNumber(ultimoPeriodo.currentAssets) && isFiniteNumber(ultimoPeriodo.currentLiabilities)) {
          setCalculation([
            { label: `Ativo circulante em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.currentAssets) },
            { label: `Passivo circulante em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.currentLiabilities) },
          ], `${formatFinancialAmount(ultimoPeriodo.currentAssets)} ÷ ${formatFinancialAmount(ultimoPeriodo.currentLiabilities)} = ${number.format(metric.value)}×`);
        }
        break;
      case 'netDebtEbitda': {
        const dividaLiquida = isFiniteNumber(ultimoPeriodo.grossDebt)
          ? ultimoPeriodo.grossDebt - (ultimoPeriodo.cash ?? 0)
          : null;
        if (isFiniteNumber(dividaLiquida) && isFiniteNumber(ultimoPeriodo.ebitda)) {
          setCalculation([
            { label: `Dívida líquida em ${ano}`, value: formatFinancialAmount(dividaLiquida) },
            { label: `EBITDA em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.ebitda) },
            { label: 'Dívida líquida / EBITDA', value: `${number.format(metric.value)}×` },
          ], `${formatFinancialAmount(dividaLiquida)} ÷ ${formatFinancialAmount(ultimoPeriodo.ebitda)} = ${number.format(metric.value)}×`);
        }
        break;
      }
      case 'interestCoverage':
        if (isFiniteNumber(ultimoPeriodo.ebit) && isFiniteNumber(ultimoPeriodo.interestExpense)) {
          setCalculation([
            { label: `EBIT em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.ebit) },
            { label: `Despesa com juros em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.interestExpense) },
            { label: 'Cobertura de juros calculada', value: `${number.format(metric.value)}×` },
          ], `${formatFinancialAmount(ultimoPeriodo.ebit)} ÷ ${formatFinancialAmount(ultimoPeriodo.interestExpense)} = ${number.format(metric.value)}×`);
        }
        break;
      case 'freeCashFlow':
        if (isFiniteNumber(ultimoPeriodo.operatingCashFlow) && isFiniteNumber(ultimoPeriodo.capex)) {
          setCalculation([
            { label: `Caixa operacional em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.operatingCashFlow) },
            { label: `Investimentos em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.capex) },
          ], `${formatFinancialAmount(ultimoPeriodo.operatingCashFlow)} − ${formatFinancialAmount(ultimoPeriodo.capex)} = ${formatFinancialAmount(metric.value)}`);
        }
        break;
      case 'pe': {
        const lucroPorAcao = analysis.metrics.eps.value;
        if (isFiniteNumber(lucroPorAcao) && precoAtual > 0) {
          setCalculation([
            { label: `Preço da ação em ${formatSourceDate(analysis.dataset.asOf)}`, value: currency.format(precoAtual) },
            { label: `Lucro por ação em ${ano}`, value: currency.format(lucroPorAcao) },
            { label: 'P/L calculado', value: `${number.format(metric.value)}×` },
          ], `${currency.format(precoAtual)} ÷ ${currency.format(lucroPorAcao)} = ${number.format(metric.value)}×`);
        }
        break;
      }
      case 'evEbitda': {
        const valorMercado = analysis.dataset.marketCapMillions;
        const dividaLiquida = isFiniteNumber(ultimoPeriodo.grossDebt) ? ultimoPeriodo.grossDebt - (ultimoPeriodo.cash ?? 0) : null;
        const valorFirma = isFiniteNumber(valorMercado) && isFiniteNumber(dividaLiquida) ? valorMercado + dividaLiquida : null;
        if (isFiniteNumber(valorFirma) && isFiniteNumber(ultimoPeriodo.ebitda)) {
          setCalculation([
            { label: `Valor da empresa em ${ano}`, value: formatFinancialAmount(valorFirma) },
            { label: `EBITDA em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.ebitda) },
            { label: 'EV/EBITDA calculado', value: `${number.format(metric.value)}×` },
          ], `${formatFinancialAmount(valorFirma)} ÷ ${formatFinancialAmount(ultimoPeriodo.ebitda)} = ${number.format(metric.value)}×`);
        }
        break;
      }
      case 'priceBook':
        if (isFiniteNumber(analysis.dataset.marketCapMillions) && isFiniteNumber(ultimoPeriodo.equity)) {
          setCalculation([
            { label: 'Valor de mercado', value: formatFinancialAmount(analysis.dataset.marketCapMillions) },
            { label: `Patrimônio líquido em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.equity) },
          ], `${formatFinancialAmount(analysis.dataset.marketCapMillions)} ÷ ${formatFinancialAmount(ultimoPeriodo.equity)} = ${number.format(metric.value)}×`);
        }
        break;
      case 'priceFcf':
        if (isFiniteNumber(analysis.dataset.marketCapMillions) && isFiniteNumber(analysis.metrics.freeCashFlow.value)) {
          setCalculation([
            { label: 'Valor de mercado', value: formatFinancialAmount(analysis.dataset.marketCapMillions) },
            { label: `Fluxo de caixa livre em ${ano}`, value: formatFinancialAmount(analysis.metrics.freeCashFlow.value) },
          ], `${formatFinancialAmount(analysis.dataset.marketCapMillions)} ÷ ${formatFinancialAmount(analysis.metrics.freeCashFlow.value)} = ${number.format(metric.value)}×`);
        }
        break;
      case 'dps':
        setCalculation([
          { label: 'Proventos verificados por ação nos últimos 12 meses', value: currency.format(metric.value) },
        ], `Soma dos pagamentos verificados por ação = ${currency.format(metric.value)}`);
        break;
      case 'bazinPrice': {
        const dpa = analysis.metrics.dps.value;
        const minimo = analysis.dataset.assumptions?.targetDividendYield ?? 0.06;
        if (isFiniteNumber(dpa)) {
          setCalculation([
            { label: 'DPA nos últimos 12 meses', value: currency.format(dpa) },
            { label: 'Dividend Yield mínimo', value: percentage.format(minimo) },
          ], `${currency.format(dpa)} ÷ ${percentage.format(minimo)} = ${currency.format(metric.value)}`);
        }
        break;
      }
      case 'advancedBazinPrice': {
        const dividendYieldMinimo = analysis.dataset.assumptions?.targetDividendYield ?? 0.06;
        const dpaConservador = analysis.dataset.conservativeDps;
        if (isFiniteNumber(dpaConservador)) setCalculation([
          { label: 'DPA dos últimos 12 meses', value: analysis.metrics.dps.value === null ? 'Não disponível' : currency.format(analysis.metrics.dps.value) },
          { label: 'Mediana histórica', value: analysis.dataset.historicalMedianDps === null || analysis.dataset.historicalMedianDps === undefined ? 'Não disponível' : currency.format(analysis.dataset.historicalMedianDps) },
          { label: 'DPA conservador usado', value: currency.format(dpaConservador) },
          { label: 'Dividend Yield mínimo', value: percentage.format(dividendYieldMinimo) },
          { label: 'Preço máximo conservador', value: currency.format(metric.value) },
        ], `${currency.format(dpaConservador)} ÷ ${percentage.format(dividendYieldMinimo)} = ${currency.format(metric.value)}`);
        break;
      }
      case 'grahamPrice': {
        const lucroPorAcao = analysis.metrics.eps.value;
        const valorPatrimonialPorAcao = isFiniteNumber(ultimoPeriodo.equity) && isFiniteNumber(ultimoPeriodo.dilutedShares) && ultimoPeriodo.dilutedShares !== 0
          ? ultimoPeriodo.equity / ultimoPeriodo.dilutedShares
          : null;
        if (isFiniteNumber(lucroPorAcao) && isFiniteNumber(valorPatrimonialPorAcao)) {
          setCalculation([
            { label: `Lucro por ação em ${ano}`, value: currency.format(lucroPorAcao) },
            { label: `Valor patrimonial por ação em ${ano}`, value: currency.format(valorPatrimonialPorAcao) },
            { label: 'Valor de Graham calculado', value: currency.format(metric.value) },
          ], `√(22,5 × ${currency.format(lucroPorAcao)} × ${currency.format(valorPatrimonialPorAcao)}) = ${currency.format(metric.value)}`);
        }
        break;
      }
      case 'grahamMarginOfSafety': {
        const graham = analysis.metrics.grahamPrice.value;
        if (isFiniteNumber(graham) && precoAtual > 0) {
          setCalculation([
            { label: 'Valor de Graham', value: currency.format(graham) },
            { label: 'Preço da ação', value: currency.format(precoAtual) },
          ], `((${currency.format(graham)} ÷ ${currency.format(precoAtual)}) − 1) × 100 = ${percentage.format(metric.value)}`);
        }
        break;
      }
      case 'marginOfSafety': {
        const precoMaximo = analysis.metrics.advancedBazinPrice.value;
        if (isFiniteNumber(precoMaximo) && precoAtual > 0) {
          setCalculation([
            { label: 'Preço máximo conservador', value: currency.format(precoMaximo) },
            { label: `Preço da ação em ${formatSourceDate(analysis.dataset.asOf)}`, value: currency.format(precoAtual) },
            { label: 'Diferença calculada', value: percentage.format(metric.value) },
          ], `((${currency.format(precoMaximo)} ÷ ${currency.format(precoAtual)}) − 1) × 100 = ${percentage.format(metric.value)}`);
        }
        break;
      }
      default:
        break;
    }
  }

  if (metric.key === 'dividendYield') {
    const dividendosPorAcao = analysis.metrics.dps.value;
    const ultimoAno = periodosOrdenados[periodosOrdenados.length - 1]?.year;
    const periodoDividendos = analysis.dataset.dividendWindowStart && analysis.dataset.dividendWindowEnd
      ? ` pagos de ${formatSourceDate(analysis.dataset.dividendWindowStart)} a ${formatSourceDate(analysis.dataset.dividendWindowEnd)}`
      : ultimoAno
        ? ` em ${ultimoAno}`
        : '';

    if (dividendosPorAcao !== null && precoAtual > 0 && metric.value !== null) {
      explanation.calculationData = [
        {
          label: `Dividendos por ação${periodoDividendos}`,
          value: currency.format(dividendosPorAcao),
        },
        {
          label: `Preço da ação em ${formatSourceDate(analysis.dataset.asOf)}`,
          value: currency.format(precoAtual),
        },
        {
          label: 'Dividend Yield calculado',
          value: percentage.format(metric.value),
        },
      ];
      explanation.calculationExpression = `${currency.format(dividendosPorAcao)} ÷ ${currency.format(precoAtual)} × 100 = ${percentage.format(metric.value)}`;
    }

    if (metric.value !== null) {
      const value = metric.value;
      const currentLabel = value < 0.04
        ? 'baixo'
        : value < 0.06
          ? 'razoável'
          : value <= 0.08
            ? 'bom'
            : 'alto';
      const currentDetail = value > 0.08
        ? 'Isso pede uma checagem extra de recorrência, payout e possível queda do preço.'
        : value >= 0.06
          ? 'Ele está a partir do ponto de 6% considerado bom por este modelo.'
          : 'Ele ainda está abaixo do ponto de 6% considerado bom por este modelo.';

      explanation.resultReference = {
        title: 'O que é considerado bom ou ruim?',
        summary: `${percentage.format(value)} está na faixa ${currentLabel}. ${currentDetail}`,
        bands: [
          { range: 'Abaixo de 4%', label: 'Baixo', className: 'border-violet-400/25 bg-violet-400/10 text-violet-200', isCurrent: value < 0.04 },
          { range: 'De 4% a 5,9%', label: 'Razoável', className: 'border-cyan-400/20 bg-cyan-400/[0.08] text-cyan-200', isCurrent: value >= 0.04 && value < 0.06 },
          { range: 'De 6% a 8%', label: 'Bom', className: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200', isCurrent: value >= 0.06 && value <= 0.08 },
          { range: 'Acima de 8%', label: 'Alto · exige cautela', className: 'border-amber-400/25 bg-amber-400/10 text-amber-200', isCurrent: value > 0.08 },
        ],
      };
    }
  }

  return explanation;
};

const IndicatorTooltip: React.FC<{
  explanation: IndicatorExplanation;
  ariaLabel?: string;
  buttonClassName?: string;
  trigger?: React.ReactNode;
  formulaOnly?: boolean;
}> = ({ explanation, ariaLabel, buttonClassName = '', trigger, formulaOnly = false }) => {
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
      {!formulaOnly && (
        <>
          <span className="block text-xs font-extrabold uppercase tracking-[0.1em] text-emerald-400">Explicação simples</span>
          <strong className="mt-1 block text-base font-black text-slate-100">{explanation.title}</strong>
          <span className="mt-2 block text-sm font-medium leading-relaxed text-slate-300">{explanation.description}</span>
        </>
      )}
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
      {explanation.resultReference && (
        <span className="mt-2.5 block rounded-xl border border-amber-400/15 bg-amber-400/[0.055] p-2.5">
          <span className="block text-xs font-extrabold uppercase tracking-wider text-amber-300">{explanation.resultReference.title}</span>
          <span className="mt-2 grid grid-cols-2 gap-1.5">
            {explanation.resultReference.bands.map((band) => (
              <span
                key={band.range}
                className={`rounded-lg border px-2 py-1.5 text-[11px] leading-tight ${band.className} ${band.isCurrent ? 'ring-1 ring-current/40' : 'opacity-70'}`}
              >
                <strong className="block font-mono tabular-nums">{band.range}</strong>
                <span className="mt-0.5 block font-bold">{band.label}{band.isCurrent ? ' · resultado atual' : ''}</span>
              </span>
            ))}
          </span>
          <strong className="mt-2 block text-xs leading-relaxed text-slate-200">{explanation.resultReference.summary}</strong>
        </span>
      )}
      {!explanation.resultReference && (
        <span className="mt-2.5 block text-sm leading-relaxed text-slate-300"><b>{formulaOnly ? 'Como avaliar:' : 'Como ler o resultado:'}</b> {explanation.interpretation}</span>
      )}
      {!formulaOnly && explanation.example && (
        <span className="mt-2.5 block rounded-xl border border-emerald-400/15 bg-emerald-400/[0.055] p-2.5 text-sm leading-relaxed text-slate-300">
          <b className="text-emerald-300">Exemplo simples:</b> {explanation.example}
        </span>
      )}
      {explanation.disclaimer && (!formulaOnly || explanation.resultReference) && <span className="mt-2 block text-xs font-semibold leading-relaxed text-cyan-700 dark:text-cyan-300">{explanation.disclaimer}</span>}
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

const METRIC_SHORT_LABELS: Record<BazinMetricKey, string> = {
  revenueCagr: 'CAGR receita',
  netIncomeCagr: 'CAGR lucro',
  ebitdaMargin: 'Margem EBITDA',
  netMargin: 'Margem líquida',
  eps: 'LPA',
  roe: 'ROE',
  roic: 'ROIC',
  currentRatio: 'Liquidez corrente',
  netDebtEbitda: 'DL/EBITDA',
  interestCoverage: 'Cobertura de juros',
  freeCashFlow: 'FCL',
  fcff: 'FCFF',
  pe: 'P/L',
  evEbitda: 'EV/EBITDA',
  priceBook: 'P/VP',
  priceFcf: 'P/FCL',
  dps: 'DPA',
  recurringDps: 'DPA recorrente',
  dividendYield: 'DY',
  payout: 'Payout',
  bazinPrice: 'Preço-teto Bazin',
  advancedBazinPrice: 'Bazin conservador',
  grahamPrice: 'Valor de Graham',
  grahamMarginOfSafety: 'Margem Graham',
  marginOfSafety: 'Margem conservadora',
};

const METRIC_GROUPS: Array<{
  id: string;
  title: string;
  description: string;
  keys: BazinMetricKey[];
}> = [
  {
    id: 'fundamentos',
    title: 'Qualidade, crescimento e saúde financeira',
    description: 'Resultados operacionais, rentabilidade, caixa e capacidade financeira.',
    keys: ['revenueCagr', 'netIncomeCagr', 'ebitdaMargin', 'netMargin', 'roe', 'roic', 'currentRatio', 'netDebtEbitda', 'interestCoverage', 'freeCashFlow', 'fcff'],
  },
  {
    id: 'valuation',
    title: 'Preço e valuation',
    description: 'Múltiplos e referências de valor calculados com os dados disponíveis.',
    keys: ['eps', 'pe', 'evEbitda', 'priceBook', 'priceFcf', 'bazinPrice', 'advancedBazinPrice', 'grahamPrice', 'grahamMarginOfSafety', 'marginOfSafety'],
  },
  {
    id: 'dividendos',
    title: 'Dividendos',
    description: 'Pagamentos por ação, rendimento e parcela do lucro distribuída.',
    keys: ['dps', 'recurringDps', 'dividendYield', 'payout'],
  },
];

const dividendMetricKeys = new Set<BazinMetricKey>(['dps', 'recurringDps', 'dividendYield', 'payout']);
const growthMetricKeys = new Set<BazinMetricKey>(['revenueCagr', 'netIncomeCagr']);
const priceMetricKeys = new Set<BazinMetricKey>(['pe', 'evEbitda', 'priceBook', 'priceFcf', 'bazinPrice', 'advancedBazinPrice', 'grahamPrice', 'grahamMarginOfSafety', 'marginOfSafety']);

const getMetricPeriod = (key: BazinMetricKey, analysis: BazinAnalysis) => {
  const { dataset } = analysis;
  const periods = [...dataset.periods].sort((a, b) => a.year - b.year);
  const firstYear = periods[0]?.year;
  const lastYear = periods[periods.length - 1]?.year;
  if (dividendMetricKeys.has(key)) {
    if (dataset.dividendWindowStart && dataset.dividendWindowEnd) {
      return `${formatSourceDate(dataset.dividendWindowStart)} a ${formatSourceDate(dataset.dividendWindowEnd)}`;
    }
    return 'Últimos 12 meses';
  }
  if (growthMetricKeys.has(key) && firstYear && lastYear) return `${firstYear} a ${lastYear}`;
  if (priceMetricKeys.has(key)) return `Cotação de ${formatSourceDate(dataset.quoteAsOf ?? dataset.asOf)}`;
  return lastYear ? `Exercício ${lastYear}` : 'Não disponível';
};

const getCategoryBand = (category: BazinAnalysis['categories'][number]): HealthBand => {
  if (category.score === null || category.availableWeight === 0) return getScoreBand(null);
  return getScoreBand((category.score / category.weight) * 100);
};

const getDataConfidence = (coverage: number) => {
  if (coverage >= 0.8) return { label: 'Alta', className: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300', dotClassName: 'bg-emerald-400' };
  if (coverage >= 0.6) return { label: 'Média', className: 'border-amber-400/25 bg-amber-400/10 text-amber-300', dotClassName: 'bg-amber-400' };
  return { label: 'Baixa', className: 'border-rose-400/25 bg-rose-400/10 text-rose-300', dotClassName: 'bg-rose-400' };
};

const getAnalysisSummary = (analysis: BazinAnalysis) => {
  if (analysis.totalScore === null) return 'Os dados disponíveis ainda não sustentam uma conclusão confiável sobre a empresa e o preço da ação.';
  const scoreBand = getScoreBand(analysis.totalScore);
  const safetyMargin = analysis.metrics.marginOfSafety.value;
  const priceReading = safetyMargin === null
    ? 'não há referência conservadora suficiente para avaliar o preço'
    : safetyMargin >= 0.15
      ? 'a cotação está abaixo da referência conservadora calculada'
      : safetyMargin >= 0
        ? 'a cotação está próxima da referência conservadora calculada'
        : 'a cotação está acima da referência conservadora calculada';
  return `A leitura dos fundamentos é ${scoreBand.label.toLowerCase()} e ${priceReading}.`;
};

const isFinancialCompany = (analysis: BazinAnalysis) => {
  const sector = `${analysis.dataset.sector} ${analysis.dataset.subsector ?? ''}`.toLocaleLowerCase('pt-BR');
  return ['banco', 'bank', 'financ', 'segur', 'insurance', 'previd', 'crédito', 'credit'].some((term) => sector.includes(term));
};

const formatMillions = (value?: number | null) => value == null ? 'Não disponível' : `R$ ${number.format(value)} mi`;

const AnalysisOverview: React.FC<{ analysis: BazinAnalysis }> = ({ analysis }) => {
  const { dataset, categories } = analysis;
  const scoreBand = getScoreBand(analysis.totalScore);
  const confidence = getDataConfidence(analysis.dataCoverage);
  return (
    <article className="ig-surface min-w-0 p-4 sm:p-5" aria-labelledby="fundamental-summary-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="fundamental-summary-title" className="font-mono text-2xl font-black tracking-tight text-white">{dataset.ticker}</h3>
            <span className="rounded-md border border-emerald-400/20 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-extrabold uppercase text-emerald-300">consulta atual</span>
          </div>
          <p className="mt-1 text-sm font-bold text-slate-200">{dataset.name}</p>
          <p className="mt-1 text-xs text-slate-500">{dataset.sector}{dataset.subsector ? ` · ${dataset.subsector}` : ''}</p>
          <p className="mt-1 text-[11px] text-slate-600">Descrição detalhada da atividade: Não disponível na fonte atual.</p>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-right">
          <span className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Cotação utilizada</span>
          <strong className="mt-1 block font-mono text-xl font-black tabular-nums text-slate-100">{dataset.price > 0 ? currency.format(dataset.price) : 'Não disponível'}</strong>
          <span className="mt-0.5 block font-mono text-[10px] tabular-nums text-slate-500">{formatSourceDateTime(dataset.quoteAsOf ?? dataset.asOf)}</span>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-cyan-400/15 bg-cyan-400/[0.055] px-3.5 py-3">
        <span className="text-[10px] font-black uppercase tracking-[0.12em] text-cyan-300">Resumo em uma frase</span>
        <p className="mt-1 text-sm font-bold leading-relaxed text-slate-200">{getAnalysisSummary(analysis)}</p>
      </div>

      <div className="mt-4 grid gap-2 md:grid-cols-[180px_1fr]">
        <div className={`flex min-h-32 flex-col justify-between rounded-xl border p-3.5 ${scoreBand.className}`}>
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-extrabold">Pontuação</span>
            <IndicatorTooltip explanation={SCORE_EXPLANATION} ariaLabel="Entender a pontuação" buttonClassName="h-7 w-7 rounded-lg border border-current/20 opacity-80" />
          </div>
          <div className="font-mono text-3xl font-black leading-none tabular-nums">
            {analysis.totalScore === null ? '—' : scoreNumber.format(analysis.totalScore)}
            {analysis.totalScore !== null && <span className="text-sm opacity-70">/100</span>}
          </div>
          <span className="flex items-center gap-2 text-xs font-extrabold"><i className={`h-2 w-2 rounded-full ${scoreBand.dotClassName}`} />{scoreBand.label}</span>
        </div>

        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-extrabold text-slate-400"><Activity className="h-4 w-4 text-emerald-400" /> Semáforo da análise</div>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
            {categories.map((category) => {
              const band = getCategoryBand(category);
              return (
                <div key={category.id} className={`rounded-xl border px-3 py-2.5 ${band.className}`}>
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wide opacity-75">{category.label}</span>
                    <IndicatorTooltip explanation={CATEGORY_GUIDANCE[category.id]} buttonClassName="h-5 w-5 rounded-md opacity-75" trigger={<Info className="h-3 w-3" />} />
                  </div>
                  <strong className="mt-1.5 flex items-center gap-1.5 text-xs"><i className={`h-1.5 w-1.5 rounded-full ${band.dotClassName}`} />{band.label}</strong>
                </div>
              );
            })}
            <div className="rounded-xl border border-slate-500/20 bg-slate-500/10 px-3 py-2.5 text-slate-400">
              <span className="text-[10px] font-extrabold uppercase tracking-wide opacity-75">Sentimento de mercado</span>
              <strong className="mt-1.5 flex items-center gap-1.5 text-xs"><i className="h-1.5 w-1.5 rounded-full bg-slate-500" />Não disponível</strong>
            </div>
            <div className={`rounded-xl border px-3 py-2.5 ${confidence.className}`}>
              <span className="text-[10px] font-extrabold uppercase tracking-wide opacity-75">Confiabilidade dos dados</span>
              <strong className="mt-1.5 flex items-center gap-1.5 text-xs"><i className={`h-1.5 w-1.5 rounded-full ${confidence.dotClassName}`} />{confidence.label} · {percentage.format(analysis.dataCoverage)}</strong>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
};

const FinancialEvolution: React.FC<{ analysis: BazinAnalysis }> = ({ analysis }) => {
  const financial = isFinancialCompany(analysis);
  const periods = [...analysis.dataset.periods].sort((a, b) => b.year - a.year);
  return (
    <section className="ig-surface min-w-0 overflow-hidden" aria-labelledby="financial-evolution-title">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-white/[0.06] px-4 py-3.5">
        <div>
          <h3 id="financial-evolution-title" className="flex items-center gap-2 text-sm font-extrabold text-slate-200"><HeartPulse className="h-4 w-4 text-cyan-300" /> Evolução dos resultados</h3>
          <p className="mt-1 text-[11px] text-slate-500">Demonstrações anuais consolidadas quando disponíveis · valores monetários em R$ milhões.</p>
        </div>
        <span className="font-mono text-[10px] tabular-nums text-slate-500">Até {formatSourceDate(analysis.dataset.financialStatementsAsOf ?? analysis.dataset.asOf)}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-xs">
          <thead className="bg-white/[0.025] text-[10px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Exercício</th>
              <th className="px-3 py-2.5 text-right">Receita</th>
              {financial ? <th className="px-3 py-2.5 text-right">Patrimônio líquido</th> : <th className="px-3 py-2.5 text-right">EBITDA</th>}
              <th className="px-3 py-2.5 text-right">Lucro líquido</th>
              {financial ? <th className="px-3 py-2.5 text-right">ROE</th> : <th className="px-3 py-2.5 text-right">Fluxo de caixa livre</th>}
              {financial ? <th className="px-4 py-2.5 text-right">Caixa</th> : <th className="px-4 py-2.5 text-right">Dívida líquida</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.055]">
            {periods.map((period) => {
              const freeCashFlow = period.operatingCashFlow != null && period.capex != null ? period.operatingCashFlow - period.capex : null;
              const netDebt = period.grossDebt != null ? period.grossDebt - (period.cash ?? 0) : null;
              const annualRoe = period.netIncome != null && period.equity ? period.netIncome / period.equity : null;
              return (
                <tr key={period.year} className="transition hover:bg-white/[0.025]">
                  <td className="px-4 py-3 font-mono font-black text-slate-200">{period.year}</td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-300">{formatMillions(period.revenue)}</td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-300">{formatMillions(financial ? period.equity : period.ebitda)}</td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-300">{formatMillions(period.netIncome)}</td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-300">{financial ? (annualRoe == null ? 'Não disponível' : percentage.format(annualRoe)) : formatMillions(freeCashFlow)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">{formatMillions(financial ? period.cash : netDebt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};

const MetricTableGroup: React.FC<{
  analysis: BazinAnalysis;
  title: string;
  description: string;
  metricKeys: BazinMetricKey[];
}> = ({ analysis, title, description, metricKeys }) => (
  <section className="ig-surface min-w-0 overflow-hidden">
    <div className="border-b border-white/[0.06] px-4 py-3.5">
      <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-200"><Gauge className="h-4 w-4 text-emerald-300" /> {title}</h3>
      <p className="mt-1 text-[11px] text-slate-500">{description} A referência indica o critério da nota ou um ponto de partida para interpretar o resultado.</p>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full min-w-[960px] border-collapse text-left text-xs">
        <thead className="bg-white/[0.025] text-[10px] uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-4 py-2.5">Indicador</th>
            <th className="px-3 py-2.5">Nome completo</th>
            <th className="px-3 py-2.5 text-right">Resultado</th>
            <th className="px-3 py-2.5">Referência esperada</th>
            <th className="px-3 py-2.5">Período</th>
            <th className="px-3 py-2.5">Situação</th>
            <th className="px-4 py-2.5 text-center">Detalhes</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.055]">
          {metricKeys.map((key) => {
            const metric = analysis.metrics[key];
            const band = getMetricBand(metric);
            const reference = getMetricReference(key, analysis);
            return (
              <tr key={key} className="transition hover:bg-white/[0.025]">
                <td className="px-4 py-3"><span className="rounded-md border border-white/[0.07] bg-white/[0.035] px-2 py-1 font-mono text-[10px] font-black text-cyan-300">{METRIC_SHORT_LABELS[key]}</span></td>
                <td className="px-3 py-3 font-semibold text-slate-300">{metric.label}</td>
                <td className="px-3 py-3 text-right font-mono font-black tabular-nums text-slate-100">{formatMetric(metric)}</td>
                <td className="px-3 py-3"><span className="block font-mono text-[11px] tabular-nums text-cyan-200/80">{reference.value}</span><span className="mt-0.5 block text-[10px] text-slate-500">{reference.basis}</span></td>
                <td className="px-3 py-3 font-mono text-[10px] tabular-nums text-slate-500">{getMetricPeriod(key, analysis)}</td>
                <td className="px-3 py-3">
                  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${band.className}`}><i className={`h-1.5 w-1.5 rounded-full ${band.dotClassName}`} />{band.label}</span>
                </td>
                <td className="px-4 py-3 text-center">
                  <IndicatorTooltip explanation={getMetricExplanation(metric, analysis)} ariaLabel={`Ver cálculo de ${metric.label}`} formulaOnly buttonClassName="h-8 w-8 rounded-lg border border-white/[0.07] text-slate-400 transition hover:border-emerald-400/30 hover:bg-emerald-400/10 hover:text-emerald-300" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </section>
);

const formatSourceDateTime = (value?: string | null) => {
  if (!value) return 'Não disponível';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
};

const getRequestError = (error: unknown) => {
  if (error && typeof error === 'object' && 'response' in error) {
    const response = (error as { response?: { data?: { detail?: string; title?: string } } }).response;
    return response?.data?.detail ?? response?.data?.title ?? 'Não foi possível consultar os dados da empresa.';
  }
  return 'Não foi possível consultar os dados da empresa.';
};

type ReportTab = 'valuation' | 'buffett' | 'barsi' | 'dividends' | 'risks' | 'financial' | 'trade' | 'media' | 'indicators';
const REPORT_TABS: Array<{ id: ReportTab; label: string }> = [
  { id: 'valuation', label: 'Valuation' }, { id: 'buffett', label: 'Buffett' },
  { id: 'barsi', label: 'Barsi' }, { id: 'dividends', label: 'Dividendos' },
  { id: 'risks', label: 'Riscos' }, { id: 'financial', label: 'Financeiro' },
  { id: 'trade', label: 'Trade' }, { id: 'media', label: 'Mídia' },
  { id: 'indicators', label: 'Indicadores' },
];

const ReportRows: React.FC<{ analysis: BazinAnalysis; keys: BazinMetricKey[] }> = ({ analysis, keys }) => (
  <div className="rounded-xl border border-white/[0.07] bg-[#070c16]/65 px-4">
    {keys.map((key) => {
      const metric = analysis.metrics[key];
      const reference = getMetricReference(key, analysis);
      const band = getMetricBand(metric);
      return <div key={key} className="flex items-center justify-between gap-4 border-b border-white/[0.06] py-3 last:border-0">
        <div className="min-w-0"><span className="block text-xs font-medium text-slate-400">{metric.label}</span><span className="mt-0.5 block text-[10px] text-slate-500">Referência: {reference.value}</span></div>
        <span className="flex shrink-0 items-center gap-2 font-mono text-xs font-bold tabular-nums text-slate-100">{formatMetric(metric)}<i className={`h-1.5 w-1.5 rounded-full ${band.dotClassName}`} /></span>
      </div>;
    })}
  </div>
);

const ReportNote: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="rounded-xl border border-white/[0.07] bg-[#070c16]/65 p-4">
    <h4 className="text-[10px] font-extrabold uppercase tracking-[0.13em] text-slate-500">{title}</h4>
    <p className="mt-2 text-sm leading-relaxed text-slate-300">{children}</p>
  </div>
);

const ReportScore: React.FC<{ label: string; score: number | null }> = ({ label, score }) => (
  <div className="pt-1">
    <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-400"><span>{label}</span><strong className="font-mono tabular-nums text-slate-100">{score === null ? 'N/D' : `${scoreNumber.format(score)}/10`}</strong></div>
    <div className="h-1.5 overflow-hidden rounded-full bg-slate-700/70"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${Math.max(0, Math.min(score ?? 0, 10)) * 10}%` }} /></div>
  </div>
);

const categoryScore = (analysis: BazinAnalysis, id: BazinAnalysis['categories'][number]['id']) => {
  const category = analysis.categories.find((item) => item.id === id);
  return category?.score == null || !category.weight ? null : category.score / category.weight * 10;
};

type MetricAssessment = { label: string; className: string };
const ASSESSMENT_COLORS = {
  bad: 'bg-rose-400/10 text-rose-300',
  weak: 'bg-orange-400/10 text-orange-300',
  fair: 'bg-amber-400/10 text-amber-300',
  good: 'bg-cyan-400/10 text-cyan-300',
  great: 'bg-emerald-400/10 text-emerald-300',
  neutral: 'bg-slate-400/10 text-slate-400',
};

const getMetricAssessment = (metric: BazinMetric, analysis: BazinAnalysis): MetricAssessment => {
  const value = metric.value;
  if (value === null) return { label: 'Não disponível', className: ASSESSMENT_COLORS.neutral };
  if (metric.key === 'dividendYield') {
    if (value > 0.08) return { label: 'Alto · verificar', className: ASSESSMENT_COLORS.fair };
    if (value >= 0.06) return { label: 'Bom', className: ASSESSMENT_COLORS.great };
    if (value >= 0.04) return { label: 'Razoável', className: ASSESSMENT_COLORS.fair };
    return { label: 'Baixo', className: ASSESSMENT_COLORS.weak };
  }
  const positive: Partial<Record<BazinMetricKey, [number, number, number, number]>> = {
    revenueCagr: [0, 0.03, 0.05, 0.08],
    netIncomeCagr: [0, 0.03, 0.05, 0.08],
    ebitdaMargin: [0, 0.12, 0.20, 0.25],
    roe: [0, 0.10, 0.15, 0.18],
    roic: [0, 0.08, 0.12, 0.15],
    currentRatio: [1, 1.2, 1.5, 2],
    interestCoverage: [1, 2, 3, 4],
    grahamMarginOfSafety: [0, 0.10, 0.20, 0.30],
    marginOfSafety: [0, 0.10, 0.25, 0.40],
  };
  const range = positive[metric.key];
  if (range) {
    if (value < range[0]) return { label: 'Péssimo', className: ASSESSMENT_COLORS.bad };
    if (value < range[1]) return { label: 'Fraco', className: ASSESSMENT_COLORS.weak };
    if (value < range[2]) return { label: 'Razoável', className: ASSESSMENT_COLORS.fair };
    if (value < range[3]) return { label: 'Bom', className: ASSESSMENT_COLORS.good };
    return { label: value >= range[3] * 1.3 ? 'Excelente' : 'Ótimo', className: ASSESSMENT_COLORS.great };
  }
  const upperLimit: Partial<Record<BazinMetricKey, number>> = {
    netDebtEbitda: 2.5, pe: 12, evEbitda: 8, priceBook: 2, priceFcf: 15,
  };
  const limit = upperLimit[metric.key];
  if (limit !== undefined) {
    if (metric.key === 'netDebtEbitda' && value <= 0) return { label: 'Caixa líquido', className: ASSESSMENT_COLORS.great };
    if (value <= 0) return { label: 'Não interpretável', className: ASSESSMENT_COLORS.neutral };
    return value <= limit
      ? { label: 'Dentro do critério', className: ASSESSMENT_COLORS.great }
      : { label: 'Acima do limite', className: ASSESSMENT_COLORS.weak };
  }
  if (metric.key === 'freeCashFlow') return value > 0
    ? { label: 'Positivo', className: ASSESSMENT_COLORS.great }
    : { label: 'Negativo', className: ASSESSMENT_COLORS.bad };
  if (metric.key === 'payout') return value > 0 && value <= 0.85
    ? { label: 'Dentro do critério', className: ASSESSMENT_COLORS.great }
    : { label: 'Fora do critério', className: ASSESSMENT_COLORS.weak };
  if (metric.key === 'bazinPrice' || metric.key === 'advancedBazinPrice' || metric.key === 'grahamPrice') return value >= analysis.dataset.price
    ? { label: 'Acima da cotação', className: ASSESSMENT_COLORS.great }
    : { label: 'Abaixo da cotação', className: ASSESSMENT_COLORS.weak };
  return { label: 'Informativo', className: ASSESSMENT_COLORS.neutral };
};

const FEATURED_INDICATORS: BazinMetricKey[] = ['pe', 'dividendYield', 'evEbitda', 'roe', 'priceBook', 'payout'];
const INDICATOR_ORDER = [...FEATURED_INDICATORS, ...METRIC_GROUPS.flatMap((group) => group.keys).filter((key) => !FEATURED_INDICATORS.includes(key))];

const AboutModal: React.FC<{ title: string; text: string; onClose: () => void }> = ({ title, text, onClose }) => {
  const titleId = React.useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab') {
        event.preventDefault();
        closeRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus();
    };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/75 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-w-md rounded-2xl border border-white/[0.12] bg-[#0d1b2c] p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2"><Info className="h-4 w-4 text-emerald-300" aria-hidden="true" /><h3 id={titleId} className="text-base font-extrabold text-slate-100">{title}</h3></div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Fechar sobre" className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"><X className="h-4 w-4" /></button>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-slate-300">{text}</p>
      </div>
    </div>,
    document.body,
  );
};

const IndicatorCards: React.FC<{ analysis: BazinAnalysis; onAbout: (title: string, text: string) => void }> = ({ analysis, onAbout }) => (
  <section aria-labelledby="indicator-cards-title">
    <div className="mb-4">
      <h3 id="indicator-cards-title" className="text-base font-extrabold text-slate-100">Indicadores da empresa</h3>
      <p className="mt-1 text-xs leading-relaxed text-slate-400">Abra um card para ver o significado, os dados usados e a fórmula. As faixas são referências do modelo e não substituem comparação com empresas do mesmo setor.</p>
    </div>
    <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
      {INDICATOR_ORDER.map((key) => {
        const metric = analysis.metrics[key];
        const explanation = getMetricExplanation(metric, analysis);
        const reference = getMetricReference(key, analysis);
        const assessment = getMetricAssessment(metric, analysis);
        return <details key={key} className="group min-w-0 rounded-xl border border-white/[0.09] bg-[#070c16]/65 transition-colors open:border-emerald-400/25 open:bg-[#102238]">
          <summary className="cursor-pointer list-none p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400/60 [&::-webkit-details-marker]:hidden">
            <span className="flex items-start justify-between gap-3"><span className="text-xs font-semibold text-slate-400">{METRIC_SHORT_LABELS[key]} <span className="text-slate-500">· {metric.label}</span></span><Info className="h-4 w-4 shrink-0 text-slate-500 transition-colors group-open:text-emerald-300" aria-hidden="true" /></span>
            <span className="mt-3 flex flex-wrap items-center justify-between gap-2"><strong className="font-mono text-xl font-black tabular-nums text-slate-100">{formatMetric(metric)}</strong><span className={`rounded-md px-2 py-1 text-[10px] font-extrabold ${assessment.className}`}>{assessment.label}</span></span>
            <span className="mt-2 block text-[10px] text-slate-500">Referência: {reference.value} · {reference.basis}</span>
          </summary>
          <div className="space-y-3 border-t border-white/[0.08] px-4 pb-4 pt-3 text-xs leading-relaxed">
            <div><h4 className="font-extrabold text-slate-300">O que significa</h4><p className="mt-1 text-slate-400">{explanation.description}</p></div>
            <div><h4 className="font-extrabold text-slate-300">Fórmula usada</h4><p className="mt-1 rounded-lg bg-black/20 p-2 font-mono text-[11px] text-cyan-200">{explanation.formulaNotation ?? explanation.formula}</p></div>
            {explanation.calculationData?.length ? <div><h4 className="font-extrabold text-slate-300">Valores da conta</h4><dl className="mt-1 space-y-1">{explanation.calculationData.map((item) => <div key={item.label} className="flex justify-between gap-3"><dt className="text-slate-500">{item.label}</dt><dd className="shrink-0 font-mono tabular-nums text-slate-200">{item.value}</dd></div>)}</dl>{explanation.calculationExpression && <p className="mt-2 break-words rounded-lg bg-emerald-400/[0.07] p-2 font-mono text-[11px] tabular-nums text-emerald-200">{explanation.calculationExpression}</p>}</div> : <p className="text-slate-500">{metric.value === null ? 'Dados insuficientes para calcular este indicador.' : 'A fonte não detalha todos os valores de origem desta conta.'}</p>}
            <p className="border-t border-white/[0.07] pt-3 text-slate-400">{explanation.interpretation}</p>
            {explanation.disclaimer && <button type="button" onClick={() => onAbout(`Sobre ${metric.label}`, explanation.disclaimer!)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-400 hover:bg-white/[0.06] hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"><Info className="h-3.5 w-3.5" aria-hidden="true" /> Sobre este indicador</button>}
          </div>
        </details>;
      })}
    </div>
  </section>
);

const FundamentalReport: React.FC<{ analysis: BazinAnalysis }> = ({ analysis }) => {
  const [tab, setTab] = useState<ReportTab>('valuation');
  const [about, setAbout] = useState<{ title: string; text: string } | null>(null);
  const { dataset, metrics } = analysis;
  const score = analysis.totalScore === null ? null : analysis.totalScore / 10;
  const annualDividends = [...dataset.periods].filter((period) => period.dividendsPerShare != null).sort((a, b) => a.year - b.year);
  const averageDps = annualDividends.length ? annualDividends.reduce((sum, period) => sum + (period.dividendsPerShare ?? 0), 0) / annualDividends.length : null;
  const upside = analysis.dcfScenarios.find((scenario) => scenario.id === 'base')?.fairPrice;
  const baseUpside = upside != null && dataset.price > 0 ? upside / dataset.price - 1 : null;

  return <>
    <section className="ig-surface p-5 sm:p-6" aria-label={`Resumo de ${dataset.ticker}`}>
      <div className="flex flex-col gap-5 md:flex-row md:items-start">
        <div className="flex items-center gap-4 md:shrink-0">
          <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-full border-[7px] border-emerald-500/50 bg-[#070c16]/65 text-center">
            <strong className="font-mono text-xl font-black tabular-nums text-white">{score === null ? '—' : scoreNumber.format(score)}</strong><span className="text-[10px] text-slate-500">/10</span>
          </div>
          <div className="md:hidden"><h3 className="font-mono text-xl font-black text-white">{dataset.ticker}</h3><p className="text-xs text-slate-400">{dataset.name}</p></div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="hidden items-baseline gap-2 md:flex"><h3 className="font-mono text-2xl font-black text-white">{dataset.ticker}</h3><span className="text-sm text-slate-400">{dataset.name}</span></div>
          <p className="mt-1 text-[11px] text-slate-500">{dataset.sector}{dataset.subsector ? ` · ${dataset.subsector}` : ''} · Exercício {dataset.periods[dataset.periods.length - 1]?.year ?? 'não disponível'}</p>
          <p className="mt-3 max-w-5xl text-sm leading-relaxed text-slate-300">{getAnalysisSummary(analysis)} A nota usa {percentage.format(analysis.dataCoverage)} dos critérios disponíveis. Cotação de {currency.format(dataset.price)} em {formatSourceDateTime(dataset.quoteAsOf ?? dataset.asOf)}.</p>
        </div>
      </div>
    </section>

    <section className="ig-surface overflow-hidden" aria-label="Relatório fundamentalista">
      <nav className="flex overflow-x-auto border-b border-white/[0.08]" aria-label="Seções da análise">
        {REPORT_TABS.map((item) => <button key={item.id} type="button" onClick={() => setTab(item.id)} aria-current={tab === item.id ? 'page' : undefined} className={`shrink-0 border-b-2 px-4 py-3.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${tab === item.id ? 'border-emerald-400 bg-emerald-400/[0.07] text-white' : 'border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'}`}>{item.label}</button>)}
      </nav>
      <div className="space-y-4 p-4 sm:p-6">
        {tab === 'valuation' && <>
          <div className="grid gap-4 lg:grid-cols-2"><ReportRows analysis={analysis} keys={['bazinPrice', 'advancedBazinPrice', 'grahamPrice', 'marginOfSafety']} /><ReportRows analysis={analysis} keys={['pe', 'priceBook', 'evEbitda', 'priceFcf']} /></div>
          <ReportScore label="Score de valuation" score={categoryScore(analysis, 'valuation')} />
          {baseUpside !== null && <ReportNote title="Cenário base pelo fluxo de caixa">Valor estimado em {currency.format(upside!)}; diferença de {percentage.format(baseUpside)} em relação à cotação. É uma estimativa sensível às premissas de crescimento e retorno.</ReportNote>}
          <ReportNote title="Leitura de valuation">{metrics.marginOfSafety.value == null ? 'Não há dados suficientes para comparar a cotação ao preço máximo conservador.' : metrics.marginOfSafety.value >= 0 ? 'A cotação está abaixo do preço máximo conservador calculado pelo método Bazin.' : 'A cotação está acima do preço máximo conservador calculado pelo método Bazin.'} Os múltiplos devem ser comparados com empresas do mesmo setor; a fonte atual não oferece essa comparação.</ReportNote>
        </>}
        {tab === 'buffett' && <>
          <div className="grid gap-4 lg:grid-cols-2"><ReportRows analysis={analysis} keys={['roe', 'roic', 'grahamPrice', 'grahamMarginOfSafety']} /><div className="rounded-xl border border-white/[0.07] bg-[#070c16]/65 p-4"><ReportScore label="Qualidade do negócio" score={categoryScore(analysis, 'quality')} /><p className="mt-4 text-xs leading-relaxed text-slate-400">Vantagem competitiva e qualidade da gestão dependem de dados qualitativos verificáveis e não entram na nota atual.</p></div></div>
          <ReportNote title="Critérios de qualidade">O modelo considera crescimento da receita e do lucro, margem operacional média, retorno sobre o patrimônio e estabilidade das margens. O ROIC é exibido como dado adicional e pode não se aplicar a instituições financeiras.</ReportNote>
        </>}
        {tab === 'barsi' && <>
          <ReportRows analysis={analysis} keys={['dividendYield', 'payout', 'dps', 'recurringDps', 'bazinPrice']} />
          <ReportScore label="Score de dividendos" score={categoryScore(analysis, 'dividends')} />
          <ReportNote title="Estratégia de dividendos">O Dividend Yield de referência do modelo é 6% ao ano. A pontuação também considera a frequência dos pagamentos nos últimos cinco anos e payout entre 0% e 85%, quando o período dos dados permite calculá-lo. Pagamentos recorrentes não são separados com segurança pela fonte atual.</ReportNote>
        </>}
        {tab === 'dividends' && <>
          <ReportRows analysis={analysis} keys={['dps', 'dividendYield', 'payout']} />
          {averageDps !== null ? <><p className="text-xs text-slate-400">DPA médio dos exercícios disponíveis: <strong className="font-mono text-slate-100">{currency.format(averageDps)}</strong></p><div className="rounded-xl border border-white/[0.07] bg-[#070c16]/65 p-4"><h4 className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Dividendos por ação · pagamentos verificados</h4><div className="mt-5 flex h-44 items-end gap-2 sm:gap-4">{annualDividends.map((period) => { const amount = period.dividendsPerShare ?? 0; const max = Math.max(...annualDividends.map((item) => item.dividendsPerShare ?? 0), 0.01); return <div key={period.year} className="flex h-full min-w-0 flex-1 flex-col justify-end text-center"><span className="mb-1 font-mono text-[10px] tabular-nums text-slate-400">{currency.format(amount)}</span><div className="min-h-1 rounded-t bg-emerald-500/75" style={{ height: `${Math.max(2, amount / max * 100)}%` }} /><span className="mt-1.5 font-mono text-[10px] text-slate-500">{period.year}</span></div>; })}</div></div></> : <ReportNote title="Histórico de dividendos">A fonte não retornou pagamentos anuais verificados suficientes para construir o gráfico.</ReportNote>}
          <ReportNote title="Como ler">O histórico usa o ano de pagamento dos proventos verificados. O Dividend Yield atual usa os últimos 12 meses e a cotação atual, portanto não deve ser comparado diretamente com um yield histórico calculado por outro preço.</ReportNote>
        </>}
        {tab === 'risks' && <>
          <span className="inline-flex rounded-full border border-amber-400/25 bg-amber-400/10 px-3 py-1 text-xs font-bold text-amber-200">{analysis.alerts.length ? `${analysis.alerts.length} alertas e limites` : 'Nenhum alerta calculado'}</span>
          <div className="grid gap-3">{analysis.alerts.map((alert) => <ReportNote key={alert} title="Alerta do modelo">{alert}</ReportNote>)}</div>
          <ReportNote title="Cobertura dos dados">{percentage.format(analysis.dataCoverage)} dos critérios estão disponíveis. Risco macroeconômico, regulatório e competitivo exigem fontes próprias e não são classificados automaticamente nesta análise.</ReportNote>
        </>}
        {tab === 'financial' && <>
          <p className="text-xs text-slate-500">Período de referência: exercício {dataset.periods[dataset.periods.length - 1]?.year ?? 'não disponível'}</p>
          <div className="grid gap-4 lg:grid-cols-2"><ReportRows analysis={analysis} keys={['revenueCagr', 'ebitdaMargin', 'netMargin', 'roe']} /><ReportRows analysis={analysis} keys={['currentRatio', 'netDebtEbitda', 'interestCoverage', 'freeCashFlow']} /></div>
          <FinancialEvolution analysis={analysis} />
        </>}
        {(tab === 'trade' || tab === 'media') && <ReportNote title={tab === 'trade' ? 'Análise de trade indisponível' : 'Cobertura de mídia indisponível'}>{tab === 'trade' ? 'A consulta atual não traz série de preços e volume suficiente para gerar sinais técnicos verificáveis.' : 'A consulta atual não traz notícias, consenso de analistas ou fontes de mídia verificadas para esta empresa.'}</ReportNote>}
        {tab === 'indicators' && <IndicatorCards analysis={analysis} onAbout={(title, text) => setAbout({ title, text })} />}
      </div>
    </section>
    <footer className="flex justify-center"><button type="button" onClick={() => setAbout({ title: 'Sobre a análise', text: 'Esta análise tem finalidade educacional e usa apenas os dados disponíveis nas fontes informadas. As notas e faixas são critérios do modelo; não representam recomendação de compra ou venda e não consideram o perfil, os objetivos ou a situação financeira individual do investidor.' })} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-white/[0.06] hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"><Info className="h-4 w-4" aria-hidden="true" /> Sobre a análise</button></footer>
    {about && <AboutModal title={about.title} text={about.text} onClose={() => setAbout(null)} />}
  </>;
};

export const FundamentalAnalysisTab: React.FC = () => {
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<EmpresaPesquisaFundamentalista[]>([]);
  const [selectedTicker, setSelectedTicker] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<BazinAnalysis | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const searchSequence = useRef(0);
  const analysisSequence = useRef(0);
  const skipNextSearch = useRef(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (skipNextSearch.current) {
      skipNextSearch.current = false;
      return undefined;
    }

    const term = query.trim();
    if (term.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return undefined;
    }

    const sequence = ++searchSequence.current;
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const results = await InvestirApi.pesquisarEmpresasFundamentalistas(term);
        if (sequence === searchSequence.current) setSearchResults(results);
      } catch (requestError) {
        if (sequence === searchSequence.current) {
          setSearchResults([]);
          setError(getRequestError(requestError));
        }
      } finally {
        if (sequence === searchSequence.current) setIsSearching(false);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [query]);

  const loadAnalysis = useCallback(async (ticker: string) => {
    const sequence = ++analysisSequence.current;
    setSelectedTicker(ticker);
    setIsAnalyzing(true);
    setError(null);
    try {
      const result = await InvestirApi.analisarEmpresa(ticker);
      if (sequence === analysisSequence.current) setAnalysis(result);
    } catch (requestError) {
      if (sequence === analysisSequence.current) {
        setAnalysis(null);
        setError(getRequestError(requestError));
      }
    } finally {
      if (sequence === analysisSequence.current) setIsAnalyzing(false);
    }
  }, []);

  const selectCompany = (company: EmpresaPesquisaFundamentalista) => {
    skipNextSearch.current = true;
    setQuery(company.ticker.toUpperCase());
    setSearchResults([]);
    setSelectedTicker(company.ticker);
    setAnalysis(null);
  };

  const clearSearch = () => {
    searchSequence.current += 1;
    analysisSequence.current += 1;
    skipNextSearch.current = false;
    setQuery('');
    setSearchResults([]);
    setSelectedTicker(null);
    setAnalysis(null);
    setIsSearching(false);
    setIsAnalyzing(false);
    setError(null);
    searchInputRef.current?.focus();
  };

  const submitAnalysis = () => {
    const ticker = selectedTicker ?? query.trim().toUpperCase();
    if (!/^[A-Z]{4}[0-9]{1,2}$/.test(ticker)) {
      setError('Selecione uma empresa da lista ou informe um ticker válido da B3.');
      return;
    }
    setSearchResults([]);
    void loadAnalysis(ticker);
  };

  return (
    <main className="ig-page fundamental-analysis-page lg:min-h-[calc(100dvh-6rem)]">
      <header className="ig-page-header">
        <div className="flex min-w-0 items-center gap-3">
          <div className="ig-icon-tile"><Scale className="h-5 w-5" /></div>
          <div>
            <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">Análise fundamentalista</h2>
            <p className="mt-1 text-sm text-slate-400">Demonstrativos anuais, preço, dividendos e critérios de qualidade em um relatório.</p>
          </div>
        </div>
        {analysis && <button type="button" className="ig-secondary-button" onClick={clearSearch}>Nova análise</button>}
      </header>

      {!analysis && <section className="space-y-4" aria-labelledby="new-analysis-title">
        <div className="px-1">
          <h3 id="new-analysis-title" className="text-xl font-extrabold text-white">Nova análise</h3>
          <p className="mt-1 text-sm text-slate-400">Informe um ticker da B3 e consulte o demonstrativo anual disponível.</p>
        </div>
        <div className="ig-surface relative z-40 p-5 sm:p-6">
          <label htmlFor="fundamental-company-search" className="block text-sm font-bold text-slate-100">Ticker da ação <span className="text-rose-400">*</span></label>
          <p className="mt-1 text-xs text-slate-500">Exemplos: PETR4, VALE3, ITUB4, BBAS3</p>
          <div className="relative mt-3 max-w-lg">
            <div className="flex items-center gap-2 rounded-xl bg-[#070c16]/65 px-3 transition-colors focus-within:bg-[#102238]">
              {isSearching ? <LoaderCircle className="h-4 w-4 animate-spin text-emerald-400" /> : <Search className="h-4 w-4 text-slate-500" />}
              <input
                ref={searchInputRef}
                id="fundamental-company-search"
                value={query}
                onChange={(event) => { setQuery(event.target.value.toUpperCase()); setSelectedTicker(null); setError(null); }}
                onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); submitAnalysis(); } }}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={searchResults.length > 0}
                aria-controls="fundamental-company-results"
                placeholder="Digite nome ou ticker"
                className="min-w-0 flex-1 appearance-none border-0 bg-transparent py-3 font-mono text-sm font-bold uppercase text-slate-100 shadow-none outline-none ring-0 focus:border-0 focus:shadow-none focus:outline-none focus:ring-0 placeholder:normal-case placeholder:font-sans placeholder:font-medium placeholder:text-slate-500"
              />
              {query && <button type="button" onClick={clearSearch} aria-label="Limpar pesquisa" className="rounded-md p-1 text-slate-500 hover:text-slate-200"><X className="h-4 w-4" /></button>}
            </div>
            {searchResults.length > 0 && <div id="fundamental-company-results" role="listbox" className="absolute inset-x-0 top-[calc(100%+0.4rem)] max-h-72 overflow-y-auto rounded-xl border border-white/[0.1] bg-[#0d1b2c] p-1.5 shadow-2xl">
              {searchResults.map((company) => <button key={company.ticker} type="button" role="option" aria-selected={selectedTicker === company.ticker} onClick={() => selectCompany(company)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-emerald-400/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/40">
                <span className="font-mono text-xs font-black text-emerald-300">{company.ticker}</span>
                <span className="truncate text-xs text-slate-300">{company.nome}</span>
              </button>)}
            </div>}
          </div>
        </div>
        <div className="ig-surface p-5 sm:p-6">
          <h4 className="text-sm font-bold text-slate-100">Demonstração (CVM/B3)</h4>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="rounded-lg border border-emerald-400/25 bg-emerald-400/15 px-4 py-2 text-xs font-bold text-emerald-200">DFP Anual</span>
            <span className="cursor-not-allowed rounded-lg border border-white/[0.05] bg-white/[0.025] px-4 py-2 text-xs font-bold text-slate-600" title="Consulta trimestral ainda não disponível">ITR Trimestral · indisponível</span>
          </div>
          <p className="mt-3 text-xs text-slate-500">O relatório usa o último exercício anual disponível na fonte.</p>
        </div>
        <button type="button" disabled={isAnalyzing} onClick={submitAnalysis} className="inline-flex items-center gap-2 self-start rounded-xl bg-emerald-500 px-5 py-3 text-sm font-extrabold text-[#071812] transition hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-60">
          {isAnalyzing && <LoaderCircle className="h-4 w-4 animate-spin" />}{isAnalyzing ? 'Analisando empresa…' : 'Gerar análise'}
        </button>
      </section>}

      {error && <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-400/20 bg-rose-400/[0.07] px-4 py-3 text-xs font-semibold leading-relaxed text-rose-200"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}

      {isAnalyzing && <section className="ig-surface flex items-start gap-4 border-emerald-400/20 p-5" role="status">
        <LoaderCircle className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-emerald-400" />
        <div><strong className="text-sm text-slate-100">Consultando mercado e demonstrativos…</strong><p className="mt-1 text-xs text-slate-400">Buscando cotação, demonstrações anuais e proventos verificados para calcular o relatório.</p></div>
      </section>}

      {!isAnalyzing && analysis && <FundamentalReport key={analysis.dataset.ticker} analysis={analysis} />}
    </main>
  );
};
