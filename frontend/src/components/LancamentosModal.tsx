import React, { useState, useEffect, useMemo } from 'react';
import { Operacao } from '../types';
import { ConfirmDialog } from './ui/ConfirmDialog';
import {
  X,
  ArrowLeft,
  ArrowDownUp,
  Plus,
  Trash2,
  ArrowUpRight,
  ArrowDownRight,
  Calendar,
  Layers,
  Eye,
  EyeOff
} from 'lucide-react';
import { usePrivacy } from '../context/PrivacyContext';

interface LancamentosModalProps {
  isOpen: boolean;
  onClose: () => void;
  operacoes: Operacao[];
  onOpenNovaOperacao: (defaultTicker?: string, defaultTipo?: 'COMPRA' | 'VENDA') => void;
  onExcluirOperacao: (id: number) => void;
}

export const LancamentosModal: React.FC<LancamentosModalProps> = ({
  isOpen,
  onClose,
  operacoes,
  onOpenNovaOperacao,
  onExcluirOperacao,
}) => {
  const { esconderValores, toggleEsconderValores, formatarValor } = usePrivacy();
  const [filtroTipo, setFiltroTipo] = useState<'TODOS' | 'COMPRA' | 'VENDA'>('TODOS');
  const [filtroAtivo, setFiltroAtivo] = useState<string>('TODOS');
  const [deleteId, setDeleteId] = useState<number | null>(null);

  // Fecha o modal ao pressionar ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Lista única de tickers presentes nas operações para o filtro por ativo
  const tickersDisponiveis = useMemo(() => {
    const map = new Map<string, { ticker: string; count: number }>();
    operacoes.forEach((op) => {
      const t = op.ticker.toUpperCase();
      if (!map.has(t)) {
        map.set(t, { ticker: t, count: 1 });
      } else {
        map.get(t)!.count += 1;
      }
    });
    return Array.from(map.values()).sort((a, b) => a.ticker.localeCompare(b.ticker));
  }, [operacoes]);

  if (!isOpen) return null;

  const filtered = operacoes.filter((op) => {
    const matchTipo = filtroTipo === 'TODOS' || op.tipoOperacao === filtroTipo;
    const matchAtivo = filtroAtivo === 'TODOS' || op.ticker.toUpperCase() === filtroAtivo.toUpperCase();
    return matchTipo && matchAtivo;
  });

  const totalOperado = filtered.reduce((acc, op) => acc + op.valorTotal, 0);

  const formatarData = (dataStr: string) => {
    try {
      const d = new Date(dataStr);
      return d.toLocaleDateString('pt-BR');
    } catch {
      return dataStr;
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex justify-end bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          (e.target as HTMLElement).dataset.mousedown = "true";
        }
      }}
      onMouseUp={(e) => {
        if (e.target === e.currentTarget && (e.target as HTMLElement).dataset.mousedown === "true") {
          onClose();
        }
        (e.target as HTMLElement).dataset.mousedown = "false";
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 sm:border-l sm:border-slate-800 w-full sm:max-w-4xl lg:max-w-5xl h-full shadow-2xl relative overflow-hidden flex flex-col animate-in slide-in-from-right duration-300"
      >
        {/* Barra Superior Mobile: Botão Voltar */}
        <div className="flex sm:hidden items-center justify-between px-4 py-3.5 border-b border-slate-800 bg-[#070a12] text-white shrink-0 shadow-md">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 text-sm font-bold text-emerald-400 hover:text-emerald-300 py-1.5 px-2.5 -ml-2 rounded-xl active:bg-white/10 transition"
          >
            <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Voltar</span>
          </button>
          <span className="text-base font-extrabold text-white tracking-tight truncate max-w-[180px]">
            Lançamentos
          </span>
          <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-200 font-mono font-bold border border-slate-700 whitespace-nowrap shrink-0">
            {filtered.length} reg.
          </span>
        </div>

        {/* Cabeçalho Desktop */}
        <div className="hidden sm:flex p-6 border-b border-slate-800 items-start justify-between gap-3 bg-slate-950/40 shrink-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shadow-md shrink-0">
              <ArrowDownUp className="w-5 h-5 stroke-[2.5]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xl font-black text-slate-100 tracking-tight leading-tight">
                  Compras e vendas da carteira
                </h3>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono font-semibold border border-slate-700 whitespace-nowrap shrink-0">
                  {operacoes.length} {operacoes.length === 1 ? 'registro' : 'registros'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Consulte todas as compras e vendas registradas na sua carteira.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 p-2 rounded-xl hover:bg-slate-800 transition shrink-0 ml-1"
            title="Fechar (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Controles (Filtro Combo e Ações) */}
        <div className="p-3.5 sm:p-5 border-b border-slate-800/80 bg-slate-900/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 flex-1 w-full sm:w-auto flex-wrap">
            {/* Filtro por Ativo (Combo) */}
            <div className="relative w-full sm:w-auto flex-1 sm:flex-none min-w-0 sm:min-w-[220px]">
              <select
                value={filtroAtivo}
                onChange={(e) => setFiltroAtivo(e.target.value)}
                className="w-full py-2 px-3 text-xs rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-emerald-500 font-mono font-bold shadow-sm"
              >
                <option value="TODOS">Todos os ativos ({tickersDisponiveis.length})</option>
                {tickersDisponiveis.map((item) => (
                  <option key={item.ticker} value={item.ticker}>
                    {item.ticker} ({item.count})
                  </option>
                ))}
              </select>
            </div>

            {/* Filtro Tipo */}
            <div className="flex items-center gap-1 rounded-xl bg-slate-950 border border-slate-800 p-1 text-xs w-full sm:w-auto">
              {(['TODOS', 'COMPRA', 'VENDA'] as const).map((tipo) => (
                <button
                  key={tipo}
                  onClick={() => setFiltroTipo(tipo)}
                  className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg transition font-semibold text-center whitespace-nowrap ${filtroTipo === tipo
                      ? tipo === 'COMPRA'
                        ? 'bg-emerald-500/20 text-emerald-400 font-bold'
                        : tipo === 'VENDA'
                          ? 'bg-rose-500/20 text-rose-400 font-bold'
                          : 'bg-slate-800 text-slate-200 font-bold'
                      : 'text-slate-400 hover:text-slate-200'
                    }`}
                >
                  {tipo === 'TODOS' ? 'Todas' : tipo === 'COMPRA' ? 'Compras' : 'Vendas'}
                </button>
              ))}
            </div>
          </div>

          {/* Botão Novo Lançamento */}
          <button
            onClick={() => onOpenNovaOperacao()}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/30 transition whitespace-nowrap w-full sm:w-auto shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar compra ou venda</span>
          </button>
        </div>

        {/* Barra de Resumo */}
        <div className="px-5 py-2.5 bg-slate-950/60 border-b border-slate-800/60 flex items-center justify-between text-xs text-slate-400">
          <span>
            Mostrando <strong className="text-slate-200">{filtered.length}</strong> de {operacoes.length} registros
          </span>
          <div className="flex items-center gap-2">
            <span>Valor total:</span>
            <strong className="text-slate-100 font-mono text-sm">
              {formatarValor(totalOperado)}
            </strong>
            <button
              onClick={toggleEsconderValores}
              className="p-1 rounded text-slate-500 hover:text-slate-200 transition"
              title={esconderValores ? 'Mostrar valores' : 'Ocultar valores'}
            >
              {esconderValores ? <EyeOff className="w-3.5 h-3.5 text-amber-400" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Visão Mobile: Lista de Cards Fixo na Tela (Sem scroll horizontal) */}
        <div className="block sm:hidden flex-1 overflow-y-auto overflow-x-hidden divide-y divide-slate-800/60 text-xs w-full">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center text-slate-500">
              <p className="text-sm">Nenhum lançamento encontrado com os filtros atuais.</p>
              {(filtroAtivo !== 'TODOS' || filtroTipo !== 'TODOS') && (
                <button
                  onClick={() => {
                    setFiltroAtivo('TODOS');
                    setFiltroTipo('TODOS');
                  }}
                  className="mt-2 text-xs text-emerald-400 hover:underline"
                >
                  Limpar filtros
                </button>
              )}
            </div>
          ) : (
            filtered.map((op) => {
              const isCompra = op.tipoOperacao === 'COMPRA';
              return (
                <div key={op.id} className="p-3.5 space-y-2 bg-slate-900/60 hover:bg-slate-800/40 transition">
                  {/* Linha 1: Ticker + Tipo + Data + Excluir */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold text-slate-100 px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-xs shrink-0">
                        {op.ticker}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          isCompra
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}
                      >
                        {isCompra ? <ArrowDownRight className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                        {op.tipoOperacao}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-mono text-slate-400">
                        {formatarData(op.dataOperacao)}
                      </span>
                      <button
                        title="Excluir operação"
                        onClick={() => setDeleteId(op.id)}
                        className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Linha 2: Nome da Empresa */}
                  <p className="text-[11px] text-slate-400 truncate">
                    {op.nomeAtivo}
                  </p>

                  {/* Linha 3: Quantidade, Preço Unitário e Total */}
                  <div className="flex items-center justify-between pt-1 border-t border-slate-800/40 text-xs">
                    <div className="text-slate-300 font-mono">
                      <span>{op.quantidade.toLocaleString('pt-BR')} cotas</span>
                      <span className="mx-1.5 text-slate-500">×</span>
                      <span className="text-emerald-400 font-semibold">{formatarValor(op.precoUnitario)}</span>
                    </div>

                    <div className="text-right font-mono font-bold text-sm text-slate-100">
                      {formatarValor(op.valorTotal)}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Visão Desktop: Tabela de Operações com Scroll */}
        <div className="hidden sm:block flex-1 overflow-y-auto overflow-x-auto min-h-[250px] p-0 w-full max-w-full">
          <table className="w-full min-w-[800px] text-left text-xs">
            <thead className="bg-slate-950/80 border-b border-slate-800 text-slate-400 uppercase tracking-wider font-semibold sticky top-0 z-10 backdrop-blur-sm">
              <tr>
                <th className="py-3 px-4">Data</th>
                <th className="py-3 px-4">Empresa ou fundo</th>
                <th className="py-3 px-3">Código</th>
                <th className="py-3 px-3 text-center">Operação</th>
                <th className="py-3 px-3 text-right">Quantidade</th>
                <th className="py-3 px-3 text-right font-bold text-emerald-400">Preço por unidade</th>
                <th className="py-3 px-3 text-right">Valor total</th>
                <th className="py-3 px-4 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    <p className="text-sm">Nenhum lançamento encontrado com os filtros atuais.</p>
                    {(filtroAtivo !== 'TODOS' || filtroTipo !== 'TODOS') && (
                      <button
                        onClick={() => {
                          setFiltroAtivo('TODOS');
                          setFiltroTipo('TODOS');
                        }}
                        className="mt-2 text-xs text-emerald-400 hover:underline"
                      >
                        Limpar filtros
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((op) => {
                  const isCompra = op.tipoOperacao === 'COMPRA';
                  const valorAgoraTotal = op.quantidade * op.precoAtual;
                  const diferencaValor = valorAgoraTotal - op.valorTotal;

                  return (
                    <tr key={op.id} className="hover:bg-slate-800/40 transition">
                      {/* Data */}
                      <td className="py-3 px-4 font-mono font-medium text-slate-300 whitespace-nowrap">
                        {formatarData(op.dataOperacao)}
                      </td>

                      {/* Nome Empresa */}
                      <td className="py-3 px-4 font-medium text-slate-200 max-w-[200px] truncate">
                        {op.nomeAtivo}
                      </td>

                      {/* Ticker */}
                      <td className="py-3 px-3">
                        <span className="font-bold text-slate-100 px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-xs">
                          {op.ticker}
                        </span>
                      </td>

                      {/* Tipo Operação (COMPRA / VENDA) */}
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${isCompra
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                            }`}
                        >
                          {isCompra ? <ArrowDownRight className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                          {op.tipoOperacao}
                        </span>
                      </td>

                      {/* Quantidade */}
                      <td className="py-3 px-3 text-right font-mono font-medium text-slate-200">
                        {op.quantidade.toLocaleString('pt-BR')}
                      </td>

                      {/* Preço Unitário */}
                      <td className="py-3 px-3 text-right font-mono font-semibold text-emerald-400">
                        {op.precoUnitario.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                      </td>

                      {/* Valor Total */}
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-200">
                        {formatarValor(op.valorTotal)}
                      </td>


                      {/* Ações */}
                      <td className="py-3 px-4 text-center">
                        <button
                          title="Excluir operação"
                          onClick={() => setDeleteId(op.id)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <ConfirmDialog
          isOpen={deleteId !== null}
          title="investir.cloud says"
          message={`Deseja realmente excluir esta operação?`}
          onConfirm={() => {
            if (deleteId) onExcluirOperacao(deleteId);
            setDeleteId(null);
          }}
          onCancel={() => setDeleteId(null)}
        />

        {/* Rodapé do Modal */}
        <div className="p-3 sm:p-4 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between text-xs text-slate-400 shrink-0">
          <span className="hidden sm:inline">Clique fora ou pressione ESC para fechar</span>
          <button
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 sm:py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold transition text-center"
          >
            <span className="sm:hidden">← Voltar para a Carteira</span>
            <span className="hidden sm:inline">Fechar</span>
          </button>
        </div>
      </div>
    </div>
  );
};
