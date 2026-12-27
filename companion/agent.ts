import type { Page } from "@playwright/test";

import type { CompanionConfig, Role } from "./config.ts";
import { Interrupted, type Control } from "./control.ts";
import { Human } from "./human.ts";
import {
  breakMs,
  createPersona,
  humanInterval,
  msUntilWork,
  nextStretchMs,
  type Rng,
} from "./pacing.ts";
import type { Phase } from "./dock.ts";
import type { PanelState } from "./panel.ts";
import { insideWorkspace } from "./policy.ts";
import { ROLE_LABEL, ROUTINES, type Outcome, type Shared } from "./routines.ts";

export interface AgentDeps {
  window: number;
  role: Role;
  page: Page;
  control: Control;
  config: CompanionConfig;
  shared: Shared;
  rng: Rng;
  signal?(phase: Phase, attention?: Outcome["attention"] | null): void;
  render(state: PanelState): void;
  log(line: string): void;
  /** Chương trình muốn mở lại (vd có Chrome mới) và không có người đang dùng cửa sổ nào. */
  draining(): boolean;
  /** Đứng chờ các cửa sổ khác cùng sẵn sàng mở lại. Trả false nếu việc mở lại bị hoãn và phải làm tiếp. */
  park(): Promise<boolean>;
  timeScale: number;
}

/** Lỗi liên tiếp chừng này lần thì dừng và gọi người, không thử mãi. */
const MAX_FAILURES = 5;
const ENTER_TIMEOUT_MS = 30_000;
/** Trang mở ra mà không phải trang của workspace (vd máy chủ trả 502): chừng này thì tải lại. */
const RELOAD_AFTER_MS = 5_000;
const REST_SLICE_MS = 20_000;
/** Bằng lần giải lao ngắn nhất. */
const LONG_IDLE_MS = 5 * 60_000;
const PAUSE_LABEL = {
  dock: "Dừng từ Dock",
  user: "Tạm dừng",
  all: "Tạm dừng tất cả",
  takeover: "Bạn đang tiếp quản",
  error: "Dừng vì lỗi lặp lại",
} as const;

/** Vòng đời của một cửa sổ: nghỉ ngẫu nhiên → làm một lượt → ghi kết quả → nghỉ. Kết thúc khi dừng hẳn hoặc đủ số lượt. */
export function createAgent(d: AgentDeps) {
  const { control, page, rng, config } = d;
  const persona = createPersona(rng);
  const human = new Human({
    page,
    control,
    workspaceUrl: config.workspaceUrl,
    rng,
    persona,
  });
  const title = `Agent ${d.window} · ${ROLE_LABEL[d.role]}`;
  let status = "Khởi động";
  let detail = "";
  let until: number | null = null;

  const panel = (): PanelState => ({
    title,
    status: control.paused ? PAUSE_LABEL[control.paused] : status,
    detail,
    until: control.paused ? null : until,
    paused: control.paused !== null,
  });
  const show = (text: string, end: number | null = null) => {
    status = text;
    until = end;
    d.render(panel());
  };
  const rest = async (text: string, ms: number) => {
    // So với đồng hồ chứ không cộng dồn: máy ngủ qua đêm thì thời gian ngủ cũng tính là nghỉ.
    const end = Date.now() + ms / d.timeScale;
    d.signal?.("rest");
    show(text, end);
    // Chờ từng đoạn để yêu cầu mở lại không phải đợi hết ca nghỉ dài.
    for (;;) {
      const left = (end - Date.now()) * d.timeScale;
      if (left <= 0 || d.draining()) return;
      await control.wait(Math.min(left, REST_SLICE_MS));
    }
  };
  /** Chờ theo giờ thật (không theo nhịp rút ngắn khi kiểm thử), vẫn ngắt được. */
  const pauseFor = (ms: number) => control.wait(ms * d.timeScale);

  /** Hỏi máy chủ ngay trong trang đăng nhập (đi đúng đường mạng của Chrome); không tải lại trang vì có thể đang có người gõ mật khẩu. */
  const askSignedIn = (): Promise<boolean> =>
    page.evaluate(async () => {
      const res = await fetch("/api/auth/get-session", {
        signal: AbortSignal.timeout(5_000),
      });
      return res.ok && (await res.json()) !== null;
    });

  /** Về đúng workspace; chưa đăng nhập thì chờ người đăng nhập (chương trình không đụng tới mật khẩu). */
  async function enterWorkspace(): Promise<void> {
    const nav = page.getByRole("navigation", { name: /^Điều hướng / });
    const password = page.getByLabel("Mật khẩu");
    let deadline = Date.now() + ENTER_TIMEOUT_MS;
    let reloadAt = Date.now() + RELOAD_AFTER_MS;
    let reason = "kiểm địa chỉ, quyền và máy chủ";
    for (;;) {
      control.check();
      const inside = insideWorkspace(page.url(), config.workspaceUrl);
      if (inside && (await nav.count())) return;
      if (inside && Date.now() < reloadAt) {
        // Trang đang dựng: chờ thêm.
      } else if (await password.count()) {
        await waitForLogin();
        deadline = Date.now() + ENTER_TIMEOUT_MS;
      } else {
        // Trang đang tự chuyển (vừa đăng nhập) hoặc máy chủ chớp mất: thử lại tới khi hết hạn chờ.
        try {
          const res = await human.open(config.workspaceUrl);
          if (res && !res.ok()) reason = `máy chủ trả mã ${res.status()}`;
        } catch (e) {
          if (e instanceof Interrupted) throw e;
          reason = (e as Error).message.split("\n")[0]!;
        }
        reloadAt = Date.now() + RELOAD_AFTER_MS;
      }
      if (Date.now() > deadline)
        throw new Error(`không mở được workspace này (${reason})`);
      await pauseFor(250);
    }
  }

  async function waitForLogin(): Promise<void> {
    d.signal?.("login", null);
    show("Chờ bạn đăng nhập ở một cửa sổ bất kỳ");
    if (d.window === 1) d.log("Hãy đăng nhập X-Workspace ở một cửa sổ bất kỳ.");
    while (!(await control.race(d.shared.signedIn(askSignedIn)))) {
      if (d.draining()) throw new Interrupted();
      await pauseFor(1_000);
      // Không còn ở trang đăng nhập (người vừa đăng nhập ở đây, hoặc trang lỗi): để vòng ngoài mở lại workspace.
      if (!(await page.getByLabel("Mật khẩu").count())) return;
    }
    // Để trang đăng nhập tự chuyển xong rồi mới đi, tránh hai lần chuyển trang đè nhau.
    await pauseFor(1_500);
    // Mọi cửa sổ cùng biết đã đăng nhập một lúc: vào lệch nhau như lúc khởi động.
    await rest("Sắp vào làm", startDelay());
    await human.open(config.workspaceUrl).catch((e: unknown) => {
      // Lỗi tải trang để vòng ngoài thử lại.
      if (e instanceof Interrupted) throw e;
    });
  }

  /** Các cửa sổ bắt đầu lệch nhau; cửa sổ đầu vào ngay để người dùng đăng nhập. */
  const startDelay = () =>
    d.window === 1 ? 0 : humanInterval(rng, { min: 2_000, max: 25_000 });

  const cycle = (): Promise<Outcome> =>
    ROUTINES[d.role]({
      window: d.window,
      page,
      human,
      rng,
      shared: d.shared,
      status: (text) => show(text),
    });

  return {
    panel,
    async run(): Promise<{ cycles: number; needsHuman: number }> {
      let cycles = 0;
      let needsHuman = 0;
      let failures = 0;
      let breakAt = Date.now() + nextStretchMs(rng);
      let pause = startDelay();
      const enough = () =>
        config.maxCycles !== null &&
        (d.shared.cycles.get(d.window) ?? 0) >= config.maxCycles;
      while (!control.stopped && !enough()) {
        try {
          const idleFrom = Date.now();
          // Cửa sổ dừng vì lỗi không có người ngồi trước nên không cản việc mở lại.
          await control.untilActive(
            () => control.paused === "error" && d.draining(),
          );
          if (control.stopped) break;
          // Người giữ cửa sổ lâu cũng là agent đã nghỉ.
          if (Date.now() - idleFrom >= LONG_IDLE_MS)
            breakAt = Date.now() + nextStretchMs(rng);
          if (d.draining()) {
            show("Chờ các cửa sổ khác để mở lại");
            if (await d.park()) break;
            continue;
          }
          // Đang nghỉ mà bị tạm dừng thì khi chạy tiếp làm ngay, không nghỉ lại từ đầu.
          const resting = pause;
          pause = 0;
          if (resting > 0) await rest("Nghỉ giữa hai lượt", resting);
          // Trước khi xét giờ làm: người ngồi máy ngoài giờ vẫn đăng nhập được, và chờ đăng nhập xong thì có thể đã hết giờ.
          await enterWorkspace();
          const off = msUntilWork(rng, new Date(), config.hours);
          if (off > 0) {
            await rest("Ngoài giờ làm việc", off);
            breakAt = Date.now() + nextStretchMs(rng);
            continue;
          }
          if (Date.now() >= breakAt) {
            await rest("Nghỉ giải lao", breakMs(rng));
            breakAt = Date.now() + nextStretchMs(rng);
            // Kiểm lại giờ làm: giải lao xong có thể đã hết ca.
            continue;
          }
          if (d.draining()) continue;
          // Chỉ nhả hội thoại khi bắt đầu lượt mới: trang còn mở nó suốt lúc nghỉ, và người có thể tiếp quản bất cứ lúc nào.
          d.shared.release(d.window);
          d.signal?.("working", null);
          const outcome = await cycle();
          control.check();
          d.signal?.("rest", outcome.attention ?? null);
          failures = 0;
          cycles++;
          d.shared.countCycle(d.window);
          if (outcome.needsHuman) needsHuman++;
          detail = outcome.summary;
          d.log(`${title}: ${outcome.summary}`);
        } catch (e) {
          if (page.isClosed()) break;
          if (e instanceof Interrupted) continue;
          // Hỏng giữa chừng vì người vừa tiếp quản thì không tính là lỗi của agent.
          if (control.interrupted) continue;
          failures++;
          const reason = (e as Error).message.split("\n")[0]!;
          d.log(`${title}: lỗi ${failures}/${MAX_FAILURES}: ${reason}`);
          detail = "lượt vừa rồi bị lỗi, xem terminal";
          if (failures >= MAX_FAILURES) {
            failures = 0;
            control.pause("error");
            continue;
          }
        }
        pause = humanInterval(rng, config.restMs);
      }
      d.shared.release(d.window);
      d.signal?.("done", null);
      show("Đã xong");
      return { cycles, needsHuman };
    },
  };
}
