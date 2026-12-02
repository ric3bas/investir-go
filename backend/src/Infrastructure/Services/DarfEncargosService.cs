using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using InvestirGo.API.Application.DTOs;
using Microsoft.Extensions.Caching.Memory;

namespace InvestirGo.API.Infrastructure.Services;

/// <summary>
/// Calcula multa e juros (Selic) de DARF em atraso conforme Art. 61 e Art. 5º §3º da Lei nº 9.430/1996.
/// Consulta a série oficial 4390 (Selic acumulada no mês) do Banco Central do Brasil.
/// </summary>
public sealed class DarfEncargosService
{
    private const string CacheKeySelic = "fiscal:bcb:selic:sgs4390";
    private const decimal MultaDiariaPercentual = 0.33m;
    private const decimal MultaTetoPercentual = 20.00m;
    private const decimal JurosMesPagamentoPercentual = 1.00m;

    private readonly IHttpClientFactory? _httpClientFactory;
    private readonly IMemoryCache? _cache;
    private readonly ILogger<DarfEncargosService>? _logger;

    public DarfEncargosService(
        IHttpClientFactory? httpClientFactory = null,
        IMemoryCache? cache = null,
        ILogger<DarfEncargosService>? logger = null)
    {
        _httpClientFactory = httpClientFactory;
        _cache = cache;
        _logger = logger;
    }

    public async Task<DarfEncargosDto> CalcularAsync(
        decimal valorPrincipal,
        DateTime vencimento,
        DateTime? dataPagamento = null,
        CancellationToken cancellationToken = default)
    {
        var pagamento = (dataPagamento ?? BrazilMarketClock.Now.Date).Date;
        var taxasSelic = await ObterTaxasSelicMensaisAsync(cancellationToken);
        return CalcularComTaxas(valorPrincipal, vencimento.Date, pagamento, taxasSelic);
    }

    /// <summary>
    /// Aplica a regra legal da Receita Federal para DARF em atraso:
    /// - Multa de mora: 0,33% por dia corrido de atraso (desde o 1º dia subsequente ao vencimento), limitada a 20%.
    /// - Juros de mora: soma da Selic mensal do mês seguinte ao vencimento até o mês anterior ao pagamento + 1% do mês do pagamento.
    /// </summary>
    public static DarfEncargosDto CalcularComTaxas(
        decimal valorPrincipal,
        DateTime vencimento,
        DateTime dataPagamento,
        IReadOnlyDictionary<(int Ano, int Mes), decimal> taxasSelicMensais)
    {
        var principal = Math.Round(Math.Max(0m, valorPrincipal), 2, MidpointRounding.AwayFromZero);
        var venc = vencimento.Date;
        var pag = dataPagamento.Date;

        if (pag <= venc || principal <= 0m)
        {
            return new DarfEncargosDto(
                principal,
                venc,
                pag,
                EmAtraso: false,
                DiasAtraso: 0,
                PercentualMulta: 0m,
                ValorMulta: 0m,
                PercentualSelicAcumulada: 0m,
                PercentualJurosTotal: 0m,
                ValorJuros: 0m,
                TotalEncargos: 0m,
                ValorTotal: principal,
                SelicOficialObtida: taxasSelicMensais.Count > 0,
                MesesSelic: []);
        }

        var diasAtraso = (pag - venc).Days;
        var percentualMulta = Math.Min(diasAtraso * MultaDiariaPercentual, MultaTetoPercentual);
        var valorMulta = Math.Round(principal * (percentualMulta / 100m), 2, MidpointRounding.AwayFromZero);

        var mesesSelic = new List<DarfSelicMesDto>();
        decimal selicAcumulada = 0m;
        bool todasTaxasEncontradas = true;

        var inicioSelic = new DateTime(venc.Year, venc.Month, 1).AddMonths(1);
        var mesPagamentoInicio = new DateTime(pag.Year, pag.Month, 1);

        // Soma a Selic mensal dos meses estritamente entre o mês do vencimento e o mês do pagamento
        for (var cursor = inicioSelic; cursor < mesPagamentoInicio; cursor = cursor.AddMonths(1))
        {
            var competencia = $"{cursor:MM/yyyy}";
            if (taxasSelicMensais.TryGetValue((cursor.Year, cursor.Month), out var taxa))
            {
                selicAcumulada += taxa;
                mesesSelic.Add(new DarfSelicMesDto(competencia, taxa, "Selic acumulada BCB (SGS 4390)"));
            }
            else
            {
                todasTaxasEncontradas = false;
                mesesSelic.Add(new DarfSelicMesDto(competencia, 0m, "Selic indisponível para este mês"));
            }
        }

        // Quando pago no mês seguinte ou posterior ao vencimento, aplica 1% fixo no mês do pagamento.
        // Quando pago em atraso ainda dentro do próprio mês do vencimento (ex.: venc. prorrogado/antecipado), não há 1%.
        var jurosMesPagamento = mesPagamentoInicio > new DateTime(venc.Year, venc.Month, 1)
            ? JurosMesPagamentoPercentual
            : 0m;

        if (jurosMesPagamento > 0m)
        {
            mesesSelic.Add(new DarfSelicMesDto(
                $"{pag:MM/yyyy}",
                jurosMesPagamento,
                "Taxa fixa legal do mês do pagamento (1,00%)"));
        }

        var percentualJurosTotal = Math.Round(selicAcumulada + jurosMesPagamento, 4, MidpointRounding.AwayFromZero);
        var valorJuros = Math.Round(principal * (percentualJurosTotal / 100m), 2, MidpointRounding.AwayFromZero);
        var totalEncargos = Math.Round(valorMulta + valorJuros, 2, MidpointRounding.AwayFromZero);
        var valorTotal = Math.Round(principal + totalEncargos, 2, MidpointRounding.AwayFromZero);

        return new DarfEncargosDto(
            principal,
            venc,
            pag,
            EmAtraso: true,
            DiasAtraso: diasAtraso,
            PercentualMulta: Math.Round(percentualMulta, 2, MidpointRounding.AwayFromZero),
            ValorMulta: valorMulta,
            PercentualSelicAcumulada: Math.Round(selicAcumulada, 4, MidpointRounding.AwayFromZero),
            PercentualJurosTotal: percentualJurosTotal,
            ValorJuros: valorJuros,
            TotalEncargos: totalEncargos,
            ValorTotal: valorTotal,
            SelicOficialObtida: todasTaxasEncontradas && taxasSelicMensais.Count > 0,
            MesesSelic: mesesSelic);
    }

    private async Task<Dictionary<(int Ano, int Mes), decimal>> ObterTaxasSelicMensaisAsync(CancellationToken cancellationToken)
    {
        if (_cache != null &&
            _cache.TryGetValue<Dictionary<(int Ano, int Mes), decimal>>(CacheKeySelic, out var emCache) &&
            emCache is not null)
        {
            return emCache;
        }

        var resultado = new Dictionary<(int Ano, int Mes), decimal>();
        if (_httpClientFactory == null) return resultado;

        try
        {
            var client = _httpClientFactory.CreateClient("BcbApi");
            var pontos = await client.GetFromJsonAsync<List<BcbSgsPonto>>(
                "dados/serie/bcdata.sgs.4390/dados/ultimos/36?formato=json",
                cancellationToken);

            if (pontos != null)
            {
                foreach (var p in pontos)
                {
                    if (DateTime.TryParseExact(p.Data, "dd/MM/yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var data) &&
                        decimal.TryParse(p.Valor, NumberStyles.Any, CultureInfo.InvariantCulture, out var valor))
                    {
                        resultado[(data.Year, data.Month)] = valor;
                    }
                }
            }

            if (resultado.Count > 0 && _cache != null)
            {
                _cache.Set(CacheKeySelic, resultado, TimeSpan.FromHours(6));
            }
        }
        catch (Exception ex)
        {
            _logger?.LogWarning(ex, "Não foi possível consultar a série Selic (SGS 4390) no Banco Central.");
        }

        return resultado;
    }

    private sealed class BcbSgsPonto
    {
        [JsonPropertyName("data")]
        public string Data { get; set; } = string.Empty;

        [JsonPropertyName("valor")]
        public string Valor { get; set; } = string.Empty;
    }
}
