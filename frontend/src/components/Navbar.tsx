import React, { useState, useRef, useEffect } from 'react';
import {
  TrendingUp,
  Plus,
  Wallet,
  BarChart3,
  Coins,
  Award,
  Newspaper,
  Star,
  User,
  ShieldCheck,
  LogOut,
  KeyRound,
  ChevronDown,
  Menu,
  X,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  ArrowDownUp,
  Eye,
  EyeOff,
  DollarSign,
  RefreshCw,
  ReceiptText,
  Scale,
  Columns3,
  PanelLeftClose,
  PanelLeftOpen
} from 'lucide-react';
import { ResumoCarteira } from '../types';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { useCotacaoDolar } from '../hooks/useCotacaoDolar';

import { Route } from '../context/router/RouterContext';
import { ThemeToggle } from './ThemeToggle';

export interface NavigationProps {
  activeTab: Route;
  setActiveTab: (tab: Route) => void;
  resumo: ResumoCarteira | null;
  favoritosCount: number;
  totalOperacoes?: number;
  onOpenNovaOperacao: (defaultTicker?: string, defaultTipo?: 'COMPRA' | 'VENDA') => void;
  onOpenNovoProvento: (defaultTicker?: string) => void;
  onOpenLancamentos?: () => void;
}

interface SidebarProps extends NavigationProps {
  sidebarRecolhida?: boolean;
}

interface TopHeaderProps extends NavigationProps {
  sidebarRecolhida: boolean;
  onToggleSidebar: () => void;
}

const navigationGroups = [
  {
    group: 'Gestão',
    items: [
      { id: 'dashboard', label: 'Visão geral', icon: BarChart3 },
      { id: 'carteira', label: 'Carteira e preço médio', icon: Wallet },
      { id: 'performance', label: 'Maiores altas e baixas', icon: Award },
    ]
  },
  {
    group: 'Mercado',
    items: [
      { id: 'fundamentalista', label: 'Análise fundamentalista', icon: Scale },
      { id: 'recomendacoes', label: 'Carteiras recomendadas', icon: Columns3 },
      { id: 'noticias', label: 'Notícias e favoritos', icon: Newspaper },
      { id: 'proventos', label: 'Proventos recebidos', icon: Coins },
    ]
  },
  {
    group: 'Impostos',
    items: [
      { id: 'fiscal', label: 'Apuração & DARF', icon: ReceiptText },
    ]
  },
];

// ============================================================================
// COMPONENTE: SIDEBAR LATERAL (DESKTOP)
// ============================================================================
export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  resumo,
  favoritosCount,
  totalOperacoes,
  onOpenNovaOperacao,
  onOpenNovoProvento,
  onOpenLancamentos,
  sidebarRecolhida = false,
}) => {
  const {
    user,
    isAuthenticated,
    isAdmin,
    setProfileModalOpen,
    setSecurityModalOpen,
    logout,
  } = useAuth();
  const { esconderValores, toggleEsconderValores, formatarValor } = usePrivacy();

  const [menuAberto, setMenuAberto] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuAberto(false);
      }
    };
    if (menuAberto) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [menuAberto]);

  const isLucro = (resumo?.lucroPrejuizoNaoRealizado ?? 0) >= 0;

  return (
    <aside className={`relative z-30 hidden h-dvh shrink-0 select-none flex-col justify-between overflow-y-auto overflow-x-hidden border-r border-white/[0.06] bg-[#070a12]/95 transition-[width,padding] duration-200 ease-out lg:flex ${sidebarRecolhida ? 'w-[72px] p-3' : 'w-[248px] p-4'}`}>
      <div className="space-y-4">
        {/* Brand Logo & Radar Status */}
        <div
          onClick={() => setActiveTab('dashboard')}
          className={`group flex cursor-pointer items-center ${sidebarRecolhida ? 'justify-center' : 'gap-3'}`}
          title={sidebarRecolhida ? 'Ir para o dashboard' : undefined}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-600 p-2 shadow-[0_1px_0_0_rgba(255,255,255,0.25)_inset,0_4px_16px_rgba(16,185,129,0.3)] transition-transform group-hover:scale-105">
            <TrendingUp className="w-5 h-5 text-slate-950 stroke-[2]" />
          </div>
          <div className={sidebarRecolhida ? 'hidden' : 'block'}>
            <div className="flex items-center gap-1.5">
              <span className="text-lg font-black tracking-tight text-white">
                Investir<span className="text-emerald-400">Go</span>
              </span>
            </div>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">
                Bolsa atualizada
              </span>
            </div>
          </div>
        </div>

        {/* Mini Card de Resumo de Patrimônio */}
        {resumo && !sidebarRecolhida && (
          <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
              <div className="flex items-center gap-1.5">
                <span>Valor da carteira</span>
                <button
                  type="button"
                  onClick={toggleEsconderValores}
                  className="p-0.5 rounded text-slate-500 hover:text-slate-200 transition cursor-pointer"
                  title={esconderValores ? 'Mostrar valores' : 'Ocultar valores'}
                >
                  {esconderValores ? <EyeOff className="w-3.5 h-3.5 text-amber-400" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <span className={`font-bold flex items-center gap-0.5 ${isLucro ? 'text-emerald-400' : 'text-rose-400'}`}>
                {isLucro ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                {resumo.rentabilidadePercentual.toFixed(1)}%
              </span>
            </div>
            <div className="font-mono font-bold text-lg text-slate-100 tabular-nums">
              {formatarValor(resumo.saldoAtual)}
            </div>
            <div className="text-[11px] text-slate-400 font-mono flex items-center justify-between pt-1 border-t border-white/[0.04]">
              <span>Dividendos:</span>
              <span className="text-amber-400 font-bold">
                {formatarValor(resumo.totalProventos)}
              </span>
            </div>
          </div>
        )}

        {/* Grupos de Navegação */}
        <nav className="space-y-4">
          {navigationGroups.map((group) => (
            <div key={group.group} className={`space-y-1.5 ${sidebarRecolhida ? 'border-t border-white/[0.045] pt-2 first:border-t-0 first:pt-0' : ''}`}>
              <span className={sidebarRecolhida ? 'sr-only' : 'px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400'}>
                {group.group}
              </span>
              <div className="space-y-1">
                {group.items.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  const badge = tab.id === 'noticias' && favoritosCount > 0 ? favoritosCount : undefined;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id as Route)}
                      title={sidebarRecolhida ? tab.label : undefined}
                      aria-label={tab.label}
                      className={`relative grid min-h-9 w-full items-center rounded-xl border py-2 text-xs font-semibold transition ${sidebarRecolhida ? 'grid-cols-1 justify-items-center px-2' : 'grid-cols-[1rem_minmax(0,1fr)_auto] gap-x-2.5 px-3 text-left'} ${isActive
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 shadow-[0_1px_0_0_rgba(255,255,255,0.05)_inset]'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.03] border-transparent'
                        }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`} />
                      {!sidebarRecolhida && <span className="min-w-0 whitespace-nowrap text-left leading-[1.25]">{tab.label}</span>}
                      {badge !== undefined && !sidebarRecolhida && (
                        <span className="justify-self-end rounded-full bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                          {badge}
                        </span>
                      )}
                      {badge !== undefined && sidebarRecolhida && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-amber-300" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Se for Admin */}
          {isAdmin && (
            <div className="space-y-1.5 border-t border-white/[0.04] pt-2">
              <span className={sidebarRecolhida ? 'sr-only' : 'px-3 text-[10px] font-bold uppercase tracking-wider text-purple-400/80'}>
                Administração
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                title={sidebarRecolhida ? 'Painel do administrador' : undefined}
                aria-label="Painel do administrador"
                className={`grid min-h-9 w-full items-center rounded-xl border py-2 text-xs font-semibold ${sidebarRecolhida ? 'grid-cols-1 justify-items-center px-2' : 'grid-cols-[1rem_minmax(0,1fr)] gap-x-2.5 px-3 text-left'} ${activeTab === 'admin'
                    ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                    : 'text-purple-400/80 hover:text-purple-300 hover:bg-purple-950/20 border-transparent'
                  }`}
              >
                <ShieldCheck className="h-4 w-4 shrink-0 text-purple-400" />
                {!sidebarRecolhida && <span className="min-w-0 text-left leading-[1.25]">Painel do administrador</span>}
              </button>
            </div>
          )}
        </nav>

        {/* Ações Rápidas de Lançamento - Removidas */}
      </div>


      {/* Perfil do Usuário na Base do Sidebar */}
      {isAuthenticated && user && (
        <div className="relative border-t border-white/[0.06] pt-3" ref={menuRef}>
          <button
            onClick={() => setMenuAberto(!menuAberto)}
            className={`flex w-full items-center rounded-xl border border-white/[0.04] bg-white/[0.02] p-2 transition hover:bg-white/[0.05] ${sidebarRecolhida ? 'justify-center' : 'justify-between'}`}
            title={sidebarRecolhida ? user.nome : undefined}
            aria-label={`Menu de ${user.nome}`}
          >
            <div className={`flex items-center overflow-hidden ${sidebarRecolhida ? 'justify-center' : 'gap-2.5'}`}>
              <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs shrink-0">
                {user.nome.charAt(0).toUpperCase()}
              </div>
              <div className={`overflow-hidden text-left ${sidebarRecolhida ? 'hidden' : 'block'}`}>
                <p className="text-xs font-semibold text-slate-200 truncate">{user.nome}</p>
                <p className="text-[10px] text-slate-400 truncate font-mono">{user.email}</p>
              </div>
            </div>
            {!sidebarRecolhida && <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${menuAberto ? 'rotate-180' : ''}`} />}
          </button>

          {menuAberto && (
            <div className={`absolute z-50 space-y-1 rounded-2xl border border-white/[0.08] bg-[#0b0f1a] p-2 shadow-2xl ${sidebarRecolhida ? 'bottom-0 left-[calc(100%+0.75rem)] w-52' : 'bottom-16 left-0 w-full'}`}>
              <button
                onClick={() => {
                  setMenuAberto(false);
                  setProfileModalOpen(true);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-white/[0.04] rounded-lg transition text-left"
              >
                <User className="w-3.5 h-3.5 text-emerald-400" />
                <span>Meu Perfil</span>
              </button>

              <button
                onClick={() => {
                  setMenuAberto(false);
                  setSecurityModalOpen(true);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-white/[0.04] rounded-lg transition text-left"
              >
                <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
                <span>Segurança da conta</span>
              </button>

              <div className="border-t border-white/[0.06] my-1" />

              <button
                onClick={() => {
                  setMenuAberto(false);
                  logout();
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-rose-400 hover:bg-rose-950/30 rounded-lg transition text-left"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair da Conta</span>
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};

// ============================================================================
// COMPONENTE: TOP HEADER BAR
// ============================================================================
export const TopHeader: React.FC<TopHeaderProps> = ({
  activeTab,
  setActiveTab,
  resumo,
  favoritosCount,
  totalOperacoes,
  onOpenNovaOperacao,
  onOpenNovoProvento,
  onOpenLancamentos,
  sidebarRecolhida,
  onToggleSidebar,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isRotating, setIsRotating] = useState(false);
  const dolar = useCotacaoDolar();
  const { toggleEsconderValores, esconderValores } = usePrivacy();
  const { user, isAuthenticated, logout } = useAuth();

  const handleAtualizarDolar = () => {
    setIsRotating(true);
    dolar.atualizar();
    setTimeout(() => setIsRotating(false), 1000);
  };

  const allItems = navigationGroups.flatMap(g => g.items);
  const currentLabel = allItems.find(i => i.id === activeTab)?.label || (activeTab === 'admin' ? 'Administração e segurança' : 'Visão geral');
  const mobileLabel: Record<Route, string> = {
    dashboard: 'Visão geral',
    carteira: 'Carteira',
    recomendacoes: 'Carteiras recomendadas',
    performance: 'Altas e baixas',
    fundamentalista: 'Análise fundamentalista',
    proventos: 'Proventos',
    noticias: 'Notícias',
    fiscal: 'Apuração & DARF',
    admin: 'Administrador',
    login: 'Entrar',
  };

  return (
    <>
      <header className="app-top-header z-20 flex h-[60px] shrink-0 items-center justify-between gap-2 border-b px-3 backdrop-blur-xl sm:h-16 sm:gap-4 sm:px-5">
        {/* Lado Esquerdo: Mobile Hamburger & Breadcrumb */}
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onToggleSidebar}
            className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.035] text-slate-500 shadow-sm transition duration-200 ease-out hover:border-emerald-400/30 hover:bg-emerald-400/[0.08] hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/40 lg:flex"
            aria-label={sidebarRecolhida ? 'Expandir menu lateral' : 'Recolher menu lateral'}
            title={sidebarRecolhida ? 'Expandir menu' : 'Recolher menu'}
          >
            {sidebarRecolhida ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>

          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.04] text-slate-300 transition hover:border-emerald-400/25 hover:text-emerald-300 lg:hidden"
            aria-label="Abrir Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <div className="min-w-0">
            <div className="hidden items-center gap-2 lg:flex">
              <span className="hidden text-sm font-semibold text-slate-500 xl:inline">Carteira /</span>
              <h1 className="truncate whitespace-nowrap text-base font-extrabold tracking-tight text-slate-100">{currentLabel}</h1>
            </div>
            <div className="min-w-0 lg:hidden">
              <div className="truncate text-[10px] font-extrabold uppercase tracking-[0.12em] text-emerald-400">InvestirGo</div>
              <h1 className="truncate text-sm font-extrabold leading-tight tracking-tight text-slate-100 sm:text-base">{mobileLabel[activeTab]}</h1>
            </div>
          </div>
        </div>

        {/* Lado Direito: Cotação Dólar, Tema, Privacidade & Ações */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Indicador único do Dólar Comercial, compartilhado por mobile e desktop */}
          <button
            type="button"
            onClick={handleAtualizarDolar}
            className="flex h-10 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2 font-mono text-xs shadow-sm transition hover:border-emerald-400/25 hover:bg-white/[0.06] sm:px-2.5"
            title={`Dólar Comercial (USD/BRL): R$ ${dolar.cotacao.toFixed(2)} (${dolar.variacao >= 0 ? '+' : ''}${dolar.variacao.toFixed(2)}%) • Mín: R$ ${dolar.minima.toFixed(2)} | Máx: R$ ${dolar.maxima.toFixed(2)} • Atualizado às ${dolar.dataHora} (Clique para atualizar)`}
          >
            <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-500/15 text-xs font-bold text-emerald-400">
              $
            </div>
            <div className="flex items-center gap-1">
              <span className="font-mono text-xs font-extrabold text-white sm:text-sm">
                {dolar.cotacao > 0 ? dolar.cotacao.toFixed(2) : '—'}
              </span>
              <span
                className={`hidden font-bold min-[430px]:inline sm:text-xs ${
                  dolar.variacao >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {dolar.variacao >= 0 ? '+' : ''}
                {dolar.variacao.toFixed(1)}%
              </span>
            </div>
            <RefreshCw className={`w-3 h-3 text-slate-500 hover:text-emerald-400 transition hidden sm:inline-block ${dolar.carregando || isRotating ? 'animate-spin text-emerald-400' : ''}`} />
          </button>

          <ThemeToggle className="shrink-0" />

          {/* Live Market Badge */}
          <div className="hidden items-center gap-2.5 rounded-xl border border-white/[0.04] bg-white/[0.02] px-3.5 py-1.5 font-mono text-xs text-slate-400 2xl:flex">
            <Clock className="w-3.5 h-3.5 text-emerald-400" />
            <span>Bolsa brasileira: 10h às 17h</span>
          </div>

          {/* Botão de Privacidade: Olho para Mostrar / Esconder Valores */}
          <button
            type="button"
            onClick={toggleEsconderValores}
            className={`hidden h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold transition sm:flex lg:px-4 ${esconderValores
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                : 'bg-white/[0.02] hover:bg-white/[0.06] text-slate-300 hover:text-white border-white/[0.06]'
              }`}
            title={esconderValores ? 'Clique para mostrar todos os valores monetários' : 'Clique para ocultar valores monetários (Modo Privacidade)'}
            aria-label={esconderValores ? 'Mostrar valores' : 'Ocultar valores'}
          >
            {esconderValores ? (
              <>
                <EyeOff className="w-4.5 h-4.5 text-amber-400 shrink-0" />
                <span className="hidden xl:inline text-sm">Valores Ocultos</span>
              </>
            ) : (
              <>
                <Eye className="w-4.5 h-4.5 text-slate-400 shrink-0" />
                <span className="hidden xl:inline text-sm">Ocultar Valores</span>
              </>
            )}
          </button>

          {/* Quick Favoritos */}
          <button
            onClick={() => setActiveTab('noticias')}
            className={`hidden md:flex items-center gap-1.5 rounded-xl border p-2.5 text-sm font-semibold transition lg:gap-2 lg:px-4 lg:py-2 ${activeTab === 'noticias'
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                : 'bg-white/[0.02] hover:bg-white/[0.05] text-slate-300 border-white/[0.06]'
              }`}
          >
            <Star className="w-4.5 h-4.5 text-amber-400 fill-amber-400" />
            <span className="hidden xl:inline">Favoritos</span>
            <span className="hidden rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-xs text-amber-300 min-[360px]:inline-flex">
              {favoritosCount}
            </span>
          </button>
        </div>
      </header>

      {/* Drawer Mobile */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="mobile-nav-drawer relative flex h-full w-[min(88vw,320px)] flex-col justify-between overflow-y-auto border-r p-5 shadow-2xl">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <span className="text-lg font-black text-white">
                  Investir<span className="text-emerald-400">Go</span>
                </span>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4">
                {navigationGroups.map(group => (
                  <div key={group.group} className="space-y-1">
                    <span className="text-[10px] font-bold text-slate-500 uppercase px-2">
                      {group.group}
                    </span>
                    {group.items.map(tab => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(tab.id as Route);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold border ${activeTab === tab.id
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : 'text-slate-400 hover:text-white border-transparent'
                          }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <tab.icon className="w-4 h-4" />
                          <span className="whitespace-nowrap">{tab.label}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>

            {isAuthenticated && (
              <div className="space-y-1 border-t border-white/[0.06] pt-4">
                <button
                  type="button"
                  onClick={toggleEsconderValores}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold text-slate-400 transition hover:bg-white/[0.04] hover:text-slate-100"
                >
                  {esconderValores ? <EyeOff className="h-4 w-4 text-amber-400" /> : <Eye className="h-4 w-4" />}
                  <span>{esconderValores ? 'Mostrar valores' : 'Ocultar valores'}</span>
                </button>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    logout();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold text-rose-400 transition hover:bg-rose-950/20"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sair da Conta</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};

// Default export wrapper para compatibilidade
export const Navbar: React.FC<NavigationProps> = (props) => {
  return <Sidebar {...props} />;
};

export default Navbar;
