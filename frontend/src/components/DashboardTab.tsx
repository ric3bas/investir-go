import React from 'react';
import {
  DollarSign,
  TrendingUp,
  TrendingDown,
  Coins,
  PieChart as PieChartIcon,
  Building2,
  Briefcase,
  ArrowUpRight,
  ArrowDownRight,
  Plus,
  ArrowRight,
  ShieldCheck,
  Percent,
  Wallet,
  Eye,
  EyeOff
} from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { PosicaoCarteira, ResumoCarteira } from '../types';
import { usePrivacy } from '../context/PrivacyContext';
import { useTheme } from '../context/ThemeContext';
import { MercadoPainelCard } from './MercadoPainelCard';

interface DashboardTabProps {
  resumo: ResumoCarteira | null;
  posicoes: PosicaoCarteira[];
  onNavigateTab: (tab: string) => void;
  onOpenNovaOperacao: (defaultTicker?: string) => void;
}

// Paleta institucional nórdica de alta fidelidade
const PALETTE = [
  '#10b981', // Emerald
  '#06b6d4', // Cyan
  '#6366f1', // Indigo
  '#f59e0b', // Amber
  '#8b5cf6', // Violet
  '#ec4899', // Pink
  '#14b8a6', // Teal
  '#3b82f6', // Cobalt Blue
  '#84cc16', // Lime
];

interface AllocationChartItem {
  name: string;
  value: number;
  tipo: string;
  percentual: number;
  nome: string;
  color: string;
}

const RADIAN = Math.PI / 180;

export const DashboardTab: React.FC<DashboardTabProps> = ({
  resumo,
  posicoes,
  onNavigateTab,
  onOpenNovaOperacao,
}) => {
  const { isDark } = useTheme();
  const { esconderValores, toggleEsconderValores, formatarValor } = usePrivacy();

  if (!resumo) {
    return (
      <div className="flex flex-col items-center justify-center p-20 text-slate-400 space-y-3">
        <div className="w-9 h-9 rounded-full border-2 border-emerald-500/20 border-t-emerald-500 animate-spin" />
        <span className="text-xs font-mono tracking-wider uppercase text-slate-400">Atualizando os ativos da carteira...</span>
      </div>
    );
  }

  const isLucro = resumo.lucroPrejuizoNaoRealizado >= 0;

  const posicoesAtivas = posicoes.filter((p) => p.quantidadeCustodia > 0);

  // Dados para o gráfico de pizza por ativo
  const dataAtivos: AllocationChartItem[] = posicoesAtivas.map((p, idx) => ({
    name: p.ticker,
    value: p.saldoAtual,
    tipo: p.tipo,
    percentual: p.percentualCarteira,
    nome: p.nome,
    color: PALETTE[idx % PALETTE.length],
  }));

  const CustomPieTooltip = ({ active, payload }: any) => {
    if (!active || !payload || !payload.length) return null;
    const item = payload[0];
    const ticker = item.name;
    const rawVal = item.value;
    const valor = typeof rawVal === 'number'
      ? formatarValor(rawVal)
      : rawVal;
    const percentual = item.payload?.percentual ?? 0;
    const nome = item.payload?.nome;
    const cor = item.payload?.color || PALETTE[0];

    return (
      <div className="bg-[#0b0f1a]/95 backdrop-blur-2xl border border-white/[0.1] px-4 py-3 rounded-2xl shadow-2xl text-xs space-y-1.5 z-50 min-w-[190px]">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm" style={{ backgroundColor: cor }} />
          <span className="font-bold text-white text-sm font-mono tracking-tight">{ticker}</span>
          {nome && <span className="text-slate-400 text-[11px] truncate max-w-[120px]">{nome}</span>}
        </div>
        <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/[0.06] text-slate-200">
          <span className="font-bold text-emerald-400 font-mono tabular-nums text-sm">{valor}</span>
          <span className="text-slate-300 font-mono font-semibold bg-white/[0.06] px-2 py-0.5 rounded-md text-[10px]">
            {percentual}%
          </span>
        </div>
      </div>
    );
  };

  const renderOutsideLabel = ({ cx, cy, midAngle, outerRadius, index }: any) => {
    const item = dataAtivos[index];
    if (!item) return null;

    const centerX = Number(cx);
    const centerY = Number(cy);
    const radius = Number(outerRadius);
    const angle = -Number(midAngle) * RADIAN;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const isCompact = centerX < 210;

    // Distância radial do badge até o centro do gráfico
    const labelRadius = isCompact ? radius + 26 : radius + 36;
    const badgeX = centerX + labelRadius * cosine;
    const badgeY = centerY + labelRadius * sine;

    // Linha reta limpa e discreta que sai da fatia até o badge
    const lineStartX = centerX + (radius + 4) * cosine;
    const lineStartY = centerY + (radius + 4) * sine;
    const lineEndX = centerX + (radius + (isCompact ? 14 : 22)) * cosine;
    const lineEndY = centerY + (radius + (isCompact ? 14 : 22)) * sine;

    const badgeWidth = isCompact ? 48 : 56;
    const badgeHeight = isCompact ? 20 : 24;
    const bgFill = isDark ? '#0b111e' : '#ffffff';
    const textFill = isDark ? '#f8fafc' : '#0f172a';
    const borderColor = item.color || PALETTE[index % PALETTE.length];

    return (
      <g className="pointer-events-none">
        <title>{`${item.name} — ${item.nome}: ${item.percentual.toFixed(1)}%, ${formatarValor(item.value)}`}</title>

        {/* Linha reta direta em direção ao badge (sem zigue-zagues) */}
        <line
          x1={lineStartX}
          y1={lineStartY}
          x2={lineEndX}
          y2={lineEndY}
          stroke={borderColor}
          strokeWidth={1.5}
          strokeLinecap="round"
          opacity={0.7}
        />

        {/* Pill/Badge de alto contraste visível em qualquer tema (claro/escuro) */}
        <rect
          x={badgeX - badgeWidth / 2}
          y={badgeY - badgeHeight / 2}
          width={badgeWidth}
          height={badgeHeight}
          rx={badgeHeight / 2}
          fill={bgFill}
          stroke={borderColor}
          strokeWidth={1.5}
        />

        {/* Ticker do Ativo perfeitamente centralizado */}
        <text
          x={badgeX}
          y={badgeY + (isCompact ? 3.5 : 4)}
          textAnchor="middle"
          fill={textFill}
          className="font-mono font-bold"
          fontSize={isCompact ? 10 : 11}
          fontWeight={800}
        >
          {item.name}
        </text>
      </g>
    );
  };

  return (
    <div className="space-y-4">
      
      {/* ===================================================================== */}
      {/* 1. PORTFOLIO COMMAND CENTER (HERO MASTER CARD)                        */}
      {/* ===================================================================== */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0c1220] via-[#090d18] to-[#070a12] border border-white/[0.08] shadow-[0_1px_0_0_rgba(255,255,255,0.06)_inset,0_20px_40px_-15px_rgba(0,0,0,0.8)] p-4 sm:p-5">
        
        {/* Glow de ambientação financeira */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-500/[0.06] rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 w-80 h-80 bg-teal-500/[0.04] rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          
          {/* Lado Esquerdo: Grande Métrica de Patrimônio */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono uppercase tracking-widest text-slate-400 font-semibold">
                Valor total da carteira • Bolsa brasileira
              </span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <button
                type="button"
                onClick={toggleEsconderValores}
                className={`p-1 rounded-lg border transition cursor-pointer ${
                  esconderValores
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    : 'bg-white/[0.04] text-slate-400 hover:text-slate-200 border-white/[0.08]'
                }`}
                title={esconderValores ? 'Mostrar valores monetários' : 'Ocultar valores monetários (Modo Privacidade)'}
                aria-label={esconderValores ? 'Mostrar valores' : 'Ocultar valores'}
              >
                {esconderValores ? <EyeOff className="w-3.5 h-3.5 text-amber-400" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>

            <div className="flex flex-wrap items-baseline gap-4">
              <h2 className="font-mono text-3xl font-black tracking-tight text-white tabular-nums sm:text-4xl lg:text-5xl">
                {formatarValor(resumo.saldoAtual)}
              </h2>

              {/* Badge de Lucro / Prejuízo em Destaque */}
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-mono font-bold border transition ${
                  isLucro
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25 shadow-sm'
                    : 'bg-rose-500/10 text-rose-400 border-rose-500/25 shadow-sm'
                }`}
              >
                {isLucro ? <ArrowUpRight className="w-4 h-4 stroke-[2.5]" /> : <ArrowDownRight className="w-4 h-4 stroke-[2.5]" />}
                <span>
                  {esconderValores
                    ? '••••••••'
                    : `${isLucro ? '+' : ''}${resumo.lucroPrejuizoNaoRealizado.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`}
                </span>
                <span className="opacity-80">
                  ({isLucro ? '+' : ''}{resumo.rentabilidadePercentual.toFixed(2)}%)
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-400">
              Variação calculada com os preços mais recentes dos ativos da sua carteira.
            </p>
          </div>

          {/* Lado Direito: Ações Diretas no Portfólio */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <button
              onClick={() => onOpenNovaOperacao()}
              className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-[0_1px_0_0_rgba(255,255,255,0.2)_inset,0_4px_16px_rgba(16,185,129,0.35)] transition hover:bg-emerald-500 active:bg-emerald-700"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Lançar Operação</span>
            </button>

            <button
              onClick={() => onNavigateTab('carteira')}
              className="flex items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08]"
            >
              <span>Ver Minha Carteira</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
            </button>
          </div>
        </div>

        {/* Régua de Métricas Secundárias (Ledger de 3 Colunas) */}
        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-white/[0.06] pt-4 sm:grid-cols-3">
          {/* Custo Total Investido */}
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-slate-400 text-xs">
              <DollarSign className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[11px] uppercase tracking-wider font-semibold">Total investido</span>
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono text-slate-200 tabular-nums">
              {formatarValor(resumo.totalInvestido)}
            </div>
            <span className="text-[10px] text-slate-500 block">Soma das compras calculada pelo preço médio</span>
          </div>

          {/* Proventos Acumulados */}
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-slate-400 text-xs">
              <Coins className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-[11px] uppercase tracking-wider font-semibold">Dividendos e rendimentos</span>
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono text-amber-400 tabular-nums">
              {formatarValor(resumo.totalProventos)}
            </div>
            <span className="text-[10px] text-slate-500 block">Inclui juros sobre capital próprio e rendimentos</span>
          </div>

          {/* Valor Atual do Patrimônio */}
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-slate-400 text-xs">
              <Wallet className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-[11px] uppercase tracking-wider font-semibold">Valor atual da carteira</span>
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono text-emerald-400 tabular-nums">
              {formatarValor(resumo.saldoAtual)}
            </div>
            <span className="text-[10px] text-slate-500 block">Quantidade de cada ativo multiplicada pelo preço atual</span>
          </div>
        </div>
      </div>

      <MercadoPainelCard />

      {/* ===================================================================== */}
      {/* 2. BENTO GRID DE INTELIGÊNCIA E ALOCAÇÃO                             */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        
        {/* Card 1 (Span 8): Alocação de Patrimônio por Ativo */}
        <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#090d18]/90 p-4 shadow-xl backdrop-blur-xl lg:col-span-8">
          <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center">
                <PieChartIcon className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white tracking-tight">Distribuição da carteira por ativo</h3>
                <p className="text-[11px] text-slate-400">Distribuição patrimonial por ativo individual</p>
              </div>
            </div>

            <span className="text-xs font-mono font-semibold text-slate-400 bg-white/[0.03] px-3 py-1 rounded-xl border border-white/[0.06]">
              {posicoes.length} Ativos
            </span>
          </div>

          <div className="space-y-3">
            {/* Donut livre, com rótulos ligados apenas por segmentos retos externos */}
            <div
              className="relative flex h-[280px] items-center justify-center sm:h-[320px]"
              role="img"
              aria-label={`Gráfico de alocação da carteira com ${posicoes.length} ativos`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={dataAtivos}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius="29%"
                    outerRadius="45%"
                    paddingAngle={3}
                    labelLine={false}
                    label={renderOutsideLabel}
                    isAnimationActive={false}
                  >
                    {dataAtivos.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={PALETTE[index % PALETTE.length]} stroke="rgba(0,0,0,0.4)" strokeWidth={2} />
                    ))}
                  </Pie>
                  <Tooltip content={<CustomPieTooltip />} />
                </PieChart>
              </ResponsiveContainer>

              {/* Indicador central do Donut */}
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[10px] uppercase font-mono tracking-widest text-slate-400 font-bold">Total</span>
                <span className="text-lg font-bold font-mono text-white tabular-nums">
                  {posicoes.length}
                </span>
                <span className="text-[9px] text-emerald-400 font-mono">Posições 💼</span>
              </div>
            </div>

            {/* Detalhamento textual complementar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
              {posicoes.map((pos, idx) => (
                <div
                  key={pos.ativoId}
                  className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.04] hover:bg-white/[0.05] hover:border-white/[0.08] transition space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm" style={{ backgroundColor: PALETTE[idx % PALETTE.length] }} />
                      <span className="font-bold font-mono text-slate-100">{pos.ticker}</span>
                      <span className="text-slate-400 text-[11px] truncate max-w-[100px]">{pos.nome}</span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold text-slate-200 tabular-nums">
                        {formatarValor(pos.saldoAtual)}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono ml-2">
                        {pos.percentualCarteira}%
                      </span>
                    </div>
                  </div>

                  {/* Barra de progresso visual */}
                  <div className="w-full bg-white/[0.04] rounded-full h-1.5 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(pos.percentualCarteira, 100)}%`,
                        backgroundColor: PALETTE[idx % PALETTE.length],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Card 2 (Span 4): Classes de Ativos & Rebalanceamento */}
        <div className="flex flex-col justify-between space-y-4 rounded-2xl border border-white/[0.08] bg-[#090d18]/90 p-4 shadow-xl backdrop-blur-xl lg:col-span-4">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 border-b border-white/[0.06] pb-4">
              <div className="w-8 h-8 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 flex items-center justify-center">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white tracking-tight">Classes de Ativos</h3>
                <p className="text-[11px] text-slate-400">Diversificação setorial B3</p>
              </div>
            </div>

            {/* Ações */}
            <div className="space-y-2 rounded-xl border border-white/[0.04] bg-white/[0.02] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">Ações Brasileiras</span>
                <span className="font-mono font-bold text-emerald-400 text-sm tabular-nums">
                  {resumo.percentualAcoes.toFixed(1)}%
                </span>
              </div>
              <div className="w-full bg-white/[0.06] rounded-full h-2 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full rounded-full transition-all duration-500"
                  style={{ width: `${resumo.percentualAcoes}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-mono text-slate-400 pt-0.5">
                <span>Total em Ações:</span>
                <span className="text-slate-200 font-semibold">
                  {formatarValor(resumo.totalAcoes)}
                </span>
              </div>
            </div>

            {/* FIIs */}
            <div className="space-y-2 rounded-xl border border-white/[0.04] bg-white/[0.02] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">Fundos imobiliários</span>
                <span className="font-mono font-bold text-cyan-400 text-sm tabular-nums">
                  {resumo.percentualFIIs.toFixed(1)}%
                </span>
              </div>
              <div className="w-full bg-white/[0.06] rounded-full h-2 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-cyan-500 to-blue-500 h-full rounded-full transition-all duration-500"
                  style={{ width: `${resumo.percentualFIIs}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-mono text-slate-400 pt-0.5">
                <span>Total em fundos imobiliários:</span>
                <span className="text-slate-200 font-semibold">
                  {formatarValor(resumo.totalFIIs)}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-white/[0.06]">
            <button
              onClick={() => onNavigateTab('performance')}
              className="w-full flex items-center justify-between p-3 rounded-xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.06] text-xs font-semibold text-emerald-400 transition"
            >
              <span>Ver maiores altas e baixas</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
