import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const compose = readFileSync("docker-compose.yml", "utf8");
it("DB-SEC-003: chỉ nhận TCP qua TLS và SCRAM", () => {
  const rules = readFileSync("db-tls/pg_hba.conf", "utf8")
    .trim()
    .split("\n")
    .filter((l) => !l.startsWith("#"));
  expect(rules).toEqual([
    "local all all scram-sha-256",
    "hostssl all all 0.0.0.0/0 scram-sha-256",
    "hostssl all all ::/0 scram-sha-256",
  ]);
  const db = compose.split("\n  db:\n")[1]!.split("\n  app:\n")[0]!;
  expect(db).toContain("ssl=on");
  expect(db).toContain("hba_file=/etc/postgresql/pg_hba.conf");
  expect(db).toContain("./db-tls/pg_hba.conf:/etc/postgresql/pg_hba.conf:ro");
  expect(db).toContain("dbkeys:/keys:ro");
  expect(db).toContain("condition: service_completed_successfully");
  // pg_isready có thể báo sẵn sàng dù đăng nhập lỗi. Cần truy vấn thật qua TLS.
  expect(db).toContain("dbtrust:/trust:ro");
  const probe = db.split("healthcheck:")[1]!.split("interval:")[0]!;
  expect(probe).toContain("PGSSLMODE=verify-full");
  expect(probe).toContain("PGSSLROOTCERT=/trust/client/ca.crt");
  expect(probe).toContain('PGPASSWORD="$${POSTGRES_PASSWORD}"');
  expect(probe).toMatch(/pg_isready .*&& psql .*SELECT 1/);
});
it("DB-SEC-003: ứng dụng chỉ nhận CA và xác minh cả tên db", () => {
  const app = compose.split("\n  app:\n")[1]!.split("\nvolumes:")[0]!;
  const url = app.match(/DATABASE_URL: (.*)/)![1]!;
  expect(url).toMatch(
    /@db:5432\/social\?sslmode=verify-full&sslrootcert=\/trust\/client\/ca\.crt$/,
  );
  expect(app).toContain("dbtrust:/trust:ro");
  expect(app).not.toContain("dbkeys:");
});
