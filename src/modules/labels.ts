/** Tên và mô tả hiển thị của module; khoá phải khớp `MODULES` (có test chống lệch). */
export const MODULE_LABEL: Record<string, { name: string; about: string }> = {
  "core.inbox": { name: "Hộp thư", about: "Nhận và trả lời tin nhắn." },
  "core.posts": { name: "Đăng bài", about: "Lên lịch và đăng bài." },
  "core.evidence": {
    name: "Kho bằng chứng",
    about: "Lưu tài liệu và tin để tra cứu.",
  },
  "core.projects": { name: "Dự án", about: "Gom tài liệu theo dự án." },
  "core.search": { name: "Tìm kiếm", about: "Tìm và hỏi đáp có trích dẫn." },
  "retail.stores": {
    name: "Bán lẻ: cửa hàng và dữ liệu bán hàng",
    about:
      "Danh mục cửa hàng, phạm vi theo vùng và nhập CSV doanh số, tồn kho. Dữ liệu đã nhập được giữ lại khi tắt.",
  },
};
