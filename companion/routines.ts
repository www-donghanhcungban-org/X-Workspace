import type { Locator, Page } from "@playwright/test";

import type { Role } from "./config.ts";
import { PAGE_TIMEOUT_MS, type Human } from "./human.ts";
import type { Rng } from "./pacing.ts";
import { PROPOSE_BUTTON, SYNC_BUTTON } from "./policy.ts";

/** Khoảng cách giữa hai lần hỏi máy chủ xem người dùng đã đăng nhập chưa. */
const LOGIN_POLL_MS = 5_000;
/** Quá hạn này thì coi như chưa hỏi được và hỏi lại. */
const LOGIN_ASK_MS = 8_000;
const AI_PAUSE_MS = 30 * 60_000;
const MAX_AI_FAILURES = 3;

/** Trí nhớ chung của các cửa sổ trong một phiên: chống hai agent cùng làm một việc và chống đọc lại mục đã xem. */
export class Shared {
  /** Hội thoại đang có cửa sổ giữ: địa chỉ → số cửa sổ. */
  readonly claims = new Map<string, number>();
  /** Mục đã xem: khoá → dấu vân tay nội dung; nội dung đổi (có tin mới) thì xem lại. */
  readonly #seen = new Map<string, string>();
  readonly #syncedAt = new Map<string, number>();
  /** AI đang tắt, hết ngân sách hoặc hỏng với nhiều hội thoại: tới mốc này mới nhờ lại. */
  aiPausedUntil = 0;
  /** Hội thoại mà mô hình vừa lỗi: số lần và mốc được thử lại. */
  readonly #aiFailures = new Map<string, { count: number; retryAt: number }>();
  /** Các hội thoại lỗi liên tiếp, chưa có lần nào thành công xen giữa. */
  readonly #aiStreak = new Set<string>();
  /** Lỗi ngay trước lần nghỉ chung gần nhất, chưa biết là lỗi riêng hay AI hỏng chung. */
  readonly #aiSuspects = new Set<string>();
  /** Đã lỗi trong khi AI vẫn soạn được cho hội thoại khác: lỗi là của riêng nó. */
  readonly #aiOwnFault = new Set<string>();
  /** Số lượt đã làm của từng cửa sổ, giữ qua các lần mở lại Chrome. */
  readonly cycles = new Map<number, number>();
  #login: { at: number; answer: Promise<boolean> } | null = null;
  /** Cửa sổ người dùng đã tự đóng: mở lại Chrome thì không mở lại các cửa sổ này. */
  readonly closedByUser = new Set<number>();
  readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  isNew(key: string, content: string): boolean {
    return this.#seen.get(key) !== content;
  }

  markSeen(key: string, content: string) {
    this.#seen.delete(key);
    this.#seen.set(key, content);
    // Chạy nhiều ngày không được phình mãi: bỏ mục lâu nhất.
    if (this.#seen.size > 5_000)
      this.#seen.delete(this.#seen.keys().next().value!);
  }

  /** Bỏ dấu đã xem khi việc đọc bị ngắt giữa chừng. */
  forget(key: string) {
    this.#seen.delete(key);
  }

  /**
   * Mô hình lỗi với một hội thoại. Một hội thoại hỏng (vd nội dung bị nhà cung cấp chặn) không được làm ngừng việc của các hội
   * thoại khác, nên chỉ nó bị lùi giờ, lần sau lâu gấp đôi. Hai hội thoại khác nhau lỗi liên tiếp thì có thể AI hỏng chung: nghỉ
   * chung và chưa tính lỗi cho hội thoại nào. Hết nghỉ, hội thoại khác được thử trước; nó thành công thì lỗi là của riêng hai hội
   * thoại kia (tính ở `aiWorked`), nó cũng lỗi thì đúng là hỏng chung.
   * Trả true nếu nên thôi thử hội thoại này và để người trả lời.
   */
  aiFailed(key: string): boolean {
    const before = this.#aiFailures.get(key)?.count ?? 0;
    if (before + 1 >= MAX_AI_FAILURES) {
      this.#aiFailures.delete(key);
      this.#aiStreak.delete(key);
      this.#aiOwnFault.delete(key);
      return true;
    }
    // Đã có bằng chứng là lỗi riêng thì lần này không nói gì về AI nói chung.
    if (!this.#aiOwnFault.has(key)) this.#aiStreak.add(key);
    if (this.#aiStreak.size >= 2) {
      this.pauseAi();
      for (const k of this.#aiStreak) {
        this.#aiFailures.set(k, {
          count: 0,
          retryAt: this.aiPausedUntil + AI_PAUSE_MS,
        });
        this.#aiSuspects.add(k);
      }
      this.#aiStreak.clear();
      return false;
    }
    this.#aiFailures.set(key, {
      count: before + 1,
      retryAt: this.now() + AI_PAUSE_MS * 2 ** before,
    });
    return false;
  }

  pauseAi() {
    this.aiPausedUntil = this.now() + AI_PAUSE_MS;
  }

  get aiPaused(): boolean {
    return this.now() < this.aiPausedUntil;
  }

  /** Mô hình vừa soạn được nháp: bằng chứng là AI đang chạy. Máy chủ từ chối thì không tính, vì có thể chưa hề gọi mô hình. */
  aiWorked(key: string) {
    this.#aiStreak.clear();
    this.#aiSuspects.delete(key);
    for (const k of this.#aiSuspects) {
      const f = this.#aiFailures.get(k);
      if (f) f.count++;
    }
    this.#aiSuspects.clear();
    this.#aiFailures.delete(key);
    this.#aiOwnFault.delete(key);
    for (const k of this.#aiFailures.keys()) this.#aiOwnFault.add(k);
  }

  aiReady(key: string): boolean {
    return this.now() >= (this.#aiFailures.get(key)?.retryAt ?? 0);
  }

  countCycle(window: number) {
    this.cycles.set(window, (this.cycles.get(window) ?? 0) + 1);
  }

  /** Mọi cửa sổ dùng chung một câu hỏi "đã đăng nhập chưa" mỗi vài giây, để không chạm giới hạn tần suất của máy chủ. */
  signedIn(ask: () => Promise<boolean>): Promise<boolean> {
    if (this.#login !== null && this.now() - this.#login.at < LOGIN_POLL_MS)
      return this.#login.answer;
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("quá giờ")), LOGIN_ASK_MS);
    });
    const login = {
      at: this.now(),
      answer: Promise.race([ask(), late])
        .catch(() => {
          // Hỏi không được (mất mạng, trang của cửa sổ này đang lỗi): không phải câu trả lời cho các cửa sổ khác.
          if (this.#login === login) this.#login = null;
          return false;
        })
        .finally(() => clearTimeout(timer)),
    };
    this.#login = login;
    return login.answer;
  }

  claim(key: string, window: number): boolean {
    const holder = this.claims.get(key);
    if (holder !== undefined && holder !== window) return false;
    this.claims.set(key, window);
    return true;
  }

  release(window: number) {
    for (const [key, holder] of this.claims)
      if (holder === window) this.claims.delete(key);
  }

  /** Giữ lượt đồng bộ cho một tài khoản nếu chưa ai đồng bộ gần đây. */
  takeSync(account: string, minGapMs: number): boolean {
    const last = this.#syncedAt.get(account);
    if (last !== undefined && this.now() - last < minGapMs) return false;
    this.#syncedAt.set(account, this.now());
    return true;
  }
}

/** Kết quả một lượt. `needsHuman`: có việc chờ người quyết. Không chứa tên hay nội dung của khách (được in ra terminal). */
export type Attention = "draft" | "reply" | "inbox" | "post" | "ai";
export interface Outcome {
  attention?: Attention;
  summary: string;
  needsHuman: boolean;
}

export interface RoutineContext {
  window: number;
  page: Page;
  human: Human;
  rng: Rng;
  shared: Shared;
  status(text: string): void;
}

/** Mô hình cục bộ có thể mất cả phút để soạn. */
const PROPOSE_TIMEOUT_MS = 120_000;
/** Máy chủ tự đồng bộ mỗi 5 phút; agent không bấm dày hơn thế. */
const SYNC_GAP_MS = 5 * 60_000;
const MAX_ITEMS = 6;
/** Mỗi lượt lật tối đa chừng này trang danh sách hội thoại (30 hội thoại một trang). */
const MAX_LIST_PAGES = 5;

/** Lời nhắn của máy chủ (src/ai/labels.ts) khi AI chắc chắn chưa dùng được cho cả workspace. */
export const AI_UNAVAILABLE =
  /^(AI chưa được bật|Workspace chưa cho phép gửi dữ liệu tới AI|Đã hết ngân sách gọi AI)/;
/** Lời nhắn khi một lần gọi mô hình hỏng: có thể do riêng hội thoại đó. */
export const AI_CALL_FAILED =
  /^(Mô hình AI phản hồi quá chậm|Không gọi được mô hình AI)/;
/** Lời nhắc của ứng dụng khi tin cuối là của mình (`NEEDS_HUMAN_LABEL.no_pending_incoming`). */
export const NOTHING_WAITING = "Không có tin khách nào đang chờ trả lời";
/** Trạng thái bài đăng cần người kiểm (nhãn ở trang Đăng bài). */
const BAD_POST = /^(Lỗi|Đăng được một phần|Chưa rõ đã đăng chưa)/;

async function openSection(c: RoutineContext, name: string): Promise<void> {
  c.status(`Mở mục ${name}`);
  const { page, human } = c;
  // Đang ở sẵn mục này thì đây là tải lại, như người bấm F5.
  await human.click(
    page
      .getByRole("navigation", { name: /^Điều hướng / })
      .getByRole("link", { name, exact: true }),
  );
  await human.control.race(
    page
      .getByRole("heading", { level: 1, name, exact: true })
      .waitFor({ timeout: PAGE_TIMEOUT_MS }),
  );
}

/** Đọc các mục chưa xem trong danh sách, từ trên xuống; trả số mục đã đọc. */
async function readNew(
  c: RoutineContext,
  kind: string,
  items: Locator,
): Promise<number> {
  const texts = await items.allInnerTexts();
  let read = 0;
  for (const [i, text] of texts.entries()) {
    if (read >= MAX_ITEMS) break;
    const key = `${kind}:${text}`;
    if (!c.shared.isNew(key, "")) continue;
    // Đánh dấu trước khi đọc để cửa sổ cùng vai không đọc trùng.
    c.shared.markSeen(key, "");
    try {
      await c.human.read(items.nth(i), text);
    } catch (e) {
      c.shared.forget(key);
      throw e;
    }
    read++;
  }
  return read;
}

interface Row {
  path: string;
  text: string;
}

/** Khoá nhớ "đã đọc nội dung này nhưng chưa nhờ được AI". */
const waitingKey = (path: string) => `cho-ai:${path}`;

/** Tìm hội thoại cần xem, từ trang đầu; hết mục mới thì lật sang trang kế như người cuộn tiếp danh sách. */
async function findFresh(c: RoutineContext): Promise<Row[]> {
  const { page, human, shared } = c;
  for (let n = 1; ; n++) {
    await human.hesitate(800, 3_000);
    const rows = await page
      .getByRole("list", { name: "Danh sách hội thoại" })
      .getByRole("link")
      .evaluateAll((links) =>
        links.map((a) => ({
          path: a.getAttribute("href") ?? "",
          // Chữ chỉ hiện tới phút; thêm mốc đầy đủ để hai tin trong cùng một phút vẫn khác nhau.
          text: `${a.textContent} ${a.querySelector("time")?.dateTime ?? ""}`,
        })),
      );
    const fresh = rows.filter(
      (r) =>
        shared.isNew(r.path, r.text) &&
        shared.aiReady(r.path) &&
        // AI đang nghỉ thì không mở lại hội thoại đã đọc, để còn tới lượt các hội thoại khác.
        !(shared.aiPaused && !shared.isNew(waitingKey(r.path), r.text)) &&
        (shared.claims.get(r.path) ?? c.window) === c.window,
    );
    const more = page.getByRole("main").getByRole("link", {
      name: "Tải thêm",
      exact: true,
    });
    if (fresh.length > 0 || n >= MAX_LIST_PAGES || !(await more.count()))
      return fresh;
    const from = page.url();
    await human.click(more);
    await human.control.race(
      page.waitForURL((u) => u.href !== from, { timeout: PAGE_TIMEOUT_MS }),
    );
  }
}

/** Soạn nháp: tìm hội thoại chưa xem, đọc, nhờ AI gợi ý nháp rồi để người duyệt. Không bao giờ gửi. */
async function replies(c: RoutineContext): Promise<Outcome> {
  const { page, human, shared, rng } = c;
  await openSection(c, "Hội thoại");
  c.status("Xem danh sách hội thoại");
  const fresh = await findFresh(c);
  // Thường làm từ trên xuống, thỉnh thoảng chọn mục kế.
  const at = rng() < 0.8 ? 0 : Math.floor(rng() * Math.min(3, fresh.length));
  const pick = fresh[at];
  if (!pick || !shared.claim(pick.path, c.window))
    return { summary: "không có hội thoại mới", needsHuman: false };

  c.status("Mở hội thoại");
  await human.click(page.locator(`main a[href="${pick.path}"]`));
  await human.control.race(
    page.waitForURL((u) => u.pathname === pick.path, {
      timeout: PAGE_TIMEOUT_MS,
    }),
  );
  const messages = page
    .getByRole("list", { name: "Tin nhắn", exact: true })
    .getByRole("listitem");
  // Vùng này chỉ có sau khi trang hội thoại dựng xong.
  await human.control.race(
    page
      .getByRole("link", { name: "← Hội thoại" })
      .waitFor({ timeout: PAGE_TIMEOUT_MS }),
  );
  c.status("Đọc hội thoại");
  const count = await messages.count();
  for (let i = Math.max(0, count - MAX_ITEMS); i < count; i++)
    await human.read(messages.nth(i));

  const done = (
    summary: string,
    needsHuman = false,
    attention: Attention = "reply",
  ): Outcome => {
    shared.markSeen(pick.path, pick.text);
    return {
      summary,
      needsHuman,
      attention: needsHuman ? attention : undefined,
    };
  };
  /** Không đánh dấu đã xem: AI dùng lại được thì thử lại. */
  const later = (summary: string): Outcome => {
    shared.markSeen(waitingKey(pick.path), pick.text);
    return { summary, needsHuman: true, attention: "ai" };
  };
  // Chỉ tìm trong khung của ứng dụng: tin của khách có thể chứa đúng câu này.
  const nothingWaiting = page
    .getByRole("region", { name: "Cần xem trước khi trả lời" })
    .getByRole("listitem")
    .filter({ hasText: NOTHING_WAITING });
  if (await nothingWaiting.count())
    return done("đã đọc, không có tin nào chờ trả lời");
  const draft = page.getByLabel(/^Nháp \(phiên bản \d+\)$/);
  if (await draft.count())
    return done("đã có nháp chờ người duyệt", true, "draft");
  const propose = page.getByRole("button", {
    name: PROPOSE_BUTTON,
    exact: true,
  });
  if (!(await propose.count()))
    return done("tài khoản này không có quyền soạn trả lời", true);
  if (shared.aiPaused) return later("đã đọc, AI đang tạm nghỉ");

  c.status("Suy nghĩ");
  await human.hesitate(2_000, 8_000);
  c.status("Nhờ AI soạn nháp");
  const reply = page
    .locator("form")
    .filter({ hasText: /Nhờ AI gợi ý nháp|AI đang soạn/ })
    .getByRole("status")
    .filter({ hasText: /\S/ });
  await human.click(propose);
  await human.control.race(
    draft
      .or(reply)
      .first()
      .waitFor({ state: "visible", timeout: PROPOSE_TIMEOUT_MS }),
  );
  if (await draft.count()) {
    shared.aiWorked(pick.path);
    c.status("Đọc lại nháp");
    await human.read(draft, await draft.inputValue());
    return done("đã soạn nháp, chờ người duyệt", true, "draft");
  }
  const answer = (await reply.first().innerText()).trim();
  if (AI_UNAVAILABLE.test(answer)) {
    shared.pauseAi();
    return later("AI chưa dùng được, tạm nghỉ 30 phút");
  }
  if (AI_CALL_FAILED.test(answer))
    return shared.aiFailed(pick.path)
      ? done("AI lỗi nhiều lần với hội thoại này, cần người trả lời", true)
      : later("AI lỗi với hội thoại này, sẽ thử lại sau");
  return done("AI không soạn được, cần người trả lời", true);
}

/** Trực hộp thư: đồng bộ một tài khoản, rồi đọc tin chưa xử lý. Không tự đánh dấu đã xử lý. */
async function inbox(c: RoutineContext): Promise<Outcome> {
  const { page, human, shared } = c;
  await openSection(c, "Hộp thư");
  const buttons = page.getByRole("button", { name: SYNC_BUTTON });
  const names = await buttons.evaluateAll((all) =>
    all.map((b) => b.getAttribute("aria-label") ?? ""),
  );
  // Hai tài khoản có thể trùng tên hiển thị: kèm thứ tự để mỗi tài khoản có lượt riêng.
  const due = names.findIndex((name, i) =>
    shared.takeSync(
      `${names.slice(0, i).filter((n) => n === name).length}:${name}`,
      SYNC_GAP_MS,
    ),
  );
  if (due >= 0) {
    c.status("Đồng bộ tin mới");
    const button = buttons.nth(due);
    await human.click(button);
    await human.control.race(
      button
        .locator("xpath=ancestor::form[1]")
        .getByRole("status")
        .filter({ hasText: /\S/ })
        .first()
        .waitFor({ timeout: PAGE_TIMEOUT_MS }),
    );
  }
  c.status("Lọc tin chưa xử lý");
  await human.click(
    page
      .getByRole("navigation", { name: "Bộ lọc hộp thư" })
      .getByRole("link", { name: "Chưa xử lý", exact: true }),
  );
  await human.control.race(
    page.waitForURL((u) => u.searchParams.get("status") === "open", {
      timeout: PAGE_TIMEOUT_MS,
    }),
  );
  c.status("Đọc tin chưa xử lý");
  const n = await readNew(
    c,
    "inbox",
    page.getByRole("list", { name: "Danh sách tin" }).getByRole("listitem"),
  );
  return n > 0
    ? {
        summary: `đã đọc ${n} tin chưa xử lý`,
        attention: "inbox",
        needsHuman: true,
      }
    : { summary: "không có tin mới", needsHuman: false };
}

/** Trông bài đăng: đọc bài mới và báo bài lỗi. Không đăng, không sửa. */
async function posts(c: RoutineContext): Promise<Outcome> {
  await openSection(c, "Đăng bài");
  const items = c.page
    .getByRole("list", { name: "Danh sách bài đăng" })
    .getByRole("listitem");
  c.status("Kiểm bài đăng");
  // Trạng thái là đoạn cuối của mỗi bài; không so trên cả bài vì nội dung bài cũng có thể bắt đầu bằng "Lỗi".
  const states = await items
    .locator("xpath=./p[last()]")
    .evaluateAll((all) => all.map((p) => (p.textContent ?? "").trim()));
  const bad = states.filter((s) => BAD_POST.test(s)).length;
  const n = await readNew(c, "posts", items);
  return bad > 0
    ? {
        summary: `${bad} bài cần người kiểm`,
        attention: "post",
        needsHuman: true,
      }
    : { summary: `đã xem ${n} bài mới, không có lỗi`, needsHuman: false };
}

export const ROUTINES: Record<Role, (c: RoutineContext) => Promise<Outcome>> = {
  replies,
  inbox,
  posts,
};

export const ROLE_LABEL: Record<Role, string> = {
  replies: "Soạn nháp",
  inbox: "Trực hộp thư",
  posts: "Trông bài đăng",
};
