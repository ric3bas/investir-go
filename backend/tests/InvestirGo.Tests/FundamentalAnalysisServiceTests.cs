using System.Net;
using System.Text;
using InvestirGo.API.Infrastructure.Services;
using Microsoft.Extensions.Configuration;

namespace InvestirGo.Tests;

public sealed class FundamentalAnalysisServiceTests
{
    [Fact]
    public async Task PesquisarEmpresasAsync_RetornaEmpresasAtivasDaB3()
    {
        using var client = CreateClient();
        var service = CreateService(client);

        var result = await service.PesquisarEmpresasAsync("petrobras");

        var company = Assert.Single(result);
        Assert.Equal("PETR4", company.Ticker);
        Assert.Equal(13.39m, company.Preco);
    }

    [Fact]
    public async Task AnalisarAsync_CalculaNoBackendComCotacaoEDividendosConsultados()
    {
        using var client = CreateClient();
        var service = CreateService(client);

        var analysis = await service.AnalisarAsync("PETR4");

        Assert.Equal("live", analysis.Dataset.DataKind);
        Assert.Equal(13.39m, analysis.Dataset.Price);
        Assert.Equal(1.19m, analysis.Metrics["dps"].Value);
        Assert.Equal(1.19m / 13.39m, analysis.Metrics["dividendYield"].Value);
        Assert.Equal(1339m, analysis.Dataset.MarketCapMillions);
        Assert.Equal(0.80m, analysis.Dataset.HistoricalMedianDps);
        Assert.Equal(0.80m, analysis.Dataset.ConservativeDps);
        Assert.Equal(0.80m, analysis.Dataset.Periods.Single(period => period.Year == 2024).DividendsPerShare);
        Assert.Equal(0.90m, analysis.Dataset.Periods.Single(period => period.Year == 2025).DividendsPerShare);
        Assert.Equal(3, analysis.Sources.Count);
        Assert.DoesNotContain(analysis.Alerts, alert => alert.Contains("9,00", StringComparison.Ordinal));
    }

    [Fact]
    public void Construtor_UsaChaveConfiguradaNoBackend()
    {
        using var client = CreateClient();
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["MarketData:BrapiKey"] = "backend-key"
            })
            .Build();

        _ = new FundamentalAnalysisService(client, configuration);

        Assert.Equal("Bearer", client.DefaultRequestHeaders.Authorization?.Scheme);
        Assert.Equal("backend-key", client.DefaultRequestHeaders.Authorization?.Parameter);
    }

    private static FundamentalAnalysisService CreateService(HttpClient client)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["MarketData:BrapiKey"] = "test-key" })
            .Build();
        return new FundamentalAnalysisService(client, configuration);
    }

    private static HttpClient CreateClient() => new(new FundamentalHandlerFake())
    {
        BaseAddress = new Uri("https://brapi.dev/api/")
    };

    private sealed class FundamentalHandlerFake : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var path = request.RequestUri?.AbsolutePath ?? string.Empty;
            var json = path switch
            {
                "/api/v2/tickers" => Tickers,
                "/api/v2/stocks/quote" => Quote,
                "/api/v2/stocks/financial-data" => Financial,
                "/api/v2/stocks/income-statement" => Income,
                "/api/v2/stocks/balance-sheet" => Balance,
                "/api/v2/stocks/cash-flow" => CashFlow,
                "/api/v2/stocks/statistics" => Statistics,
                "/api/v2/stocks/dividends" => Dividends,
                _ => string.Empty
            };

            return Task.FromResult(new HttpResponseMessage(string.IsNullOrEmpty(json) ? HttpStatusCode.NotFound : HttpStatusCode.OK)
            {
                Content = new StringContent(string.IsNullOrEmpty(json) ? "{}" : json, Encoding.UTF8, "application/json")
            });
        }

        private const string Tickers = """
            {
              "results": [
                {
                  "symbol": "PETR4", "name": "PETROBRAS", "longName": "Petróleo Brasileiro S.A.",
                  "assetType": "stock", "subType": "stock", "isActive": true,
                  "sector": "Energy", "subsector": "Petróleo", "logoUrl": null,
                  "quote": { "lastPrice": 13.39, "changePercent": 0.4 }
                },
                {
                  "symbol": "PETR4F", "name": "PETROBRAS FRACIONÁRIO", "isActive": true,
                  "assetType": "stock", "subType": "stock"
                }
              ],
              "requestedAt": "2026-12-03T15:00:00Z"
            }
            """;

        private const string Quote = """
            {
              "results": [{ "symbol": "PETR4", "data": {
                "longName": "Petróleo Brasileiro S.A.", "regularMarketPrice": 13.39,
                "regularMarketTime": "2026-12-03T14:59:00Z", "marketCap": 1339000000
              }}],
              "requestedAt": "2026-12-03T15:00:00Z"
            }
            """;

        private const string Financial = """
            { "results": [{ "symbol": "PETR4", "data": [
              { "endDate": "2024-12-31", "totalRevenue": 900000000, "ebitda": 260000000, "totalDebt": 180000000, "totalCash": 60000000, "operatingCashflow": 180000000 },
              { "endDate": "2025-12-31", "totalRevenue": 1000000000, "ebitda": 300000000, "totalDebt": 160000000, "totalCash": 70000000, "operatingCashflow": 210000000 }
            ]}], "requestedAt": "2026-12-03T15:00:01Z" }
            """;

        private const string Income = """
            { "results": [{ "symbol": "PETR4", "data": [
              { "endDate": "2024-12-31", "grossProfit": 430000000, "ebit": 210000000, "netIncome": 110000000, "incomeBeforeTax": 150000000, "incomeTaxExpense": -40000000 },
              { "endDate": "2025-12-31", "grossProfit": 480000000, "ebit": 240000000, "netIncome": 130000000, "incomeBeforeTax": 180000000, "incomeTaxExpense": -50000000 }
            ]}], "requestedAt": "2026-12-03T15:00:01Z" }
            """;

        private const string Balance = """
            { "results": [{ "symbol": "PETR4", "data": [
              { "endDate": "2024-12-31", "shareholdersEquity": 460000000, "totalCurrentAssets": 220000000, "currentLiabilities": 140000000 },
              { "endDate": "2025-12-31", "shareholdersEquity": 500000000, "totalCurrentAssets": 250000000, "currentLiabilities": 150000000 }
            ]}], "requestedAt": "2026-12-03T15:00:01Z" }
            """;

        private const string CashFlow = """
            { "results": [{ "symbol": "PETR4", "data": [
              { "endDate": "2024-12-31", "operatingCashFlow": 180000000, "capitalExpenditures": -70000000 },
              { "endDate": "2025-12-31", "operatingCashFlow": 210000000, "capitalExpenditures": -80000000 }
            ]}], "requestedAt": "2026-12-03T15:00:01Z" }
            """;

        private const string Statistics = """
            { "results": [{ "symbol": "PETR4", "data": [
              { "endDate": "2024-12-31", "sharesOutstanding": 100000000 },
              { "endDate": "2025-12-31", "sharesOutstanding": 100000000 }
            ]}], "requestedAt": "2026-12-03T15:00:01Z" }
            """;

        private const string Dividends = """
            { "results": [{ "symbol": "PETR4", "data": { "cashDividends": [
              { "paymentDate": "2026-06-15T03:00:00Z", "verified": true, "rate": 1.19 },
              { "paymentDate": "2026-07-15T03:00:00Z", "verified": false, "rate": 9.00 },
              { "paymentDate": "2025-06-15T03:00:00Z", "verified": true, "rate": 0.90 },
              { "paymentDate": "2024-06-15T03:00:00Z", "verified": true, "rate": 0.80 },
              { "paymentDate": "2023-06-15T03:00:00Z", "verified": true, "rate": 0.70 }
            ]}}], "requestedAt": "2026-12-03T15:00:02Z" }
            """;
    }
}
