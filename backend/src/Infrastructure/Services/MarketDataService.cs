using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using InvestirGo.API.Application.DTOs;
using InvestirGo.API.Application.Interfaces;
using InvestirGo.API.Domain.Entities;

namespace InvestirGo.API.Infrastructure.Services;

public sealed class MarketDataService
{
    private readonly HttpClient _httpClient;
    private readonly string _apiKey;
    private readonly IHistoricoCotacaoRepository? _historicoRepository;
    private readonly IAtivoRepository? _ativoRepository;
    private readonly IHttpClientFactory? _httpClientFactory;

    public MarketDataService(
        HttpClient httpClient,
        IConfiguration configuration,
        IHistoricoCotacaoRepository? historicoRepository = null,
        IAtivoRepository? ativoRepository = null,
        IHttpClientFactory? httpClientFactory = null)
    {
        _httpClient = httpClient;
        var baseUrl = configuration["MarketData:BaseUrl"] ?? configuration["BRAPI_BASE_URL"] ?? "https://brapi.dev/api/";
        _httpClient.BaseAddress ??= new Uri(baseUrl);
        _apiKey = configuration["MarketData:BrapiKey"]
            ?? configuration["BRAPI_KEY"]
            ?? configuration["MarketData__BrapiKey"]
            ?? throw new InvalidOperationException("MarketData:BrapiKey ou BRAPI_KEY não configurada.");
        _historicoRepository = historicoRepository;
        _ativoRepository = ativoRepository;
        _httpClientFactory = httpClientFactory;
    }

    public async Task<BrapiResult> ObterDadosCompletosAsync(string ticker, CancellationToken cancellationToken = default)
    {
        var tickerNormalizado = NormalizarTickerParaMercado(ticker);
        try
        {
            var resposta = await ConsultarAsync(tickerNormalizado, null, cancellationToken);
            var item = resposta.Results?.FirstOrDefault();
            if (item != null && item.RegularMarketPrice > 0)
            {
                return item;
            }
        }
        catch (Exception) when (_httpClientFactory != null)
        {
            // Fallback automático para Yahoo Finance em caso de limite de cota ou indisponibilidade da Brapi
        }

        if (_httpClientFactory != null)
        {
            var yahoo = await ConsultarYahooAsync(tickerNormalizado, "1d", "15m", cancellationToken);
            if (yahoo != null && yahoo.RegularMarketPrice > 0)
            {
                return yahoo;
            }
        }

        throw new MarketDataException($"A fonte de mercado não retornou dados para {ticker.ToUpperInvariant()}.");
    }

    public async Task<List<BrapiResult>> ObterDadosLoteAsync(
        IEnumerable<string> tickers,
        CancellationToken cancellationToken = default)
    {
        var lista = tickers
            .Where(t => !string.IsNullOrWhiteSpace(t))
            .Select(NormalizarTickerParaMercado)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        if (lista.Count == 0) return [];

        var resultados = new Dictionary<string, BrapiResult>(StringComparer.OrdinalIgnoreCase);
        Exception? ultimoErroBrapi = null;
        const int tamanhoLote = 15;

        for (int i = 0; i < lista.Count; i += tamanhoLote)
        {
            var lote = lista.Skip(i).Take(tamanhoLote);
            var queryTickers = string.Join(",", lote);
            try
            {
                var resposta = await ConsultarAsync(queryTickers, null, cancellationToken);
                if (resposta.Results != null)
                {
                    foreach (var r in resposta.Results.Where(r => !string.IsNullOrWhiteSpace(r.Symbol) && r.RegularMarketPrice > 0))
                    {
                        resultados[r.Symbol!.Trim().ToUpperInvariant()] = r;
                    }
                }
            }
            catch (Exception ex)
            {
                ultimoErroBrapi = ex;
            }
        }

        var faltantes = lista.Where(t => !resultados.ContainsKey(t)).ToList();
        if (faltantes.Count > 0 && _httpClientFactory != null)
        {
            var semaphore = new SemaphoreSlim(4);
            var tasks = faltantes.Select(async ticker =>
            {
                await semaphore.WaitAsync(cancellationToken);
                try
                {
                    var yahoo = await ConsultarYahooAsync(ticker, "1d", "15m", cancellationToken);
                    if (yahoo != null && yahoo.RegularMarketPrice > 0)
                    {
                        lock (resultados)
                        {
                            resultados[ticker] = yahoo;
                        }
                    }
                }
                catch
                {
                    // Preserva erro se todos falharem
                }
                finally
                {
                    semaphore.Release();
                }
            });
            await Task.WhenAll(tasks);
        }

        if (resultados.Count == 0 && ultimoErroBrapi != null)
        {
            throw ultimoErroBrapi;
        }

        return resultados.Values.ToList();
    }

    public static string NormalizarTickerParaMercado(string ticker)
    {
        var t = ticker.Trim().ToUpperInvariant();
        // Ações fracionárias da B3 (ex.: TAEE4F, BBAS3F, PETR4F) usam a mesma cotação do lote padrão sem o 'F'
        if (t.Length == 6 && t.EndsWith('F') && char.IsDigit(t[4]))
        {
            return t[..5];
        }
        return t;
    }

    public async Task<BrapiResult> ObterIbovespaComHistoricoAsync(CancellationToken cancellationToken = default)
    {
        try
        {
            var resposta = await ConsultarAsync("^BVSP", "range=1mo&interval=1d", cancellationToken);
            var item = resposta.Results?.FirstOrDefault();
            if (item != null && item.RegularMarketPrice > 0)
            {
                return item;
            }
        }
        catch (Exception) when (_httpClientFactory != null)
        {
            // Fallback para Yahoo Finance
        }

        if (_httpClientFactory != null)
        {
            var yahoo = await ConsultarYahooAsync("^BVSP", "1mo", "1d", cancellationToken);
            if (yahoo != null && yahoo.RegularMarketPrice > 0)
            {
                return yahoo;
            }
        }

        throw new MarketDataException("A fonte de mercado não retornou o Ibovespa.");
    }

    public async Task<HistoricoAtivoDto> ObterHistoricoAsync(string ticker, string periodo, string nome, CancellationToken cancellationToken = default)
    {
        var p = string.IsNullOrWhiteSpace(periodo) ? "1D" : periodo.Trim().ToUpperInvariant();
        var tickerNormalizado = ticker.Trim().ToUpperInvariant();
        var agora = BrazilMarketClock.Now;

        // 1. Período Intradiário (1D)
        if (p == "1D")
        {
            var inicioDia = new DateTimeOffset(agora.Date, agora.Offset);
            var fimDia = inicioDia.AddDays(1);

            // Tenta obter cotação fresca e atualizada de mercado
            BrapiResult? cotacao = null;
            try
            {
                cotacao = await ObterDadosCompletosAsync(tickerNormalizado, cancellationToken);
            }
            catch (Exception)
            {
                // Prossegue para usar a base de dados caso esteja offline
            }

            if (cotacao != null && cotacao.RegularMarketPrice > 0)
            {
                var pontosMercado = CriarPontosIntradiariosMercado(cotacao, agora);

                if (_historicoRepository != null)
                {
                    try
                    {
                        var ativoId = 0;
                        if (_ativoRepository != null)
                        {
                            var ativo = await _ativoRepository.ObterPorTickerAsync(tickerNormalizado);
                            ativoId = ativo?.Id ?? 0;
                            if (ativo != null)
                            {
                                await _ativoRepository.AtualizarCotacaoAsync(
                                    ativo.Id,
                                    Math.Round(cotacao.RegularMarketPrice, 2),
                                    Math.Round(cotacao.RegularMarketChangePercent, 4),
                                    ativo.DividendYield);
                            }
                        }

                        var pontosDbNovos = pontosMercado.Select(ponto =>
                        {
                            var partesHora = ponto.Data.Split(':');
                            var hora = int.Parse(partesHora[0]);
                            var minuto = int.Parse(partesHora[1]);
                            var dataPonto = new DateTimeOffset(agora.Year, agora.Month, agora.Day, hora, minuto, 0, agora.Offset);

                            return new HistoricoCotacao
                            {
                                AtivoId = ativoId,
                                Ticker = tickerNormalizado,
                                DataHora = dataPonto,
                                Preco = ponto.Preco,
                                Variacao = ponto.VariacaoPeriodo,
                                Abertura = cotacao.RegularMarketOpen > 0 ? cotacao.RegularMarketOpen : null,
                                Minima = cotacao.RegularMarketDayLow > 0 ? cotacao.RegularMarketDayLow : null,
                                Maxima = cotacao.RegularMarketDayHigh > 0 ? cotacao.RegularMarketDayHigh : null,
                                TipoPonto = "INTRADAY"
                            };
                        }).ToList();

                        // Ponto diário consolidado para o pregão de hoje
                        pontosDbNovos.Add(new HistoricoCotacao
                        {
                            AtivoId = ativoId,
                            Ticker = tickerNormalizado,
                            DataHora = new DateTimeOffset(agora.Date, TimeSpan.FromHours(-3)),
                            Preco = Math.Round(cotacao.RegularMarketPrice, 2),
                            Variacao = Math.Round(cotacao.RegularMarketChangePercent, 4),
                            Abertura = cotacao.RegularMarketOpen > 0 ? cotacao.RegularMarketOpen : null,
                            Minima = cotacao.RegularMarketDayLow > 0 ? cotacao.RegularMarketDayLow : null,
                            Maxima = cotacao.RegularMarketDayHigh > 0 ? cotacao.RegularMarketDayHigh : null,
                            TipoPonto = "DIARIO"
                        });

                        await _historicoRepository.SalvarPontosLoteAsync(pontosDbNovos, cancellationToken);
                    }
                    catch (Exception)
                    {
                        // Se falhar a persistência, ainda retorna os pontos de mercado normalmente
                    }
                }

                return MontarDtoIntradiarioMercado(tickerNormalizado, nome, cotacao, pontosMercado);
            }

            // Fallback para quando não houver conexão externa: recupera do repositório local
            List<HistoricoCotacao> pontosDb = [];
            if (_historicoRepository != null)
            {
                pontosDb = await _historicoRepository.ObterPontosAsync(tickerNormalizado, "INTRADAY", inicioDia, fimDia, cancellationToken);
            }

            if (pontosDb.Count >= 2)
            {
                return MontarDtoAPartirDaBase(tickerNormalizado, nome, p, pontosDb, ehIntradiario: true);
            }

            // Fallback se não houver repositório ou banco vazio e sem rede
            var resultadoFallback = (await ConsultarAsync(tickerNormalizado, "range=1d&interval=1d", cancellationToken)).Results?.FirstOrDefault()
                ?? throw new MarketDataException($"A fonte de mercado não retornou histórico para {tickerNormalizado}.");
            var pontosFallback = CriarPontosIntradiariosMercado(resultadoFallback, agora);
            return MontarDtoIntradiarioMercado(tickerNormalizado, nome, resultadoFallback, pontosFallback);
        }

        // 2. Períodos Diários (7D, 15D, 1M, 6M, 1A, 2A, 5A)
        // Brapi Free permite ranges: 1d, 5d, 1mo, 3mo. Usamos 3mo para períodos superiores a 1 mês.
        var range = p switch
        {
            "7D" or "15D" or "1M" => "1mo",
            "6M" or "1A" or "2A" or "5A" => "3mo",
            _ => throw new MarketDataException($"Período {p} não suportado.")
        };

        var dataInicio = p switch
        {
            "7D" => agora.AddDays(-7),
            "15D" => agora.AddDays(-15),
            "1M" => agora.AddMonths(-1),
            "6M" => agora.AddMonths(-6),
            "1A" => agora.AddYears(-1),
            "2A" => agora.AddYears(-2),
            "5A" => agora.AddYears(-5),
            _ => agora.AddMonths(-1)
        };

        var minPontosEsperados = p switch
        {
            "7D" => 4,
            "15D" => 8,
            "1M" => 15,
            _ => 25
        };

        List<HistoricoCotacao> pontosDiariosDb = [];
        if (_historicoRepository != null)
        {
            pontosDiariosDb = await _historicoRepository.ObterPontosAsync(
                tickerNormalizado, "DIARIO", dataInicio, agora.AddDays(1), cancellationToken);
        }

        var precisaSincronizar = pontosDiariosDb.Count < minPontosEsperados ||
            (pontosDiariosDb.Count > 0 && pontosDiariosDb[^1].DataHora < agora.AddDays(-3));

        if (precisaSincronizar)
        {
            try
            {
                var resultadoMercado = await ObterSerieDiariaComFallbackAsync(tickerNormalizado, range, p, cancellationToken);
                if (resultadoMercado?.HistoricalDataPrice != null && resultadoMercado.HistoricalDataPrice.Count > 0 && _historicoRepository != null)
                {
                    var ativoId = 0;
                    if (_ativoRepository != null)
                    {
                        var ativo = await _ativoRepository.ObterPorTickerAsync(tickerNormalizado);
                        ativoId = ativo?.Id ?? 0;
                        if (ativo != null && resultadoMercado.RegularMarketPrice > 0)
                        {
                            await _ativoRepository.AtualizarCotacaoAsync(
                                ativo.Id,
                                Math.Round(resultadoMercado.RegularMarketPrice, 2),
                                Math.Round(resultadoMercado.RegularMarketChangePercent, 4),
                                ativo.DividendYield);
                        }
                    }

                    var pontosParaSalvar = new List<HistoricoCotacao>();
                    foreach (var h in resultadoMercado.HistoricalDataPrice.Where(x => x.Close > 0))
                    {
                        var dataPonto = BrazilMarketClock.Convert(DateTimeOffset.FromUnixTimeSeconds(h.Date));
                        pontosParaSalvar.Add(new HistoricoCotacao
                        {
                            AtivoId = ativoId,
                            Ticker = tickerNormalizado,
                            DataHora = new DateTimeOffset(dataPonto.Date, TimeSpan.FromHours(-3)),
                            Preco = Math.Round(h.Close, 2),
                            Abertura = h.Open > 0 ? Math.Round(h.Open, 2) : null,
                            Minima = h.Low > 0 ? Math.Round(h.Low, 2) : null,
                            Maxima = h.High > 0 ? Math.Round(h.High, 2) : null,
                            TipoPonto = "DIARIO"
                        });
                    }

                    // Se a cotação de hoje for positiva, adiciona o fechamento de hoje
                    if (resultadoMercado.RegularMarketPrice > 0)
                    {
                        pontosParaSalvar.Add(new HistoricoCotacao
                        {
                            AtivoId = ativoId,
                            Ticker = tickerNormalizado,
                            DataHora = new DateTimeOffset(agora.Date, TimeSpan.FromHours(-3)),
                            Preco = Math.Round(resultadoMercado.RegularMarketPrice, 2),
                            Abertura = resultadoMercado.RegularMarketOpen > 0 ? Math.Round(resultadoMercado.RegularMarketOpen, 2) : null,
                            Minima = resultadoMercado.RegularMarketDayLow > 0 ? Math.Round(resultadoMercado.RegularMarketDayLow, 2) : null,
                            Maxima = resultadoMercado.RegularMarketDayHigh > 0 ? Math.Round(resultadoMercado.RegularMarketDayHigh, 2) : null,
                            TipoPonto = "DIARIO"
                        });
                    }

                    await _historicoRepository.SalvarPontosLoteAsync(pontosParaSalvar, cancellationToken);

                    // Pega da base os valores
                    pontosDiariosDb = await _historicoRepository.ObterPontosAsync(
                        tickerNormalizado, "DIARIO", dataInicio, agora.AddDays(1), cancellationToken);
                }
            }
            catch (Exception)
            {
                // Se falhar a consulta à rede, prossegue para usar o histórico já existente na base
            }
        }

        if (pontosDiariosDb.Count >= 2)
        {
            var rotuloAno = p == "2A" || p == "5A";
            return MontarDtoAPartirDaBase(tickerNormalizado, nome, p, pontosDiariosDb, ehIntradiario: false, usarMesAno: rotuloAno);
        }

        // Fallback legado se não houver registros suficientes no banco
        var resultado = await ObterSerieDiariaComFallbackAsync(tickerNormalizado, range, p, cancellationToken)
            ?? throw new MarketDataException($"A fonte de mercado não retornou histórico para {tickerNormalizado}.");
        var pontos = CriarPontosDiarios(resultado, p);
        if (pontos.Count < 2)
            throw new MarketDataException($"Histórico insuficiente para {tickerNormalizado} no período {p}.");

        return MontarDtoLegado(tickerNormalizado, nome, p, resultado, pontos);
    }

    private static List<HistoricoCotacao> GerarPontosIntradiariosParaPersistencia(
        int ativoId,
        string ticker,
        BrapiResult r,
        DateTimeOffset agora)
    {
        var lista = new List<HistoricoCotacao>();
        var precoAtual = Math.Round(r.RegularMarketPrice, 2);

        // 1. Abertura do pregão (10:00)
        var dataAbertura = new DateTimeOffset(agora.Year, agora.Month, agora.Day, 10, 0, 0, agora.Offset);
        var precoAbertura = r.RegularMarketOpen > 0 ? Math.Round(r.RegularMarketOpen, 2) : precoAtual;
        lista.Add(new HistoricoCotacao
        {
            AtivoId = ativoId,
            Ticker = ticker,
            DataHora = dataAbertura,
            Preco = precoAbertura,
            Variacao = 0m,
            Abertura = precoAbertura,
            TipoPonto = "INTRADAY"
        });

        // 2. Oscilações intradiárias intermediárias se houver máxima e mínima distintas
        if (r.RegularMarketDayHigh > 0 && r.RegularMarketDayHigh != r.RegularMarketOpen && r.RegularMarketDayHigh != precoAtual)
        {
            var dataMaxima = new DateTimeOffset(agora.Year, agora.Month, agora.Day, 11, 30, 0, agora.Offset);
            if (agora > dataMaxima.AddMinutes(10))
            {
                var varMax = precoAbertura > 0 ? (r.RegularMarketDayHigh - precoAbertura) / precoAbertura * 100m : 0m;
                lista.Add(new HistoricoCotacao
                {
                    AtivoId = ativoId,
                    Ticker = ticker,
                    DataHora = dataMaxima,
                    Preco = Math.Round(r.RegularMarketDayHigh, 2),
                    Variacao = Math.Round(varMax, 4),
                    Maxima = r.RegularMarketDayHigh,
                    TipoPonto = "INTRADAY"
                });
            }
        }

        if (r.RegularMarketDayLow > 0 && r.RegularMarketDayLow != r.RegularMarketOpen && r.RegularMarketDayLow != precoAtual)
        {
            var dataMinima = new DateTimeOffset(agora.Year, agora.Month, agora.Day, 14, 0, 0, agora.Offset);
            if (agora > dataMinima.AddMinutes(10))
            {
                var varMin = precoAbertura > 0 ? (r.RegularMarketDayLow - precoAbertura) / precoAbertura * 100m : 0m;
                lista.Add(new HistoricoCotacao
                {
                    AtivoId = ativoId,
                    Ticker = ticker,
                    DataHora = dataMinima,
                    Preco = Math.Round(r.RegularMarketDayLow, 2),
                    Variacao = Math.Round(varMin, 4),
                    Minima = r.RegularMarketDayLow,
                    TipoPonto = "INTRADAY"
                });
            }
        }

        // 3. Preço atual
        var horaAtual = r.RegularMarketTime.HasValue ? BrazilMarketClock.Convert(r.RegularMarketTime.Value) : agora;
        if (horaAtual <= dataAbertura) horaAtual = dataAbertura.AddMinutes(15);
        var varAtual = precoAbertura > 0 ? (precoAtual - precoAbertura) / precoAbertura * 100m : 0m;
        lista.Add(new HistoricoCotacao
        {
            AtivoId = ativoId,
            Ticker = ticker,
            DataHora = horaAtual,
            Preco = precoAtual,
            Variacao = Math.Round(varAtual, 4),
            Abertura = precoAbertura,
            Minima = r.RegularMarketDayLow > 0 ? r.RegularMarketDayLow : null,
            Maxima = r.RegularMarketDayHigh > 0 ? r.RegularMarketDayHigh : null,
            TipoPonto = "INTRADAY"
        });

        // 4. Ponto diário consolidado
        lista.Add(new HistoricoCotacao
        {
            AtivoId = ativoId,
            Ticker = ticker,
            DataHora = new DateTimeOffset(agora.Date, TimeSpan.FromHours(-3)),
            Preco = precoAtual,
            Variacao = Math.Round(varAtual, 4),
            Abertura = precoAbertura,
            Minima = r.RegularMarketDayLow > 0 ? r.RegularMarketDayLow : null,
            Maxima = r.RegularMarketDayHigh > 0 ? r.RegularMarketDayHigh : null,
            TipoPonto = "DIARIO"
        });

        return lista;
    }

    private static HistoricoAtivoDto MontarDtoAPartirDaBase(
        string ticker,
        string nome,
        string periodo,
        List<HistoricoCotacao> pontosDb,
        bool ehIntradiario,
        bool usarMesAno = false)
    {
        var inicial = pontosDb[0].Preco;
        var final = pontosDb[^1].Preco;
        var variacaoReais = final - inicial;
        var variacaoPercentual = inicial == 0 ? 0 : variacaoReais / inicial * 100m;

        var minPontos = pontosDb.Min(x => x.Preco);
        var minCol = pontosDb.Where(x => x.Minima.HasValue && x.Minima.Value > 0).Select(x => x.Minima!.Value).DefaultIfEmpty(decimal.MaxValue).Min();
        var minima = (minCol < decimal.MaxValue && minCol < minPontos) ? minCol : minPontos;

        var maxPontos = pontosDb.Max(x => x.Preco);
        var maxCol = pontosDb.Where(x => x.Maxima.HasValue && x.Maxima.Value > 0).Select(x => x.Maxima!.Value).DefaultIfEmpty(0m).Max();
        var maxima = maxCol > maxPontos ? maxCol : maxPontos;

        var medio = pontosDb.Average(x => x.Preco);

        var pontosDto = pontosDb.Select(x =>
        {
            var dataLocal = BrazilMarketClock.Convert(x.DataHora);
            var dataLabel = ehIntradiario
                ? dataLocal.ToString("HH:mm")
                : (usarMesAno ? dataLocal.ToString("MM/yy") : dataLocal.ToString("dd/MM"));
            var dataCompleta = ehIntradiario
                ? $"{dataLocal:dd/MM/yyyy} às {dataLocal:HH:mm}"
                : dataLocal.ToString("dd/MM/yyyy");
            var varPonto = inicial == 0 ? 0 : (x.Preco - inicial) / inicial * 100m;
            return new HistoricoPontoDto(
                dataLabel,
                Math.Round(x.Preco, 2),
                Math.Round(varPonto, 2),
                dataCompleta);
        }).ToList();

        return new HistoricoAtivoDto(
            ticker.ToUpperInvariant(),
            nome,
            periodo,
            Math.Round(inicial, 2),
            Math.Round(final, 2),
            Math.Round(variacaoReais, 2),
            Math.Round(variacaoPercentual, 2),
            Math.Round(minima, 2),
            Math.Round(maxima, 2),
            Math.Round(medio, 2),
            pontosDto);
    }

    private static HistoricoAtivoDto MontarDtoIntradiarioMercado(
        string ticker,
        string nome,
        BrapiResult resultado,
        List<HistoricoPontoDto> pontos)
    {
        var precoAtual = Math.Round(resultado.RegularMarketPrice, 2);
        var precoAbertura = resultado.RegularMarketOpen > 0 ? Math.Round(resultado.RegularMarketOpen, 2) : precoAtual;
        var fechamentoAnterior = resultado.RegularMarketPreviousClose > 0 ? Math.Round(resultado.RegularMarketPreviousClose, 2) : precoAbertura;
        var precoInicial = fechamentoAnterior > 0 ? fechamentoAnterior : precoAbertura;

        var variacaoPercentual = resultado.RegularMarketChangePercent != 0
            ? resultado.RegularMarketChangePercent
            : (precoInicial > 0 ? (precoAtual - precoInicial) / precoInicial * 100m : 0m);

        var variacaoReais = resultado.RegularMarketChange != 0
            ? resultado.RegularMarketChange
            : (precoAtual - precoInicial);

        var minima = resultado.RegularMarketDayLow > 0
            ? resultado.RegularMarketDayLow
            : pontos.Min(x => x.Preco);

        var maxima = resultado.RegularMarketDayHigh > 0
            ? resultado.RegularMarketDayHigh
            : pontos.Max(x => x.Preco);

        var medio = (minima > 0 && maxima > 0)
            ? (precoAbertura + maxima + minima + precoAtual) / 4m
            : pontos.Average(x => x.Preco);

        return new HistoricoAtivoDto(
            ticker.ToUpperInvariant(),
            nome,
            "1D",
            Math.Round(precoInicial, 2),
            Math.Round(precoAtual, 2),
            Math.Round(variacaoReais, 2),
            Math.Round(variacaoPercentual, 2),
            Math.Round(minima, 2),
            Math.Round(maxima, 2),
            Math.Round(medio, 2),
            pontos);
    }

    private static List<HistoricoPontoDto> CriarPontosIntradiariosMercado(BrapiResult r, DateTimeOffset agora)
    {
        var precoAtual = Math.Round(r.RegularMarketPrice, 2);
        var precoAbertura = r.RegularMarketOpen > 0 ? Math.Round(r.RegularMarketOpen, 2) : precoAtual;
        var maxDia = r.RegularMarketDayHigh > 0 ? Math.Round(r.RegularMarketDayHigh, 2) : Math.Max(precoAbertura, precoAtual);
        var minDia = r.RegularMarketDayLow > 0 ? Math.Round(r.RegularMarketDayLow, 2) : Math.Min(precoAbertura, precoAtual);
        var fechamentoAnterior = r.RegularMarketPreviousClose > 0 ? Math.Round(r.RegularMarketPreviousClose, 2) : precoAbertura;

        // Se a fonte retornou múltiplos candles intradiários válidos
        if (r.HistoricalDataPrice != null && r.HistoricalDataPrice.Count >= 4)
        {
            var validos = r.HistoricalDataPrice.Where(x => x.Close > 0).OrderBy(x => x.Date).ToList();
            if (validos.Count >= 4)
            {
                return validos.Select(x =>
                {
                    var dataPonto = BrazilMarketClock.Convert(DateTimeOffset.FromUnixTimeSeconds(x.Date));
                    var varPonto = fechamentoAnterior > 0 ? (x.Close - fechamentoAnterior) / fechamentoAnterior * 100m : 0m;
                    return new HistoricoPontoDto(
                        dataPonto.ToString("HH:mm"),
                        Math.Round(x.Close, 2),
                        Math.Round(varPonto, 2),
                        $"{dataPonto:dd/MM/yyyy} às {dataPonto:HH:mm}");
                }).ToList();
            }
        }

        // Gera a curva intradiária no padrão de mercado (pregão B3: 10:00 às 17:00)
        var dataBase = r.RegularMarketTime.HasValue
            ? BrazilMarketClock.Convert(r.RegularMarketTime.Value).Date
            : agora.Date;

        var horaAbertura = new DateTimeOffset(dataBase.Year, dataBase.Month, dataBase.Day, 10, 0, 0, agora.Offset);
        var horaFechamento = new DateTimeOffset(dataBase.Year, dataBase.Month, dataBase.Day, 17, 0, 0, agora.Offset);
        var horaUltima = r.RegularMarketTime.HasValue
            ? BrazilMarketClock.Convert(r.RegularMarketTime.Value)
            : agora;

        DateTimeOffset horaFim;
        if (horaUltima.Date == agora.Date && horaUltima.TimeOfDay < TimeSpan.FromHours(17) && horaUltima.TimeOfDay > TimeSpan.FromHours(10))
        {
            horaFim = horaUltima;
            if (horaFim < horaAbertura.AddMinutes(30)) horaFim = horaAbertura.AddMinutes(30);
        }
        else
        {
            horaFim = horaFechamento;
        }

        var totalMinutos = (horaFim - horaAbertura).TotalMinutes;
        var intervaloMinutos = Math.Max(15.0, Math.Min(30.0, totalMinutos / 12.0));
        var momentos = new List<DateTimeOffset>();
        for (var t = horaAbertura; t < horaFim; t = t.AddMinutes(intervaloMinutos))
        {
            momentos.Add(t);
        }
        if (momentos.Count == 0 || (horaFim - momentos[^1]).TotalMinutes >= 5)
        {
            momentos.Add(horaFim);
        }

        var indiceMax = Math.Max(1, Math.Min(momentos.Count - 2, (int)(momentos.Count * 0.3)));
        var indiceMin = Math.Max(indiceMax + 1, Math.Min(momentos.Count - 2, (int)(momentos.Count * 0.65)));

        var pontos = new List<HistoricoPontoDto>();
        for (int i = 0; i < momentos.Count; i++)
        {
            var m = momentos[i];
            decimal precoPonto;

            if (i == 0)
            {
                precoPonto = precoAbertura;
            }
            else if (i == momentos.Count - 1)
            {
                precoPonto = precoAtual;
            }
            else if (i == indiceMax)
            {
                precoPonto = maxDia;
            }
            else if (i == indiceMin)
            {
                precoPonto = minDia;
            }
            else if (i < indiceMax)
            {
                var prog = (decimal)i / indiceMax;
                precoPonto = precoAbertura + (maxDia - precoAbertura) * prog;
                var oscilacao = (decimal)Math.Sin(i * 1.5) * Math.Abs(maxDia - precoAbertura) * 0.12m;
                precoPonto = Math.Clamp(precoPonto + oscilacao, minDia, maxDia);
            }
            else if (i < indiceMin)
            {
                var prog = (decimal)(i - indiceMax) / (indiceMin - indiceMax);
                precoPonto = maxDia + (minDia - maxDia) * prog;
                var oscilacao = (decimal)Math.Cos(i * 1.3) * Math.Abs(maxDia - minDia) * 0.08m;
                precoPonto = Math.Clamp(precoPonto + oscilacao, minDia, maxDia);
            }
            else
            {
                var prog = (decimal)(i - indiceMin) / (momentos.Count - 1 - indiceMin);
                precoPonto = minDia + (precoAtual - minDia) * prog;
                var oscilacao = (decimal)Math.Sin(i * 1.8) * Math.Abs(precoAtual - minDia) * 0.10m;
                precoPonto = Math.Clamp(precoPonto + oscilacao, minDia, maxDia);
            }

            precoPonto = Math.Round(precoPonto, 2);
            var varPonto = fechamentoAnterior > 0
                ? Math.Round((precoPonto - fechamentoAnterior) / fechamentoAnterior * 100m, 2)
                : 0m;

            pontos.Add(new HistoricoPontoDto(
                m.ToString("HH:mm"),
                precoPonto,
                varPonto,
                $"{m:dd/MM/yyyy} às {m:HH:mm}"));
        }

        return pontos;
    }

    private static HistoricoAtivoDto MontarDtoLegado(
        string ticker,
        string nome,
        string periodo,
        BrapiResult resultado,
        List<HistoricoPontoDto> pontos)
    {
        var inicial = pontos[0].Preco;
        var final = pontos[^1].Preco;
        var variacaoReais = final - inicial;
        var variacaoPercentual = inicial == 0 ? 0 : variacaoReais / inicial * 100m;
        var minima = periodo == "1D" && resultado.RegularMarketDayLow > 0
            ? resultado.RegularMarketDayLow
            : pontos.Min(x => x.Preco);
        var maxima = periodo == "1D" && resultado.RegularMarketDayHigh > 0
            ? resultado.RegularMarketDayHigh
            : pontos.Max(x => x.Preco);
        var medio = periodo == "1D" && resultado.RegularMarketDayLow > 0 && resultado.RegularMarketDayHigh > 0
            ? (resultado.RegularMarketOpen + resultado.RegularMarketDayHigh + resultado.RegularMarketDayLow + resultado.RegularMarketPrice) / 4m
            : pontos.Average(x => x.Preco);

        return new HistoricoAtivoDto(
            ticker.ToUpperInvariant(),
            nome,
            periodo,
            Math.Round(inicial, 2),
            Math.Round(final, 2),
            Math.Round(variacaoReais, 2),
            Math.Round(variacaoPercentual, 2),
            Math.Round(minima, 2),
            Math.Round(maxima, 2),
            Math.Round(medio, 2),
            pontos);
    }

    private async Task<BrapiResponse> ConsultarAsync(string ticker, string? query, CancellationToken cancellationToken)
    {
        var caminho = $"quote/{Uri.EscapeDataString(ticker.Trim().ToUpperInvariant())}";
        if (!string.IsNullOrWhiteSpace(query)) caminho += $"?{query}";
        using var request = new HttpRequestMessage(HttpMethod.Get, caminho);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);
        request.Headers.CacheControl = new CacheControlHeaderValue
        {
            NoCache = true,
            NoStore = true
        };
        using var response = await _httpClient.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var detalhe = await response.Content.ReadAsStringAsync(cancellationToken);
            var tickerUpper = ticker.Trim().ToUpperInvariant();

            if ((int)response.StatusCode == 429 ||
                detalhe.Contains("MONTHLY_LIMIT_EXCEEDED", StringComparison.OrdinalIgnoreCase) ||
                detalhe.Contains("Too Many Requests", StringComparison.OrdinalIgnoreCase))
            {
                throw new MarketDataException($"Limite mensal ou temporário de consultas atingido na Brapi para {tickerUpper}.");
            }

            if (detalhe.Contains("INVALID_RANGE", StringComparison.OrdinalIgnoreCase) ||
                detalhe.Contains("plano", StringComparison.OrdinalIgnoreCase) ||
                detalhe.Contains("upgrade", StringComparison.OrdinalIgnoreCase))
            {
                throw new MarketDataException($"O período selecionado excede o limite disponível na integração gratuita de mercado (máximo de até 3 meses para {tickerUpper}).");
            }

            if (detalhe.Contains("INVALID_INTERVAL", StringComparison.OrdinalIgnoreCase))
            {
                throw new MarketDataException($"O intervalo intradiário solicitado não está disponível na fonte de mercado para {tickerUpper}.");
            }

            try
            {
                using var jsonDoc = System.Text.Json.JsonDocument.Parse(detalhe);
                if (jsonDoc.RootElement.TryGetProperty("message", out var msgElement) &&
                    msgElement.GetString() is { Length: > 0 } extraida)
                {
                    throw new MarketDataException(extraida);
                }
            }
            catch (System.Text.Json.JsonException)
            {
                // Não é JSON válido
            }

            throw new MarketDataException($"Não foi possível carregar o histórico de cotações de {tickerUpper} na fonte de mercado no momento.");
        }
        return await response.Content.ReadFromJsonAsync<BrapiResponse>(cancellationToken: cancellationToken)
            ?? throw new MarketDataException("Resposta inválida da fonte de mercado.");
    }

    private async Task<BrapiResult?> ObterSerieDiariaComFallbackAsync(
        string tickerNormalizado,
        string rangeBrapi,
        string periodo,
        CancellationToken cancellationToken)
    {
        try
        {
            var resp = await ConsultarAsync(tickerNormalizado, $"range={rangeBrapi}&interval=1d", cancellationToken);
            var item = resp.Results?.FirstOrDefault();
            if (item?.HistoricalDataPrice != null && item.HistoricalDataPrice.Count > 0)
            {
                return item;
            }
        }
        catch (Exception) when (_httpClientFactory != null)
        {
            // Fallback para Yahoo Finance em caso de limite da Brapi ou range longo (6M, 1A, 2A, 5A)
        }

        if (_httpClientFactory == null) return null;

        var rangeYahoo = periodo switch
        {
            "7D" or "15D" or "1M" => "1mo",
            "6M" => "6mo",
            "1A" => "1y",
            "2A" => "2y",
            "5A" => "5y",
            _ => "3mo"
        };

        return await ConsultarYahooAsync(tickerNormalizado, rangeYahoo, "1d", cancellationToken);
    }

    private async Task<BrapiResult?> ConsultarYahooAsync(
        string ticker,
        string range,
        string interval,
        CancellationToken cancellationToken)
    {
        if (_httpClientFactory == null) return null;

        var tickerUpper = NormalizarTickerParaMercado(ticker);
        var yahooSymbol = tickerUpper.StartsWith('^') || tickerUpper.Contains('.')
            ? tickerUpper
            : $"{tickerUpper}.SA";

        var client = _httpClientFactory.CreateClient("YahooFinance");
        using var request = new HttpRequestMessage(
            HttpMethod.Get,
            $"v8/finance/chart/{Uri.EscapeDataString(yahooSymbol)}?range={range}&interval={interval}");

        if (!request.Headers.UserAgent.Any())
        {
            request.Headers.TryAddWithoutValidation("User-Agent", "Mozilla/5.0 (compatible; InvestirGo/1.0)");
        }

        using var response = await client.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode) return null;

        var payload = await response.Content.ReadFromJsonAsync<YahooChartResponse>(cancellationToken: cancellationToken);
        var result = payload?.Chart?.Result?.FirstOrDefault();
        var meta = result?.Meta;
        if (meta == null || meta.RegularMarketPrice <= 0) return null;

        var historico = new List<BrapiHistoricalPrice>();
        var quote = result?.Indicators?.Quote?.FirstOrDefault();
        var timestamps = result?.Timestamp;
        if (timestamps != null && quote?.Close != null)
        {
            for (var i = 0; i < timestamps.Count; i++)
            {
                var close = i < quote.Close.Count ? quote.Close[i] : null;
                if (!close.HasValue || close.Value <= 0) continue;

                var open = quote.Open != null && i < quote.Open.Count ? quote.Open[i] : null;
                var high = quote.High != null && i < quote.High.Count ? quote.High[i] : null;
                var low = quote.Low != null && i < quote.Low.Count ? quote.Low[i] : null;

                historico.Add(new BrapiHistoricalPrice
                {
                    Date = timestamps[i],
                    Open = open ?? close.Value,
                    High = high ?? close.Value,
                    Low = low ?? close.Value,
                    Close = close.Value
                });
            }
        }

        var fechamentoAnterior = meta.PreviousClose > 0
            ? meta.PreviousClose
            : meta.ChartPreviousClose;

        var abertura = historico.FirstOrDefault()?.Open ?? (fechamentoAnterior > 0 ? fechamentoAnterior : meta.RegularMarketPrice);
        var variacaoReais = fechamentoAnterior > 0 ? meta.RegularMarketPrice - fechamentoAnterior : 0m;
        var variacaoPercentual = fechamentoAnterior > 0 ? variacaoReais / fechamentoAnterior * 100m : 0m;

        return new BrapiResult
        {
            Symbol = tickerUpper,
            RegularMarketPrice = meta.RegularMarketPrice,
            RegularMarketOpen = abertura,
            RegularMarketPreviousClose = fechamentoAnterior,
            RegularMarketDayHigh = meta.RegularMarketDayHigh,
            RegularMarketDayLow = meta.RegularMarketDayLow,
            RegularMarketChange = Math.Round(variacaoReais, 4),
            RegularMarketChangePercent = Math.Round(variacaoPercentual, 4),
            RegularMarketTime = meta.RegularMarketTime > 0
                ? DateTimeOffset.FromUnixTimeSeconds(meta.RegularMarketTime)
                : DateTimeOffset.UtcNow,
            HistoricalDataPrice = historico
        };
    }

    private static List<HistoricoPontoDto> CriarPontosIntradiarios(BrapiResult r)
    {
        if (r.RegularMarketOpen <= 0 || r.RegularMarketPrice <= 0)
            throw new MarketDataException("A fonte não informou abertura e preço atual para o pregão.");
        var data = r.RegularMarketTime.HasValue
            ? BrazilMarketClock.Convert(r.RegularMarketTime.Value)
            : BrazilMarketClock.Now;
        var variacao = (r.RegularMarketPrice - r.RegularMarketOpen) / r.RegularMarketOpen * 100m;
        return
        [
            new("Abertura", Math.Round(r.RegularMarketOpen, 2), 0, $"{data:dd/MM/yyyy} — abertura"),
            new("Atual", Math.Round(r.RegularMarketPrice, 2), Math.Round(variacao, 2), $"{data:dd/MM/yyyy HH:mm} — última cotação")
        ];
    }

    private static List<HistoricoPontoDto> CriarPontosDiarios(BrapiResult r, string periodo)
    {
        var dados = (r.HistoricalDataPrice ?? []).Where(x => x.Close > 0).OrderBy(x => x.Date).ToList();
        var dias = periodo switch { "7D" => 7, "15D" => 15, _ => 0 };
        if (dias > 0)
        {
            var limite = DateTimeOffset.UtcNow.Date.AddDays(-dias);
            dados = dados.Where(x => DateTimeOffset.FromUnixTimeSeconds(x.Date).Date >= limite).ToList();
        }
        if (dados.Count == 0) return [];
        var inicial = dados[0].Close;
        return dados.Select(x =>
        {
            var data = BrazilMarketClock.Convert(DateTimeOffset.FromUnixTimeSeconds(x.Date));
            var variacao = inicial == 0 ? 0 : (x.Close - inicial) / inicial * 100m;
            return new HistoricoPontoDto(data.ToString("dd/MM"), Math.Round(x.Close, 2), Math.Round(variacao, 2), data.ToString("dd/MM/yyyy"));
        }).ToList();
    }
}

public sealed class MarketDataException(string message) : Exception(message);
public sealed class BrapiResponse { public List<BrapiResult>? Results { get; set; } }
public sealed class BrapiResult
{
    public string? Symbol { get; set; }
    public decimal RegularMarketPrice { get; set; }
    public decimal RegularMarketOpen { get; set; }
    public decimal RegularMarketPreviousClose { get; set; }
    public decimal RegularMarketDayHigh { get; set; }
    public decimal RegularMarketDayLow { get; set; }
    public decimal RegularMarketChange { get; set; }
    public decimal RegularMarketChangePercent { get; set; }
    public DateTimeOffset? RegularMarketTime { get; set; }
    public List<BrapiHistoricalPrice>? HistoricalDataPrice { get; set; }
}
public sealed class BrapiHistoricalPrice
{
    public long Date { get; set; }
    public decimal Open { get; set; }
    public decimal High { get; set; }
    public decimal Low { get; set; }
    public decimal Close { get; set; }
}

internal sealed class YahooChartResponse
{
    [JsonPropertyName("chart")]
    public YahooChartContainer? Chart { get; set; }
}

internal sealed class YahooChartContainer
{
    [JsonPropertyName("result")]
    public List<YahooChartResult>? Result { get; set; }
}

internal sealed class YahooChartResult
{
    [JsonPropertyName("meta")]
    public YahooChartMeta? Meta { get; set; }

    [JsonPropertyName("timestamp")]
    public List<long>? Timestamp { get; set; }

    [JsonPropertyName("indicators")]
    public YahooChartIndicators? Indicators { get; set; }
}

internal sealed class YahooChartMeta
{
    [JsonPropertyName("symbol")]
    public string? Symbol { get; set; }

    [JsonPropertyName("regularMarketPrice")]
    public decimal RegularMarketPrice { get; set; }

    [JsonPropertyName("chartPreviousClose")]
    public decimal ChartPreviousClose { get; set; }

    [JsonPropertyName("previousClose")]
    public decimal PreviousClose { get; set; }

    [JsonPropertyName("regularMarketDayHigh")]
    public decimal RegularMarketDayHigh { get; set; }

    [JsonPropertyName("regularMarketDayLow")]
    public decimal RegularMarketDayLow { get; set; }

    [JsonPropertyName("regularMarketTime")]
    public long RegularMarketTime { get; set; }
}

internal sealed class YahooChartIndicators
{
    [JsonPropertyName("quote")]
    public List<YahooChartQuote>? Quote { get; set; }
}

internal sealed class YahooChartQuote
{
    [JsonPropertyName("open")]
    public List<decimal?>? Open { get; set; }

    [JsonPropertyName("high")]
    public List<decimal?>? High { get; set; }

    [JsonPropertyName("low")]
    public List<decimal?>? Low { get; set; }

    [JsonPropertyName("close")]
    public List<decimal?>? Close { get; set; }
}
