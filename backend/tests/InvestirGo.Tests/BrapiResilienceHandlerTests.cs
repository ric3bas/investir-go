using System.Net;
using System.Net.Http.Headers;
using InvestirGo.API.Infrastructure.Services;
using Microsoft.Extensions.Logging.Abstractions;

namespace InvestirGo.Tests;

public sealed class BrapiResilienceHandlerTests
{
    [Fact]
    public async Task SendAsync_SerializaChamadasBrapiNoProcesso()
    {
        var probe = new ConcurrencyProbe();
        using var firstHandler = CreateHandler(new ConcurrencyProbeHandler(probe));
        using var secondHandler = CreateHandler(new ConcurrencyProbeHandler(probe));
        using var firstClient = new HttpClient(firstHandler);
        using var secondClient = new HttpClient(secondHandler);

        var requests = Enumerable.Range(0, 4)
            .Select(index => (index % 2 == 0 ? firstClient : secondClient)
                .GetAsync($"https://brapi.dev/api/test/{index}"));

        var responses = await Task.WhenAll(requests);

        Assert.All(responses, response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
        Assert.Equal(1, probe.MaxConcurrency);

        foreach (var response in responses)
            response.Dispose();
    }

    [Fact]
    public async Task SendAsync_RepeteRecusaTransitoriaDeConcorrencia()
    {
        var inner = new ConcurrencyLimitOnceHandler();
        using var handler = CreateHandler(inner);
        using var client = new HttpClient(handler);

        using var response = await client.GetAsync("https://brapi.dev/api/test");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(2, inner.RequestCount);
    }

    private static BrapiResilienceHandler CreateHandler(HttpMessageHandler inner) =>
        new(NullLogger<BrapiResilienceHandler>.Instance) { InnerHandler = inner };

    private sealed class ConcurrencyProbeHandler(ConcurrencyProbe probe) : HttpMessageHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            probe.Enter();
            try
            {
                await Task.Delay(25, cancellationToken);
                return new HttpResponseMessage(HttpStatusCode.OK);
            }
            finally
            {
                probe.Exit();
            }
        }
    }

    private sealed class ConcurrencyProbe
    {
        private int _activeRequests;
        private int _maxConcurrency;

        public int MaxConcurrency => _maxConcurrency;

        public void Enter()
        {
            var active = Interlocked.Increment(ref _activeRequests);
            UpdateMaximum(active);
        }

        public void Exit() => Interlocked.Decrement(ref _activeRequests);

        private void UpdateMaximum(int value)
        {
            var current = _maxConcurrency;
            while (value > current)
            {
                var observed = Interlocked.CompareExchange(ref _maxConcurrency, value, current);
                if (observed == current) return;
                current = observed;
            }
        }
    }

    private sealed class ConcurrencyLimitOnceHandler : HttpMessageHandler
    {
        private int _requestCount;
        public int RequestCount => _requestCount;

        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            if (Interlocked.Increment(ref _requestCount) == 1)
            {
                var limited = new HttpResponseMessage(HttpStatusCode.TooManyRequests);
                limited.Headers.TryAddWithoutValidation("X-Brapi-Concurrency-Limit", "1");
                limited.Headers.RetryAfter = new RetryConditionHeaderValue(TimeSpan.Zero);
                return Task.FromResult(limited);
            }

            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK));
        }
    }
}
