/**
 * Agent được bấm những gì. Danh sách CHO PHÉP, không phải danh sách cấm: nút không có ở đây (Yêu cầu gửi, Bỏ nháp, Đánh dấu
 * đã xử lý, Xoá…) thì agent không bấm được, kể cả khi mã điều phối có lỗi. Gửi tin và mọi quyết định thuộc về người.
 */
export const PROPOSE_BUTTON = "Nhờ AI gợi ý nháp";
export const SYNC_BUTTON = /^Đồng bộ \S/;

export interface Target {
  tag: string;
  /** Tên hiển thị: `aria-label` nếu có, không thì chữ trong phần tử. */
  name: string;
  /** Địa chỉ tuyệt đối của liên kết; null nếu không phải liên kết. */
  href: string | null;
}

/** Trang nằm trong đúng workspace đã chọn. */
export function insideWorkspace(href: string, workspaceUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  const here = url.origin + url.pathname;
  return here === workspaceUrl || here.startsWith(`${workspaceUrl}/`);
}

export function mayClick(target: Target, workspaceUrl: string): boolean {
  if (target.tag === "A")
    return target.href !== null && insideWorkspace(target.href, workspaceUrl);
  if (target.tag === "BUTTON")
    return target.name === PROPOSE_BUTTON || SYNC_BUTTON.test(target.name);
  return false;
}
