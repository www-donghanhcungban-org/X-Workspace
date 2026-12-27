import type { ReactNode } from "react";
import type { Tone } from "../../resources/define.ts";

const TONES: Record<Tone, string> = {
  neutral: "bg-accent-soft text-ink",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};

/** Nhãn trạng thái: luôn có chữ, màu chỉ nhấn thêm nên người không phân biệt được màu vẫn đọc được. */
export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-block rounded-badge px-2 text-small font-medium ${TONES[tone]}`}>{children}</span>;
}
