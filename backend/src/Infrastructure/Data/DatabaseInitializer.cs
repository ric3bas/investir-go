using Dapper;

namespace InvestirGo.API.Infrastructure.Data;

public static class DatabaseInitializer
{
    public static void Initialize(DbConnectionFactory connectionFactory)
    {
        using var connection = connectionFactory.CreateConnection();
        connection.Open();

        const string sql = """
            CREATE SCHEMA IF NOT EXISTS inv;

            -- Move tabelas legadas do schema auth para inv se existirem
            DO $$
            BEGIN
                IF TO_REGCLASS('auth.rate_limit_attempts') IS NOT NULL AND TO_REGCLASS('inv.rate_limit_attempts') IS NULL THEN
                    ALTER TABLE auth.rate_limit_attempts SET SCHEMA inv;
                END IF;
                IF TO_REGCLASS('auth.users') IS NOT NULL AND TO_REGCLASS('inv.users') IS NULL THEN
                    ALTER TABLE auth.users SET SCHEMA inv;
                END IF;
                IF TO_REGCLASS('auth.user_sessions') IS NOT NULL AND TO_REGCLASS('inv.user_sessions') IS NULL THEN
                    ALTER TABLE auth.user_sessions SET SCHEMA inv;
                END IF;
                IF TO_REGCLASS('auth.user_tokens') IS NOT NULL AND TO_REGCLASS('inv.user_tokens') IS NULL THEN
                    ALTER TABLE auth.user_tokens SET SCHEMA inv;
                END IF;
                IF TO_REGCLASS('auth.mfa_recovery_codes') IS NOT NULL AND TO_REGCLASS('inv.mfa_recovery_codes') IS NULL THEN
                    ALTER TABLE auth.mfa_recovery_codes SET SCHEMA inv;
                END IF;
                IF TO_REGCLASS('auth.audit_logs') IS NOT NULL AND TO_REGCLASS('inv.audit_logs') IS NULL THEN
                    ALTER TABLE auth.audit_logs SET SCHEMA inv;
                END IF;
            END $$;

            -- 1. Usuários e Autenticação
            CREATE TABLE IF NOT EXISTS inv.users (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                nome VARCHAR(120) NOT NULL,
                email VARCHAR(255) NOT NULL,
                email_normalized VARCHAR(255) NOT NULL UNIQUE,
                password_hash VARCHAR(255) NOT NULL,
                role VARCHAR(50) NOT NULL DEFAULT 'User' CHECK (role IN ('User', 'Admin')),
                is_active BOOLEAN NOT NULL DEFAULT TRUE,
                email_verified BOOLEAN NOT NULL DEFAULT FALSE,
                token_version INT NOT NULL DEFAULT 1,
                totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
                totp_secret_encrypted TEXT NULL,
                last_totp_step BIGINT NULL,
                created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_users_email_normalized ON inv.users(email_normalized);
            CREATE INDEX IF NOT EXISTS idx_users_role ON inv.users(role);

            -- 2. Rate Limit
            CREATE TABLE IF NOT EXISTS inv.rate_limit_attempts (
                id BIGSERIAL PRIMARY KEY,
                rate_key VARCHAR(300) NOT NULL,
                occurred_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_rate_limit_attempts_key_time ON inv.rate_limit_attempts(rate_key, occurred_at);

            -- 3. Sessões
            CREATE TABLE IF NOT EXISTS inv.user_sessions (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                user_id UUID NOT NULL REFERENCES inv.users(id) ON DELETE CASCADE,
                session_family_id UUID NOT NULL,
                refresh_token_hash VARCHAR(64) NOT NULL UNIQUE,
                previous_token_hash VARCHAR(64) NULL,
                previous_token_rotated_at TIMESTAMP WITH TIME ZONE NULL,
                user_agent TEXT NULL,
                ip_address VARCHAR(45) NULL,
                is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
                revoked_reason VARCHAR(100) NULL,
                expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
                idle_expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
                created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                last_active_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON inv.user_sessions(user_id);
            CREATE INDEX IF NOT EXISTS idx_user_sessions_family ON inv.user_sessions(session_family_id);
            CREATE INDEX IF NOT EXISTS idx_user_sessions_token_hash ON inv.user_sessions(refresh_token_hash);
            CREATE INDEX IF NOT EXISTS idx_user_sessions_prev_token_hash ON inv.user_sessions(previous_token_hash);

            -- 4. Tokens
            CREATE TABLE IF NOT EXISTS inv.user_tokens (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                user_id UUID NOT NULL REFERENCES inv.users(id) ON DELETE CASCADE,
                token_type VARCHAR(50) NOT NULL CHECK (token_type IN ('EMAIL_VERIFICATION', 'PASSWORD_RESET', 'MFA_CHALLENGE')),
                token_hash VARCHAR(64) NOT NULL UNIQUE,
                expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
                consumed_at TIMESTAMP WITH TIME ZONE NULL,
                created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_user_tokens_lookup ON inv.user_tokens(token_type, token_hash);
            CREATE INDEX IF NOT EXISTS idx_user_tokens_user_id ON inv.user_tokens(user_id);

            -- 5. Códigos MFA
            CREATE TABLE IF NOT EXISTS inv.mfa_recovery_codes (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                user_id UUID NOT NULL REFERENCES inv.users(id) ON DELETE CASCADE,
                code_hash VARCHAR(64) NOT NULL,
                is_used BOOLEAN NOT NULL DEFAULT FALSE,
                used_at TIMESTAMP WITH TIME ZONE NULL,
                created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_recovery_codes_user ON inv.mfa_recovery_codes(user_id, code_hash);

            -- 6. Auditoria
            CREATE TABLE IF NOT EXISTS inv.audit_logs (
                id BIGSERIAL PRIMARY KEY,
                user_id UUID NULL REFERENCES inv.users(id) ON DELETE SET NULL,
                action VARCHAR(100) NOT NULL,
                status VARCHAR(20) NOT NULL CHECK (status IN ('SUCCESS', 'FAILED', 'SUSPICIOUS')),
                ip_address VARCHAR(45) NULL,
                user_agent TEXT NULL,
                details TEXT NULL,
                created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_audit_logs_user_action ON inv.audit_logs(user_id, action);
            CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON inv.audit_logs(created_at);

            -- 7. Ativos
            CREATE TABLE IF NOT EXISTS inv.ativos (
                id SERIAL PRIMARY KEY,
                ticker VARCHAR(12) NOT NULL UNIQUE,
                nome VARCHAR(120) NOT NULL,
                tipo VARCHAR(20) NOT NULL,
                setor VARCHAR(80),
                preco_atual NUMERIC(15, 4) NOT NULL DEFAULT 0.00,
                variacao_dia NUMERIC(8, 4) DEFAULT 0.00,
                dividend_yield NUMERIC(8, 4) DEFAULT 0.00,
                data_atualizacao TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_ativos_ticker ON inv.ativos(ticker);

            -- 8. Operações
            CREATE TABLE IF NOT EXISTS inv.operacoes (
                id SERIAL PRIMARY KEY,
                ativo_id INT NOT NULL REFERENCES inv.ativos(id) ON DELETE RESTRICT,
                user_id UUID NOT NULL REFERENCES inv.users(id) ON DELETE CASCADE,
                tipo_operacao VARCHAR(10) NOT NULL CHECK (tipo_operacao IN ('COMPRA', 'VENDA')),
                data_operacao DATE NOT NULL,
                quantidade NUMERIC(15, 4) NOT NULL CHECK (quantidade > 0),
                preco_unitario NUMERIC(15, 4) NOT NULL CHECK (preco_unitario > 0),
                valor_total NUMERIC(15, 4) NOT NULL,
                taxas NUMERIC(15, 4) DEFAULT 0.00,
                observacoes TEXT,
                created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_operacoes_ativo_data ON inv.operacoes(ativo_id, data_operacao);
            CREATE INDEX IF NOT EXISTS idx_operacoes_user_id ON inv.operacoes(user_id);

            -- 9. Proventos
            CREATE TABLE IF NOT EXISTS inv.proventos (
                id SERIAL PRIMARY KEY,
                ativo_id INT NOT NULL REFERENCES inv.ativos(id) ON DELETE RESTRICT,
                user_id UUID NOT NULL REFERENCES inv.users(id) ON DELETE CASCADE,
                tipo_provento VARCHAR(30) NOT NULL CHECK (tipo_provento IN ('Dividendo', 'JCP', 'Rendimento', 'Amortizacao')),
                data_com DATE,
                data_pagamento DATE NOT NULL,
                valor_por_cota NUMERIC(15, 6) NOT NULL DEFAULT 0.00,
                quantidade_cotas NUMERIC(15, 4) NOT NULL DEFAULT 0,
                valor_total NUMERIC(15, 4) NOT NULL CHECK (valor_total >= 0),
                observacoes TEXT,
                created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_proventos_ativo_data ON inv.proventos(ativo_id, data_pagamento);
            CREATE INDEX IF NOT EXISTS idx_proventos_user_id ON inv.proventos(user_id);

            -- 10. Pagamentos de DARF por competência
            CREATE TABLE IF NOT EXISTS inv.darf_pagamentos (
                id BIGSERIAL PRIMARY KEY,
                user_id UUID NOT NULL REFERENCES inv.users(id) ON DELETE CASCADE,
                ano INT NOT NULL CHECK (ano BETWEEN 2000 AND 2100),
                mes SMALLINT NOT NULL CHECK (mes BETWEEN 1 AND 12),
                data_pagamento DATE NOT NULL,
                created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE (user_id, ano, mes)
            );
            CREATE INDEX IF NOT EXISTS idx_darf_pagamentos_user_ano
                ON inv.darf_pagamentos(user_id, ano);

            -- 11. Histórico de Cotações para Gráficos
            CREATE TABLE IF NOT EXISTS inv.ativo_historico_cotacoes (
                id BIGSERIAL PRIMARY KEY,
                ativo_id INT NOT NULL REFERENCES inv.ativos(id) ON DELETE CASCADE,
                ticker VARCHAR(12) NOT NULL,
                data_hora TIMESTAMP WITH TIME ZONE NOT NULL,
                preco NUMERIC(15, 4) NOT NULL,
                variacao NUMERIC(8, 4) DEFAULT 0.00,
                abertura NUMERIC(15, 4) NULL,
                minima NUMERIC(15, 4) NULL,
                maxima NUMERIC(15, 4) NULL,
                volume NUMERIC(20, 2) NULL,
                tipo_ponto VARCHAR(10) NOT NULL DEFAULT 'INTRADAY',
                created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_ativo_historico_lookup ON inv.ativo_historico_cotacoes(ticker, tipo_ponto, data_hora ASC);
            CREATE INDEX IF NOT EXISTS idx_ativo_historico_ativo ON inv.ativo_historico_cotacoes(ativo_id, data_hora ASC);
            CREATE UNIQUE INDEX IF NOT EXISTS idx_ativo_historico_unique ON inv.ativo_historico_cotacoes(ticker, tipo_ponto, data_hora);

            DROP SCHEMA IF EXISTS auth CASCADE;
        """;

        connection.Execute(sql);
    }
}
