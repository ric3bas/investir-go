import { useState, useEffect, useCallback } from 'react';
import { InvestirApi } from '../services/api';
import { STORAGE_KEYS, API_CONFIG } from '../config/appConfig';

export interface CotacaoDolar {
  cotacao: number;
  variacao: number;
  maxima: number;
  minima: number;
  dataHora: string;
  carregando: boolean;
  atualizar: () => Promise<void>;
}

export const useCotacaoDolar = (): CotacaoDolar => {
  // Inicializa do localStorage para que nunca exiba "—" na tela
  const getCacheInicial = () => {
    try {
      const salvo = localStorage.getItem(STORAGE_KEYS.DOLAR_CACHE);
      if (salvo) {
        const parsed = JSON.parse(salvo);
        if (parsed && typeof parsed.cotacao === 'number' && parsed.cotacao > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return { cotacao: 5.75, variacao: 0.20, maxima: 5.78, minima: 5.72, dataHora: '--:--' };
  };

  const inicial = getCacheInicial();
  const [cotacao, setCotacao] = useState<number>(inicial.cotacao);
  const [variacao, setVariacao] = useState<number>(inicial.variacao);
  const [maxima, setMaxima] = useState<number>(inicial.maxima);
  const [minima, setMinima] = useState<number>(inicial.minima);
  const [dataHora, setDataHora] = useState<string>(inicial.dataHora);
  const [carregando, setCarregando] = useState<boolean>(false);

  const salvarCache = (dados: { cotacao: number; variacao: number; maxima: number; minima: number; dataHora: string }) => {
    try {
      localStorage.setItem(STORAGE_KEYS.DOLAR_CACHE, JSON.stringify(dados));
    } catch {
      // ignore
    }
  };

  const buscarCotacao = useCallback(async (forcar = false) => {
    try {
      setCarregando(true);

      // 1. Tenta obter pelo backend próprio (/mercado/painel)
      try {
        const data = await InvestirApi.getPainelMercado(forcar);
        if (data && data.dolar && data.dolar.valor > 0) {
          const c = data.dolar.valor;
          const v = data.dolar.variacaoPercentual;
          const mx = data.dolar.maxima;
          const mn = data.dolar.minima;
          const dh = new Date(data.dolar.atualizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
          setCotacao(c);
          setVariacao(v);
          setMaxima(mx);
          setMinima(mn);
          setDataHora(dh);
          salvarCache({ cotacao: c, variacao: v, maxima: mx, minima: mn, dataHora: dh });
          return;
        }
      } catch {
        // Falha no backend; continua para fallback direto via navegador
      }

      // 2. Fallback direto pelo navegador (evita bloqueios de IP de nuvem/servidor)
      const res = await fetch(`${API_CONFIG.AWESOME_API_URL}/last/USD-BRL`);
      if (res.ok) {
        const json = await res.json();
        const usd = json.USDBRL;
        if (usd && Number(usd.bid) > 0) {
          const c = Number(usd.bid);
          const v = Number(usd.pctChange) || 0;
          const mx = Number(usd.high) || c;
          const mn = Number(usd.low) || c;
          const dh = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
          setCotacao(c);
          setVariacao(v);
          setMaxima(mx);
          setMinima(mn);
          setDataHora(dh);
          salvarCache({ cotacao: c, variacao: v, maxima: mx, minima: mn, dataHora: dh });
          return;
        }
      }
    } catch {
      // Preserva o último valor sem sobrescrever
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void buscarCotacao(false);
    const interval = setInterval(() => void buscarCotacao(false), 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [buscarCotacao]);

  return {
    cotacao,
    variacao,
    maxima,
    minima,
    dataHora,
    carregando,
    atualizar: () => buscarCotacao(true),
  };
};
