// Bộ giả lập của prototype phải nói đúng hợp đồng mà server thật sẽ giữ: cùng đường, cùng mã phản hồi, cùng dạng dữ
// liệu. Nhờ vậy giao diện đã duyệt trên prototype chạy tiếp được với backend thật mà không sửa mã giao diện.
// Không cần PostgreSQL: `pnpm test:prototype` chạy được trước khi có backend; `pnpm test` cũng chạy tệp này.
import { describe, expect, it } from "vitest";
import {
  createMockApi,
  DEMO_ACCESS,
  DEMO_EMAIL,
  DEMO_SESSION,
  type MockResponse,
  type MockStorage,
  SCENARIOS,
  SLOW_MS,
} from "../prototype/mock-api.js";
import { conforms, current, schemaFor } from "./contract-schema.ts";

it("kiểm cả trường tuỳ chọn khi có mặt trong phản hồi lồng nhau", () => {
  const schema = { type: "array", items: { $ref: "#/components/schemas/Health" } };
  expect(conforms(schema, [{ status: "ok" }, { status: "ok", digest: "abc" }], "rows")).toEqual([]);
  expect(conforms(schema, [{ status: "ok", digest: 1 }, {}], "rows")).toEqual([
    "rows[0].digest: cần string, nhận number",
    "rows[1].status: thiếu",
  ]);
});

const AUTH = `Bearer ${DEMO_SESSION}`;
it("prototype phát lại đúng khoá qua lần mở lại và không trả khoá cho giao diện", () => {
  const store = memory();
  const req = {
    method: "POST",
    path: "/v1/notes",
    authorization: AUTH,
    body: JSON.stringify({ body: "x" }),
    key: "11111111-1111-4111-8111-111111111111",
  };
  const first = createMockApi(store).handle(req);
  const api = createMockApi(store);
  expect(first.status).toBe(201);
  expect(api.handle(req)).toEqual(first);
  expect(api.handle({ ...req, body: JSON.stringify({ body: "y" }) }).status).toBe(422);
  const rows = notesOf(api.handle({ method: "GET", path: req.path, authorization: AUTH }));
  expect(rows).toHaveLength(3);
  expect(JSON.stringify(rows)).not.toContain(req.key);
  const id = (first.body as { id: string }).id;
  const one = api.handle({ method: "GET", path: `${req.path}/${id}`, authorization: AUTH });
  expect(Object.keys(one.body as object).sort()).toEqual(["body", "created_at", "id"]);
  api.reset();
  expect(api.handle({ ...req, body: JSON.stringify({ body: "y" }) }).status).toBe(201);
});

it("prototype đọc khoá như server: sai dạng 400, chữ hoa và ngoặc kép là cùng một khoá", () => {
  const api = createMockApi(memory());
  const key = "abcdef00-1111-4111-8111-111111111111";
  const post = (id: string | undefined, body = "x") =>
    api.handle({
      method: "POST",
      path: "/v1/notes",
      authorization: AUTH,
      body: JSON.stringify({ body }),
      ...(id === undefined ? {} : { key: id }),
    });
  for (const bad of ["bad", "", `{${key}}`, `"${key}`, `${key}"`, `'${key}'`, `${key}0`, `${key}, ${key}`]) {
    expect(post(bad), bad).toEqual({ status: 400, body: { error: "invalid_key" } });
  }
  // Thân sai được báo trước khoá sai, đúng thứ tự của server.
  expect(post("bad", "")).toEqual({ status: 422, body: { error: "invalid_body" } });
  const first = post(key);
  expect(first.status).toBe(201);
  for (const same of [key.toUpperCase(), `"${key}"`, `"${key.toUpperCase()}"`]) {
    expect(post(same), same).toEqual(first);
  }
  expect(post(undefined).body).not.toEqual(first.body);
  expect(post(undefined).status).toBe(201);
  const list = notesOf(api.handle({ method: "GET", path: "/v1/notes", authorization: AUTH }));
  expect(list).toHaveLength(5);
});

const SEED_KEY = "xt.prototype.notes.v1.default";

function memory(initial: Record<string, string> = {}): MockStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

function notesOf(response: MockResponse): { id: string; body: string; created_at: string }[] {
  return (response.body as { notes: { id: string; body: string; created_at: string }[] }).notes;
}

const login = (email: string, password: string): string => JSON.stringify({ email, password });

describe("giả lập đối chiếu hợp đồng", () => {
  it("mỗi phản hồi của giả lập mang mã và dạng dữ liệu mà hợp đồng đã khai", () => {
    const api = createMockApi(memory());
    const created = api.handle({
      method: "POST",
      path: "/v1/notes",
      authorization: AUTH,
      body: JSON.stringify({ body: "ghi chú hợp đồng" }),
    });
    const id = (created.body as { id: string }).id;
    const checks: [string, string, MockResponse][] = [
      [
        "/v1/login",
        "post",
        api.handle({ method: "POST", path: "/v1/login", body: login(DEMO_EMAIL, DEMO_ACCESS) }),
      ],
      [
        "/v1/login",
        "post",
        api.handle({ method: "POST", path: "/v1/login", body: login(DEMO_EMAIL, "sai") }),
      ],
      ["/v1/login", "post", api.handle({ method: "POST", path: "/v1/login", body: "{}" })],
      ["/v1/notes", "get", api.handle({ method: "GET", path: "/v1/notes" })],
      ["/v1/notes", "get", api.handle({ method: "GET", path: "/v1/notes", authorization: AUTH })],
      ["/v1/notes", "post", created],
      [
        "/v1/notes",
        "post",
        api.handle({ method: "POST", path: "/v1/notes", authorization: AUTH, body: "{}" }),
      ],
      ["/v1/notes", "post", api.handle({ method: "POST", path: "/v1/notes", body: "{}" })],
      ["/v1/notes/{id}", "get", api.handle({ method: "GET", path: `/v1/notes/${id}`, authorization: AUTH })],
      [
        "/v1/notes/{id}",
        "get",
        api.handle({ method: "GET", path: "/v1/notes/khong-co", authorization: AUTH }),
      ],
      ["/v1/notes/{id}", "get", api.handle({ method: "GET", path: `/v1/notes/${id}` })],
      ["/v1/logout", "post", api.handle({ method: "POST", path: "/v1/logout", authorization: AUTH })],
      ["/v1/logout", "post", api.handle({ method: "POST", path: "/v1/logout" })],
    ];
    expect(checks.map(([, , response]) => response.status)).toEqual([
      200, 401, 422, 401, 200, 201, 422, 401, 200, 404, 401, 200, 401,
    ]);
    const problems = checks.flatMap(([spec, method, response]) =>
      conforms(
        schemaFor(spec, method, response.status),
        response.body,
        `${method} ${spec} ${response.status}`,
      ),
    );
    expect(problems).toEqual([]);
  });

  it("biết mọi đường /v1 của hợp đồng: thêm đường vào hợp đồng mà quên giả lập thì đỏ ở đây", () => {
    const api = createMockApi(memory());
    const answers: string[] = [];
    for (const [path, operations] of Object.entries(current.paths)) {
      if (!path.startsWith("/v1/")) continue;
      for (const [method, operation] of Object.entries(operations)) {
        // Không gửi phiên và gửi thân rỗng: đường đã biết trả 401 hoặc 422, đường chưa giả lập trả 404.
        const response = api.handle({
          method: method.toUpperCase(),
          path: path.replace("{id}", "x"),
          body: "{}",
        });
        const declared = Object.keys(operation.responses).includes(String(response.status));
        answers.push(
          `${method} ${path} → ${response.status}${declared && response.status !== 404 ? "" : " ✗"}`,
        );
      }
    }
    expect(answers).toEqual([
      "post /v1/login → 422",
      "post /v1/logout → 401",
      "get /v1/notes → 401",
      "post /v1/notes → 401",
      "get /v1/notes/{id} → 401",
    ]);
  });

  it("đường và phương thức ngoài hợp đồng trả 404 như server thật", () => {
    const api = createMockApi(memory());
    for (const [method, path] of [
      ["DELETE", "/v1/notes"],
      ["GET", "/v1/login"],
      ["POST", "/v1/notes/abc"],
      ["GET", "/v1/notes/a/b"],
      ["GET", "/v1/khac"],
    ] as const) {
      expect(api.handle({ method, path, authorization: AUTH }), `${method} ${path}`).toEqual({
        status: 404,
        body: { error: "not_found" },
      });
    }
  });
});

describe("đăng nhập demo", () => {
  it("chỉ tài khoản demo vào được; tài khoản demo dùng tên miền dành riêng để không trùng người thật", () => {
    const api = createMockApi(memory());
    const post = (body: string | null) => api.handle({ method: "POST", path: "/v1/login", body });
    expect(DEMO_EMAIL.endsWith("@example.test")).toBe(true);
    expect(post(login(DEMO_EMAIL, DEMO_ACCESS))).toEqual({
      status: 200,
      body: { token: DEMO_SESSION, draftScope: "demo", deviceToken: "demo-device" },
    });
    expect(post(login("ai-do@example.test", DEMO_ACCESS)).body).toEqual({ error: "invalid_credentials" });
    expect(post(login(DEMO_EMAIL, "mật khẩu thật")).body).toEqual({ error: "invalid_credentials" });
    expect(post(JSON.stringify({ email: "", password: DEMO_ACCESS })).body).toEqual({
      error: "invalid_email",
    });
    expect(post(JSON.stringify({ email: "a".repeat(321), password: "x" })).body).toEqual({
      error: "invalid_email",
    });
    expect(post(JSON.stringify({ email: DEMO_EMAIL })).body).toEqual({ error: "invalid_password" });
    expect(post(JSON.stringify({ email: DEMO_EMAIL, password: 1 })).status).toBe(422);
    for (const broken of ["{", "[]", "null", '"chuỗi"', "", null]) {
      expect(post(broken), String(broken)).toEqual({ status: 400, body: { error: "invalid_json" } });
    }
  });

  it("đăng xuất huỷ phiên demo; gọi lại vẫn 200, đăng nhập lại thì dùng tiếp được", () => {
    const api = createMockApi(memory());
    const read = () => api.handle({ method: "GET", path: "/v1/notes", authorization: AUTH }).status;
    const leave = (authorization: string) =>
      api.handle({ method: "POST", path: "/v1/logout", authorization });
    expect(leave("Bearer khac").status).toBe(200);
    expect(read()).toBe(200);
    for (let i = 0; i < 2; i += 1) {
      expect(leave(AUTH)).toEqual({ status: 200, body: { status: "signed_out" } });
      expect(read()).toBe(401);
    }
    api.handle({ method: "POST", path: "/v1/login", body: login(DEMO_EMAIL, DEMO_ACCESS) });
    expect(read()).toBe(200);
  });

  it("ghi chú cần đúng phiên demo", () => {
    const api = createMockApi(memory());
    for (const authorization of [undefined, "", DEMO_SESSION, "Bearer khac", `bearer ${DEMO_SESSION}`]) {
      const request = authorization === undefined ? {} : { authorization };
      for (const [method, path] of [
        ["GET", "/v1/notes"],
        ["POST", "/v1/notes"],
        ["GET", "/v1/notes/00000000-0000-4000-8000-000000000001"],
      ] as const) {
        expect(api.handle({ method, path, body: "{}", ...request }), `${method} ${authorization}`).toEqual({
          status: 401,
          body: { error: "unauthorized" },
        });
      }
    }
  });
});

describe("ghi chú demo", () => {
  it("bắt đầu bằng hai ghi chú mẫu, mới nhất ở trên", () => {
    const storage = memory();
    const notes = notesOf(
      createMockApi(storage).handle({ method: "GET", path: "/v1/notes", authorization: AUTH }),
    );
    expect(notes.map((note) => note.id)).toEqual([
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000002",
    ]);
    expect(storage.data.size).toBe(0); // chỉ đọc thì chưa ghi gì vào trình duyệt
  });

  it("ghi chú trùng thời điểm tạo xếp theo id giảm dần như server", () => {
    const ids = [
      "22222222-2222-4222-8222-222222222222",
      "99999999-9999-4999-8999-999999999999",
      "55555555-5555-4555-8555-555555555555",
    ];
    const queue = [...ids];
    const api = createMockApi(memory(), {
      now: () => new Date("2026-03-01T00:00:00.000Z"),
      nextId: () => queue.shift() ?? "",
    });
    for (let i = 0; i < ids.length; i += 1) {
      api.handle({
        method: "POST",
        path: "/v1/notes",
        authorization: AUTH,
        body: JSON.stringify({ body: "x" }),
      });
    }
    const listed = notesOf(api.handle({ method: "GET", path: "/v1/notes", authorization: AUTH }));
    expect(listed.slice(0, 3).map((note) => note.id)).toEqual([...ids].sort().reverse());
  });

  it("tạo ghi chú, đọc lại theo id và còn nguyên sau khi tải lại trang", () => {
    const storage = memory();
    const api = createMockApi(storage, {
      now: () => new Date("2026-02-01T00:00:00.000Z"),
      nextId: () => "11111111-1111-4111-8111-111111111111",
    });
    const created = api.handle({
      method: "POST",
      path: "/v1/notes",
      authorization: AUTH,
      body: JSON.stringify({ body: "ghi chú mới", khac: "bị bỏ qua" }),
    });
    const note = {
      id: "11111111-1111-4111-8111-111111111111",
      body: "ghi chú mới",
      created_at: "2026-02-01T00:00:00.000Z",
    };
    expect(created).toEqual({ status: 201, body: note });
    expect(api.handle({ method: "GET", path: `/v1/notes/${note.id}`, authorization: AUTH })).toEqual({
      status: 200,
      body: note,
    });
    // Tải lại trang = bộ giả lập mới trên cùng storage.
    const reloaded = createMockApi(storage);
    const notes = notesOf(reloaded.handle({ method: "GET", path: "/v1/notes", authorization: AUTH }));
    expect(notes).toHaveLength(3);
    expect(notes[0]).toEqual(note);
  });

  it("kiểm thân ghi chú như server: 1…10000 ký tự, đúng kiểu chuỗi", () => {
    const api = createMockApi(memory());
    const post = (body: string | null) =>
      api.handle({ method: "POST", path: "/v1/notes", authorization: AUTH, body });
    expect(post(JSON.stringify({ body: "" }))).toEqual({ status: 422, body: { error: "invalid_body" } });
    expect(post(JSON.stringify({ body: "x".repeat(10001) })).status).toBe(422);
    expect(post(JSON.stringify({ body: 5 })).status).toBe(422);
    expect(post(JSON.stringify({})).status).toBe(422);
    expect(post("[]")).toEqual({ status: 400, body: { error: "invalid_json" } });
    expect(post(null).status).toBe(400);
    for (const lossy of ["a\ud800b", "\udc00", "a\u0000b"]) {
      expect(post(JSON.stringify({ body: lossy })), JSON.stringify(lossy)).toEqual({
        status: 422,
        body: { error: "invalid_body" },
      });
    }
    expect(post(JSON.stringify({ body: "x".repeat(10000) })).status).toBe(201);
    expect(post(JSON.stringify({ body: "ghi chú 📝" })).status).toBe(201);
    const list = notesOf(api.handle({ method: "GET", path: "/v1/notes", authorization: AUTH }));
    expect(list).toHaveLength(4); // chỉ ghi chú hợp lệ được lưu
  });

  it("danh sách dừng ở 100 ghi chú mới nhất như server", () => {
    let tick = 0;
    const api = createMockApi(memory(), {
      now: () => new Date(Date.UTC(2026, 5, 1, 0, 0, tick++)),
      nextId: () => `id-${tick}`,
    });
    for (let i = 0; i < 101; i++) {
      api.handle({
        method: "POST",
        path: "/v1/notes",
        authorization: AUTH,
        body: JSON.stringify({ body: `n${i}` }),
      });
    }
    const notes = notesOf(api.handle({ method: "GET", path: "/v1/notes", authorization: AUTH }));
    expect(notes).toHaveLength(100);
    expect(notes[0]?.body).toBe("n100");
    expect(notes.some((note) => note.id.startsWith("00000000-"))).toBe(false); // ghi chú mẫu cũ nhất bị đẩy khỏi trang
  });

  it("đặt lại demo xoá ghi chú đã tạo và trả dữ liệu mẫu", () => {
    const storage = memory();
    const api = createMockApi(storage);
    api.handle({
      method: "POST",
      path: "/v1/notes",
      authorization: AUTH,
      body: JSON.stringify({ body: "tạm" }),
    });
    expect(storage.data.has(SEED_KEY)).toBe(true);
    api.reset();
    expect(storage.data.size).toBe(0);
    expect(notesOf(api.handle({ method: "GET", path: "/v1/notes", authorization: AUTH }))).toHaveLength(2);
  });

  it("dữ liệu demo hỏng trong trình duyệt tự trở về dữ liệu mẫu, không làm vỡ màn hình", () => {
    for (const broken of ["{", "null", '{"a":1}', "[1]", '[{"id":"x","body":"thiếu created_at"}]', ""]) {
      const api = createMockApi(memory({ [SEED_KEY]: broken }));
      const response = api.handle({ method: "GET", path: "/v1/notes", authorization: AUTH });
      expect(response.status, broken).toBe(200);
      expect(notesOf(response), broken).toHaveLength(2);
    }
  });

  it("từ chối storage thiếu phương thức thay vì chạy sai âm thầm", () => {
    expect(() => createMockApi({} as MockStorage)).toThrow(TypeError);
    expect(() => createMockApi(null as unknown as MockStorage)).toThrow("getItem, setItem và removeItem");
  });
});

describe("kịch bản xem trạng thái", () => {
  it("empty mở danh sách rỗng; mỗi kịch bản giữ dữ liệu riêng", () => {
    const storage = memory();
    const empty = createMockApi(storage, { scenario: "empty" });
    expect(notesOf(empty.handle({ method: "GET", path: "/v1/notes", authorization: AUTH }))).toEqual([]);
    empty.handle({
      method: "POST",
      path: "/v1/notes",
      authorization: AUTH,
      body: JSON.stringify({ body: "riêng" }),
    });
    expect(notesOf(empty.handle({ method: "GET", path: "/v1/notes", authorization: AUTH }))).toHaveLength(1);
    const standard = createMockApi(storage);
    expect(notesOf(standard.handle({ method: "GET", path: "/v1/notes", authorization: AUTH }))).toHaveLength(
      2,
    );
    empty.reset();
    expect(notesOf(empty.handle({ method: "GET", path: "/v1/notes", authorization: AUTH }))).toEqual([]);
  });

  it("error làm lần tải đầu thất bại rồi cho thử lại; đặt lại thì thất bại lại", () => {
    const api = createMockApi(memory(), { scenario: "error" });
    const read = () => api.handle({ method: "GET", path: "/v1/notes", authorization: AUTH });
    // 500 nằm ngoài hợp đồng có chủ đích: đây là lỗi server chung để xem trạng thái lỗi và nút thử lại.
    expect(read()).toEqual({ status: 500, body: { error: "internal" } });
    expect(notesOf(read())).toHaveLength(2);
    api.reset();
    expect(read().status).toBe(500);
    expect(read().status).toBe(200);
  });

  it("slow chỉ thêm độ trễ; tên kịch bản lạ quay về mặc định", () => {
    expect(SCENARIOS).toEqual(["default", "empty", "error", "slow"]);
    expect(createMockApi(memory(), { scenario: "slow" }).delayMs).toBe(SLOW_MS);
    expect(SLOW_MS).toBeGreaterThan(0);
    for (const scenario of ["default", "empty", "error", "khong-co", "", null, undefined]) {
      const api = createMockApi(memory(), scenario === undefined ? {} : { scenario });
      expect(api.delayMs, String(scenario)).toBe(0);
      expect(api.scenario, String(scenario)).toBe(
        scenario === "empty" || scenario === "error" ? scenario : "default",
      );
    }
  });
});
