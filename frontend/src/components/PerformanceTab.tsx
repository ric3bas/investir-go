import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  CheckCircle2,
  LineChart,
  Plus,
  RefreshCw,
  Search,
  Star,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { InvestirApi } from '../services/api';
import { Ativo, AtualizacaoCotacoes, PerformanceAtivo, PeriodoPerformance, TipoAtivo } from '../types';
import { AtivoPesquisaResultado, buscarAtivosMercado } from '../utils/marketData';

type FiltroAtivo = 'TODOS' | 'Acao' | 'FII';

interface CadastroAtivoDados {
  ticker?: string;
  nome?: string;
  tipo?: TipoAtivo;
  setor?: string;
  precoAtual?: number;
  dividendYield?: number;
}

interface PerformanceTabProps {
  ativos: Ativo[];
  favoritos: string[];
  onToggleFavorito: (ticker: string) => void;
  onSelectAtivo: (ativo: Ativo) => void;
  onAtualizarPrecos?: () => Promise<AtualizacaoCotacoes>;
  carregandoPrecos?: boolean;
  onCadastrarAtivo?: (dados?: CadastroAtivoDados) => void;
  onSalvarAtivoRapido?: (ativo: {
    ticker: string;
    nome: string;
    tipo: string;
    setor?: string;
    precoAtual: number;
    dividendYield?: number;
  }) => Promise<void>;
}

const periodosInfo: { id: PeriodoPerformance; label: string; mobile: string }[] = [
  { id: '1D', label: 'No dia', mobile: '1D' },
  { id: '7D', label: '7 dias', mobile: '7D' },
  { id: '15D', label: '15 dias', mobile: '15D' },
];

const sugestoes = ['PETR4', 'VALE3', 'MXRF11', 'HGLG11', 'BBSE3', 'KNRI11', 'WEGE3'];

const moeda = (valor: number) => valor.toLocaleString('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const medalha = (posicao: number, alta: boolean) => {
  if (posicao === 1) return alta
    ? 'border-amber-300/30 bg-amber-400 text-[#171006]'
    : 'border-rose-300/30 bg-rose-500 text-white';
  if (posicao === 2) return 'border-slate-300/20 bg-slate-300 text-slate-950';
  if (posicao === 3) return alta
    ? 'border-amber-500/30 bg-amber-700 text-amber-50'
    : 'border-rose-500/30 bg-rose-800 text-rose-100';
  return alta
    ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300'
    : 'border-rose-400/20 bg-rose-400/10 text-rose-300';
};

const TipoSegmentado: React.FC<{
  valor: FiltroAtivo;
  onChange: (valor: FiltroAtivo) => void;
  compacto?: boolean;
}> = ({ valor, onChange, compacto = false }) => (
  <div className="ig-segment" role="group" aria-label="Filtrar por tipo de ativo">
    {(['TODOS', 'Acao', 'FII'] as const).map((tipo) => (
      <button
        key={tipo}
        type="button"
        aria-pressed={valor === tipo}
        onClick={() => onChange(tipo)}
        className={`${compacto ? 'px-2.5' : 'px-3'} ${valor === tipo ? 'is-active' : ''}`}
      >
        {tipo === 'TODOS' ? 'Todos' : tipo === 'Acao' ? 'Ações' : 'Fundos imobiliários'}
      </button>
    ))}
  </div>
);

const RankingColumn: React.FC<{
  titulo: string;
  descricao: string;
  itens: PerformanceAtivo[];
  destaque: PerformanceAtivo | null;
  alta: boolean;
  favoritos: string[];
  onToggleFavorito: (ticker: string) => void;
  onSelectAtivo: (ativo: Ativo) => void;
}> = ({ titulo, descricao, itens, destaque, alta, favoritos, onToggleFavorito, onSelectAtivo }) => {
  const Icone = alta ? TrendingUp : TrendingDown;
  const referencia = Math.abs(destaque?.variacaoPercentual || 1);

  return (
    <section className="ig-surface flex min-h-0 flex-col overflow-hidden">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.06] px-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${alta ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300' : 'border-rose-400/20 bg-rose-400/10 text-rose-300'}`}>
            <Icone className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-extrabold tracking-tight text-slate-100">{titulo}</h3>
            <p className="truncate text-[10px] text-slate-500">{descricao}</p>
          </div>
        </div>
        <span className={`rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${alta ? 'border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-300' : 'border-rose-400/20 bg-rose-400/[0.07] text-rose-300'}`}>
          {alta ? 'Altas' : 'Baixas'}
        </span>
      </header>

      <div className="grid min-h-0 flex-1 auto-rows-fr gap-1.5 p-2.5">
        {itens.length === 0 ? (
          <div className="flex min-h-48 items-center justify-center text-xs text-slate-500">Aguardando dados do mercado...</div>
        ) : itens.map((item) => {
          const favorito = favoritos.includes(item.ticker.toUpperCase());
          const largura = Math.min(100, Math.max(8, (Math.abs(item.variacaoPercentual) / referencia) * 100));
          return (
            <div
              key={`${alta ? 'alta' : 'baixa'}-${item.ticker}`}
              role="button"
              tabIndex={0}
              onClick={() => onSelectAtivo(item.ativo)}
              onKeyDown={(evento) => {
                if (evento.key === 'Enter' || evento.key === ' ') {
                  evento.preventDefault();
                  onSelectAtivo(item.ativo);
                }
              }}
              className={`group relative grid min-h-[45px] cursor-pointer grid-cols-[28px_minmax(0,1fr)_auto_30px] items-center gap-2 overflow-hidden rounded-xl border bg-[#070c16]/70 px-2.5 py-1.5 transition duration-200 focus-visible:outline-none focus-visible:ring-2 ${alta ? 'border-white/[0.055] hover:border-emerald-400/30 hover:bg-emerald-400/[0.035] focus-visible:ring-emerald-400/40' : 'border-white/[0.055] hover:border-rose-400/30 hover:bg-rose-400/[0.035] focus-visible:ring-rose-400/40'}`}
              title={`Abrir detalhes de ${item.ticker}`}
            >
              <span className={`flex h-6 w-6 items-center justify-center rounded-md border font-mono text-[10px] font-black ${medalha(item.posicao, alta)}`}>
                {item.posicao}º
              </span>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <strong className={`font-mono text-[13px] font-extrabold tracking-tight text-slate-100 transition ${alta ? 'group-hover:text-emerald-300' : 'group-hover:text-rose-300'}`}>{item.ticker}</strong>
                  <span className={`rounded border px-1 py-px text-[8px] font-bold ${item.tipo === 'FII' ? 'border-cyan-400/20 bg-cyan-400/[0.06] text-cyan-300' : 'border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-300'}`}>
                    {item.tipo === 'FII' ? 'Fundo imobiliário' : 'Ação'}
                  </span>
                  <LineChart className={`h-3 w-3 opacity-0 transition group-hover:opacity-100 ${alta ? 'text-emerald-300' : 'text-rose-300'}`} />
                </div>
                <p className="truncate text-[9px] leading-3 text-slate-500">{item.nome}</p>
              </div>

              <div className="min-w-[76px] text-right">
                <strong className={`block font-mono text-[13px] font-black tabular-nums ${alta ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {alta && item.variacaoPercentual >= 0 ? '+' : ''}{item.variacaoPercentual.toFixed(2)}%
                </strong>
                <span className="block font-mono text-[9px] tabular-nums text-slate-500">{moeda(item.precoAtual)}</span>
              </div>

              <button
                type="button"
                onClick={(evento) => {
                  evento.stopPropagation();
                  onToggleFavorito(item.ticker);
                }}
                className={`flex h-7 w-7 items-center justify-center rounded-lg border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/40 ${favorito ? 'border-amber-400/30 bg-amber-400/15 text-amber-300' : 'border-white/[0.07] bg-white/[0.025] text-slate-600 hover:border-amber-400/20 hover:text-amber-300'}`}
                aria-label={favorito ? `Remover ${item.ticker} dos favoritos` : `Favoritar ${item.ticker}`}
              >
                <Star className={`h-3.5 w-3.5 ${favorito ? 'fill-amber-300' : ''}`} />
              </button>

              <span className="absolute bottom-0 left-0 h-px w-full bg-slate-900">
                <span className={`block h-full ${alta ? 'bg-gradient-to-r from-emerald-500 to-teal-300' : 'bg-gradient-to-r from-rose-500 to-amber-500'}`} style={{ width: `${largura}%` }} />
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export const PerformanceTab: React.FC<PerformanceTabProps> = ({
  ativos,
  favoritos,
  onToggleFavorito,
  onSelectAtivo,
  onAtualizarPrecos,
  carregandoPrecos,
  onCadastrarAtivo,
  onSalvarAtivoRapido,
}) => {
  const [periodo, setPeriodo] = useState<PeriodoPerformance>('1D');
  const [filtroTipo, setFiltroTipo] = useState<FiltroAtivo>('TODOS');
  const [termoPesquisa, setTermoPesquisa] = useState('');
  const [filtroTipoPesquisa, setFiltroTipoPesquisa] = useState<FiltroAtivo>('TODOS');
  const [salvandoTicker, setSalvandoTicker] = useState<string | null>(null);
  const [sucessoMsg, setSucessoMsg] = useState<string | null>(null);
  const [rankingErro, setRankingErro] = useState<string | null>(null);
  const [ranking, setRanking] = useState<{
    top7Altas: PerformanceAtivo[];
    top7Baixas: PerformanceAtivo[];
    destaqueAlta: PerformanceAtivo | null;
    destaqueBaixa: PerformanceAtivo | null;
  }>({ top7Altas: [], top7Baixas: [], destaqueAlta: null, destaqueBaixa: null });

  const resultadosBusca = useMemo(
    () => buscarAtivosMercado(termoPesquisa, filtroTipoPesquisa, ativos),
    [termoPesquisa, filtroTipoPesquisa, ativos],
  );

  useEffect(() => {
    let ativoNaTela = true;
    setRankingErro(null);
    InvestirApi.getPerformanceRanking(periodo, filtroTipo)
      .then((dados) => {
        if (!ativoNaTela) return;
        const enriquecer = (item: Omit<PerformanceAtivo, 'ativo'>): PerformanceAtivo => ({
          ...item,
          ativo: ativos.find((ativo) => ativo.ticker.toUpperCase() === item.ticker.toUpperCase()) || {
            id: 0,
            ticker: item.ticker,
            nome: item.nome,
            tipo: item.tipo,
            setor: item.setor,
            precoAtual: item.precoAtual,
            variacaoDia: item.variacaoPercentual,
            dividendYield: 0,
            dataAtualizacao: new Date().toISOString(),
          },
        });
        const top7Altas = dados.top7Altas.map(enriquecer);
        const top7Baixas = dados.top7Baixas.map(enriquecer);
        setRanking({
          top7Altas,
          top7Baixas,
          destaqueAlta: top7Altas[0] || null,
          destaqueBaixa: top7Baixas[0] || null,
        });
      })
      .catch(() => ativoNaTela && setRankingErro('Não foi possível consultar a lista de altas e baixas agora.'));
    return () => { ativoNaTela = false; };
  }, [periodo, filtroTipo, ativos]);

  const adicionarAtivo = async (item: AtivoPesquisaResultado) => {
    if (onSalvarAtivoRapido) {
      setSalvandoTicker(item.ticker);
      try {
        await onSalvarAtivoRapido({
          ticker: item.ticker,
          nome: item.nome,
          tipo: item.tipo,
          setor: item.setor,
          precoAtual: item.precoAtual,
          dividendYield: item.dividendYield,
        });
        setSucessoMsg(`${item.ticker} adicionado à base.`);
        setTermoPesquisa('');
        window.setTimeout(() => setSucessoMsg(null), 3000);
      } catch {
        setSucessoMsg(`Não foi possível adicionar ${item.ticker}.`);
      } finally {
        setSalvandoTicker(null);
      }
      return;
    }
    onCadastrarAtivo?.({
      ticker: item.ticker,
      nome: item.nome,
      tipo: item.tipo,
      setor: item.setor,
      precoAtual: item.precoAtual,
      dividendYield: item.dividendYield,
    });
  };

  return (
    <div className="ig-page performance-page min-h-0 lg:h-[calc(100dvh-6rem)]">
      <header className="ig-page-header">
        <div className="flex min-w-0 items-center gap-3">
          <span className="ig-icon-tile"><Award className="h-5 w-5" /></span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-lg font-black tracking-tight text-slate-100 sm:text-xl">Maiores altas e baixas</h2>
              <span className="hidden rounded-md border border-white/[0.07] bg-white/[0.025] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-500 sm:inline">7 destaques</span>
              {onAtualizarPrecos && (
                <button
                  type="button"
                  onClick={onAtualizarPrecos}
                  disabled={carregandoPrecos}
                  className="ig-icon-button h-7 w-7"
                  aria-label="Atualizar cotações"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${carregandoPrecos ? 'animate-spin text-emerald-300' : ''}`} />
                </button>
              )}
            </div>
            <p className="truncate text-[11px] text-slate-500 sm:text-xs">Veja quais ativos mais subiram e mais caíram na bolsa brasileira.</p>
          </div>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
          <div className="ig-segment" role="group" aria-label="Período da comparação">
            {periodosInfo.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={periodo === item.id}
                onClick={() => setPeriodo(item.id)}
                className={periodo === item.id ? 'is-active' : ''}
              >
                <Calendar className="h-3 w-3" />
                <span className="sm:hidden">{item.mobile}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            ))}
          </div>
          <TipoSegmentado valor={filtroTipo} onChange={setFiltroTipo} />
        </div>
      </header>

      <section className="ig-command-bar relative z-30" aria-label="Pesquisa de ativos">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={termoPesquisa}
            onChange={(evento) => setTermoPesquisa(evento.target.value)}
            placeholder="Buscar código do ativo ou empresa..."
            className="ig-input h-9 w-full pl-9 pr-9"
            aria-label="Buscar código do ativo ou empresa"
          />
          {termoPesquisa && (
            <button type="button" onClick={() => setTermoPesquisa('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200" aria-label="Limpar pesquisa">
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          {termoPesquisa.trim() && (
            <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 max-h-[min(440px,65vh)] overflow-y-auto rounded-2xl border border-white/[0.09] bg-[#090f1b]/[0.98] p-2 shadow-[0_24px_80px_rgba(0,0,0,0.55)] backdrop-blur-xl">
              <div className="flex items-center justify-between px-2 py-1.5 text-[10px] font-semibold text-slate-500">
                <span>{resultadosBusca.length} resultado{resultadosBusca.length === 1 ? '' : 's'}</span>
                <TipoSegmentado valor={filtroTipoPesquisa} onChange={setFiltroTipoPesquisa} compacto />
              </div>
              {resultadosBusca.length === 0 ? (
                <div className="flex flex-col items-center gap-3 px-4 py-7 text-center">
                  <p className="text-xs text-slate-400">Nenhum ativo encontrado para <strong className="text-slate-200">{termoPesquisa}</strong>.</p>
                  {onCadastrarAtivo && (
                    <button type="button" onClick={() => onCadastrarAtivo({ ticker: termoPesquisa.trim().toUpperCase(), tipo: 'OTHER' })} className="ig-primary-button">
                      <Plus className="h-3.5 w-3.5" /> Cadastrar {termoPesquisa.trim().toUpperCase()}
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid gap-1 sm:grid-cols-2">
                  {resultadosBusca.map((item) => {
                    const favorito = favoritos.includes(item.ticker.toUpperCase());
                    return (
                      <article key={item.ticker} className="flex min-w-0 items-center gap-2.5 rounded-xl border border-transparent px-2.5 py-2 transition hover:border-white/[0.06] hover:bg-white/[0.035]">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <strong className="font-mono text-xs text-slate-100">{item.ticker}</strong>
                            <span className={`rounded border px-1 py-px text-[8px] font-bold ${item.tipo === 'FII' ? 'border-cyan-400/20 text-cyan-300' : 'border-emerald-400/20 text-emerald-300'}`}>{item.tipo === 'FII' ? 'Fundo imobiliário' : 'Ação'}</span>
                            {item.jaCadastrado && <CheckCircle2 className="h-3 w-3 text-emerald-400" />}
                          </div>
                          <p className="truncate text-[9px] text-slate-500">{item.nome}</p>
                        </div>
                        <div className="text-right">
                          <strong className="block font-mono text-[11px] tabular-nums text-slate-200">{moeda(item.precoAtual)}</strong>
                          <span className="text-[9px] font-semibold text-amber-300">Dividendos {item.dividendYield.toFixed(2)}%</span>
                        </div>
                        {item.jaCadastrado ? (
                          <div className="flex items-center gap-1">
                            <button type="button" onClick={() => onSelectAtivo(item.ativoCadastrado!)} className="ig-icon-button" aria-label={`Ver gráfico de ${item.ticker}`}><LineChart className="h-3.5 w-3.5" /></button>
                            <button type="button" onClick={() => onToggleFavorito(item.ticker)} className={`ig-icon-button ${favorito ? 'text-amber-300' : ''}`} aria-label={`Favoritar ${item.ticker}`}><Star className={`h-3.5 w-3.5 ${favorito ? 'fill-amber-300' : ''}`} /></button>
                          </div>
                        ) : (
                          <button type="button" disabled={salvandoTicker === item.ticker} onClick={() => adicionarAtivo(item)} className="ig-primary-button h-7 px-2.5 text-[10px]">
                            <Plus className="h-3 w-3" /> {salvandoTicker === item.ticker ? 'Salvando' : 'Adicionar'}
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="hidden items-center gap-1.5 xl:flex" aria-label="Sugestões de pesquisa">
          {sugestoes.map((ticker) => (
            <button key={ticker} type="button" onClick={() => setTermoPesquisa(ticker)} className="rounded-md border border-white/[0.055] bg-white/[0.02] px-1.5 py-1 font-mono text-[9px] font-bold text-slate-500 transition hover:border-emerald-400/20 hover:text-emerald-300">
              {ticker}
            </button>
          ))}
        </div>

        {onCadastrarAtivo && (
          <button type="button" onClick={() => onCadastrarAtivo()} className="ig-secondary-button shrink-0">
            <Plus className="h-3.5 w-3.5 text-emerald-300" /> <span className="hidden sm:inline">Novo ativo</span>
          </button>
        )}
      </section>

      {rankingErro && <div role="alert" className="rounded-xl border border-rose-400/20 bg-rose-400/[0.08] px-3 py-2 text-xs text-rose-300">{rankingErro}</div>}

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2">
        <RankingColumn
          titulo="Maiores altas"
          descricao={`Quanto subiu no período · ${periodo}`}
          itens={ranking.top7Altas}
          destaque={ranking.destaqueAlta}
          alta
          favoritos={favoritos}
          onToggleFavorito={onToggleFavorito}
          onSelectAtivo={onSelectAtivo}
        />
        <RankingColumn
          titulo="Maiores baixas"
          descricao={`Quanto caiu no período · ${periodo}`}
          itens={ranking.top7Baixas}
          destaque={ranking.destaqueBaixa}
          alta={false}
          favoritos={favoritos}
          onToggleFavorito={onToggleFavorito}
          onSelectAtivo={onSelectAtivo}
        />
      </div>

      {sucessoMsg && (
        <div role="status" className="fixed bottom-5 right-5 z-[70] flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-[#0b1718]/95 px-3.5 py-2.5 text-xs font-semibold text-emerald-200 shadow-2xl backdrop-blur-xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-300" /> {sucessoMsg}
        </div>
      )}
    </div>
  );
};
