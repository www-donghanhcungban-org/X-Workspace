import type { ComponentProps } from "react";

const TONES = {
  primary: "bg-accent text-on-accent hover:bg-accent-hover",
  quiet: "border border-line bg-surface hover:bg-accent-soft",
  /** Nút lặp ở từng hàng: không viền để dữ liệu nổi hơn nút. */
  // Vòng tiêu điểm vẽ vào trong: nút này nằm sát mép hàng cuối của bảng, vẽ ra ngoài thì bị khung cuộn cắt.
  ghost: "hover:bg-accent-soft focus-visible:-outline-offset-2",
  danger: "bg-danger text-on-danger hover:bg-danger-hover",
} as const;

export const buttonClass = (tone: keyof typeof TONES = "primary"): string =>
  `inline-flex min-h-control items-center justify-center gap-2 rounded-control px-4 font-medium motion-safe:transition disabled:opacity-50 ${TONES[tone]}`;

interface Props extends ComponentProps<"button"> {
  tone?: keyof typeof TONES;
  /** Đang gửi: khoá nút để không gửi hai lần. */
  busy?: boolean;
}

export function Button({ tone, busy = false, disabled, className = "", type = "button", ...rest }: Props) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`${buttonClass(tone)} ${className}`}
    />
  );
}
