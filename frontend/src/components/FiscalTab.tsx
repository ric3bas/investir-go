import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  Calculator,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  ExternalLink,
  Info,
  Loader2,
  ReceiptText,
  RefreshCw,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import { InvestirApi } from '../services/api';
import { ApuracaoFiscal, ApuracaoFiscalMensal, DarfEncargos } from '../types';
import { usePrivacy } from '../context/PrivacyContext';

const mesesCurtos = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];

const numero = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quantidade = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 8 });

const dataBrasileira = (valor: string) => {
  const [data] = valor.split('T');
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
};

const resultadoClass = (valor: number) => valor > 0 ? 'text-emerald-300' : valor < 0 ? 'text-rose-300' : 'text-slate-300';

const mensagemErroFiscal = (erro: unknown) => {
  if (!axios.isAxiosError<{ message?: string; detail?: string; title?: string }>(erro))
    return 'Falha inesperada ao calcular a apuração fiscal.';

  const status = erro.response?.status;
  if (status === 404)
    return 'A API em execução ainda não possui a rota fiscal. Reinicie ou publique a versão atual do backend.';
  if (status === 401)
    return 'Sua sessão expirou. Entre novamente para consultar a apuração fiscal.';
  if (status === 403)
    return 'Sua conta não tem autorização para consultar esta apuração.';
  if (status && status >= 500)
    return erro.response?.data?.detail || erro.response?.data?.message || `A API encontrou um erro durante o cálculo (HTTP ${status}).`;
  if (!erro.response)
    return 'Não foi possível alcançar a API. Verifique se o backend está online e se VITE_API_URL aponta para o endereço correto.';
  return erro.response.data?.message || erro.response.data?.detail || `A consulta fiscal falhou (HTTP ${status}).`;
};

const StatusBadge: React.FC<{ mes: ApuracaoFiscalMensal }> = ({ mes }) => {
  const classe = mes.pago
    ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200'
    : mes.darfDevido
    ? 'border-amber-400/25 bg-amber-400/10 text-amber-200'
    : mes.saldoAbaixoMinimo > 0
      ? 'border-cyan-400/20 bg-cyan-400/10 text-cyan-200'
      : 'border-emerald-400/20 bg-emerald-400/10 text-emerald-200';
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] ${classe}`}>{mes.situacao}</span>;
};

export const FiscalTab: React.FC = () => {
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(anoAtual);
  const [apuracao, setApuracao] = useState<ApuracaoFiscal | null>(null);
  const [mesSelecionado, setMesSelecionado] = useState(new Date().getMonth() + 1);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const [ativoAtualizando, setAtivoAtualizando] = useState<number | null>(null);
  const [explicativoAberto, setExplicativoAberto] = useState(false);
  const [pagamentoAtualizando, setPagamentoAtualizando] = useState(false);
  const [erroPagamento, setErroPagamento] = useState<string | null>(null);
  const { esconderValores } = usePrivacy();

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    setErro(null);
    InvestirApi.getApuracaoFiscal(ano)
      .then((dados) => {
        if (!ativo) return;
        setApuracao(dados);
        const comMovimento = [...dados.meses].reverse().find((mes) =>
          mes.vendasAcoes + mes.vendasOuro + mes.vendasOutros + mes.vendasFiis + mes.vendasDayTrade > 0);
        const preferido = ano === anoAtual ? new Date().getMonth() + 1 : comMovimento?.mes ?? 12;
        setMesSelecionado(preferido);
      })
      .catch((erroConsulta) => ativo && setErro(mensagemErroFiscal(erroConsulta)))
      .finally(() => ativo && setCarregando(false));
    return () => { ativo = false; };
  }, [ano, anoAtual, versao]);

  const mes = useMemo(
    () => apuracao?.meses.find((item) => item.mes === mesSelecionado) ?? null,
    [apuracao, mesSelecionado],
  );

  const moeda = (valor: number) => esconderValores ? 'R$ ••••••' : `R$ ${numero.format(valor)}`;
  const totalVendasComuns = mes ? mes.vendasAcoes + mes.vendasOuro + mes.vendasOutros + mes.vendasFiis : 0;
  const totalPrejuizo = mes ? mes.saldoPrejuizoComum + mes.saldoPrejuizoFiis + mes.saldoPrejuizoDayTrade : 0;

  const atualizarClasse = async (ativoId: number, classeFiscal: string) => {
    setAtivoAtualizando(ativoId);
    try {
      await InvestirApi.atualizarClasseFiscal(ativoId, classeFiscal);
      setVersao((valor) => valor + 1);
    } catch {
      setErro('Não foi possível atualizar a regra de imposto deste ativo.');
    } finally {
      setAtivoAtualizando(null);
    }
  };

  const marcarDarfComoPago = async (item: ApuracaoFiscalMensal) => {
    setPagamentoAtualizando(true);
    setErroPagamento(null);
    try {
      const pagamento = await InvestirApi.registrarPagamentoDarf(item.ano, item.mes);
      setApuracao((atual) => atual ? {
        ...atual,
        meses: atual.meses.map((mesAtual) => mesAtual.mes === item.mes ? {
          ...mesAtual,
          pago: true,
          dataPagamento: pagamento.dataPagamento,
          situacao: 'Pago',
        } : mesAtual),
      } : atual);
    } catch (erroPagamentoDarf) {
      const detalhe = axios.isAxiosError<{ message?: string }>(erroPagamentoDarf)
        ? erroPagamentoDarf.response?.data?.message
        : null;
      setErroPagamento(detalhe || 'Não foi possível registrar o pagamento do DARF.');
    } finally {
      setPagamentoAtualizando(false);
    }
  };

  const desfazerPagamentoDarf = async (item: ApuracaoFiscalMensal) => {
    setPagamentoAtualizando(true);
    setErroPagamento(null);
    try {
      await InvestirApi.removerPagamentoDarf(item.ano, item.mes);
      setApuracao((atual) => atual ? {
        ...atual,
        meses: atual.meses.map((mesAtual) => mesAtual.mes === item.mes ? {
          ...mesAtual,
          pago: false,
          dataPagamento: null,
          situacao: 'DARF estimado',
        } : mesAtual),
      } : atual);
    } catch {
      setErroPagamento('Não foi possível desfazer o registro de pagamento.');
    } finally {
      setPagamentoAtualizando(false);
    }
  };

  if (carregando) {
    return <div className="flex min-h-[520px] items-center justify-center text-slate-400"><Loader2 className="mr-3 h-5 w-5 animate-spin text-emerald-400" /> Calculando operações do ano...</div>;
  }

  if (erro || !apuracao || !mes) {
    return (
      <div className="mx-auto mt-12 max-w-xl rounded-2xl border border-rose-400/20 bg-rose-500/5 p-6 text-center">
        <AlertTriangle className="mx-auto mb-3 h-7 w-7 text-rose-300" />
        <p className="font-semibold text-slate-100">{erro ?? 'Apuração indisponível.'}</p>
        <button type="button" onClick={() => setVersao((valor) => valor + 1)} className="mx-auto mt-5 inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.04] px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-emerald-400/30 hover:bg-emerald-400/[0.07] hover:text-emerald-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/40"><RefreshCw className="h-3.5 w-3.5" /> Tentar novamente</button>
      </div>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[1500px] space-y-4 sm:space-y-5">
      <header className="flex flex-col justify-between gap-3 pb-1 xl:flex-row xl:items-center">
        <div className="flex items-center gap-3">
          <div className="ig-icon-tile">
            <Scale className="h-5 w-5 stroke-[1.8]" />
          </div>
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
              Impostos sobre investimentos
            </div>
            <h2 className="text-lg font-black leading-snug tracking-tight text-white sm:text-xl">Apuração e DARF</h2>
            <p className="mt-0.5 max-w-3xl text-[11px] text-slate-500 sm:text-xs">
              Veja como o imposto foi calculado a partir das suas compras e vendas. As operações são separadas por tipo para aplicar as regras corretas.
            </p>
          </div>
        </div>
        <div className="flex w-full items-center justify-between gap-1 rounded-xl border border-white/[0.08] bg-[#090e19] p-1 shadow-[0_1px_0_rgba(255,255,255,0.04)_inset] sm:w-auto sm:justify-start">
          <button type="button" onClick={() => setAno((valor) => valor - 1)} className="rounded-lg p-2 text-slate-400 transition hover:bg-white/[0.05] hover:text-white" aria-label="Ano anterior"><ChevronLeft className="h-4 w-4" /></button>
          <span className="min-w-20 text-center font-mono text-sm font-bold tabular-nums text-white">{ano}</span>
          <button type="button" onClick={() => setAno((valor) => Math.min(anoAtual, valor + 1))} disabled={ano >= anoAtual} className="rounded-lg p-2 text-slate-400 transition hover:bg-white/[0.05] hover:text-white disabled:cursor-not-allowed disabled:opacity-30" aria-label="Próximo ano"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </header>

      <section className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#080d18] shadow-[0_1px_0_rgba(255,255,255,0.04)_inset,0_24px_70px_rgba(0,0,0,0.22)] sm:rounded-3xl">
        <div className="grid xl:grid-cols-[1.12fr_0.88fr]">
          <div className="relative overflow-hidden p-4 sm:p-5">
            <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-emerald-500/[0.08] blur-3xl" />
            <div className="relative grid items-start gap-4 min-[480px]:grid-cols-[minmax(0,1fr)_auto]">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-400"><ReceiptText className="h-4 w-4 text-emerald-300" /> {mes.pago ? 'Guia de imposto paga' : 'Guia de imposto estimada'} · {mes.competencia}</div>
                <p className={`mt-3 font-mono text-3xl font-black tabular-nums sm:text-5xl ${mes.darfDevido && !mes.pago ? 'text-amber-200' : 'text-emerald-300'}`}>{moeda(mes.darfEstimado)}</p>
                <div className="mt-3 flex items-center gap-2 flex-wrap">
                  <StatusBadge mes={mes} />
                  <button
                    type="button"
                    onClick={() => setExplicativoAberto((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                      explicativoAberto
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 shadow-sm shadow-emerald-500/20'
                        : 'border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.10] text-slate-200'
                    }`}
                    title="Ver explicação detalhada do cálculo do mês"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{explicativoAberto ? 'Fechar explicativo' : `Explicativo de ${mes.competencia}`}</span>
                  </button>
                </div>
                {mes.darfDevido && (
                  <div className="mt-4">
                    {mes.pago && mes.dataPagamento ? (
                      <div className="inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.08] px-3 py-2 text-xs text-emerald-100 shadow-[0_1px_0_rgba(255,255,255,0.04)_inset]">
                        <span className="inline-flex items-center gap-2 font-semibold">
                          <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                          Pago em <strong className="font-mono tabular-nums text-white">{dataBrasileira(mes.dataPagamento)}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => desfazerPagamentoDarf(mes)}
                          disabled={pagamentoAtualizando}
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300/75 transition hover:bg-emerald-300/10 hover:text-emerald-200 disabled:cursor-wait disabled:opacity-50"
                        >
                          Desfazer
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => marcarDarfComoPago(mes)}
                        disabled={pagamentoAtualizando}
                        className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-400/[0.09] px-3.5 py-2 text-xs font-bold text-emerald-200 transition duration-200 hover:-translate-y-0.5 hover:border-emerald-300/50 hover:bg-emerald-400/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/50 disabled:cursor-wait disabled:opacity-60"
                      >
                        {pagamentoAtualizando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                        {pagamentoAtualizando ? 'Registrando pagamento...' : 'Marcar como pago hoje'}
                      </button>
                    )}
                    {erroPagamento && <p role="alert" className="mt-2 text-xs text-rose-300">{erroPagamento}</p>}
                  </div>
                )}
              </div>
              <div className="w-fit rounded-2xl border border-white/[0.07] bg-black/20 px-4 py-3 text-left min-[480px]:text-right">
                <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Código da receita</span>
                <span className="mt-1 block font-mono text-2xl font-black tracking-wider text-white">{apuracao.codigoDarf}</span>
              </div>
            </div>

            <div className="relative mt-6 grid grid-cols-2 gap-3 min-[520px]:grid-cols-3 sm:mt-7">
              <div className="col-span-2 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3.5 min-[520px]:col-span-1 sm:p-4">
                <CalendarClock className="mb-3 h-4 w-4 text-cyan-300" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Vencimento estimado</span>
                <strong className="mt-1 block font-mono text-sm tabular-nums text-slate-100">{dataBrasileira(mes.vencimentoEstimado)}</strong>
              </div>
              <div className="rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3.5 sm:p-4">
                <CircleDollarSign className="mb-3 h-4 w-4 text-amber-300" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Imposto bruto</span>
                <strong className="mt-1 block font-mono text-sm tabular-nums text-slate-100">{moeda(mes.impostoBruto)}</strong>
              </div>
              <div className="rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3.5 sm:p-4">
                <ShieldCheck className="mb-3 h-4 w-4 text-emerald-300" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Imposto já retido</span>
                <strong className="mt-1 block font-mono text-sm tabular-nums text-slate-100">− {moeda(mes.irrfCompensado)}</strong>
              </div>
            </div>
          </div>

          <div className="border-t border-white/[0.07] bg-[#0b111e] p-4 sm:p-5 xl:border-l xl:border-t-0">
            <div className="mb-5 flex items-center gap-2"><Calculator className="h-4 w-4 text-emerald-300" /><h3 className="text-sm font-bold text-white">Como chegamos ao valor</h3></div>
            <div className="space-y-3 text-sm">
              <LinhaCalculo label="Lucro tributável em operações comuns" valor={moeda(mes.baseTributavelComum)} detalhe="15%" />
              <LinhaCalculo label="Lucro tributável em fundos imobiliários" valor={moeda(mes.baseTributavelFiis)} detalhe="20%" />
              <LinhaCalculo label="Lucro tributável em operações no mesmo dia" valor={moeda(mes.baseTributavelDayTrade)} detalhe="20%" />
              <LinhaCalculo label="Imposto já retido e descontado" valor={`− ${moeda(mes.irrfCompensado)}`} tom="emerald" />
              <LinhaCalculo label="Valor acumulado de meses anteriores" valor={`+ ${moeda(mes.saldoMesesAnteriores)}`} tom="cyan" />
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-5">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Total da guia de imposto (DARF)</span>
              <span className="font-mono text-lg font-black tabular-nums text-white">{moeda(mes.darfEstimado)}</span>
            </div>
          </div>
        </div>

        {/* Bloco Explicativo do Mês */}
        {explicativoAberto && (
          <ExplicativoMesCard
            mes={mes}
            codigoDarf={apuracao.codigoDarf}
            moeda={moeda}
            totalVendasComuns={totalVendasComuns}
            onFechar={() => setExplicativoAberto(false)}
          />
        )}
      </section>

      <section aria-label="Meses da apuração" className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-12">
        {apuracao.meses.map((item) => {
          const ativo = item.mes === mesSelecionado;
          const movimento = item.vendasAcoes + item.vendasOuro + item.vendasOutros + item.vendasFiis + item.vendasDayTrade > 0;
          return (
            <button
              key={item.mes}
              type="button"
              onClick={() => {
                setMesSelecionado(item.mes);
                setExplicativoAberto(true);
                setErroPagamento(null);
              }}
              className={`group min-h-20 rounded-2xl border px-3 py-3 text-left transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/50 ${ativo ? 'border-emerald-400/40 bg-emerald-400/[0.09] shadow-[0_1px_0_rgba(255,255,255,0.06)_inset]' : item.pago ? 'border-emerald-400/20 bg-emerald-400/[0.035] hover:-translate-y-0.5 hover:border-emerald-400/35' : 'border-white/[0.06] bg-[#090e18] hover:-translate-y-0.5 hover:border-white/[0.14]'}`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-black tracking-[0.14em] ${ativo ? 'text-emerald-300' : 'text-slate-500'}`}>{mesesCurtos[item.mes - 1]}</span>
                {(item.pago || ativo) && <span className="hidden text-[9px] font-semibold text-emerald-400/90 sm:inline">{item.pago ? 'pago' : 'ativo'}</span>}
              </div>
              <span className={`mt-2 block h-1.5 w-1.5 rounded-full ${item.pago ? 'bg-emerald-300' : item.darfDevido ? 'bg-amber-300' : movimento ? 'bg-emerald-300' : 'bg-slate-700'}`} />
              <span className={`mt-2 block truncate font-mono text-[10px] tabular-nums ${item.pago ? 'text-emerald-300/80' : 'text-slate-400'}`}>{item.pago && item.dataPagamento ? `pago ${dataBrasileira(item.dataPagamento).slice(0, 5)}` : item.darfDevido ? moeda(item.darfEstimado) : movimento ? 'apurado' : 'sem eventos'}</span>
            </button>
          );
        })}
      </section>

      <section className="grid gap-5 xl:grid-cols-[1fr_0.72fr]">
        <div className="rounded-2xl border border-white/[0.07] bg-[#090e18] p-4 sm:p-5">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div><span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Resumo do mês</span><h3 className="mt-1 text-lg font-black text-white">Resultado de cada tipo de operação</h3></div>
            <span className="font-mono text-xs text-slate-500">Vendas comuns: {moeda(totalVendasComuns)}</span>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <ResultadoCard titulo="Ações e outros ativos" resultado={mes.resultadoAcoes + mes.resultadoOuro + mes.resultadoOutros} base={mes.baseTributavelComum} aliquota="15%" moeda={moeda} />
            <ResultadoCard titulo="Compras e vendas no mesmo dia" resultado={mes.resultadoDayTrade} base={mes.baseTributavelDayTrade} aliquota="20%" moeda={moeda} />
            <ResultadoCard titulo="Fundos imobiliários e do agronegócio" resultado={mes.resultadoFiis} base={mes.baseTributavelFiis} aliquota="20%" moeda={moeda} />
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-2">
            <LimiteIsencao titulo="Ações no mercado à vista" vendas={mes.vendasAcoes} isento={mes.acoesIsentas} moeda={moeda} />
            <LimiteIsencao titulo="Ouro ativo financeiro" vendas={mes.vendasOuro} isento={mes.ouroIsento} moeda={moeda} />
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.07] bg-[#090e18] p-4 sm:p-5">
          <div className="mb-5 flex items-center gap-2"><ArrowDownRight className="h-4 w-4 text-rose-300" /><h3 className="text-sm font-bold text-white">Prejuízos a compensar</h3></div>
          <p className="font-mono text-3xl font-black tabular-nums text-slate-100">{moeda(totalPrejuizo)}</p>
          <p className="mt-2 text-xs leading-5 text-slate-500">Prejuízos guardados para descontar de possíveis lucros nos próximos meses. Cada tipo de operação continua separado.</p>
          <div className="mt-6 space-y-3">
            <SaldoPrejuizo label="Operações comuns" valor={mes.saldoPrejuizoComum} moeda={moeda} />
            <SaldoPrejuizo label="Operações no mesmo dia" valor={mes.saldoPrejuizoDayTrade} moeda={moeda} />
            <SaldoPrejuizo label="Fundos imobiliários e do agronegócio" valor={mes.saldoPrejuizoFiis} moeda={moeda} />
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#090e18] sm:rounded-3xl">
        <div className="flex flex-col justify-between gap-3 border-b border-white/[0.06] p-5 sm:flex-row sm:items-end sm:px-6">
          <div><span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Regras utilizadas</span><h3 className="mt-1 text-lg font-black text-white">Como cada ativo é tributado</h3></div>
          <p className="max-w-xl text-xs leading-5 text-slate-500">O tipo informado no cadastro define a regra de imposto. Ativos sem uma regra reconhecida precisam de revisão e não entram no cálculo da guia.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-white/[0.02] text-[10px] uppercase tracking-[0.13em] text-slate-500"><tr><th className="px-6 py-3">Tipo de ativo</th><th className="px-4 py-3">Venda comum</th><th className="px-4 py-3">Venda no mesmo dia</th><th className="px-4 py-3">Isenção</th><th className="px-4 py-3">Uso do prejuízo</th><th className="px-6 py-3 text-right">Resultado no mês</th></tr></thead>
            <tbody className="divide-y divide-white/[0.05]">
              {apuracao.matrizFiscal.map((regra) => {
                const classeMes = mes.classes.find((classe) => classe.codigo === regra.codigo);
                const resultadoMes = (classeMes?.resultadoComum ?? 0) + (classeMes?.resultadoDayTrade ?? 0);
                return <tr key={regra.codigo} className={`transition hover:bg-white/[0.02] ${!regra.calculavel ? 'bg-amber-400/[0.025]' : ''}`}><td className="px-6 py-4"><strong className={`font-mono text-xs ${regra.calculavel ? 'text-slate-100' : 'text-amber-200'}`}>{regra.codigo}</strong><span className="mt-1 block text-[10px] text-slate-500">{regra.rotulo}</span></td><td className="px-4 py-4 font-mono text-xs text-slate-300">{regra.aliquotaComum === null ? 'não calcular' : `${regra.aliquotaComum}%`}</td><td className="px-4 py-4 font-mono text-xs text-slate-300">{regra.aliquotaDayTrade === null ? 'não calcular' : `${regra.aliquotaDayTrade}%`}</td><td className="px-4 py-4 text-xs text-slate-400">{regra.isencao}</td><td className="px-4 py-4 text-xs text-slate-400">{regra.grupoPrejuizo}</td><td className={`px-6 py-4 text-right font-mono text-xs font-bold tabular-nums ${resultadoClass(resultadoMes)}`}>{moeda(resultadoMes)}</td></tr>;
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#090e18] sm:rounded-3xl">
        <div className="flex flex-col justify-between gap-3 border-b border-white/[0.06] p-5 sm:flex-row sm:items-center sm:px-6">
          <div><span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Detalhes do cálculo</span><h3 className="mt-1 text-lg font-black text-white">Ativos incluídos neste mês</h3></div>
          <span className="text-xs text-slate-500">Preço médio inclui taxas informadas nos lançamentos</span>
        </div>
        {mes.ativos.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500"><CheckCircle2 className="mx-auto mb-3 h-6 w-6 text-slate-700" />Nenhuma venda registrada nesta competência.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="bg-white/[0.02] text-[10px] uppercase tracking-[0.13em] text-slate-500"><tr><th className="px-6 py-3">Ativo</th><th className="px-4 py-3">Regra de imposto</th><th className="px-4 py-3 text-right">Quantidade</th><th className="px-4 py-3 text-right">Vendas</th><th className="px-4 py-3 text-right">Venda comum</th><th className="px-6 py-3 text-right">Venda no mesmo dia</th></tr></thead>
              <tbody className="divide-y divide-white/[0.05]">
                {mes.ativos.map((ativo) => <tr key={`${ativo.ticker}-${ativo.tipoAtivo}`} className={`transition hover:bg-white/[0.02] ${!ativo.calculado ? 'bg-amber-400/[0.025]' : ''}`}><td className="px-6 py-4"><strong className="font-mono text-slate-100">{ativo.ticker}</strong><span className="ml-2 rounded-md bg-white/[0.04] px-1.5 py-0.5 text-[9px] font-bold text-slate-500">{ativo.tipoAtivo}</span></td><td className="px-4 py-4"><select value={ativo.classeFiscal} disabled={ativoAtualizando === ativo.ativoId} onChange={(evento) => atualizarClasse(ativo.ativoId, evento.target.value)} aria-label={`Classe fiscal de ${ativo.ticker}`} className={`rounded-lg border px-2 py-1.5 font-mono text-[10px] font-bold outline-none transition focus:ring-2 focus:ring-emerald-400/30 disabled:opacity-50 ${ativo.calculado ? 'border-emerald-400/15 bg-[#0c1718] text-emerald-200' : 'border-amber-400/20 bg-[#19150c] text-amber-200'}`}>{apuracao.matrizFiscal.map((regra) => <option key={regra.codigo} value={regra.codigo}>{regra.codigo}</option>)}</select></td><td className="px-4 py-4 text-right font-mono tabular-nums text-slate-300">{quantidade.format(ativo.quantidadeVendida)}</td><td className="px-4 py-4 text-right font-mono tabular-nums text-slate-300">{moeda(ativo.totalVendas)}</td><td className={`px-4 py-4 text-right font-mono tabular-nums ${resultadoClass(ativo.resultadoComum)}`}>{moeda(ativo.resultadoComum)}</td><td className={`px-6 py-4 text-right font-mono tabular-nums ${resultadoClass(ativo.resultadoDayTrade)}`}>{moeda(ativo.resultadoDayTrade)}</td></tr>)}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <div className="rounded-2xl border border-amber-400/15 bg-amber-400/[0.045] p-5">
          <div className="flex items-start gap-3"><Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" /><div><h3 className="text-sm font-bold text-amber-100">Antes de recolher</h3><ul className="mt-2 space-y-1.5 text-xs leading-5 text-slate-400">{apuracao.alertas.map((alerta) => <li key={alerta}>• {alerta}</li>)}</ul></div></div>
        </div>
      </section>
    </main>
  );
};

const LinhaCalculo: React.FC<{ label: string; valor: string; detalhe?: string; tom?: 'emerald' | 'cyan' }> = ({ label, valor, detalhe, tom }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"><div className="flex min-w-0 items-center gap-2 text-slate-400"><span>{label}</span>{detalhe && <span className="shrink-0 rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[9px] text-slate-500">{detalhe}</span>}</div><span className={`shrink-0 font-mono font-bold tabular-nums ${tom === 'emerald' ? 'text-emerald-300' : tom === 'cyan' ? 'text-cyan-300' : 'text-slate-100'}`}>{valor}</span></div>
);

const ResultadoCard: React.FC<{ titulo: string; resultado: number; base: number; aliquota: string; isento?: boolean; moeda: (valor: number) => string }> = ({ titulo, resultado, base, aliquota, isento, moeda }) => (
  <article className="rounded-2xl border border-white/[0.06] bg-white/[0.025] p-4 transition hover:border-white/[0.12]">
    <div className="flex items-center justify-between"><span className="text-xs font-bold text-slate-300">{titulo}</span>{resultado >= 0 ? <ArrowUpRight className="h-4 w-4 text-emerald-300" /> : <ArrowDownRight className="h-4 w-4 text-rose-300" />}</div>
    <p className={`mt-4 font-mono text-lg font-black tabular-nums ${resultadoClass(resultado)}`}>{moeda(resultado)}</p>
    <div className="mt-3 flex items-center justify-between border-t border-white/[0.05] pt-3 text-[10px]"><span className="text-slate-500">Base: {moeda(base)}</span><span className={`font-bold ${isento ? 'text-emerald-300' : 'text-slate-400'}`}>{isento ? 'ISENTO' : aliquota}</span></div>
  </article>
);

const SaldoPrejuizo: React.FC<{ label: string; valor: number; moeda: (valor: number) => string }> = ({ label, valor, moeda }) => (
  <div className="flex items-center justify-between rounded-xl border border-white/[0.05] bg-black/20 px-4 py-3"><span className="text-xs text-slate-400">{label}</span><span className="font-mono text-xs font-bold tabular-nums text-rose-200">{moeda(valor)}</span></div>
);

const LimiteIsencao: React.FC<{ titulo: string; vendas: number; isento: boolean; moeda: (valor: number) => string }> = ({ titulo, vendas, isento, moeda }) => {
  const percentual = Math.min(100, (vendas / 20_000) * 100);
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-4">
      <div className="mb-3 flex flex-col gap-1 text-xs min-[480px]:flex-row min-[480px]:items-center min-[480px]:justify-between min-[480px]:gap-3"><span className="font-semibold text-slate-300">{titulo}</span><span className="font-mono tabular-nums text-slate-400">{moeda(vendas)} / R$ 20.000,00</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className={`h-full rounded-full transition-all ${vendas > 20_000 ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${percentual}%` }} /></div>
      <p className="mt-3 text-xs leading-5 text-slate-500">{isento ? 'Dentro do limite próprio; eventual ganho comum positivo é isento.' : 'Limite ultrapassado; eventual ganho positivo entra no grupo geral tributável.'}</p>
    </div>
  );
};

interface ExplicativoMesCardProps {
  mes: ApuracaoFiscalMensal;
  codigoDarf: string;
  moeda: (valor: number) => string;
  totalVendasComuns: number;
  onFechar: () => void;
}

const ExplicativoMesCard: React.FC<ExplicativoMesCardProps> = ({
  mes,
  codigoDarf,
  moeda,
  totalVendasComuns,
  onFechar,
}) => {
  const estourouIsencao = mes.vendasAcoes > 20_000;
  const lucroTributavel = mes.baseTributavelComum + mes.baseTributavelFiis + mes.baseTributavelDayTrade;
  const ultimoDiaMes = new Date(mes.ano, mes.mes, 0).getDate();
  const periodoApuracao = `${String(ultimoDiaMes).padStart(2, '0')}/${String(mes.mes).padStart(2, '0')}/${mes.ano}`;

  const [vencimentoIso] = mes.vencimentoEstimado.split('T');
  const hojeIso = useMemo(() => {
    const agora = new Date();
    const y = agora.getFullYear();
    const m = String(agora.getMonth() + 1).padStart(2, '0');
    const d = String(agora.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);
  const dataPagamentoRegistrada = mes.dataPagamento?.split('T')[0] ?? null;

  const [dataPagamentoSimulada, setDataPagamentoSimulada] = useState(dataPagamentoRegistrada ?? hojeIso);
  const [encargos, setEncargos] = useState<DarfEncargos | null>(null);
  const [carregandoEncargos, setCarregandoEncargos] = useState(false);

  const estaVencido = mes.darfDevido && dataPagamentoSimulada > vencimentoIso;

  useEffect(() => {
    setDataPagamentoSimulada(dataPagamentoRegistrada ?? hojeIso);
  }, [mes.ano, mes.mes, dataPagamentoRegistrada, hojeIso]);

  useEffect(() => {
    if (!mes.darfDevido || dataPagamentoSimulada <= vencimentoIso) {
      setEncargos(null);
      return;
    }

    let ativo = true;
    setCarregandoEncargos(true);
    InvestirApi.getDarfEncargos(mes.darfEstimado, vencimentoIso, dataPagamentoSimulada)
      .then((res) => {
        if (ativo) setEncargos(res);
      })
      .catch(() => {
        if (ativo) setEncargos(null);
      })
      .finally(() => {
        if (ativo) setCarregandoEncargos(false);
      });

    return () => {
      ativo = false;
    };
  }, [mes.darfDevido, mes.darfEstimado, vencimentoIso, dataPagamentoSimulada]);

  return (
    <div className="border-t border-white/[0.08] bg-[#050914] p-5 sm:p-7 space-y-6 animate-in fade-in duration-200">
      {/* Header do Explicativo */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
            <BookOpen className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
              <span>Explicativo Fiscal: {mes.competencia}</span>
            </h3>
            <p className="text-xs text-slate-400">
              Resumo didático da legislação, apuração e memória de cálculo deste mês.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onFechar}
          className="self-end sm:self-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.08] text-xs font-semibold text-slate-300 transition"
        >
          <X className="h-3.5 w-3.5" />
          <span>Fechar</span>
        </button>
      </div>

      {/* 1. Diagnóstico do Motivo */}
      <div className="rounded-2xl border border-white/[0.1] bg-white/[0.03] p-4 sm:p-5 space-y-3">
        <h4 className="text-xs font-black uppercase tracking-wider text-slate-100 flex items-center gap-2">
          <span>1. Por que este resultado foi apurado?</span>
        </h4>

        {mes.darfDevido ? (
          estourouIsencao ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-4 text-xs sm:text-sm leading-relaxed space-y-2.5">
              <div className="flex items-center gap-2 text-sm sm:text-base font-black text-amber-300">
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" />
                <span>Vendas acima do limite de isenção de R$ 20.000,00</span>
              </div>
              <p className="text-slate-100">
                Pela regra da Receita Federal (Lei nº 11.033/2004), a pessoa física só tem isenção de Imposto de Renda quando o total de vendas de ações no mês não passa de R$ 20.000,00.
              </p>
              <p className="text-slate-100">
                Em <strong className="text-amber-300 font-extrabold">{mes.competencia}</strong>, suas vendas de ações somaram <strong className="text-amber-300 font-extrabold">{moeda(mes.vendasAcoes)}</strong>. Como esse valor excedeu o teto de R$ 20.000, a isenção foi cancelada e <strong className="text-amber-200 font-bold bg-amber-500/20 px-1 py-0.5 rounded">todo o lucro líquido realizado ({moeda(mes.baseTributavelComum)}) tornou-se tributável à alíquota de 15%</strong>.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/40 p-4 text-xs sm:text-sm leading-relaxed space-y-2">
              <p className="text-sm sm:text-base font-black text-cyan-300">Ganhos em fundos ou em operações no mesmo dia</p>
              <p className="text-slate-100">
                Houve lucro na venda de fundos imobiliários ou em compras e vendas feitas no mesmo dia. Pela legislação, essas operações <strong className="text-cyan-300 font-bold">não têm faixa de isenção</strong> e o imposto é de <strong className="text-white font-extrabold">20%</strong> sobre o lucro líquido calculado.
              </p>
            </div>
          )
        ) : mes.acoesIsentas && mes.resultadoIsentoAcoes > 0 ? (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-4 text-xs sm:text-sm leading-relaxed space-y-2">
            <div className="flex items-center gap-2 text-sm sm:text-base font-black text-emerald-300">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
              <span>Ganhos isentos de Imposto de Renda</span>
            </div>
            <p className="text-slate-100">
              O total das suas vendas de ações no mês somou <strong className="text-emerald-300 font-extrabold">{moeda(mes.vendasAcoes)}</strong>, ficando rigorosamente abaixo do limite legal de R$ 20.000,00. Portanto, seu ganho líquido de <strong className="text-emerald-300 font-extrabold">{moeda(mes.resultadoIsentoAcoes)}</strong> é isento de qualquer retenção ou DARF.
            </p>
          </div>
        ) : mes.resultadoAcoes + mes.resultadoFiis + mes.resultadoDayTrade < 0 ? (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-xs sm:text-sm leading-relaxed space-y-2">
            <div className="flex items-center gap-2 text-sm sm:text-base font-black text-rose-300">
              <ArrowDownRight className="h-5 w-5 shrink-0 text-rose-400" />
              <span>Operações com Prejuízo no Mês</span>
            </div>
            <p className="text-slate-100">
              Suas vendas no período terminaram com prejuízo. Você <strong className="text-white font-bold">não precisa pagar imposto sobre esse resultado</strong>, e o valor foi guardado para descontar de possíveis lucros tributáveis nos próximos meses.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-xs text-slate-300">
            Nenhuma venda tributável ou evento gerador de imposto registrado para este mês.
          </div>
        )}
      </div>

      {/* 2. Memória de Cálculo Resumida */}
      <div className="rounded-2xl border border-white/[0.1] bg-white/[0.03] p-4 sm:p-5 space-y-3">
        <h4 className="text-xs font-black uppercase tracking-wider text-slate-100 flex items-center gap-2">
          <span>2. Cálculo passo a passo</span>
        </h4>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-white/[0.1] text-[11px] font-bold uppercase tracking-wider text-slate-200 bg-white/[0.04]">
                <th className="py-2.5 px-3">Etapa / Descrição</th>
                <th className="py-2.5 px-3 text-center">Regra / percentual</th>
                <th className="py-2.5 px-3 text-right">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              <tr>
                <td className="py-2.5 px-3 text-slate-100 font-medium">Total de vendas comuns</td>
                <td className="py-2.5 px-3 text-center text-slate-300 font-medium">{estourouIsencao ? 'Acima de R$ 20 mil' : 'Dentro do limite'}</td>
                <td className="py-2.5 px-3 text-right font-mono font-bold text-white">{moeda(totalVendasComuns)}</td>
              </tr>
              {mes.baseTributavelComum > 0 && (
                <tr>
                  <td className="py-2.5 px-3 text-slate-100 font-medium">Lucro tributável em ações vendidas em dias diferentes</td>
                  <td className="py-2.5 px-3 text-center text-slate-300 font-medium">15%</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-300">{moeda(mes.baseTributavelComum)}</td>
                </tr>
              )}
              {mes.baseTributavelFiis > 0 && (
                <tr>
                  <td className="py-2.5 px-3 text-slate-100 font-medium">Lucro tributável em fundos imobiliários e do agronegócio</td>
                  <td className="py-2.5 px-3 text-center text-slate-300 font-medium">20%</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-cyan-300">{moeda(mes.baseTributavelFiis)}</td>
                </tr>
              )}
              {mes.baseTributavelDayTrade > 0 && (
                <tr>
                  <td className="py-2.5 px-3 text-slate-100 font-medium">Lucro tributável em operações no mesmo dia</td>
                  <td className="py-2.5 px-3 text-center text-slate-300 font-medium">20%</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-purple-300">{moeda(mes.baseTributavelDayTrade)}</td>
                </tr>
              )}
              <tr>
                <td className="py-2.5 px-3 text-slate-100 font-semibold">Imposto calculado antes dos descontos</td>
                <td className="py-2.5 px-3 text-center text-slate-300 font-mono">15% a 20%</td>
                <td className="py-2.5 px-3 text-right font-mono font-bold text-white">{moeda(mes.impostoBruto)}</td>
              </tr>
              {mes.irrfCompensado > 0 && (
                <tr>
                  <td className="py-2.5 px-3 text-slate-100 font-medium">Imposto de Renda já retido na operação</td>
                  <td className="py-2.5 px-3 text-center text-emerald-300 font-medium">Desconto</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-300">− {moeda(mes.irrfCompensado)}</td>
                </tr>
              )}
              {mes.saldoMesesAnteriores > 0 && (
                <tr>
                  <td className="py-2.5 px-3 text-slate-100 font-medium">Valor acumulado de meses anteriores (abaixo de R$ 10)</td>
                  <td className="py-2.5 px-3 text-center text-cyan-300 font-medium">Somado</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-cyan-300">+ {moeda(mes.saldoMesesAnteriores)}</td>
                </tr>
              )}
              <tr className="bg-white/[0.05] font-bold">
                <td className="py-3 px-3 text-white text-sm">Total da guia de imposto (DARF)</td>
                <td className="py-3 px-3 text-center text-slate-200">{mes.pago && mes.dataPagamento ? `Pago em ${dataBrasileira(mes.dataPagamento)}` : mes.darfDevido ? 'Guia a pagar' : 'Sem imposto a pagar'}</td>
                <td className={`py-3 px-3 text-right font-mono text-base ${mes.darfDevido ? 'text-amber-300 font-black' : 'text-emerald-400'}`}>
                  {moeda(mes.darfEstimado)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Regra de Separação de Prejuízos de FIIs */}
      {(mes.saldoPrejuizoFiis > 0 || mes.resultadoFiis < 0) && (
        <div className="rounded-xl border border-white/[0.1] bg-white/[0.03] p-4 text-xs sm:text-sm text-slate-200 leading-relaxed space-y-1.5">
          <div className="flex items-center gap-2 font-bold text-white">
            <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0" />
            <span>Por que o prejuízo em fundos imobiliários não reduz o lucro em ações?</span>
          </div>
          <p className="text-slate-200">
            Pela Instrução Normativa da Receita Federal nº 1.585/2015, perdas com fundos imobiliários <strong className="text-white font-bold">não podem</strong> ser misturadas nem descontadas de ganhos em ações comuns, pois os percentuais e as regras são diferentes (fundos imobiliários: 20%; ações: 15%). O valor de <strong className="text-emerald-300 font-bold">{moeda(mes.saldoPrejuizoFiis)}</strong> fica guardado para reduzir possíveis lucros futuros em fundos imobiliários.
          </p>
        </div>
      )}

      {/* 4. Pagamento do DARF */}
      {mes.darfDevido && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-300 shrink-0">
              <ReceiptText className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm sm:text-base font-black text-white">
                {mes.pago ? 'Dados da guia de imposto paga' : 'Como gerar e pagar a guia de imposto (DARF)'}
              </h4>
              <p className="text-xs text-slate-200 mt-0.5">
                {mes.pago && mes.dataPagamento
                  ? `Pagamento registrado em ${dataBrasileira(mes.dataPagamento)}. Os dados permanecem disponíveis para conferência.`
                  : 'Use os dados abaixo para pagar no aplicativo do seu banco ou emitir a guia com Pix.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="rounded-xl border border-white/[0.1] bg-slate-900/90 p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block">Código da receita</span>
              <span className="font-mono text-base font-black text-white">{codigoDarf}</span>
            </div>
            <div className="rounded-xl border border-white/[0.1] bg-slate-900/90 p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block">Mês de referência</span>
              <span className="font-mono text-sm font-bold text-white">{periodoApuracao}</span>
            </div>
            <div className="rounded-xl border border-white/[0.1] bg-slate-900/90 p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block">Vencimento</span>
              <span className="font-mono text-sm font-extrabold text-cyan-300">{dataBrasileira(mes.vencimentoEstimado)}</span>
            </div>
            <div className="rounded-xl border border-white/[0.1] bg-slate-900/90 p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block">Valor do imposto</span>
              <span className="font-mono text-base font-black text-amber-300">{moeda(mes.darfEstimado)}</span>
            </div>
            <div className="rounded-xl border border-white/[0.1] bg-slate-900/90 p-3 col-span-2 sm:col-span-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block">Nº Referência</span>
              <span className="font-mono text-sm font-bold text-slate-200">Deixe em branco</span>
              <span className="text-[10px] text-slate-400 block">ou 0 se obrigatório</span>
            </div>
          </div>

          {estaVencido && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/35 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-300 font-bold text-xs sm:text-sm">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    Guia vencida ({encargos ? `${encargos.diasAtraso} dias de atraso` : 'calculando atraso...'}) — acréscimos estimados
                  </span>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <span>Pagamento em:</span>
                  <input
                    type="date"
                    value={dataPagamentoSimulada}
                    min={mes.pago ? undefined : vencimentoIso}
                    disabled={mes.pago}
                    onChange={(e) => setDataPagamentoSimulada(e.target.value || hojeIso)}
                    className="rounded-lg border border-white/[0.15] bg-slate-900 px-2 py-1 font-mono text-xs text-white focus:border-amber-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-70"
                  />
                </label>
              </div>

              {carregandoEncargos ? (
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
                  <span>Consultando taxa Selic oficial no Banco Central...</span>
                </div>
              ) : encargos ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-lg border border-white/[0.08] bg-slate-900/80 p-2.5">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Multa de Mora ({encargos.percentualMulta.toFixed(2).replace('.', ',')}%)
                      </span>
                      <span className="font-mono text-sm font-bold text-rose-300">{moeda(encargos.valorMulta)}</span>
                    </div>
                    <div className="rounded-lg border border-white/[0.08] bg-slate-900/80 p-2.5">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Juros Selic + 1% ({encargos.percentualJurosTotal.toFixed(2).replace('.', ',')}%)
                      </span>
                      <span className="font-mono text-sm font-bold text-rose-300">{moeda(encargos.valorJuros)}</span>
                    </div>
                    <div className="rounded-lg border border-white/[0.08] bg-slate-900/80 p-2.5">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Total de juros e acréscimos</span>
                      <span className="font-mono text-sm font-extrabold text-amber-300">{moeda(encargos.totalEncargos)}</span>
                    </div>
                    <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 p-2.5">
                      <span className="text-[10px] font-bold uppercase text-amber-200 block">Total a Pagar</span>
                      <span className="font-mono text-base font-black text-white">{moeda(encargos.valorTotal)}</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Cálculo conforme Lei nº 9.430/96: multa de 0,33%/dia (teto 20%) + Selic acumulada ({encargos.mesesSelic.map((m) => `${m.competencia}: ${m.taxaPercentual.toFixed(2).replace('.', ',')}%`).join(' + ')}).
                    {!encargos.selicOficialObtida && ' Atenção: taxa Selic de algum mês não foi obtida do BCB; confirme no SicalcWeb antes de pagar.'}
                  </p>
                </div>
              ) : null}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3 pt-2 text-xs">
            <div className="rounded-xl border border-white/[0.08] bg-slate-900/60 p-3.5 space-y-1">
              <strong className="text-white font-bold block text-sm">Opção 1: App do seu Banco (Sem código de barras)</strong>
              <p className="text-slate-200 text-xs leading-relaxed">
                Acesse seu banco, vá em <em>Pagamentos &gt; Impostos / Tributos &gt; DARF Comum</em> e informe código <strong className="text-emerald-300 font-bold">{codigoDarf}</strong>, deixe o <strong className="text-white">Número de Referência em branco</strong> (ou 0), informe o <strong className="text-white">Valor Principal</strong> ({moeda(mes.darfEstimado)}) e, em <strong className="text-white">Multa/Juros</strong>, informe {estaVencido && encargos ? <strong className="text-amber-300">{moeda(encargos.totalEncargos)} (Multa {moeda(encargos.valorMulta)} + Juros {moeda(encargos.valorJuros)})</strong> : <strong className="text-emerald-300">R$ 0,00</strong>} se em dia.
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-slate-900/60 p-3.5 space-y-1">
              <div className="flex items-center justify-between">
                <strong className="text-white font-bold text-sm">Opção 2: SicalcWeb (Boleto ou PIX)</strong>
                <a
                  href="https://sicalc.receita.fazenda.gov.br"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 font-bold"
                >
                  <span>Abrir Sicalc</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <p className="text-slate-200 text-xs leading-relaxed">
                Acesse o SicalcWeb com seu CPF, informe o código <strong className="text-emerald-300 font-bold">6015</strong> e emita a guia oficial em PDF com código de barras ou pague via QR Code PIX.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FiscalTab;
