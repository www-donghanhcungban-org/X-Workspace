"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { callAuth } from "./auth-form.tsx";
import { Button } from "./ui/button.tsx";

export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      tone="ghost"
      busy={busy}
      className="shrink-0 text-muted max-lg:-mr-3 lg:justify-start lg:px-3"
      onClick={async () => {
        setBusy(true);
        // Chỉ rời trang khi máy chủ đã huỷ phiên; lỗi thì để người dùng bấm lại.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- cố ý tải lại cả trang để bỏ trạng thái phiên cũ
        if ((await callAuth("sign-out", {})) === null) window.location.assign("/dang-nhap");
        else setBusy(false);
      }}
    >
      <LogOut className="size-4" aria-hidden /> Đăng xuất
    </Button>
  );
}
