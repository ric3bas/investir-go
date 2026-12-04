export interface AcaoRecomendada {
  ticker: string;
  nome: string;
  peso?: number;
  setor?: string;
  observacao?: string;
}

export interface CarteiraRecomendada {
  id: 'itau' | 'genial' | 'xp';
  corretora: string;
  carteira: string;
  mes: string;
  publicadaEm: string;
  fonte: string;
  completa: boolean;
  acoes: AcaoRecomendada[];
}

// Retrato verificado das páginas públicas oficiais em 03/12/2026.
// A XP publica a composição integral apenas para clientes; os três papéis abaixo
// são explicitamente confirmados no texto público da carteira de dezembro.
export const carteirasRecomendadas: CarteiraRecomendada[] = [
  {
    id: 'itau', corretora: 'Itaú', carteira: 'Top 5', mes: 'Dezembro 2026', publicadaEm: 'Dezembro de 2026', completa: true,
    fonte: 'https://www.itau.com.br/investimentos/carteiras-recomendadas/carteira-top-5-dezembro-2026/',
    acoes: [
      { ticker: 'EMBJ3', nome: 'Embraer', setor: 'Bens de capital', peso: 20 },
      { ticker: 'XPBR31', nome: 'XP Inc.', setor: 'Serviços financeiros', peso: 20 },
      { ticker: 'RDOR3', nome: "Rede D'Or", setor: 'Saúde', peso: 20 },
      { ticker: 'SBSP3', nome: 'Sabesp', setor: 'Saneamento', peso: 20 },
      { ticker: 'PRIO3', nome: 'Prio', setor: 'Petróleo', peso: 20 },
    ],
  },
  {
    id: 'genial', corretora: 'Genial', carteira: 'Top Ações', mes: 'Dezembro 2026', publicadaEm: '01/12/2026', completa: true,
    fonte: 'https://analisa.genialinvestimentos.com.br/carteiras-recomendadas/top-acoes-genial/Carteira-Top-Acoes--Dezembro-2026-Menos-dolar-mais-domestico/',
    acoes: [
      { ticker: 'ITUB4', nome: 'Itaú', setor: 'Financeiro', peso: 12 },
      { ticker: 'BPAC11', nome: 'BTG Pactual', setor: 'Financeiro', peso: 9 },
      { ticker: 'BBDC3', nome: 'Bradesco', setor: 'Financeiro', peso: 9 },
      { ticker: 'SBSP3', nome: 'Sabesp', setor: 'Elétricas e saneamento', peso: 7 },
      { ticker: 'CSMG3', nome: 'Copasa', setor: 'Elétricas e saneamento', peso: 6 },
      { ticker: 'ISAE4', nome: 'Isa Energia', setor: 'Elétricas e saneamento', peso: 6 },
      { ticker: 'ALUP11', nome: 'Alupar', setor: 'Elétricas e saneamento', peso: 6 },
      { ticker: 'MBRF3', nome: 'MBRF', setor: 'Commodities', peso: 7 },
      { ticker: 'PRIO3', nome: 'Prio', setor: 'Commodities', peso: 6 },
      { ticker: 'GGBR4', nome: 'Gerdau', setor: 'Commodities', peso: 6 },
      { ticker: 'SUZB3', nome: 'Suzano', setor: 'Commodities', peso: 5 },
      { ticker: 'SMFT3', nome: 'Smart Fit', setor: 'Varejo', peso: 7 },
      { ticker: 'RADL3', nome: 'Raia Drogasil', setor: 'Varejo', peso: 6 },
      { ticker: 'EMBJ3', nome: 'Embraer', setor: 'Bens industriais', peso: 8 },
    ],
  },
  {
    id: 'xp', corretora: 'XP Investimentos', carteira: 'Top Ações XP', mes: 'Dezembro 2026', publicadaEm: '01/12/2026', completa: false,
    fonte: 'https://conteudos.xpi.com.br/acoes/carteiras/top-acoes-xp-dezembro-2026/',
    acoes: [
      { ticker: 'MOTV3', nome: 'Motiva', observacao: 'Incluída em dezembro' },
      { ticker: 'ENEV3', nome: 'Eneva', observacao: 'Incluída em dezembro' },
      { ticker: 'PETR4', nome: 'Petrobras', observacao: 'Peso reduzido em dezembro' },
    ],
  },
];
