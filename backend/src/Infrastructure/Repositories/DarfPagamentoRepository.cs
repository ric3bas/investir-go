using Dapper;
using InvestirGo.API.Application.Interfaces;
using InvestirGo.API.Domain.Entities;
using InvestirGo.API.Infrastructure.Data;

namespace InvestirGo.API.Infrastructure.Repositories;

public sealed class DarfPagamentoRepository(DbConnectionFactory dbFactory) : IDarfPagamentoRepository
{
    public async Task<IReadOnlyList<DarfPagamento>> ObterPorAnoAsync(Guid userId, int ano)
    {
        using var conn = dbFactory.CreateConnection();
        const string sql = """
            SELECT id, user_id AS UserId, ano, mes,
                   data_pagamento AS DataPagamento, created_at AS CreatedAt
            FROM inv.darf_pagamentos
            WHERE user_id = @UserId AND ano = @Ano
            ORDER BY mes;
        """;
        var pagamentos = await conn.QueryAsync<DarfPagamento>(sql, new { UserId = userId, Ano = ano });
        return pagamentos.AsList();
    }

    public async Task<DarfPagamento> RegistrarAsync(Guid userId, int ano, int mes, DateTime dataPagamento)
    {
        using var conn = dbFactory.CreateConnection();
        const string sql = """
            INSERT INTO inv.darf_pagamentos AS existente (user_id, ano, mes, data_pagamento)
            VALUES (@UserId, @Ano, @Mes, @DataPagamento)
            ON CONFLICT (user_id, ano, mes) DO UPDATE
                SET data_pagamento = existente.data_pagamento
            RETURNING id, user_id AS UserId, ano, mes,
                      data_pagamento AS DataPagamento, created_at AS CreatedAt;
        """;
        return await conn.QuerySingleAsync<DarfPagamento>(sql, new
        {
            UserId = userId,
            Ano = ano,
            Mes = mes,
            DataPagamento = dataPagamento.Date
        });
    }

    public async Task<bool> ExcluirAsync(Guid userId, int ano, int mes)
    {
        using var conn = dbFactory.CreateConnection();
        const string sql = """
            DELETE FROM inv.darf_pagamentos
            WHERE user_id = @UserId AND ano = @Ano AND mes = @Mes;
        """;
        return await conn.ExecuteAsync(sql, new { UserId = userId, Ano = ano, Mes = mes }) > 0;
    }
}
