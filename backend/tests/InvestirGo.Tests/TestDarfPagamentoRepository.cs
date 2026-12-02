using System.Collections.Concurrent;
using InvestirGo.API.Application.Interfaces;
using InvestirGo.API.Domain.Entities;

namespace InvestirGo.Tests;

public sealed class TestDarfPagamentoRepository : IDarfPagamentoRepository
{
    private readonly ConcurrentDictionary<(Guid UserId, int Ano, int Mes), DarfPagamento> _pagamentos = new();
    private long _proximoId;

    public Task<IReadOnlyList<DarfPagamento>> ObterPorAnoAsync(Guid userId, int ano)
    {
        IReadOnlyList<DarfPagamento> pagamentos = _pagamentos.Values
            .Where(item => item.UserId == userId && item.Ano == ano)
            .OrderBy(item => item.Mes)
            .ToList();
        return Task.FromResult(pagamentos);
    }

    public Task<DarfPagamento> RegistrarAsync(Guid userId, int ano, int mes, DateTime dataPagamento)
    {
        var pagamento = _pagamentos.GetOrAdd((userId, ano, mes), _ => new DarfPagamento
        {
            Id = Interlocked.Increment(ref _proximoId),
            UserId = userId,
            Ano = ano,
            Mes = mes,
            DataPagamento = dataPagamento.Date,
            CreatedAt = DateTime.UtcNow
        });
        return Task.FromResult(pagamento);
    }

    public Task<bool> ExcluirAsync(Guid userId, int ano, int mes) =>
        Task.FromResult(_pagamentos.TryRemove((userId, ano, mes), out _));
}
