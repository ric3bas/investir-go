using System.Collections.Concurrent;
using InvestirGo.API.Application.DTOs;
using InvestirGo.API.Application.Interfaces;
using InvestirGo.API.Domain.Entities;

namespace InvestirGo.API.Infrastructure.Services;

/// <summary>
/// Catálogo único de ativos. Mantém a base local como primeira opção e
/// materializa no banco qualquer ticker válido encontrado nas fontes de mercado.
/// </summary>
public sealed class AtivoCatalogService(
    IAtivoRepository ativoRepository,
    FundamentalAnalysisService fundamentalAnalysis,
    MarketDataService marketData)
{
    private static readonly ConcurrentDictionary<string, SemaphoreSlim> Locks = new(StringComparer.OrdinalIgnoreCase);

    public async Task<Ativo?> GarantirAtivoAsync(
        string ticker,
        CancellationToken cancellationToken = default)
    {
        var simbolo = NormalizarTicker(ticker);
        if (string.IsNullOrWhiteSpace(simbolo)) return null;

        var existente = await ativoRepository.ObterPorTickerAsync(simbolo);
        if (existente is not null) return existente;

        var gate = Locks.GetOrAdd(simbolo, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(cancellationToken);
        try
        {
            existente = await ativoRepository.ObterPorTickerAsync(simbolo);
            if (existente is not null) return existente;

            EmpresaPesquisaDto? empresa = null;
            try
            {
                empresa = (await fundamentalAnalysis.PesquisarEmpresasAsync(simbolo, cancellationToken))
                    .FirstOrDefault(item => NormalizarTicker(item.Ticker) == simbolo);
            }
            catch (MarketDataException)
            {
                // A cotação abaixo tenta o fallback configurado (Yahoo Finance).
            }

            if (empresa is not null)
                return await PersistirEmpresaAsync(empresa, cancellationToken);

            // A pesquisa de empresas da BRAPI é focada em ações. O endpoint de
            // cotação também cobre FIIs, ETFs e outros ativos negociados.
            try
            {
                var cotacao = await marketData.ObterDadosCompletosAsync(simbolo, cancellationToken);
                if (!string.Equals(NormalizarTicker(cotacao.Symbol ?? simbolo), simbolo, StringComparison.OrdinalIgnoreCase))
                    return null;

                return await PersistirAsync(new Ativo
                {
                    Ticker = simbolo,
                    Nome = simbolo,
                    Tipo = InferirTipo(simbolo),
                    PrecoAtual = cotacao.RegularMarketPrice,
                    VariacaoDia = cotacao.RegularMarketChangePercent
                });
            }
            catch (MarketDataException)
            {
                return null;
            }
        }
        finally
        {
            gate.Release();
            Locks.TryRemove(new KeyValuePair<string, SemaphoreSlim>(simbolo, gate));
        }
    }

    public async Task<IReadOnlyList<Ativo>> PesquisarAsync(
        string termo,
        CancellationToken cancellationToken = default)
    {
        var busca = (termo ?? string.Empty).Trim();
        if (busca.Length < 2) return [];

        var ativosLocais = (await ativoRepository.ObterTodosAsync()).ToList();
        var resultadosLocais = Filtrar(ativosLocais, busca);

        // Só consulta a rede quando a base local não resolve a busca. Assim,
        // digitar nome/ticker já cadastrado não consome cota da fonte externa.
        if (resultadosLocais.Count == 0)
        {
            var empresas = await fundamentalAnalysis.PesquisarEmpresasAsync(busca, cancellationToken);
            foreach (var empresa in empresas)
            {
                await PersistirEmpresaAsync(empresa, cancellationToken);
            }

            ativosLocais = (await ativoRepository.ObterTodosAsync()).ToList();
            resultadosLocais = Filtrar(ativosLocais, busca);
        }

        return resultadosLocais
            .OrderBy(item => item.Ticker)
            .Take(20)
            .ToList();
    }

    public async Task SincronizarResultadosAsync(
        IEnumerable<EmpresaPesquisaDto> empresas,
        CancellationToken cancellationToken = default)
    {
        foreach (var empresa in empresas)
        {
            await PersistirEmpresaAsync(empresa, cancellationToken);
        }
    }

    private async Task<Ativo> PersistirEmpresaAsync(
        EmpresaPesquisaDto empresa,
        CancellationToken cancellationToken)
    {
        var ticker = NormalizarTicker(empresa.Ticker);
        var existente = await ativoRepository.ObterPorTickerAsync(ticker);
        if (existente is not null) return existente;

        var ativo = new Ativo
        {
            Ticker = ticker,
            Nome = string.IsNullOrWhiteSpace(empresa.Nome) ? ticker : empresa.Nome.Trim(),
            Tipo = InferirTipo(ticker),
            Setor = empresa.Setor ?? empresa.Subsetor,
            PrecoAtual = empresa.Preco ?? 0,
            VariacaoDia = empresa.VariacaoPercentual ?? 0
        };

        if (ativo.PrecoAtual <= 0)
        {
            try
            {
                var cotacao = await marketData.ObterDadosCompletosAsync(ticker, cancellationToken);
                ativo.PrecoAtual = cotacao.RegularMarketPrice;
                ativo.VariacaoDia = cotacao.RegularMarketChangePercent;
            }
            catch (MarketDataException)
            {
                // A busca da empresa continua útil mesmo quando a cotação está
                // temporariamente indisponível; o preço pode ser atualizado depois.
            }
        }

        return await PersistirAsync(ativo);
    }

    private async Task<Ativo> PersistirAsync(Ativo ativo)
    {
        var existente = await ativoRepository.ObterPorTickerAsync(ativo.Ticker);
        if (existente is not null) return existente;

        ativo.Id = await ativoRepository.CriarAsync(ativo);
        return ativo;
    }

    private static List<Ativo> Filtrar(IEnumerable<Ativo> ativos, string busca)
    {
        var normalizada = RemoverAcentos(busca).ToLowerInvariant();
        var palavras = normalizada.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

        return ativos.Where(ativo =>
        {
            var ticker = RemoverAcentos(ativo.Ticker).ToLowerInvariant();
            var nome = RemoverAcentos(ativo.Nome).ToLowerInvariant();
            var setor = RemoverAcentos(ativo.Setor ?? string.Empty).ToLowerInvariant();
            return ticker.Contains(normalizada) || nome.Contains(normalizada) ||
                   palavras.All(palavra => ticker.Contains(palavra) || nome.Contains(palavra) || setor.Contains(palavra));
        }).ToList();
    }

    private static string NormalizarTicker(string ticker) =>
        MarketDataService.NormalizarTickerParaMercado(ticker ?? string.Empty);

    private static string InferirTipo(string ticker) =>
        ticker.EndsWith("11", StringComparison.OrdinalIgnoreCase) ? "FII" : "Acao";

    private static string RemoverAcentos(string valor) =>
        string.Concat(valor.Normalize(System.Text.NormalizationForm.FormD)
            .Where(caractere => System.Globalization.CharUnicodeInfo.GetUnicodeCategory(caractere) !=
                                System.Globalization.UnicodeCategory.NonSpacingMark));
}
