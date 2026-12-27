"use client";

import { Button } from "../components/ui/button.tsx";

export default function ErrorPage({ retry }: { error: Error; retry: () => void }) {
  return (
    <main className="grid min-h-dvh place-content-center gap-4 px-4 text-center">
      <h1 className="font-title text-heading font-semibold">Trang này đang gặp lỗi</h1>
      <p className="text-muted">Dữ liệu của bạn không bị mất. Hãy thử tải lại.</p>
      <Button className="mx-auto" onClick={retry}>
        Tải lại
      </Button>
    </main>
  );
}
