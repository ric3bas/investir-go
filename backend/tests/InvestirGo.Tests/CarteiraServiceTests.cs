using InvestirGo.API.Application.Interfaces;
using InvestirGo.API.Domain.Entities;
using InvestirGo.API.Infrastructure.Services;

namespace InvestirGo.Tests;

public sealed class CarteiraServiceTests
{
    private static readonly Guid Usuario = Guid.Parse("22222222-2222-2222-2222-222222222222");

    [Fact]
    public async Task ObterPosicoesAsync_RemoveAtivosComCustodiaZeradaMesmoComLucroRealizado()
    {
        var ativoRepo = new AtivoRepositoryFake(
        [
            new Ativo { Id = 1, Ticker = "BBAS3", Nome = "Banco do Brasil S.A.", Tipo = "Acao", PrecoAtual = 16.90m },
            new Ativo { Id = 2, Ticker = "TAEE4", Nome = "Taesa", Tipo = "Acao", PrecoAtual = 13.86m }
        ]);
        var operacaoRepo = new TestOperacaoRepository();
        // BBAS3 comprado e vendido integralmente com lucro (posição zerada)
        await operacaoRepo.CriarAsync(new Operacao
        {
            UserId = Usuario,
            AtivoId = 1,
            Ticker = "BBAS3",
            TipoAtivo = "Acao",
            TipoOperacao = "COMPRA",
            DataOperacao = new DateTime(2026, 8, 10),
            Quantidade = 100,
            PrecoUnitario = 15.00m
        });
        await operacaoRepo.CriarAsync(new Operacao
        {
            UserId = Usuario,
            AtivoId = 1,
            Ticker = "BBAS3",
            TipoAtivo = "Acao",
            TipoOperacao = "VENDA",
            DataOperacao = new DateTime(2026, 9, 15),
            Quantidade = 100,
            PrecoUnitario = 17.00m
        });
        // TAEE4 permanece em custódia
        await operacaoRepo.CriarAsync(new Operacao
        {
            UserId = Usuario,
            AtivoId = 2,
            Ticker = "TAEE4",
            TipoAtivo = "Acao",
            TipoOperacao = "COMPRA",
            DataOperacao = new DateTime(2026, 9, 20),
            Quantidade = 50,
            PrecoUnitario = 13.00m
        });

        var proventoRepo = new ProventoRepositoryFake(totalProventos: 120.50m);
        var service = new CarteiraService(ativoRepo, operacaoRepo, proventoRepo);

        var posicoes = (await service.ObterPosicoesAsync(Usuario)).ToList();
        var resumo = await service.ObterResumoAsync(Usuario);

        Assert.Single(posicoes);
        Assert.Equal("TAEE4", posicoes[0].Ticker);
        Assert.Equal(50m, posicoes[0].QuantidadeCustodia);
        Assert.Equal(100m, posicoes[0].PercentualCarteira);

        Assert.Equal(1, resumo.QuantidadeAtivos);
        Assert.Equal(200m, resumo.LucroRealizadoVendas);
        Assert.Equal(120.50m, resumo.TotalProventos);
    }

    private sealed class AtivoRepositoryFake(IEnumerable<Ativo> ativos) : IAtivoRepository
    {
        private readonly List<Ativo> _ativos = ativos.ToList();
        public Task<IEnumerable<Ativo>> ObterTodosAsync() => Task.FromResult<IEnumerable<Ativo>>(_ativos);
        public Task<Ativo?> ObterPorIdAsync(int id) => Task.FromResult(_ativos.FirstOrDefault(a => a.Id == id));
        public Task<Ativo?> ObterPorTickerAsync(string ticker) =>
            Task.FromResult(_ativos.FirstOrDefault(a => a.Ticker.Equals(ticker, StringComparison.OrdinalIgnoreCase)));
        public Task<int> CriarAsync(Ativo ativo) { _ativos.Add(ativo); return Task.FromResult(ativo.Id); }
        public Task<bool> AtualizarCotacaoAsync(int id, decimal precoAtual, decimal? variacaoDia, decimal? dividendYield) => Task.FromResult(true);
        public Task<bool> AtualizarTipoAsync(int id, string tipo) => Task.FromResult(true);
    }

    private sealed class ProventoRepositoryFake(decimal totalProventos) : IProventoRepository
    {
        public Task<IEnumerable<Provento>> ObterTodosAsync(string? ticker = null, int? ano = null, Guid? userId = null) =>
            Task.FromResult<IEnumerable<Provento>>([]);
        public Task<Provento?> ObterPorIdAsync(int id) => Task.FromResult<Provento?>(null);
        public Task<decimal> ObterTotalProventosAsync(Guid? userId = null) => Task.FromResult(totalProventos);
        public Task<int> CriarAsync(Provento provento) => Task.FromResult(1);
        public Task<bool> ExcluirAsync(int id) => Task.FromResult(true);
    }
}
