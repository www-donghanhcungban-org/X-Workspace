# X-Workspace · Kế hoạch thực hiện sau đợt rà soát 28/12/2026

**D-202 · Ưu tiên giữ được dữ liệu và xác minh được kết quả của từng thao tác.** Chỉ mở rộng sau khi một chủ có thể dùng một kênh suốt bảy ngày, tiếp tục việc hôm trước, khôi phục dữ liệu và kiểm tra từng lần gửi.

[Đọc báo cáo](../ops/AUDIT-REPORT-2026-12-28.md) · [Sổ phát hiện](../ops/AUDIT-STATUS.md) · [Quyết định](DECISIONS.md) · [Tiêu chí sản phẩm gốc, mục 12](../work/2026-11-22-x-workspace-plan/source-plan.md)

## 1. Phạm vi và thứ tự

**Cập nhật ngày 29/12 sau khi nhập #260.** T-681, T-680 và phần mã T-686 đã có trên `origin/main`. Xem [bằng chứng](../ops/AUDIT-REPORT-2026-12-28.md). T-686 còn bước kiểm tra độc lập với người vận hành. T-679 đã nhập qua #254, T-684 qua #255, T-688 qua #256. Ngân sách tính theo cửa sổ 24 giờ trượt hiện hành. T-685 đã nhập qua #257. T-683 đã nhập qua #258. T-682 đã nhập qua #259. T-689 đã nhập qua #260 và xử lý AUD-CODE-080. Bảng giữ thứ tự ưu tiên và ước lượng ban đầu, mỗi thay đổi một PR.

| Thứ tự | Việc | Người thực hiện | Đầu vào | Ngày công |
| --- | --- | --- | --- | ---: |
| 1 | T-680 · Giữ tin mới khi dọn dữ liệu | Kỹ sư dữ liệu | PostgreSQL 16 thử | 1,5–2,5 |
| 2 | T-681 · Bảo toàn bộ sao lưu | Vận hành | Thư mục tạm và công cụ giả | 1–2 |
| 3 | T-686 · Cô lập diễn tập phục hồi | Vận hành, người thử độc lập | T-681 để thử trọn vẹn | 0,5–1 |
| 4 | T-679 · Bỏ đúng bản nháp | Kỹ sư ứng dụng | Nền đã có #250 | 0,5–1 |
| 5 | T-685 · Biên nhận đăng bài | Kỹ sư ứng dụng | Bộ giả lập đăng bài | 1–2 |
| 6 | T-683 · Đọc đủ các trang | Kỹ sư tích hợp | Nguồn giả có sáu trang | 1,5–3 |
| 7 | T-688 · Phân loại trước khi rút gọn | Kỹ sư AI | Mô hình giả đếm số lần gọi | 0,5–1 |
| 8 | T-682 · Đúng điều khoản, số và đơn vị | Kỹ sư AI, vận hành kênh | T-688 và mẫu P01 | 2–4 |
| 9 | T-684 · Giữ ngân sách khi gọi song song | Kỹ sư dữ liệu và AI | Đồng hồ UTC, hai kết nối | 1–2 |
| 10 | T-687 · Xác minh môi trường và sổ kiểm | Người duy trì công cụ | Môi trường có cách ly để xác nhận | 1–2 |

**Ước lượng kỹ thuật ban đầu là 10,5–20,5 ngày công**, khoảng 3–6 tuần nếu mỗi tuần có 4 ngày công. Chưa tính thời gian chờ người, máy, cấp quyền, CI hay bảy ngày dùng thử. Có thể thu thập thông tin môi trường T-687 ngay ngày đầu. Không bắt đầu vòng tự động mới khi `doctor` còn đỏ.

## 2. Lịch mười ngày công đầu

| Cửa sổ dự kiến | Kết quả cần trình diễn | Bằng chứng trước khi chuyển tiếp |
| --- | --- | --- |
| Ngày 1–2 | Chọn hai hội thoại cùng hạn, làm mới một hội thoại trong lúc dọn. Thử riêng mục hộp thư được cập nhật tại chỗ. | Ca cũ đỏ, bản sửa giữ đúng tin mới, chỉ xóa dữ liệu quá hạn, chạy lại không đổi kết quả. |
| Ngày 3–4 | Thử giữ 0, 1, 2 bản, đường dẫn sai, tệp thiếu, trùng mốc giờ và lỗi công cụ. | So danh sách và mã băm trước, sau. Bản cũ còn nguyên khi lỗi. |
| Ngày 5 | Người khác khôi phục bộ thử trên đích riêng, gây lỗi tạo CSDL, thử chạy hai lượt cùng lúc. | Không xóa nhầm, ghi thời gian khôi phục, mức mất dữ liệu và quyền đọc sau khôi phục. |
| Ngày 6–7 | Kiểm bỏ nháp hai tab, mất phản hồi đăng và lỗi ghi mã bài sau thành công. | Chứng minh số lần gọi, ID, trạng thái cuối và chỉ dẫn đối soát trên màn hình. |
| Ngày 8–9 | Đồng bộ sáu trang, ngắt và tiếp tục. Kiểm trước bước gọi AI với tin dài. | Đủ sáu hội thoại, không nhân đôi, nguồn lỗi không che nguồn khác. Ca cần người có 0 lượt gọi AI. |
| Ngày 10 | Trình diễn P01, so tiến độ với thời gian thực và cập nhật phần còn lại. | Danh sách ca còn đỏ, ngày công đã dùng, thứ tự PR kế, phần chờ quyền và người chịu trách nhiệm. |

Nếu một ca chưa đạt thì tiếp tục sửa và dời việc sau. Không cắt kiểm thử để khớp lịch. Bảng trên mô tả mục tiêu dự kiến, chưa phải các việc đã hoàn tất.

## 3. Các PR và điều kiện nghiệm thu

Các lệnh dưới đây là cổng **sau khi bổ sung ca hồi quy tương ứng**. Tên ca mới phải chứa mã phát hiện để lệnh lọc không thể xanh chỉ nhờ các ca cũ. Chạy cổng đầy đủ của dự án trước khi nhập. Mọi dữ liệu thử đều là dữ liệu tổng hợp.

### Giữ dữ liệu qua dọn và phục hồi

- [x] `T-680` Kiểm lại hạn lưu sau khi lấy khóa và trước khi xóa. Giữ thứ tự khóa cha trước con, đọc lại tin còn hạn, thời gian nhận và chính sách workspace. Kiểm tranh chấp ở hai kết nối, xóa đúng lô, đúng mốc hạn và trường hợp giữ vô thời hạn (nguồn: audit:AUD-DATA-012; files: src/retention/service.ts, tests/retention/) — Gate: `test -n "$TEST_DATABASE_URL" && npx vitest run tests/retention -t AUD-DATA-012`
- [x] `T-681` Từ chối số bản giữ không hợp lệ trước khi xoay. Khi đã khai kho tệp thì phải đọc được và đóng gói đủ. Chỉ công bố bộ hoàn tất sau khi kiểm dump, tệp và mã băm. Giữ bản cũ và FAILED trên lỗi. Ghi rõ cách gắn volume trên máy chạy lịch, phân biệt bản chỉ có DB (nguồn: audit:AUD-DATA-013, AUD-DATA-014; files: scripts/backup.sh, tests/config/backup.test.ts, docs/RUNBOOK.md) — Gate: `npx vitest run tests/config/backup.test.ts`
- [ ] `T-686` Tạo tên CSDL riêng cho từng lượt, chỉ đăng ký dọn sau khi tạo thành công. Kiểm trùng tên, hai lượt đồng thời, lỗi khôi phục giữa chừng và đường thành công. Kiểm phục hồi DB và blob cùng mốc với người thứ hai (nguồn: audit:AUD-DATA-015; sau: T-681; files: scripts/restore-drill.sh, tests/config/restore-drill.test.ts, docs/ops/restore-drills.md) — Gate: `npx vitest run tests/config/restore-drill.test.ts`

**Điều kiện dừng.** Nếu số dòng còn hạn giảm hoặc bộ cũ biến mất khi thử lỗi, giữ nguyên bằng chứng, dừng tác vụ liên quan trên môi trường thử và hoàn nguyên riêng thay đổi. Chỉ mở lại sau khi so đủ mã băm, quyền, liên kết, dấu xóa và tác vụ đang chờ. Không khôi phục đè lên nguồn.

### Thao tác đúng đích và đối soát được

- [x] `T-679` Yêu cầu mã hội thoại ở biên máy chủ, so lại đích khi bỏ nháp, chặn phiên bản ngoài miền int4 trước truy vấn. Thử thiếu đích, sai hội thoại, v2 đến sau v3 và 2147483648. Mọi lần từ chối phải giữ nháp và hàng đợi (nguồn: audit:AUD-CODE-069, AUD-CODE-070; files: src/actions/drafts.ts, app/app/[workspaceId]/conversations/actions.ts, tests/actions/, tests/app/) — Gate: `npx vitest run tests/actions tests/app -t 'AUD-CODE-069|AUD-CODE-070'`
- [x] `T-685` Tách lỗi đăng khỏi lỗi lưu kết quả. Khi đã có biên nhận, giữ mã để đối soát nếu còn ghi được. Khi chưa xác minh, không báo thất bại chắc chắn hay tự đăng lại. Thử lỗi DB ngay sau phản hồi và sau khi worker khởi động lại (nguồn: audit:AUD-CODE-076; files: src/posts/service.ts, tests/posts/, docs/specs/) — Gate: `npx vitest run tests/posts/service.test.ts -t AUD-CODE-076`
- [x] `T-683` Giữ mốc tiếp tục danh sách theo tài khoản qua các lượt đồng bộ, phân biệt với mốc đọc tin trong từng hội thoại. Thử 6 trang, lặp sự kiện, ngắt sau trang 5, khởi động lại, cursor hết hiệu lực và hai nguồn độc lập (nguồn: audit:AUD-CODE-074; files: src/conversations/sync.ts, tests/conversations/) — Gate: `npx vitest run tests/conversations/sync-fair.test.ts -t AUD-CODE-074`

**Điều kiện dừng.** Nếu mất dấu đích, mất mốc đọc hoặc không rõ kết quả gửi, đưa việc vào đối soát. Giữ mã hành động, mốc cuối đã xác nhận và biên nhận. Không tự phát lại khi quay về phiên bản trước. Nếu cần thêm cột, tách thiết kế tương thích và thử tiến, lùi migration trước khi đổi đường đọc.

### Trợ lý có căn cứ và hạn mức

- [x] `T-688` Phân loại phần nội dung cần chuyển người trước khi cắt ngắn ngữ cảnh cho mô hình. Kiểm cùng một yêu cầu ở đầu, sát ngưỡng và sau 1500 ký tự cùng ca đối chứng bình thường (nguồn: audit:AUD-CODE-073; files: src/ai/reply-proposal.ts, tests/ai/reply-proposal.test.ts) — Gate: `npx vitest run tests/ai/reply-proposal.test.ts -t AUD-CODE-073`
- [x] `T-682` Kiểm lời hứa theo loại điều khoản, giá trị, đơn vị, người phát biểu, nguồn và hiệu lực. Chuẩn hóa chữ số toàn chiều rộng. Đổi trả 7 ngày phải qua, 7 tháng hoặc 30 và 60 ngày phải bị chặn trong mẫu P01. Không lấy yêu cầu khách làm chính sách, không chấp nhận giá thiếu nguồn (nguồn: audit:AUD-CODE-071, AUD-CODE-072; sau: T-688; files: src/ai/commitments.ts, src/ai/reply-proposal.ts, tests/ai/) — Gate: `npx vitest run tests/ai/reply-proposal.test.ts -t 'AUD-CODE-071|AUD-CODE-072'`
- [x] `T-684` Giữ chỗ nguyên tử trước khi gọi mô hình theo workspace, cửa sổ 24 giờ trượt theo hợp đồng hiện tại và mục đích. Không giữ khóa CSDL qua cuộc gọi mạng. Kiểm lượt cuối 499/500, hết cửa sổ, hai workspace, lỗi và hủy. Ghi rõ khi nào tính hoặc trả lượt (nguồn: audit:AUD-CODE-075; files: src/ai/gateway.ts, tests/ai/) — Gate: `test -n "$TEST_DATABASE_URL" && npx vitest run tests/ai/budget.pg.test.ts -t AUD-CODE-075`

**Điều kiện dừng.** Một ca nháp sai được chấp nhận, gọi mô hình khi cần người, hoặc vượt trần thì giữ đường xử lý thủ công. Đo cả từ chối nhầm và chấp nhận nhầm. Không dùng tài khoản hay dịch vụ thu phí cho các ca này.

### Công cụ và bằng chứng

- [x] `T-687` Xác minh cách ly thực của môi trường, giữ nguyên hàng rào. Ghi bằng chứng cho AUD-HAR-014, đối chiếu FB-012 và T-661 theo luồng riêng, rà lại 61 mục có tệp thay đổi rồi chạy lại kiểm tra nghiêm ngặt khi đã đủ điều kiện (nguồn: audit:AUD-HAR-014; files: docs/ops/AUDIT-STATUS.md, PROGRESS.md) — Gate: `python3 .xtemplates/scripts/xt.py doctor --json`

T-687 chỉ xác nhận môi trường qua lệnh trên. Phần kiểm lại blueprint cần kết quả riêng của `loop verify --all`. Giữ nguyên lệnh bị chặn ở [T-661](PLAN-harden-2026-12-27.md) và không thử đường vòng. Đối chiếu PR #250 và T-676 ở worktree bí danh với nhánh chính trước khi dùng lại. T-676 là thay đổi hiệu năng riêng, không gộp vào PR dữ liệu.

## 4. Mốc kiểm soát từng PR

1. Ghi mã lỗi và đầu vào giả. Thêm kiểm thử tái hiện đỏ, chạy đối chứng hợp lệ, sửa nhỏ rồi chạy lại cùng ca. Đối với T-679 và T-682, xác nhận báo cáo có cả hai mã.
2. Chạy `bash .xtemplates/scripts/dev-task.sh gate-fast`, tự rà diff và cập nhật sổ cùng PR. Dùng PR nháp, chỉ chuyển PR đầu hàng sang sẵn sàng. Khi chờ, làm việc độc lập ở nhánh cục bộ.
3. CI phải qua. Mã chạm tài khoản, dữ liệu, sổ hành động và các vùng nhạy cảm phải được rà độc lập ở đúng commit mới nhất theo `xt.yaml`. Chỉ nhập theo bước `pr next`. Không ghi đã sửa khi mới có kế hoạch.
4. Trước thử thật, kiểm lại nhóm bị chạm, quyền, dữ liệu, phục hồi, nghiệm thu, cổng nghiêm ngặt và nhật ký triển khai. Mỗi kết quả ghi ngày, phiên bản, môi trường, số mẫu, lỗi và liên kết bằng chứng đã che dữ liệu. Chỉ mở phần đã được cấp quyền theo [PLAN](PLAN.md).

## 5. Đường đi từ sửa lỗi đến sản phẩm nhiều kênh

Giữ ba giai đoạn của đề án đa kênh D-201 đang soạn. D-202 thay thứ tự mười ngày đầu trong đề án vì đã tái hiện mất dữ liệu. Đây là trình tự đầu tư. Chỉ đưa tính năng vào triển khai khi đã đối chiếu [phạm vi](../../SCOPE.md), đặc tả và quyền của nguồn. Tận dụng Next.js, PostgreSQL, sổ hành động và danh mục Kết nối hiện có.

| Mốc | Công việc, người nhận và điều kiện bắt đầu | Thử nghiệm cần qua | Dự toán gốc |
| --- | --- | --- | ---: |
| A01–A08 · Một kênh | Chủ sản phẩm chọn một dự án và kênh thử. Kỹ sư hoàn thiện đọc, nháp, duyệt, đối soát, truy xuất và gói tiếp tục. Vận hành thử phục hồi và Windows. | P01–P10, 50 câu, dùng ≥7 ngày. Chỉ xác nhận trên đúng kênh và thiết bị đã thử. | 19–35 ngày |
| B01–B05 · Danh mục | Sau A08, quản trị viên nhận danh mục tài khoản, liên kết cửa hàng, phân quyền, mốc cập nhật và quy trình tắt từng nguồn. | P11–P12. Hai trang cùng tên có ID riêng. Thu hồi quyền có hiệu lực cả ở tìm kiếm, AI, xuất và tác vụ chờ. | 13–23 ngày |
| B06–B10 · Một ca làm việc | Sau B05, nhóm vận hành nhận việc, bàn giao, kiểm cam kết và nội dung. Chốt nguồn CSV cho mỗi cửa hàng và kỳ. | P13–P15. Hai người cùng nhận chỉ một người thắng. Ba đích đăng có ba kết quả riêng. Nhập lại CSV không cộng đôi, phân biệt thiếu với 0. | 16–29 ngày |
| B11–B15 · Một sàn chỉ đọc | B11 cần B05 và quyền đọc. B12 cần B10, B13 cần B06, B14 cần đơn và bản kê cùng kỳ. B15 tổng hợp sau khi các nguồn khớp. | P16–P17. Tải bù sau gián đoạn, hoàn một phần, không ghép khách theo tên. Bộ mẫu dự kiến 420.000 đồng, đã chuyển 410.000, phải chỉ ra thiếu 10.000. | 19–36 ngày |
| C01–C03 · Tối ưu | Sau B15, chủ quy trình đo ba việc tốn thời gian, chọn một việc để tối ưu và đóng phiên bản. | P18. So cùng bộ việc, ghi chi phí và số lần phải sửa tay, thử tắt AI và quay về quy trình trước. | 8–15 ngày |

Tổng 26 mục gốc là **75–138 ngày công**. Không cộng cơ học với 10,5–20,5 ngày ở trên. T-680/681/686 trùng một phần A06, T-682/688 thuộc A02, T-679/683 trùng A03, T-685 hỗ trợ B09, T-684 liên quan kiểm soát chi phí và T-687 là việc môi trường. Sau ngày công thứ 10, đối chiếu từng đầu ra đã nghiệm thu, trừ phần trùng theo công thực tế và tính lại phần chưa làm. Không dự báo ngày phát hành khi còn chờ quyền.

### Kế hoạch nghiệm thu A01–A08

| Mã | Việc cụ thể và bàn giao | Điều kiện đầu vào |
| --- | --- | --- |
| A01 | Lập hồ sơ tài khoản, loại kênh, quyền nhận, tải bù, gửi, đối soát và thời điểm kiểm. Chuẩn bị mẫu giả và ghi phần cần chủ tài khoản. | Có mốc mã nguồn. Bắt đầu song song với T-680. |
| A02 | Kiểm chính sách, người phát biểu và đơn vị. Lưu kết quả nháp hợp lệ, sai và chuyển người kèm nguồn. | Mẫu A01, T-682 và T-688. |
| A03 | Rà duyệt, khóa gửi, nhận trùng, mất phản hồi và khởi động lại. Đổi người nhận, người duyệt hoặc có tin mới đều buộc kiểm lại. | Mẫu A01, T-679, T-683. |
| A04 | Đóng phiên bản bộ 50 câu. Kiểm riêng việc tìm đúng nguồn và việc trả lời theo hiệu lực. Có trường hợp URL gốc mất, bằng chứng đã thu vẫn mở được. | Mẫu A01 có hai phiên bản tài liệu và hai quyết định trái thời điểm. |
| A05 | Cho chủ dự án mở Hôm nay, thấy việc chờ, quyết định, hạn và bằng chứng còn quyền. Người được phép tiếp nhận đúng việc từ hôm trước. | A03 và A04. |
| A06 | Khôi phục DB và kho tệp trên đích riêng, kiểm xuất, nhập, xóa, chỉ mục và lệnh đang chờ. Ghi thời điểm bản sao và thời gian khôi phục. | T-680, T-681, T-686. |
| A07 | Trên Windows được phép, kiểm dừng Companion khi người dùng tiếp quản, chuyển tab, khóa màn hình, mất mạng hoặc đăng xuất. Kiểm đường mạng bắt buộc trên thiết bị đích. | A02, A03 và máy thử. |
| A08 | Chấm từng tiêu chí, ký nhận phạm vi thử và lập danh sách lỗi cần chạy lại. Không xác nhận phần chỉ có bằng chứng mô phỏng. | A01–A07 đạt, hạn mức T-684 đã thử, có người vận hành và tài khoản được cấp phép. |

**Bảy ngày dùng thử.** Ngày 1 đo thao tác tay và quyền. Ngày 2 đối chiếu lịch sử, ngày 3 nhận tin và soạn nháp, ngày 4 duyệt và đối soát. Ngày 5 thử Windows, ngày 6 tiếp tục việc và đối chiếu bản khôi phục, ngày 7 chấm bộ câu hỏi và quyết định phạm vi. Ca cố ý gây lỗi chỉ chạy ở môi trường tách biệt.

**Điều kiện đạt.** Dùng bộ 15 câu tình trạng, 10 câu lý do, 10 câu phiên bản, 5 câu bàn giao, 10 câu thiếu hoặc mâu thuẫn. Người chấm độc lập đối chiếu nguồn đúng phiên bản. Cần ít nhất 45/50 câu đúng có nguồn và nhận ra 10/10 ca thiếu hoặc mâu thuẫn. Không nhầm CI với triển khai, đề xuất với quyết định hay báo cáo với hoàn tất. Không có ca gửi nhầm, gửi trùng, xác nhận sai hoặc lộ dữ liệu ngoài phạm vi. Đối chiếu đủ mục 12 của kế hoạch gốc.

## 6. Đầu vào cần người và cách tiếp tục khi thiếu

| Vai trò | Cần có trước mốc | Khi chưa có |
| --- | --- | --- |
| Chủ tài khoản kênh | A07–A08 cần tài khoản thử, quyền cho phép và người nhận thử được chỉ định. B11 cần quyền đọc riêng của sàn. | Dùng nguồn giả. Chưa gửi tin thật, chưa gọi dịch vụ tính tiền. |
| Chủ dữ liệu và vận hành | A06 cần mục tiêu mất dữ liệu tối đa và thời gian phục hồi cho từng kho, nơi lưu tách biệt, người thử độc lập. | Đo trên mẫu, ghi kích cỡ và giới hạn. Không thay bằng kết quả diễn tập cũ. |
| Người thử thiết bị và trợ năng | A07 cần máy Windows, Chrome và đường mạng thử. Kiểm bàn phím, trình đọc màn hình và tiếp quản. | Giữ riêng số đo trình duyệt giả lập. Chưa xác nhận thiết bị thật hay WireGuard. |
| Phụ trách quyền dữ liệu | Trước dùng thật cần kiểm xuất, rút đồng ý, xóa qua Hermes và Telegram, thời hạn, nguồn lưu và quyền tiếp nhận. | Giữ mở HT-06, STD-PRIV-004. Chỉ dùng định danh và nội dung tổng hợp. |
| Chủ dự án | Trước phát hành cần ngân sách, đích, người trực, bản ký và bằng chứng quay lui. | Không triển khai, chi tiền hay nâng quyền. Có thể tiếp tục kiểm thử, tài liệu và mẫu dữ liệu. |

**Trước G7**, quét lại phần thay đổi, kiểm hết nợ review, đối chiếu 70 mục ở báo cáo, kiểm `audit check --strict`, `loop verify --all` và `release-check` trên đúng ứng viên. Tất cả mục chặn phải có kết quả hợp lệ, hồ sơ GO-NO-GO phải đủ quyết định và chữ ký theo cấu hình. Không dùng kết quả của nhánh cũ để kết luận ứng viên mới đạt.
