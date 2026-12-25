-- Khách hàng: sinh bằng `pnpm db:new customers`.
CREATE TABLE "customers" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL DEFAULT app.current_org() REFERENCES organizations (id) ON DELETE CASCADE,
  "full_name" text NOT NULL CHECK (length("full_name") BETWEEN 1 AND 120),
  "phone" text NOT NULL CHECK (length("phone") BETWEEN 1 AND 20),
  "email" text CHECK (length("email") BETWEEN 1 AND 200),
  "status" text NOT NULL CHECK ("status" IN ('active', 'paused')),
  "debt" bigint NOT NULL CHECK ("debt" BETWEEN 0 AND 999999999999999),
  "remark" text CHECK (length("remark") BETWEEN 1 AND 2000),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customers_org_recent ON "customers" (org_id, created_at DESC, id);
ALTER TABLE "customers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customers" FORCE ROW LEVEL SECURITY;
CREATE POLICY customers_same_org ON "customers" USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON "customers" TO app_rw;
