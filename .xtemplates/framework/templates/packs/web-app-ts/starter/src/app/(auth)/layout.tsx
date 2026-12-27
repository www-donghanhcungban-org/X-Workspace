import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-12">
      <div className="w-full max-w-md rounded-panel border border-line bg-surface p-panel shadow-panel">{children}</div>
    </main>
  );
}
