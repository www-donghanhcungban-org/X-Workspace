import type { DecisionView } from "@/src/knowledge/service";

// Cùng dữ liệu hiển thị cho trang ban đầu và biên nhận, không gửi ID bằng chứng.
export function decisionEntry({
  id,
  text,
  status,
  decidedAt,
  sourceLabel,
  sourceMissing,
}: DecisionView) {
  return { id, text, status, decidedAt, sourceLabel, sourceMissing };
}
export type DecisionEntry = ReturnType<typeof decisionEntry>;
export type SavedDecision = { entry: DecisionEntry; replaces: string };
