namespace InvestirGo.API.Domain.Entities;

public sealed class DarfPagamento
{
    public long Id { get; set; }
    public Guid UserId { get; set; }
    public int Ano { get; set; }
    public int Mes { get; set; }
    public DateTime DataPagamento { get; set; }
    public DateTime CreatedAt { get; set; }
}
