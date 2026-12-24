/** Agent phải dừng tay ngay: người bấm tạm dừng, tiếp quản, hoặc chương trình đang tắt. */
export class Interrupted extends Error {
  constructor() {
    super("bị ngắt");
    this.name = "Interrupted";
  }
}

/** `user`: bấm Tạm dừng ở cửa sổ này; `all`: dừng tất cả; `takeover`: người chạm vào trang; `error`: lỗi lặp lại. */
export type PauseReason = "user" | "all" | "takeover" | "error";

/**
 * Công tắc của một cửa sổ. Mọi bước của agent đi qua `check` hoặc `wait`, nên tạm dừng có tác dụng ngay giữa chừng. Lượt đang
 * dở bị bỏ; khi chạy tiếp agent bắt đầu lượt mới vì trang có thể đã khác.
 */
export class Control {
  #paused: PauseReason | null = null;
  #stopped = false;
  /** Đã có lần tạm dừng kể từ khi lượt này bắt đầu, dù sau đó đã chạy tiếp: trang có thể đã khác nên lượt phải bỏ. */
  #broken = false;
  #waiters = new Set<() => void>();
  readonly #timeScale: number;
  readonly #onChange: () => void;

  /** `timeScale` > 1 làm mọi khoảng chờ ngắn lại; chỉ dùng khi kiểm thử. */
  constructor(onChange: () => void = () => {}, timeScale = 1) {
    this.#onChange = onChange;
    this.#timeScale = timeScale;
  }

  get paused(): PauseReason | null {
    return this.#paused;
  }

  get stopped(): boolean {
    return this.#stopped;
  }

  /** Lượt đang chạy phải bỏ. */
  get interrupted(): boolean {
    return this.#broken || this.#paused !== null || this.#stopped;
  }

  #notify() {
    for (const wake of [...this.#waiters]) wake();
    this.#onChange();
  }

  pause(reason: PauseReason) {
    if (this.#stopped || this.#paused === reason) return;
    this.#paused = reason;
    this.#broken = true;
    this.#notify();
  }

  resume() {
    if (this.#paused === null) return;
    this.#paused = null;
    this.#notify();
  }

  stop() {
    if (this.#stopped) return;
    this.#stopped = true;
    this.#notify();
  }

  check() {
    if (this.interrupted) throw new Interrupted();
  }

  /** Chờ `ms` tính theo nhịp người; ném `Interrupted` ngay khi bị tạm dừng hoặc dừng hẳn. */
  async wait(ms: number): Promise<void> {
    this.check();
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.#waiters.delete(done);
        resolve();
      };
      const timer = setTimeout(done, ms / this.#timeScale);
      this.#waiters.add(done);
    });
    this.check();
  }

  /** Chờ một việc của trình duyệt nhưng ném `Interrupted` ngay khi bị ngắt, không đợi việc đó hết hạn. */
  async race<T>(work: Promise<T>): Promise<T> {
    let wake!: () => void;
    const cut = new Promise<never>((_, reject) => {
      wake = () => {
        if (this.interrupted) reject(new Interrupted());
      };
    });
    this.#waiters.add(wake);
    wake();
    try {
      return await Promise.race([work, cut]);
    } finally {
      this.#waiters.delete(wake);
    }
  }

  /**
   * Chờ tới khi được chạy tiếp hoặc dừng hẳn, rồi mở lượt mới; trả về ngay nếu không tạm dừng. `giveUp` trả true thì thôi chờ
   * dù vẫn đang tạm dừng (được hỏi lại mỗi nửa giây).
   */
  async untilActive(giveUp: () => boolean = () => false): Promise<void> {
    while (this.#paused !== null && !this.#stopped) {
      if (giveUp()) return;
      await new Promise<void>((resolve) => {
        const wake = () => {
          clearTimeout(timer);
          this.#waiters.delete(wake);
          resolve();
        };
        const timer = setTimeout(wake, 500);
        this.#waiters.add(wake);
      });
    }
    this.#broken = false;
  }
}
