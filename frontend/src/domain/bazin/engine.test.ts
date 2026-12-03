import { describe, expect, it } from 'vitest';
import { BAZIN_DEMO_DATASETS } from './demoData';
import { analyzeBazin, compareBazin } from './engine';
import { BazinDataset } from './types';

const partialDataset = (overrides: Partial<BazinDataset> = {}): BazinDataset => ({
  ticker: 'TEST3',
  name: 'Empresa teste',
  sector: 'Energia Elétrica',
  price: 10,
  asOf: '2025-12-31',
  source: 'Teste automatizado',
  dataKind: 'imported',
  periods: [{ year: 2025 }],
  ...overrides,
});

describe('motor de análise fundamentalista multimétodo', () => {
  it('calcula o preço-teto original e o conservador sem misturar dividendos extraordinários', () => {
    const analysis = analyzeBazin(partialDataset({
      periods: [
        { year: 2024, dilutedShares: 100, dividendsRecurring: 100, dividendsExtraordinary: 0 },
        { year: 2025, dilutedShares: 100, dividendsRecurring: 100, dividendsExtraordinary: 100 },
      ],
    }));

    expect(analysis.metrics.bazinPrice.value).toBeCloseTo(33.3333, 3);
    expect(analysis.metrics.advancedBazinPrice.value).toBeCloseTo(16.6667, 3);
  });

  it('apresenta o indicador de dividendos como Dividend Yield', () => {
    const analysis = analyzeBazin(partialDataset({
      price: 13.39,
      periods: [{ year: 2026, dilutedShares: 100, dividendsRecurring: 119 }],
    }));

    expect(analysis.metrics.dividendYield.label).toBe('Dividend Yield');
    expect(analysis.metrics.dividendYield.value).toBeCloseTo(1.19 / 13.39, 6);
  });

  it('retorna N/D em divisões por zero e não inventa métricas ausentes', () => {
    const analysis = analyzeBazin(partialDataset({
      periods: [{ year: 2025, revenue: 0, netIncome: 100, dilutedShares: 0, currentLiabilities: 0 }],
    }));

    expect(analysis.metrics.netMargin.value).toBeNull();
    expect(analysis.metrics.eps.value).toBeNull();
    expect(analysis.metrics.currentRatio.value).toBeNull();
    expect(analysis.totalScore).toBeNull();
  });

  it('bloqueia o valor terminal do DCF quando WACC não supera o crescimento perpétuo', () => {
    const analysis = analyzeBazin(partialDataset({
      assumptions: { wacc: 0.03, perpetualGrowth: 0.03, projectionYears: 5 },
      periods: [{
        year: 2025,
        ebit: 200,
        capex: 20,
        depreciationAmortization: 10,
        workingCapitalChange: 5,
        grossDebt: 0,
        cash: 0,
        dilutedShares: 100,
      }],
    }));

    expect(analysis.dcfScenarios.find((scenario) => scenario.id === 'base')?.fairPrice).toBeNull();
  });

  it('aponta o cenário de maior aderência somente com cobertura suficiente e mesmo setor', () => {
    const primary = analyzeBazin(BAZIN_DEMO_DATASETS[0]);
    const peer = analyzeBazin(BAZIN_DEMO_DATASETS[1]);
    const comparison = compareBazin(primary, peer);

    expect(primary.totalScore).not.toBeNull();
    expect(peer.totalScore).not.toBeNull();
    expect(comparison.winnerTicker).toBe('DEMO3');
    expect(comparison.confidence).toBe('high');
  });

  it('recusa comparação entre setores diferentes', () => {
    const primary = analyzeBazin(BAZIN_DEMO_DATASETS[0]);
    const otherSector = analyzeBazin({ ...BAZIN_DEMO_DATASETS[1], sector: 'Telecomunicações' });
    const comparison = compareBazin(primary, otherSector);

    expect(comparison.winnerTicker).toBeNull();
    expect(comparison.confidence).toBe('insufficient');
  });

  it('aplica exceções setoriais e não usa métricas industriais para bancos', () => {
    const analysis = analyzeBazin(partialDataset({
      sector: 'Bancos e Serviços Financeiros',
      periods: [{
        year: 2025,
        ebit: 100,
        ebitda: 120,
        equity: 300,
        grossDebt: 900,
        cash: 100,
        currentAssets: 500,
        currentLiabilities: 200,
        interestExpense: 20,
        capex: 10,
        dilutedShares: 100,
      }],
    }));

    expect(analysis.metrics.roic.value).toBeNull();
    expect(analysis.metrics.netDebtEbitda.value).toBeNull();
    expect(analysis.metrics.evEbitda.value).toBeNull();
    expect(analysis.dcfScenarios.every((scenario) => scenario.fairPrice === null)).toBe(true);
  });

  it('calcula o valor intrínseco de Graham quando lucro e patrimônio são positivos', () => {
    const analysis = analyzeBazin(partialDataset({
      price: 20,
      periods: [{ year: 2025, netIncome: 200, equity: 1000, dilutedShares: 100 }],
    }));

    expect(analysis.metrics.grahamPrice.value).toBeCloseTo(Math.sqrt(450), 6);
    expect(analysis.metrics.grahamMarginOfSafety.value).toBeCloseTo(Math.sqrt(450) / 20 - 1, 6);
  });
});
