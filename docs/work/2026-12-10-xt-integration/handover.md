# Bàn giao tích hợp X-Templates

### Tích hợp X-Templates — 2026-12-10 (chưa hoàn tất)

- Nhánh làm việc `work/xtemplates-update-20261210` (worktree thử nghiệm `work/xtemplates-staging-20261210`), nền `main` tại `c0a0b5f2b6cb8733c276a98438878dd72bbe1901`. Hòa trộn delta từ upstream `943ba624ae67c02af171ca84cedc4b6144f806c9` tới `3ec92e3757b93940f2e6e6e6e501bc089ff660b2` (main chưa phát hành); không chạy install đè, chưa đưa vào main. Xem ADR-0012 đề xuất.
- Chính sách dự kiến miễn review PR thường, giữ review ở head đối với hard/risk paths có tiền, tài khoản và dữ liệu người dùng; thêm test trong `.xtemplates/tests` và bước CI. Cần kiểm hợp đồng/guard đầy đủ, review độc lập thay đổi quan trọng, sau đó mới coi bản tích hợp đạt.
- Đã ghép lại blueprint theo hồ sơ web-app/M, auth và pii: 15 yêu cầu thay đổi cùng 10 mục mất ghi chú tự động được mở lại, kèm bằng chứng cũ để rà. Trạng thái mới có 94 MUST còn mở; không suy diễn đã đạt từ bản cũ.
- Đã biết: ba test upstream kỳ vọng review optional với nhãn `risk:auth` trả kết quả review theo chính sách dự án; không coi toàn bộ suite upstream là pass. Chưa hoàn thiện backlog sản phẩm hay nghiệm thu bot/runtime thật.
- Kiểm cục bộ: 6 test chính sách review, 81 test review/merge upstream, 57 test guard mục tiêu, 84 test hợp đồng phát hành và 29 test merge actor với fixture thường điều chỉnh đạt; build thành công nhưng có 17 cảnh báo Node API ở Edge. Suite PostgreSQL 4 file đạt, 1 ca timeout lúc chạy đồng thời đã đạt khi chạy lại riêng. Hai suite upstream rộng đã dừng giữa chừng; không coi là pass. Gate-fast: format/lint/typecheck đạt; test ứng dụng từng báo lỗi snapshot release thiếu perf, đã sửa không coi thiếu perf là PASS và chạy lại 25 ca process-tooling đạt. Suite còn phát hiện ADR chưa đủ phương án và test deployable tính cả Dockerfile trong starter: đã sửa ADR và giới hạn loại trừ đúng thư mục template, chạy lại 11 ca kiến trúc đạt. Lượt suite toàn bộ trước sửa đã dừng vì không còn phản ánh bản hiện tại; cổng mới phát hiện lint ở mã mẫu; đã sửa cú pháp vòng lặp trong mẫu thay vì nới lint, rồi chạy lại.


Nguồn cập nhật mới nhất: `3ec92e3757b93940f2e6e6e6e501bc089ff660b2`; commit `dfaba2d5` bổ sung bảo vệ guard cho số học shell con và tên hàm nạp ghép từ hằng. Các tài liệu kế hoạch nội bộ upstream không thay thế kế hoạch của X-Workspace.

Sau ghép blueprint, 25 yêu cầu đổi nội dung hoặc mất ghi chú được mở lại kèm bằng chứng cũ; `progress-check` xác nhận BASE-DOC-008, còn 93 MUST mở. Cập nhật threat model TM-33 cho guard và review vùng quan trọng. Bản vá guard `dfaba2d5` có 13 ca upstream đạt; 9 ca chính sách/guard được giữ trong CI của dự án. Bộ cấu hình chạy lại đạt 417 ca, bỏ qua 1 ca. `gate-fast` đạt: 163 tệp đạt, 5 tệp bỏ qua; 2.133 ca đạt, 12 ca bỏ qua và 1 ca lỗi dự kiến. Sau cổng đã trả các tệp EXPLAIN sinh ngẫu nhiên về bản trước và gitignore sổ `.xt-history/` cục bộ.

CI PR #101: job E2E thất bại trước test do runner ubuntu-26.04 image 20261207.23.1 chỉ cập nhật nguồn Microsoft, thiếu các gói font Playwright; thử ghim riêng job E2E sang ubuntu-24.04 và giữ nguyên `--with-deps` cùng toàn bộ suite. Cần CI mới xác nhận.

Ngày 2026-12-11: upstream main tiến tới `89a9127f5295dc57ae9061bc9f132aa319211f8a`. Đưa các sửa guard T-5336/T-5337 và `xt_verify_pool` T-5335 vào ứng viên. `xt_eng` là công cụ đo chỉ cho repo khung, không thuộc bản chạy dự án; bộ cài/đóng gói vẫn ngoài phạm vi ADR-0003. Cần chạy kiểm thử và review lại head mới.
