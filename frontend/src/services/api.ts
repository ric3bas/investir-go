import { authClient } from './authService';
import {
  Ativo,
  Operacao,
  Provento,
  PosicaoCarteira,
  ResumoCarteira,
  HistoricoAtivo,
  PerformanceAtivo,
  PeriodoHistorico,
  PeriodoPerformance,
  NoticiaAtivo,
  ApuracaoFiscal,
  DarfEncargos,
  DarfPagamento,
  AtualizacaoCotacoes,
  MercadoPainel,
  ImportacaoB3Previa,
  ImportacaoB3Resultado
} from '../types';
import { NOTICIAS_MERCADO } from '../utils/marketData';
import type { BazinAnalysis } from '../domain/bazin/types';

export interface EmpresaPesquisaFundamentalista {
  ticker: string;
  nome: string;
  nomeLongo?: string | null;
  setor?: string | null;
  subsetor?: string | null;
  logoUrl?: string | null;
  preco?: number | null;
  variacaoPercentual?: number | null;
  consultadoEm: string;
}

type PerformanceApiItem = Omit<PerformanceAtivo, 'ativo'>;
interface PerformanceApiResponse {
  periodo: PeriodoPerformance;
  top7Altas: PerformanceApiItem[];
  top7Baixas: PerformanceApiItem[];
  destaqueAlta: PerformanceApiItem | null;
  destaqueBaixa: PerformanceApiItem | null;
}

export const InvestirApi = {
  // ----------------- CARTEIRA (PROTEGIDA) -----------------
  getResumo: async (): Promise<ResumoCarteira> => {
    const { data } = await authClient.get('/carteira/resumo');
    return data;
  },

  getPosicoes: async (): Promise<PosicaoCarteira[]> => {
    const { data } = await authClient.get('/carteira/posicoes');
    return data;
  },

  getApuracaoFiscal: async (ano: number): Promise<ApuracaoFiscal> => {
    const { data } = await authClient.get('/fiscal/apuracao', { params: { ano } });
    return data;
  },

  getDarfEncargos: async (
    valorPrincipal: number,
    vencimento: string,
    dataPagamento?: string
  ): Promise<DarfEncargos> => {
    const { data } = await authClient.get('/fiscal/darf-encargos', {
      params: { valorPrincipal, vencimento, dataPagamento },
    });
    return data;
  },

  registrarPagamentoDarf: async (ano: number, mes: number): Promise<DarfPagamento> => {
    const { data } = await authClient.put(`/fiscal/darf-pagamentos/${ano}/${mes}`);
    return data;
  },

  removerPagamentoDarf: async (ano: number, mes: number): Promise<void> => {
    await authClient.delete(`/fiscal/darf-pagamentos/${ano}/${mes}`);
  },

  getPainelMercado: async (forcar = false): Promise<MercadoPainel> => {
    const { data } = await authClient.get('/mercado/painel', {
      params: { forcar },
      timeout: 20_000,
    });
    return data;
  },

  pesquisarEmpresasFundamentalistas: async (busca: string): Promise<EmpresaPesquisaFundamentalista[]> => {
    const { data } = await authClient.get('/analise-fundamentalista/empresas', {
      params: { busca },
      timeout: 15_000,
    });
    return Array.isArray(data) ? data : [];
  },

  analisarEmpresa: async (ticker: string): Promise<BazinAnalysis> => {
    const { data } = await authClient.get<BazinAnalysis>(`/analise-fundamentalista/${encodeURIComponent(ticker)}`, {
      timeout: 45_000,
    });
    return data;
  },

  // ----------------- OPERAÇÕES (PROTEGIDA) -----------------
  getOperacoes: async (ticker?: string, tipo?: string): Promise<Operacao[]> => {
    const { data } = await authClient.get('/operacoes', { params: { ticker, tipo } });
    return data;
  },

  criarOperacao: async (operacao: {
    ticker?: string;
    ativoId?: number;
    tipoOperacao: 'COMPRA' | 'VENDA';
    dataOperacao: string;
    quantidade: number;
    precoUnitario: number;
    taxas?: number;
    observacoes?: string;
  }): Promise<Operacao> => {
    const { data } = await authClient.post('/operacoes', operacao);
    return data;
  },

  excluirOperacao: async (id: number): Promise<void> => {
    await authClient.delete(`/operacoes/${id}`);
  },

  gerarPreviaImportacaoB3: async (arquivo: File): Promise<ImportacaoB3Previa> => {
    const formData = new FormData();
    formData.append('arquivo', arquivo);
    const { data } = await authClient.post('/carteira/importacao-b3/previa', formData, {
      timeout: 60_000,
    });
    return data;
  },

  confirmarImportacaoB3: async (arquivo: File): Promise<ImportacaoB3Resultado> => {
    const formData = new FormData();
    formData.append('arquivo', arquivo);
    const { data } = await authClient.post('/carteira/importacao-b3/confirmar', formData, {
      timeout: 120_000,
    });
    return data;
  },

  // ----------------- PROVENTOS (PROTEGIDA) -----------------
  getProventos: async (ticker?: string, ano?: number): Promise<Provento[]> => {
    const { data } = await authClient.get('/proventos', { params: { ticker, ano } });
    return data;
  },

  criarProvento: async (provento: {
    ticker?: string;
    ativoId?: number;
    tipoProvento: string;
    dataCom?: string;
    dataPagamento: string;
    valorPorCota: number;
    quantidadeCotas: number;
    valorTotal: number;
    observacoes?: string;
  }): Promise<Provento> => {
    const { data } = await authClient.post('/proventos', provento);
    return data;
  },

  excluirProvento: async (id: number): Promise<void> => {
    await authClient.delete(`/proventos/${id}`);
  },

  // ----------------- ATIVOS (TOP 30 E CATÁLOGO) -----------------
  getAtivos: async (): Promise<Ativo[]> => {
    const { data } = await authClient.get('/ativos');
    return Array.isArray(data) ? data : [];
  },

  pesquisarAtivos: async (busca: string): Promise<Ativo[]> => {
    const { data } = await authClient.get('/ativos/pesquisar', {
      params: { busca },
      timeout: 20_000,
    });
    return Array.isArray(data) ? data : [];
  },

  atualizarCotacoes: async (tickers?: string[]): Promise<AtualizacaoCotacoes> => {
    const payload = tickers && tickers.length > 0 ? { tickers } : undefined;
    const { data } = await authClient.post('/ativos/atualizar-cotacoes', payload, { timeout: 60_000 });
    return data;
  },

  criarAtivo: async (ativo: {
    ticker: string;
    nome: string;
    tipo: string;
    setor?: string;
    precoAtual: number;
    variacaoDia?: number;
    dividendYield?: number;
  }): Promise<Ativo> => {
    const { data } = await authClient.post('/ativos', ativo);
    return data;
  },

  atualizarClasseFiscal: async (ativoId: number, classeFiscal: string): Promise<void> => {
    await authClient.put(`/ativos/${ativoId}/classe-fiscal`, { classeFiscal });
  },

  // ----------------- HISTÓRICO & PERFORMANCE (ATÉ 5 ANOS) -----------------
  getHistoricoAtivo: async (ticker: string, periodo: PeriodoHistorico): Promise<HistoricoAtivo> => {
    const { data } = await authClient.get(`/ativos/${ticker}/historico`, { params: { periodo } });
    return data;
  },

  getPerformanceRanking: async (periodo: PeriodoPerformance, filtroTipo: 'TODOS' | 'Acao' | 'FII' = 'TODOS'): Promise<PerformanceApiResponse> => {
    const { data } = await authClient.get('/ativos/performance', { params: { periodo, filtroTipo } });
    return data;
  },

  // ----------------- NOTÍCIAS & MERCADO -----------------
  getNoticias: async (): Promise<NoticiaAtivo[]> => {
    try {
      const { data } = await authClient.get('/noticias');
      return data;
    } catch {
      return NOTICIAS_MERCADO;
    }
  },
};
