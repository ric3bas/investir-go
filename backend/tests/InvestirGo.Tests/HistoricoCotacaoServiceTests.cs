using System.Net;
using System.Text;
using InvestirGo.API.Application.Interfaces;
using InvestirGo.API.Domain.Entities;
using InvestirGo.API.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace InvestirGo.Tests;

public sealed class HistoricoCotacaoServiceTests
{
    [Fact]
    public async Task ObterHistoricoAsync_QuandoPontosEstaoNaBase_RetornaDadosDiretoDaBaseComCurva()
    {
        var historicoRepo = new HistoricoCotacaoRepositoryFake();
        var ativoRepo = new AtivoRepositoryFake(
        [
            new Ativo { Id = 1, Ticker = "BBAS3", Nome = "Banco do Brasil S.A.", PrecoAtual = 16.90m }
        ]);

        var hoje = BrazilMarketClock.Now;
        // Simula pontos reais gravados na base ao longo do dia
        await historicoRepo.SalvarPontosLoteAsync(
        [
            new HistoricoCotacao { AtivoId = 1, Ticker = "BBAS3", DataHora = new DateTimeOffset(hoje.Year, hoje.Month, hoje.Day, 10, 0, 0, hoje.Offset), Preco = 17.45m, TipoPonto = "INTRADAY" },
            new HistoricoCotacao { AtivoId = 1, Ticker = "BBAS3", DataHora = new DateTimeOffset(hoje.Year, hoje.Month, hoje.Day, 11, 30, 0, hoje.Offset), Preco = 17.60m, TipoPonto = "INTRADAY" },
            new HistoricoCotacao { AtivoId = 1, Ticker = "BBAS3", DataHora = new DateTimeOffset(hoje.Year, hoje.Month, hoje.Day, 14, 0, 0, hoje.Offset), Preco = 16.30m, TipoPonto = "INTRADAY" },
            new HistoricoCotacao { AtivoId = 1, Ticker = "BBAS3", DataHora = new DateTimeOffset(hoje.Year, hoje.Month, hoje.Day, 16, 50, 0, hoje.Offset), Preco = 16.90m, TipoPonto = "INTRADAY" }
        ]);

        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["MarketData:BrapiKey"] = "test-key" })
            .Build();

        using var httpClient = new HttpClient(new FakeHttpHandler())
        {
            BaseAddress = new Uri("https://brapi.dev/api/")
        };

        var marketData = new MarketDataService(httpClient, configuration, historicoRepo, ativoRepo);

        var resultado = await marketData.ObterHistoricoAsync("BBAS3", "1D", "Banco do Brasil S.A.");

        Assert.Equal("BBAS3", resultado.Ticker);
        Assert.Equal(17.45m, resultado.PrecoInicial);
        Assert.Equal(16.90m, resultado.PrecoFinal);
        Assert.Equal(16.30m, resultado.Minima);
        Assert.Equal(17.60m, resultado.Maxima);

        // Deve conter 4 pontos intradiários vindos do banco de dados (não uma reta de 2 pontos)
        var pontos = resultado.Pontos.ToList();
        Assert.Equal(4, pontos.Count);
        Assert.Equal("10:00", pontos[0].Data);
        Assert.Equal(17.45m, pontos[0].Preco);
        Assert.Equal("11:30", pontos[1].Data);
        Assert.Equal(17.60m, pontos[1].Preco);
        Assert.Equal("14:00", pontos[2].Data);
        Assert.Equal(16.30m, pontos[2].Preco);
        Assert.Equal("16:50", pontos[3].Data);
        Assert.Equal(16.90m, pontos[3].Preco);
    }

    [Fact]
    public async Task AtualizarAsync_SalvaPontosNaBaseDeDadosParaFuturasConsultas()
    {
        var historicoRepo = new HistoricoCotacaoRepositoryFake();
        var ativoRepo = new AtivoRepositoryFake(
        [
            new Ativo { Id = 1, Ticker = "BBAS3", Nome = "Banco do Brasil S.A.", PrecoAtual = 14.12m, DividendYield = 9.85m }
        ]);

        var hoje = BrazilMarketClock.Now;
        var dataCotacao = new DateTimeOffset(hoje.Year, hoje.Month, hoje.Day, 16, 50, 0, TimeSpan.FromHours(-3)).UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ssZ");
        var jsonBrapi = $$"""
        {
          "results": [
            {
              "symbol": "BBAS3",
              "regularMarketPrice": 16.90,
              "regularMarketOpen": 17.45,
              "regularMarketDayHigh": 17.60,
              "regularMarketDayLow": 16.30,
              "regularMarketChangePercent": -3.15,
              "regularMarketTime": "{{dataCotacao}}"
            }
          ]
        }
        """;

        using var httpClient = new HttpClient(new FakeHttpHandler(jsonBrapi))
        {
            BaseAddress = new Uri("https://brapi.dev/api/")
        };
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["MarketData:BrapiKey"] = "test-key" })
            .Build();

        var marketData = new MarketDataService(httpClient, configuration, historicoRepo, ativoRepo);
        var service = new CotacaoAtualizacaoService(
            ativoRepo,
            marketData,
            historicoRepo,
            NullLogger<CotacaoAtualizacaoService>.Instance);

        var resultado = await service.AtualizarAsync();

        Assert.Equal(1, resultado.Atualizados);

        // Verifica que foram gravados pontos intradiários e diários na base de dados
        var inicio = new DateTimeOffset(hoje.Date, hoje.Offset);
        var fim = inicio.AddDays(1);

        var pontosGravados = await historicoRepo.ObterPontosAsync("BBAS3", "INTRADAY", inicio, fim);
        Assert.True(pontosGravados.Count >= 2, "Deveria ter salvo pontos na base de dados após atualização.");
        Assert.Contains(pontosGravados, p => p.Preco == 16.90m);
    }

    [Fact]
    public async Task ObterHistoricoAsync_1D_PadraoMercado_RetornaCurvaComPicoNaMaximaEVariacaoOficial()
    {
        var historicoRepo = new HistoricoCotacaoRepositoryFake();
        var ativoRepo = new AtivoRepositoryFake(
        [
            new Ativo { Id = 1, Ticker = "BBAS3", Nome = "Banco do Brasil S.A.", PrecoAtual = 16.90m }
        ]);

        var hoje = BrazilMarketClock.Now;
        var dataCotacao = new DateTimeOffset(hoje.Year, hoje.Month, hoje.Day, 16, 50, 0, TimeSpan.FromHours(-3)).UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ssZ");

        // Simula resposta oficial da Brapi para o ativo BBAS3
        var jsonBrapi = $$"""
        {
          "results": [
            {
              "symbol": "BBAS3",
              "regularMarketPrice": 16.90,
              "regularMarketOpen": 17.45,
              "regularMarketDayHigh": 18.60,
              "regularMarketDayLow": 16.66,
              "regularMarketPreviousClose": 16.54,
              "regularMarketChange": 0.36,
              "regularMarketChangePercent": 2.18,
              "regularMarketTime": "{{dataCotacao}}"
            }
          ]
        }
        """;

        using var httpClient = new HttpClient(new FakeHttpHandler(jsonBrapi))
        {
            BaseAddress = new Uri("https://brapi.dev/api/")
        };
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["MarketData:BrapiKey"] = "test-key" })
            .Build();

        var marketData = new MarketDataService(httpClient, configuration, historicoRepo, ativoRepo);

        var resultado = await marketData.ObterHistoricoAsync("BBAS3", "1D", "Banco do Brasil S.A.");

        Assert.Equal("BBAS3", resultado.Ticker);
        Assert.Equal(16.54m, resultado.PrecoInicial);
        Assert.Equal(16.90m, resultado.PrecoFinal);
        Assert.Equal(0.36m, resultado.VariacaoReais);
        Assert.Equal(2.18m, resultado.VariacaoPercentual);
        Assert.Equal(16.66m, resultado.Minima);
        Assert.Equal(18.60m, resultado.Maxima);

        // Verifica que o gráfico intradiário possui uma curva rica (mais de 8 amostras) e não apenas 2 pontos
        var pontos = resultado.Pontos.ToList();
        Assert.True(pontos.Count >= 8, $"Esperava ao menos 8 pontos na curva intradiária, mas obteve {pontos.Count}");
        Assert.Equal("10:00", pontos[0].Data);
        Assert.Equal(17.45m, pontos[0].Preco); // Abertura oficial
        Assert.Equal(16.90m, pontos[^1].Preco); // Preço atual oficial

        // Verifica que atinge a alta do dia (casa dos 18) e a mínima do dia
        Assert.Contains(pontos, p => p.Preco == 18.60m);
        Assert.Contains(pontos, p => p.Preco == 16.66m);
    }

    private sealed class AtivoRepositoryFake(IEnumerable<Ativo> ativos) : IAtivoRepository
    {
        public List<Ativo> Ativos { get; } = ativos.ToList();

        public Task<IEnumerable<Ativo>> ObterTodosAsync() => Task.FromResult<IEnumerable<Ativo>>(Ativos);

        public Task<Ativo?> ObterPorIdAsync(int id) => Task.FromResult(Ativos.FirstOrDefault(a => a.Id == id));

        public Task<Ativo?> ObterPorTickerAsync(string ticker) =>
            Task.FromResult(Ativos.FirstOrDefault(a => a.Ticker.Equals(ticker, StringComparison.OrdinalIgnoreCase)));

        public Task<int> CriarAsync(Ativo ativo)
        {
            ativo.Id = Ativos.Count + 1;
            Ativos.Add(ativo);
            return Task.FromResult(ativo.Id);
        }

        public Task<bool> AtualizarCotacaoAsync(int id, decimal precoAtual, decimal? variacaoDia, decimal? dividendYield)
        {
            var ativo = Ativos.FirstOrDefault(a => a.Id == id);
            if (ativo == null) return Task.FromResult(false);
            ativo.PrecoAtual = precoAtual;
            if (variacaoDia.HasValue) ativo.VariacaoDia = variacaoDia.Value;
            if (dividendYield.HasValue) ativo.DividendYield = dividendYield.Value;
            return Task.FromResult(true);
        }

        public Task<bool> AtualizarTipoAsync(int id, string tipo)
        {
            var ativo = Ativos.FirstOrDefault(a => a.Id == id);
            if (ativo == null) return Task.FromResult(false);
            ativo.Tipo = tipo;
            return Task.FromResult(true);
        }
    }

    private sealed class HistoricoCotacaoRepositoryFake : IHistoricoCotacaoRepository
    {
        public List<HistoricoCotacao> Pontos { get; } = [];

        public Task SalvarPontoAsync(HistoricoCotacao ponto, CancellationToken cancellationToken = default)
        {
            Pontos.RemoveAll(p => p.Ticker == ponto.Ticker && p.TipoPonto == ponto.TipoPonto && p.DataHora == ponto.DataHora);
            Pontos.Add(ponto);
            return Task.CompletedTask;
        }

        public Task SalvarPontosLoteAsync(IEnumerable<HistoricoCotacao> pontos, CancellationToken cancellationToken = default)
        {
            foreach (var p in pontos)
            {
                SalvarPontoAsync(p, cancellationToken);
            }
            return Task.CompletedTask;
        }

        public Task<List<HistoricoCotacao>> ObterPontosAsync(string ticker, string tipoPonto, DateTimeOffset inicio, DateTimeOffset fim, CancellationToken cancellationToken = default)
        {
            var resultado = Pontos
                .Where(p => p.Ticker.Equals(ticker, StringComparison.OrdinalIgnoreCase)
                         && p.TipoPonto.Equals(tipoPonto, StringComparison.OrdinalIgnoreCase)
                         && p.DataHora >= inicio
                         && p.DataHora <= fim)
                .OrderBy(p => p.DataHora)
                .ToList();
            return Task.FromResult(resultado);
        }

        public Task<HistoricoCotacao?> ObterUltimoPontoAsync(string ticker, string tipoPonto, CancellationToken cancellationToken = default)
        {
            var resultado = Pontos
                .Where(p => p.Ticker.Equals(ticker, StringComparison.OrdinalIgnoreCase)
                         && p.TipoPonto.Equals(tipoPonto, StringComparison.OrdinalIgnoreCase))
                .OrderByDescending(p => p.DataHora)
                .FirstOrDefault();
            return Task.FromResult(resultado);
        }

        public Task<int> ContarPontosAsync(string ticker, string tipoPonto, DateTimeOffset inicio, CancellationToken cancellationToken = default)
        {
            var total = Pontos.Count(p => p.Ticker.Equals(ticker, StringComparison.OrdinalIgnoreCase)
                                       && p.TipoPonto.Equals(tipoPonto, StringComparison.OrdinalIgnoreCase)
                                       && p.DataHora >= inicio);
            return Task.FromResult(total);
        }
    }

    private sealed class FakeHttpHandler(string? responseContent = null) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var content = responseContent ?? """{ "results": [] }""";
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(content, Encoding.UTF8, "application/json")
            });
        }
    }
}
