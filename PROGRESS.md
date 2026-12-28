# PROGRESS.md — X-Workspace

## Đang làm

- **2026-12-28**. T-677, D-198 xử lý AUD-CODE-067 mở từ review #248. Chỉ đưa biên nhận lưu thành công về ô soạn; không gọi lại trang trong nền. Giữ bản xác nhận khi mất đường đọc, sửa tiếp dùng cùng ID và phiên bản mới nhất đã xác nhận, khóa gửi mới gắn ngữ cảnh người đã nhìn, kiểm lại tại server. Kiểm `npm run e2e -- e2e/conversations.spec.ts --workers=2` trên Chromium desktop và mobile với PostgreSQL thử; chưa gửi tin thật.

- **2026-12-28**. #245 và #246 đã nhập vào main. D-195 bổ sung biên thời gian cho AC-RM-12: POST SocialAPI không thử lại sớm khi Retry-After vượt ngân sách. Kiểm qua điểm gọi gửi tin với transport giả: `npx vitest run tests/providers/send.test.ts tests/providers/socialapi`. GET vẫn theo hợp đồng F-002/AC-07 đã khóa, chưa thay đổi hành vi. Chưa thử với tài khoản thật.

- **2026-12-28**. Đã xử lý AUD-CODE-032. T-672 (#245) và T-673 (D-194) chuyển 17 chỗ gắn tham số cho thao tác biểu mẫu sang Server Component. Lệnh kiểm là `npx vitest run tests/config/form-action-binding.test.ts` và `npm run e2e -- e2e/rights.spec.ts e2e/connections.spec.ts e2e/documents.spec.ts -g AUD-CODE-032` sau khi build và chuẩn bị CSDL thử. Toàn bộ lượt Chromium trên bản ghép có 159 ca đạt, 33 ca Companion chỉ dành cho máy tính được bỏ qua ở cấu hình di động.

- **2026-12-28**. #242 (T-668, D-192) bổ sung trạng thái và thời điểm của các ghép nối, công việc do chính người tải thực hiện tại workspace họ đang làm chủ. T-671 (#243, AUD-DOC-014, D-193) đối chiếu đặc tả F-008 và hướng dẫn vận hành với tệp JSON. Lệnh kiểm là `npx vitest run tests/config/account-export-docs.test.ts tests/tasks/account-lifecycle.test.ts`. HT-06 và STD-PRIV-004 còn mở cho quyền dữ liệu trên Hermes và Telegram.
- #240 (`2995b611`, T-667, D-191) giữ nội dung và lịch đăng khi mất phản hồi. #241 (`62f8a9ce`, T-669) ghi trách nhiệm trước khi vận hành, giữ nguyên quyền production.
- #236 (`1ef81b38`) ghi nguồn từng skill. #237 (`aacb67bd`) giữ nguyên báo cáo khi kiểm truy vấn và thử cả hai thứ tự gửi, sửa nháp. #238 (`b7b5d805`) giới hạn địa chỉ nghe khi phát triển và kiểm thử. #239 (`2b4f65f8`) kiểm lại định dạng lệnh và bằng chứng trên checkout sạch. Lệnh kiểm là `npx vitest run tests/config/blueprint-evidence.test.ts` và `python3 .xtemplates/tests/test_loop_evidence.py`.
- **2026-12-27**. Đã đồng bộ xw-7 qua #232 (`843ec6b5`). T-660, D-186 xử lý FB-009 và CMP-LIC-004. Đã đối chiếu 58 skill với X-Templates v3.52.0, thêm nguồn riêng từng thư mục, kiểm giấy phép cả trong SBOM. Chạy lại bằng `npx vitest run tests/config/licenses.test.ts tests/config/process-tooling.test.ts`. Blueprint sau thay đổi có 364 MUST đạt, 76 miễn, 71 mở. Việc ghép lại blueprint theo xw-7 vẫn tách riêng theo D-185.
- **2026-12-28**. #233 (`fcc2c596`, T-650/T-651, D-187) sửa luồng lưu lại và bỏ nháp. Thử hai tab cùng lưu, phản hồi bị mất và yêu cầu đến đảo thứ tự. #235 (`ca7a89f7`, T-647) dùng chung cách giữ chữ khi mất mạng ở Tài liệu, Module và Hội thoại. Bản ghép có 24/24 ca Chromium đạt trên desktop và mobile giả lập. Lệnh kiểm sau khi build và chuẩn bị CSDL thử là `npm run e2e -- e2e/conversations.spec.ts e2e/documents.spec.ts --workers=2`. AUD-CODE-034: trình duyệt chỉ tải lại hội thoại sau khi nhận đủ phản hồi lưu thành công. Khi phản hồi bị cắt, chữ còn ở ô và thao tác không tự gửi lại. Kiểm bằng `npm run e2e -- e2e/conversations.spec.ts -g AUD-CODE-034`.
- #234 cập nhật riêng semver gián tiếp lên 6.3.2 trong lockfile. Khi thử trên nhánh đó, `npm ci` và `npm audit` đều trả 0. Đã đồng bộ `main` qua #235 ngày 28/12.

- Đã phát hành 2.0.0 (#222), sửa Companion (#223–227), cập nhật bằng chứng blueprint (#228, #229, #231). Xem `git log --oneline main` để đối chiếu các bàn giao cũ.

## Tiếp theo

1. Kiểm lại blueprint sau khi xử lý T-661, FB-012. Bảy mục còn dùng chung lệnh bị guard chặn do đường dẫn tests/eval. Không chạy vòng qua guard. Đợt trước có 54/353 mục lỗi. Đã chạy lại hai nhóm cấu hình cho 24 mục, kiểm riêng 21 mục sai định dạng và thay bằng chứng phụ thuộc T-510 ở hai mục. Chưa có lượt `loop verify --all` xanh trên bản ghép cuối.
2. Đã xem hai stash ngày 27/12. Stash detached dựa trên xw-2, gồm thay đổi lớn ở guard, tài liệu và phản hồi cũ. Stash explain chứa số đo và UUID từ lần chạy khác. Giữ cả hai để đối chiếu, không áp đè lên xw-7.
3. Tiếp tục rà các MUST còn mở: ưu tiên mục agent có thể tự kiểm bằng mã/CI (xem danh sách qua `xt.py blueprint-status BLUEPRINT.md`), để lại `loop defer` rõ ràng cho mục cần hạ tầng/tài khoản/quyết định kinh doanh thật.
4. RM-05/RM-07/RM-08 (nhắn tin tin cậy, theo `docs/work/2026-12-06-reliable-messaging-agent/working.md` nếu còn hiệu lực — đối chiếu lại vì đã nhiều PR trôi qua từ lần cập nhật cuối của kế hoạch đó).
5. F-010/F-011 (Companion + proxy): chưa thử trên Windows/macOS và màn hình thật, chưa thử WireGuard thật — cần người.
6. Đối chiếu lại các tài liệu `docs/work/2026-12-*` còn mở (nhiều bàn giao cũ nhắc PR #187-#210 đã merge từ lâu — coi là lịch sử, không phải việc cần làm).

## Quyết định

- D-185 giữ quyền dọn nhánh và worktree theo yêu cầu. D-186 ghi nguồn cho skill và kiểm từng thư mục. D-187 chỉ cho sửa nháp từ phiên bản đầu do yêu cầu gốc tạo, báo xung đột khi không thể xác định bản đang sửa. Xem `docs/autopilot/DECISIONS.md`. D-188 tách cập nhật báo cáo EXPLAIN. D-189 dùng khóa PostgreSQL cho hai thứ tự tranh chấp. D-190 kiểm bằng chứng Gate trong dự án tạm.

## Bàn giao phiên

- #244 (`5cb8f8f3`, T-670) giữ giờ UTC gốc khi thử gửi lại bài sau đổi múi giờ. T-673 đã ghép trong #246 (`5e717467`). Lệnh kiểm PR và worktree là `gh pr list`, `git worktree list` và `python3 .xtemplates/scripts/xt.py pr next --pr <N>`.
- Hai stash cũ còn nguyên. Đối chiếu Git trước khi dùng các đường dẫn hay trạng thái PR trong bàn giao cũ.
- Chưa xác minh điều kiện phát hành. Các mục cần hạ tầng hay người thật gồm RUM, log lỗi, kiểm tay trợ năng, quyền dữ liệu và nghiệm thu Hermes. Chưa có bằng chứng để đóng các mục đó.
