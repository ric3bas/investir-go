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
    notation: 'Preço-teto conservador = Menor DPA recorrente ÷ DY mínimo',
    terms: [
      { term: 'DPA recorrente', meaning: 'dividendos habituais pagos por ação' },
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
      case 'ebitdaMargin':
        if (isFiniteNumber(ultimoPeriodo.ebitda) && isFiniteNumber(ultimoPeriodo.revenue)) {
          setCalculation([
            { label: `EBITDA em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.ebitda) },
            { label: `Receita em ${ano}`, value: formatFinancialAmount(ultimoPeriodo.revenue) },
            { label: 'Margem da operação calculada', value: percentage.format(metric.value) },
          ], `${formatFinancialAmount(ultimoPeriodo.ebitda)} ÷ ${formatFinancialAmount(ultimoPeriodo.revenue)} × 100 = ${percentage.format(metric.value)}`);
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
        const valorMercado = isFiniteNumber(ultimoPeriodo.dilutedShares) ? precoAtual * ultimoPeriodo.dilutedShares : null;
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
      case 'advancedBazinPrice': {
        const dividendYieldMinimo = analysis.dataset.assumptions?.targetDividendYield ?? 0.06;
        const dpaConservador = metric.value * dividendYieldMinimo;
        setCalculation([
          { label: 'DPA recorrente conservador', value: currency.format(dpaConservador) },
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
      <p className="mt-1 text-[11px] text-slate-500">{description}</p>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] border-collapse text-left text-xs">
        <thead className="bg-white/[0.025] text-[10px] uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-4 py-2.5">Indicador</th>
            <th className="px-3 py-2.5">Nome completo</th>
            <th className="px-3 py-2.5 text-right">Resultado</th>
            <th className="px-3 py-2.5">Período</th>
            <th className="px-3 py-2.5">Situação</th>
            <th className="px-4 py-2.5 text-center">Detalhes</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.055]">
          {metricKeys.map((key) => {
            const metric = analysis.metrics[key];
            const band = getMetricBand(metric);
            return (
              <tr key={key} className="transition hover:bg-white/[0.025]">
                <td className="px-4 py-3"><span className="rounded-md border border-white/[0.07] bg-white/[0.035] px-2 py-1 font-mono text-[10px] font-black text-cyan-300">{METRIC_SHORT_LABELS[key]}</span></td>
                <td className="px-3 py-3 font-semibold text-slate-300">{metric.label}</td>
                <td className="px-3 py-3 text-right font-mono font-black tabular-nums text-slate-100">{formatMetric(metric)}</td>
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
    setQuery(`${company.ticker} · ${company.nome}`);
    setSearchResults([]);
    void loadAnalysis(company.ticker);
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

  const primaryAnalysis = analysis;
  const primaryDataset = primaryAnalysis?.dataset;

  return (
    <div className="ig-page fundamental-analysis-page lg:min-h-[calc(100dvh-6rem)]">
      <header className="ig-page-header">
        <div className="flex min-w-0 items-center gap-3">
          <div className="ig-icon-tile"><Scale className="h-5 w-5" /></div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">Raio-X <span className="text-emerald-400">da Empresa</span></h2>
              <span className="rounded-full border border-emerald-400/20 bg-emerald-400/[0.08] px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.12em] text-emerald-300">consulta sob demanda</span>
            </div>
            <p className="mt-1 max-w-3xl text-sm font-medium leading-relaxed text-slate-400">Pesquise uma empresa da B3. O backend consulta a cotação, os demonstrativos oficiais e os proventos antes de calcular a análise.</p>
          </div>
        </div>
        {selectedTicker && (
          <button type="button" className="ig-secondary-button" disabled={isAnalyzing} onClick={() => void loadAnalysis(selectedTicker)}>
            <RefreshCw className={`h-3.5 w-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} /> Consultar novamente
          </button>
        )}
      </header>

      <section className="relative z-40" aria-label="Pesquisar empresa">
        <div className="block">
          <label className="sr-only" htmlFor="fundamental-company-search">Pesquisar empresa por nome ou ticker</label>
          <span className="ig-command-bar flex min-h-14 items-center gap-3 px-3">
            {isSearching ? <LoaderCircle className="h-5 w-5 shrink-0 animate-spin text-cyan-300" /> : <Search className="h-5 w-5 shrink-0 text-emerald-400" />}
            <input
              ref={searchInputRef}
              id="fundamental-company-search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setError(null);
              }}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={searchResults.length > 0}
              aria-controls="fundamental-company-results"
              placeholder="Digite o nome ou ticker da empresa, por exemplo: Petrobras ou PETR4"
              className="min-w-0 flex-1 bg-transparent py-3 text-sm font-bold text-slate-100 outline-none focus-visible:outline-none placeholder:font-medium placeholder:text-slate-500"
            />
            {query && (
              <button
                type="button"
                onClick={clearSearch}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition duration-200 ease-out hover:bg-white/[0.06] hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/40"
                aria-label="Limpar pesquisa e análise"
                title="Limpar pesquisa e análise"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <span className="hidden shrink-0 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-1.5 text-[10px] font-bold text-slate-500 sm:block">B3 · ações e units</span>
          </span>
        </div>
        {searchResults.length > 0 && (
          <div id="fundamental-company-results" role="listbox" className="absolute inset-x-0 top-[calc(100%+0.35rem)] max-h-80 overflow-y-auto rounded-2xl border border-[var(--border-ui)] bg-[var(--surface-primary)] p-1.5 shadow-2xl">
            {searchResults.map((company) => (
              <button
                key={company.ticker}
                type="button"
                role="option"
                aria-selected={selectedTicker === company.ticker}
                onClick={() => selectCompany(company)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-emerald-400/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/40"
              >
                <span className="flex h-9 w-14 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-black/15 font-mono text-xs font-black text-emerald-300">{company.ticker}</span>
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-sm text-slate-100">{company.nome}</strong>
                  <span className="mt-0.5 block truncate text-[11px] font-medium text-slate-500">{company.setor || 'Setor não informado'}{company.subsetor ? ` · ${company.subsetor}` : ''}</span>
                </span>
                {company.preco != null && (
                  <span className="shrink-0 text-right font-mono text-xs font-bold tabular-nums text-slate-300">
                    {currency.format(company.preco)}
                    <small className={`mt-0.5 block ${Number(company.variacaoPercentual) >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{Number(company.variacaoPercentual || 0).toFixed(2).replace('.', ',')}%</small>
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </section>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-400/20 bg-rose-400/[0.07] px-3 py-2.5 text-xs font-semibold leading-relaxed text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {isAnalyzing && (
        <div className="ig-surface flex min-h-64 flex-col items-center justify-center gap-3 p-8 text-center">
          <LoaderCircle className="h-8 w-8 animate-spin text-emerald-400" />
          <div>
            <strong className="text-sm text-slate-100">Consultando mercado e demonstrativos</strong>
            <p className="mt-1 text-xs text-slate-500">A análise será calculada no backend assim que todas as fontes responderem.</p>
          </div>
        </div>
      )}

      {!isAnalyzing && !primaryAnalysis && !error && (
        <div className="ig-surface flex min-h-64 flex-col items-center justify-center gap-3 border-dashed p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/15 bg-emerald-400/[0.06] text-emerald-300"><Database className="h-5 w-5" /></div>
          <div>
            <strong className="text-sm text-slate-200">Pesquise uma empresa para começar</strong>
            <p className="mt-1 max-w-lg text-xs leading-relaxed text-slate-500">Nenhum dado demonstrativo ou cadastral é usado como análise. Cada seleção inicia uma nova consulta no backend.</p>
          </div>
        </div>
      )}

      {!isAnalyzing && primaryAnalysis && primaryDataset && (
        <>
          <AnalysisOverview analysis={primaryAnalysis} />
          <FinancialEvolution analysis={primaryAnalysis} />

          <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/15 bg-amber-400/[0.055] px-3.5 py-2.5 text-xs leading-relaxed text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span><strong>Comparação setorial:</strong> não disponível na fonte atual. As situações abaixo usam somente as regras internas do modelo e não substituem a comparação com empresas equivalentes.</span>
          </div>

          {METRIC_GROUPS.map((group) => (
            <MetricTableGroup
              key={group.id}
              analysis={primaryAnalysis}
              title={group.title}
              description={group.description}
              metricKeys={group.keys}
            />
          ))}

          {primaryAnalysis.dcfScenarios.some((scenario) => scenario.fairPrice !== null) && (
            <section className="ig-surface min-w-0 p-4" aria-labelledby="dcf-title">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 id="dcf-title" className="flex items-center gap-2 text-sm font-extrabold text-slate-200"><TrendingUp className="h-4 w-4 text-emerald-300" /> Valor estimado pelo caixa futuro</h3>
                <IndicatorTooltip explanation={DCF_EXPLANATION} ariaLabel="Entender o valor estimado pelo caixa futuro" buttonClassName="h-7 w-7 rounded-lg border border-white/[0.07] text-slate-400 hover:text-emerald-300" />
              </div>
              <div className="grid gap-2 md:grid-cols-3">
                {primaryAnalysis.dcfScenarios.filter((scenario) => scenario.fairPrice !== null).map((scenario) => (
                  <div key={scenario.id} className="rounded-xl border border-white/[0.06] bg-[#070c16]/65 px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2"><strong className="text-xs text-slate-300">{scenario.label}</strong><span className="font-mono text-sm font-black tabular-nums text-slate-100">{currency.format(scenario.fairPrice!)}</span></div>
                    <p className="mt-1 text-[10px] text-slate-500">Crescimento {percentage.format(scenario.growth)} · retorno mínimo {percentage.format(scenario.wacc)}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="grid gap-3 xl:grid-cols-[1.2fr_0.8fr]" aria-label="Limites e método da análise">
            <article className="ig-surface min-w-0 p-4">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-200"><AlertTriangle className="h-4 w-4 text-amber-300" /> Riscos, alertas e limites</h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {primaryAnalysis.alerts.slice(0, 5).map((alert) => (
                  <div key={alert} className="flex items-start gap-2.5 rounded-xl border border-white/[0.06] bg-[#070c16]/65 px-3 py-2.5 text-xs font-medium leading-relaxed text-slate-400">
                    <i className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                    <span>{alert}</span>
                  </div>
                ))}
              </div>
            </article>

            <article className="ig-surface min-w-0 p-4">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-200"><BookOpenCheck className="h-4 w-4 text-emerald-300" /> Como chegamos à conclusão</h3>
              <p className="mt-3 text-xs font-medium leading-relaxed text-slate-400">A pontuação considera crescimento e consistência, rentabilidade, caixa, dívida, juros, dividendos e múltiplos de preço. Os métodos Bazin e Graham entram como referências de valuation; itens sem período ou fonte compatível ficam como “Não disponível”.</p>
              <p className="mt-2 text-xs font-medium leading-relaxed text-slate-500">Sentimento de mercado, comparação com pares e governança não entram na conclusão enquanto a API não fornecer dados verificáveis para esses grupos.</p>
            </article>
          </section>

          <section className="ig-surface min-w-0 p-4" aria-labelledby="analysis-sources-title">
            <div className="mb-3">
              <h3 id="analysis-sources-title" className="flex items-center gap-2 text-sm font-extrabold text-slate-200"><Database className="h-4 w-4 text-cyan-300" /> Fontes e atualização</h3>
              <p className="mt-1 text-[11px] text-slate-500">Origem, data de referência e momento da consulta de cada grupo de dados.</p>
            </div>
            {(primaryAnalysis.sources ?? []).length > 0 ? (
              <div className="grid gap-2 md:grid-cols-3">
                {(primaryAnalysis.sources ?? []).map((source) => (
                  <a key={source.name} href={source.url} target="_blank" rel="noreferrer" className="group rounded-xl border border-white/[0.06] bg-white/[0.025] p-3 transition hover:border-cyan-400/25 hover:bg-cyan-400/[0.045]">
                    <span className="flex items-start justify-between gap-2 text-xs font-extrabold text-slate-300">{source.name}<ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-600 transition group-hover:text-cyan-300" /></span>
                    <span className="mt-1.5 block text-[11px] leading-relaxed text-slate-500">{source.description}</span>
                    <span className="mt-2 block font-mono text-[10px] tabular-nums text-cyan-300">Referência: {formatSourceDateTime(source.referenceAt)} · consulta: {formatSourceDateTime(source.consultedAt)}</span>
                  </a>
                ))}
              </div>
            ) : <p className="text-xs text-slate-500">Não disponível.</p>}
          </section>

          <footer className="mt-auto rounded-2xl border border-white/[0.065] bg-[#080d17]/75 px-4 py-3.5 text-center text-xs font-medium leading-relaxed text-slate-500">
            Esta análise avalia a empresa e o preço do ativo, mas não considera o perfil, os objetivos e a situação financeira individual do investidor.
          </footer>
        </>
      )}
    </div>
  );
};
