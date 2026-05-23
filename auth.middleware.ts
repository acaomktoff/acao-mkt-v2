-- ============================================================
-- scripts/schema.sql
-- Schema completo — Ação MKT Offline
-- Execute este arquivo no Supabase SQL Editor ou via psql
-- ============================================================

-- Extensões
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Limpar tabelas existentes (seguro para re-executar)
DROP TABLE IF EXISTS occurrences        CASCADE;
DROP TABLE IF EXISTS scores             CASCADE;
DROP TABLE IF EXISTS alerts             CASCADE;
DROP TABLE IF EXISTS evidences          CASCADE;
DROP TABLE IF EXISTS check_ins          CASCADE;
DROP TABLE IF EXISTS campaign_promoters CASCADE;
DROP TABLE IF EXISTS routes             CASCADE;
DROP TABLE IF EXISTS campaigns          CASCADE;
DROP TABLE IF EXISTS users              CASCADE;
DROP TABLE IF EXISTS organizations      CASCADE;

-- Dropar tipos existentes
DROP TYPE IF EXISTS user_role        CASCADE;
DROP TYPE IF EXISTS campaign_type    CASCADE;
DROP TYPE IF EXISTS campaign_status  CASCADE;
DROP TYPE IF EXISTS checkin_type     CASCADE;
DROP TYPE IF EXISTS evidence_type    CASCADE;
DROP TYPE IF EXISTS evidence_status  CASCADE;
DROP TYPE IF EXISTS alert_type       CASCADE;
DROP TYPE IF EXISTS alert_severity   CASCADE;
DROP TYPE IF EXISTS alert_status     CASCADE;
DROP TYPE IF EXISTS score_reason     CASCADE;
DROP TYPE IF EXISTS occurrence_type  CASCADE;

-- ── TYPES ───────────────────────────────────────────────────
CREATE TYPE user_role AS ENUM ('admin', 'promotor', 'cliente');
CREATE TYPE campaign_type AS ENUM ('panfletagem','trade_marketing','evento','politica','outro');
CREATE TYPE campaign_status AS ENUM ('draft','scheduled','active','paused','finished','cancelled');
CREATE TYPE checkin_type AS ENUM ('check_in','check_out');
CREATE TYPE evidence_type AS ENUM ('photo','video','audio','signature','checkin_selfie');
CREATE TYPE evidence_status AS ENUM ('pending','approved','rejected');
CREATE TYPE alert_type AS ENUM ('promoter_stopped','off_route','gps_offline','battery_low','no_evidence','late_checkin','checkin_confirmed','route_completed');
CREATE TYPE alert_severity AS ENUM ('critical','warning','info','success');
CREATE TYPE alert_status AS ENUM ('open','acknowledged','resolved','auto_resolved');
CREATE TYPE score_reason AS ENUM ('evidence_submitted','route_completed','checkin_on_time','no_alerts_day','new_point_covered','weekly_goal_reached','checkin_selfie','manual_bonus');
CREATE TYPE occurrence_type AS ENUM ('material_insuficiente','ponto_bloqueado','problema_seguranca','problema_tecnico','outro');

-- ── ORGANIZATIONS ────────────────────────────────────────────
CREATE TABLE organizations (
  id            UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  name          VARCHAR(200) NOT NULL,
  slug          VARCHAR(100) NOT NULL UNIQUE,
  plan          VARCHAR(50)  NOT NULL DEFAULT 'starter',
  logo_url      TEXT,
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  max_promoters INTEGER      NOT NULL DEFAULT 10,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── USERS ────────────────────────────────────────────────────
CREATE TABLE users (
  id              UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID         NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email           VARCHAR(255) NOT NULL,
  full_name       VARCHAR(200) NOT NULL,
  phone           VARCHAR(20),
  avatar_url      TEXT,
  role            user_role    NOT NULL DEFAULT 'promotor',
  is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
  last_seen_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (organization_id, email)
);
CREATE INDEX idx_users_organization ON users(organization_id);
CREATE INDEX idx_users_role         ON users(role);
CREATE INDEX idx_users_email        ON users(email);

-- ── CAMPAIGNS ────────────────────────────────────────────────
CREATE TABLE campaigns (
  id                    UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id       UUID            NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name                  VARCHAR(300)    NOT NULL,
  description           TEXT,
  type                  campaign_type   NOT NULL DEFAULT 'panfletagem',
  status                campaign_status NOT NULL DEFAULT 'draft',
  admin_id              UUID            NOT NULL REFERENCES users(id),
  client_id             UUID            REFERENCES users(id),
  region                VARCHAR(200),
  target_leaflets       INTEGER,
  starts_at             TIMESTAMPTZ     NOT NULL,
  ends_at               TIMESTAMPTZ     NOT NULL,
  work_start_time       TIME            NOT NULL DEFAULT '09:00',
  work_end_time         TIME            NOT NULL DEFAULT '18:00',
  alert_stopped_min     INTEGER         NOT NULL DEFAULT 15,
  alert_offroute_m      INTEGER         NOT NULL DEFAULT 200,
  alert_no_evidence_min INTEGER         NOT NULL DEFAULT 30,
  created_at            TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
  CONSTRAINT campaigns_dates_check CHECK (ends_at > starts_at)
);
CREATE INDEX idx_campaigns_organization ON campaigns(organization_id);
CREATE INDEX idx_campaigns_status       ON campaigns(status);
CREATE INDEX idx_campaigns_admin        ON campaigns(admin_id);

-- ── CAMPAIGN_PROMOTERS ────────────────────────────────────────
CREATE TABLE campaign_promoters (
  id           UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  campaign_id  UUID        NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  promoter_id  UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  removed_at   TIMESTAMPTZ,
  UNIQUE (campaign_id, promoter_id)
);
CREATE INDEX idx_camp_prom_campaign ON campaign_promoters(campaign_id);
CREATE INDEX idx_camp_prom_promoter ON campaign_promoters(promoter_id);

-- ── ROUTES ───────────────────────────────────────────────────
CREATE TABLE routes (
  id                   UUID    PRIMARY KEY DEFAULT uuid_generate_v4(),
  campaign_id          UUID    NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  promoter_id          UUID    NOT NULL REFERENCES users(id),
  name                 VARCHAR(200),
  waypoints            JSONB   NOT NULL DEFAULT '[]',
  total_distance_m     FLOAT   NOT NULL DEFAULT 0,
  completed_distance_m FLOAT   NOT NULL DEFAULT 0,
  completion_pct       FLOAT   NOT NULL DEFAULT 0,
  geofence_radius_m    INTEGER NOT NULL DEFAULT 200,
  started_at           TIMESTAMPTZ,
  finished_at          TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_routes_campaign ON routes(campaign_id);
CREATE INDEX idx_routes_promoter ON routes(promoter_id);

-- ── CHECK_INS ────────────────────────────────────────────────
CREATE TABLE check_ins (
  id               UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  promoter_id      UUID         NOT NULL REFERENCES users(id),
  campaign_id      UUID         NOT NULL REFERENCES campaigns(id),
  type             checkin_type NOT NULL,
  selfie_url       TEXT,
  lat              DECIMAL(9,6) NOT NULL,
  lng              DECIMAL(9,6) NOT NULL,
  accuracy_m       FLOAT,
  within_geofence  BOOLEAN      NOT NULL DEFAULT FALSE,
  is_offline_sync  BOOLEAN      NOT NULL DEFAULT FALSE,
  recorded_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  synced_at        TIMESTAMPTZ
);
CREATE INDEX idx_checkins_promoter ON check_ins(promoter_id);
CREATE INDEX idx_checkins_campaign ON check_ins(campaign_id);
CREATE INDEX idx_checkins_recorded ON check_ins(recorded_at DESC);

-- ── LOCATION_LOGS ────────────────────────────────────────────
CREATE TABLE location_logs (
  id               BIGSERIAL    PRIMARY KEY,
  promoter_id      UUID         NOT NULL REFERENCES users(id),
  campaign_id      UUID         NOT NULL REFERENCES campaigns(id),
  lat              DECIMAL(9,6) NOT NULL,
  lng              DECIMAL(9,6) NOT NULL,
  accuracy_m       FLOAT,
  speed_kmh        FLOAT        NOT NULL DEFAULT 0,
  heading          FLOAT,
  battery_level    SMALLINT,
  is_offline_sync  BOOLEAN      NOT NULL DEFAULT FALSE,
  recorded_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_logloc_promoter ON location_logs(promoter_id, recorded_at DESC);
CREATE INDEX idx_logloc_campaign ON location_logs(campaign_id, recorded_at DESC);

-- ── EVIDENCES ────────────────────────────────────────────────
CREATE TABLE evidences (
  id               UUID            PRIMARY KEY DEFAULT uuid_generate_v4(),
  promoter_id      UUID            NOT NULL REFERENCES users(id),
  campaign_id      UUID            NOT NULL REFERENCES campaigns(id),
  route_id         UUID            REFERENCES routes(id),
  type             evidence_type   NOT NULL DEFAULT 'photo',
  status           evidence_status NOT NULL DEFAULT 'pending',
  file_url         TEXT            NOT NULL,
  thumbnail_url    TEXT,
  file_size_kb     INTEGER,
  lat              DECIMAL(9,6),
  lng              DECIMAL(9,6),
  accuracy_m       FLOAT,
  notes            TEXT,
  reviewed_by      UUID            REFERENCES users(id),
  reviewed_at      TIMESTAMPTZ,
  reject_reason    TEXT,
  is_offline_sync  BOOLEAN         NOT NULL DEFAULT FALSE,
  captured_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
  synced_at        TIMESTAMPTZ,
  created_at       TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_evidences_promoter ON evidences(promoter_id);
CREATE INDEX idx_evidences_campaign ON evidences(campaign_id);
CREATE INDEX idx_evidences_status   ON evidences(status);
CREATE INDEX idx_evidences_captured ON evidences(captured_at DESC);

-- ── ALERTS ───────────────────────────────────────────────────
CREATE TABLE alerts (
  id               UUID           PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id  UUID           NOT NULL REFERENCES organizations(id),
  campaign_id      UUID           NOT NULL REFERENCES campaigns(id),
  promoter_id      UUID           NOT NULL REFERENCES users(id),
  type             alert_type     NOT NULL,
  severity         alert_severity NOT NULL DEFAULT 'warning',
  status           alert_status   NOT NULL DEFAULT 'open',
  title            VARCHAR(300)   NOT NULL,
  description      TEXT,
  metadata         JSONB          NOT NULL DEFAULT '{}',
  resolved_by      UUID           REFERENCES users(id),
  triggered_at     TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
  acknowledged_at  TIMESTAMPTZ,
  resolved_at      TIMESTAMPTZ
);
CREATE INDEX idx_alerts_campaign  ON alerts(campaign_id, triggered_at DESC);
CREATE INDEX idx_alerts_promoter  ON alerts(promoter_id);
CREATE INDEX idx_alerts_status    ON alerts(status);

-- ── SCORES ───────────────────────────────────────────────────
CREATE TABLE scores (
  id               UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id  UUID         NOT NULL REFERENCES organizations(id),
  promoter_id      UUID         NOT NULL REFERENCES users(id),
  campaign_id      UUID         NOT NULL REFERENCES campaigns(id),
  points           INTEGER      NOT NULL DEFAULT 0,
  reason           score_reason NOT NULL,
  description      TEXT,
  week_reference   DATE         NOT NULL,
  weekly_rank      INTEGER,
  monthly_total    INTEGER      NOT NULL DEFAULT 0,
  badges           JSONB        NOT NULL DEFAULT '[]',
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_scores_promoter ON scores(promoter_id, week_reference DESC);
CREATE INDEX idx_scores_campaign ON scores(campaign_id);
CREATE INDEX idx_scores_week     ON scores(week_reference);

-- ── OCCURRENCES ──────────────────────────────────────────────
CREATE TABLE occurrences (
  id            UUID             PRIMARY KEY DEFAULT uuid_generate_v4(),
  promoter_id   UUID             NOT NULL REFERENCES users(id),
  campaign_id   UUID             NOT NULL REFERENCES campaigns(id),
  type          occurrence_type  NOT NULL,
  description   TEXT             NOT NULL,
  photo_url     TEXT,
  lat           DECIMAL(9,6),
  lng           DECIMAL(9,6),
  is_resolved   BOOLEAN          NOT NULL DEFAULT FALSE,
  resolved_by   UUID             REFERENCES users(id),
  resolved_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ      NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_occurrences_campaign ON occurrences(campaign_id);
CREATE INDEX idx_occurrences_promoter ON occurrences(promoter_id);

-- ── FUNÇÃO: updated_at automático ────────────────────────────
CREATE OR REPLACE FUNCTION fn_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_organizations_updated_at BEFORE UPDATE ON organizations FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE TRIGGER trg_users_updated_at         BEFORE UPDATE ON users         FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE TRIGGER trg_campaigns_updated_at     BEFORE UPDATE ON campaigns     FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE TRIGGER trg_routes_updated_at        BEFORE UPDATE ON routes        FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

-- ── VIEW: resumo de campanhas ─────────────────────────────────
CREATE OR REPLACE VIEW vw_campaign_summary AS
SELECT
  c.id, c.name, c.status, c.starts_at, c.ends_at,
  COUNT(DISTINCT cp.promoter_id)                                    AS total_promoters,
  COUNT(DISTINCT e.id)                                              AS total_evidences,
  COUNT(DISTINCT ci.id) FILTER (WHERE ci.type = 'check_in')       AS total_checkins,
  COALESCE(AVG(r.completion_pct), 0)                               AS avg_route_completion,
  COUNT(DISTINCT a.id)  FILTER (WHERE a.status = 'open')           AS open_alerts,
  COALESCE(SUM(r.completed_distance_m) / 1000.0, 0)               AS total_km
FROM campaigns c
LEFT JOIN campaign_promoters cp ON cp.campaign_id = c.id AND cp.removed_at IS NULL
LEFT JOIN evidences e           ON e.campaign_id  = c.id
LEFT JOIN check_ins ci          ON ci.campaign_id = c.id
LEFT JOIN routes r              ON r.campaign_id  = c.id
LEFT JOIN alerts a              ON a.campaign_id  = c.id
GROUP BY c.id;

-- ── VIEW: ranking semanal ─────────────────────────────────────
CREATE OR REPLACE VIEW vw_weekly_ranking AS
SELECT
  s.promoter_id,
  u.full_name,
  u.avatar_url,
  s.week_reference,
  SUM(s.points) AS total_points,
  RANK() OVER (PARTITION BY s.week_reference ORDER BY SUM(s.points) DESC) AS rank_position
FROM scores s
JOIN users u ON u.id = s.promoter_id
GROUP BY s.promoter_id, u.full_name, u.avatar_url, s.week_reference;

-- ── VIEW: posição atual dos promotores ────────────────────────
CREATE OR REPLACE VIEW vw_promoter_current_position AS
SELECT DISTINCT ON (promoter_id)
  ll.promoter_id, ll.campaign_id, ll.lat, ll.lng,
  ll.speed_kmh, ll.battery_level, ll.recorded_at,
  u.full_name, u.avatar_url,
  CASE
    WHEN ll.recorded_at < NOW() - INTERVAL '5 minutes' THEN 'offline'
    WHEN ll.speed_kmh < 0.5                            THEN 'stopped'
    ELSE 'moving'
  END AS gps_status
FROM location_logs ll
JOIN users u ON u.id = ll.promoter_id
ORDER BY ll.promoter_id, ll.recorded_at DESC;

-- ── ORGANIZAÇÃO DEMO ─────────────────────────────────────────
INSERT INTO organizations (id, name, slug, plan, max_promoters)
VALUES ('a0000000-0000-0000-0000-000000000001','Ação MKT Offline','acao-mkt-demo','pro', 50)
ON CONFLICT (slug) DO NOTHING;

-- ✅ Schema pronto!
SELECT 'Schema Ação MKT Offline criado com sucesso! 🎯' AS status;
