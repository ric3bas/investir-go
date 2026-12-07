import React, { useEffect, useState } from 'react';
import { Sidebar, TopHeader } from '../Navbar';
import { useRouter } from '../../context/router/RouterContext';

interface AppLayoutProps {
  children: React.ReactNode;
  resumo: any;
  favoritosCount: number;
  totalOperacoes: number;
  onOpenNovaOperacao: () => void;
  onOpenNovoProvento: () => void;
  onOpenLancamentos: () => void;
}

export const AppLayout: React.FC<AppLayoutProps> = ({
  children,
  resumo,
  favoritosCount,
  totalOperacoes,
  onOpenNovaOperacao,
  onOpenNovoProvento,
  onOpenLancamentos,
}) => {
  const { currentRoute, navigate } = useRouter();
  const [sidebarRecolhida, setSidebarRecolhida] = useState(() => {
    try {
      return window.localStorage.getItem('investirgo-sidebar-collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const alternarSidebar = () => {
    setSidebarRecolhida((valorAtual) => {
      const novoValor = !valorAtual;
      try {
        window.localStorage.setItem('investirgo-sidebar-collapsed', String(novoValor));
      } catch {
        // A interface continua funcional mesmo se o armazenamento estiver indisponível.
      }
      return novoValor;
    });
  };

  useEffect(() => {
    document.getElementById('app-scroll-area')?.scrollTo({ top: 0, behavior: 'auto' });
  }, [currentRoute]);

  return (
    <div className="theme-shell app-canvas flex h-[100svh] max-h-[100svh] w-full max-w-full min-w-0 overflow-hidden overscroll-none bg-[#05070d] font-sans text-slate-100 lg:h-dvh lg:max-h-dvh">
      <Sidebar
        activeTab={currentRoute}
        setActiveTab={navigate}
        resumo={resumo}
        favoritosCount={favoritosCount}
        totalOperacoes={totalOperacoes}
        onOpenNovaOperacao={onOpenNovaOperacao}
        onOpenNovoProvento={onOpenNovoProvento}
        onOpenLancamentos={onOpenLancamentos}
        sidebarRecolhida={sidebarRecolhida}
      />
      <div className="flex h-[100svh] min-w-0 max-w-full flex-1 flex-col overflow-hidden lg:h-dvh">
        <TopHeader
          activeTab={currentRoute}
          setActiveTab={navigate}
          resumo={resumo}
          favoritosCount={favoritosCount}
          totalOperacoes={totalOperacoes}
          onOpenNovaOperacao={onOpenNovaOperacao}
          onOpenNovoProvento={onOpenNovoProvento}
          onOpenLancamentos={onOpenLancamentos}
          sidebarRecolhida={sidebarRecolhida}
          onToggleSidebar={alternarSidebar}
        />
        <div id="app-scroll-area" className="min-h-0 w-full max-w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-contain">
          <main className="app-main mx-auto min-h-full w-full max-w-[1720px] min-w-0 p-3 sm:p-4 lg:p-5">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
};
