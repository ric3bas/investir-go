using System.Net;

namespace InvestirGo.API.Infrastructure.Services;

/// <summary>
/// Respeita o limite de uma chamada simultânea do plano gratuito da BRAPI
/// entre todos os HttpClients do processo e recupera recusas transitórias de
/// concorrência conforme o Retry-After informado pelo provedor.
/// </summary>
public sealed class BrapiResilienceHandler(ILogger<BrapiResilienceHandler> logger) : DelegatingHandler
{
    private const int MaxConcurrencyRetries = 2;
    private static readonly SemaphoreSlim RequestGate = new(1, 1);

    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request,
        CancellationToken cancellationToken)
    {
        await RequestGate.WaitAsync(cancellationToken);
        try
        {
            var currentRequest = request;

            for (var attempt = 0; ; attempt++)
            {
                var response = await base.SendAsync(currentRequest, cancellationToken);
                if (!ShouldRetryConcurrencyLimit(response, request, attempt))
                    return response;

                var delay = GetRetryDelay(response, attempt);
                response.Dispose();

                logger.LogWarning(
                    "Limite de simultaneidade da BRAPI atingido em {Path}; nova tentativa em {DelayMs} ms.",
                    request.RequestUri?.AbsolutePath,
                    delay.TotalMilliseconds);

                if (delay > TimeSpan.Zero)
                    await Task.Delay(delay, cancellationToken);

                currentRequest = CloneForRetry(request);
            }
        }
        finally
        {
            RequestGate.Release();
        }
    }

    private static bool ShouldRetryConcurrencyLimit(
        HttpResponseMessage response,
        HttpRequestMessage request,
        int attempt) =>
        response.StatusCode == HttpStatusCode.TooManyRequests &&
        attempt < MaxConcurrencyRetries &&
        request.Content is null &&
        (request.Method == HttpMethod.Get || request.Method == HttpMethod.Head) &&
        response.Headers.Contains("X-Brapi-Concurrency-Limit");

    private static TimeSpan GetRetryDelay(HttpResponseMessage response, int attempt)
    {
        var retryAfter = response.Headers.RetryAfter;
        if (retryAfter?.Delta is { } delta && delta >= TimeSpan.Zero)
            return delta;

        if (retryAfter?.Date is { } date)
        {
            var until = date - DateTimeOffset.UtcNow;
            if (until > TimeSpan.Zero)
                return until;
        }

        return TimeSpan.FromSeconds(attempt + 1);
    }

    private static HttpRequestMessage CloneForRetry(HttpRequestMessage request)
    {
        var clone = new HttpRequestMessage(request.Method, request.RequestUri)
        {
            Version = request.Version,
            VersionPolicy = request.VersionPolicy
        };

        foreach (var header in request.Headers)
            clone.Headers.TryAddWithoutValidation(header.Key, header.Value);

        return clone;
    }
}
