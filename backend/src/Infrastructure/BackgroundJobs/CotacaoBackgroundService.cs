using InvestirGo.API.Application.Interfaces;
using InvestirGo.API.Infrastructure.Services;

namespace InvestirGo.API.Infrastructure.BackgroundJobs;

public sealed class CotacaoBackgroundService : BackgroundService
{
    private readonly IServiceProvider _serviceProvider;
    private readonly IConfiguration _configuration;
    private readonly ILogger<CotacaoBackgroundService> _logger;

    public CotacaoBackgroundService(
        IServiceProvider serviceProvider,
        IConfiguration configuration,
        ILogger<CotacaoBackgroundService> logger)
    {
        _serviceProvider = serviceProvider;
        _configuration = configuration;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var intervaloMinutos = _configuration.GetValue("MarketData:BackgroundIntervalMinutes", 240);
        if (intervaloMinutos <= 0)
        {
            _logger.LogInformation("Sincronização em background de cotações desativada por configuração.");
            return;
        }

        var intervalo = TimeSpan.FromMinutes(intervaloMinutos);
        var primeiraExecucao = true;

        while (!stoppingToken.IsCancellationRequested)
        {
            var agora = BrazilMarketClock.Now;
            if (!primeiraExecucao && !MercadoEmHorarioDeAtualizacao(agora))
            {
                await Task.Delay(intervalo, stoppingToken);
                continue;
            }
            primeiraExecucao = false;
            try
            {
                using var scope = _serviceProvider.CreateScope();
                var operacaoRepo = scope.ServiceProvider.GetRequiredService<IOperacaoRepository>();
                var cotacaoService = scope.ServiceProvider.GetRequiredService<CotacaoAtualizacaoService>();

                var operacoes = await operacaoRepo.ObterTodasAsync();
                var tickersCarteira = operacoes
                    .Where(o => !string.IsNullOrWhiteSpace(o.Ticker))
                    .Select(o => o.Ticker.Trim().ToUpperInvariant())
                    .Distinct()
                    .ToList();

                if (tickersCarteira.Count > 0)
                {
                    await cotacaoService.AtualizarAsync(tickersCarteira, cancellationToken: stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Falha geral na atualização de cotações; nova tentativa em {Intervalo}.", intervalo);
            }
            await Task.Delay(intervalo, stoppingToken);
        }
    }

    private static bool MercadoEmHorarioDeAtualizacao(DateTimeOffset agora) =>
        agora.DayOfWeek is not DayOfWeek.Saturday and not DayOfWeek.Sunday
        && agora.TimeOfDay >= TimeSpan.FromHours(9.5)
        && agora.TimeOfDay <= TimeSpan.FromHours(19);
}
