using System.Collections.Concurrent;
using InvestirGo.API.Application.DTOs;
using InvestirGo.API.Application.Interfaces;
using InvestirGo.API.Domain.Entities;

namespace InvestirGo.API.Infrastructure.Services;

public sealed class CotacaoAtualizacaoService
{
    private const int MaximoConsultasSimultaneas = 4;
    private static readonly SemaphoreSlim AtualizacaoGlobal = new(1, 1);

    private readonly IAtivoRepository _ativoRepository;
    private readonly MarketDataService _marketData;
    private readonly IHistoricoCotacaoRepository? _historicoRepository;
    private readonly ILogger<CotacaoAtualizacaoService> _logger;

    public CotacaoAtualizacaoService(
        IAtivoRepository ativoRepository,
        MarketDataService marketData,
        IHistoricoCotacaoRepository historicoRepository,
        ILogger<CotacaoAtualizacaoService> logger)
    {
        _ativoRepository = ativoRepository;
        _marketData = marketData;
        _historicoRepository = historicoRepository;
        _logger = logger;
    }

    public CotacaoAtualizacaoService(
        IAtivoRepository ativoRepository,
        MarketDataService marketData,
        ILogger<CotacaoAtualizacaoService> logger)
        : this(ativoRepository, marketData, null!, logger)
    {
    }

    public async Task<AtualizacaoCotacoesDto> AtualizarAsync(
        IEnumerable<string>? tickers = null,
        CancellationToken cancellationToken = default)
    {
        await AtualizacaoGlobal.WaitAsync(cancellationToken);
        try
        {
            var filtro = tickers?
                .Where(ticker => !string.IsNullOrWhiteSpace(ticker))
                .Select(ticker => ticker.Trim().ToUpperInvariant())
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            var ativos = (await _ativoRepository.ObterTodosAsync())
                .Where(ativo => filtro is null || filtro.Contains(ativo.Ticker))
                .ToList();

            var atualizados = 0;
            var falhas = new ConcurrentBag<string>();

            await Parallel.ForEachAsync(
                ativos,
                new ParallelOptions
                {
                    MaxDegreeOfParallelism = MaximoConsultasSimultaneas,
                    CancellationToken = cancellationToken
                },
                async (ativo, token) =>
                {
                    try
                    {
                        var cotacao = await _marketData.ObterDadosCompletosAsync(ativo.Ticker, token);
                        if (cotacao.RegularMarketPrice <= 0)
                            throw new MarketDataException("A fonte retornou um preço inválido.");

                        var variacao = cotacao.RegularMarketChangePercent;
                        if (variacao == 0 && cotacao.RegularMarketOpen > 0)
                        {
                            variacao = (cotacao.RegularMarketPrice - cotacao.RegularMarketOpen)
                                / cotacao.RegularMarketOpen * 100m;
                        }

                        var persistiu = await _ativoRepository.AtualizarCotacaoAsync(
                            ativo.Id,
                            Math.Round(cotacao.RegularMarketPrice, 2),
                            Math.Round(variacao, 4),
                            ativo.DividendYield);

                        if (persistiu)
                        {
                            Interlocked.Increment(ref atualizados);
                            if (_historicoRepository != null)
                            {
                                await SalvarHistoricoCotacaoAsync(ativo, cotacao, variacao, token);
                            }
                        }
                        else
                        {
                            falhas.Add(ativo.Ticker);
                        }
                    }
                    catch (OperationCanceledException) when (token.IsCancellationRequested)
                    {
                        throw;
                    }
                    catch (Exception ex)
                    {
                        falhas.Add(ativo.Ticker);
                        _logger.LogWarning(ex, "Falha ao atualizar {Ticker}; valor anterior preservado.", ativo.Ticker);
                    }
                });

            var resultado = new AtualizacaoCotacoesDto(
                ativos.Count,
                atualizados,
                falhas.OrderBy(ticker => ticker).ToArray(),
                DateTimeOffset.UtcNow);

            _logger.LogInformation(
                "Cotações consultadas sob demanda: {Atualizados}/{Total}; falhas: {Falhas}.",
                resultado.Atualizados,
                resultado.TotalConsultados,
                resultado.Falhas.Count);

            return resultado;
        }
        finally
        {
            AtualizacaoGlobal.Release();
        }
    }

    private async Task SalvarHistoricoCotacaoAsync(
        Ativo ativo,
        BrapiResult cotacao,
        decimal variacao,
        CancellationToken cancellationToken)
    {
        if (_historicoRepository == null) return;
        var agora = cotacao.RegularMarketTime.HasValue
            ? BrazilMarketClock.Convert(cotacao.RegularMarketTime.Value)
            : BrazilMarketClock.Now;

        var preco = Math.Round(cotacao.RegularMarketPrice, 2);
        var lista = new List<HistoricoCotacao>();

        // Ponto intradiário da leitura atual
        lista.Add(new HistoricoCotacao
        {
            AtivoId = ativo.Id,
            Ticker = ativo.Ticker.ToUpperInvariant(),
            DataHora = agora,
            Preco = preco,
            Variacao = Math.Round(variacao, 4),
            Abertura = cotacao.RegularMarketOpen > 0 ? cotacao.RegularMarketOpen : null,
            Minima = cotacao.RegularMarketDayLow > 0 ? cotacao.RegularMarketDayLow : null,
            Maxima = cotacao.RegularMarketDayHigh > 0 ? cotacao.RegularMarketDayHigh : null,
            TipoPonto = "INTRADAY"
        });

        // Ponto diário consolidado para este dia
        var dataDiaria = new DateTimeOffset(agora.Date, TimeSpan.FromHours(-3));
        lista.Add(new HistoricoCotacao
        {
            AtivoId = ativo.Id,
            Ticker = ativo.Ticker.ToUpperInvariant(),
            DataHora = dataDiaria,
            Preco = preco,
            Variacao = Math.Round(variacao, 4),
            Abertura = cotacao.RegularMarketOpen > 0 ? cotacao.RegularMarketOpen : null,
            Minima = cotacao.RegularMarketDayLow > 0 ? cotacao.RegularMarketDayLow : null,
            Maxima = cotacao.RegularMarketDayHigh > 0 ? cotacao.RegularMarketDayHigh : null,
            TipoPonto = "DIARIO"
        });

        // Se houver abertura informada, garante ponto de abertura (10:00)
        if (cotacao.RegularMarketOpen > 0)
        {
            var dataAbertura = new DateTimeOffset(agora.Year, agora.Month, agora.Day, 10, 0, 0, agora.Offset);
            if (agora > dataAbertura.AddMinutes(5))
            {
                lista.Add(new HistoricoCotacao
                {
                    AtivoId = ativo.Id,
                    Ticker = ativo.Ticker.ToUpperInvariant(),
                    DataHora = dataAbertura,
                    Preco = Math.Round(cotacao.RegularMarketOpen, 2),
                    Variacao = 0m,
                    Abertura = cotacao.RegularMarketOpen,
                    TipoPonto = "INTRADAY"
                });
            }
        }

        // Pontos intermediários de máxima e mínima para curva visual real
        if (cotacao.RegularMarketDayHigh > 0 &&
            cotacao.RegularMarketDayHigh != cotacao.RegularMarketOpen &&
            cotacao.RegularMarketDayHigh != preco)
        {
            var dataMaxima = new DateTimeOffset(agora.Year, agora.Month, agora.Day, 11, 30, 0, agora.Offset);
            if (agora > dataMaxima.AddMinutes(15))
            {
                var varMax = cotacao.RegularMarketOpen > 0
                    ? (cotacao.RegularMarketDayHigh - cotacao.RegularMarketOpen) / cotacao.RegularMarketOpen * 100m
                    : 0m;
                lista.Add(new HistoricoCotacao
                {
                    AtivoId = ativo.Id,
                    Ticker = ativo.Ticker.ToUpperInvariant(),
                    DataHora = dataMaxima,
                    Preco = Math.Round(cotacao.RegularMarketDayHigh, 2),
                    Variacao = Math.Round(varMax, 4),
                    Maxima = cotacao.RegularMarketDayHigh,
                    TipoPonto = "INTRADAY"
                });
            }
        }

        if (cotacao.RegularMarketDayLow > 0 &&
            cotacao.RegularMarketDayLow != cotacao.RegularMarketOpen &&
            cotacao.RegularMarketDayLow != preco)
        {
            var dataMinima = new DateTimeOffset(agora.Year, agora.Month, agora.Day, 14, 0, 0, agora.Offset);
            if (agora > dataMinima.AddMinutes(15))
            {
                var varMin = cotacao.RegularMarketOpen > 0
                    ? (cotacao.RegularMarketDayLow - cotacao.RegularMarketOpen) / cotacao.RegularMarketOpen * 100m
                    : 0m;
                lista.Add(new HistoricoCotacao
                {
                    AtivoId = ativo.Id,
                    Ticker = ativo.Ticker.ToUpperInvariant(),
                    DataHora = dataMinima,
                    Preco = Math.Round(cotacao.RegularMarketDayLow, 2),
                    Variacao = Math.Round(varMin, 4),
                    Minima = cotacao.RegularMarketDayLow,
                    TipoPonto = "INTRADAY"
                });
            }
        }

        await _historicoRepository.SalvarPontosLoteAsync(lista, cancellationToken);
    }
}
