using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using InvestirGo.API.Application.DTOs;

namespace InvestirGo.API.Infrastructure.Services;

public sealed class FundamentalAnalysisService
{
    private const decimal TargetDividendYield = 0.06m;
    private const decimal DefaultWacc = 0.10m;
    private const decimal DefaultPerpetualGrowth = 0.03m;
    private const int ProjectionYears = 5;

    private readonly HttpClient _httpClient;

    public FundamentalAnalysisService(HttpClient httpClient, IConfiguration configuration)
    {
        var baseUrl = configuration["MarketData:BaseUrl"] ?? "https://brapi.dev/api/";
        httpClient.BaseAddress ??= new Uri(baseUrl.EndsWith('/') ? baseUrl : $"{baseUrl}/");
        httpClient.Timeout = TimeSpan.FromSeconds(25);

        var apiKey = configuration["MarketData:BrapiKey"];
        if (!string.IsNullOrWhiteSpace(apiKey))
        {
            httpClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);
        }

        _httpClient = httpClient;
    }

    public async Task<IReadOnlyList<EmpresaPesquisaDto>> PesquisarEmpresasAsync(
        string termo,
        CancellationToken cancellationToken = default)
    {
        var pesquisa = (termo ?? string.Empty).Trim();
        if (pesquisa.Length < 2) return [];

        using var document = await GetDocumentAsync(
            $"v2/tickers?search={Uri.EscapeDataString(pesquisa)}&type=stock&limit=12",
            cancellationToken);

        var requestedAt = GetRequestedAt(document.RootElement) ?? BrazilMarketClock.Now;
        if (!document.RootElement.TryGetProperty("results", out var results) || results.ValueKind != JsonValueKind.Array)
            return [];

        return results.EnumerateArray()
            .Where(item => GetBoolean(item, "isActive") != false)
            .Where(item =>
            {
                var subType = GetString(item, "subType");
                return string.IsNullOrWhiteSpace(subType) || subType is "stock" or "unit";
            })
            .Select(item => new EmpresaPesquisaDto(
                (GetString(item, "symbol") ?? string.Empty).Trim().ToUpperInvariant(),
                GetString(item, "name") ?? GetString(item, "longName") ?? string.Empty,
                GetString(item, "longName"),
                GetString(item, "sector"),
                GetString(item, "subsector"),
                GetString(item, "logoUrl"),
                item.TryGetProperty("quote", out var quote) ? GetDecimal(quote, "lastPrice") : null,
                item.TryGetProperty("quote", out quote) ? GetDecimal(quote, "changePercent") : null,
                requestedAt))
            .Where(item => !string.IsNullOrWhiteSpace(item.Ticker))
            .Where(item => !IsFractionalTicker(item.Ticker))
            .ToList();
    }

    public async Task<AnaliseFundamentalistaDto> AnalisarAsync(
        string ticker,
        CancellationToken cancellationToken = default)
    {
        var symbol = MarketDataService.NormalizarTickerParaMercado(ticker);
        if (string.IsNullOrWhiteSpace(symbol) || symbol.Length is < 4 or > 6 || !symbol.All(char.IsLetterOrDigit))
            throw new MarketDataException("Ticker inválido para análise fundamentalista.");

        var agora = BrazilMarketClock.Now;
        var inicioHistorico = agora.AddYears(-6).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var fimHistorico = agora.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var encoded = Uri.EscapeDataString(symbol);

        // O plano gratuito aceita somente uma chamada simultânea. Manter esta
        // sequência evita que uma única análise gere HTTP 429 por concorrência.
        using var companyDocument = await GetDocumentAsync(
            $"v2/tickers?search={encoded}&type=stock&limit=12", cancellationToken);
        using var quoteDocument = await GetDocumentAsync(
            $"v2/stocks/quote?symbols={encoded}", cancellationToken);
        using var financialDocument = await GetOptionalDocumentAsync(
            $"v2/stocks/financial-data?symbols={encoded}&mode=history&period=annual&startDate={inicioHistorico}&endDate={fimHistorico}", cancellationToken);
        using var incomeDocument = await GetOptionalDocumentAsync(
            $"v2/stocks/income-statement?symbols={encoded}&mode=history&period=annual&startDate={inicioHistorico}&endDate={fimHistorico}", cancellationToken);
        using var balanceDocument = await GetOptionalDocumentAsync(
            $"v2/stocks/balance-sheet?symbols={encoded}&mode=history&period=annual&startDate={inicioHistorico}&endDate={fimHistorico}", cancellationToken);
        using var cashFlowDocument = await GetOptionalDocumentAsync(
            $"v2/stocks/cash-flow?symbols={encoded}&mode=history&period=annual&startDate={inicioHistorico}&endDate={fimHistorico}", cancellationToken);
        using var statisticsDocument = await GetOptionalDocumentAsync(
            $"v2/stocks/statistics?symbols={encoded}&mode=history&period=annual&startDate={inicioHistorico}&endDate={fimHistorico}", cancellationToken);
        using var dividendsDocument = await GetOptionalDocumentAsync(
            $"v2/stocks/dividends?symbols={encoded}&startDate={inicioHistorico}&endDate={fimHistorico}&sortOrder=desc", cancellationToken);

        var quoteData = GetFirstResultData(quoteDocument)
            ?? throw new MarketDataException($"A BRAPI não retornou cotação atual para {symbol}.");
        var price = GetDecimal(quoteData, "regularMarketPrice") ?? 0;
        if (price <= 0) throw new MarketDataException($"A cotação atual de {symbol} é inválida.");

        var financialByYear = GetSeriesByYear(financialDocument);
        var incomeByYear = GetSeriesByYear(incomeDocument);
        var balanceByYear = GetSeriesByYear(balanceDocument);
        var cashFlowByYear = GetSeriesByYear(cashFlowDocument);
        var statisticsByYear = GetSeriesByYear(statisticsDocument);
        var years = financialByYear.Keys
            .Union(incomeByYear.Keys)
            .Union(balanceByYear.Keys)
            .Union(cashFlowByYear.Keys)
            .Distinct()
            .OrderByDescending(year => year)
            .Take(5)
            .OrderBy(year => year)
            .ToArray();

        if (years.Length == 0)
            throw new MarketDataException($"Não há demonstrativos financeiros anuais disponíveis para {symbol}.");

        var quoteMarketCap = GetDecimal(quoteData, "marketCap");
        var periods = years.Select(year => BuildPeriod(
            year,
            financialByYear.GetValueOrDefault(year),
            incomeByYear.GetValueOrDefault(year),
            balanceByYear.GetValueOrDefault(year),
            cashFlowByYear.GetValueOrDefault(year),
            statisticsByYear.GetValueOrDefault(year),
            year == years[^1] && quoteMarketCap.HasValue ? quoteMarketCap / price : null)).ToList();

        var dividendEvents = GetDividendEvents(dividendsDocument, agora);
        var dividendStartDate = agora.AddYears(-1);
        var dividendWindowStart = new DateTimeOffset(
            dividendStartDate.Year,
            dividendStartDate.Month,
            dividendStartDate.Day,
            0,
            0,
            0,
            agora.Offset);
        var dividendPerShareTtm = dividendEvents
            .Where(item => item.Verified && item.PaymentDate >= dividendWindowStart && item.PaymentDate <= agora)
            .Sum(item => item.Rate);
        var dividendsByYear = dividendEvents
            .Where(item => item.Verified)
            .GroupBy(item => item.PaymentDate.Year)
            .ToDictionary(group => group.Key, group => group.Sum(item => item.Rate));
        periods = periods.Select(period => period with
        {
            DividendsPerShare = dividendsByYear.TryGetValue(period.Year, out var amount) ? amount : null
        }).ToList();

        var company = FindCompany(companyDocument.RootElement, symbol);
        var name = company.HasValue
            ? GetString(company.Value, "name") ?? GetString(company.Value, "longName")
            : null;
        name ??= GetString(quoteData, "longName") ?? symbol;
        var sector = company.HasValue ? GetString(company.Value, "sector") : null;
        var subsector = company.HasValue ? GetString(company.Value, "subsector") : null;

        var quoteRequestedAt = GetRequestedAt(quoteDocument.RootElement) ?? agora;
        var quoteAsOf = ParseDate(GetString(quoteData, "regularMarketTime")) ?? quoteRequestedAt;
        var fundamentalsRequestedAt = new[] { financialDocument, incomeDocument, balanceDocument, cashFlowDocument, statisticsDocument }
            .Where(document => document is not null)
            .Select(document => GetRequestedAt(document!.RootElement))
            .Where(value => value.HasValue)
            .Select(value => value!.Value)
            .DefaultIfEmpty(agora)
            .Max();
        var dividendsRequestedAt = dividendsDocument is null
            ? agora
            : GetRequestedAt(dividendsDocument.RootElement) ?? agora;
        var latestStatementDate = GetLatestStatementDate(financialDocument, incomeDocument, balanceDocument, cashFlowDocument)
            ?? new DateTimeOffset(years[^1], 12, 31, 0, 0, 0, TimeSpan.Zero);

        var sources = new List<FonteAnaliseDto>
        {
            new(
                "BRAPI — cotação B3",
                "Preço e dados do pregão consultados na abertura desta análise.",
                "https://brapi.dev/docs/acoes/cotacao",
                quoteRequestedAt,
                quoteAsOf),
            new(
                "BRAPI / CVM — demonstrativos financeiros",
                "DFP anuais entregues oficialmente à CVM e consolidadas pela BRAPI.",
                "https://dados.cvm.gov.br/dataset/cia_aberta-doc-dfp",
                fundamentalsRequestedAt,
                latestStatementDate),
            new(
                "BRAPI — proventos verificados",
                "Dividendos e JCP com documento de origem verificado, somados pela data de pagamento.",
                "https://brapi.dev/docs/acoes/dividendos",
                dividendsRequestedAt,
                agora)
        };

        return Analyze(
            symbol,
            name,
            sector ?? "Setor não informado",
            subsector,
            price,
            quoteMarketCap,
            quoteAsOf,
            latestStatementDate,
            dividendWindowStart,
            agora,
            periods,
            dividendsByYear,
            dividendPerShareTtm,
            dividendEvents.Count(item => !item.Verified),
            sources);
    }

    private async Task<JsonDocument> GetDocumentAsync(string relativeUrl, CancellationToken cancellationToken)
    {
        using var response = await _httpClient.GetAsync(relativeUrl, cancellationToken);
        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode)
            throw CreateMarketDataException(response.StatusCode, body);
        return JsonDocument.Parse(body);
    }

    private async Task<JsonDocument?> GetOptionalDocumentAsync(string relativeUrl, CancellationToken cancellationToken)
    {
        using var response = await _httpClient.GetAsync(relativeUrl, cancellationToken);
        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound) return null;
        if (!response.IsSuccessStatusCode)
            throw CreateMarketDataException(response.StatusCode, body);
        return JsonDocument.Parse(body);
    }

    private static MarketDataException CreateMarketDataException(HttpStatusCode statusCode, string body)
    {
        string? message = null;
        try
        {
            using var document = JsonDocument.Parse(body);
            message = GetString(document.RootElement, "message");
        }
        catch (JsonException)
        {
            // A resposta pode não ser JSON; usa mensagem segura abaixo.
        }

        var detail = statusCode switch
        {
            HttpStatusCode.Unauthorized => "A chave da BRAPI está ausente ou inválida.",
            HttpStatusCode.Forbidden => "O plano da BRAPI configurado não inclui os dados fundamentalistas necessários.",
            HttpStatusCode.TooManyRequests => "O limite de consultas da BRAPI foi atingido. Tente novamente mais tarde.",
            _ => message ?? $"A fonte de dados respondeu com HTTP {(int)statusCode}."
        };
        return new MarketDataException(detail);
    }

    private static AnaliseFundamentalistaDto Analyze(
        string ticker,
        string name,
        string sector,
        string? subsector,
        decimal price,
        decimal? quoteMarketCap,
        DateTimeOffset quoteAsOf,
        DateTimeOffset financialStatementsAsOf,
        DateTimeOffset dividendWindowStart,
        DateTimeOffset dividendWindowEnd,
        IReadOnlyList<PeriodoFinanceiroDto> periods,
        IReadOnlyDictionary<int, decimal> dividendsByYear,
        decimal dividendPerShareTtm,
        int unverifiedDividendEvents,
        IReadOnlyList<FonteAnaliseDto> sources)
    {
        var ordered = periods.OrderBy(period => period.Year).ToList();
        var first = ordered[0];
        var latest = ordered[^1];
        var years = latest.Year - first.Year;
        var financialSector = IsFinancialSector(sector, subsector);

        var revenueCagr = Cagr(first.Revenue, latest.Revenue, years);
        var netIncomeCagr = Cagr(first.NetIncome, latest.NetIncome, years);
        var ebitdaMargin = Divide(latest.Ebitda, latest.Revenue);
        var netMargin = Divide(latest.NetIncome, latest.Revenue);
        var eps = Divide(latest.NetIncome, latest.DilutedShares);
        var roe = Divide(latest.NetIncome, latest.Equity);
        var taxRate = latest.EffectiveTaxRate ?? 0.25m;
        var investedCapital = latest.GrossDebt.HasValue && latest.Equity.HasValue
            ? latest.GrossDebt + latest.Equity - (latest.Cash ?? 0)
            : null;
        var roic = financialSector ? null : Divide(latest.Ebit * (1 - taxRate), investedCapital);
        var currentRatio = financialSector ? null : Divide(latest.CurrentAssets, latest.CurrentLiabilities);
        var netDebt = latest.GrossDebt.HasValue ? latest.GrossDebt - (latest.Cash ?? 0) : null;
        var netDebtEbitda = financialSector ? null : Divide(netDebt, latest.Ebitda);
        var interestCoverage = financialSector ? null : Divide(latest.Ebit, latest.InterestExpense);
        var freeCashFlow = latest.OperatingCashFlow.HasValue && latest.Capex.HasValue
            ? latest.OperatingCashFlow - latest.Capex
            : null;
        decimal? fcff = null; // Sem variação de capital de giro confiável, o DCF não é estimado.
        var marketCap = quoteMarketCap.HasValue ? quoteMarketCap / 1_000_000m : price * latest.DilutedShares;
        var enterpriseValue = marketCap.HasValue && netDebt.HasValue ? marketCap + netDebt : null;
        var pe = Divide(price, eps);
        var evEbitda = financialSector ? null : Divide(enterpriseValue, latest.Ebitda);
        var priceBook = Divide(marketCap, latest.Equity);
        var priceFcf = Divide(marketCap, freeCashFlow);
        var dps = dividendPerShareTtm > 0 ? dividendPerShareTtm : (decimal?)null;
        var dividendYield = Divide(dps, price);
        decimal? payout = null;
        var bazinPrice = Divide(dps, TargetDividendYield);
        var fullYearsDps = dividendsByYear
            .Where(item => item.Key < dividendWindowEnd.Year && item.Value > 0)
            .OrderByDescending(item => item.Key)
            .Take(5)
            .Select(item => (decimal?)item.Value)
            .ToList();
        var historicalMedianDps = Median(fullYearsDps);
        decimal? conservativeDps = dps.HasValue && historicalMedianDps.HasValue
            ? Math.Min(dps.Value, historicalMedianDps.Value)
            : null;
        var advancedBazinPrice = Divide(conservativeDps, TargetDividendYield);
        var marginOfSafety = advancedBazinPrice.HasValue && price > 0 ? advancedBazinPrice / price - 1 : null;
        var bookValuePerShare = Divide(latest.Equity, latest.DilutedShares);
        var grahamPrice = eps > 0 && bookValuePerShare > 0
            ? (decimal?)Math.Sqrt((double)(22.5m * eps.Value * bookValuePerShare.Value))
            : null;
        var grahamMarginOfSafety = grahamPrice.HasValue && price > 0 ? grahamPrice / price - 1 : null;

        var metrics = new Dictionary<string, MetricaAnaliseDto>
        {
            ["revenueCagr"] = Metric("revenueCagr", "Crescimento médio da receita", revenueCagr, "percent", "Crescimento médio por ano entre a receita inicial e a final"),
            ["netIncomeCagr"] = Metric("netIncomeCagr", "Crescimento médio do lucro", netIncomeCagr, "percent", "Crescimento médio por ano entre o lucro inicial e o final"),
            ["ebitdaMargin"] = Metric("ebitdaMargin", "Margem da operação", ebitdaMargin, "percent", "EBITDA dividido pela receita"),
            ["netMargin"] = Metric("netMargin", "Margem líquida", netMargin, "percent", "Lucro líquido dividido pela receita"),
            ["eps"] = Metric("eps", "Lucro por ação", eps, "currency", "Lucro líquido dividido pela quantidade de ações"),
            ["roe"] = Metric("roe", "Retorno sobre o dinheiro dos acionistas", roe, "percent", "Lucro líquido dividido pelo patrimônio líquido"),
            ["roic"] = Metric("roic", "Retorno sobre todo o dinheiro investido", roic, "percent", "Resultado operacional após impostos dividido pelo capital investido"),
            ["currentRatio"] = Metric("currentRatio", "Capacidade de pagar contas de curto prazo", currentRatio, "multiple", "Ativo circulante dividido pelo passivo circulante"),
            ["netDebtEbitda"] = Metric("netDebtEbitda", "Peso da dívida sobre a operação", netDebtEbitda, "multiple", "Dívida líquida dividida pelo EBITDA"),
            ["interestCoverage"] = Metric("interestCoverage", "Capacidade de pagar os juros", interestCoverage, "multiple", "EBIT dividido pela despesa com juros"),
            ["freeCashFlow"] = Metric("freeCashFlow", "Dinheiro que sobrou no caixa", freeCashFlow, "currency", "Caixa operacional menos investimentos"),
            ["fcff"] = Metric("fcff", "Dinheiro disponível para financiar a empresa", fcff, "currency", "NOPAT mais ajustes, menos investimentos e variação do capital de giro"),
            ["pe"] = Metric("pe", "Preço em relação ao lucro", pe, "multiple", "Preço da ação dividido pelo lucro por ação"),
            ["evEbitda"] = Metric("evEbitda", "Valor total da empresa em relação à operação", evEbitda, "multiple", "Valor da empresa dividido pelo EBITDA"),
            ["priceBook"] = Metric("priceBook", "Preço em relação ao patrimônio", priceBook, "multiple", "Valor de mercado dividido pelo patrimônio líquido"),
            ["priceFcf"] = Metric("priceFcf", "Preço em relação ao dinheiro gerado", priceFcf, "multiple", "Valor de mercado dividido pelo fluxo de caixa livre"),
            ["dps"] = Metric("dps", "Dividendo total por ação", dps, "currency", "Dividendos e JCP verificados, pagos nos últimos 12 meses, somados por ação"),
            ["recurringDps"] = Metric("recurringDps", "Dividendo recorrente por ação", null, "currency", "A fonte não classifica com segurança pagamentos recorrentes e extraordinários"),
            ["dividendYield"] = Metric("dividendYield", "Dividend Yield", dividendYield, "percent", "Dividendos pagos por ação nos últimos 12 meses divididos pelo preço atual"),
            ["payout"] = Metric("payout", "Parte do lucro distribuída", payout, "percent", "Não calculado sem lucro e dividendos referentes exatamente ao mesmo período"),
            ["bazinPrice"] = Metric("bazinPrice", "Preço máximo pelo método Bazin", bazinPrice, "currency", "Dividendos por ação dos últimos 12 meses divididos pelo Dividend Yield mínimo"),
            ["advancedBazinPrice"] = Metric("advancedBazinPrice", "Preço máximo conservador", advancedBazinPrice, "currency", "Menor valor entre o DPA dos últimos 12 meses e a mediana dos cinco anos completos, dividido por 6%"),
            ["grahamPrice"] = Metric("grahamPrice", "Valor estimado pelo método Graham", grahamPrice, "currency", "Raiz quadrada de 22,5 vezes o lucro por ação vezes o patrimônio por ação"),
            ["grahamMarginOfSafety"] = Metric("grahamMarginOfSafety", "Diferença para o valor de Graham", grahamMarginOfSafety, "percent", "Valor de Graham dividido pelo preço atual, menos 1"),
            ["marginOfSafety"] = Metric("marginOfSafety", "Diferença para o preço máximo conservador", marginOfSafety, "percent", "Preço máximo conservador dividido pelo preço atual, menos 1")
        };

        var margins = ordered.Select(period => Divide(period.Ebitda, period.Revenue)).ToList();
        var avgMargin = Average(margins);
        var validMargins = margins.Where(value => value.HasValue).Select(value => value!.Value).ToList();
        var stableMargin = validMargins.Count >= 3 && validMargins.Max() - validMargins.Min() <= 0.08m;
        var recentDividendYears = Enumerable.Range(dividendWindowEnd.Year - 5, 5)
            .Count(year => dividendsByYear.TryGetValue(year, out var value) && value > 0);

        var categories = new List<CategoriaAnaliseDto>
        {
            Category("quality", "Qualidade", 25, [
                RuleFor(revenueCagr, value => value >= 0.05m, 5),
                RuleFor(netIncomeCagr, value => value >= 0.05m, 5),
                RuleFor(avgMargin, value => value >= 0.20m, 5),
                RuleFor(roe, value => value >= 0.15m, 5),
                new Rule(validMargins.Count >= 3, stableMargin, 5)
            ]),
            Category("health", "Saúde financeira", 20, [
                RuleFor(currentRatio, value => value >= 1.2m, 5),
                RuleFor(netDebtEbitda, value => value <= 2.5m, 5),
                RuleFor(interestCoverage, value => value >= 3m, 5),
                RuleFor(freeCashFlow, value => value > 0, 5)
            ]),
            Category("dividends", "Dividendos", 20, [
                new Rule(dividendsByYear.Count >= 3, recentDividendYears >= 3, 5),
                new Rule(dividendsByYear.Count >= 5, recentDividendYears == 5, 5),
                RuleFor(dividendYield, value => value >= TargetDividendYield, 5),
                RuleFor(payout, value => value is > 0 and <= 0.85m, 5)
            ]),
            Category("valuation", "Avaliação", 25, [
                RuleFor(pe, value => value is > 0 and <= 12m, 5),
                RuleFor(evEbitda, value => value is > 0 and <= 8m, 5),
                RuleFor(priceBook, value => value is > 0 and <= 2m, 5),
                RuleFor(priceFcf, value => value is > 0 and <= 15m, 5),
                RuleFor(advancedBazinPrice, value => price <= value, 5)
            ]),
            new("governance", "Governança & risco", null, 10, 0)
        };

        var totalAvailableWeight = categories.Sum(category => category.AvailableWeight);
        var dataCoverage = totalAvailableWeight / 100m;
        var earnedScore = categories.Sum(category => category.Score ?? 0);
        decimal? totalScore = dataCoverage >= 0.60m ? earnedScore : null;

        var alerts = new List<string>();
        if (financialSector)
            alerts.Add("Empresa do setor financeiro: métricas industriais de dívida, ROIC, EV/EBITDA e DCF não entram na nota.");
        if (netDebtEbitda > 3)
            alerts.Add("A dívida líquida supera três anos do EBITDA atual.");
        if (interestCoverage < 2)
            alerts.Add("O EBIT é menor que duas vezes a despesa com juros.");
        if (freeCashFlow < 0)
            alerts.Add("A empresa teve fluxo de caixa livre negativo no último demonstrativo anual.");
        alerts.Add("O Dividend Yield usa apenas dividendos e JCP verificados com pagamento nos últimos 12 meses.");
        alerts.Add("A fonte não separa proventos recorrentes de extraordinários; o preço conservador usa a mediana dos cinco anos completos.");
        if (!fcff.HasValue)
            alerts.Add("DCF não calculado: a variação do capital de giro não estava disponível com precisão suficiente.");
        if (unverifiedDividendEvents > 0)
            alerts.Add($"{unverifiedDividendEvents} provento(s) sem documento verificado foram ignorados.");

        var fcfGrowth = Cagr(
            ordered.FirstOrDefault(period => period.OperatingCashFlow.HasValue && period.Capex.HasValue) is { } firstFcf
                ? firstFcf.OperatingCashFlow - firstFcf.Capex
                : null,
            freeCashFlow,
            years);
        var baseGrowth = Clamp(fcfGrowth ?? 0.03m, -0.02m, 0.08m);
        var dcfScenarios = new List<CenarioDcfDto>
        {
            new("pessimistic", "Pessimista", baseGrowth - 0.02m, DefaultWacc + 0.02m, DefaultPerpetualGrowth, null),
            new("base", "Base", baseGrowth, DefaultWacc, DefaultPerpetualGrowth, null),
            new("optimistic", "Otimista", baseGrowth + 0.02m, Math.Max(DefaultWacc - 0.01m, 0.06m), DefaultPerpetualGrowth, null)
        };

        var dataset = new DatasetAnaliseDto(
            ticker,
            name,
            sector,
            subsector,
            price,
            quoteAsOf.ToString("O"),
            "BRAPI (cotação B3) + demonstrativos oficiais CVM",
            "live",
            ordered,
            new PremissasAnaliseDto(TargetDividendYield, DefaultWacc, DefaultPerpetualGrowth, ProjectionYears),
            quoteAsOf.ToString("O"),
            financialStatementsAsOf.ToString("O"),
            dividendWindowStart.ToString("O"),
            dividendWindowEnd.ToString("O"),
            marketCap,
            historicalMedianDps,
            conservativeDps);

        return new AnaliseFundamentalistaDto(
            dataset,
            metrics,
            categories,
            totalScore,
            dataCoverage,
            alerts,
            dcfScenarios,
            sources);
    }

    private static PeriodoFinanceiroDto BuildPeriod(
        int year,
        JsonElement? financial,
        JsonElement? income,
        JsonElement? balance,
        JsonElement? cashFlow,
        JsonElement? statistics,
        decimal? fallbackShares)
    {
        var revenue = GetDecimal(income, "totalRevenue") ?? GetDecimal(financial, "totalRevenue");
        var ebitda = GetDecimal(financial, "ebitda") ?? GetDecimal(income, "cleanEbitda");
        var ebit = GetDecimal(income, "ebit") ?? GetDecimal(income, "cleanEbit");
        var incomeBeforeTax = GetDecimal(income, "incomeBeforeTax");
        var taxExpense = GetDecimal(income, "incomeTaxExpense");
        decimal? taxRate = incomeBeforeTax > 0 && taxExpense.HasValue
            ? Math.Min(Math.Abs(taxExpense.Value) / incomeBeforeTax.Value, 1m)
            : null;
        var capex = GetDecimal(cashFlow, "capitalExpenditures");
        var shares = GetDecimal(statistics, "sharesOutstanding") ?? fallbackShares;

        return new PeriodoFinanceiroDto(
            year,
            ToMillions(revenue),
            ToMillions(GetDecimal(income, "grossProfit") ?? GetDecimal(financial, "grossProfits")),
            ToMillions(ebitda),
            ToMillions(ebit),
            ToMillions(GetDecimal(income, "netIncome") ?? GetDecimal(income, "netIncomeApplicableToCommonShares")),
            ToMillions(GetDecimal(balance, "shareholdersEquity") ?? GetDecimal(balance, "totalStockholderEquity")),
            ToMillions(GetDecimal(balance, "totalCurrentAssets")),
            ToMillions(GetDecimal(balance, "currentLiabilities") ?? GetDecimal(balance, "totalCurrentLiabilities")),
            ToMillions(GetDecimal(financial, "totalDebt")),
            ToMillions(GetDecimal(financial, "totalCash")),
            ToMillions(Abs(GetDecimal(income, "interestExpense"))),
            ToMillions(GetDecimal(cashFlow, "operatingCashFlow") ?? GetDecimal(financial, "operatingCashflow")),
            ToMillions(Abs(capex)),
            null,
            ToMillions(ebitda.HasValue && ebit.HasValue ? Math.Max(0, ebitda.Value - ebit.Value) : null),
            ToMillions(shares),
            null,
            null,
            taxRate);
    }

    private static IReadOnlyDictionary<int, JsonElement> GetSeriesByYear(JsonDocument? document)
    {
        var map = new Dictionary<int, JsonElement>();
        var data = GetFirstResultData(document);
        if (!data.HasValue || data.Value.ValueKind != JsonValueKind.Array) return map;

        foreach (var item in data.Value.EnumerateArray())
        {
            var endDate = GetString(item, "endDate");
            if (DateTimeOffset.TryParse(endDate, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var date))
                map[date.Year] = item.Clone();
        }
        return map;
    }

    private static List<DividendEvent> GetDividendEvents(JsonDocument? document, DateTimeOffset now)
    {
        var data = GetFirstResultData(document);
        if (!data.HasValue || data.Value.ValueKind != JsonValueKind.Object ||
            !data.Value.TryGetProperty("cashDividends", out var dividends) || dividends.ValueKind != JsonValueKind.Array)
            return [];

        var result = new List<DividendEvent>();
        foreach (var item in dividends.EnumerateArray())
        {
            var paymentDate = ParseDate(GetString(item, "paymentDate"));
            var rate = GetDecimal(item, "rate");
            var verified = GetBoolean(item, "verified") == true;
            if (!paymentDate.HasValue || !rate.HasValue || rate <= 0 || paymentDate > now) continue;
            result.Add(new DividendEvent(paymentDate.Value, rate.Value, verified));
        }
        return result;
    }

    private static JsonElement? FindCompany(JsonElement root, string ticker)
    {
        if (!root.TryGetProperty("results", out var results) || results.ValueKind != JsonValueKind.Array) return null;
        foreach (var item in results.EnumerateArray())
        {
            if (string.Equals(GetString(item, "symbol"), ticker, StringComparison.OrdinalIgnoreCase))
                return item.Clone();
        }
        return null;
    }

    private static bool IsFractionalTicker(string ticker) =>
        ticker.Length == 6 && ticker.EndsWith('F') && char.IsDigit(ticker[4]);

    private static JsonElement? GetFirstResultData(JsonDocument? document)
    {
        if (document is null || !document.RootElement.TryGetProperty("results", out var results) ||
            results.ValueKind != JsonValueKind.Array || results.GetArrayLength() == 0)
            return null;
        var first = results[0];
        return first.TryGetProperty("data", out var data) ? data.Clone() : null;
    }

    private static DateTimeOffset? GetLatestStatementDate(params JsonDocument?[] documents)
    {
        DateTimeOffset? latest = null;
        foreach (var document in documents)
        {
            var data = GetFirstResultData(document);
            if (!data.HasValue || data.Value.ValueKind != JsonValueKind.Array) continue;
            foreach (var item in data.Value.EnumerateArray())
            {
                var date = ParseDate(GetString(item, "endDate"));
                if (date.HasValue && (!latest.HasValue || date > latest)) latest = date;
            }
        }
        return latest;
    }

    private static MetricaAnaliseDto Metric(string key, string label, decimal? value, string format, string formula) =>
        new(key, label, value, format, formula);

    private static CategoriaAnaliseDto Category(string id, string label, decimal weight, IReadOnlyList<Rule> rules)
    {
        var available = rules.Where(rule => rule.Available).ToList();
        var availableWeight = available.Sum(rule => rule.Points);
        var earned = available.Where(rule => rule.Passed).Sum(rule => rule.Points);
        decimal? score = availableWeight > 0 ? earned / availableWeight * weight : null;
        return new CategoriaAnaliseDto(id, label, score, weight, availableWeight);
    }

    private static Rule RuleFor(decimal? value, Func<decimal, bool> predicate, decimal points) =>
        new(value.HasValue, value.HasValue && predicate(value.Value), points);

    private static decimal? Divide(decimal? numerator, decimal? denominator) =>
        numerator.HasValue && denominator.HasValue && denominator != 0 ? numerator / denominator : null;

    private static decimal? Cagr(decimal? first, decimal? last, int years) =>
        first > 0 && last > 0 && years > 0
            ? (decimal)Math.Pow((double)(last.Value / first.Value), 1d / years) - 1m
            : null;

    private static decimal? Average(IEnumerable<decimal?> values)
    {
        var valid = values.Where(value => value.HasValue).Select(value => value!.Value).ToList();
        return valid.Count == 0 ? null : valid.Average();
    }

    private static decimal? Median(IEnumerable<decimal?> values)
    {
        var valid = values.Where(value => value.HasValue).Select(value => value!.Value).OrderBy(value => value).ToList();
        if (valid.Count == 0) return null;
        var middle = valid.Count / 2;
        return valid.Count % 2 == 1 ? valid[middle] : (valid[middle - 1] + valid[middle]) / 2m;
    }

    private static bool IsFinancialSector(string sector, string? subsector)
    {
        var value = $"{sector} {subsector}".ToLowerInvariant();
        return value.Contains("bank") || value.Contains("banco") || value.Contains("financ") ||
               value.Contains("insurance") || value.Contains("segur") || value.Contains("previd") ||
               value.Contains("credit") || value.Contains("crédito");
    }

    private static decimal Clamp(decimal value, decimal min, decimal max) => Math.Min(max, Math.Max(min, value));
    private static decimal? Abs(decimal? value) => value.HasValue ? Math.Abs(value.Value) : null;
    private static decimal? ToMillions(decimal? value) => value.HasValue ? value / 1_000_000m : null;

    private static decimal? GetDecimal(JsonElement? element, string property) =>
        element.HasValue ? GetDecimal(element.Value, property) : null;

    private static decimal? GetDecimal(JsonElement element, string property)
    {
        if (element.ValueKind != JsonValueKind.Object) return null;
        if (!element.TryGetProperty(property, out var value) || value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
            return null;
        if (value.ValueKind == JsonValueKind.Number && value.TryGetDecimal(out var number)) return number;
        return value.ValueKind == JsonValueKind.String && decimal.TryParse(value.GetString(), NumberStyles.Any, CultureInfo.InvariantCulture, out number)
            ? number
            : null;
    }

    private static string? GetString(JsonElement element, string property) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;

    private static bool? GetBoolean(JsonElement element, string property) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(property, out var value) && value.ValueKind is JsonValueKind.True or JsonValueKind.False
            ? value.GetBoolean()
            : null;

    private static DateTimeOffset? GetRequestedAt(JsonElement root) => ParseDate(GetString(root, "requestedAt"));

    private static DateTimeOffset? ParseDate(string? value) =>
        DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var date) ? date : null;

    private sealed record DividendEvent(DateTimeOffset PaymentDate, decimal Rate, bool Verified);
    private sealed record Rule(bool Available, bool Passed, decimal Points);
}
