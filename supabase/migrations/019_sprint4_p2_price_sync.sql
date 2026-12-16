-- =====================================================
-- BITE N BYTE WEB APP
-- SPRINT 4 - P2 PRICE AND AVAILABILITY SYNC FOUNDATION
-- =====================================================
-- IMPORTANT
-- - Do not run automatically. Apply manually in the Supabase SQL Editor.
-- - Safe to re-run where possible.
-- - Depends on migrations 001-012.
-- - P2 owns this migration. P3 migrations 013-018 precede this P2 migration 019.
-- - Does not modify P3 notification tables or Sprint 1-3 catalog data.
-- - Does not implement a scheduler, provider, or scraping logic.

BEGIN;

-- =====================================================
-- 1. PRICE SYNC JOBS
-- One row per scheduled or manual sync run. job_key supports
-- idempotent scheduling without duplicate runs for the same period.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.catalog_price_sync_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_key TEXT,
    job_type TEXT NOT NULL
        CHECK (job_type IN ('scheduled', 'manual')),
    provider_code TEXT,
    status TEXT NOT NULL DEFAULT 'running'
        CHECK (status IN ('running', 'succeeded', 'partial', 'failed')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,
    items_total INTEGER NOT NULL DEFAULT 0
        CHECK (items_total >= 0),
    items_succeeded INTEGER NOT NULL DEFAULT 0
        CHECK (items_succeeded >= 0),
    items_failed INTEGER NOT NULL DEFAULT 0
        CHECK (items_failed >= 0),
    error_summary TEXT,
    triggered_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT catalog_price_sync_jobs_job_key_unique
        UNIQUE (job_key),
    CONSTRAINT catalog_price_sync_jobs_finish_check
        CHECK (
            (status = 'running' AND finished_at IS NULL)
            OR (status <> 'running' AND finished_at IS NOT NULL)
        ),
    CONSTRAINT catalog_price_sync_jobs_counts_check
        CHECK (items_succeeded + items_failed <= items_total)
);

CREATE INDEX IF NOT EXISTS idx_catalog_price_sync_jobs_status_started
    ON public.catalog_price_sync_jobs (status, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_catalog_price_sync_jobs_type_started
    ON public.catalog_price_sync_jobs (job_type, started_at DESC);

COMMENT ON TABLE public.catalog_price_sync_jobs IS
    'P2 scheduled/manual price sync runs. job_key prevents duplicate scheduled runs for the same period.';

COMMENT ON COLUMN public.catalog_price_sync_jobs.job_key IS
    'Optional deterministic run key, for example scheduled:2026-12-14T03:00:00.000Z.';

COMMENT ON COLUMN public.catalog_price_sync_jobs.triggered_by IS
    'Admin user ID for manual runs. NULL for scheduled or system runs.';

-- =====================================================
-- 2. OFFER SYNC STATE
-- Freshness and failure tracking per offer + platform.
-- Last successful price/availability timestamps remain available
-- when a later attempt fails.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.catalog_offer_sync_state (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    offer_id UUID NOT NULL
        REFERENCES public.platform_offers(id) ON DELETE CASCADE,
    platform_id BIGINT NOT NULL
        REFERENCES public.platforms(id) ON DELETE RESTRICT,
    last_attempt_at TIMESTAMPTZ,
    last_success_at TIMESTAMPTZ,
    last_price_updated_at TIMESTAMPTZ,
    last_availability_updated_at TIMESTAMPTZ,
    consecutive_failures INTEGER NOT NULL DEFAULT 0
        CHECK (consecutive_failures >= 0),
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT catalog_offer_sync_state_offer_platform_unique
        UNIQUE (offer_id, platform_id),
    CONSTRAINT catalog_offer_sync_state_attempt_check
        CHECK (
            last_success_at IS NULL
            OR (
                last_attempt_at IS NOT NULL
                AND last_success_at <= last_attempt_at
            )
        )
);

CREATE INDEX IF NOT EXISTS idx_catalog_offer_sync_state_price_freshness
    ON public.catalog_offer_sync_state (last_price_updated_at);

CREATE INDEX IF NOT EXISTS idx_catalog_offer_sync_state_availability_freshness
    ON public.catalog_offer_sync_state (last_availability_updated_at);

CREATE INDEX IF NOT EXISTS idx_catalog_offer_sync_state_failures
    ON public.catalog_offer_sync_state (consecutive_failures)
    WHERE consecutive_failures > 0;

COMMENT ON TABLE public.catalog_offer_sync_state IS
    'P2 freshness state per platform offer. Failed attempts do not clear the last successful price or availability timestamp.';

-- =====================================================
-- 3. STALE ALERT LIFECYCLE
-- One open alert per offer + platform. event_key is the
-- idempotency key consumed by P3 notification storage.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.catalog_stale_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    offer_id UUID NOT NULL
        REFERENCES public.platform_offers(id) ON DELETE CASCADE,
    platform_id BIGINT NOT NULL
        REFERENCES public.platforms(id) ON DELETE RESTRICT,
    event_key TEXT NOT NULL
        CHECK (length(btrim(event_key)) > 0),
    stale_basis TEXT NOT NULL
        CHECK (stale_basis IN ('price', 'availability', 'both')),
    last_price_updated_at TIMESTAMPTZ,
    last_availability_updated_at TIMESTAMPTZ,
    hours_stale NUMERIC(10,2) NOT NULL
        CHECK (hours_stale > 24),
    severity TEXT NOT NULL
        CHECK (severity IN ('warning', 'critical')),
    opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ,
    closed_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT catalog_stale_alerts_event_key_unique
        UNIQUE (event_key),
    CONSTRAINT catalog_stale_alerts_close_check
        CHECK (closed_at IS NULL OR closed_at >= opened_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_catalog_stale_alerts_open_offer_platform
    ON public.catalog_stale_alerts (offer_id, platform_id)
    WHERE closed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_catalog_stale_alerts_open_opened
    ON public.catalog_stale_alerts (opened_at DESC)
    WHERE closed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_catalog_stale_alerts_offer_history
    ON public.catalog_stale_alerts (offer_id, platform_id, opened_at DESC);

COMMENT ON TABLE public.catalog_stale_alerts IS
    'P2 stale-alert lifecycle per offer/platform. At most one alert is open per offer/platform; event_key is idempotent for P3.';

COMMENT ON COLUMN public.catalog_stale_alerts.event_key IS
    'Deterministic P2-produced key. Reused while the same alert stays open and changed only for a new stale episode.';

COMMENT ON COLUMN public.catalog_stale_alerts.hours_stale IS
    'Measured age in hours at alert creation. Alerts are only created after the configured threshold (more than 24 hours).';

-- =====================================================
-- 4. MANUAL OVERRIDES
-- Admin-owned price/availability values that take priority
-- over automatic updates while active. Releasing an override
-- is an explicit Admin action.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.catalog_offer_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    offer_id UUID NOT NULL
        REFERENCES public.platform_offers(id) ON DELETE CASCADE,
    platform_id BIGINT NOT NULL
        REFERENCES public.platforms(id) ON DELETE RESTRICT,
    price_override_active BOOLEAN NOT NULL DEFAULT FALSE,
    override_price NUMERIC(12,2)
        CHECK (override_price IS NULL OR override_price >= 0),
    price_override_set_at TIMESTAMPTZ,
    price_override_set_by UUID
        REFERENCES auth.users(id) ON DELETE SET NULL,
    price_override_reason TEXT,
    availability_override_active BOOLEAN NOT NULL DEFAULT FALSE,
    override_availability TEXT
        CHECK (
            override_availability IS NULL
            OR override_availability IN ('available', 'unavailable', 'unknown')
        ),
    availability_override_set_at TIMESTAMPTZ,
    availability_override_set_by UUID
        REFERENCES auth.users(id) ON DELETE SET NULL,
    availability_override_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT catalog_offer_overrides_offer_platform_unique
        UNIQUE (offer_id, platform_id),
    CONSTRAINT catalog_offer_overrides_price_active_check
        CHECK (
            price_override_active = FALSE
            OR (
                override_price IS NOT NULL
                AND price_override_set_at IS NOT NULL
            )
        ),
    CONSTRAINT catalog_offer_overrides_availability_active_check
        CHECK (
            availability_override_active = FALSE
            OR (
                override_availability IS NOT NULL
                AND availability_override_set_at IS NOT NULL
            )
        )
);

CREATE INDEX IF NOT EXISTS idx_catalog_offer_overrides_price_active
    ON public.catalog_offer_overrides (offer_id, platform_id)
    WHERE price_override_active;

CREATE INDEX IF NOT EXISTS idx_catalog_offer_overrides_availability_active
    ON public.catalog_offer_overrides (offer_id, platform_id)
    WHERE availability_override_active;

COMMENT ON TABLE public.catalog_offer_overrides IS
    'Admin manual price/availability overrides. Active overrides win over automatic updates until explicitly released by an Admin.';

-- =====================================================
-- 5. UPDATED_AT TRIGGER HELPER
-- =====================================================

CREATE OR REPLACE FUNCTION public.set_sprint4_p2_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_catalog_offer_sync_state_updated_at
    ON public.catalog_offer_sync_state;
CREATE TRIGGER trg_catalog_offer_sync_state_updated_at
BEFORE UPDATE ON public.catalog_offer_sync_state
FOR EACH ROW EXECUTE FUNCTION public.set_sprint4_p2_updated_at();

DROP TRIGGER IF EXISTS trg_catalog_stale_alerts_updated_at
    ON public.catalog_stale_alerts;
CREATE TRIGGER trg_catalog_stale_alerts_updated_at
BEFORE UPDATE ON public.catalog_stale_alerts
FOR EACH ROW EXECUTE FUNCTION public.set_sprint4_p2_updated_at();

DROP TRIGGER IF EXISTS trg_catalog_offer_overrides_updated_at
    ON public.catalog_offer_overrides;
CREATE TRIGGER trg_catalog_offer_overrides_updated_at
BEFORE UPDATE ON public.catalog_offer_overrides
FOR EACH ROW EXECUTE FUNCTION public.set_sprint4_p2_updated_at();

-- =====================================================
-- 6. ROW LEVEL SECURITY
-- These are internal P2 tables. Browser roles have no
-- direct access. Admin UI must use P2 backend endpoints with
-- a trusted server-side client. service_role owns job writes.
-- =====================================================

ALTER TABLE public.catalog_price_sync_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_offer_sync_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_stale_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_offer_overrides ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.catalog_price_sync_jobs
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.catalog_offer_sync_state
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.catalog_stale_alerts
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.catalog_offer_overrides
    FROM PUBLIC, anon, authenticated;

GRANT ALL ON public.catalog_price_sync_jobs TO service_role;
GRANT ALL ON public.catalog_offer_sync_state TO service_role;
GRANT ALL ON public.catalog_stale_alerts TO service_role;
GRANT ALL ON public.catalog_offer_overrides TO service_role;

REVOKE ALL ON FUNCTION public.set_sprint4_p2_updated_at()
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_sprint4_p2_updated_at()
    TO service_role;

COMMIT;
