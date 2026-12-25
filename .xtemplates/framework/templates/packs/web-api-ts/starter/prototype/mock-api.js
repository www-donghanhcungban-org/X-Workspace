// Giả lập phần /v1 của contract/openapi.json trên một Storage của trình duyệt để xem giao diện trước khi có backend.
// Chỉ dữ liệu tổng hợp. Không chứng minh xác thực, phân quyền, cô lập tenant hay độ bền dữ liệu của bản thật.
// test/prototype.test.ts đối chiếu mọi phản hồi ở đây với hợp đồng; đổi hợp đồng thì sửa cả hai trong cùng thay đổi.
export const DEMO_EMAIL = "demo@example.test";
export const DEMO_ACCESS = "prototype-only";
export const DEMO_SESSION = "xt-prototype-session";
export const SCENARIOS = ["default", "empty", "error", "slow"];
export const SLOW_MS = 1200;

const STORAGE_PREFIX = "xt.prototype.notes.v1.";
const LIST_LIMIT = 100;
// Cùng luật với src/server.ts: UUID dạng trần hoặc có ngoặc kép, không phân biệt hoa thường, so theo chữ thường.
const KEY_RE = /^("?)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\1$/i;
const SEED_NOTES = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    body: "Chào mừng bạn đến với bản xem thử. Đây là dữ liệu mẫu để đi hết luồng ghi chú.",
    created_at: "2026-01-05T08:00:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    body: "Thử tạo ghi chú mới, tải lại danh sách rồi đặt lại dữ liệu mẫu.",
    created_at: "2026-01-05T07:30:00.000Z",
  },
];

const fail = (status, error) => ({ status, body: { error } });

function isNote(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    typeof value.id === "string" &&
    typeof value.body === "string" &&
    typeof value.created_at === "string"
  );
}

function parseObject(raw) {
  try {
    const value = JSON.parse(raw ?? "");
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

// Như server: chuỗi có nửa cặp thay thế hoặc U+0000 không lưu nguyên vẹn được nên bị từ chối.
function text(value, max) {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= max &&
    value.isWellFormed() &&
    !value.includes("\u0000")
  );
}

export function createMockApi(storage, options = {}) {
  for (const method of ["getItem", "setItem", "removeItem"]) {
    if (typeof storage?.[method] !== "function") {
      throw new TypeError("Prototype cần một Storage có getItem, setItem và removeItem.");
    }
  }
  const scenario = SCENARIOS.includes(options.scenario) ? options.scenario : "default";
  const now = options.now ?? (() => new Date());
  const nextId = options.nextId ?? (() => globalThis.crypto.randomUUID());
  const key = STORAGE_PREFIX + scenario;
  let failNextRead = scenario === "error";
  // Trang mới mở coi phiên demo là còn; đăng xuất thì huỷ, đăng nhập lại thì có lại.
  let revoked = false;

  function seed() {
    return scenario === "empty" ? [] : SEED_NOTES.map((note) => ({ ...note }));
  }

  // Dữ liệu demo hỏng (sửa tay, phiên bản cũ) tự trở về dữ liệu mẫu: prototype không có gì cần giữ.
  function readNotes() {
    const raw = storage.getItem(key);
    if (raw === null) return seed();
    try {
      const value = JSON.parse(raw);
      return Array.isArray(value) && value.every(isNote) ? value : seed();
    } catch {
      return seed();
    }
  }

  function login(body) {
    const input = parseObject(body);
    if (!input) return fail(400, "invalid_json");
    if (!text(input.email, 320)) return fail(422, "invalid_email");
    if (!text(input.password, 1000)) return fail(422, "invalid_password");
    if (input.email !== DEMO_EMAIL || input.password !== DEMO_ACCESS) return fail(401, "invalid_credentials");
    revoked = false;
    return { status: 200, body: { token: DEMO_SESSION, draftScope: "demo", deviceToken: "demo-device" } };
  }

  function logout(authorization) {
    if (!/^Bearer ./.test(authorization)) return fail(401, "unauthorized");
    if (authorization === `Bearer ${DEMO_SESSION}`) revoked = true;
    return { status: 200, body: { status: "signed_out" } };
  }

  function publicNote({ id, body, created_at }) {
    return { id, body, created_at };
  }

  function listNotes() {
    if (failNextRead) {
      failNextRead = false;
      return fail(500, "internal");
    }
    const notes = readNotes().sort(
      (a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id),
    );
    return { status: 200, body: { notes: notes.slice(0, LIST_LIMIT).map(publicNote) } };
  }

  function createNote(body, requestId) {
    const input = parseObject(body);
    if (!input) return fail(400, "invalid_json");
    if (!text(input.body, 10000)) return fail(422, "invalid_body");
    const notes = readNotes();
    let requestKey;
    if (requestId !== undefined) {
      const match = typeof requestId === "string" ? KEY_RE.exec(requestId) : null;
      if (!match) return fail(400, "invalid_key");
      requestKey = match[2].toLowerCase();
      const old = notes.find((n) => n.requestId === requestKey);
      if (old)
        return old.body === input.body ? { status: 201, body: publicNote(old) } : fail(422, "key_reused");
    }
    const note = { id: nextId(), body: input.body, created_at: now().toISOString() };
    storage.setItem(key, JSON.stringify([...notes, { ...note, requestId: requestKey }]));
    return { status: 201, body: note };
  }

  function getNote(id) {
    const note = readNotes().find((item) => item.id === id);
    return note ? { status: 200, body: publicNote(note) } : fail(404, "not_found");
  }

  return {
    scenario,
    delayMs: scenario === "slow" ? SLOW_MS : 0,

    handle({ method, path, key: requestId, authorization = "", body = null }) {
      if (method === "POST" && path === "/v1/login") return login(body);
      if (method === "POST" && path === "/v1/logout") return logout(authorization);
      const single = /^\/v1\/notes\/([^/]+)$/.exec(path);
      const known = path === "/v1/notes" ? method === "GET" || method === "POST" : method === "GET" && single;
      if (!known) return fail(404, "not_found");
      if (revoked || authorization !== `Bearer ${DEMO_SESSION}`) return fail(401, "unauthorized");
      if (single) return getNote(single[1]);
      return method === "GET" ? listNotes() : createNote(body, requestId);
    },

    reset() {
      storage.removeItem(key);
      failNextRead = scenario === "error";
    },
  };
}
