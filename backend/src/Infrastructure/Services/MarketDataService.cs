using System.Net.Http.Headers;
using System.Net.Http.Json;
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

    public MarketDataService(
        HttpClient httpClient,
        IConfiguration configuration,
        IHistoricoCotacaoRepository? historicoRepository = null,
        IAtivoRepository? ativoRepository = null)
    {
        _httpClient = httpClient;
        _httpClient.BaseAddress ??= new Uri("https://brapi.dev/api/");
        _apiKey = configuration["MarketData:BrapiKey"]
            ?? throw new InvalidOperationException("MarketData:BrapiKey não configurada.");
        _historicoRepository = historicoRepository;
        _ativoRepository = ativoRepository;
    }

    public async Task<BrapiResult> ObterDadosCompletosAsync(string ticker, CancellationToken cancellationToken = default)
    {
        var resposta = await ConsultarAsync(ticker, null, cancellationToken);
        return resposta.Results?.FirstOrDefault()
            ?? throw new MarketDataException($"A fonte de mercado não retornou dados para {ticker.ToUpperInvariant()}.");
    }

    public async Task<BrapiResult> ObterIbovespaComHistoricoAsync(CancellationToken cancellationToken = default)
    {
        var resposta = await ConsultarAsync("^BVSP", "range=1mo&interval=1d", cancellationToken);
        return resposta.Results?.FirstOrDefault()
            ?? throw new MarketDataException("A fonte de mercado não retornou o Ibovespa.");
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

            List<HistoricoCotacao> pontosDb = [];
            if (_historicoRepository != null)
            {
                pontosDb = await _historicoRepository.ObterPontosAsync(tickerNormalizado, "INTRADAY", inicioDia, fimDia, cancellationToken);
            }

            // Se o banco ainda tiver poucos pontos hoje, sincroniza da fonte de mercado
            if (pontosDb.Count < 2)
            {
                try
                {
                    var cotacao = await ObterDadosCompletosAsync(tickerNormalizado, cancellationToken);
                    if (cotacao.RegularMarketPrice > 0 && _historicoRepository != null)
                    {
                        var ativoId = 0;
                        if (_ativoRepository != null)
                        {
                            var ativo = await _ativoRepository.ObterPorTickerAsync(tickerNormalizado);
                            ativoId = ativo?.Id ?? 0;
                        }

                        var novosPontos = GerarPontosIntradiariosParaPersistencia(ativoId, tickerNormalizado, cotacao, agora);
                        await _historicoRepository.SalvarPontosLoteAsync(novosPontos, cancellationToken);

                        // Recarrega da base de dados (pega da base os valores)
                        pontosDb = await _historicoRepository.ObterPontosAsync(tickerNormalizado, "INTRADAY", inicioDia, fimDia, cancellationToken);
                    }
                }
                catch (Exception)
                {
                    // Se falhar a consulta externa, prossegue para tentar usar o que estiver disponível
                }
            }

            if (pontosDb.Count >= 2)
            {
                return MontarDtoAPartirDaBase(tickerNormalizado, nome, p, pontosDb, ehIntradiario: true);
            }

            // Fallback se não houver repositório ou banco vazio e sem rede
            var resultadoFallback = (await ConsultarAsync(tickerNormalizado, "range=1d&interval=1d", cancellationToken)).Results?.FirstOrDefault()
                ?? throw new MarketDataException($"A fonte de mercado não retornou histórico para {tickerNormalizado}.");
            var pontosFallback = CriarPontosIntradiarios(resultadoFallback);
            return MontarDtoLegado(tickerNormalizado, nome, p, resultadoFallback, pontosFallback);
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
                var resultadoMercado = (await ConsultarAsync(tickerNormalizado, $"range={range}&interval=1d", cancellationToken)).Results?.FirstOrDefault();
                if (resultadoMercado?.HistoricalDataPrice != null && resultadoMercado.HistoricalDataPrice.Count > 0 && _historicoRepository != null)
                {
                    var ativoId = 0;
                    if (_ativoRepository != null)
                    {
                        var ativo = await _ativoRepository.ObterPorTickerAsync(tickerNormalizado);
                        ativoId = ativo?.Id ?? 0;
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
        var resultado = (await ConsultarAsync(tickerNormalizado, $"range={range}&interval=1d", cancellationToken)).Results?.FirstOrDefault()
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
        var minima = pontosDb.Min(x => x.Preco);
        var maxima = pontosDb.Max(x => x.Preco);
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

            if ((int)response.StatusCode == 429 || detalhe.Contains("Too Many Requests", StringComparison.OrdinalIgnoreCase))
            {
                throw new MarketDataException($"Limite temporário de consultas na fonte de mercado atingido para {tickerUpper}. Tente novamente em alguns segundos.");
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
