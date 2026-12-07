import React, { useState, useEffect } from 'react';
import { X, ArrowLeft, Coins, DollarSign, Calendar, Hash, Sparkles } from 'lucide-react';
import { Ativo } from '../types';
import { AtivoCombobox } from './AtivoCombobox';

interface NovoProventoModalProps {
  isOpen: boolean;
  onClose: () => void;
  ativos: Ativo[];
  defaultTicker?: string;
  onSubmit: (data: {
    ticker?: string;
    ativoId?: number;
    tipoProvento: string;
    dataCom?: string;
    dataPagamento: string;
    valorPorCota: number;
    quantidadeCotas: number;
    valorTotal: number;
    observacoes?: string;
  }) => Promise<void>;
}

export const NovoProventoModal: React.FC<NovoProventoModalProps> = ({
  isOpen,
  onClose,
  ativos,
  defaultTicker = '',
  onSubmit,
}) => {
  const listaAtivos = Array.isArray(ativos) ? ativos : [];
  const [ticker, setTicker] = useState((defaultTicker || '').toUpperCase());
  const [tipoProvento, setTipoProvento] = useState('Dividendo');
  const [dataCom, setDataCom] = useState('');
  const [dataPagamento, setDataPagamento] = useState(new Date().toISOString().split('T')[0]);
  const [valorPorCota, setValorPorCota] = useState<string>('0.50');
  const [quantidadeCotas, setQuantidadeCotas] = useState<string>('100');
  const [valorTotalManual, setValorTotalManual] = useState<string>('');
  const [observacoes, setObservacoes] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const initialTicker = (defaultTicker || '').trim();
      setTicker(initialTicker.toUpperCase());
      setDataPagamento(new Date().toISOString().split('T')[0]);
      setValorPorCota('0.50');
      setQuantidadeCotas('100');
      setValorTotalManual('');
      setObservacoes('');
      if (initialTicker) {
        const ativo = listaAtivos.find(
          (a) => (a?.ticker || '').toUpperCase() === initialTicker.toUpperCase()
        );
        if (ativo && ativo.tipo === 'FII') {
          setTipoProvento('Rendimento');
        } else {
          setTipoProvento('Dividendo');
        }
      } else {
        setTipoProvento('Dividendo');
      }
    }
  }, [isOpen, defaultTicker, listaAtivos]);

  // Fecha o modal ao pressionar ESC (declarado no nível superior com todos os hooks)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSelectAtivo = (ativo: { ticker: string; precoAtual: number; nome?: string }) => {
    const t = (ativo?.ticker || '').toUpperCase();
    setTicker(t);
    const encontrado = listaAtivos.find((a) => (a?.ticker || '').toUpperCase() === t);
    if (encontrado?.tipo === 'FII') {
      setTipoProvento('Rendimento');
    }
  };

  const cotaNum = parseFloat(valorPorCota.replace(',', '.')) || 0;
  const qtdNum = parseFloat(quantidadeCotas.replace(',', '.')) || 0;
  const totalCalculado = valorTotalManual
    ? parseFloat(valorTotalManual.replace(',', '.')) || 0
    : cotaNum * qtdNum;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticker.trim()) {
      alert('Informe o código do ativo, por exemplo BBAS3 ou MXRF11.');
      return;
    }
    if (totalCalculado <= 0) {
      alert('O valor total do recebimento deve ser maior que zero.');
      return;
    }

    setSalvando(true);
    try {
      await onSubmit({
        ticker: ticker.trim().toUpperCase(),
        tipoProvento,
        dataCom: dataCom || undefined,
        dataPagamento,
        valorPorCota: cotaNum,
        quantidadeCotas: qtdNum,
        valorTotal: totalCalculado,
        observacoes: observacoes.trim() || undefined,
      });
      onClose();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Erro ao registrar o recebimento.');
    } finally {
      setSalvando(false);
    }
  };

  const tiposDisponiveis = [
    { id: 'Dividendo', label: 'Dividendo (Ação)' },
    { id: 'JCP', label: 'Juros sobre capital próprio' },
    { id: 'Rendimento', label: 'Rendimento de fundo imobiliário' },
    { id: 'Amortizacao', label: 'Amortização' },
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 sm:border-l sm:border-slate-800 w-full sm:max-w-lg md:max-w-xl h-full shadow-2xl relative overflow-y-auto p-4 sm:p-7 flex flex-col animate-in slide-in-from-right duration-300"
      >
        {/* Barra Superior Mobile: Botão Voltar */}
        <div className="flex sm:hidden items-center justify-between pb-3 mb-3 border-b border-slate-800 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 text-sm font-semibold text-amber-400 hover:text-amber-300 py-1 px-2.5 -ml-2 rounded-xl active:bg-slate-800 transition"
          >
            <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Voltar</span>
          </button>
          <span className="text-sm font-bold text-slate-100">
            Registrar recebimento
          </span>
          <div className="w-12" />
        </div>

        {/* Fechar Desktop */}
        <button
          onClick={onClose}
          className="hidden sm:block absolute top-5 right-5 text-slate-400 hover:text-slate-200 p-1.5 rounded-xl hover:bg-slate-800 transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="hidden sm:flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
            <Coins className="w-5 h-5 stroke-[2.5]" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-100">Registrar recebimento</h3>
            <p className="text-xs text-slate-400">
              Adicione dividendos, juros sobre capital próprio ou rendimentos de fundos imobiliários
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Seletor de Tipo de Provento em Pílulas */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Tipo de recebimento
            </label>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-950 rounded-2xl border border-slate-800/80">
              {tiposDisponiveis.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTipoProvento(t.id)}
                  className={`py-2 px-2 text-[11px] font-bold rounded-xl transition-all ${
                    tipoProvento === t.id
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Combobox de Ativos */}
          <AtivoCombobox
            ativos={listaAtivos}
            selectedTicker={ticker}
            onSelectAtivo={handleSelectAtivo}
            accentColor="amber"
          />

          {/* Datas: pagamento e data de corte */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div className="min-w-0">
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Data de Pagamento
              </label>
              <input
                type="date"
                value={dataPagamento}
                onChange={(e) => setDataPagamento(e.target.value)}
                className="w-full min-w-0 px-3.5 py-2.5 text-sm rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                required
              />
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Data de corte
              </label>
              <input
                type="date"
                value={dataCom}
                onChange={(e) => setDataCom(e.target.value)}
                className="w-full min-w-0 px-3.5 py-2.5 text-sm rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
              />
            </div>
          </div>

          {/* Valor por Cota e Quantidade de Cotas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div className="min-w-0">
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Valor por ação ou cota
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-3 text-xs text-slate-400 font-mono">R$</span>
                <input
                  type="number"
                  step="0.0001"
                  min="0"
                  placeholder="Ex: 0.4250"
                  value={valorPorCota}
                  onChange={(e) => {
                    setValorPorCota(e.target.value);
                    setValorTotalManual('');
                  }}
                  className="w-full min-w-0 pl-9 pr-3.5 py-2.5 text-sm rounded-xl bg-slate-950 border border-slate-800 text-slate-100 font-mono focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                />
              </div>
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Quantidade de ações ou cotas
              </label>
              <input
                type="number"
                step="any"
                min="0"
                placeholder="Ex: 100"
                value={quantidadeCotas}
                onChange={(e) => {
                  setQuantidadeCotas(e.target.value);
                  setValorTotalManual('');
                }}
                className="w-full min-w-0 px-3.5 py-2.5 text-sm rounded-xl bg-slate-950 border border-slate-800 text-slate-100 font-mono focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
              />
            </div>
          </div>

          {/* Observações */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Observações (Opcional)
            </label>
            <input
              type="text"
              placeholder="Ex: Rendimento referente a Outubro/2026"
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              className="w-full px-3.5 py-2 text-xs rounded-xl bg-slate-950 border border-slate-800 text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Total Preview */}
          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800/80 flex items-center justify-between">
            <div>
              <span className="text-xs text-slate-400 block">Total recebido</span>
              <span className="text-[11px] text-slate-500 font-mono">
                {qtdNum} unidades × R$ {cotaNum.toFixed(4)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-xl font-bold font-mono text-amber-400">
                {totalCalculado.toLocaleString('pt-BR', {
                  style: 'currency',
                  currency: 'BRL',
                })}
              </span>
            </div>
          </div>

          {/* Ações */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800/60">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-semibold rounded-xl text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando}
              className="px-6 py-2.5 text-xs font-bold rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-xl shadow-amber-500/20 transition"
            >
              {salvando ? 'Salvando...' : 'Salvar recebimento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
