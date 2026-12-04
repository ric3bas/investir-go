export type BazinDataKind = 'demonstration' | 'imported' | 'partial' | 'live';

export interface BazinDataSource {
  name: string;
  description: string;
  url: string;
  consultedAt: string;
  referenceAt?: string | null;
}

export interface BazinFinancialPeriod {
  year: number;
  revenue?: number | null;
  grossProfit?: number | null;
  ebitda?: number | null;
  ebit?: number | null;
  netIncome?: number | null;
  equity?: number | null;
  currentAssets?: number | null;
  currentLiabilities?: number | null;
  grossDebt?: number | null;
  cash?: number | null;
  interestExpense?: number | null;
  operatingCashFlow?: number | null;
  capex?: number | null;
  workingCapitalChange?: number | null;
  depreciationAmortization?: number | null;
  dilutedShares?: number | null;
  dividendsRecurring?: number | null;
  dividendsExtraordinary?: number | null;
  effectiveTaxRate?: number | null;
  dividendsPerShare?: number | null;
}

export interface BazinDataset {
  ticker: string;
  name: string;
  sector: string;
  subsector?: string;
  price: number;
  asOf: string;
  source: string;
  dataKind: BazinDataKind;
  periods: BazinFinancialPeriod[];
  quoteAsOf?: string | null;
  financialStatementsAsOf?: string | null;
  dividendWindowStart?: string | null;
  dividendWindowEnd?: string | null;
  marketCapMillions?: number | null;
  historicalMedianDps?: number | null;
  conservativeDps?: number | null;
  assumptions?: {
    targetDividendYield?: number;
    wacc?: number;
    perpetualGrowth?: number;
    projectionYears?: number;
  };
  qualitative?: {
    governanceScore?: number;
    riskScore?: number;
    notes?: string[];
  };
}

export type BazinMetricKey =
  | 'revenueCagr'
  | 'netIncomeCagr'
  | 'ebitdaMargin'
  | 'netMargin'
  | 'eps'
  | 'roe'
  | 'roic'
  | 'currentRatio'
  | 'netDebtEbitda'
  | 'interestCoverage'
  | 'freeCashFlow'
  | 'fcff'
  | 'pe'
  | 'evEbitda'
  | 'priceBook'
  | 'priceFcf'
  | 'dps'
  | 'recurringDps'
  | 'dividendYield'
  | 'payout'
  | 'bazinPrice'
  | 'advancedBazinPrice'
  | 'grahamPrice'
  | 'grahamMarginOfSafety'
  | 'marginOfSafety';

export interface BazinMetric {
  key: BazinMetricKey;
  label: string;
  value: number | null;
  format: 'currency' | 'percent' | 'multiple' | 'number';
  formula: string;
}

export interface BazinScoreCategory {
  id: 'quality' | 'health' | 'dividends' | 'valuation' | 'governance';
  label: string;
  score: number | null;
  weight: number;
  availableWeight: number;
}

export interface BazinDcfScenario {
  id: 'pessimistic' | 'base' | 'optimistic';
  label: string;
  growth: number;
  wacc: number;
  perpetualGrowth: number;
  fairPrice: number | null;
}

export interface BazinAnalysis {
  dataset: BazinDataset;
  metrics: Record<BazinMetricKey, BazinMetric>;
  categories: BazinScoreCategory[];
  totalScore: number | null;
  dataCoverage: number;
  alerts: string[];
  dcfScenarios: BazinDcfScenario[];
  sources?: BazinDataSource[];
}

export interface BazinComparison {
  winnerTicker: string | null;
  confidence: 'high' | 'medium' | 'insufficient';
  reason: string;
}
