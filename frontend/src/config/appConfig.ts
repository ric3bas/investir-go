/**
 * InvestirGo - Configurações Centralizadas da Aplicação (Frontend)
 * Todas as URLs, chaves de armazenamento (localStorage/sessionStorage)
 * e variáveis de ambiente são concentradas neste módulo.
 */

// Chaves de armazenamento persistente (LocalStorage / SessionStorage)
export const STORAGE_KEYS = {
  DOLAR_CACHE: (import.meta as any).env?.VITE_STORAGE_DOLAR_KEY || 'investirgo_cotacao_dolar_cache',
  FAVORITOS: (import.meta as any).env?.VITE_STORAGE_FAVORITOS_KEY || 'investirgo_favoritos',
  THEME: (import.meta as any).env?.VITE_STORAGE_THEME_KEY || 'investirgo_theme',
  PRIVACY: (import.meta as any).env?.VITE_STORAGE_PRIVACY_KEY || 'investirgo_esconder_valores',
  REMEMBER_ME: (import.meta as any).env?.VITE_STORAGE_REMEMBER_ME_KEY || 'investir_remember_me',
  USER_EMAIL: (import.meta as any).env?.VITE_STORAGE_USER_EMAIL_KEY || 'investir_user_email',
} as const;

// Configurações de API e Endpoints Externos
export const API_CONFIG = {
  BASE_URL: (import.meta as any).env?.VITE_API_URL || '/api',
  AWESOME_API_URL: (import.meta as any).env?.VITE_AWESOME_API_URL || 'https://economia.awesomeapi.com.br',
  BRAPI_BASE_URL: (import.meta as any).env?.VITE_BRAPI_BASE_URL || 'https://brapi.dev/api',
  DEFAULT_TIMEOUT: 10_000,
  MARKET_TIMEOUT: 20_000,
} as const;
