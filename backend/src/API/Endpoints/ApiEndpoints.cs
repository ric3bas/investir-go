using InvestirGo.API.Application.DTOs;
using InvestirGo.API.Application.Interfaces;
using InvestirGo.API.Application.Security.Services;
using InvestirGo.API.Domain.Entities;
using InvestirGo.API.Infrastructure.Services;

namespace InvestirGo.API.API.Endpoints;

public static class ApiEndpoints
{
    public static void MapInvestirEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api");

        // ----------------- CARTEIRA -----------------
        group.MapGet("/carteira/posicoes", async (ICarteiraService carteiraService, ICurrentUserService currentUser) =>
        {
            var posicoes = await carteiraService.ObterPosicoesAsync(currentUser.UserId);
            return Results.Ok(posicoes);
        }).WithTags("Carteira").RequireAuthorization();

        group.MapGet("/carteira/resumo", async (ICarteiraService carteiraService, ICurrentUserService currentUser) =>
        {
            var resumo = await carteiraService.ObterResumoAsync(currentUser.UserId);
            return Results.Ok(resumo);
        }).WithTags("Carteira").RequireAuthorization();

        group.MapGet("/mercado/painel", async (
            bool? forcar,
            MercadoPainelService mercadoService,
            CancellationToken cancellationToken) =>
        {
            try
            {
                var painel = await mercadoService.ObterAsync(forcar == true, cancellationToken);
                return Results.Ok(painel);
            }
            catch (MarketDataException ex)
            {
                return Results.Problem(
                    detail: ex.Message,
                    statusCode: StatusCodes.Status502BadGateway,
                    title: "Indicadores de mercado indisponíveis");
            }
        }).WithTags("Mercado").RequireAuthorization();

        // ----------------- ANÁLISE FUNDAMENTALISTA SOB DEMANDA -----------------
        group.MapGet("/analise-fundamentalista/empresas", async (
            string? busca,
            FundamentalAnalysisService analysisService,
            AtivoCatalogService catalogService,
            CancellationToken cancellationToken) =>
        {
            if (string.IsNullOrWhiteSpace(busca) || busca.Trim().Length < 2)
                return Results.Ok(Array.Empty<EmpresaPesquisaDto>());

            try
            {
                var empresas = await analysisService.PesquisarEmpresasAsync(busca, cancellationToken);
                await catalogService.SincronizarResultadosAsync(empresas, cancellationToken);
                return Results.Ok(empresas);
            }
            catch (MarketDataException ex)
            {
                return Results.Problem(
                    detail: ex.Message,
                    statusCode: StatusCodes.Status502BadGateway,
                    title: "Pesquisa de empresas indisponível");
            }
        }).WithTags("Análise fundamentalista").RequireAuthorization();

        group.MapGet("/analise-fundamentalista/{ticker}", async (
            string ticker,
            FundamentalAnalysisService analysisService,
            AtivoCatalogService catalogService,
            CancellationToken cancellationToken) =>
        {
            try
            {
                var ativo = await catalogService.GarantirAtivoAsync(ticker, cancellationToken);
                if (ativo is null)
                    return Results.NotFound(new { message = $"Ticker '{ticker.Trim().ToUpperInvariant()}' não encontrado nas fontes de mercado." });

                var analysis = await analysisService.AnalisarAsync(ticker, cancellationToken);
                return Results.Ok(analysis);
            }
            catch (MarketDataException ex)
            {
                return Results.Problem(
                    detail: ex.Message,
                    statusCode: StatusCodes.Status502BadGateway,
                    title: "Análise fundamentalista indisponível");
            }
        }).WithTags("Análise fundamentalista").RequireAuthorization();

        // ----------------- APURACAO FISCAL / DARF -----------------
        group.MapGet("/fiscal/apuracao", async (int? ano, IApuracaoFiscalService fiscalService, ICurrentUserService currentUser) =>
        {
            var anoApuracao = ano ?? DateTime.Today.Year;
            if (anoApuracao is < 2000 or > 2100)
                return Results.BadRequest(new { message = "Ano de apuracao invalido." });
            if (!currentUser.UserId.HasValue)
                return Results.Unauthorized();

            var apuracao = await fiscalService.CalcularAsync(currentUser.UserId.Value, anoApuracao);
            return Results.Ok(apuracao);
        }).WithTags("Fiscal").RequireAuthorization();

        group.MapGet("/fiscal/darf-encargos", async (
            decimal valorPrincipal,
            DateTime vencimento,
            DateTime? dataPagamento,
            DarfEncargosService encargosService,
            CancellationToken cancellationToken) =>
        {
            if (valorPrincipal <= 0)
                return Results.BadRequest(new { message = "Valor principal inválido." });

            var resultado = await encargosService.CalcularAsync(
                valorPrincipal,
                vencimento,
                dataPagamento,
                cancellationToken);
            return Results.Ok(resultado);
        }).WithTags("Fiscal").RequireAuthorization();

        group.MapPut("/fiscal/darf-pagamentos/{ano:int}/{mes:int}", async (
            int ano,
            int mes,
            IApuracaoFiscalService fiscalService,
            IDarfPagamentoRepository pagamentoRepository,
            ICurrentUserService currentUser) =>
        {
            if (ano is < 2000 or > 2100 || mes is < 1 or > 12)
                return Results.BadRequest(new { message = "Competência de DARF inválida." });
            if (!currentUser.UserId.HasValue)
                return Results.Unauthorized();

            var apuracao = await fiscalService.CalcularAsync(currentUser.UserId.Value, ano);
            var mesApurado = apuracao.Meses.SingleOrDefault(item => item.Mes == mes);
            if (mesApurado is null || !mesApurado.DarfDevido)
                return Results.BadRequest(new { message = "Esta competência não possui DARF a pagar." });

            var pagamento = await pagamentoRepository.RegistrarAsync(
                currentUser.UserId.Value,
                ano,
                mes,
                BrazilMarketClock.Now.Date);

            return Results.Ok(new DarfPagamentoDto(
                pagamento.Ano,
                pagamento.Mes,
                pagamento.DataPagamento));
        }).WithTags("Fiscal").RequireAuthorization();

        group.MapDelete("/fiscal/darf-pagamentos/{ano:int}/{mes:int}", async (
            int ano,
            int mes,
            IDarfPagamentoRepository pagamentoRepository,
            ICurrentUserService currentUser) =>
        {
            if (ano is < 2000 or > 2100 || mes is < 1 or > 12)
                return Results.BadRequest(new { message = "Competência de DARF inválida." });
            if (!currentUser.UserId.HasValue)
                return Results.Unauthorized();

            await pagamentoRepository.ExcluirAsync(currentUser.UserId.Value, ano, mes);
            return Results.NoContent();
        }).WithTags("Fiscal").RequireAuthorization();

        // ----------------- OPERAÇÕES (COMPRAS & VENDAS) -----------------
        group.MapGet("/operacoes", async (string? ticker, string? tipo, IOperacaoRepository operacaoRepo, ICurrentUserService currentUser) =>
        {
            var operacoes = await operacaoRepo.ObterTodasAsync(ticker, tipo, currentUser.UserId);
            return Results.Ok(operacoes);
        }).WithTags("Operacoes").RequireAuthorization();

        group.MapGet("/operacoes/{id:int}", async (int id, IOperacaoRepository operacaoRepo, ICurrentUserService currentUser) =>
        {
            var op = await operacaoRepo.ObterPorIdAsync(id);
            if (op is null) return Results.NotFound(new { message = "Operação não encontrada" });

            // Autorização por recurso: impede visualização de dados de outros usuários (IDOR)
            if (currentUser.IsAuthenticated && op.UserId.HasValue && op.UserId != currentUser.UserId && !currentUser.IsAdmin)
            {
                return Results.Problem(detail: "Acesso negado ao recurso solicitado.", statusCode: StatusCodes.Status403Forbidden);
            }

            return Results.Ok(op);
        }).WithTags("Operacoes").RequireAuthorization();

        group.MapPost("/operacoes", async (
            CriarOperacaoDto dto,
            IOperacaoRepository operacaoRepo,
            AtivoCatalogService catalogService,
            ICurrentUserService currentUser,
            CancellationToken cancellationToken) =>
        {
            if (dto.Quantidade <= 0 || dto.PrecoUnitario <= 0)
            {
                return Results.BadRequest(new { message = "Quantidade e Preço Unitário devem ser maiores que zero." });
            }

            int ativoId = dto.AtivoId ?? 0;
            if (ativoId <= 0 && !string.IsNullOrWhiteSpace(dto.Ticker))
            {
                var ativoExistente = await catalogService.GarantirAtivoAsync(dto.Ticker, cancellationToken);
                if (ativoExistente is null)
                {
                    return Results.BadRequest(new
                    {
                        message = $"Ticker '{dto.Ticker.Trim().ToUpper()}' não encontrado nas fontes de mercado."
                    });
                }
                else
                {
                    ativoId = ativoExistente.Id;
                }
            }

            if (ativoId <= 0)
            {
                return Results.BadRequest(new { message = "Ativo não informado ou inválido." });
            }

            var operacao = new Operacao
            {
                AtivoId = ativoId,
                UserId = currentUser.UserId,
                TipoOperacao = dto.TipoOperacao.Trim().ToUpper(),
                DataOperacao = dto.DataOperacao == default ? DateTime.UtcNow.Date : dto.DataOperacao.Date,
                Quantidade = dto.Quantidade,
                PrecoUnitario = dto.PrecoUnitario,
                ValorTotal = dto.Quantidade * dto.PrecoUnitario,
                Taxas = dto.Taxas,
                Observacoes = dto.Observacoes
            };

            var id = await operacaoRepo.CriarAsync(operacao);
            operacao.Id = id;

            return Results.Created($"/api/operacoes/{id}", operacao);
        }).WithTags("Operacoes").RequireAuthorization();

        group.MapDelete("/operacoes/{id:int}", async (int id, IOperacaoRepository operacaoRepo, ICurrentUserService currentUser) =>
        {
            var op = await operacaoRepo.ObterPorIdAsync(id);
            if (op is null) return Results.NotFound(new { message = "Operação não encontrada" });

            // Autorização por recurso: impede exclusão indevida de dados de outros usuários (IDOR)
            if (currentUser.IsAuthenticated && op.UserId.HasValue && op.UserId != currentUser.UserId && !currentUser.IsAdmin)
            {
                return Results.Problem(detail: "Acesso negado ao recurso solicitado.", statusCode: StatusCodes.Status403Forbidden);
            }

            var deletado = await operacaoRepo.ExcluirAsync(id);
            return deletado ? Results.NoContent() : Results.NotFound(new { message = "Operação não encontrada" });
        }).WithTags("Operacoes").RequireAuthorization();

        group.MapPost("/carteira/importacao-b3/previa", async (
            IFormFile arquivo,
            ImportacaoB3Service importacaoService,
            ICurrentUserService currentUser,
            CancellationToken cancellationToken) =>
        {
            if (!currentUser.UserId.HasValue) return Results.Unauthorized();
            try
            {
                var previa = await importacaoService.GerarPreviaAsync(
                    arquivo,
                    currentUser.UserId.Value,
                    cancellationToken);
                return Results.Ok(previa);
            }
            catch (ImportacaoB3Exception ex)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .WithTags("Carteira")
        .RequireAuthorization()
        .DisableAntiforgery();

        group.MapPost("/carteira/importacao-b3/confirmar", async (
            IFormFile arquivo,
            ImportacaoB3Service importacaoService,
            ICurrentUserService currentUser,
            CancellationToken cancellationToken) =>
        {
            if (!currentUser.UserId.HasValue) return Results.Unauthorized();
            try
            {
                var resultado = await importacaoService.ImportarAsync(
                    arquivo,
                    currentUser.UserId.Value,
                    cancellationToken);
                return Results.Ok(resultado);
            }
            catch (ImportacaoB3Exception ex)
            {
                return Results.BadRequest(new { message = ex.Message });
            }
        })
        .WithTags("Carteira")
        .RequireAuthorization()
        .DisableAntiforgery();

        // ----------------- PROVENTOS -----------------
        group.MapGet("/proventos", async (string? ticker, int? ano, IProventoRepository proventoRepo, ICurrentUserService currentUser) =>
        {
            var proventos = await proventoRepo.ObterTodosAsync(ticker, ano, currentUser.UserId);
            return Results.Ok(proventos);
        }).WithTags("Proventos").RequireAuthorization();

        group.MapPost("/proventos", async (CriarProventoDto dto, IProventoRepository proventoRepo, IAtivoRepository ativoRepo, ICurrentUserService currentUser) =>
        {
            int ativoId = dto.AtivoId ?? 0;
            if (ativoId <= 0 && !string.IsNullOrWhiteSpace(dto.Ticker))
            {
                var ativo = await ativoRepo.ObterPorTickerAsync(dto.Ticker.Trim().ToUpper());
                if (ativo is null)
                {
                    return Results.BadRequest(new { message = $"Ativo '{dto.Ticker}' não encontrado." });
                }
                ativoId = ativo.Id;
            }

            if (ativoId <= 0)
            {
                return Results.BadRequest(new { message = "Ativo não informado ou inválido." });
            }

            var provento = new Provento
            {
                AtivoId = ativoId,
                UserId = currentUser.UserId,
                TipoProvento = dto.TipoProvento,
                DataCom = dto.DataCom,
                DataPagamento = dto.DataPagamento == default ? DateTime.UtcNow.Date : dto.DataPagamento.Date,
                ValorPorCota = dto.ValorPorCota,
                QuantidadeCotas = dto.QuantidadeCotas,
                ValorTotal = dto.ValorTotal > 0 ? dto.ValorTotal : (dto.ValorPorCota * dto.QuantidadeCotas),
                Observacoes = dto.Observacoes
            };

            var id = await proventoRepo.CriarAsync(provento);
            provento.Id = id;

            return Results.Created($"/api/proventos/{id}", provento);
        }).WithTags("Proventos").RequireAuthorization();

        group.MapDelete("/proventos/{id:int}", async (int id, IProventoRepository proventoRepo, ICurrentUserService currentUser) =>
        {
            var provento = await proventoRepo.ObterPorIdAsync(id);
            if (provento is null) return Results.NotFound(new { message = "Provento não encontrado" });
            if (provento.UserId.HasValue && provento.UserId != currentUser.UserId && !currentUser.IsAdmin)
                return Results.Forbid();
            var deletado = await proventoRepo.ExcluirAsync(id);
            return deletado ? Results.NoContent() : Results.NotFound(new { message = "Provento não encontrado" });
        }).WithTags("Proventos").RequireAuthorization();

        // ----------------- ATIVOS (TOP 30 E CATÁLOGO) -----------------
        group.MapGet("/ativos/pesquisar", async (
            string? busca,
            AtivoCatalogService catalogService,
            CancellationToken cancellationToken) =>
        {
            if (string.IsNullOrWhiteSpace(busca) || busca.Trim().Length < 2)
                return Results.Ok(Array.Empty<Ativo>());

            try
            {
                var ativos = await catalogService.PesquisarAsync(busca, cancellationToken);
                return Results.Ok(ativos);
            }
            catch (MarketDataException ex)
            {
                return Results.Problem(ex.Message, statusCode: StatusCodes.Status502BadGateway,
                    title: "Pesquisa de ativos indisponível");
            }
        }).WithTags("Ativos").RequireAuthorization();

        group.MapGet("/ativos", async (IAtivoRepository ativoRepo) =>
        {
            var ativos = await ativoRepo.ObterTodosAsync();
            return Results.Ok(ativos);
        }).WithTags("Ativos");

        group.MapGet("/ativos/{ticker}", async (string ticker, IAtivoRepository ativoRepo) =>
        {
            var ativo = await ativoRepo.ObterPorTickerAsync(ticker);
            return ativo is not null ? Results.Ok(ativo) : Results.NotFound(new { message = "Ativo não encontrado" });
        }).WithTags("Ativos");

        group.MapPost("/ativos", async (
            CriarAtivoDto dto,
            IAtivoRepository ativoRepo,
            MarketDataService marketData,
            CancellationToken cancellationToken) =>
        {
            var existente = await ativoRepo.ObterPorTickerAsync(dto.Ticker);
            if (existente is not null)
            {
                return Results.Conflict(new { message = $"Ativo com ticker {dto.Ticker} já cadastrado." });
            }

            var tipoNormalizado = NormalizarClasseFiscal(dto.Tipo);
            if (string.IsNullOrEmpty(tipoNormalizado))
                return Results.BadRequest(new { message = "Classe fiscal do ativo inválida." });

            BrapiResult? cotacao = null;
            try
            {
                cotacao = await marketData.ObterDadosCompletosAsync(dto.Ticker, cancellationToken);
            }
            catch (MarketDataException) when (dto.PrecoAtual > 0)
            {
                // Derivativos, ouro e ativos customizados podem não existir no provedor.
                // Nesses casos, preserva o preço explicitamente informado pelo usuário.
            }
            catch (MarketDataException ex)
            {
                return Results.Problem(ex.Message, statusCode: StatusCodes.Status502BadGateway,
                    title: "Cotação de mercado indisponível");
            }

            var ativo = new Ativo
            {
                Ticker = dto.Ticker.Trim().ToUpper(),
                Nome = dto.Nome,
                Tipo = tipoNormalizado,
                Setor = dto.Setor,
                PrecoAtual = cotacao?.RegularMarketPrice ?? dto.PrecoAtual,
                VariacaoDia = cotacao?.RegularMarketChangePercent ?? dto.VariacaoDia,
                DividendYield = dto.DividendYield
            };

            var id = await ativoRepo.CriarAsync(ativo);
            ativo.Id = id;

            return Results.Created($"/api/ativos/{ativo.Ticker}", ativo);
        }).WithTags("Ativos").RequireAuthorization();

        group.MapPut("/ativos/{id:int}/classe-fiscal", async (
            int id,
            AtualizarClasseFiscalDto dto,
            IAtivoRepository ativoRepo) =>
        {
            var classe = NormalizarClasseFiscal(dto.ClasseFiscal);
            if (string.IsNullOrEmpty(classe))
                return Results.BadRequest(new { message = "Classe fiscal do ativo inválida." });
            if (await ativoRepo.ObterPorIdAsync(id) is null)
                return Results.NotFound(new { message = "Ativo não encontrado." });

            await ativoRepo.AtualizarTipoAsync(id, classe);
            return Results.Ok(new { id, classeFiscal = classe });
        }).WithTags("Ativos").RequireAuthorization();

        group.MapPost("/ativos/atualizar-cotacoes", async (
            AtualizarCotacoesRequestDto? request,
            CotacaoAtualizacaoService cotacaoService,
            ICarteiraService carteiraService,
            ICurrentUserService currentUser,
            CancellationToken cancellationToken) =>
        {
            IEnumerable<string>? tickersParaAtualizar = request?.Tickers;

            // Se nenhum ticker for especificado, filtra automaticamente apenas os ativos em custódia na carteira
            if (tickersParaAtualizar == null || !tickersParaAtualizar.Any())
            {
                var posicoes = await carteiraService.ObterPosicoesAsync(currentUser.UserId);
                var tickersCustodia = posicoes
                    .Where(p => p.QuantidadeCustodia > 0)
                    .Select(p => p.Ticker)
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToList();

                if (tickersCustodia.Count > 0)
                {
                    tickersParaAtualizar = tickersCustodia;
                }
            }

            var resultado = await cotacaoService.AtualizarAsync(tickersParaAtualizar, cancellationToken: cancellationToken);
            if (resultado.TotalConsultados > 0 && resultado.Atualizados == 0)
            {
                return Results.Problem(
                    detail: resultado.MotivoFalha ?? "A fonte de mercado não atualizou nenhum ativo. Os valores anteriores foram preservados.",
                    statusCode: StatusCodes.Status502BadGateway,
                    title: "Cotações indisponíveis");
            }

            return Results.Ok(resultado);
        }).WithTags("Ativos").RequireAuthorization();

        // ----------------- HISTÓRICO REAL DE MERCADO -----------------
        group.MapGet("/ativos/{ticker}/historico", async (
            string ticker,
            string? periodo,
            IAtivoRepository ativoRepo,
            MarketDataService marketData,
            CancellationToken cancellationToken) =>
        {
            var ativo = await ativoRepo.ObterPorTickerAsync(ticker);
            if (ativo is null) return Results.NotFound(new { message = "Ativo não encontrado" });
            try
            {
                var historico = await marketData.ObterHistoricoAsync(
                    ativo.Ticker, periodo ?? "1D", ativo.Nome, cancellationToken);
                return Results.Ok(historico);
            }
            catch (MarketDataException ex)
            {
                return Results.Problem(ex.Message, statusCode: StatusCodes.Status502BadGateway,
                    title: "Histórico de mercado indisponível");
            }
        }).WithTags("Ativos");

        // ----------------- PERFORMANCE & RANKING (TOP 7) -----------------
        group.MapGet("/ativos/performance", async (
            string? periodo,
            string? filtroTipo,
            IAtivoRepository ativoRepo,
            MarketDataService marketData,
            CancellationToken cancellationToken) =>
        {
            var p = string.IsNullOrWhiteSpace(periodo) ? "1D" : periodo.ToUpper();
            var ativos = await ativoRepo.ObterTodosAsync();

            if (!string.IsNullOrWhiteSpace(filtroTipo) && !filtroTipo.Equals("TODOS", StringComparison.OrdinalIgnoreCase))
            {
                ativos = ativos.Where(a => a.Tipo.Equals(filtroTipo, StringComparison.OrdinalIgnoreCase));
            }

            var ranking = new List<PerformanceAtivoDto>();
            foreach (var a in ativos)
            {
                decimal varPct;
                decimal pInicial;
                if (p == "1D")
                {
                    varPct = a.VariacaoDia;
                    pInicial = varPct == -100 ? a.PrecoAtual : Math.Round(a.PrecoAtual / (1 + varPct / 100m), 2);
                }
                else
                {
                    try
                    {
                        var historico = await marketData.ObterHistoricoAsync(a.Ticker, p, a.Nome, cancellationToken);
                        varPct = historico.VariacaoPercentual;
                        pInicial = historico.PrecoInicial;
                    }
                    catch (MarketDataException)
                    {
                        continue;
                    }
                }
                decimal vReais = Math.Round(a.PrecoAtual - pInicial, 2);
                ranking.Add(new PerformanceAtivoDto(
                    Posicao: 0,
                    Ticker: a.Ticker,
                    Nome: a.Nome,
                    Tipo: a.Tipo,
                    Setor: a.Setor,
                    PrecoAtual: a.PrecoAtual,
                    PrecoInicial: pInicial,
                    VariacaoPercentual: Math.Round(varPct, 2),
                    VariacaoReais: vReais,
                    IsAlta: varPct >= 0
                ));
            }

            var top7Altas = ranking.OrderByDescending(r => r.VariacaoPercentual).Take(7).Select((r, idx) => r with { Posicao = idx + 1 }).ToList();
            var top7Baixas = ranking.OrderBy(r => r.VariacaoPercentual).Take(7).Select((r, idx) => r with { Posicao = idx + 1 }).ToList();

            return Results.Ok(new
            {
                Periodo = p,
                Top7Altas = top7Altas,
                Top7Baixas = top7Baixas,
                DestaqueAlta = top7Altas.FirstOrDefault(),
                DestaqueBaixa = top7Baixas.FirstOrDefault()
            });
        }).WithTags("Ativos");

        // ----------------- NOTÍCIAS & MERCADO -----------------
        group.MapGet("/noticias", () =>
        {
            var noticias = new List<NoticiaAtivoDto>
            {
                new("1", "PETR4", new[] { "PRIO3" }, "Petrobras aprova pagamento de R$ 13,8 bilhões em dividendos extraordinários", "O Conselho de Administração aprovou distribuição de proventos mantendo yield atrativo.", "InfoMoney", "27/11/2026", "Proventos", "Positivo"),
                new("2", "MXRF11", new[] { "CPTS11" }, "Maxi Renda (MXRF11) anuncia provento mensal e base atinge 1,1 milhão de cotistas", "Distribuição mensal estável com dividend yield anualizado acima de 12%.", "Funds Explorer", "27/11/2026", "Proventos", "Positivo"),
                new("3", "PRIO3", null, "PRIO atinge novo recorde de produção no Campo de Frade", "Produção diária supera estimativas com queda de 8% no custo de extração.", "Brazil Journal", "27/11/2026", "Fato Relevante", "Positivo"),
                new("4", "VALE3", null, "Vale avança em negociações e amplia exportações de minério premium", "Companhia mantém liderança em minério de alto teor e avança em acordo de reparação.", "Valor Econômico", "27/11/2026", "Resultado", "Neutro"),
                new("5", "BBAS3", new[] { "ITUB4" }, "Banco do Brasil registra ROE acima de 21% com crédito rural em alta", "Instituição financeira reforça projeção de lucros e payout sustentável para o exercício.", "Suno Research", "27/11/2026", "Resultado", "Positivo"),
                new("6", "HGLG11", new[] { "BTLG11" }, "CSHG Logística renova contratos atípicos e zera vacância em galpões SP", "Contratos atípicos indexados ao IPCA trazem estabilidade para os próximos 5 anos.", "Clube FII", "27/11/2026", "Fato Relevante", "Positivo"),
                new("7", "WEGE3", null, "WEG fecha contrato de US$ 120 milhões para fornecimento na Europa", "Multinacional expande negócios em inteligência industrial e transição energética.", "Valor Econômico", "26/11/2026", "Fato Relevante", "Positivo"),
                new("8", "XPML11", new[] { "VISC11" }, "XP Malls conclui aquisição em shopping center premium com cap rate atraente", "Nova área locável impulsiona fluxo de receita do fundo imobiliário.", "InfoMoney", "26/11/2026", "Fato Relevante", "Positivo"),
                new("9", "TAEE11", new[] { "TAEE4" }, "Taesa entrega obra de linha de transmissão com 6 meses de antecedência e antecipa RAP integral", "A transmissora de energia garantiu o direito ao recebimento da Receita Anual Permitida de forma antecipada.", "Suno Research", "26/11/2026", "Fato Relevante", "Positivo"),
                new("10", "ITUB4", new[] { "ITSA4" }, "Itaú Unibanco expande margem com clientes e reduz custo de captação digital", "O maior banco privado do Brasil apresentou crescimento consistente nas receitas de serviços.", "Exame Invest", "26/11/2026", "Resultado", "Positivo")
            };
            return Results.Ok(noticias);
        }).WithTags("Noticias");
    }

    private static string NormalizarClasseFiscal(string? tipo) => (tipo ?? string.Empty).Trim().ToUpperInvariant() switch
    {
        "ACAO" or "AÇÃO" or "BR_STOCK_SPOT" => "Acao",
        "ETF" => "ETF",
        "BDR" => "BDR",
        "FII" => "FII",
        "FIAGRO" => "FIAGRO",
        "OPTION" or "OPCAO" or "OPÇÃO" => "OPTION",
        "FUTURE" or "FUTURO" => "FUTURE",
        "GOLD" or "OURO" => "GOLD",
        "OTHER" or "OUTRO" => "OTHER",
        _ => string.Empty
    };
}
