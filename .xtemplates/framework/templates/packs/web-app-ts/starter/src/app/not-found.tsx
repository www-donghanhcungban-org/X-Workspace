import Link from "next/link";
import { buttonClass } from "../components/ui/button.tsx";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-content-center gap-4 px-4 text-center">
      <h1 className="font-title text-heading font-semibold">Không tìm thấy trang</h1>
      <p className="text-muted">Địa chỉ sai, hoặc bạn không có quyền xem.</p>
      <Link href="/" className={`${buttonClass()} mx-auto`}>
        Về trang đầu
      </Link>
    </main>
  );
}
