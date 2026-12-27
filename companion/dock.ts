import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Role } from "./config.ts";
import type { Control } from "./control.ts";
import type { Attention } from "./routines.ts";

const natural = z.number().int().nonnegative().max(2_147_483_647);
export const totalsSchema = z.strictObject({
  inbox: natural,
  drafts: natural,
  uncertain: natural.nullable(),
  posts: natural,
  hermes: natural.nullable(),
  calls: natural.nullable(),
  limit: natural.nullable(),
});
export type Totals = z.infer<typeof totalsSchema>;
const envelope = {
  session: z.uuid(),
  request: z.number().int().positive(),
  seq: natural,
};
const command = z.discriminatedUnion("kind", [
  z.strictObject({
    ...envelope,
    kind: z.literal("take"),
    id: z.number().int().min(1).max(8),
    rev: natural,
  }),
  z.strictObject({ ...envelope, kind: z.enum(["pause", "resume", "grid"]) }),
]);

export type Phase = "starting" | "login" | "rest" | "working" | "done";
export interface DockTarget {
  id: number;
  role: Role;
  control: Control;
  inside(): boolean;
  focus(): Promise<boolean>;
}
interface Slot extends DockTarget {
  rev: number;
  phase: Phase;
  attention: Attention | null;
}
type Result = "ok" | "stale" | "held" | "manual";
export interface Snapshot {
  session: string;
  seq: number;
  overlap: boolean;
  totals: Totals | null;
  ack: { request: number; result: Result } | null;
  slots: {
    id: number;
    role: Role;
    rev: number;
    state: string;
    attention: Attention | null;
    canTake: boolean;
  }[];
}

/** Mỗi phiên Chrome có một mã mới. Chỉ xuất các trường định kiểu, không xuất URL, PanelState hoặc nhật ký. */
export class Dock {
  readonly session = randomUUID();
  readonly #slots = new Map<number, Slot>();
  #seq = 0;
  #last = 0;
  #pending = false;
  #closed = false;
  #ack: Snapshot["ack"] = null;
  #totals: Totals | null = null;
  readonly #emit: (s: Snapshot) => void;
  readonly #grid: () => Promise<void>;
  readonly #overlap: boolean;
  constructor(
    emit: (s: Snapshot) => void,
    grid: () => Promise<void>,
    overlap = false,
  ) {
    this.#emit = emit;
    this.#grid = grid;
    this.#overlap = overlap;
  }
  add(target: DockTarget) {
    this.#slots.set(target.id, {
      ...target,
      rev: 0,
      phase: "starting",
      attention: null,
    });
    this.changed(target.id);
  }
  changed(id: number, phase?: Phase, attention?: Attention | null) {
    const s = this.#slots.get(id);
    if (!s || this.#closed) return;
    s.rev++;
    if (phase) s.phase = phase;
    if (attention !== undefined) s.attention = attention;
    if (!s.inside() || s.control.paused === "takeover" || s.control.stopped)
      s.attention = null;
    if (s.control.stopped) this.#slots.delete(id);
    this.#publish();
  }
  totals(value: Totals | null) {
    this.#totals = value;
    this.#publish();
  }
  #canTake(s: Slot) {
    return (
      s.inside() &&
      !s.control.stopped &&
      s.phase !== "done" &&
      s.phase !== "login" &&
      s.phase !== "starting" &&
      s.control.paused !== "takeover" &&
      s.control.paused !== "error" &&
      s.control.paused !== "user"
    );
  }
  #publish() {
    if (this.#closed) return;
    this.#emit({
      session: this.session,
      seq: ++this.#seq,
      overlap: this.#overlap,
      totals: this.#totals,
      ack: this.#ack,
      slots: Array.from(this.#slots.values(), (s) => ({
        id: s.id,
        role: s.role,
        rev: s.rev,
        state: s.control.paused ?? s.phase,
        attention: s.attention,
        canTake: this.#canTake(s),
      })),
    });
  }
  async receive(raw: unknown) {
    const parsed = command.safeParse(raw);
    if (!parsed.success || this.#closed) return;
    const c = parsed.data;
    if (c.session !== this.session || c.request <= this.#last || this.#pending)
      return;
    this.#last = c.request;
    this.#pending = true;
    let result: Result = "stale";
    try {
      if (c.kind === "take") {
        const s = this.#slots.get(c.id);
        if (s && s.rev === c.rev && c.seq <= this.#seq && this.#canTake(s)) {
          // Dừng đồng bộ trước lần await đầu tiên. Không tự trả quyền nếu đích thay đổi giữa chừng.
          s.control.pause("takeover");
          const rev = s.rev;
          const current = () =>
            !this.#closed &&
            this.#slots.get(c.id) === s &&
            s.rev === rev &&
            s.inside() &&
            s.control.paused === "takeover";
          result = "held";
          if ((await s.control.waitForIdle(2500)) && current()) {
            const visible = await s.focus();
            if (current()) result = visible ? "ok" : "manual";
          }
        }
      } else if (c.seq === this.#seq) {
        if (c.kind === "grid") await this.#grid();
        else
          for (const s of this.#slots.values()) {
            if (c.kind === "pause" && !s.control.paused && s.phase !== "done")
              s.control.pause("dock");
            if (c.kind === "resume" && s.control.paused === "dock")
              s.control.resume();
          }
        result = "ok";
      }
    } catch {
      result = "manual";
    } finally {
      this.#pending = false;
      this.#ack = { request: c.request, result };
      this.#publish();
    }
  }
  close() {
    this.#closed = true;
    // Đóng thanh không chạy lại agent. Người dùng vẫn có thể tiếp tục trong Chrome.
    for (const s of this.#slots.values())
      if (s.control.paused === "dock") s.control.pause("all");
    this.#slots.clear();
  }
}
