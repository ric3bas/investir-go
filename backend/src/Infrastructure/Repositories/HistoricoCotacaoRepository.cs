using Dapper;
using InvestirGo.API.Application.Interfaces;
using InvestirGo.API.Domain.Entities;
using InvestirGo.API.Infrastructure.Data;

namespace InvestirGo.API.Infrastructure.Repositories;

public sealed class HistoricoCotacaoRepository(DbConnectionFactory dbFactory) : IHistoricoCotacaoRepository
{
    public async Task SalvarPontoAsync(HistoricoCotacao ponto, CancellationToken cancellationToken = default)
    {
        ponto.DataHora = ponto.DataHora.ToUniversalTime();
        using var conn = dbFactory.CreateConnection();
        const string sql = """
            INSERT INTO inv.ativo_historico_cotacoes
                (ativo_id, ticker, data_hora, preco, variacao, abertura, minima, maxima, volume, tipo_ponto)
            VALUES
                (@AtivoId, @Ticker, @DataHora, @Preco, @Variacao, @Abertura, @Minima, @Maxima, @Volume, @TipoPonto)
            ON CONFLICT (ticker, tipo_ponto, data_hora)
            DO UPDATE SET
                preco = EXCLUDED.preco,
                variacao = EXCLUDED.variacao,
                abertura = COALESCE(EXCLUDED.abertura, inv.ativo_historico_cotacoes.abertura),
                minima = COALESCE(EXCLUDED.minima, inv.ativo_historico_cotacoes.minima),
                maxima = COALESCE(EXCLUDED.maxima, inv.ativo_historico_cotacoes.maxima),
                volume = COALESCE(EXCLUDED.volume, inv.ativo_historico_cotacoes.volume);
        """;
        await conn.ExecuteAsync(new CommandDefinition(sql, ponto, cancellationToken: cancellationToken));
    }

    public async Task SalvarPontosLoteAsync(IEnumerable<HistoricoCotacao> pontos, CancellationToken cancellationToken = default)
    {
        var lista = pontos.Select(p =>
        {
            p.DataHora = p.DataHora.ToUniversalTime();
            return p;
        }).ToList();
        if (lista.Count == 0) return;
        using var conn = dbFactory.CreateConnection();
        const string sql = """
            INSERT INTO inv.ativo_historico_cotacoes
                (ativo_id, ticker, data_hora, preco, variacao, abertura, minima, maxima, volume, tipo_ponto)
            VALUES
                (@AtivoId, @Ticker, @DataHora, @Preco, @Variacao, @Abertura, @Minima, @Maxima, @Volume, @TipoPonto)
            ON CONFLICT (ticker, tipo_ponto, data_hora)
            DO UPDATE SET
                preco = EXCLUDED.preco,
                variacao = EXCLUDED.variacao,
                abertura = COALESCE(EXCLUDED.abertura, inv.ativo_historico_cotacoes.abertura),
                minima = COALESCE(EXCLUDED.minima, inv.ativo_historico_cotacoes.minima),
                maxima = COALESCE(EXCLUDED.maxima, inv.ativo_historico_cotacoes.maxima),
                volume = COALESCE(EXCLUDED.volume, inv.ativo_historico_cotacoes.volume);
        """;
        await conn.ExecuteAsync(new CommandDefinition(sql, lista, cancellationToken: cancellationToken));
    }

    public async Task<List<HistoricoCotacao>> ObterPontosAsync(string ticker, string tipoPonto, DateTimeOffset inicio, DateTimeOffset fim, CancellationToken cancellationToken = default)
    {
        using var conn = dbFactory.CreateConnection();
        const string sql = """
            SELECT id, ativo_id AS AtivoId, UPPER(ticker) AS ticker, data_hora AS DataHora, preco, variacao,
                   abertura, minima, maxima, volume, tipo_ponto AS TipoPonto, created_at AS CreatedAt
            FROM inv.ativo_historico_cotacoes
            WHERE ticker = @Ticker
              AND tipo_ponto = @TipoPonto
              AND data_hora >= @Inicio
              AND data_hora <= @Fim
            ORDER BY data_hora ASC;
        """;
        var resultado = await conn.QueryAsync<HistoricoCotacao>(new CommandDefinition(
            sql,
            new { Ticker = ticker.ToUpperInvariant(), TipoPonto = tipoPonto, Inicio = inicio.ToUniversalTime(), Fim = fim.ToUniversalTime() },
            cancellationToken: cancellationToken));
        return resultado.ToList();
    }

    public async Task<HistoricoCotacao?> ObterUltimoPontoAsync(string ticker, string tipoPonto, CancellationToken cancellationToken = default)
    {
        using var conn = dbFactory.CreateConnection();
        const string sql = """
            SELECT id, ativo_id AS AtivoId, UPPER(ticker) AS ticker, data_hora AS DataHora, preco, variacao,
                   abertura, minima, maxima, volume, tipo_ponto AS TipoPonto, created_at AS CreatedAt
            FROM inv.ativo_historico_cotacoes
            WHERE ticker = @Ticker AND tipo_ponto = @TipoPonto
            ORDER BY data_hora DESC
            LIMIT 1;
        """;
        return await conn.QueryFirstOrDefaultAsync<HistoricoCotacao>(new CommandDefinition(
            sql,
            new { Ticker = ticker.ToUpperInvariant(), TipoPonto = tipoPonto },
            cancellationToken: cancellationToken));
    }

    public async Task<int> ContarPontosAsync(string ticker, string tipoPonto, DateTimeOffset inicio, CancellationToken cancellationToken = default)
    {
        using var conn = dbFactory.CreateConnection();
        const string sql = """
            SELECT COUNT(1)
            FROM inv.ativo_historico_cotacoes
            WHERE ticker = @Ticker AND tipo_ponto = @TipoPonto AND data_hora >= @Inicio;
        """;
        return await conn.ExecuteScalarAsync<int>(new CommandDefinition(
            sql,
            new { Ticker = ticker.ToUpperInvariant(), TipoPonto = tipoPonto, Inicio = inicio.ToUniversalTime() },
            cancellationToken: cancellationToken));
    }
}
