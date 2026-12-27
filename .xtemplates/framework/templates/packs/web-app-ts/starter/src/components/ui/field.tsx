import { type ComponentProps, useId } from "react";

const BOX = "w-full min-h-control rounded-control border border-control bg-surface px-3 py-1 aria-invalid:border-danger";

type Shared = {
  optionalMark?: boolean;
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  optional?: boolean | undefined;
};
type Props = Shared &
  (
    | ({ as?: "input" } & ComponentProps<"input">)
    | ({ as: "textarea" } & ComponentProps<"textarea">)
    | ({ as: "select"; options: Readonly<Record<string, string>> } & ComponentProps<"select">)
  );

/** Một ô nhập kèm nhãn, lời nhắc và lỗi; lỗi luôn được nối với ô để trình đọc màn hình đọc cùng lúc. */
export function Field({ label, hint, error, optional, optionalMark = true, ...control }: Props) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  const shared = {
    id,
    className: BOX,
    required: !optional,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": described || undefined,
  };
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
        {optional && optionalMark ? <span className="font-normal text-muted"> (không bắt buộc)</span> : null}
      </label>
      <Control control={control} shared={shared} />
      {hint ? (
        <p id={`${id}-hint`} className="text-small text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-small text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type ControlProps = Props extends infer P ? (P extends unknown ? Omit<P, keyof Shared> : never) : never;

function Control({ control, shared }: { control: ControlProps; shared: object }) {
  if (control.as === "textarea") {
    const { as: kind, ...rest } = control;
    void kind; // không chuyển `as` xuống thẻ DOM
    return <textarea rows={3} {...rest} {...shared} />;
  }
  if (control.as === "select") {
    const { as: kind, options, ...rest } = control;
    void kind; // không chuyển `as` xuống thẻ DOM
    return (
      <select {...rest} {...shared}>
        {Object.entries(options).map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    );
  }
  const { as: kind, ...rest } = control;
  void kind; // không chuyển `as` xuống thẻ DOM
  return <input {...rest} {...shared} />;
}
