// Hai tài khoản DB: tài khoản migration (`MIGRATION_DATABASE_URL`) sở hữu bảng; tài khoản ứng dụng (`DATABASE_URL`) chỉ là
// thành viên của `app_runtime` (migration 0007). CLI: `node src/roles.ts` tạo tài khoản ghi trong DATABASE_URL, hoặc đặt
// lại mật khẩu của nó theo URL, rồi khoá database chỉ nhận tài khoản của nó; chạy lại được. Nền tảng tự quản tài khoản thì
// làm tay theo README của gói.
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { type Kysely, sql } from "kysely";
import { createDb } from "./db.ts";

const NAME_RE = /^[a-z][a-z0-9_]{2,62}$/;
const GROUPS = ["app_rw", "app_runtime"];
const SCRAM_ROUNDS = 4096;
// Ghi chú trên tài khoản (COMMENT ON ROLE) cho biết nó thuộc database nào: vai trò là của cả cụm.
const OWNED_BY = "xt-app-db=";

// Thông báo của lỗi này do mã ở đây viết, không chứa mật khẩu: người gọi in nguyên văn được.
export class RoleError extends Error {
  override name = "RoleError";
}

// Băm ở client theo đúng dạng PostgreSQL lưu (RFC 5802): câu lệnh gửi đi, và log của máy chủ nếu câu lệnh lỗi, không
// chứa mật khẩu.
export function scramVerifier(password: string, salt: Buffer = randomBytes(16)): string {
  const hmac = (key: Buffer, text: string) => createHmac("sha256", key).update(text).digest();
  const salted = pbkdf2Sync(password, salt, SCRAM_ROUNDS, 32, "sha256");
  const stored = createHash("sha256").update(hmac(salted, "Client Key")).digest("base64");
  const server = hmac(salted, "Server Key").toString("base64");
  return `SCRAM-SHA-256$${SCRAM_ROUNDS}:${salt.toString("base64")}$${stored}:${server}`;
}

function appAccount(appUrl: string): { name: string; password: string } {
  const url = new URL(appUrl);
  const name = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  if (!NAME_RE.test(name) || GROUPS.includes(name)) {
    throw new RoleError("Tên tài khoản ứng dụng trong DATABASE_URL chỉ gồm chữ thường, số, gạch dưới");
  }
  if (!/^[\x21-\x7e]{16,}$/.test(password)) {
    throw new RoleError("Mật khẩu trong DATABASE_URL cần ít nhất 16 ký tự ASCII, không khoảng trắng");
  }
  return { name, password };
}

// Vai trò `me` có vượt được hàng rào của ứng dụng không: tự nó, hoặc một vai trò nó là thành viên, là superuser, có
// BYPASSRLS, tạo được vai trò, chép được cả cụm, đọc ghi mọi bảng, chạm tới máy chủ, hay sở hữu database, lược đồ, bảng
// hoặc hàm mà RLS dựa vào. Chủ database cũng là chủ lược đồ `public` (qua pg_database_owner), nên xoá được bảng ở đó.
const HAZARD = sql<boolean>`(
  EXISTS (
    SELECT FROM pg_roles r WHERE pg_has_role(me.oid, r.oid, 'MEMBER') AND (
      r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolreplication OR r.rolname IN (
        'pg_read_all_data', 'pg_write_all_data',
        'pg_execute_server_program', 'pg_read_server_files', 'pg_write_server_files'
      )
    )
  ) OR EXISTS (
    SELECT FROM pg_database d WHERE d.datname = current_database() AND pg_has_role(me.oid, d.datdba, 'MEMBER')
  ) OR EXISTS (
    SELECT FROM pg_namespace n
    WHERE n.nspname IN ('public', 'app') AND pg_has_role(me.oid, n.nspowner, 'MEMBER')
  ) OR EXISTS (
    SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'app' AND pg_has_role(me.oid, p.proowner, 'MEMBER')
  ) OR EXISTS (
    SELECT FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p') AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
      AND pg_has_role(me.oid, c.relowner, 'MEMBER')
  )
)`;

// Hai vai trò nhóm và quan hệ giữa chúng là của cả cụm nên bản sao lưu của database không mang theo. Tạo lại phần còn
// thiếu ở đây: trên cụm mới, migration 0001 và 0007 đã ghi là đã áp nên không chạy lại (DB-SEC-002).
export async function ensureGroups<T>(tx: Kysely<T>): Promise<void> {
  await sql`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_rw') THEN CREATE ROLE app_rw NOLOGIN; END IF;
    EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
    END $$;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_runtime') THEN
        CREATE ROLE app_runtime NOLOGIN;
      END IF;
    EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
    END $$;
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT FROM pg_auth_members
        WHERE roleid = 'app_rw'::regrole AND member = 'app_runtime'::regrole AND set_option
      ) THEN
        GRANT app_rw TO app_runtime WITH INHERIT FALSE, SET TRUE;
      END IF;
    EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
    END $$;
  `.execute(tx);
}

// `pg_restore` bỏ qua câu GRANT cho vai trò chưa có mà vẫn khôi phục xong dữ liệu. Migration ghi là đã áp nên không cấp
// lại: phải dừng ở đây, không báo sẵn sàng. Database trống thì chưa có gì để kiểm.
async function requireGrants<T>(tx: Kysely<T>): Promise<void> {
  const res = await sql<{ ok: boolean }>`
    SELECT has_table_privilege('app_runtime', c.oid, 'SELECT')
      AND coalesce(has_schema_privilege('app_rw', to_regnamespace('app')::oid, 'USAGE'), false) AS ok
    FROM pg_class c WHERE c.oid = to_regclass('public.kysely_migration')`.execute(tx);
  if (res.rows[0]?.ok === false) {
    throw new RoleError(
      "Database đã có bảng nhưng vai trò app_runtime hoặc app_rw chưa có quyền. Còn migration chưa áp thì chạy `node src/migrate.ts up` trước; không còn thì bản khôi phục đã mất quyền, cần khôi phục lại vào một database trống theo mục “Khôi phục sang cụm mới” trong README của gói",
    );
  }
}

const ident = (name: string): string => `"${name.replaceAll('"', '""')}"`;
const list = (names: string[]): string => names.map(ident).join(", ");
// Sao lưu và giám sát là tài khoản do quản trị cụm cấp vai trò có sẵn: giữ quyền nối cho cả vai trò thay vì từng người.
const OPERATORS = ["pg_monitor", "pg_read_all_data"];

// `d`: database hiện tại; `public_like`: PUBLIC và hai vai trò nhóm của gói. Cấp CONNECT cho `app_runtime` thì tài khoản ứng
// dụng của mọi dự án trên cụm đều vào được, nên coi như cấp cho PUBLIC.
const HERE = sql`
  d AS (
    SELECT oid, datname, datdba, coalesce(datacl, acldefault('d', datdba)) AS acl
    FROM pg_database WHERE datname = current_database()
  ), public_like AS (
    SELECT 0::oid AS oid UNION ALL SELECT oid FROM pg_roles WHERE rolname IN ('app_rw', 'app_runtime')
  )`;

interface Access {
  db: string;
  open: boolean; // PUBLIC hoặc một vai trò nhóm của gói còn nối được
  mine: boolean; // người chạy lệnh đổi được quyền của database
  granted: boolean; // tài khoản ứng dụng nối được
  granters: string[]; // người khác chủ database đã cấp quyền đang mở: chỉ họ thu hồi được
}

async function databaseAccess<T>(tx: Kysely<T>, name: string): Promise<Access> {
  const res = await sql<Access>`
    WITH ${HERE}, opened AS (
      SELECT a.grantor FROM d, aclexplode(d.acl) a
      WHERE a.privilege_type = 'CONNECT' AND a.grantee IN (SELECT oid FROM public_like)
    )
    SELECT datname AS db, EXISTS (SELECT FROM opened) AS open, pg_has_role(current_user, datdba, 'USAGE') AS mine,
      has_database_privilege(${name}::name, oid, 'CONNECT') AS granted, ARRAY(
        SELECT DISTINCT grantor::regrole::text FROM opened WHERE grantor <> datdba ORDER BY 1
      ) AS granters
    FROM d`.execute(tx);
  const row = res.rows[0];
  if (!row) throw new Error("không đọc được quyền của database hiện tại");
  return row;
}

interface Guests {
  ours: string[];
  busy: string[];
  cut: string[];
}

// Tài khoản đăng nhập được mà chỉ nối vào đây nhờ quyền chung.
// - `ours`: đang chạy lệnh, hoặc ghi chú nói thuộc database này. Người tạo được vai trò trên cụm thì viết được ghi chú đó, nên
//   lệnh luôn nêu tên khi cấp quyền.
// - `busy`: không rõ của ai nhưng đang nối, hoặc có quyền riêng ở đây, tự nó hay qua một vai trò. Quyền có được nhờ hai vai
//   trò nhóm của gói không tính: người ngoài có chúng chính là người cần chặn.
// - `cut`: sẽ không nối được nữa. Tài khoản ghi chú thuộc một database khác đang có thì chỉ nêu khi có dấu hiệu dùng ở đây.
// Superuser và người thuộc hai vai trò ở OPERATORS không vào nhóm nào: PostgreSQL coi superuser là thành viên của mọi vai trò.
async function publicGuests<T>(tx: Kysely<T>, name: string): Promise<Guests> {
  const res = await sql<{ name: string; ours: boolean; elsewhere: boolean; used: boolean }>`
    WITH ${HERE}, holders AS MATERIALIZED (
      SELECT x.refobjid AS oid FROM pg_shdepend x, d WHERE x.dbid = d.oid AND x.refclassid = 'pg_authid'::regclass
      UNION SELECT a.grantee FROM d, aclexplode(d.acl) a
      EXCEPT SELECT oid FROM public_like
      EXCEPT SELECT oid FROM pg_roles WHERE rolname = ANY(${OPERATORS})
    )
    SELECT r.rolname AS name, r.rolname = session_user OR n.note = ${OWNED_BY} || d.datname AS ours, EXISTS (
      SELECT FROM pg_database o WHERE o.oid <> d.oid AND n.note = ${OWNED_BY} || o.datname
    ) AS elsewhere, EXISTS (
      SELECT FROM pg_stat_activity s WHERE s.datid = d.oid AND s.usesysid = r.oid
    ) OR EXISTS (
      SELECT FROM holders h WHERE pg_has_role(r.oid, h.oid, 'USAGE') OR pg_has_role(r.oid, h.oid, 'SET')
    ) AS used
    FROM d, pg_roles r, LATERAL (SELECT coalesce(shobj_description(r.oid, 'pg_authid'), '') AS note) n
    WHERE r.rolcanlogin AND r.rolname <> ${name} AND has_database_privilege(r.oid, d.oid, 'CONNECT') AND NOT EXISTS (
      SELECT FROM pg_roles o WHERE o.rolname = ANY(${OPERATORS}) AND pg_has_role(r.oid, o.oid, 'USAGE')
    ) AND NOT EXISTS (
      SELECT FROM aclexplode(d.acl) a WHERE a.privilege_type = 'CONNECT'
        AND a.grantee NOT IN (SELECT oid FROM public_like) AND pg_has_role(r.oid, a.grantee, 'USAGE')
    )
    ORDER BY 1`.execute(tx);
  const pick = (keep: (g: (typeof res.rows)[number]) => boolean) => res.rows.filter(keep).map((g) => g.name);
  return {
    ours: pick((g) => g.ours),
    busy: pick((g) => !g.ours && !g.elsewhere && g.used),
    cut: pick((g) => !g.ours && g.elsewhere === g.used),
  };
}

// Kiểm lại một database đã khoá: ai khác vẫn vào được và dùng được `app_rw`, ví dụ nhờ quyền cấp tay hay một nhóm khác.
// Không kể superuser, chủ database và tài khoản ghi chú thuộc database này.
async function stillInside<T>(tx: Kysely<T>, { db }: Access, name: string): Promise<string[]> {
  const res = await sql<{ name: string }>`
    WITH ${HERE}
    SELECT r.rolname AS name FROM d, pg_roles r
    WHERE r.rolcanlogin AND NOT r.rolsuper AND r.rolname NOT IN (${name}, session_user)
      AND has_database_privilege(r.oid, d.oid, 'CONNECT') AND pg_has_role(r.oid, 'app_rw', 'MEMBER')
      AND NOT pg_has_role(r.oid, d.datdba, 'MEMBER')
      AND shobj_description(r.oid, 'pg_authid') IS DISTINCT FROM ${OWNED_BY} || d.datname
    ORDER BY 1`.execute(tx);
  const names = res.rows.map((r) => r.name);
  if (!names.length) return [];
  return [
    `Cảnh báo: database ${db} đã khoá nhưng các tài khoản sau có vai trò của gói và vẫn nối được: ${list(names)}. Tài khoản nào không thuộc database này thì chạy REVOKE CONNECT ON DATABASE ${ident(db)} FROM <tài khoản>, hoặc gỡ nó khỏi vai trò đang cho nó quyền nối. Tài khoản đúng là của database này thì đánh dấu để lệnh không nhắc nữa: COMMENT ON ROLE <tài khoản> IS '${(OWNED_BY + db).replaceAll("'", "''")}'.`,
  ];
}

const cutLine = (cut: string[]): string =>
  cut.length ? `Không còn nối vào được: ${list(cut)}. Phiên đang mở của chúng không bị ngắt.` : "";

// PostgreSQL mặc định cho mọi tài khoản nối vào mọi database của cụm (quyền CONNECT của PUBLIC), còn `app_runtime` là vai
// trò của cả cụm: để nguyên thì tài khoản ứng dụng của dự án bên cạnh đọc được `users` và tự ghi phiên vào đây. Cấp quyền
// nối riêng cho tài khoản của database này rồi thu hồi quyền chung. Không chắc thì không cắt ai: trả cảnh báo kèm lệnh.
async function closeToCluster<T>(tx: Kysely<T>, name: string): Promise<string[]> {
  const access = await databaseAccess(tx, name);
  const { db, open, mine, granted } = access;
  const allow = (names: string[]) => `GRANT CONNECT ON DATABASE ${ident(db)} TO ${list(names)}`;
  // Đã khoá và ứng dụng đã vào được thì không đổi gì: triển khai lại không phải chờ ai đang giữ quyền của database.
  if (mine && (open || !granted)) await sql.raw(allow([name])).execute(tx);
  if (!open) {
    const left = await stillInside(tx, access, name);
    if (mine || granted) return left;
    const ask = `Cảnh báo: tài khoản ${name} chưa nối được vào database ${db}. Nhờ chủ database chạy:`;
    return [`${ask}\n  ${allow([name])};`, ...left];
  }
  const { ours, busy, cut } = await publicGuests(tx, name);
  const keep = allow([...ours, ...OPERATORS]);
  const close = `REVOKE CONNECT ON DATABASE ${ident(db)} FROM PUBLIC, app_rw, app_runtime`;
  const inUse = busy.length
    ? `các tài khoản sau đang dùng database này mà chưa có quyền nối riêng: ${list(busy)}. Tài khoản nào cần thì cấp GRANT CONNECT cho nó rồi chạy lại lệnh này; không cái nào cần thì khoá bằng hai câu dưới`
    : "";
  const why = [
    !mine && "tài khoản migration không phải chủ database",
    db === "postgres" && "đây là database quản trị chung; nên đặt ứng dụng ở database riêng",
    inUse,
  ].filter(Boolean);
  const byOthers = (granters: string[]) =>
    granters.length
      ? [
          `Cảnh báo: quyền nối chung vào database ${db} còn do tài khoản khác cấp: ${granters.join(", ")}. Thu hồi bằng chính tài khoản đó (${close};), hoặc bằng chủ database: REVOKE GRANT OPTION FOR CONNECT ON DATABASE ${ident(db)} FROM ${granters.join(", ")} CASCADE; (câu này thu luôn quyền nối mà họ đã cấp cho tài khoản khác).`,
        ]
      : [];
  if (why.length) {
    const after = [cutLine([...cut, ...busy])].filter(Boolean).map((line) => `\n  Sau khi khoá: ${line}`);
    return [
      `Cảnh báo: tài khoản ngoài trên cụm PostgreSQL này vẫn nối được vào database ${db}. Lý do chưa khoá: ${why.join("; ")}. Khoá bằng tài khoản chủ database, chạy cả hai câu:\n  ${allow([name, ...ours, ...OPERATORS])};\n  ${close};${after}`,
      ...byOthers(access.granters),
    ];
  }
  await sql.raw(keep).execute(tx);
  await sql.raw(close).execute(tx);
  const now = await databaseAccess(tx, name);
  const kept = ours.length ? `Được cấp quyền nối riêng: ${list(ours)}.` : "";
  if (now.open) {
    const then = cut.length ? `Sau khi thu hồi: ${cutLine(cut)}` : "";
    return [...byOthers(now.granters), ...[kept, then].filter(Boolean)];
  }
  const said = [kept, cutLine(cut)].filter(Boolean).join(" ");
  return [...(said ? [`Đã khoá database ${db}. ${said}`] : []), ...(await stillInside(tx, now, name))];
}

// Trả các dòng cần nói với người chạy.
async function createOrReset<T>(tx: Kysely<T>, name: string, password: string): Promise<string[]> {
  await ensureGroups(tx);
  await requireGrants(tx);
  const secret = sql.lit(scramVerifier(password));
  // Chỉ đụng tới tài khoản ứng dụng. Đọc bảng thành viên vì `pg_has_role` luôn đúng với superuser; bỏ tư cách chỉ có
  // ADMIN vì PostgreSQL 16+ tự gán nó cho tài khoản migration có CREATEROLE khi tài khoản đó tạo `app_runtime`.
  const found = await sql<{ ours: boolean; note: string | null; elsewhere: string | null }>`
    SELECT me.rolname <> session_user AND NOT ${HAZARD} AND EXISTS (
      SELECT FROM pg_auth_members m
      WHERE m.member = me.oid AND m.roleid = 'app_runtime'::regrole AND (m.inherit_option OR m.set_option)
    ) AS ours, shobj_description(me.oid, 'pg_authid') AS note, (
      SELECT d.datname FROM pg_database d
      WHERE d.datname <> current_database() AND shobj_description(me.oid, 'pg_authid') = ${OWNED_BY} || d.datname
    ) AS elsewhere FROM pg_roles me WHERE me.rolname = ${name}`.execute(tx);
  const old = found.rows[0];
  if (old && !old.ours) {
    throw new RoleError(
      "Tài khoản trong DATABASE_URL đã có và không phải tài khoản riêng của ứng dụng: chọn tên khác",
    );
  }
  // Database kia (ví dụ production cùng cụm với staging) sẽ mất kết nối nếu mật khẩu bị đổi ở đây.
  if (old?.elsewhere) {
    throw new RoleError(
      `Tài khoản trong DATABASE_URL đang thuộc database ${old.elsewhere} trên cùng cụm: mỗi database cần tài khoản riêng, chọn tên khác`,
    );
  }
  if (old) {
    await sql`ALTER ROLE ${sql.id(name)} PASSWORD ${secret}`.execute(tx);
  } else {
    await sql`
      CREATE ROLE ${sql.id(name)} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
      PASSWORD ${secret}`.execute(tx);
    await sql`GRANT app_runtime TO ${sql.id(name)}`.execute(tx);
  }
  // Ghi chú của người khác thì giữ nguyên, và phải nói ra vì khi đó không đánh dấu được tài khoản thuộc database nào.
  if (old?.note && !old.note.startsWith(OWNED_BY)) {
    return [
      `Cảnh báo: tài khoản ${name} đã có ghi chú khác nên gói không ghi được nó thuộc database nào; chạy lệnh này cho database khác trên cùng cụm vẫn đổi được mật khẩu của nó (xem “Giới hạn đã biết” trong README của gói)`,
    ];
  }
  const here = await sql<{ db: string }>`SELECT current_database() AS db`.execute(tx);
  await sql`COMMENT ON ROLE ${sql.id(name)} IS ${sql.lit(OWNED_BY + here.rows[0]?.db)}`.execute(tx);
  return [];
}

// Hai lần triển khai cùng lúc cùng đổi quyền của một database hay một vai trò thì PostgreSQL báo lỗi cho bên sau thay vì
// xếp hàng; giao dịch đã lùi sạch nên chạy lại là xong. Không dùng khoá tư vấn: ai nối được vào database cũng giữ được khoá
// đó, nên người ngoài chặn được chính bước đuổi họ.
const RETRIES = 8;
const collided = (err: unknown): boolean => {
  const { code, message } = err as { code?: unknown; message?: string };
  return (
    code === "23505" || code === "42710" || code === "40P01" || /^tuple concurrently /.test(message ?? "")
  );
};

async function untilSettled<R>(run: () => Promise<R>, maxMs = 60_000): Promise<R> {
  const end = performance.now() + maxMs;
  for (let left = RETRIES; ; left--) {
    try {
      return await run();
    } catch (err) {
      if (!left || performance.now() > end || !collided(err)) throw err;
      await new Promise((done) => setTimeout(done, 20 + Math.random() * 200));
    }
  }
}

// Ai có một quyền bất kỳ trên database, kể cả `TEMPORARY` mặc định của PUBLIC, cũng giữ được dòng quyền của nó: chạy
// `GRANT … ON DATABASE` trong một giao dịch rồi để đó, dù câu lệnh không cấp được gì. Vì vậy bước này có hạn chờ và chạy
// sau khi tài khoản đã tạo xong: người ngoài làm chậm được việc khoá, không làm hỏng được lần triển khai.
const LOCK_WAIT_MS = 3000;
const FENCE_MS = 10_000;

// Giao dịch đang giữ dòng quyền của database này (`xmax` của dòng đó). Chỉ nêu đúng nó: trên cụm dùng chung, giao dịch khác
// là việc của dự án khác. Phiên nền và phiên của vai trò đã xoá thì không có tên. Giữ qua savepoint đã nhả, hay giữ ở vai trò thay vì
// database, thì không lần ra được: nói đúng như vậy, không đoán.
async function holder<T>(db: Kysely<T>): Promise<string> {
  const res = await sql<{ user: string | null; db: string | null; pid: number }>`
    SELECT a.usename AS user, a.datname AS db, a.pid
    FROM pg_database d JOIN pg_locks l ON l.transactionid = d.xmax JOIN pg_stat_activity a USING (pid)
    WHERE d.datname = current_database() AND l.locktype = 'transactionid' AND l.mode = 'ExclusiveLock' AND l.granted
    `.execute(db);
  const [h] = res.rows;
  return h
    ? `Đang giữ: ${h.user ?? "phiên không tên"} ở database ${h.db ?? "không rõ"} (pid ${h.pid}). Đợi, hoặc nhờ quản trị cụm ngắt phiên đó, rồi`
    : "Không xác định được phiên đang giữ, có thể nó vừa xong. Gặp lại thì nhờ quản trị cụm xem các giao dịch đang mở, rồi";
}

async function fence<T>(owner: Kysely<T>, name: string): Promise<string[]> {
  const run = () =>
    owner.transaction().execute(async (tx) => {
      // Hạn câu lệnh của phiên (PG_STATEMENT_TIMEOUT_MS) có thể thấp hơn hạn chờ khoá, nên đặt riêng cho giao dịch này.
      await sql`SELECT set_config('statement_timeout', '15s', true)`.execute(tx);
      await sql`SELECT set_config('lock_timeout', ${`${LOCK_WAIT_MS}ms`}, true)`.execute(tx);
      return closeToCluster(tx, name);
    });
  try {
    return await untilSettled(run, FENCE_MS);
  } catch (err) {
    if ((err as { code?: unknown }).code !== "55P03" && !collided(err)) throw err;
    const { db, open, granted } = await databaseAccess(owner, name);
    const text = `chưa đổi được quyền nối của database ${db} vì giao dịch khác đang giữ quyền đó. ${await holder(owner)} chạy lại lệnh này`;
    if (!granted) throw new RoleError(`Tài khoản ${name} chưa nối được: ${text}`);
    return [`Cảnh báo: ${text}.${open ? " Tới lúc đó tài khoản ngoài vẫn nối được vào database." : ""}`];
  }
}

export async function ensureAppLogin<T>(owner: Kysely<T>, appUrl: string): Promise<void> {
  const { name, password } = appAccount(appUrl);
  try {
    const notes = await untilSettled(() =>
      owner.transaction().execute((tx) => createOrReset(tx, name, password)),
    );
    for (const note of notes) console.warn(note);
    for (const note of await fence(owner, name)) console.warn(note);
  } catch (err) {
    if ((err as { code?: unknown }).code !== "42501") throw err;
    throw new RoleError(
      "Tài khoản ở MIGRATION_DATABASE_URL không đủ quyền tạo vai trò: nhờ quản trị chạy các lệnh ở mục “Quyền của tài khoản migration” trong README của gói",
    );
  }
}

// Tài khoản đang kết nối có vượt được hàng rào không. Dùng `session_user` vì `SET ROLE` không hạ quyền của kết nối.
export async function overPrivileged<T>(db: Kysely<T>): Promise<boolean> {
  const res = await sql<{ bad: boolean }>`
    SELECT ${HAZARD} AS bad FROM pg_roles me WHERE me.rolname = session_user`.execute(db);
  return res.rows[0]?.bad !== false;
}

// `withTenant` cần đổi sang được `app_rw`; vai trò chưa có thì câu lệnh ném lỗi.
export async function canEnterTenant<T>(db: Kysely<T>): Promise<boolean> {
  const res = await sql<{ ok: boolean }>`SELECT pg_has_role(session_user, 'app_rw', 'SET') AS ok`.execute(db);
  return res.rows[0]?.ok === true;
}

async function main(env: NodeJS.ProcessEnv): Promise<number> {
  const { MIGRATION_DATABASE_URL: ownerUrl, DATABASE_URL: appUrl } = env;
  if (!ownerUrl || !appUrl) {
    console.error("dùng: MIGRATION_DATABASE_URL=… DATABASE_URL=… node src/roles.ts");
    return 2;
  }
  const owner = createDb(ownerUrl, 1);
  try {
    await ensureAppLogin(owner, appUrl);
    console.log("Tài khoản ứng dụng đã sẵn sàng.");
    return 0;
  } catch (err) {
    if (!(err instanceof RoleError)) throw err;
    console.error(err.message);
    return 1;
  } finally {
    await owner.destroy();
  }
}

if (import.meta.main) {
  process.exitCode = await main(process.env);
}
