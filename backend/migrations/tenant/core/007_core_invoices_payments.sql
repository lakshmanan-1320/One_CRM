-- TENANT CORE MIGRATION: 007
-- Domain: Invoices, Payments & Payment Transactions
-- Tables: invoices, payments, payment_transactions
-- Context: Every dedicated tenant database

-- 1. invoices
CREATE TABLE IF NOT EXISTS invoices (
    invoice_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id        UUID REFERENCES deals(deal_id) ON DELETE SET NULL,
    account_id     UUID REFERENCES accounts(account_id) ON DELETE SET NULL,
    invoice_number VARCHAR(100) NOT NULL UNIQUE,
    amount         NUMERIC(18,2) NOT NULL DEFAULT 0,
    tax            NUMERIC(18,2) NOT NULL DEFAULT 0,
    total          NUMERIC(18,2) NOT NULL DEFAULT 0,
    status         VARCHAR(40) NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'sent', 'paid', 'partially_paid', 'overdue', 'void')),
    issued_at      TIMESTAMPTZ,
    due_at         TIMESTAMPTZ,
    paid_at        TIMESTAMPTZ,
    pdf_object_key TEXT,
    metadata       JSONB NOT NULL DEFAULT '{}',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices (status);

DROP TRIGGER IF EXISTS trg_invoices_updated_at ON invoices;
CREATE TRIGGER trg_invoices_updated_at
    BEFORE UPDATE ON invoices
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. payments
CREATE TABLE IF NOT EXISTS payments (
    payment_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id     UUID REFERENCES invoices(invoice_id) ON DELETE SET NULL,
    gateway        VARCHAR(80),
    transaction_id VARCHAR(240) UNIQUE,
    amount         NUMERIC(18,2) NOT NULL DEFAULT 0,
    status         VARCHAR(50) NOT NULL DEFAULT 'pending',
    paid_at        TIMESTAMPTZ,
    metadata       JSONB NOT NULL DEFAULT '{}',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments (invoice_id);

-- 3. payment_transactions
CREATE TABLE IF NOT EXISTS payment_transactions (
    transaction_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id        UUID NOT NULL REFERENCES payments(payment_id) ON DELETE CASCADE,
    transaction_type  VARCHAR(50) NOT NULL,
    gateway_reference VARCHAR(240),
    amount            NUMERIC(18,2) NOT NULL DEFAULT 0,
    status            VARCHAR(50) NOT NULL,
    metadata          JSONB NOT NULL DEFAULT '{}',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_payment ON payment_transactions (payment_id);

INSERT INTO schema_migrations (migration_name) VALUES ('007_core_invoices_payments')
    ON CONFLICT (migration_name) DO NOTHING;
