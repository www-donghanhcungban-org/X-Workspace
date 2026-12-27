const element = (id) => document.getElementById(id);
const login = element("login-form");
const editor = element("note-form");
const input = element("note-body");
const list = element("notes-list");
const refresh = element("refresh");
const logout = element("logout");
const dates = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" });
const themeColor = getComputedStyle(document.documentElement).getPropertyValue("--surface-page").trim();
document.querySelector("meta[name=theme-color]")?.setAttribute("content", themeColor);
// Dài hơn mọi hạn chờ phía server (kết nối 5 s, câu lệnh 15 s): quá hạn này coi như không còn phản hồi nào tới.
const TIMEOUT_MS = 30_000;
const SETTLE_MS = 100;
const OFFLINE = "Mất kết nối. Hãy kiểm tra mạng và tải lại.";
const INCOMPLETE = "Yêu cầu chưa hoàn tất. Vui lòng thử lại.";
const UNCONFIRMED =
  "Chưa xác nhận được lần lưu. Lưu lại đúng nội dung này trong tab này hoặc tải lại danh sách để kiểm tra.";
const NOT_REVOKED =
  "Đã đăng xuất trên máy này nhưng chưa huỷ được phiên ở máy chủ. Phiên sẽ tự hết hạn trong vòng 12 giờ.";
// Mã thiết bị: server đếm lần đăng nhập sai của máy này riêng, nên người lạ thử sai vào email không khoá được người dùng
// ở đây. Trần theo địa chỉ mạng thì vẫn chặn cả máy này.
// Không mở được phiên và không phải dữ liệu của người dùng, nên giữ lại sau khi đăng xuất.
const DEVICE = "xt.device";
const REJECTED = {
  401: "Email hoặc mật khẩu chưa đúng.",
  409: "Đang xử lý ghi chú trước. Hãy thử lại sau.",
  422: "Thông tin gửi đi chưa hợp lệ. Hãy sửa rồi thử lại.",
  429: "Đã thử đăng nhập quá nhiều lần. Hãy đợi ít phút rồi thử lại.",
  503: "Dịch vụ đang bận. Vui lòng thử lại sau.",
};
let session = "";
let owner = "";
let pending = null;
let draft = null;
let notice = { message: "", error: false };
let settling = false;

// Lỗi có câu báo dành cho người dùng. `status` 0: không nhận được phản hồi dùng được.
class RequestError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// Trình duyệt có thể chặn storage: khi đó đăng nhập vẫn chạy như trên một máy mới.
function deviceToken(fresh) {
  try {
    if (typeof fresh === "string") localStorage.setItem(DEVICE, fresh);
    return localStorage.getItem(DEVICE) ?? undefined;
  } catch {
    return undefined;
  }
}

function paint() {
  settling = false;
  const live = element(element("workspace").hidden ? "login-status" : "status");
  live.textContent = notice.message;
  live.classList.toggle("error", notice.error);
}

function report(message, error = false) {
  notice = { message, error };
  if (!settling) paint();
}

// Mỗi khung có vùng thông báo riêng, nằm cố định cạnh biểu mẫu của nó. Khung vừa hiện thì vùng ấy phải có mặt và còn
// rỗng một nhịp rồi mới nhận chữ: trình đọc màn hình chỉ đọc thay đổi của vùng live đã có sẵn.
function setSignedIn(signedIn) {
  element("login-panel").hidden = signedIn;
  element("workspace").hidden = !signedIn;
  logout.hidden = !signedIn;
  for (const id of ["login-status", "status"]) element(id).textContent = "";
  if (!settling) {
    settling = true;
    setTimeout(paint, SETTLE_MS);
  }
}

function signOut(expired = false) {
  draft = expired && owner && input.value ? { owner, value: input.value, pending } : null;
  pending = null;
  owner = "";
  session = "";
  editor.reset();
  login.reset();
  list.replaceChildren();
  element("empty").hidden = true;
  setSignedIn(false);
  element("email").focus();
}

// crypto.randomUUID chỉ có ở ngữ cảnh an toàn (HTTPS hoặc localhost); getRandomValues có ở mọi ngữ cảnh.
function newKey() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function request(path, body, token = "", key = "") {
  const headers = {};
  // Giá trị là một String của Structured Fields nên có ngoặc kép (draft-ietf-httpapi-idempotency-key-header-09).
  if (key) headers["Idempotency-Key"] = `"${key}"`;
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  let response;
  try {
    response = await fetch(path, {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: "omit",
      redirect: "error",
      signal: abort.signal,
    });
    if (response.ok) return await response.json();
  } catch (error) {
    // Không có phản hồi dùng được: mất mạng, bị chặn, quá hạn chờ, hoặc thân phản hồi không đọc được.
    throw new RequestError(error instanceof SyntaxError ? INCOMPLETE : OFFLINE, 0);
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 401 && token && session === token) {
    signOut(true);
    throw new RequestError(
      draft
        ? "Phiên đã hết hạn. Đăng nhập lại cùng tài khoản trong tab này để khôi phục bản nháp."
        : "Phiên đã hết hạn. Hãy đăng nhập lại.",
      401,
    );
  }
  throw new RequestError(REJECTED[response.status] ?? INCOMPLETE, response.status);
}

function entry(note) {
  const row = document.createElement("li");
  const time = document.createElement("time");
  time.dateTime = note.created_at;
  time.textContent = dates.format(new Date(note.created_at));
  const content = document.createElement("p");
  content.textContent = note.body;
  row.dataset.id = note.id;
  row.append(time, content);
  return row;
}

async function loadNotes() {
  const { notes } = await request("/v1/notes", null, session);
  list.replaceChildren(...notes.map(entry));
  element("empty").hidden = notes.length !== 0;
}

// Một thao tác tại mỗi thời điểm để lần tải lại cũ không ghi đè ghi chú vừa lưu.
async function perform(message, task) {
  const buttons = document.querySelectorAll("button");
  if (refresh.disabled) return;
  const focused = document.activeElement;
  for (const button of buttons) button.disabled = true;
  report(message);
  try {
    await task();
  } catch (error) {
    // Lỗi không mang câu báo là lỗi của chính trang hoặc phản hồi sai dạng: ghi lại cho người phát triển.
    if (!(error instanceof RequestError)) console.error(error);
    report(error instanceof RequestError ? error.message : INCOMPLETE, true);
  } finally {
    for (const button of buttons) button.disabled = false;
    if (
      document.activeElement === document.body &&
      focused instanceof HTMLButtonElement &&
      !focused.closest("[hidden]")
    ) {
      focused.focus();
    }
  }
}

login.addEventListener("submit", (event) => {
  event.preventDefault();
  perform("Đang đăng nhập…", async () => {
    const { token, draftScope, ...signedIn } = await request("/v1/login", {
      email: element("email").value.trim(),
      password: element("password").value,
      deviceToken: deviceToken(),
    });
    deviceToken(signedIn.deviceToken);
    session = token;
    owner = typeof draftScope === "string" ? draftScope : "";
    const restore = Boolean(owner) && draft?.owner === owner;
    if (restore) {
      input.value = draft.value;
      pending = draft.pending;
    }
    draft = null;
    element("password").value = "";
    setSignedIn(true);
    input.focus();
    report("Đang tải ghi chú…");
    try {
      await loadNotes();
    } catch (error) {
      // Nháp đã về ô nhập: nói rõ điều đó cả khi danh sách chưa tải được. Hết phiên thì nháp lại được giữ như cũ.
      if (restore && session && error instanceof RequestError) {
        throw new RequestError(`Đã khôi phục bản nháp. ${error.message}`, error.status);
      }
      throw error;
    }
    report(restore ? "Đã khôi phục bản nháp." : "");
  });
});

// Xoá trống ô nhập là bỏ lần lưu chưa xác nhận: chữ gõ lại sau đó là một ghi chú mới, kể cả khi trùng nội dung.
input.addEventListener("input", () => {
  if (!input.value.trim()) pending = null;
});

editor.addEventListener("submit", (event) => {
  event.preventDefault();
  const body = input.value.trim();
  if (!body) {
    report("Hãy nhập nội dung ghi chú.", true);
    input.focus();
    return;
  }
  perform("Đang lưu ghi chú…", async () => {
    // Nội dung chưa được xác nhận thì gửi lại bằng khoá cũ để server nhận ra; nội dung khác là một lần tạo khác.
    if (pending?.body !== body) pending = { body, key: newKey() };
    let note;
    try {
      note = await request("/v1/notes", { body }, session, pending.key);
    } catch (error) {
      // Yêu cầu có thể đã tới server: không nói "mất kết nối" như thể chưa có gì được lưu.
      if (error instanceof RequestError && error.status === 0) throw new RequestError(UNCONFIRMED, 0);
      throw error;
    }
    pending = null;
    const known = Array.from(list.children).some((row) => row.dataset.id === note.id);
    if (!known) list.prepend(entry(note));
    if (list.children.length > 100) list.lastElementChild.remove();
    element("empty").hidden = true;
    if (input.value.trim() === body) input.value = "";
    input.focus();
    report(known ? "Ghi chú này đã được lưu từ lần gửi trước." : "Đã lưu ghi chú.");
  });
});

refresh.addEventListener("click", () =>
  perform("Đang tải ghi chú…", async () => {
    await loadNotes();
    report("Đã tải lại danh sách.");
  }),
);
// Xoá phiên trên máy này trước, không chờ mạng: người dùng máy chung bấm xong là rời đi được.
logout.addEventListener("click", () =>
  perform("Đang đăng xuất…", async () => {
    const token = session;
    signOut();
    try {
      await request("/v1/logout", {}, token);
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      throw new RequestError(NOT_REVOKED, error.status);
    }
    report("Đã đăng xuất.");
  }),
);
