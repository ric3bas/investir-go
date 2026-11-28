namespace InvestirGo.API.Domain.Entities;

public sealed class HistoricoCotacao
{
    private DateTimeOffset _dataHora;

    public long Id { get; set; }
    public int AtivoId { get; set; }
    public string Ticker { get; set; } = string.Empty;

    public DateTimeOffset DataHora
    {
        get => _dataHora;
        set => _dataHora = value.ToUniversalTime();
    }

    public decimal Preco { get; set; }
    public decimal Variacao { get; set; }
    public decimal? Abertura { get; set; }
    public decimal? Minima { get; set; }
    public decimal? Maxima { get; set; }
    public decimal? Volume { get; set; }
    public string TipoPonto { get; set; } = "INTRADAY"; // 'INTRADAY' ou 'DIARIO'
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
