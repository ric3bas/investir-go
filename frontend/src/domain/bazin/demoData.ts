import { Ativo } from '../../types';
import { BazinDataset, BazinFinancialPeriod } from './types';

const makePeriod = (
  year: number,
  values: Omit<BazinFinancialPeriod, 'year'>,
): BazinFinancialPeriod => ({ year, ...values });

export const BAZIN_DEMO_DATASETS: BazinDataset[] = [
  {
    ticker: 'DEMO3',
    name: 'Aurora Transmissão (cenário)',
    sector: 'Energia Elétrica',
    subsector: 'Transmissão',
    price: 28.4,
    asOf: '2025-12-31',
    source: 'Exemplo InvestirGo — valores fictícios',
    dataKind: 'demonstration',
    assumptions: { targetDividendYield: 0.06, wacc: 0.1, perpetualGrowth: 0.03, projectionYears: 5 },
    qualitative: {
      governanceScore: 8.5,
      riskScore: 8,
      notes: ['Conselho independente no cenário informado.', 'Receita regulada e contratos de longo prazo.'],
    },
    periods: [
      makePeriod(2021, { revenue: 2800, grossProfit: 1580, ebitda: 1450, ebit: 1300, netIncome: 790, equity: 6000, currentAssets: 1750, currentLiabilities: 1050, grossDebt: 4500, cash: 650, interestExpense: 410, operatingCashFlow: 1570, capex: 510, workingCapitalChange: 45, depreciationAmortization: 150, dilutedShares: 500, dividendsRecurring: 600, dividendsExtraordinary: 0, effectiveTaxRate: 0.24 }),
      makePeriod(2022, { revenue: 3020, grossProfit: 1740, ebitda: 1590, ebit: 1430, netIncome: 870, equity: 6240, currentAssets: 1840, currentLiabilities: 1070, grossDebt: 4380, cash: 690, interestExpense: 405, operatingCashFlow: 1710, capex: 535, workingCapitalChange: 52, depreciationAmortization: 160, dilutedShares: 500, dividendsRecurring: 665, dividendsExtraordinary: 0, effectiveTaxRate: 0.24 }),
      makePeriod(2023, { revenue: 3260, grossProfit: 1920, ebitda: 1750, ebit: 1580, netIncome: 980, equity: 6510, currentAssets: 1950, currentLiabilities: 1090, grossDebt: 4250, cash: 735, interestExpense: 398, operatingCashFlow: 1890, capex: 570, workingCapitalChange: 55, depreciationAmortization: 170, dilutedShares: 500, dividendsRecurring: 735, dividendsExtraordinary: 0, effectiveTaxRate: 0.24 }),
      makePeriod(2024, { revenue: 3490, grossProfit: 2110, ebitda: 1920, ebit: 1735, netIncome: 1090, equity: 6810, currentAssets: 2070, currentLiabilities: 1120, grossDebt: 4070, cash: 780, interestExpense: 385, operatingCashFlow: 2070, capex: 610, workingCapitalChange: 60, depreciationAmortization: 185, dilutedShares: 500, dividendsRecurring: 820, dividendsExtraordinary: 80, effectiveTaxRate: 0.24 }),
      makePeriod(2025, { revenue: 3710, grossProfit: 2280, ebitda: 2090, ebit: 1890, netIncome: 1200, equity: 7120, currentAssets: 2210, currentLiabilities: 1150, grossDebt: 3890, cash: 830, interestExpense: 370, operatingCashFlow: 2240, capex: 650, workingCapitalChange: 66, depreciationAmortization: 200, dilutedShares: 500, dividendsRecurring: 900, dividendsExtraordinary: 0, effectiveTaxRate: 0.24 }),
    ],
  },
  {
    ticker: 'DEMO4',
    name: 'Luz do Brasil Geração (cenário)',
    sector: 'Energia Elétrica',
    subsector: 'Geração',
    price: 34.9,
    asOf: '2025-12-31',
    source: 'Exemplo InvestirGo — valores fictícios',
    dataKind: 'demonstration',
    assumptions: { targetDividendYield: 0.06, wacc: 0.11, perpetualGrowth: 0.03, projectionYears: 5 },
    qualitative: {
      governanceScore: 7.5,
      riskScore: 6.5,
      notes: ['Exposição hidrológica moderada no cenário informado.', 'Histórico de dividendos preservado.'],
    },
    periods: [
      makePeriod(2021, { revenue: 3350, grossProfit: 1650, ebitda: 1420, ebit: 1210, netIncome: 720, equity: 5200, currentAssets: 1560, currentLiabilities: 1280, grossDebt: 5600, cash: 520, interestExpense: 520, operatingCashFlow: 1510, capex: 690, workingCapitalChange: 90, depreciationAmortization: 210, dilutedShares: 400, dividendsRecurring: 620, dividendsExtraordinary: 0, effectiveTaxRate: 0.25 }),
      makePeriod(2022, { revenue: 3460, grossProfit: 1700, ebitda: 1455, ebit: 1240, netIncome: 690, equity: 5310, currentAssets: 1600, currentLiabilities: 1330, grossDebt: 5740, cash: 540, interestExpense: 555, operatingCashFlow: 1480, capex: 720, workingCapitalChange: 105, depreciationAmortization: 215, dilutedShares: 400, dividendsRecurring: 650, dividendsExtraordinary: 0, effectiveTaxRate: 0.25 }),
      makePeriod(2023, { revenue: 3620, grossProfit: 1800, ebitda: 1540, ebit: 1315, netIncome: 750, equity: 5420, currentAssets: 1640, currentLiabilities: 1390, grossDebt: 5870, cash: 570, interestExpense: 595, operatingCashFlow: 1570, capex: 770, workingCapitalChange: 112, depreciationAmortization: 225, dilutedShares: 400, dividendsRecurring: 700, dividendsExtraordinary: 60, effectiveTaxRate: 0.25 }),
      makePeriod(2024, { revenue: 3710, grossProfit: 1825, ebitda: 1550, ebit: 1310, netIncome: 710, equity: 5510, currentAssets: 1680, currentLiabilities: 1450, grossDebt: 5960, cash: 590, interestExpense: 630, operatingCashFlow: 1540, capex: 810, workingCapitalChange: 120, depreciationAmortization: 240, dilutedShares: 400, dividendsRecurring: 735, dividendsExtraordinary: 0, effectiveTaxRate: 0.25 }),
      makePeriod(2025, { revenue: 3840, grossProfit: 1900, ebitda: 1600, ebit: 1345, netIncome: 740, equity: 5580, currentAssets: 1730, currentLiabilities: 1510, grossDebt: 6020, cash: 610, interestExpense: 665, operatingCashFlow: 1590, capex: 850, workingCapitalChange: 130, depreciationAmortization: 255, dilutedShares: 400, dividendsRecurring: 780, dividendsExtraordinary: 0, effectiveTaxRate: 0.25 }),
    ],
  },
];

export function buildPartialBazinDatasets(ativos: Ativo[]): BazinDataset[] {
  return ativos
    .filter((ativo) => ativo.tipo === 'Acao' || ativo.tipo === 'BR_STOCK_SPOT')
    .map((ativo): BazinDataset => {
      const price = ativo.precoAtual || 0;
      const dps = price > 0 && ativo.dividendYield > 0 ? price * ativo.dividendYield / 100 : null;
      return {
        ticker: ativo.ticker.toUpperCase(),
        name: ativo.nome,
        sector: ativo.setor?.trim() || 'Setor não informado',
        price,
        asOf: ativo.dataAtualizacao || new Date().toISOString(),
        source: 'Cadastro de ativos InvestirGo — faltam informações financeiras',
        dataKind: 'partial',
        assumptions: { targetDividendYield: 0.06 },
        periods: [{
          year: new Date(ativo.dataAtualizacao || Date.now()).getFullYear(),
          dilutedShares: 1,
          dividendsRecurring: dps,
          dividendsExtraordinary: 0,
        }],
      };
    });
}

export function isBazinDataset(value: unknown): value is BazinDataset {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<BazinDataset>;
  return Boolean(
    typeof candidate.ticker === 'string' &&
    typeof candidate.name === 'string' &&
    typeof candidate.sector === 'string' &&
    typeof candidate.price === 'number' && Number.isFinite(candidate.price) && candidate.price >= 0 &&
    typeof candidate.asOf === 'string' &&
    typeof candidate.source === 'string' &&
    Array.isArray(candidate.periods) &&
    candidate.periods.every((period) => Boolean(period) && typeof period.year === 'number' && Number.isFinite(period.year)),
  );
}
