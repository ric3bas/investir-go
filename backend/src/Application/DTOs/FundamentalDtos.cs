namespace InvestirGo.API.Application.DTOs;

public record EmpresaPesquisaDto(
    string Ticker,
    string Nome,
    string? NomeLongo,
    string? Setor,
    string? Subsetor,
    string? LogoUrl,
    decimal? Preco,
    decimal? VariacaoPercentual,
    DateTimeOffset ConsultadoEm);

public record FonteAnaliseDto(
    string Name,
    string Description,
    string Url,
    DateTimeOffset ConsultedAt,
    DateTimeOffset? ReferenceAt = null);

public record PeriodoFinanceiroDto(
    int Year,
    decimal? Revenue = null,
    decimal? GrossProfit = null,
    decimal? Ebitda = null,
    decimal? Ebit = null,
    decimal? NetIncome = null,
    decimal? Equity = null,
    decimal? CurrentAssets = null,
    decimal? CurrentLiabilities = null,
    decimal? GrossDebt = null,
    decimal? Cash = null,
    decimal? InterestExpense = null,
    decimal? OperatingCashFlow = null,
    decimal? Capex = null,
    decimal? WorkingCapitalChange = null,
    decimal? DepreciationAmortization = null,
    decimal? DilutedShares = null,
    decimal? DividendsRecurring = null,
    decimal? DividendsExtraordinary = null,
    decimal? EffectiveTaxRate = null,
    decimal? DividendsPerShare = null);

public record PremissasAnaliseDto(
    decimal TargetDividendYield,
    decimal Wacc,
    decimal PerpetualGrowth,
    int ProjectionYears);

public record DatasetAnaliseDto(
    string Ticker,
    string Name,
    string Sector,
    string? Subsector,
    decimal Price,
    string AsOf,
    string Source,
    string DataKind,
    IReadOnlyList<PeriodoFinanceiroDto> Periods,
    PremissasAnaliseDto Assumptions,
    string? QuoteAsOf,
    string? FinancialStatementsAsOf,
    string? DividendWindowStart,
    string? DividendWindowEnd,
    decimal? MarketCapMillions = null,
    decimal? HistoricalMedianDps = null,
    decimal? ConservativeDps = null);

public record MetricaAnaliseDto(
    string Key,
    string Label,
    decimal? Value,
    string Format,
    string Formula);

public record CategoriaAnaliseDto(
    string Id,
    string Label,
    decimal? Score,
    decimal Weight,
    decimal AvailableWeight);

public record CenarioDcfDto(
    string Id,
    string Label,
    decimal Growth,
    decimal Wacc,
    decimal PerpetualGrowth,
    decimal? FairPrice);

public record AnaliseFundamentalistaDto(
    DatasetAnaliseDto Dataset,
    IReadOnlyDictionary<string, MetricaAnaliseDto> Metrics,
    IReadOnlyList<CategoriaAnaliseDto> Categories,
    decimal? TotalScore,
    decimal DataCoverage,
    IReadOnlyList<string> Alerts,
    IReadOnlyList<CenarioDcfDto> DcfScenarios,
    IReadOnlyList<FonteAnaliseDto> Sources);
