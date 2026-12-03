import {
  BazinAnalysis,
  BazinComparison,
  BazinDataset,
  BazinDcfScenario,
  BazinFinancialPeriod,
  BazinMetric,
  BazinMetricKey,
  BazinScoreCategory,
} from './types';

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const safeDivide = (numerator: number | null | undefined, denominator: number | null | undefined) =>
  isNumber(numerator) && isNumber(denominator) && denominator !== 0 ? numerator / denominator : null;

const average = (values: Array<number | null>) => {
  const valid = values.filter(isNumber);
  return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null;
};

const median = (values: Array<number | null>) => {
  const valid = values.filter(isNumber).sort((a, b) => a - b);
  if (!valid.length) return null;
  const middle = Math.floor(valid.length / 2);
  return valid.length % 2 ? valid[middle] : (valid[middle - 1] + valid[middle]) / 2;
};

const cagr = (first: number | null | undefined, last: number | null | undefined, years: number) =>
  isNumber(first) && isNumber(last) && first > 0 && last > 0 && years > 0
    ? Math.pow(last / first, 1 / years) - 1
    : null;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const metric = (
  key: BazinMetricKey,
  label: string,
  value: number | null,
  format: BazinMetric['format'],
  formula: string,
): BazinMetric => ({ key, label, value: isNumber(value) ? value : null, format, formula });

const getDps = (period: BazinFinancialPeriod, recurringOnly = false) => {
  if (!isNumber(period.dilutedShares) || period.dilutedShares <= 0) return null;
  if (!isNumber(period.dividendsRecurring)) return null;
  const dividends = recurringOnly
    ? period.dividendsRecurring
    : period.dividendsRecurring + (period.dividendsExtraordinary ?? 0);
  return dividends / period.dilutedShares;
};

function calculateDcf(
  dataset: BazinDataset,
  latest: BazinFinancialPeriod,
  fcff: number | null,
  fcfGrowth: number | null,
): BazinDcfScenario[] {
  const baseWacc = dataset.assumptions?.wacc ?? 0.1;
  const perpetualGrowth = dataset.assumptions?.perpetualGrowth ?? 0.03;
  const years = dataset.assumptions?.projectionYears ?? 5;
  const baseGrowth = clamp(fcfGrowth ?? 0.03, -0.02, 0.08);
  const scenarioInputs = [
    { id: 'pessimistic' as const, label: 'Pessimista', growth: baseGrowth - 0.02, wacc: baseWacc + 0.02 },
    { id: 'base' as const, label: 'Base', growth: baseGrowth, wacc: baseWacc },
    { id: 'optimistic' as const, label: 'Otimista', growth: baseGrowth + 0.02, wacc: Math.max(baseWacc - 0.01, 0.06) },
  ];

  return scenarioInputs.map((scenario) => {
    let fairPrice: number | null = null;
    if (
      isNumber(fcff) && fcff > 0 && isNumber(latest.dilutedShares) && latest.dilutedShares > 0 &&
      scenario.wacc > perpetualGrowth
    ) {
      let presentValue = 0;
      let projectedFcff = fcff;
      for (let year = 1; year <= years; year += 1) {
        projectedFcff *= 1 + scenario.growth;
        presentValue += projectedFcff / Math.pow(1 + scenario.wacc, year);
      }
      const terminalValue = projectedFcff * (1 + perpetualGrowth) / (scenario.wacc - perpetualGrowth);
      const enterpriseValue = presentValue + terminalValue / Math.pow(1 + scenario.wacc, years);
      const netDebt = (latest.grossDebt ?? 0) - (latest.cash ?? 0);
      fairPrice = (enterpriseValue - netDebt) / latest.dilutedShares;
      if (!isNumber(fairPrice) || fairPrice <= 0) fairPrice = null;
    }
    return { ...scenario, perpetualGrowth, fairPrice };
  });
}

type Rule = { available: boolean; passed: boolean; points: number };

const category = (
  id: BazinScoreCategory['id'],
  label: string,
  weight: number,
  rules: Rule[],
): BazinScoreCategory => {
  const availableRules = rules.filter((rule) => rule.available);
  const availableWeight = availableRules.reduce((sum, rule) => sum + rule.points, 0);
  const earned = availableRules.filter((rule) => rule.passed).reduce((sum, rule) => sum + rule.points, 0);
  return {
    id,
    label,
    weight,
    availableWeight,
    score: availableWeight ? (earned / availableWeight) * weight : null,
  };
};

export function analyzeBazin(dataset: BazinDataset): BazinAnalysis {
  const periods = [...dataset.periods].sort((a, b) => a.year - b.year);
  const latest = periods[periods.length - 1] ?? { year: new Date().getFullYear() };
  const first = periods[0] ?? latest;
  const years = Math.max(0, latest.year - first.year);
  const isFinancialSector = /banco|bancário|financeir|segur|previdência|crédito/i.test(`${dataset.sector} ${dataset.subsector ?? ''}`);
  const taxRate = isNumber(latest.effectiveTaxRate) ? latest.effectiveTaxRate : 0.25;
  const revenueCagr = cagr(first.revenue, latest.revenue, years);
  const netIncomeCagr = cagr(first.netIncome, latest.netIncome, years);
  const ebitdaMargin = safeDivide(latest.ebitda, latest.revenue);
  const netMargin = safeDivide(latest.netIncome, latest.revenue);
  const eps = safeDivide(latest.netIncome, latest.dilutedShares);
  const roe = safeDivide(latest.netIncome, latest.equity);
  const investedCapital = isNumber(latest.grossDebt) && isNumber(latest.equity)
    ? latest.grossDebt + latest.equity - (latest.cash ?? 0)
    : null;
  const roic = isFinancialSector ? null : safeDivide(isNumber(latest.ebit) ? latest.ebit * (1 - taxRate) : null, investedCapital);
  const currentRatio = isFinancialSector ? null : safeDivide(latest.currentAssets, latest.currentLiabilities);
  const netDebt = isNumber(latest.grossDebt) ? latest.grossDebt - (latest.cash ?? 0) : null;
  const netDebtEbitda = isFinancialSector ? null : safeDivide(netDebt, latest.ebitda);
  const interestCoverage = isFinancialSector ? null : safeDivide(latest.ebit, latest.interestExpense);
  const freeCashFlow = isNumber(latest.operatingCashFlow) && isNumber(latest.capex)
    ? latest.operatingCashFlow - latest.capex
    : null;
  const fcff = !isFinancialSector && isNumber(latest.ebit) && isNumber(latest.capex)
    ? latest.ebit * (1 - taxRate) + (latest.depreciationAmortization ?? 0) - latest.capex - (latest.workingCapitalChange ?? 0)
    : null;
  const marketCap = isNumber(latest.dilutedShares) ? dataset.price * latest.dilutedShares : null;
  const enterpriseValue = isNumber(marketCap) && isNumber(netDebt) ? marketCap + netDebt : null;
  const pe = safeDivide(dataset.price, eps);
  const evEbitda = isFinancialSector ? null : safeDivide(enterpriseValue, latest.ebitda);
  const priceBook = safeDivide(marketCap, latest.equity);
  const priceFcf = safeDivide(marketCap, freeCashFlow);
  const dps = getDps(latest);
  const recurringDps = getDps(latest, true);
  const dividendYield = safeDivide(dps, dataset.price);
  const payout = safeDivide(
    isNumber(latest.dividendsRecurring)
      ? latest.dividendsRecurring + (latest.dividendsExtraordinary ?? 0)
      : null,
    latest.netIncome,
  );
  const targetDividendYield = dataset.assumptions?.targetDividendYield ?? 0.06;
  const bazinPrice = safeDivide(dps, targetDividendYield);
  const recurringDpsMedian = median(periods.slice(-5).map((period) => getDps(period, true)));
  const conservativeDps = isNumber(recurringDps) && isNumber(recurringDpsMedian)
    ? Math.min(recurringDps, recurringDpsMedian)
    : null;
  const advancedBazinPrice = safeDivide(conservativeDps, targetDividendYield);
  const marginOfSafety = isNumber(advancedBazinPrice) && dataset.price > 0
    ? advancedBazinPrice / dataset.price - 1
    : null;
  const bookValuePerShare = safeDivide(latest.equity, latest.dilutedShares);
  const grahamPrice = isNumber(eps) && eps > 0 && isNumber(bookValuePerShare) && bookValuePerShare > 0
    ? Math.sqrt(22.5 * eps * bookValuePerShare)
    : null;
  const grahamMarginOfSafety = isNumber(grahamPrice) && dataset.price > 0
    ? grahamPrice / dataset.price - 1
    : null;

  const metrics: Record<BazinMetricKey, BazinMetric> = {
    revenueCagr: metric('revenueCagr', 'Crescimento médio da receita', revenueCagr, 'percent', 'Crescimento médio por ano entre a receita inicial e a final'),
    netIncomeCagr: metric('netIncomeCagr', 'Crescimento médio do lucro', netIncomeCagr, 'percent', 'Crescimento médio por ano entre o lucro inicial e o final'),
    ebitdaMargin: metric('ebitdaMargin', 'Margem da operação', ebitdaMargin, 'percent', 'Resultado da operação, antes de juros, impostos e ajustes contábeis, dividido pelo total vendido'),
    netMargin: metric('netMargin', 'Margem líquida', netMargin, 'percent', 'Lucro final dividido pelo total vendido'),
    eps: metric('eps', 'Lucro por ação', eps, 'currency', 'Lucro líquido dividido pela quantidade de ações'),
    roe: metric('roe', 'Retorno sobre o dinheiro dos acionistas', roe, 'percent', 'Lucro final dividido pelo dinheiro que pertence aos acionistas'),
    roic: metric('roic', 'Retorno sobre todo o dinheiro investido', roic, 'percent', 'Resultado da operação após impostos dividido por todo o dinheiro investido no negócio'),
    currentRatio: metric('currentRatio', 'Capacidade de pagar contas de curto prazo', currentRatio, 'multiple', 'Recursos de curto prazo divididos pelas contas de curto prazo'),
    netDebtEbitda: metric('netDebtEbitda', 'Peso da dívida sobre a operação', netDebtEbitda, 'multiple', 'Dívida total, menos o dinheiro disponível em caixa, dividida pelo resultado anual da operação'),
    interestCoverage: metric('interestCoverage', 'Capacidade de pagar os juros', interestCoverage, 'multiple', 'Lucro da operação dividido pelas despesas com juros'),
    freeCashFlow: metric('freeCashFlow', 'Dinheiro que sobrou no caixa', freeCashFlow, 'currency', 'Dinheiro gerado pela operação menos os investimentos feitos pela empresa'),
    fcff: metric('fcff', 'Dinheiro disponível para financiar a empresa', fcff, 'currency', 'Resultado da operação após impostos, com os ajustes contábeis, menos os investimentos e o dinheiro necessário para o dia a dia'),
    pe: metric('pe', 'Preço em relação ao lucro', pe, 'multiple', 'Preço da ação dividido pelo lucro de cada ação'),
    evEbitda: metric('evEbitda', 'Valor total da empresa em relação à operação', evEbitda, 'multiple', 'Valor total da empresa, incluindo as dívidas, dividido pelo resultado anual da operação'),
    priceBook: metric('priceBook', 'Preço em relação ao patrimônio', priceBook, 'multiple', 'Valor de mercado dividido pelo patrimônio dos acionistas'),
    priceFcf: metric('priceFcf', 'Preço em relação ao dinheiro gerado', priceFcf, 'multiple', 'Valor de mercado dividido pelo dinheiro que sobrou no caixa'),
    dps: metric('dps', 'Dividendo total por ação', dps, 'currency', 'Dividendos totais divididos pela quantidade de ações'),
    recurringDps: metric('recurringDps', 'Dividendo recorrente por ação', recurringDps, 'currency', 'Dividendos que se repetem divididos pela quantidade de ações'),
    dividendYield: metric('dividendYield', 'Rendimento com dividendos', dividendYield, 'percent', 'Dividendos recebidos por ação divididos pelo preço atual da ação, multiplicados por 100'),
    payout: metric('payout', 'Parte do lucro distribuída', payout, 'percent', 'Dividendos distribuídos divididos pelo lucro líquido'),
    bazinPrice: metric('bazinPrice', 'Preço máximo pelo método Bazin', bazinPrice, 'currency', 'Dividendo total por ação dividido pelo rendimento mínimo desejado'),
    advancedBazinPrice: metric('advancedBazinPrice', 'Preço máximo conservador', advancedBazinPrice, 'currency', 'Menor dividendo recorrente por ação, entre o atual e a média central dos últimos anos, dividido pelo rendimento mínimo desejado'),
    grahamPrice: metric('grahamPrice', 'Valor estimado pelo método Graham', grahamPrice, 'currency', 'Raiz quadrada de 22,5 vezes o lucro por ação vezes o patrimônio por ação'),
    grahamMarginOfSafety: metric('grahamMarginOfSafety', 'Diferença para o valor de Graham', grahamMarginOfSafety, 'percent', 'Valor calculado pelo método Graham dividido pelo preço atual, menos 1'),
    marginOfSafety: metric('marginOfSafety', 'Diferença para o preço máximo conservador', marginOfSafety, 'percent', 'Preço máximo conservador dividido pelo preço atual, menos 1'),
  };

  const margins = periods.map((period) => safeDivide(period.ebitda, period.revenue));
  const avgMargin = average(margins);
  const marginRange = margins.filter(isNumber);
  const stableMargin = marginRange.length >= 3 && Math.max(...marginRange) - Math.min(...marginRange) <= 0.08;
  const paymentYears = periods.filter((period) =>
    isNumber(period.dividendsRecurring) && period.dividendsRecurring + (period.dividendsExtraordinary ?? 0) > 0,
  ).length;
  const rules = (entries: Array<[number | null, (value: number) => boolean, number]>): Rule[] =>
    entries.map(([value, predicate, points]) => ({ available: isNumber(value), passed: isNumber(value) && predicate(value), points }));

  const categories: BazinScoreCategory[] = [
    category('quality', 'Qualidade', 25, [
      ...rules([
        [revenueCagr, (value) => value >= 0.05, 5],
        [netIncomeCagr, (value) => value >= 0.05, 5],
        [avgMargin, (value) => value >= 0.2, 5],
        [roe, (value) => value >= 0.15, 5],
      ]),
      { available: marginRange.length >= 3, passed: stableMargin, points: 5 },
    ]),
    category('health', 'Saúde financeira', 20, rules([
      [currentRatio, (value) => value >= 1.2, 5],
      [netDebtEbitda, (value) => value <= 2.5, 5],
      [interestCoverage, (value) => value >= 3, 5],
      [freeCashFlow, (value) => value > 0, 5],
    ])),
    category('dividends', 'Dividendos', 20, [
      { available: periods.length >= 3, passed: paymentYears === periods.length, points: 5 },
      { available: periods.length >= 5, passed: paymentYears >= 5, points: 5 },
      ...rules([
        [dividendYield, (value) => value >= targetDividendYield, 5],
        [payout, (value) => value > 0 && value <= 0.85, 5],
      ]),
    ]),
    category('valuation', 'Avaliação', 25, rules([
      [pe, (value) => value > 0 && value <= 12, 5],
      [evEbitda, (value) => value > 0 && value <= 8, 5],
      [priceBook, (value) => value > 0 && value <= 2, 5],
      [priceFcf, (value) => value > 0 && value <= 15, 5],
      [advancedBazinPrice, (value) => dataset.price <= value, 5],
    ])),
    category('governance', 'Governança & risco', 10, [
      {
        available: isNumber(dataset.qualitative?.governanceScore) && isNumber(dataset.qualitative?.riskScore),
        passed: false,
        points: 10,
      },
    ]),
  ];

  const governanceCategory = categories.find((item) => item.id === 'governance');
  if (governanceCategory && isNumber(dataset.qualitative?.governanceScore) && isNumber(dataset.qualitative?.riskScore)) {
    governanceCategory.score = clamp(
      dataset.qualitative.governanceScore * 0.6 + dataset.qualitative.riskScore * 0.4,
      0,
      10,
    );
  }

  const totalAvailableWeight = categories.reduce((sum, item) => sum + item.availableWeight, 0);
  const dataCoverage = totalAvailableWeight / 100;
  const earnedScore = categories.reduce((sum, item) => sum + (item.score ?? 0), 0);
  const totalScore = dataCoverage >= 0.6 ? earnedScore : null;
  const fcfHistory = periods.map((period) =>
    isNumber(period.operatingCashFlow) && isNumber(period.capex) ? period.operatingCashFlow - period.capex : null,
  );
  const fcfGrowth = cagr(fcfHistory[0], fcfHistory[fcfHistory.length - 1], years);

  const alerts: string[] = [];
  if (isFinancialSector) alerts.push('Esta empresa é do setor financeiro. Por isso, dívida industrial, retorno sobre todo o dinheiro investido, valor da operação e projeção de caixa não entram na nota.');
  if (isNumber(netDebtEbitda) && netDebtEbitda > 3) alerts.push('A dívida líquida supera três anos do resultado atual da operação.');
  if (isNumber(interestCoverage) && interestCoverage < 2) alerts.push('O resultado da operação é menor que duas vezes o valor gasto com juros.');
  if (isNumber(freeCashFlow) && freeCashFlow < 0) alerts.push('A empresa gastou mais dinheiro do que gerou no último período informado.');
  if (isNumber(payout) && payout > 1) alerts.push('A empresa distribuiu mais dividendos do que o lucro do período. Verifique se houve um pagamento excepcional.');
  if (dataCoverage < 0.6) alerts.push('Faltam informações para calcular uma nota geral confiável.');
  if (!alerts.length) alerts.push('Nenhum sinal crítico foi encontrado nos números informados.');

  return {
    dataset,
    metrics,
    categories,
    totalScore,
    dataCoverage,
    alerts,
    dcfScenarios: calculateDcf(dataset, latest, fcff, fcfGrowth),
  };
}

export function compareBazin(primary: BazinAnalysis, peer: BazinAnalysis | null): BazinComparison {
  if (!peer) return { winnerTicker: null, confidence: 'insufficient', reason: 'Selecione uma empresa comparável.' };
  if (primary.dataset.sector.trim().toLowerCase() !== peer.dataset.sector.trim().toLowerCase()) {
    return { winnerTicker: null, confidence: 'insufficient', reason: 'A comparação exige empresas do mesmo setor.' };
  }
  if (!isNumber(primary.totalScore) || !isNumber(peer.totalScore)) {
    return { winnerTicker: null, confidence: 'insufficient', reason: 'Ainda não há dados suficientes para indicar qual empresa teve o melhor resultado.' };
  }
  const difference = primary.totalScore - peer.totalScore;
  if (Math.abs(difference) < 1) {
    return { winnerTicker: null, confidence: 'medium', reason: 'As empresas ficaram tecnicamente empatadas nos critérios disponíveis.' };
  }
  const winner = difference > 0 ? primary : peer;
  const coverage = Math.min(primary.dataCoverage, peer.dataCoverage);
  return {
    winnerTicker: winner.dataset.ticker,
    confidence: coverage >= 0.85 ? 'high' : 'medium',
    reason: `${winner.dataset.ticker} teve o melhor resultado no conjunto de critérios analisados. Isso não é uma recomendação de investimento.`,
  };
}
