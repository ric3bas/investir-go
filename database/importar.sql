-- ============================================================================
-- InvestirGo - Importação idempotente das operações da planilha
-- ============================================================================

-- 1. Garante que o usuário exista em inv.users para vincular as operações
INSERT INTO inv.users (
    id,
    nome,
    email,
    email_normalized,
    password_hash,
    role,
    is_active,
    email_verified
)
VALUES (
    '22222222-2222-2222-2222-222222222222',
    'Investidor',
    'ric3bas@gmail.com',
    'ric3bas@gmail.com',
    '$argon2id$v=19$m=65536,t=3,p=4$dGVzdGVzYWx0MTIzNDU2$k170sR2/tC3V3pGgZ0jMpw',
    'User',
    TRUE,
    TRUE
)
ON CONFLICT (email_normalized) DO NOTHING;

-- 2. Insere as operações da planilha vinculadas ao usuário ric3bas@gmail.com
INSERT INTO inv.operacoes (
    ativo_id,
    user_id,
    tipo_operacao,
    data_operacao,
    quantidade,
    preco_unitario,
    valor_total,
    taxas,
    observacoes
)
SELECT
    a.id AS ativo_id,
    u.id AS user_id,
    op.tipo_operacao,
    op.data_operacao::DATE,
    op.quantidade,
    op.preco_unitario,
    (op.quantidade * op.preco_unitario) AS valor_total,
    0.00 AS taxas,
    'Importação da planilha de operações' AS observacoes
FROM (VALUES
    ('BBAS3', 'COMPRA', '2026-10-26', 1500, 17.94),
    ('TAEE4', 'COMPRA', '2026-10-26', 1000, 14.08),
    ('ITSA4', 'COMPRA', '2026-10-26', 1000, 13.19),
    ('BBDC4', 'COMPRA', '2026-10-26',  700, 15.55),
    ('BBAS3', 'COMPRA', '2026-10-28',  400, 16.96),
    ('TAEE4', 'COMPRA', '2026-10-28',  400, 13.30),
    ('ITSA4', 'COMPRA', '2026-10-28',  400, 12.91),
    ('SANB4', 'COMPRA', '2026-10-28',  400, 12.52),
    ('POMO4', 'COMPRA', '2026-10-28', 1300,  3.82),
    ('BBDC3', 'COMPRA', '2026-10-28',  400, 13.62),
    ('BBDC4', 'COMPRA', '2026-10-30',  100, 14.04),
    ('SANB4', 'COMPRA', '2026-10-30',  200, 12.07),
    ('ITSA4', 'COMPRA', '2026-10-30',  200, 12.50),
    ('BBDC4', 'COMPRA', '2026-11-03',  300, 13.54),
    ('BBAS3', 'COMPRA', '2026-11-03',  300, 16.12),
    ('BBAS3', 'COMPRA', '2026-11-12', 1000, 15.54),
    ('BBAS3', 'COMPRA', '2026-11-13',  800, 15.14),
    ('BBAS3', 'COMPRA', '2026-11-17',  700, 14.82)
) AS op(ticker, tipo_operacao, data_operacao, quantidade, preco_unitario)
JOIN inv.ativos a ON UPPER(a.ticker) = UPPER(op.ticker)
CROSS JOIN (
    SELECT id FROM inv.users 
    WHERE email_normalized = LOWER('ric3bas@gmail.com')
    LIMIT 1
) u
WHERE NOT EXISTS (
    SELECT 1
    FROM inv.operacoes o
    WHERE o.user_id = u.id
      AND o.ativo_id = a.id
      AND o.tipo_operacao = op.tipo_operacao
      AND o.data_operacao = op.data_operacao::DATE
      AND o.quantidade = op.quantidade
      AND o.preco_unitario = op.preco_unitario
);

-- 3. Retorna as operações existentes no banco para confirmação imediata
SELECT o.id, o.data_operacao, a.ticker, o.quantidade, o.preco_unitario, o.valor_total, o.tipo_operacao
FROM inv.operacoes o
JOIN inv.ativos a ON a.id = o.ativo_id
JOIN inv.users u ON u.id = o.user_id
WHERE u.email_normalized = LOWER('ric3bas@gmail.com')
ORDER BY o.data_operacao, o.id;
