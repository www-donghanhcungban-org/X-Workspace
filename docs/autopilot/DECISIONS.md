# Nhật ký quyết định tự duyệt

> Ghi bởi `xt.py loop decide`. Phiên chính tự duyệt điểm quyết định theo tiêu chí chất lượng cuối (`LOOP-STOP-018`, ADR-0008 của khung). Người xem lại bất cứ lúc nào; đổi ý → quyết định mới ghi "thay D-NNN", không sửa mục cũ. Chủ dự án quyết đề xuất "Khi chạy thật" bằng `xt.py loop decide-prod` (mục mới), không đổi nhãn dòng cũ.

### D-001 · 2026-11-22T01:59:53+00:00 · Duyệt PLAN đợt 0: 6 task (cổng sàn M, hợp đồng provider, client SocialAPI, kho khoá, schema, đăng nhập)

- Phương án: (1) Duyệt như viết, làm tuần tự theo sau: · (2) Thêm UI trong đợt 0
- Chọn: Duyệt như viết, làm tuần tự theo sau:
- Lý do (tiêu chí chất lượng cuối): Nền đúng và an toàn trước (tiêu chí 1), có đường lùi, UI để đợt 1 khi đã có hợp đồng provider
- Đường lùi: Sửa PLAN.md rồi chạy lại loop init

### D-002 · 2026-11-22T02:09:57+00:00 · T-006 gộp phân quyền và đăng nhập quá lớn cho một task ≤ 1 ngày: tách thế nào?

- Phương án: (1) Giữ một task T-006 · (2) Tách T-006 (quy tắc vai trò/thành viên ở server, test trên DB) và T-007 (nối Better Auth + route)
- Chọn: Tách T-006 (quy tắc vai trò/thành viên ở server, test trên DB) và T-007 (nối Better Auth + route)
- Lý do (tiêu chí chất lượng cuối): Quy tắc phân quyền là phần quyết định tính đúng và an toàn nên cần test sâu riêng; nối thư viện đăng nhập là phần phụ thuộc bên ngoài, rủi ro khác, Gate khác
- Đường lùi: Gộp lại hai dòng task trong PLAN.md

### D-003 · 2026-11-22T02:21:28+00:00 · Vòng lặp đòi xử lý MUST của blueprint: bắt đầu từ đâu?

- Phương án: (1) Theo thứ tự blueprint, gom các mục cùng chủ đề thành task nhỏ có Gate · (2) Bỏ qua blueprint, làm đợt 1 tính năng trước
- Chọn: Theo thứ tự blueprint, gom các mục cùng chủ đề thành task nhỏ có Gate
- Lý do (tiêu chí chất lượng cuối): Cấu hình + bí mật là nền cho mọi đợt sau (đúng và an toàn trước); gom BASE-CFG-001..008 vào một task kiểm được bằng test
- Đường lùi: Đổi task T-008 thành [~] Bỏ trong PLAN.md

### D-004 · 2026-11-22T02:22:30+00:00 · Quy tắc quyền chặn ghi .env.example (deny rule), cần làm gì với BASE-CFG-003?

- Phương án: (1) Tách thành task riêng chờ người tạo, không tìm đường khác để ghi file · (2) Tạo file tương đương tên khác (env.example) để lách
- Chọn: Tách thành task riêng chờ người tạo, không tìm đường khác để ghi file
- Lý do (tiêu chí chất lượng cuối): Bị chặn là kết luận (AGENTS.md §4): lách bằng tên khác cho cùng hiệu ứng là vượt quyền; nội dung file đã sẵn để người lưu
- Đường lùi: Người cấp quyền ghi .env.example rồi chạy lại task T-009

### D-005 · 2026-11-22T02:40:20+00:00 · Đăng ký tài khoản: mở và tự đăng nhập, hay không tự đăng nhập để không lộ email đã có (review 🟠 6)?

- Phương án: (1) Mở, autoSignIn bật (UX nhanh, lộ email đã đăng ký) · (2) autoSignIn tắt: đăng ký email mới và email có sẵn cho cùng phản hồi
- Chọn: autoSignIn tắt: đăng ký email mới và email có sẵn cho cùng phản hồi
- Lý do (tiêu chí chất lượng cuối): Tiêu chí 1 (đúng và an toàn): không cho dò email đã đăng ký, không cần hạ tầng email. Xác minh email và chế độ chỉ-mời sẽ cân nhắc ở đợt 1 khi có UI.
- Đường lùi: Bật lại autoSignIn trong src/auth/auth.ts và đổi hai test trong tests/auth-integration/auth.test.ts

### D-006 · 2026-11-22T03:50:50+00:00 · CSP script-src có nonce hay cho phép unsafe-inline để giữ Cache Components/PPR?

- Phương án: (1) Tắt Cache Components, render động mọi route, CSP nonce + strict-dynamic · (2) Giữ Cache Components, script-src 'self' 'unsafe-inline' · (3) Giữ Cache Components, CSP bằng hash/SRI thử nghiệm
- Chọn: Tắt Cache Components, render động mọi route, CSP nonce + strict-dynamic
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn thắng: vỏ tĩnh không mang được nonce theo request (đã đo: chrome chặn 11 script, form không hydrate); ứng dụng toàn trang theo người dùng nên mất PPR gần như không thiệt; MUST PRF-WEB-007 cấm unsafe-inline
- Đường lùi: Bật lại cacheComponents + partialPrefetching trong next.config.ts, bỏ headers() ở app/layout.tsx, đổi CSP sang phương án 2 hoặc 3 và ghi D mới

### D-007 · 2026-11-22T04:02:55+00:00 · Thư viện Argon2id cho mật khẩu (BE-AUTH-001)?

- Phương án: (1) hash-wasm 4.13.0 (WASM thuần, MIT, ghim đúng) · (2) @node-rs/argon2 2.2.2 (binary native theo nền tảng) · (3) giữ scrypt mặc định của Better Auth
- Chọn: hash-wasm 4.13.0 (WASM thuần, MIT, ghim đúng)
- Lý do (tiêu chí chất lượng cuối): Blueprint đòi Argon2id; WASM thuần chạy mọi nền tảng/Docker không cần binary prebuilt nên bền và dễ tự host; scrypt chỉ được khi không có Argon2id; chấp nhận chậm hơn native vài chục ms
- Đường lùi: Bỏ password.hash/verify trong auth.ts (về scrypt) — hash cũ khác định dạng nên người dùng phải đặt lại mật khẩu

### D-008 · 2026-11-22T05:08:29+00:00 · Thêm @axe-core/playwright 4.14.0 (devDependency) để kiểm a11y tự động (UX-A11Y-001)?

- Phương án: (1) Thêm @axe-core/playwright (MPL-2.0, peer playwright-core, bản 2026-11-19) · (2) Chỉ kiểm tay/grep, không có máy kiểm a11y
- Chọn: Thêm @axe-core/playwright (MPL-2.0, peer playwright-core, bản 2026-11-19)
- Lý do (tiêu chí chất lượng cuối): Tiêu chí 1 đúng và an toàn: máy kiểm a11y đáng tin hơn grep; chỉ devDependency, không vào bản chạy; giấy phép MPL-2.0 tương thích dùng nội bộ
- Đường lùi: Gỡ devDependency và e2e/a11y.spec.ts

### D-009 · 2026-11-22T07:17:24+00:00 · Tiếp quản công cụ quy trình X-Templates thành của dự án: dời đường dẫn hay giữ tại chỗ?

- Phương án: (1) Giữ .xtemplates/, bỏ quản lý bản cài, gỡ di sản, may đo tài liệu · (2) Dời sang tools/xt/ và docs/process/, sửa nhận diện gốc trong xt.py và guard
- Chọn: Giữ .xtemplates/, bỏ quản lý bản cài, gỡ di sản, may đo tài liệu
- Lý do (tiêu chí chất lượng cuối): Tiêu chí 1: guard nhận diện dự án đích và bảo vệ hàng rào theo đường dẫn .xtemplates/; dời mà sót một chỗ là mất bảo vệ. Mục tiêu thực chất (thôi là bản cài bên ngoài quản lý, không còn tệp chết) đạt được với rủi ro thấp; ADR-0003
- Đường lùi: git revert commit tiếp quản hoặc cài lại khung bằng install.py

### D-010 · 2026-11-22T07:17:25+00:00 · Thời hạn lưu tin nhắn của khách khi chuyển sang X-Working (bản gốc muốn giữ lâu dài)

- Phương án: (1) Cấu hình theo workspace, mặc định 365 ngày, cho phép giữ vô thời hạn khi chủ workspace bật · (2) Giữ vô thời hạn mặc định cho mọi dữ liệu · (3) Giữ cố định 365 ngày như hiện tại
- Chọn: Cấu hình theo workspace, mặc định 365 ngày, cho phép giữ vô thời hạn khi chủ workspace bật
- Lý do (tiêu chí chất lượng cuối): Tiêu chí 1: tin của khách là dữ liệu cá nhân bên thứ ba, Luật 91/2025 Điều 3 chỉ cho lưu trong thời gian cần cho mục đích; mặc định chặt, giữ lâu là lựa chọn có chủ đích của chủ workspace (đáp ứng mục 7 bản gốc)
- Đường lùi: Đặt lại cột retention về NULL (dùng mặc định) hoặc revert migration 0006

### D-011 · 2026-11-22T07:18:32+00:00 · Duyệt PLAN-xw-1: 7 task (tiếp quản công cụ, hợp đồng hội thoại/tin nhắn, schema, đồng bộ, webhook, trạng thái bài đăng, thời hạn lưu) + 2 task chờ người

- Phương án: (1) Duyệt như viết, làm tuần tự theo sau: · (2) Bắt đầu bằng AI/tìm kiếm để có giá trị sớm
- Chọn: Duyệt như viết, làm tuần tự theo sau:
- Lý do (tiêu chí chất lượng cuối): Tiêu chí 1: AI dựng trên dữ liệu sai định danh và trạng thái không trung thực sẽ sai theo; thứ tự dữ liệu → tri thức/AI → hành động giữ đúng mục 15.8 bản gốc
- Đường lùi: Sửa PLAN-xw-1.md rồi chạy lại loop init

### D-012 · 2026-11-22T07:33:10+00:00 · Tên sản phẩm/repo sau khi chủ dự án đổi repo Social-Manager thành X-Workspace

- Phương án: (1) X-Workspace cho cả sản phẩm, repo, package, log service; giữ nguyên bản ghi lịch sử (docx gốc, ADR-0001, nhật ký quyết định, PLAN đợt 0) kèm ghi chú · (2) Giữ tên sản phẩm X-Working, chỉ đổi repo/package
- Chọn: X-Workspace cho cả sản phẩm, repo, package, log service; giữ nguyên bản ghi lịch sử (docx gốc, ADR-0001, nhật ký quyết định, PLAN đợt 0) kèm ghi chú
- Lý do (tiêu chí chất lượng cuối): Chủ dự án chọn qua câu hỏi trong phiên; một tên thống nhất tránh lệch giữa repo, giao diện và tài liệu; bản ghi lịch sử không viết lại (ADR append-only)
- Đường lùi: Một commit đổi tên riêng: git revert commit đó; GitHub vẫn chuyển hướng URL cũ

### D-013 · 2026-11-22T15:39:58+00:00 · Phạm vi và thứ tự đợt xw-2 (kho bằng chứng) của X-Workspace

- Phương án: (1) Kho bản gốc theo hash trước, rồi dự án/liên kết, dòng thời gian/bao phủ/xoá-xuất, connector GitHub bằng cổng fetch tiêm được; tài liệu nhập là văn bản/Markdown, PDF-Docling để đợt sau · (2) Làm đủ PDF/Docling và connector GitHub thật ngay trong xw-2
- Chọn: Kho bản gốc theo hash trước, rồi dự án/liên kết, dòng thời gian/bao phủ/xoá-xuất, connector GitHub bằng cổng fetch tiêm được; tài liệu nhập là văn bản/Markdown, PDF-Docling để đợt sau
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn trước: lớp dẫn xuất (tri thức, AI) chỉ đáng tin khi bằng chứng gốc có hash và xoá xuyên lớp được. Docling cần runtime Python riêng và quota tài nguyên; token GitHub thật là khoá chỉ chủ dự án có (mặc định tự host, kiểm bằng fixture, token thật defer T-209)
- Đường lùi: PLAN-xw-2 chỉ là tài liệu; mỗi task một commit có migration down, revert theo commit

### D-014 · 2026-11-22T23:33:09+00:00 · Phạm vi lớp AI và tìm kiếm của đợt xw-3

- Phương án: (1) Tìm kiếm toàn văn dựng sẵn của Postgres trên văn bản đã bỏ dấu bằng hàm riêng; cổng ModelPort với adapter OpenAI-tương-thích bằng fetch, AI tắt mặc định, đám mây bật theo workspace kèm nhật ký; bộ 50 câu đo truy xuất; chưa thêm phụ thuộc AI SDK và pg_trgm · (2) Thêm AI SDK 7 và extension pg_trgm ngay trong xw-3
- Chọn: Tìm kiếm toàn văn dựng sẵn của Postgres trên văn bản đã bỏ dấu bằng hàm riêng; cổng ModelPort với adapter OpenAI-tương-thích bằng fetch, AI tắt mặc định, đám mây bật theo workspace kèm nhật ký; bộ 50 câu đo truy xuất; chưa thêm phụ thuộc AI SDK và pg_trgm
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn trước: bộ truy xuất đúng và kiểm được trên PGlite trong Gate; dữ liệu khách không rời máy khi chưa được phép (H6). Không thêm phụ thuộc/extension khi chưa có phép thử và khoảng thiếu cụ thể (working.md §2 H7, source-plan mục 14). Cổng ModelPort giữ đường nâng AI SDK sau
- Đường lùi: Mỗi task một commit có migration down; ModelPort tách adapter nên đổi adapter không chạm dịch vụ

### D-015 · 2026-11-23T01:24:40+00:00 · Phạm vi và an toàn của đợt xw-4 (gửi trả lời từ hộp thư) khi chủ dự án giao toàn quyền tự quyết

- Phương án: (1) Dựng đủ nháp, chính sách, sổ hành động, send_unknown, đối soát, job; kiểm bằng nhà cung cấp giả; gửi thật mặc định TẮT bằng hai cờ (OUTBOUND_LIVE của hệ thống, outbound_enabled do owner bật), tác tử không bật · (2) Bật gửi thật ngay khi xong
- Chọn: Dựng đủ nháp, chính sách, sổ hành động, send_unknown, đối soát, job; kiểm bằng nhà cung cấp giả; gửi thật mặc định TẮT bằng hai cờ (OUTBOUND_LIVE của hệ thống, outbound_enabled do owner bật), tác tử không bật
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn trước: gửi tin là hành động không đảo ngược tới người thật, SocialAPI không có idempotency; ủy quyền production ghi outbound_messages live=false. Toàn quyền tự quyết áp dụng cho thiết kế và thi công, không thay cho khoá thật và quyết định bật gửi thật của chủ dự án
- Đường lùi: Mỗi task một commit có migration down; cờ OUTBOUND_LIVE tắt là dừng mọi đường gửi

### D-016 · 2026-11-23T03:00:24+00:00 · Đợt tiếp theo sau xw-4: làm gì trong phiên khi chủ dự án giao toàn quyền?

- Phương án: (1) Giao diện hội thoại và trả lời (đọc, nháp, yêu cầu gửi, trạng thái) trên dịch vụ xw-4, gửi thật vẫn tắt · (2) Bắt đầu xw-5 thiết bị Windows
- Chọn: Giao diện hội thoại và trả lời (đọc, nháp, yêu cầu gửi, trạng thái) trên dịch vụ xw-4, gửi thật vẫn tắt
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: dịch vụ xw-4 chưa có giao diện nên chưa dùng được; xw-5 cần máy Windows và ghép cặp thiết bị thật, không kiểm được trong phiên. Toàn quyền áp dụng cho thiết kế và thi công, không thay cho khoá thật và quyết định bật gửi thật
- Đường lùi: Mỗi task một commit; giao diện không đổi dữ liệu, gỡ trang là đủ

### D-017 · 2026-11-23T12:32:17+00:00 · Duyệt PLAN-harden-2026-11-23 (pha harden đợt 1): đường nào đưa release-check khỏi NO-GO?

- Phương án: (1) Duyệt PLAN 40 task do Opus soạn: audit full trước, khai lệnh migration_check/rollback/attack/acceptance sớm, rồi 22 nhóm MUST theo tiền tố, chờ người ở T-009/T-108/T-540/T-541/T-542 · (2) Chỉ khai 5 lệnh còn N/A của release-check, hoãn audit và MUST sang đợt sau
- Chọn: Duyệt PLAN 40 task do Opus soạn: audit full trước, khai lệnh migration_check/rollback/attack/acceptance sớm, rồi 22 nhóm MUST theo tiền tố, chờ người ở T-009/T-108/T-540/T-541/T-542
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn trước: hàng audit và blueprint là BLOCKER nên không thể bỏ; thứ tự chạy đề nghị bỏ BLOCKER rẻ trước. Việc cần quyền hoặc khoá của chủ dự án nằm ngoài đường chính (loop defer). Gửi thật giữ TẮT. Cờ cổng không bị nới.
- Đường lùi: PLAN chỉ là tài liệu; mỗi task một commit/PR, revert theo PR; chưa chạy loop init

### D-018 · 2026-11-23T15:11:12+00:00 · Duyệt kế hoạch sửa sau audit full 2026-11-23: thứ tự đợt và mức các phát hiện

- Phương án: (1) Sửa theo đợt: đường gửi tin trước (AUD-CODE-001, AUD-CODE-002), rồi CI Postgres, tài liệu, xoá/xuất dữ liệu, harness; hạ các lệch tài liệu và cấu hình không có hành vi sai xuống 🟢 nợ có chủ · (2) Giữ mọi 🟠 do cụm DOC/HAR/XFEAT báo và sửa tất cả trước khi làm MUST blueprint
- Chọn: Sửa theo đợt: đường gửi tin trước (AUD-CODE-001, AUD-CODE-002), rồi CI Postgres, tài liệu, xoá/xuất dữ liệu, harness; hạ các lệch tài liệu và cấu hình không có hành vi sai xuống 🟢 nợ có chủ
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn trước: hai lỗi trên đường gửi tin là hành động ra ngoài không đảo ngược nên sửa đầu tiên với test đỏ trước; các lệch tài liệu không có đường tái hiện dẫn tới hành vi sai nên xử lý theo task PLAN-harden đã có, không nới cổng, không hạ mức để biến mất phát hiện (mọi dòng vẫn giữ trong sổ)
- Đường lùi: Kế hoạch chỉ là tài liệu: sửa AUDIT-STATUS.md và AUDIT-REPORT-2026-11-23.md rồi lập lại thứ tự đợt

### D-019 · 2026-11-23T15:57:39+00:00 · AUD-DATA-001 (xoá/xuất dữ liệu người dùng): sửa trong đợt này hay chấp nhận có hạn?

- Phương án: (1) Làm ngay trong T-503 · (2) Chấp nhận có hạn 2026-12-14, làm trọn ở T-529 cùng data-inventory và quyền chủ thể
- Chọn: Chấp nhận có hạn 2026-12-14, làm trọn ở T-529 cùng data-inventory và quyền chủ thể
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: xoá tài khoản cần thiết kế quyền chủ thể đầy đủ (CMP-PRIV-005), làm vội dễ xoá nhầm dữ liệu; đã có task T-529 nhận việc, không phải lỗi hồi quy
- Đường lùi: Không đổi mã; mở lại hàng sổ nếu T-529 trượt hạn

### D-020 · 2026-11-23T21:02:39+00:00 · T-510: 31 MUST của blueprint không áp dụng cho X-Workspace — miễn bằng [~] Không áp dụng hay làm?

- Phương án: (1) Làm đủ 31 mục (tiền, WebSocket, OAuth server, MCP, cache ngoài, analytics, IaC...) dù sản phẩm không có tính năng đó · (2) Đánh [~] Không áp dụng kèm điều kiện kiểm được bằng test (tests/config/baseline-floor.test.ts) đỏ khi sản phẩm thêm đúng thứ bị loại
- Chọn: Đánh [~] Không áp dụng kèm điều kiện kiểm được bằng test (tests/config/baseline-floor.test.ts) đỏ khi sản phẩm thêm đúng thứ bị loại
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: làm cho tính năng không tồn tại là code chết, tăng bề mặt tấn công; điều kiện kiểm bằng máy nên miễn trừ không im lặng hết hạn; giữ đường lùi bằng cách bỏ [~] khi thêm tính năng
- Đường lùi: Bỏ [~] và dòng Không áp dụng của mục tương ứng, làm MUST; test điều kiện sẽ đỏ trước

### D-021 · 2026-11-23T21:14:43+00:00 · T-511: LOOP-OPT-* và các mục vướng di sản T-108 xử lý thế nào?

- Phương án: (1) Tick/miễn hết dù chưa có bằng chứng · (2) LOOP-OPT-001/002/003/005 = Không áp dụng có điều kiện kiểm bằng test (chưa có task tối ưu); LOOP-ORCH-001/003, LOOP-STOP-001/002 (harness-check đỏ do di sản T-108) và LOOP-STOP-005 (nhãn risk PR) = loop defer cho người, giữ [ ]
- Chọn: LOOP-OPT-001/002/003/005 = Không áp dụng có điều kiện kiểm bằng test (chưa có task tối ưu); LOOP-ORCH-001/003, LOOP-STOP-001/002 (harness-check đỏ do di sản T-108) và LOOP-STOP-005 (nhãn risk PR) = loop defer cho người, giữ [ ]
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: không khai xanh khi harness-check đỏ thật; gỡ cấu hình ask/agent coordinator là hạ hàng rào, guard cấm agent tự làm; OPT chỉ áp khi mở task tối ưu
- Đường lùi: Bỏ [~] của OPT khi thêm perf/trial.json; hết defer khi người gỡ di sản T-108

### D-022 · 2026-11-23T21:57:35+00:00 · T-514: giữ skipLibCheck=true trong tsconfig hay bỏ để đạt FE-BUILD-003/PRF-WEB-002?

- Phương án: (1) Đặt skipLibCheck=false · (2) Giữ skipLibCheck=true: chỉ bỏ qua .d.ts của gói bên thứ ba, mã dự án vẫn strict + noUncheckedIndexedAccess
- Chọn: Giữ skipLibCheck=true: chỉ bỏ qua .d.ts của gói bên thứ ba, mã dự án vẫn strict + noUncheckedIndexedAccess
- Lý do (tiêu chí chất lượng cuối): Đo được: tsc --skipLibCheck false báo lỗi ở 4+ gói bên thứ ba (pglite, drizzle, next) không thuộc dự án và không sửa được; skipLibCheck không che lỗi mã dự án. Đúng và đơn giản; test khoá strict
- Đường lùi: Đặt lại skipLibCheck=false khi gói bên thứ ba sạch kiểu

### D-023 · 2026-11-23T22:08:43+00:00 · T-515: license copyleft yếu (MPL-2.0, LGPL-3.0, CC-BY-4.0) trong cây phụ thuộc — chấp nhận hay thay thế?

- Phương án: (1) Thay thế/loại bỏ các gói đó · (2) Cho phép qua ngoại lệ có hạn 2027-06-30 trong license-policy.json (dùng nguyên bản, không sửa), ghi công ở THIRD_PARTY_NOTICES.md
- Chọn: Cho phép qua ngoại lệ có hạn 2027-06-30 trong license-policy.json (dùng nguyên bản, không sửa), ghi công ở THIRD_PARTY_NOTICES.md
- Lý do (tiêu chí chất lượng cuối): Đo được: 14 gói LGPL là nhị phân native tuỳ chọn của sharp, MPL là lightningcss/axe-core (bộ công cụ build/dev), CC-BY là dữ liệu caniuse; không thay được vì thuộc Next/Tailwind; dùng nguyên bản thì tuân thủ; ngoại lệ có hạn, test đỏ khi hết hạn hoặc thêm gói mới ngoài danh sách
- Đường lùi: Xoá ngoại lệ tương ứng; test license đỏ cho tới khi gỡ gói

### D-024 · 2026-11-23T23:10:25+00:00 · Kiểu kiến trúc và cách kiểm ranh giới module (ADR-0007)

- Phương án: (1) Modular monolith một deployable, ranh giới kiểm bằng test tự viết (không thêm phụ thuộc) · (2) Tách dịch vụ (web/worker/connector) ngay · (3) Thêm dependency-cruiser/import-linter làm công cụ kiểm
- Chọn: Modular monolith một deployable, ranh giới kiểm bằng test tự viết (không thêm phụ thuộc)
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: một nơi triển khai/sao lưu, giao dịch chung dữ liệu+job; ranh giới có máy canh mà không thêm phụ thuộc dev chưa xác minh; ORM trong service là đánh đổi chấp nhận có điều kiện đọc lại
- Đường lùi: Viết ADR mới thay ADR-0007: đổi test sang dependency-cruiser hoặc tách deployable kèm mục Bằng chứng tách

### D-025 · 2026-11-23T23:59:46+00:00 · DB-SEC-007: cô lập workspace bằng RLS Postgres hay bằng tầng ứng dụng?

- Phương án: (1) RLS: ENABLE+FORCE trên mọi bảng có workspace_id, policy theo biến phiên SET LOCAL, cần vai trò app không phải owner và mọi truy vấn trong giao dịch · (2) Cô lập tầng ứng dụng: mọi truy vấn lọc workspace_id sau requireAction; test BOLA/BFLA khoá hành vi; DB-SEC-007 Không áp dụng có điều kiện kiểm được
- Chọn: Cô lập tầng ứng dụng: mọi truy vấn lọc workspace_id sau requireAction; test BOLA/BFLA khoá hành vi; DB-SEC-007 Không áp dụng có điều kiện kiểm được
- Lý do (tiêu chí chất lượng cuối): Ứng dụng hiện kết nối bằng một vai trò duy nhất (chủ dự án, DB-SEC-002 chưa tách) nên FORCE RLS không có hiệu lực bảo vệ thật nếu không tách vai trò và bọc mọi truy vấn vào giao dịch SET LOCAL; làm nửa vời tạo cảm giác an toàn giả. Chọn lọc ở tầng dịch vụ có test chéo workspace chạy trong CI; RLS để làm cùng DB-SEC-002 khi triển khai tách vai trò (cần người kiểm trên hạ tầng thật)
- Đường lùi: Thêm migration bật RLS kèm vai trò app riêng; migration .down tắt RLS và thu hồi vai trò

### D-026 · 2026-11-24T01:19:48+00:00 · Công cụ kiểm ngân sách bundle (FE-PERF-004)

- Phương án: (1) Tự viết scripts/check-bundle.mjs đọc perf-budget.json, không thêm phụ thuộc · (2) Thêm size-limit và preset làm phụ thuộc dev
- Chọn: Tự viết scripts/check-bundle.mjs đọc perf-budget.json, không thêm phụ thuộc
- Lý do (tiêu chí chất lượng cuối): Không thêm phụ thuộc dev (chuỗi cung ứng), nhất quán ADR-0007; hàm violations có test cổng; đủ cho 3 mục ngân sách
- Đường lùi: Đổi sang size-limit khi cần đo theo từng route hoặc import cost: giữ perf-budget.json làm nguồn số, thêm .size-limit.json

### D-027 · 2026-11-24T01:19:49+00:00 · Chiến lược render và mục tiêu hiệu năng chính

- Phương án: (1) Mọi route giao diện render động, không cache dùng chung; mục tiêu LCP 2,5 s, p95 máy chủ 800 ms · (2) Cache Components/PPR cho vỏ trang
- Chọn: Mọi route giao diện render động, không cache dùng chung; mục tiêu LCP 2,5 s, p95 máy chủ 800 ms
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: dữ liệu người dùng không vào cache chia sẻ; giữ nonce CSP theo request (D-006); chưa có số đo cần cache; mục tiêu số là đề xuất chủ dự án đổi được ở T-542
- Đường lùi: Viết ADR mới thay ADR-0008 khi có trang công khai cần tĩnh hoặc p95 vượt mục tiêu

### D-028 · 2026-11-24T01:41:16+00:00 · T-527: dùng gì cho eval/dataset AI khi CI không có khoá mô hình, và FTS dùng cột tsvector hay chỉ mục biểu thức?

- Phương án: (1) Khoá băm sha256 + chỉ số truy xuất tất định tự viết; GIN trên biểu thức to_tsvector('simple', text_folded) · (2) DVC/lakeFS + ragas/deepeval; cột tsvector GENERATED STORED
- Chọn: Khoá băm sha256 + chỉ số truy xuất tất định tự viết; GIN trên biểu thức to_tsvector('simple', text_folded)
- Lý do (tiêu chí chất lượng cuối): CI không được gọi model thật (AI-EVAL-002) nên ragas/deepeval (cần model judge) không chạy được; dataset 50 mẫu nằm trong git, khoá băm đủ để phát hiện lệch; chỉ mục biểu thức cho cùng EXPLAIN (Bitmap Index Scan) mà không thêm cột phải đồng bộ
- Đường lùi: Thêm DVC/ragas khi có model judge hiệu chuẩn; thêm cột search_vector bằng migration expand/contract nếu bảng lớn

### D-029 · 2026-11-24T02:03:28+00:00 · T-528: sản phẩm chưa có tác tử AI — làm đủ hạ tầng tác tử (registry tool, HITL, ngân sách 5 chiều, agent con) hay miễn có điều kiện kiểm được?

- Phương án: (1) Miễn 11 mục tác tử kèm test ranh giới đỏ khi thêm tool-calling hoặc agent; làm thật phần đang có (minh bạch, nhãn AI, escape đầu ra, hành vi bị cấm, sổ hành động) · (2) Dựng khung tác tử đầy đủ trước khi có nhu cầu
- Chọn: Miễn 11 mục tác tử kèm test ranh giới đỏ khi thêm tool-calling hoặc agent; làm thật phần đang có (minh bạch, nhãn AI, escape đầu ra, hành vi bị cấm, sổ hành động)
- Lý do (tiêu chí chất lượng cuối): Mô hình chỉ nhận/trả chữ (H13), một nơi gọi duy nhất; khung tác tử không dùng là bề mặt tấn công và mã chết; test ranh giới buộc làm mục thật khi thêm tool
- Đường lùi: Bỏ miễn trừ và làm các mục khi thêm tool-calling hoặc agent (test agent-boundary sẽ đỏ)

### D-030 · 2026-11-24T02:22:33+00:00 · T-529: bản ghi đồng ý, quyền chủ thể và kiểm kê dữ liệu làm theo hình nào?

- Phương án: (1) Bảng consents chỉ ghi thêm gắn cổng AI đám mây; dịch vụ xuất/xoá tài khoản tự phục vụ; một sổ kiểm kê data-inventory.csv khớp bảng phân loại; hàng chờ DSAR cho khách để người duyệt · (2) Dựng ngay hàng chờ DSAR đầy đủ cho cả khách không có tài khoản và data-map.yaml riêng
- Chọn: Bảng consents chỉ ghi thêm gắn cổng AI đám mây; dịch vụ xuất/xoá tài khoản tự phục vụ; một sổ kiểm kê data-inventory.csv khớp bảng phân loại; hàng chờ DSAR cho khách để người duyệt
- Lý do (tiêu chí chất lượng cuối): Cổng AI đám mây là xử lý duy nhất cần đồng ý; DSAR cho khách cần quyết định pháp lý về vai trò bên xử lý và mốc NĐ 356/2025 chưa đối chiếu bản gốc; hai sổ kiểm kê trùng nội dung dễ lệch
- Đường lùi: Thêm mục đích vào CONSENT_PURPOSES khi có xử lý cần đồng ý mới; làm hàng chờ DSAR khi chủ dự án chốt vai trò và mốc

### D-031 · 2026-11-24T02:42:30+00:00 · T-530: sản phẩm có phục vụ người dùng EU/UK để áp CMP-INTL (GDPR, SCC, hạn DSAR theo vùng) hay chỉ Việt Nam?

- Phương án: (1) Chỉ phục vụ Việt Nam; CMP-INTL miễn có điều kiện kiểm được (test cấm cấu hình EU/UK) · (2) Làm đủ CMP-INTL cho EU/UK/SG/TH/CA ngay từ bây giờ
- Chọn: Chỉ phục vụ Việt Nam; CMP-INTL miễn có điều kiện kiểm được (test cấm cấu hình EU/UK)
- Lý do (tiêu chí chất lượng cuối): Sản phẩm là công cụ nội bộ của Chi nhánh Bình Khí tại Việt Nam, không có dữ liệu hay người dùng ngoài Việt Nam; làm đủ vùng khác là phạm vi không có người dùng, tăng bề mặt sai (số Điều chưa đối chiếu). Cách hiểu chặt: runbook vẫn lấy hạn 72 giờ của luật Việt Nam, và test đỏ nếu mã có cấu hình GDPR/EU.
- Đường lùi: Mở cho người dùng nước khác: bỏ dấu miễn ở 4 MUST CMP-INTL, làm bảng hạn theo vùng ở data-breach.md, hồ sơ SCC/TIA.

### D-032 · 2026-11-24T03:09:33+00:00 · Duyệt 5 spec F-001..F-005 và chỉnh theo hành vi đã triển khai (T-560)

- Phương án: (1) Giữ spec cũ, chỉ thêm ID · (2) Viết lại theo mẫu khung, theo code thật, phiên chính tự duyệt
- Chọn: Viết lại theo mẫu khung, theo code thật, phiên chính tự duyệt
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: spec phải mô tả hành vi thật, kiểm được bằng test truy vết AC; ADR-0008 cho phiên chính tự duyệt
- Đường lùi: Khôi phục docs/specs từ commit 48013e9

### D-033 · 2026-11-24T04:09:11+00:00 · Hợp đồng API T-561: thay oasdiff/redocly bằng test so khớp, và phạm vi tick MUST

- Phương án: (1) Tick cả 6 MUST bằng test api-contract · (2) Tick STD-API-001 và BE-API-008 (không áp dụng có điều kiện kiểm được); defer 4 mục cần oasdiff/redocly cho người
- Chọn: Tick STD-API-001 và BE-API-008 (không áp dụng có điều kiện kiểm được); defer 4 mục cần oasdiff/redocly cho người
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: test chỉ so thao tác và mã trạng thái, không so từng trường, nên không thể khai là chặn thay đổi phá vỡ theo đúng chữ MUST; thêm phụ thuộc CI là việc cần duyệt
- Đường lùi: Bỏ tick hai mục và xoá dòng defer; hợp đồng và test vẫn giữ

### D-034 · 2026-11-24T04:17:17+00:00 · 0011.down.sql không tiến lại được khi còn bằng chứng nguồn message (T-580)

- Phương án: (1) Sửa 0011.down.sql tại chỗ và cập nhật khoá băm · (2) Giữ migration, thêm bước dọn dữ liệu vào quy trình lùi và test ghi nhận lỗi đã biết; người duyệt việc sửa · (3) Thu hẹp migration_check về migration sau v1.0.0
- Chọn: Giữ migration, thêm bước dọn dữ liệu vào quy trình lùi và test ghi nhận lỗi đã biết; người duyệt việc sửa
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: migration đã phát hành không sửa tại chỗ; không làm yếu test; lỗi chỉ lộ khi lùi 0011 trên dữ liệu có bằng chứng message, và v1.0.0 là bản đầu nên chưa có đường lùi về trạng thái trước đó
- Đường lùi: Bỏ bước dọn trong tests/db/migration-data.test.ts và ca lỗi đã biết; test đỏ trở lại ở ca 0011

### D-035 · 2026-11-24T04:41:38+00:00 · T-582: đóng với 4/6 nhóm tấn công?

- Phương án: (1) A: viết nốt SSRF và dò mật khẩu · (2) B: đóng 4 nhóm, ghi khoảng thiếu và phát hiện
- Chọn: B: đóng 4 nhóm, ghi khoảng thiếu và phát hiện
- Lý do (tiêu chí chất lượng cuối): Hết trần vòng; 111 test xanh; phần thiếu và phát hiện ghi vào PROGRESS cho phiên sau
- Đường lùi: Viết nốt nhóm SSRF và dò mật khẩu, mở lại tick T-582

### D-036 · 2026-11-24T05:55:29+00:00 · Khoá nghiệm thu: khung chỉ nhận ### S-NNN, spec dự án dùng AC-xx — sửa spec hay mở rộng công cụ?

- Phương án: (1) A: đổi 46 tiêu đề AC thành S-NNN và mọi tên test, sửa spec-lint · (2) B: mở rộng xt_acceptance.py nhận F-NNN/AC-xx (ID có tiền tố spec)
- Chọn: B: mở rộng xt_acceptance.py nhận F-NNN/AC-xx (ID có tiền tố spec)
- Lý do (tiêu chí chất lượng cuối): Công cụ .xtemplates thuộc dự án (ADR-0003); B nhỏ, giữ truy vết đã có test (D-032), không đổi tên hàng loạt; ID có tiền tố nên duy nhất toàn dự án
- Đường lùi: Hoàn tác 2 chỗ ở xt_acceptance.py, gỡ khoá khỏi docs/autopilot/ACCEPTANCE.json

### D-037 · 2026-11-24T06:29:16+00:00 · Khoá nghiệm thu F-001..F-005 trên mã đã có (xanh ngay), không theo thứ tự nghiệm thu trước mã?

- Phương án: (1) A: gỡ mã để test đỏ rồi viết lại · (2) B: khoá bằng --existing: bộ nghiệm thu viết độc lập từ SPEC bởi acceptance-author sau khi mã đã có, chốt hash để chặn sửa test cho vừa mã
- Chọn: B: khoá bằng --existing: bộ nghiệm thu viết độc lập từ SPEC bởi acceptance-author sau khi mã đã có, chốt hash để chặn sửa test cho vừa mã
- Lý do (tiêu chí chất lượng cuối): Mã F-001..F-005 đã phát hành 1.0.0; gỡ mã là phá sản phẩm. Lợi ích còn lại của khoá (chống sửa test cho xanh) giữ nguyên; tác giả test là agent không viết mã, chỉ đọc SPEC và hợp đồng công khai
- Đường lùi: Gỡ 5 khoá khỏi docs/autopilot/ACCEPTANCE.json, khai acceptance trống

### D-038 · 2026-11-24T06:53:28+00:00 · SOCIALAPI_BASE_URL/AI_BASE_URL có chặn loopback và mạng riêng không?

- Phương án: (1) A: giữ cho phép (chỉ chặn link-local/metadata), it.fails ghi hành vi mong muốn · (2) B: chặn kèm biến env cho phép bật lại · (3) C: chặn hẳn
- Chọn: A: giữ cho phép (chỉ chặn link-local/metadata), it.fails ghi hành vi mong muốn
- Lý do (tiêu chí chất lượng cuối): URL do người vận hành đặt, không phải người dùng cuối; chặn mạng riêng làm hỏng triển khai tự host qua proxy nội bộ (mặc định tự host, AGENTS §5). Đã chặn 169.254/16 và IPv6 tương đương (đường lấy khoá đám mây); redirect:error chặn bật hơi sang nội bộ
- Đường lùi: Đổi it.fails thành it và thêm kiểm loopback/riêng ở src/config/env.ts

### D-042 · 2026-11-29T09:28:08+00:00 · Bổ sung danh tính testcase cho các khóa nghiệm thu A-001 A-002 A-003 A-004 A-005 sau nâng công cụ?

- Phương án: (1) Amend từng khóa bằng báo cáo mới và reviewer độc lập · (2) Giữ khóa cũ và hoãn cổng phát hành
- Chọn: Amend từng khóa bằng báo cáo mới và reviewer độc lập
- Lý do (tiêu chí chất lượng cuối): Reviewer độc lập đối chiếu năm spec và tệp test với ledger, chạy 174 ca phủ 46 AC; amend chạy lại bộ nghiệm thu và lưu danh tính, không nới cổng.
- Đường lùi: Khôi phục ledger qua revert PR; cổng phát hành trở lại chặn khóa cũ.

### D-039 · 2026-11-29T11:05:59+00:00 · Hợp nhất yêu cầu bộ công cụ marketing 20 module (FB/IG/Threads/LinkedIn) vào X-Workspace thế nào?

- Phương án: (1) A: làm cả 20 module như bảng gốc, kể cả cào profile cá nhân, theo dõi một người, dựng lại profile, nhiều tài khoản bình luận theo kịch bản, tự like, ghép mặt · (2) B: chỉ làm phần trên tài khoản/Trang của chính mình qua API chính thức (bình luận + gợi ý AI + duyệt, đăng bài, gom thảo luận, tìm bài nổi bật), mở rộng F-003/F-004/xw-4; không làm phần theo dõi cá nhân, mạo danh, tương tác giả, deepfake · (3) C: tách thành sản phẩm riêng ngoài X-Workspace
- Chọn: B: chỉ làm phần trên tài khoản/Trang của chính mình qua API chính thức (bình luận + gợi ý AI + duyệt, đăng bài, gom thảo luận, tìm bài nổi bật), mở rộng F-003/F-004/xw-4; không làm phần theo dõi cá nhân, mạo danh, tương tác giả, deepfake
- Lý do (tiêu chí chất lượng cuối): (1) đúng và an toàn: phần A là theo dõi cá nhân, mạo danh, tương tác giả, deepfake — trái Luật 91/2025, Luật 134/2025, điều khoản nền tảng, gây khoá tài khoản doanh nghiệp; Groups API đã gỡ 2024. (3) bền, đơn giản: B dùng lại hộp thư, đăng bài, sổ hành động có duyệt, SocialAPI đã có comments/publish cho cả 4 nền tảng; C nhân đôi hạ tầng. Lát mk-1..mk-6 làm sau vòng harden. Nghiên cứu: docs/research/2026-11-29-social-marketing-toolkit.md
- Đường lùi: Các lát mk-* là mở rộng thêm, bỏ được từng lát; chưa có mã nào thay đổi

### D-040 · 2026-11-29T11:37:03+00:00 · Sau tài liệu 'Yêu cầu kỹ thuật từng MODULE': điều chỉnh phạm vi D-039 thế nào?

- Phương án: (1) A: giữ nguyên D-039 (FB-2/3/4/6, IG-5 vẫn không làm) · (2) B: nhận FB-3/FB-4 qua bản tải dữ liệu của tài khoản đã ủy quyền, FB-6 là quy trình người thật; FB-2 và IG-5 làm ngoài X-Workspace; group Facebook, profile cá nhân, sửa hồ sơ IG/Threads bằng máy, vượt CAPTCHA vẫn không làm; thêm lát 8-10 vào kế hoạch mk · (3) C: nhận toàn bộ 20 module kể cả phần cần tự động hoá trình duyệt
- Chọn: B: nhận FB-3/FB-4 qua bản tải dữ liệu của tài khoản đã ủy quyền, FB-6 là quy trình người thật; FB-2 và IG-5 làm ngoài X-Workspace; group Facebook, profile cá nhân, sửa hồ sơ IG/Threads bằng máy, vượt CAPTCHA vẫn không làm; thêm lát 8-10 vào kế hoạch mk
- Lý do (tiêu chí chất lượng cuối): (1) đúng và an toàn: tài liệu chi tiết đã thêm ủy quyền, cấm danh tính giả, bỏ tự like, cần đồng ý cho ghép mặt; phần còn lại cần tự động hoá trình duyệt trái điều khoản Meta, rủi ro khoá tài khoản công ty. (3) đơn giản: FB-2 và IG-5 không dùng hạ tầng X-Workspace. Chi tiết: docs/research/2026-11-29-social-marketing-toolkit.md §5
- Đường lùi: Lát 8-10 là mở rộng thêm, bỏ được từng lát; chưa có mã nào thay đổi

### D-043 · 2026-11-29T15:37:44+00:00 · Gộp bản cập nhật khung 3.37.0 (.xtemplates-new): overwrite toàn bộ hay gộp có chọn lọc?

- Phương án: (1) A: ghi đè AGENTS.md/CLAUDE.md/xt.yaml bằng bản .xtemplates-new (mất mọi nội dung riêng của dự án) · (2) B: thay nguyên văn agent/skill không có nội dung riêng (framework sở hữu), gộp tay các dòng luật chung vào AGENTS.md/CLAUDE.md/xt.yaml giữ nguyên §1/§9 và giá trị lệnh thật của dự án
- Chọn: B: thay nguyên văn agent/skill không có nội dung riêng (framework sở hữu), gộp tay các dòng luật chung vào AGENTS.md/CLAUDE.md/xt.yaml giữ nguyên §1/§9 và giá trị lệnh thật của dự án
- Lý do (tiêu chí chất lượng cuối): ADR-0003: công cụ quy trình thuộc dự án, sửa qua PR như mã; AGENTS.md/CLAUDE.md/xt.yaml có phần dự án tự điền ([ĐIỀN] của mẫu) không được framework ghi đè, còn agent/skill không có phần dự án riêng nên lấy nguyên bản mới an toàn
- Đường lùi: git diff HEAD~1 -- AGENTS.md CLAUDE.md xt.yaml .claude/agents .claude/skills | git apply -R

### D-044 · 2026-11-29T23:31:01+00:00 · T-521/T-524/T-550 cần Playwright chromium chạy cục bộ (thiếu libnspr4.so); cài qua npx playwright install --with-deps cần sudo apt, bị bộ phân loại Auto chặn hai lần. Xử lý thế nào để có bằng chứng?

- Phương án: (1) A: tự cho phép cài sudo apt trong sandbox này · (2) B: chấp nhận CI (PR 41, run 46295552121, job e2e 1/1 SUCCESS) làm bằng chứng thay cho chạy Playwright cục bộ, ghi rõ lý do · (3) C: để sau, tự cài khi có máy phù hợp
- Chọn: B: chấp nhận CI (PR 41, run 46295552121, job e2e 1/1 SUCCESS) làm bằng chứng thay cho chạy Playwright cục bộ, ghi rõ lý do
- Lý do (tiêu chí chất lượng cuối): Chủ dự án chọn trực tiếp qua AskUserQuestion: chấp nhận CI làm bằng chứng. AGENTS.md mục 7 quy định cổng đầy đủ là CI; CI chạy playwright với đủ system deps (sudo trong runner) và xanh cho cả 3 task. Sandbox phiên này không có quyền cài gói hệ thống, bị classifier Auto chặn hai lần, AGENTS.md mục 4 bị chặn là kết luận.
- Đường lùi: Khi có máy hoặc ảnh container có sẵn Playwright system deps: chạy lại đúng Gate gốc không qua gh run view để có bằng chứng cục bộ đầy đủ, ghi đè evidence cũ

### D-045 · 2026-11-30T01:23:56+00:00 · Duyệt PLAN-harden 2026-11-30 (đợt 2, 115 mục MUST)

- Phương án: (1) Duyệt: 24 task nhóm (a) làm trong phiên; nhóm (b)/(c)/(d) loop defer ngay, không mở task · (2) Hoãn, làm từng nhóm nhỏ hơn
- Chọn: Duyệt: 24 task nhóm (a) làm trong phiên; nhóm (b)/(c)/(d) loop defer ngay, không mở task
- Lý do (tiêu chí chất lượng cuối): Nhóm (a) có Gate máy kiểm ngay trong sandbox; nhóm (b)/(c)/(d) cần hạ tầng/quyền/chữ ký thật không có trong phiên — defer đúng AGENTS.md §6 thay vì giữ mở lẫn vào vòng lặp
- Đường lùi: Xoá PLAN-harden-2026-11-30.md, không ảnh hưởng mã; các defer có thể undefer lại bằng loop attach

### D-046 · 2026-11-30T04:18:04+00:00 · T-612 (FE-FORM-001/002/007): áp schema chung + aria lỗi theo trường cho MỘT form hay cả 9 form?

- Phương án: (1) A: chỉ PostForm (form đăng bài, nhiều trường nhất, đã có idempotency) làm mẫu tham chiếu đầy đủ (schema dùng chung client/server, aria-invalid/aria-describedby, test 3 tầng); 8 form còn lại giữ nguyên, theo cùng khuôn ở PR sau · (2) B: làm cả 9 form trong cùng một task/PR
- Chọn: A: chỉ PostForm (form đăng bài, nhiều trường nhất, đã có idempotency) làm mẫu tham chiếu đầy đủ (schema dùng chung client/server, aria-invalid/aria-describedby, test 3 tầng); 8 form còn lại giữ nguyên, theo cùng khuôn ở PR sau
- Lý do (tiêu chí chất lượng cuối): (1) đúng & an toàn: PostForm đã đủ phức tạp để chứng minh khuôn (nhiều trường, có hẹn giờ cần validate runtime); làm vội 9 form rủi ro sai sót cao hơn làm kỹ 1 form. (3) bền, đơn giản: PLAN quy ước task ≤ 1 ngày; 9 form x schema+aria+test là nhiều ngày, nên tách lát theo AGENTS.md §4 (nhỏ, đảo ngược được, mỗi lát một PR).
- Đường lùi: Tick BLUEPRINT FE-FORM-00x về [~] (đã làm, chưa phủ hết) thay vì [x]; làm tiếp form còn lại ở task/PR riêng không ảnh hưởng mã đã có

### D-047 · 2026-11-30T04:25:52+00:00 · T-613 (UX-STATE-001/006/008, UX-CONTENT-005): phạm vi dialog xác nhận + Storybook đến đâu?

- Phương án: (1) A: xây ConfirmSubmitButton dùng chung, áp cho MỘT hành động không hoàn tác thật đang thiếu xác nhận (Xoá kết nối); không đưa Storybook vào dự án (đã có vitest+Testing Library từ T-611); checklist dark-pattern thêm vào PR template toàn dự án (rẻ, áp dụng ngay) · (2) B: áp dialog xác nhận cho mọi hành động không hoàn tác (xoá tài khoản, tắt webhook, xoá post) + cài Storybook cho 4-story mỗi component trong cùng task
- Chọn: A: xây ConfirmSubmitButton dùng chung, áp cho MỘT hành động không hoàn tác thật đang thiếu xác nhận (Xoá kết nối); không đưa Storybook vào dự án (đã có vitest+Testing Library từ T-611); checklist dark-pattern thêm vào PR template toàn dự án (rẻ, áp dụng ngay)
- Lý do (tiêu chí chất lượng cuối): (1) đúng & an toàn: 'Xoá kết nối' là lỗ hổng thật (không có xác nhận nào trước đây) — ưu tiên sửa đúng chỗ rủi ro nhất trước. (3) bền, đơn giản: Storybook là công cụ UI thứ hai chỉ để sinh 4 story/component trong khi vitest+Testing Library (T-611) đã test được cả 4 trạng thái bằng cách khác, không cân xứng chi phí/lợi ích cho một task; tách lát theo AGENTS.md §4.
- Đường lùi: Tick BLUEPRINT UX-STATE-001/006 về [~] thay vì [x]; làm tiếp các hành động/form còn lại hoặc thêm Storybook ở task riêng không ảnh hưởng mã đã có

### D-048 · 2026-11-30T04:52:29+00:00 · T-620: release-please tạo tag rời (lightweight) qua REST API — làm sao có annotated tag mà không force-push nhánh?

- Phương án: (1) Dùng REST API tạo tag object (annotated) rồi PATCH ref tags/<TAG> trỏ lại, trong job riêng sau release-please · (2) Bỏ qua annotated tag, chỉ thêm SBOM/checksum (không đáp ứng đủ WF-REL-003) · (3) Tự quản lý tag bằng tay (bỏ release-please), mất tự động CHANGELOG
- Chọn: Dùng REST API tạo tag object (annotated) rồi PATCH ref tags/<TAG> trỏ lại, trong job riêng sau release-please
- Lý do (tiêu chí chất lượng cuối): REST API 'updateRef force:true' trên tag ref không rewrite lịch sử commit, không phải 'git push --force' một nhánh (deny chỉ chặn force-push nhánh/lệnh git push, không chặn REST API gh api) — giữ nguyên tự động hoá release-please, đáp ứng đúng yêu cầu annotated tag
- Đường lùi: Bỏ job release-assets trong .github/workflows/release.yml; quay lại tag rời như cũ

### D-049 · 2026-11-30T04:54:59+00:00 · T-621: mẫu RISK_PATH_RES chung của khung có khớp đủ vùng nhạy cảm thật của X-Workspace không?

- Phương án: (1) Giữ nguyên, không thêm merge_risk_paths (mẫu chung đã đủ) · (2) Thêm merge_risk_paths cho 3 vùng không khớp mẫu chung: src/security/_, src/evidence/_, src/inbox/webhook.ts + src/providers/*/webhook.ts
- Chọn: Thêm merge_risk_paths cho 3 vùng không khớp mẫu chung: src/security/_, src/evidence/_, src/inbox/webhook.ts + src/providers/*/webhook.ts
- Lý do (tiêu chí chất lượng cuối): secret-box.ts (mã hoá khoá nhà cung cấp), evidence/* (blob nội dung tin nhắn thật — PII) và webhook.ts (xác thực chữ ký) không chứa chuỗi auth/crypt/signing/jwt nên lọt khỏi RISK_PATH_RES mặc định — đây là vùng nhạy cảm thật của dự án (lưu khoá thật + dữ liệu người dùng thật qua SocialAPI), phải vào làn chuẩn/ngoại lệ cứng
- Đường lùi: Xoá giá trị merge_risk_paths trong xt.yaml, trả về rỗng

### D-050 · 2026-11-30T05:19:16+00:00 · T-627: @lhci/cli kéo theo transitive sentry@0.50.0 (FSL-1.1-Apache-2.0) + argparse@3.0.4 (PSF-2.0) — cách xử lý license test đỏ?

- Phương án: (1) Thêm PSF-2.0 vào allow chung (license OSI permissive chuẩn) + exception có hạn cho sentry (FSL, chỉ devDependency CI, nhánh không được gọi) · (2) Bỏ @lhci/cli, viết Lighthouse CI bằng cách khác không kéo Sentry
- Chọn: Thêm PSF-2.0 vào allow chung (license OSI permissive chuẩn) + exception có hạn cho sentry (FSL, chỉ devDependency CI, nhánh không được gọi)
- Lý do (tiêu chí chất lượng cuối): PSF-2.0 là license permissive chuẩn OSI (argparse npm, không phải Python runtime) — an toàn thêm vào allow chung. sentry@0.50.0 chỉ là sentry-cli nằm sâu trong cây phụ thuộc của @sentry/bundler-plugins (tính năng upload sourcemap tuỳ chọn của lighthouse, dự án không cấu hình Sentry token nên nhánh đó không chạy) — chỉ devDependency CI, không vào image runtime, rủi ro thực tế rất thấp; thay cả @lhci/cli (công cụ chuẩn, maintain bởi Google) vì một dependency sâu không dùng tới là phí công vô ích
- Đường lùi: Xoá exception 'sentry' và entry 'PSF-2.0' trong license-policy.json; gỡ @lhci/cli

### D-051 · 2026-11-30T05:32:07+00:00 · T-630/XC-DX-006: pre-commit hook hiện chạy toàn bộ npm test (~5-15 phút), không < 30s — có nên thu hẹp test_fast theo file đổi không?

- Phương án: (1) Giữ nguyên gate-fast chạy full test suite (đúng/an toàn hơn tốc độ); ghi nợ XC-DX-006, không tự ý nới · (2) Cấu hình test_fast dùng vitest related/--changed theo XT_CHANGED_FILES
- Chọn: Giữ nguyên gate-fast chạy full test suite (đúng/an toàn hơn tốc độ); ghi nợ XC-DX-006, không tự ý nới
- Lý do (tiêu chí chất lượng cuối): Nhiều test cổng (tests/config/*) đọc file qua fs.readFileSync thay vì import — đồ thị phụ thuộc tĩnh của vitest related/--changed sẽ bỏ sót chúng khi sửa đúng những file đó (BLUEPRINT.md, xt.yaml, license-policy.json, workflow...), có thể làm lọt lỗi thật qua cổng commit. Vi phạm AGENTS.md §4 'không làm cổng xanh bằng cách nới cấu hình'. Ưu tiên (1) đúng và an toàn theo AGENTS.md §5 cao hơn tốc độ — giữ cổng đầy đủ, chấp nhận pre-commit chậm, để nợ XC-DX-006 cho đợt sau khi có giải pháp an toàn hơn (vd tách whitelist file đọc-bằng-fs khỏi phạm vi rút gọn)
- Đường lùi: Cấu hình xt.yaml test_fast dùng vitest related/--changed; bỏ ghi nợ XC-DX-006

### D-052 · 2026-12-01T16:45:30+00:00 · Đưa kế hoạch Zalo, Facebook, TikTok và Shopee vào repo theo hướng nào?

- Phương án: (1) A: bổ sung nghiên cứu và roadmap vào X-Workspace hiện có; giữ ADR-0002/0007, tái sử dụng provider/inbox/evidence/AI/actions; native adapter và quyền từng kênh là phần triển khai sau, không đổi MVP hay bật gửi thật trong lát tài liệu · (2) B: tạo repo X-Zalo hoặc gateway Fastify, Redis, MinIO riêng rồi tích hợp lại vào X-Workspace
- Chọn: A: bổ sung nghiên cứu và roadmap vào X-Workspace hiện có; giữ ADR-0002/0007, tái sử dụng provider/inbox/evidence/AI/actions; native adapter và quyền từng kênh là phần triển khai sau, không đổi MVP hay bật gửi thật trong lát tài liệu
- Lý do (tiêu chí chất lượng cuối): Chủ dự án yêu cầu đưa kế hoạch vào repo. Social-Manager đã đổi tên thành X-Workspace; main đã có nền hội thoại, bằng chứng và action ledger. Phương án A giữ một codebase, ít hạ tầng, có nguồn và cổng kiểm chứng quyền; không suy từ đăng nhập hoặc API đơn hàng sang quyền chat, không đảo D-039/D-040. PROJECT/SCOPE được xét trước lát native adapter vì hiện chưa thuộc MVP.
- Đường lùi: Revert commit tài liệu; không có migration, runtime, credential hoặc hành động gửi thật bị thay đổi.

### D-053 · 2026-12-02T08:16:11+00:00 · Duyệt PLAN-harden 2026-12-02 và cách đưa X-Templates v3.39.0 vào X-Workspace?

- Phương án: (1) Đồng bộ thay đổi theo SHA vào fork đã tiếp quản, giữ cổng, L3 và nghiệm thu của dự án · (2) Ghi đè bằng bản cài upstream, quản lý lại như một bản cài chuẩn
- Chọn: Đồng bộ thay đổi theo SHA vào fork đã tiếp quản, giữ cổng, L3 và nghiệm thu của dự án
- Lý do (tiêu chí chất lượng cuối): ADR-0003 quy định công cụ thuộc dự án. Hợp nhất ba phía giữ được các vá riêng, có thể kiểm qua gate và đảo ngược bằng một PR.
- Đường lùi: Revert PR đồng bộ khi cần, giữ nguyên xt.yaml và các bản ghi nghiệm thu.

### D-055 · 2026-12-02T13:43:30+00:00 · AUD-SEC-007: hạn secret webhook trước khi xoay?

- Phương án: (1) Cho phép secret cũ tối đa 24 giờ; secret cũ không có thời hạn lưu từ trước bị từ chối · (2) Chỉ chấp nhận secret hiện hành ngay sau khi xoay
- Chọn: Cho phép secret cũ tối đa 24 giờ; secret cũ không có thời hạn lưu từ trước bị từ chối
- Lý do (tiêu chí chất lượng cuối): Giữ thời gian chuyển tiếp có giới hạn, ngăn secret cũ hiệu lực vô hạn; ghi nhận dữ liệu cũ thiếu hạn theo hướng an toàn.
- Đường lùi: Revert PR và migration xuống; phục hồi hành vi secret trước nếu chủ dự án chấp nhận rủi ro.

### D-056 · 2026-12-02T14:20:35+00:00 · Tự kích CI cho PR phát hành bằng xác thực nào?

- Phương án: (1) Dùng secret XT_RELEASE_TOKEN riêng khi có, nếu thiếu giữ GITHUB_TOKEN và yêu cầu duyệt workflow · (2) Tiếp tục chỉ dùng GITHUB_TOKEN và duyệt từng workflow
- Chọn: Dùng secret XT_RELEASE_TOKEN riêng khi có, nếu thiếu giữ GITHUB_TOKEN và yêu cầu duyệt workflow
- Lý do (tiêu chí chất lượng cuối): Release Please hỗ trợ token riêng để sự kiện PR kích CI; giữ fallback khi chưa có tài khoản hoặc token thật, không ghi bí mật trong mã và không thay required checks.
- Đường lùi: Revert thay đổi workflow và gỡ secret XT_RELEASE_TOKEN khỏi GitHub.

### D-057 · 2026-12-02T14:35:10+00:00 · Đặt mức tự chủ merge theo yêu cầu chủ dự án?

- Phương án: (1) Đặt merge_autonomy L4; giữ chính sách ngoại lệ cứng và các cổng hiện hành · (2) Giữ merge_autonomy L3
- Chọn: Đặt merge_autonomy L4; giữ chính sách ngoại lệ cứng và các cổng hiện hành
- Lý do (tiêu chí chất lượng cuối): Chủ dự án yêu cầu bật L4. Mức này chỉ có hiệu lực khi được merge vào nhánh đích; các chính sách review, ngoại lệ cứng, ruleset và cổng phát hành vẫn áp dụng. Dự án chưa cấu hình đích canary.
- Đường lùi: Revert PR cấu hình để trở về L3.

### D-058 · 2026-12-02T14:39:55+00:00 · Ai merge PR ngoại lệ cứng khi dùng L4?

- Phương án: (1) Agent merge sau khi merge-check và CI đạt, bằng merge_hard_exceptions auto · (2) Người merge PR ngoại lệ cứng, bằng merge_hard_exceptions human
- Chọn: Agent merge sau khi merge-check và CI đạt, bằng merge_hard_exceptions auto
- Lý do (tiêu chí chất lượng cuối): Chủ dự án trực tiếp yêu cầu chuyển sang agent. Phạm vi gồm đường dẫn auth, bảo mật và dữ liệu cá nhân; quyết định chấp nhận rủi ro này nhưng giữ các cổng, ruleset và điều kiện của khung.
- Đường lùi: Revert PR cấu hình để đặt merge_hard_exceptions về human.

### D-059 · 2026-12-02T17:02:27+00:00 · Danh tính nào tạo PR phát hành và kích CI?

- Phương án: (1) GitHub App cấp installation token ngắn hạn cho repo · (2) Personal access token của người dùng
- Chọn: GitHub App cấp installation token ngắn hạn cho repo
- Lý do (tiêu chí chất lượng cuối): Thay D-056: PR mang danh tính bot phù hợp chính sách hiện hành; token giới hạn repo và thời hạn, không nới cổng.
- Đường lùi: Revert workflow và gỡ variable cùng secret của App.

### D-060 · 2026-12-02T23:15:37+00:00 · Cách xử lý ID nguồn tin nhắn quá dài khi tạo bằng chứng?

- Phương án: (1) Giữ ID cũ khi hợp lệ, dùng UUID tin nhắn nội bộ trong namespace riêng khi vượt trần · (2) Bỏ qua hoặc thử lại mãi tin nhắn có ID quá dài
- Chọn: Giữ ID cũ khi hợp lệ, dùng UUID tin nhắn nội bộ trong namespace riêng khi vượt trần
- Lý do (tiêu chí chất lượng cuối): Giữ khả năng truy nguyên qua messageId, không kẹt hàng đợi và không thay đổi khoá đã dùng của tin hợp lệ.
- Đường lùi: Revert thay đổi; bằng chứng đã tạo vẫn gắn với tin nhắn qua messageId.

### D-061 · 2026-12-02T23:45:33+00:00 · Giảm thời gian CI bằng cách nào mà vẫn giữ toàn bộ test và ngưỡng coverage?

- Phương án: (1) Chia gate và coverage thành 8 runner mỗi nhóm, gộp và kiểm đủ tệp cùng coverage thực tế · (2) Giữ hai job đơn lẻ chạy toàn bộ suite
- Chọn: Chia gate và coverage thành 8 runner mỗi nhóm, gộp và kiểm đủ tệp cùng coverage thực tế
- Lý do (tiêu chí chất lượng cuối): Các runner GitHub chạy độc lập; phân phối cả hai đường dài, quality chỉ xanh sau mọi phần và ngưỡng coverage gộp đạt.
- Đường lùi: Revert PR để khôi phục hai job đơn lẻ; ruleset và ngưỡng coverage giữ nguyên.

### D-062 · 2026-12-03T14:43:21+00:00 · Phát triển các mảng vận hành chuỗi còn thiếu và cho admin bật/tắt theo cách nào?

- Phương án: (1) Registry module/playbook trong mã + bảng workspace_features trong Postgres, hai khoá (env người vận hành + cờ workspace), lộ trình M0-M7 bắt đầu bằng MOD-00 · (2) OpenFeature SDK + provider tự host cho cờ, module làm theo yêu cầu từng mảng · (3) Thêm cột boolean trên workspaces cho từng module
- Chọn: Registry module/playbook trong mã + bảng workspace_features trong Postgres, hai khoá (env người vận hành + cờ workspace), lộ trình M0-M7 bắt đầu bằng MOD-00
- Lý do (tiêu chí chất lượng cuối): Kiểm ở server, tự host, không phụ thuộc mới, tắt không mất dữ liệu, thêm playbook không cần migration; module nhạy cảm (HCNS, CRM) chỉ owner bật theo cách hiểu chặt hơn; OpenFeature giữ làm đường mở rộng sau requireFeature()
- Đường lùi: Kế hoạch chưa triển khai: revert commit tài liệu; nếu MOD-00 đã merge thì migration down xoá bảng workspace_features và gỡ requireFeature (module mặc định bật nên hành vi cũ giữ nguyên)

### D-066 · 2026-12-03T14:45:56+00:00 · Thứ tự hoàn thiện Facebook Page và harden

- Phương án: (1) Xây kết nối trực tiếp theo lát có kiểm thử, xác minh quyền trước khi bật thực tế · (2) Bật toàn bộ tích hợp trước khi xác minh quyền và dữ liệu
- Chọn: Xây kết nối trực tiếp theo lát có kiểm thử, xác minh quyền trước khi bật thực tế
- Lý do (tiêu chí chất lượng cuối): Giữ cách ly dữ liệu, khả năng rollback và minh bạch giới hạn; không phụ thuộc tài khoản thật để kiểm mã cục bộ
- Đường lùi: Tắt từng adapter và hoàn nguyên PR theo lát

### D-067 · 2026-12-03T22:24:02+00:00 · Cách ngăn typecheck và build tranh chấp .next trong gate-par?

- Phương án: (1) Khóa hai lệnh Next trong cổng dự án · (2) Chạy lại CI khi lỗi xuất hiện
- Chọn: Khóa hai lệnh Next trong cổng dự án
- Lý do (tiêu chí chất lượng cuối): Giữ đầy đủ typecheck và build, tránh xung đột tệp sinh; lint và test vẫn theo cổng hiện hành.
- Đường lùi: Khôi phục lệnh cổng sau khi Next hoặc bộ điều phối cách ly thư mục sinh.

### D-068 · 2026-12-04T00:31:14+00:00 · Có cho tắt module hiện hữu khi chưa bảo vệ mọi route và job?

- Phương án: (1) Từ chối tắt cho tới khi các hàng rào hoàn chỉnh · (2) Cho ghi cờ tắt ngay và bổ sung hàng rào sau
- Chọn: Từ chối tắt cho tới khi các hàng rào hoàn chỉnh
- Lý do (tiêu chí chất lượng cuối): Giữ trạng thái cờ nhất quán với hành vi và tránh tiếp tục xử lý dữ liệu khi người dùng nghĩ module đã tắt.
- Đường lùi: Sau khi chứng minh các hàng rào đầy đủ, thay điều kiện từ chối bằng kiểm tra theo module và bổ sung kiểm thử.

### D-069 · 2026-12-04T03:05:15+00:00 · Khi kho bằng chứng tắt, tác vụ xuất dữ liệu được cấp quyền có còn đọc bản gốc?

- Phương án: (1) Cho phép đường xuất được kiểm quyền riêng và giới hạn workspace · (2) Chặn toàn bộ xuất nội dung khi module tắt
- Chọn: Cho phép đường xuất được kiểm quyền riêng và giới hạn workspace
- Lý do (tiêu chí chất lượng cuối): Giữ khả năng xuất dữ liệu hiện có cho người có quyền, trong khi truy cập thường và tìm kiếm vẫn bị chặn; không cấp quyền đọc mới cho thành viên.
- Đường lùi: Gỡ đường đọc dành riêng cho xuất và khôi phục kiểm module tại xuất nếu chính sách sản phẩm thay đổi.

### D-070 · 2026-12-04T03:24:07+00:00 · Dựng lại chỉ mục toàn hệ thống khi một workspace có module bị tắt?

- Phương án: (1) Dừng trước khi xóa chỉ mục nếu không thể dựng đủ · (2) Xóa toàn bộ rồi bỏ qua workspace bị tắt
- Chọn: Dừng trước khi xóa chỉ mục nếu không thể dựng đủ
- Lý do (tiêu chí chất lượng cuối): Tránh mất chỉ mục hiện có và tránh đọc blob của workspace bị chặn; cho người vận hành kết quả rõ ràng.
- Đường lùi: Sau khi có cơ chế dựng chỉ mục theo workspace và kiểm đồng thời đầy đủ, thay bằng xử lý từng workspace.

### D-071 · 2026-12-05T09:31:31+00:00 · Phạm vi thành viên cho dữ liệu cửa hàng được cấp như thế nào?

- Phương án: (1) Cấp quyền theo vùng hoặc cửa hàng tường minh, mặc định không có phạm vi; owner và admin quản lý toàn workspace · (2) Mọi thành viên workspace mặc định xem toàn bộ cửa hàng và chỉ lọc trên giao diện
- Chọn: Cấp quyền theo vùng hoặc cửa hàng tường minh, mặc định không có phạm vi; owner và admin quản lý toàn workspace
- Lý do (tiêu chí chất lượng cuối): Giới hạn theo phạm vi được cấp ở server, tránh lộ dữ liệu giữa cửa hàng và giữ khả năng quản trị của owner và admin.
- Đường lùi: Thu hồi các gán phạm vi, hoàn nguyên tính năng theo từng PR; dữ liệu cửa hàng được giữ để xuất hoặc xóa theo chính sách workspace.

### D-072 · 2026-12-05T18:27:55+00:00 · Bổ sung ý tưởng đọc và trả lời tin nhắn đáng tin cậy vào X-Workspace theo hướng nào?

- Phương án: (1) Mở rộng nền hiện có bằng thiết kế ngữ cảnh theo người nhận, duyệt gắn phiên bản và đối soát có bằng chứng; nối MC-06/MC-07 và MOD-01; browser cá nhân chỉ nghiên cứu MC-R1 · (2) Thêm một hệ nhiều agent, Browser Use, Redis/BullMQ và vector riêng để tự đọc và gửi · (3) Chỉ lưu gợi ý chung trong chat, chưa đưa vào tài liệu dự án
- Chọn: Mở rộng nền hiện có bằng thiết kế ngữ cảnh theo người nhận, duyệt gắn phiên bản và đối soát có bằng chứng; nối MC-06/MC-07 và MOD-01; browser cá nhân chỉ nghiên cứu MC-R1
- Lý do (tiêu chí chất lượng cuối): Giữ ADR-0002/0005/0007, dùng Postgres và pg-boss sẵn có; ưu tiên khoảng trống thấy trong mã về phiên bản người duyệt đã xem, quyền chia sẻ với người nhận, kiểm trước gửi và đối soát. Phạm vi lần này là tài liệu đề xuất, không đổi runtime, PROJECT/SCOPE, quyền tài khoản hay cờ gửi. ADR-0010 giữ proposed; triển khai và tự gửi cần spec cùng cổng tương ứng.
- Đường lùi: Revert commit tài liệu đề xuất; không có migration, phụ thuộc hay trạng thái tài khoản cần hoàn tác.

### D-073 · 2026-12-05T18:47:11+00:00 · Tích hợp Hermes để giao việc qua Telegram hoặc Zalo theo ranh giới nào?

- Phương án: (1) Bổ sung thiết kế X-Workspace sở hữu command identity và task ledger, Hermes thực thi qua Runs API; Telegram DM trước, Zalo Bot sau kiểm chứng contract · (2) Dùng trực tiếp Hermes gateway và plugin Zalo cộng đồng rồi đồng bộ kết quả về inbox · (3) Đổi endpoint ModelPort hiện tại sang Hermes để nhận cả sinh chữ và thực thi tool
- Chọn: Bổ sung thiết kế X-Workspace sở hữu command identity và task ledger, Hermes thực thi qua Runs API; Telegram DM trước, Zalo Bot sau kiểm chứng contract
- Lý do (tiêu chí chất lượng cuối): Giữ một nơi cấp quyền và theo dõi công việc, tận dụng Postgres/pg-boss, tách trạng thái task khỏi gửi thông báo. API Hermes stable đã đối chiếu nhưng plugin Zalo có điểm bất nhất tĩnh; cần pin, capability probe và test. D-073 bổ sung đề xuất ADR-0011/kế hoạch HT trong đợt nghiên cứu, chưa đổi runtime, scope, D-029 hoặc cấp quyền tài khoản thật.
- Đường lùi: Revert tài liệu đề xuất; khi triển khai phải chặn admission mới, quiesce runner và đối soát effect chưa rõ trước tháo adapter, giữ task/receipt/audit.

### D-074 · 2026-12-05T18:53:27+00:00 · Sau khi chủ dự án chọn triển khai nền Hermes và Telegram ngay, phạm vi lát F-008 là gì?

- Phương án: (1) Triển khai nền owner DM cho một workspace/runtime chuyên dụng: pairing có xác nhận, task ledger bền, Runs API submit/status/stop và notification riêng; tắt mặc định, mở lại các miễn trừ agent của D-029 · (2) Chỉ lưu tài liệu và chờ một đợt triển khai khác · (3) Bật gateway Hermes toàn quyền và plugin Zalo cộng đồng ngay để nhận mọi tin
- Chọn: Triển khai nền owner DM cho một workspace/runtime chuyên dụng: pairing có xác nhận, task ledger bền, Runs API submit/status/stop và notification riêng; tắt mặc định, mở lại các miễn trừ agent của D-029
- Lý do (tiêu chí chất lượng cuối): Chủ dự án đã xác nhận triển khai nền. Lát nhỏ có đường chạy thực và test fixture, không cần token thật để viết/test. Runs API không có allowlist tool per request, vì vậy không nhận định prompt/profile name là sandbox; giới hạn một workspace, owner, consent riêng, không nối dữ liệu inbox hay auto-approve. Task có tối đa một run; unknown không tự retry. Zalo Bot còn cần kiểm chứng contract và endpoint nên giữ spike. F-008/ADR-0011 ghi rõ phần foundation và phần agent policy còn mở.
- Đường lùi: Tắt admission mới, yêu cầu dừng runtime đã biết rồi đối soát unknown trước rollback; migration down chỉ sau xuất ledger và xác nhận không còn run/effect đang bay. Giữ bot tokens ngoài repo.

### D-096 · 2026-12-06T01:38:15+00:00 · Ghi dấu vết người nhận phạm vi khi định danh dài hơn giới hạn audit như thế nào?

- Phương án: (1) Ghi SHA-256 định danh làm targetId có tiền tố, cùng loại và ID tài nguyên; không ghi tên hoặc nội dung · (2) Ghi định danh gốc và chấp nhận cắt ngắn tại 128 ký tự
- Chọn: Ghi SHA-256 định danh làm targetId có tiền tố, cùng loại và ID tài nguyên; không ghi tên hoặc nội dung
- Lý do (tiêu chí chất lượng cuối): Dấu vết ổn định không phụ thuộc độ dài đầu vào và tránh cắt nhầm người nhận; vẫn đối chiếu bằng cách băm định danh nội bộ đã biết
- Đường lùi: Giữ định dạng nhật ký cũ; thay cách ghi trong dịch vụ tương lai mà không sửa các sự kiện đã ghi

### D-097 · 2026-12-13T07:57:07+00:00 · Đưa X-Templates v3.40.0 (mới nhất, 2026-12-11) vào X-Workspace bằng cách nào và phạm vi nào?

- Phương án: (1) Đồng bộ ba phía theo diff v3.39.0→v3.40.0 vào fork đã tiếp quản: scripts, framework, hook nhỏ, agent, skill hiện có; bỏ skill miền mới, gói pack, bộ cài; guard.py (1,4 MB, 112 chỗ đổi) chờ người áp bằng lệnh có sẵn · (2) Chạy install.py ghi đè bản cài upstream · (3) Giữ 3.39.0, không đồng bộ
- Chọn: Đồng bộ ba phía theo diff v3.39.0→v3.40.0 vào fork đã tiếp quản: scripts, framework, hook nhỏ, agent, skill hiện có; bỏ skill miền mới, gói pack, bộ cài; guard.py (1,4 MB, 112 chỗ đổi) chờ người áp bằng lệnh có sẵn
- Lý do (tiêu chí chất lượng cuối): ADR-0003/D-053: công cụ thuộc dự án, hợp nhất ba phía giữ vá riêng (bind_release_document tách mô-đun, chốt --pr-json, DESIGN: không ghi tên model vào commit). Guard chặn ghi hook qua Bash và Edit không khả thi cho guard.py nên không áp hàng rào lỏng hơn; phần còn lại đã áp và doctor/ci-check/check-links xanh. Skill ui-* và pack site-cms-ts không nằm trong bộ skill dự án nên chưa nhận.
- Đường lùi: Revert PR đồng bộ; khôi phục nhãn .xtemplates/VERSION xw-3 3.39.0; xt.yaml và sổ nghiệm thu giữ nguyên.

### D-098 · 2026-12-13T12:25:05+00:00 · Dự án giữ hành vi mặc định mới của khung 3.40 về người merge và tuyến reviewer như thế nào?

- Phương án: (1) Nhận mặc định upstream: merge_actor steward (pr-steward.yml merge, phiên chỉ chờ) và reviewer-alt opus/xhigh nhận clean với mọi người viết; không khai thêm khoá trong xt.yaml · (2) Khai merge_actor: session để phiên tự merge, giữ reviewer-alt cũ
- Chọn: Nhận mặc định upstream: merge_actor steward (pr-steward.yml merge, phiên chỉ chờ) và reviewer-alt opus/xhigh nhận clean với mọi người viết; không khai thêm khoá trong xt.yaml
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: mặc định steward chặt hơn session theo thứ tự human > steward > session của khung; đổi khoá HARD_GATED đòi người merge nên không tự khai. Quan sát #102 được merge tự động sau CI xanh. Đã cập nhật CLAUDE.md/AGENTS.md cho khớp agent reviewer-alt xhigh. Trigger pr-steward.yml của dự án chỉ nghe workflow CI nên PR có thể chờ lượt cron 10 phút; đồng bộ trigger là việc riêng.
- Đường lùi: Đặt merge_actor: session trong xt.yaml qua PR có người merge, và khôi phục effort high của reviewer-alt

### D-123 · 2026-12-11T23:40:33+00:00 · Yêu cầu có header next-router-prefetch có được bỏ qua proxy bảo mật không?

- Phương án: (1) Chạy proxy cho cả prefetch và mọi method của route không tĩnh, vẫn loại tài nguyên static · (2) Bỏ qua proxy nếu client tự gửi header prefetch và dựa vào CORS cùng lớp bảo vệ khác
- Chọn: Chạy proxy cho cả prefetch và mọi method của route không tĩnh, vẫn loại tài nguyên static
- Lý do (tiêu chí chất lượng cuối): Không để đầu vào do client kiểm soát vô hiệu hóa kiểm CSRF và header bảo mật; kiểm prefetch cùng luồng thật, chấp nhận thêm chi phí proxy
- Đường lùi: Hoàn nguyên matcher và test sau khi có cơ chế bảo vệ tương đương cho mọi method và prefetch

### D-124 · 2026-12-13T15:26:52+00:00 · Đối soát send_unknown có được tự xác nhận khi có nhiều tin gửi đi cùng chữ hoặc tin đã gắn action khác không?

- Phương án: (1) Giữ cách cũ: xác nhận ở tin đầu tiên khớp chữ · (2) Chỉ xác nhận khi đúng một tin khớp và chưa gắn action nào; còn lại giữ send_unknown, ghi ambiguous, để người quyết
- Chọn: Chỉ xác nhận khi đúng một tin khớp và chưa gắn action nào; còn lại giữ send_unknown, ghi ambiguous, để người quyết
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: văn bản giống nhau không phải biên nhận (AC-RM-14); nhầm tin thủ công thành tin của hệ thống làm khách thấy trạng thái sai và có thể bỏ sót tin chưa gửi. Giá phải trả là phải đọc tới biên cửa sổ (tối đa 3 trang) và vài ca cần người xác nhận; vẫn chưa phải biên nhận thật, phần correlation theo receipt còn lại của RM-03.
- Đường lùi: Đưa vòng lặp đối soát về trả về tin khớp đầu tiên; xoá ambiguous khỏi UI; hoàn nguyên test reconcile-ambiguous

### D-125 · 2026-12-13T15:56:22+00:00 · POST gửi tin gặp 429 có Retry-After được thử lại mấy lần ở tầng HTTP khi chính sách của SocialAPI chưa xác minh?

- Phương án: (1) Giữ như GET: tối đa 2 lần thử lại (tổng 3 request) · (2) Chặt hơn cho POST: tối đa 1 lần thử lại, chỉ khi có Retry-After, cấu hình riêng maxPostRetries · (3) Tắt hoàn toàn thử lại POST ở transport, trả 429 cho tầng sổ hành động
- Chọn: Chặt hơn cho POST: tối đa 1 lần thử lại, chỉ khi có Retry-After, cấu hình riêng maxPostRetries
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: gửi tin có tác động ra ngoài và chưa xác minh được ngữ nghĩa 429 cho POST của nhà cung cấp, nên giảm số request lặp tới mức tối thiểu nhưng vẫn hấp thụ đợt nghẽn ngắn (RFC 6585: 429 là từ chối trước xử lý). Tắt hẳn làm người dùng phải gửi lại thủ công ở mọi đợt nghẽn thoáng qua. Số request thật = 1 + maxPostRetries, không suy từ attempts của sổ (AC-RM-12).
- Đường lùi: Đặt maxPostRetries mặc định bằng maxRetries (hoặc 0 để tắt) trong client.ts; test post-retry.test.ts đổi theo

### D-126 · 2026-12-14T01:42:22+00:00 · Làm sao để pr-steward xét ngay một PR nháp đã xong CI khi nó chuyển sang sẵn sàng, thay vì chờ cron có thể trễ hàng giờ?

- Phương án: (1) Thêm ready_for_review vào trigger pull_request của CI: ready thì CI chạy lại, workflow_run đánh thức steward · (2) Thêm pull_request_target (ready_for_review) vào pr-steward kèm ngoại lệ ci-check-allow cho XT_STEWARD_TOKEN · (3) Giữ nguyên, chờ cron hoặc người bấm
- Chọn: Thêm ready_for_review vào trigger pull_request của CI: ready thì CI chạy lại, workflow_run đánh thức steward
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: không thêm trigger pull_request* vào workflow có token quyền merge (WF-CI-023, chống đường tấn công qua PR); đơn giản, theo chuẩn, đảo ngược được. Giá phải trả: một lượt CI lặp khi ready (CI đã xanh ở cùng head) và độ trễ bằng thời gian CI; chấp nhận vì tránh nới cổng bảo mật.
- Đường lùi: Bỏ ready_for_review khỏi types của pull_request trong .github/workflows/ci.yml

### D-127 · 2026-12-14T02:14:52+00:00 · Khi lúc gửi phát hiện đích đã đổi hoặc người yêu cầu mất quyền, hành động kết thúc ở trạng thái nào?

- Phương án: (1) failed kèm mã target_changed / permission_revoked (cuối cùng, người phải yêu cầu gửi lại) · (2) blocked kèm lý do chính sách (cùng nhóm với rate_limited, có thể tự thử lại) · (3) Âm thầm gửi theo đích/quyền hiện tại
- Chọn: failed kèm mã target_changed / permission_revoked (cuối cùng, người phải yêu cầu gửi lại)
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: đích đổi hoặc quyền bị thu hồi không tự hết nên không có gì để thử lại; failed là trạng thái cuối, buộc người xem lại hội thoại và yêu cầu mới (không gửi sang đích mới lấy được, không dùng quyền cũ). blocked dành cho chính sách có thể đổi theo thời gian (hạn mức, cửa sổ). Không cần migration vì error_code là text.
- Đường lùi: Chuyển hai nhánh trong dispatch.precheck sang blocked() với BlockReason mới và nhãn tương ứng; hoàn nguyên dispatch-checks.test.ts

### D-128 · 2026-12-14T04:26:10+00:00 · Đối soát send_unknown quét hết 3 trang mà chưa tới mốc thời gian gửi và không thấy tin: ghi not_found hay trạng thái riêng?

- Phương án: (1) Giữ not_found như cũ (không phân biệt đã quét đủ hay chưa) · (2) Ghi incomplete khi chưa quét tới mốc, not_found chỉ khi đã quét đủ; cả hai giữ send_unknown · (3) Quét thêm trang cho tới mốc (không giới hạn 3 trang)
- Chọn: Ghi incomplete khi chưa quét tới mốc, not_found chỉ khi đã quét đủ; cả hai giữ send_unknown
- Lý do (tiêu chí chất lượng cuối): AC-RM-15: thiếu dữ liệu nguồn không được nói như đã xem đủ. Quét vô hạn trang tốn quota nhà cung cấp và có thể treo; giới hạn 3 trang giữ nguyên. Không đổi trạng thái hay cho gửi lại, chỉ làm kết quả và UI trung thực.
- Đường lùi: Revert PR; reconcile_result là text nên không cần migration, giá trị incomplete cũ hiển thị như không có thông điệp riêng.

### D-129 · 2026-12-14T04:41:07+00:00 · Hiển thị mức bằng chứng giao tin của action confirmed (AC-RM-16): thêm cột lưu hay suy ra từ cột sẵn có?

- Phương án: (1) Thêm cột delivery_evidence (cần migration và backfill) · (2) Suy ra khi đọc từ resolved_by và reconcile_result, không migration · (3) Giữ nhãn Đã gửi như cũ
- Chọn: Suy ra khi đọc từ resolved_by và reconcile_result, không migration
- Lý do (tiêu chí chất lượng cuối): AC-RM-16 chỉ đòi UI không nói mạnh hơn bằng chứng thật. Ba nguồn xác nhận đã phân biệt được bằng cột có sẵn, nên tránh migration trên bảng sổ gửi tin; chưa có tín hiệu giao/đọc nên không có mức đó.
- Đường lùi: Revert PR; không migration. Khi nhà cung cấp có webhook giao/đọc thì thêm cột và mức mới.

### D-130 · 2026-12-14T05:22:32+00:00 · Kiểm lại module và ánh xạ tenant ngay trước khi gửi (RM-02, AC-RM-07/05): kết quả của module đã tắt hoặc kết nối lệch workspace là blocked hay failed?

- Phương án: (1) blocked (có thể tự hết) · (2) failed với mã module_disabled / target_changed · (3) Không kiểm ở dispatch, chỉ kiểm lúc xếp hàng
- Chọn: failed với mã module_disabled / target_changed
- Lý do (tiêu chí chất lượng cuối): Tắt module và ánh xạ lệch tenant không tự hết theo thời gian như hạn mức; failed là trạng thái cuối buộc người yêu cầu xem lại, như D-127. require-feature yêu cầu job kiểm lại ngay trước tác động ra ngoài. Hội thoại, kết nối và action phải cùng workspace: chống gửi bằng khoá của tenant khác.
- Đường lùi: Revert PR; không migration (error_code là text).

### D-131 · 2026-12-14T06:05:18+00:00 · Phát hiện nháp cũ do khách nhắn thêm sau khi người duyệt bấm gửi (RM-02, AC-RM-03): so mốc nào và xử lý ra sao?

- Phương án: (1) So messages.sent_at (giờ nền tảng) với created_at của action (giờ ứng dụng) · (2) Ghi lúc xếp hàng mốc max(messages.created_at) của tin đến (cùng đồng hồ CSDL), dispatch so lại; có tin mới thì failed context_changed · (3) Không kiểm, để UI nhắc
- Chọn: Ghi lúc xếp hàng mốc max(messages.created_at) của tin đến (cùng đồng hồ CSDL), dispatch so lại; có tin mới thì failed context_changed
- Lý do (tiêu chí chất lượng cuối): Giờ nền tảng lệch đồng hồ và có thể cũ hơn lúc hệ thống quan sát (tin trễ), trộn giờ ứng dụng với giờ CSDL gây sai lệch; mốc cùng đồng hồ CSDL chính xác theo nghĩa đã được hệ thống quan sát của AC-RM-03. failed (không blocked) vì người cần đọc tin mới rồi yêu cầu lại; thà không gửi (ADR-0006). Dòng cũ chưa có mốc thì không kiểm, không đổi hành vi. Chưa xử lý sửa/thu hồi tin và tin đi của nhân viên (takeover, AC-RM-04): schema chưa có revision và echo chưa phân biệt được.
- Đường lùi: Revert PR; migration 0031 có đường lùi bỏ cột context_incoming_watermark.

### D-132 · 2026-12-14T06:24:09+00:00 · Hội thoại cũ hơn từng lỗi đồng bộ bị bỏ rơi vì vòng danh sách dừng ở hội thoại đầu tiên không có gì mới (AC-RM-17): sửa bằng cách nào?

- Phương án: (1) Bỏ điều kiện dừng sớm, luôn quét hết danh sách · (2) Sau vòng danh sách, thử lại các hội thoại còn nợ (đã biết last_message_at mà syncedThrough null hoặc cũ hơn) chưa được lượt này thử, có trần 10 và báo more nếu còn · (3) Thêm cột đánh dấu lỗi gần nhất (migration)
- Chọn: Sau vòng danh sách, thử lại các hội thoại còn nợ (đã biết last_message_at mà syncedThrough null hoặc cũ hơn) chưa được lượt này thử, có trần 10 và báo more nếu còn
- Lý do (tiêu chí chất lượng cuối): Giữ được tối ưu dừng sớm (không đọc lại hàng trăm hội thoại không đổi, chi phí và hạn mức nhà cung cấp), nhưng không bỏ rơi hội thoại nợ. Dùng cột sẵn có, không migration; trần giống backfill nên một hội thoại hỏng vĩnh viễn không làm cạn hạn mức, và báo more để coverage trung thực.
- Đường lùi: Revert PR; không migration.

### D-133 · 2026-12-14T07:40:28+00:00 · AC-RM-19: tin có tệp đính kèm mà app chưa đọc được thì hiển thị/lưu thế nào?

- Phương án: (1) Chỉ lưu cờ attachment_type (cột mới, không tải tệp) và nhắc trên giao diện · (2) Tải tệp qua attachment_url/media endpoint để đọc nội dung · (3) Bỏ qua, như hiện tại
- Chọn: Chỉ lưu cờ attachment_type (cột mới, không tải tệp) và nhắc trên giao diện
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: tin chỉ có tệp (text rỗng) hiện không phân biệt được với tin rỗng nên nháp dễ bị tin là đã hiểu đủ; tải tệp cần SSRF/giới hạn/hết hạn URL mà tài liệu chưa xác minh (docs/research/2026-12-14); cờ không mang URL nên không mở bề mặt mới.
- Đường lùi: Migration 0032 có .down.sql bỏ cột; giao diện quay về không đánh dấu

### D-134 · 2026-12-14T08:03:45+00:00 · RM-05: bộ dựng ngữ cảnh phản hồi (audience filter) đặt ở đâu và gồm gì ở lát đầu?

- Phương án: (1) Hàm server thuần CSDL trong src/conversations/reply-context.ts: chỉ tin của hội thoại đích, cờ needsHuman, revision băm; chưa gọi mô hình · (2) Dựng luôn cả retrieval từ knowledge/evidence và prompt cho mô hình · (3) Để RM-06 tự dựng ngữ cảnh khi soạn
- Chọn: Hàm server thuần CSDL trong src/conversations/reply-context.ts: chỉ tin của hội thoại đích, cờ needsHuman, revision băm; chưa gọi mô hình
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: audience phải cưỡng chế TRƯỚC retrieval và mô hình (working.md §3.4), nên làm thành hàm riêng test được bằng CSDL, không để mô hình tự giữ bí mật. Lát nhỏ, đảo ngược được; nguồn knowledge/evidence và khoá nguồn thêm ở lát sau khi có ACL phù hợp (RET-01 mới có storage).
- Đường lùi: Xoá tệp mới; chưa có nơi nào gọi nó nên không ảnh hưởng hành vi hiện có

### D-135 · 2026-12-14T10:06:55+00:00 · RM-05/RM-02: ràng buộc người duyệt với ngữ cảnh họ đã xem bằng cách nào?

- Phương án: (1) requestSend nhận expectedContextRevision tuỳ chọn (băm ngữ cảnh), so lại ngay trước khi xếp hàng; lệch là ConflictError context_changed; giao diện luôn gửi · (2) Bắt buộc expectedContextRevision cho mọi người gọi · (3) Chỉ dựa vào mốc tin đến lúc xếp hàng như hiện nay
- Chọn: requestSend nhận expectedContextRevision tuỳ chọn (băm ngữ cảnh), so lại ngay trước khi xếp hàng; lệch là ConflictError context_changed; giao diện luôn gửi
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: mốc tin đến ghi LÚC XẾP HÀNG nên tin khách đến giữa lúc người duyệt mở trang và lúc bấm gửi vẫn lọt (bản trả lời cũ đi cho tình huống mới). So revision đóng lỗ hổng đó; để tuỳ chọn để không phá người gọi cũ và test hiện có, giao diện (đường thật) luôn gửi. Dựng ngữ cảnh ngoài giao dịch vì PGlite một kết nối bị treo và để không giữ khoá advisory khi đọc; còn cửa sổ hẹp đã ghi trong chú thích.
- Đường lùi: Bỏ tham số tuỳ chọn và trường ẩn của form; hành vi quay về chỉ dựa mốc tin đến

### D-136 · 2026-12-14T10:32:51+00:00 · RM-06: thêm người gọi mô hình thứ hai (đề xuất nháp) thế nào mà giữ ranh giới AI của D-029?

- Phương án: (1) Dịch vụ reply-proposal trong src/ai (chữ vào/chữ ra, không công cụ, không ghi CSDL) + lớp điều phối ai-draft ngoài src/ai tạo nháp source ai; test ranh giới thêm đúng một người gọi · (2) Cho answer.ts soạn cả nháp · (3) Để mô hình gọi thẳng dịch vụ nháp bằng công cụ
- Chọn: Dịch vụ reply-proposal trong src/ai (chữ vào/chữ ra, không công cụ, không ghi CSDL) + lớp điều phối ai-draft ngoài src/ai tạo nháp source ai; test ranh giới thêm đúng một người gọi
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: mô hình chỉ đề xuất, đích do server khoá từ ngữ cảnh, quyền kiểm trước khi gọi mô hình, mã kiểm schema/nguồn/số liệu/guardrail; giữ AI tách khỏi quyền gửi (§4.3). Danh sách người gọi mô hình vẫn đóng (hai tệp) và được test ghim. Không công cụ nên không phải rà lại các mục agent đã miễn.
- Đường lùi: Xoá reply-proposal.ts, ai-draft.ts, dòng container và trả test ranh giới về một người gọi

### D-137 · 2026-12-14T10:51:28+00:00 · Nút xin AI gợi ý nháp trên trang hội thoại: hiện khi nào, tạo nháp thế nào?

- Phương án: (1) Chỉ hiện khi chưa có nháp mở; tạo nháp mới source ai · (2) Luôn hiện; ghi đè/thêm phiên bản lên nháp đang mở
- Chọn: Chỉ hiện khi chưa có nháp mở; tạo nháp mới source ai
- Lý do (tiêu chí chất lượng cuối): Không ghi đè công sức người đang soạn và không đẻ nháp rời; người muốn gợi ý mới bỏ nháp rồi xin lại
- Đường lùi: Xoá ProposeDraftButton và proposeDraftAction; service aiDrafts vẫn dùng được

### D-138 · 2026-12-14T11:45:12+00:00 · Nhập CSV doanh số/tồn: một dòng lỗi thì nhập phần hợp lệ hay từ chối cả tệp?

- Phương án: (1) Từ chối cả tệp, báo lỗi theo dòng, không ghi băm · (2) Nhập các dòng hợp lệ, bỏ dòng lỗi
- Chọn: Từ chối cả tệp, báo lỗi theo dòng, không ghi băm
- Lý do (tiêu chí chất lượng cuối): Cách hiểu chặt hơn (đúng và an toàn): nhập một phần làm báo cáo thiếu số mà không ai biết; sửa tệp rồi nhập lại rẻ vì tệp đã sửa có băm khác và ghi đè theo khoá
- Đường lùi: Đổi service sang nhập phần hợp lệ và trả danh sách dòng bị bỏ; migration không đổi

### D-139 · 2026-12-14T14:45:34+00:00 · Mở module retail.stores thế nào khi D-068 chặn tắt mọi module đã implemented?

- Phương án: (1) Thêm cờ disableSafe theo từng module: chỉ retail.stores (mọi đường vào đều qua requireFeature) được bật/tắt; module lõi vẫn không tắt được · (2) Gỡ D-068 cho mọi module · (3) Giữ retail.stores chưa implemented, không có UI nhập CSV
- Chọn: Thêm cờ disableSafe theo từng module: chỉ retail.stores (mọi đường vào đều qua requireFeature) được bật/tắt; module lõi vẫn không tắt được
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: chỉ mở cho module có đủ cổng; không đụng lõi chưa có cổng route/job/tìm kiếm; owner có đường lùi (tắt lại); dữ liệu đã nhập giữ nguyên khi tắt
- Đường lùi: Đặt lại implemented:false và bỏ disableSafe; bỏ trang settings/modules và trang nhập

### D-140 · 2026-12-14T15:31:09+00:00 · Giao diện nhập CSV bán lẻ nhận tệp tới 5 MB: qua Server Action (nâng giới hạn thân) hay route handler riêng?

- Phương án: (1) Server Action, nâng experimental.serverActions.bodySizeLimit lên 6mb; mẫu tải về là data: URI · (2) Route handler POST riêng có giới hạn 5 MB (thêm vào OpenAPI/CSRF/hợp đồng HTTP)
- Chọn: Server Action, nâng experimental.serverActions.bodySizeLimit lên 6mb; mẫu tải về là data: URI
- Lý do (tiêu chí chất lượng cuối): Cùng đường kiểm Origin/CSRF và requireWorkspace như mọi action khác; không thêm bề mặt HTTP công khai hay đổi OpenAPI. Giới hạn 6mb chỉ là trần thân của action (cũ 1 MB), dịch vụ vẫn kiểm 5 MB trên byte thật và quyền trước khi đọc.
- Đường lùi: Đưa bodySizeLimit về mặc định và chuyển trang sang route handler riêng; dữ liệu đã nhập không đổi.

### D-141 · 2026-12-14T15:46:44+00:00 · Nhập CSV cần ô chọn tệp, nhưng test BE-FILE-001 cấm mọi đường tải lên. Nới thế nào?

- Phương án: (1) Miễn hẹp đúng hai tệp của trang nhập CSV kèm test riêng khoá điều kiện (một ô .csv, chặn cỡ trước khi đọc, không lưu tệp, không tải xuống) · (2) Bỏ tệp, dán nội dung CSV vào ô văn bản (giữ nguyên luật không tải lên) · (3) Giữ cấm tải lên, không làm giao diện nhập
- Chọn: Miễn hẹp đúng hai tệp của trang nhập CSV kèm test riêng khoá điều kiện (một ô .csv, chặn cỡ trước khi đọc, không lưu tệp, không tải xuống)
- Lý do (tiêu chí chất lượng cuối): Cách dán 5 MB / 20.000 dòng vào textarea không dùng được với chủ cửa hàng xuất từ Excel; nhập từ tệp là nhu cầu cốt lõi của F-009. Tệp chỉ đọc vào bộ nhớ, parse UTF-8 nghiêm ngặt, không lưu đĩa/blob nên các rủi ro BE-FILE (lưu, thực thi, đường dẫn) không phát sinh; miễn theo đúng mẫu xuất dữ liệu cá nhân đã có (có test khoá phạm vi). Tải mẫu qua data: URI/route bị bỏ để không mở thêm đường tải xuống (FE-SEC-002), mẫu hiển thị trong trang.
- Đường lùi: Xoá hai tệp app/.../retail/import, bỏ miễn RETAIL_CSV_UPLOAD trong web-security.test.ts và đưa csrf-origin.test.ts về cấm serverActions.

### D-142 · 2026-12-14T17:04:55+00:00 · expectedContextRevision của requestSend vẫn tuỳ chọn: bắt buộc hay giữ tuỳ chọn?

- Phương án: (1) Giữ tuỳ chọn (người gọi cũ không phải đổi) · (2) Bắt buộc: thiếu hoặc sai dạng là ValidationError; nút gửi chỉ hiện khi dựng được ngữ cảnh
- Chọn: Bắt buộc: thiếu hoặc sai dạng là ValidationError; nút gửi chỉ hiện khi dựng được ngữ cảnh
- Lý do (tiêu chí chất lượng cuối): Chỉ một người gọi thật (Server Action) và nó luôn gửi trường này; tuỳ chọn nghĩa là mọi đường gọi tương lai (API, agent) có thể gửi mà không kiểm ngữ cảnh người duyệt đã xem — fail-open ở đúng chỗ an toàn của RM-05. Bắt buộc khoá bước đó lại và tsc liệt kê mọi chỗ gọi.
- Đường lùi: Đưa trường về tuỳ chọn (?:) và khôi phục nhánh bỏ qua khi thiếu; không có dữ liệu cần lùi.

### D-143 · 2026-12-14T18:58:32+00:00 · Xác thực cam kết thương mại (giao hàng/hoàn tiền/bảo hành/giảm giá/quà) trong nháp AI thế nào, khi chưa có nguồn chính sách ngoài hội thoại?

- Phương án: (1) Chỉ dựa từ khoá rủi ro cao hiện có (giữ nguyên) · (2) Bộ nhóm cam kết tất định: nháp chỉ được nêu nhóm mà cửa hàng đã tự nói trong hội thoại, còn lại loại với lý do unsupported_commitment · (3) Đợi nguồn chính sách rồi mới làm
- Chọn: Bộ nhóm cam kết tất định: nháp chỉ được nêu nhóm mà cửa hàng đã tự nói trong hội thoại, còn lại loại với lý do unsupported_commitment
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: mô hình không có nguồn chính sách nên mọi cam kết mới đều là bịa; lời khách không cho phép cửa hàng cam kết. Khớp rộng chấp nhận loại nhầm (người tự soạn) hơn để lọt lời hứa bịa. Không phụ thuộc mô hình, không cần nguồn mới.
- Đường lùi: Gỡ lời gọi unbackedCommitments và nhãn unsupported_commitment; không có dữ liệu cần lùi.

### D-144 · 2026-12-14T20:10:57+00:00 · Xác nhận hành động gửi và đóng nháp (finish confirmed + markDraftSent) làm thế nào để không còn trạng thái confirmed mà nháp còn mở?

- Phương án: (1) Giữ hai lệnh riêng, thêm job vá nháp mở dù hành động đã confirmed · (2) Gộp thành một giao dịch (confirmAndClose); lỗi thì rút lại và đi đường send_unknown/đối soát sẵn có
- Chọn: Gộp thành một giao dịch (confirmAndClose); lỗi thì rút lại và đi đường send_unknown/đối soát sẵn có
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: trạng thái nửa vời làm giao diện hiện lại nút gửi nên có thể gửi trùng; một giao dịch loại bỏ hẳn cửa sổ thay vì vá sau. Tin đã đi thật nên rút lại về send_unknown rồi đối soát xác nhận là hướng an toàn, không gửi lại.
- Đường lùi: Trả confirmAndClose về hai lệnh finish + markDraftSent riêng; không có dữ liệu cần lùi.

### D-145 · 2026-12-14T23:33:37+00:00 · Làm cổng hợp đồng API (lint + phát hiện thay đổi phá vỡ) bằng cách nào khi repo chưa có parser OpenAPI?

- Phương án: (1) Tự viết bộ so sánh trong vitest · (2) Job CI độc lập: Spectral (npm, ghim) + oasdiff (go install, ghim), cho vào quality.needs · (3) Dùng oasdiff-action của bên thứ ba ghim SHA
- Chọn: Job CI độc lập: Spectral (npm, ghim) + oasdiff (go install, ghim), cho vào quality.needs
- Lý do (tiêu chí chất lượng cuối): Đúng và chuẩn: công cụ chuẩn ngành thay vì tự viết bộ so sánh dễ sót ca; oasdiff-action cần tra SHA ở repo ngoài phạm vi truy cập của phiên, còn go install kiểm checksum bằng sumdb và Go có sẵn trên runner. Gói npm oasdiff là tên giữ chỗ bảo mật nên không dùng. Spectral sửa luôn 3 cảnh báo thật của spec thay vì nới luật.
- Đường lùi: Gỡ job api-contract và dòng needs; trả 3 test cấu hình về needs cũ; hợp đồng vẫn còn test BASELINE.

### D-146 · 2026-12-15T02:40:32+00:00 · Form có một thông điệp lỗi chung: đánh dấu aria-invalid lên mọi ô nhập khi có lỗi, hay chỉ ô thật sự sai?

- Phương án: (1) Chấp nhận quy ước hiện có (useFormError): lỗi chung gắn aria-invalid + aria-describedby lên mọi ô của form; ghi nợ nâng lên lỗi theo trường · (2) Action trả field hoặc kind=validation, chỉ ô liên quan có aria-invalid, lỗi dịch vụ/quyền/mạng chỉ gắn aria-describedby
- Chọn: Chấp nhận quy ước hiện có (useFormError): lỗi chung gắn aria-invalid + aria-describedby lên mọi ô của form; ghi nợ nâng lên lỗi theo trường
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: aria-describedby trỏ thông điệp lỗi giúp người dùng trình đọc màn hình nghe được lỗi ở mọi form ngay; gắn aria-invalid thừa có thể nói sai ô nhưng không che mất lỗi, còn lỗi theo trường cần đổi hợp đồng của 14 action (src, quyền, kiểm thử) nên là lát riêng có review. Cùng quy ước với CreateWorkspaceForm đã chạy từ trước; PostForm đã có lỗi theo trường. Nợ ghi ở AUD-A11Y-007 (review #150).
- Đường lùi: Bỏ spread aria-invalid khỏi useFormError (chỉ giữ aria-describedby) bằng một dòng ở app/_components/form-error.ts; test hành vi và hàng rào sẽ đổi theo.

### D-147 · 2026-12-15T04:11:35+00:00 · Làm FE-FORM-001 (một schema dùng chung client và server) và AUD-A11Y-007 (lỗi theo từng ô) cho 13 form còn lại theo cách nào?

- Phương án: (1) Một PR lớn chuyển cả 13 form cùng lúc · (2) Hạ tầng dùng chung (parseForm, FieldError, hook kiểm trước khi gửi) rồi chuyển từng họ form, mỗi họ một PR có review độc lập · (3) Bỏ qua, giữ lỗi chung (D-146) và miễn FE-FORM-001 cho form còn lại
- Chọn: Hạ tầng dùng chung (parseForm, FieldError, hook kiểm trước khi gửi) rồi chuyển từng họ form, mỗi họ một PR có review độc lập
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: đổi hành vi action ở 13 chỗ thì diff lớn khó review, mỗi họ một PR giữ đường lùi nhỏ; miễn FE-FORM-001 hạ chất lượng cuối trong khi làm được bằng mã
- Đường lùi: Mỗi PR revert độc lập; form chưa chuyển vẫn dùng lỗi chung của useFormError
- Điều chỉnh sau review #155 (2026-12-15): (a) schema form viết bằng `zod/mini` — zod classic chiếm khoảng 31 kB gzip ở gói client trong khi `perf-budget.json` (js-total 260 kB) chỉ còn dư khoảng 11 kB; sau khi đổi, tổng 234,8 kB (dư 25 kB); (b) hook kiểm client gắn vào `onSubmit` và gọi `preventDefault()` khi sai, KHÔNG bọc `action` — giữ progressive enhancement của server action và không để React đặt lại form; (c) client lấy đầu vào bằng `formFields` giống server; (d) lỗi cấp form (không thuộc ô nào) luôn hiện (`formError`); (e) độ dài đếm theo UTF-16 như dịch vụ, hằng số ở `src/workspaces/limits.ts` dùng chung; (f) lỗi dịch vụ không thuộc ô (vd quá giới hạn workspace) chỉ gắn `aria-describedby`, không `aria-invalid`.

### D-148 · 2026-12-15T05:21:41+00:00 · Schema dùng chung client/server cho form viết bằng zod classic hay zod/mini?

- Phương án: (1) zod classic (import { z } from zod) · (2) zod/mini (API hàm, cây import nhỏ) · (3) Tự viết kiểm tra, không dùng thư viện schema ở client
- Chọn: zod/mini (API hàm, cây import nhỏ)
- Lý do (tiêu chí chất lượng cuối): Chất lượng cuối: zod classic thêm khoảng 31 kB gzip vào gói client trong khi perf-budget js-total 260 kB chỉ còn dư khoảng 11 kB; zod/mini cùng lõi, cùng flattenError và thông điệp tiếng Việt qua tuỳ chọn error mỗi lần parse, đo thực tế tổng 234,8 kB. Tự viết kiểm tra làm lệch luật giữa client và server
- Đường lùi: Đổi import sang zod và viết lại hai schema form bằng API classic; hợp đồng parseForm và test giữ nguyên

### D-149 · 2026-12-15T07:31:49+00:00 · Giữ giá trị đã gõ thế nào khi server action trả lỗi (React 19 đặt lại form khi action xong)?

- Phương án: (1) Hook dùng chung lưu giá trị đã gửi phía client (trừ ô mật khẩu), form đặt làm defaultValue · (2) Trả giá trị đã gửi trong state của server action rồi dùng làm defaultValue · (3) Bọc action trong onSubmit và gọi bằng startTransition (không đặt lại form)
- Chọn: Hook dùng chung lưu giá trị đã gửi phía client (trừ ô mật khẩu), form đặt làm defaultValue
- Lý do (tiêu chí chất lượng cuối): Đo được: E2E trùng nhãn mất nhãn sau lỗi server (WCAG 3.3.7). Phương án 1 giữ progressive enhancement, không đưa dữ liệu qua mạng lần nữa, không giữ mật khẩu trong DOM; phương án 2 phải echo bí mật qua RSC hoặc tách riêng từng form; phương án 3 mất progressive enhancement của server action.
- Đường lùi: Bỏ defaultValue (và `key` của hai `<select>`) ở bốn form giữ giá trị (tạo workspace, thời hạn lưu tin, thêm kết nối, thêm tài khoản) và trường values của hook; hành vi quay lại xoá trắng form sau lỗi server.
- Điều chỉnh sau review #160: React bỏ qua đổi `defaultValue` của `<select>` đã gắn vào trang nên select cần `key` theo giá trị đã chọn, nếu không lần đặt lại đưa về lựa chọn đầu (gửi sai nền tảng/nguồn). Hook chỉ lọc ô `type="password"`: ô bí mật dạng khác phải được form tự loại.

### D-150 · 2026-12-15T19:37:38+00:00 · Giới hạn số lần thử mật khẩu khi xoá tài khoản (AUD-SEC-016) làm thế nào?

- Phương án: (1) Dùng lại createLoginThrottle (bảng login_throttle, không migration) với khoá riêng delete-account:<userId>, giữ chỗ nguyên tử trước khi so mật khẩu · (2) Bảng/cột đếm riêng cho xoá tài khoản (cần migration) · (3) Thêm customRules cho Better Auth (chỉ giới hạn theo IP, không áp được cho server action tự kiểm mật khẩu)
- Chọn: Dùng lại createLoginThrottle (bảng login_throttle, không migration) với khoá riêng delete-account:<userId>, giữ chỗ nguyên tử trước khi so mật khẩu
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: cùng cơ chế đã được kiểm (khoá luỹ tiến, trần 15 phút, nguyên tử, đếm cả khi song song); không migration nên đường lùi rẻ; khoá theo tài khoản chứ không theo IP nên không bị né bằng nhiều IP; khoá riêng nên khoá đăng nhập theo email không chặn nhầm việc xoá và ngược lại. SỬA SAU REVIEW #181 (lỗi 🔴): "khoá riêng" PHẢI là miền HMAC riêng (tham số `purpose` đổi khoá HMAC), không chỉ tiền tố chuỗi `delete-account:` — hook đăng nhập đếm MỌI chuỗi 1-320 ký tự trong thân request bằng cùng khoá HMAC, nên với tiền tố chuỗi thì ai biết userId (đọc được từ get-session) gửi sign-in với "email" là chuỗi khoá để kích bộ đếm xoá từ xa, không cần phiên, và giữ khoá vô hạn (mỗi 15 phút một request). Khoá nay chỉ là userId trong miền `delete-account` có khoá HMAC dẫn xuất; hai miền không giao nhau (test hồi quy). Đánh đổi còn lại: kẻ ĐANG cầm phiên hợp lệ của chính tài khoản đó có thể cố tình sai mật khẩu để khoá người chủ khỏi việc xoá tài khoản; mỗi lần khoá tối đa 15 phút nhưng kẻ đó giữ được bằng cách sai lại mỗi 15 phút chừng nào phiên còn hiệu lực — chấp nhận vì phiên đó đã đủ quyền làm việc trong tài khoản, chủ thu hồi phiên/đổi mật khẩu thì kẻ đó mất đòn bẩy, và chỉ ảnh hưởng thao tác xoá.
- Đường lùi: Revert PR: bỏ tham số throttle của createAccountRightsService và lời gọi trong deleteAccount; hàng của miền delete-account trong login_throttle tự hết hạn sau 24 giờ

### D-151 · 2026-12-16T02:22:28+00:00 · Phát hiện tin đến được commit sau khi người duyệt đã xem nhưng có thời điểm tạo cũ hơn mốc hiện tại bằng cách nào?

- Phương án: (1) Giữ mốc timestamp đọc sớm và chấp nhận lỗi thứ tự commit · (2) Tăng phiên bản tin đến trên hội thoại trong cùng giao dịch ghi tin, chốt trước khi dựng ngữ cảnh và kiểm lại trước khi gửi · (3) Lưu và so sánh toàn bộ tập tin đến đã quan sát
- Chọn: Tăng phiên bản tin đến trên hội thoại trong cùng giao dịch ghi tin, chốt trước khi dựng ngữ cảnh và kiểm lại trước khi gửi
- Lý do (tiêu chí chất lượng cuối): Timestamp của PostgreSQL là thời điểm bắt đầu giao dịch, không phản ánh thứ tự commit; phiên bản cập nhật cùng giao dịch cho phép checkpoint thấy tin đã commit mà không lưu tập tin không giới hạn. Cần migration, kiểm khóa và mô tả giới hạn sau checkpoint.
- Đường lùi: Revert migration và mã đọc phiên bản; action cũ quay về kiểm watermark, giữ test chứng minh giới hạn cũ.
- Action chưa gửi được tạo trước migration không có phiên bản: từ chối với `context_changed` để người duyệt xem lại. Không thể suy ra phiên bản đúng của chúng bằng backfill; action đã gửi/đang đối soát không được gửi lại.

### D-152 · 2026-12-16T02:57:03+00:00 · Giữ đích gửi và trạng thái lịch sử gắn với bản duyệt thế nào khi mapping tài khoản hoặc hội thoại thay đổi?

- Phương án: (1) Chỉ kiểm ID hội thoại nguồn tại lúc dispatch như hiện tại · (2) Băm tuple đích đầy đủ trong revision ngữ cảnh và action; so lại trước gửi, buộc duyệt lại nếu thiếu hoặc lệch · (3) Lưu riêng từng trường đích vào action và so từng trường
- Chọn: Băm tuple đích đầy đủ trong revision ngữ cảnh và action; so lại trước gửi, buộc duyệt lại nếu thiếu hoặc lệch
- Lý do (tiêu chí chất lượng cuối): ID hội thoại nguồn không đủ nhận diện tài khoản, kết nối và provider; kiểm thử chứng minh đổi tài khoản sau xếp hàng vẫn gửi. Dấu tuple có miền tách biệt, lưu ít dữ liệu và so được trước tác động; version ngữ cảnh còn gắn trạng thái coverage người duyệt đã thấy.
- Đường lùi: Revert cột dấu đích và kiểm tra, trả revision về lịch sử cũ; giữ test chứng minh nguy cơ, không hứa an toàn khi chạy xen hai phiên bản.
- Trang phải hiển thị đích và 100 tin từ chính ngữ cảnh đã tạo dấu duyệt; không dùng danh sách đọc trước đó vì tin hoặc đích có thể đổi giữa hai lần đọc. Nếu thiếu ngữ cảnh do module tắt, trang chỉ hiển thị luồng cũ và không cho yêu cầu gửi.

### D-155 · 2026-12-16T04:59:36+00:00 · Chặn gửi khi trạng thái coverage đổi sau lúc duyệt bằng cách nào?

- Phương án: (1) Chỉ so phiên bản tin đến và đích như hiện tại · (2) Lưu dấu coverage đã duyệt, dựng lại và so trước khi gửi; action cũ thiếu dấu phải duyệt lại · (3) So toàn bộ lịch sử và chặn mọi tin đi mới, kể cả echo chưa phân biệt
- Chọn: Lưu dấu coverage đã duyệt, dựng lại và so trước khi gửi; action cũ thiếu dấu phải duyệt lại
- Lý do (tiêu chí chất lượng cuối): Đúng và an toàn: tái hiện backfillCursor đổi mà dispatch vẫn gửi; dấu coverage phát hiện thay đổi đã đưa vào ngữ cảnh duyệt, giữ hành vi echo hiện tại đến khi phân biệt takeover; thiếu dấu thì không đủ bằng chứng.
- Đường lùi: Dừng gửi outbound trước khi rollback runtime; bỏ so dấu mới, giữ cột để bản cũ đọc được; không xóa hàng sổ hay tự gửi lại.

### D-156 · 2026-12-16T05:07:37+00:00 · Kiểm ngày giờ đăng bài ở client thế nào khi đồng hồ có thể sai và ô ngày giờ nhập dở?

- Phương án: (1) Client tự dùng Date.now để chặn giờ quá khứ và bỏ qua badInput · (2) Client chặn badInput và kiểm cấu trúc; server dùng đồng hồ của mình để kiểm giờ tương lai · (3) Bỏ toàn bộ kiểm client và chỉ dựa vào server
- Chọn: Client chặn badInput và kiểm cấu trúc; server dùng đồng hồ của mình để kiểm giờ tương lai
- Lý do (tiêu chí chất lượng cuối): Chromium tái hiện ô nhập dở có value rỗng gây đăng ngay, và đồng hồ client nhanh chặn lịch hợp lệ; kiểm badInput giữ ý định, server quyết thời gian theo đồng hồ đáng tin hơn, vẫn giữ schema chung cho cấu trúc.
- Đường lùi: Revert PR; server vẫn kiểm lịch và quyền, nhưng không kích hoạt gửi thật khi có nghi ngờ lịch nhập dở.

### D-160 · 2026-12-16T10:09:52+00:00 · Ngăn membership mồ côi khi xóa user và thêm thành viên đồng thời bằng cách nào?

- Phương án: (1) Chỉ khóa trong dịch vụ ứng dụng và kiểm user tồn tại · (2) Thêm FK members.user_id tới user.id với ON DELETE RESTRICT, migration từ chối dữ liệu mồ côi và kiểm đồng thời trên PostgreSQL · (3) Dùng ON DELETE CASCADE xóa membership tự động
- Chọn: Thêm FK members.user_id tới user.id với ON DELETE RESTRICT, migration từ chối dữ liệu mồ côi và kiểm đồng thời trên PostgreSQL
- Lý do (tiêu chí chất lượng cuối): PostgreSQL khóa FK theo transaction nên bảo vệ mọi đường ghi và thứ tự commit; RESTRICT không âm thầm xóa owner hoặc dữ liệu thật. Migration phải dừng nếu dữ liệu mồ côi thay vì tự xóa, có down; cần kiểm cả xóa đồng thời, tạo workspace và thêm thành viên, cùng rollout không chạy lẫn bản cũ.
- Đường lùi: Dừng ghi membership và xóa tài khoản, tháo constraint bằng migration down; rà dữ liệu và không bật lại xóa tới khi có biện pháp tương đương.

### D-161 · 2026-12-16T11:22:36+00:00 · Làm gì với thao tác đánh dấu chưa gửi khi executor hoặc nhà cung cấp vẫn có thể hoàn tất muộn?

- Phương án: (1) Tiếp tục cho quản trị viên mở khoá theo kiểm tra lịch sử và thời gian chờ · (2) Giữ send_unknown, từ chối not_sent ở server và bỏ nút cho tới khi có bằng chứng xác thực không còn tác động muộn · (3) Tự gửi lại bằng khoá mới khi không tìm thấy tin
- Chọn: Giữ send_unknown, từ chối not_sent ở server và bỏ nút cho tới khi có bằng chứng xác thực không còn tác động muộn
- Lý do (tiêu chí chất lượng cuối): Test tái hiện hai lần gửi sau recover và not_sent; không thấy tin và hết hạn chờ không chứng minh được executor hoặc nhà cung cấp đã dừng. Giữ khoá bảo toàn an toàn, cho xác nhận sent thủ công nhưng chưa cung cấp đường gửi lại tự động.
- Đường lùi: Revert thay đổi server và giao diện sau khi provider có hợp đồng idempotency hoặc bằng chứng kết thúc chắc chắn đã được kiểm thử; giữ OUTBOUND_LIVE=false nếu chưa chứng minh.

### D-162 · 2026-12-16T14:06:16+00:00 · Xử lý phản hồi từ chối chắc chắn sau recoverStuck thế nào?

- Phương án: (1) Giữ send_unknown và chặn nháp vô thời hạn · (2) Chuyển có điều kiện sang failed hoặc blocked khi chính lần gửi trả từ chối chắc chắn
- Chọn: Chuyển có điều kiện sang failed hoặc blocked khi chính lần gửi trả từ chối chắc chắn
- Lý do (tiêu chí chất lượng cuối): Phản hồi xác định tin chưa gửi; cập nhật có điều kiện giữ nguyên quyết định đã hoàn tất và không mở khóa khi kết quả còn mơ hồ.
- Đường lùi: Hoàn nguyên thay đổi ledger; các hành động chưa rõ tiếp tục được giữ để đối soát.

### D-163 · 2026-12-16T15:19:14+00:00 · Làm gì khi một hội thoại có lần gửi đang xử lý hoặc kết quả chưa chắc chắn?

- Phương án: (1) Chỉ khóa nháp của hành động cũ · (2) Khóa xếp hàng và nhận việc theo hội thoại; giữ khóa cho bản ghi confirmed_not_sent cũ
- Chọn: Khóa xếp hàng và nhận việc theo hội thoại; giữ khóa cho bản ghi confirmed_not_sent cũ
- Lý do (tiêu chí chất lượng cuối): Nháp khác và việc đã xếp hàng vẫn có thể gửi trùng; khóa giao dịch chung cho yêu cầu và worker giữ bất biến khi cạnh tranh.
- Cụ thể: cho phép xếp nhiều nháp khi chưa có kết quả mơ hồ, nhưng chỉ một worker được gửi trong hội thoại; chặn cả `confirmed` còn `interrupted` vì xác nhận không chứng minh worker cũ đã dừng. Phản hồi muộn của worker xóa dấu gián đoạn; dữ liệu cũ `confirmed_not_sent` giữ khóa vì chưa có bằng chứng an toàn để mở.
- Đường lùi: Hoàn nguyên kiểm tra và giữ OUTBOUND_LIVE tắt cho tới khi có giải pháp an toàn tương đương.

### D-164 · 2026-12-16T16:04:10+00:00 · Điều chỉnh fixture nghiệm thu khi áp khóa ngoại thành viên thế nào?

- Phương án: (1) Bỏ hoặc giảm kiểm tra nghiệm thu khi fixture lỗi · (2) Tạo người dùng thử tương ứng trước khi tạo membership và giữ nguyên mọi khẳng định
- Chọn: Tạo người dùng thử tương ứng trước khi tạo membership và giữ nguyên mọi khẳng định
- Lý do (tiêu chí chất lượng cuối): Khóa ngoại yêu cầu dữ liệu hợp lệ; tạo fixture thực tế giữ nguyên phạm vi kiểm thử, không bỏ qua cổng và cần review độc lập trước khi cập nhật khóa nghiệm thu.
- Đường lùi: Hoàn nguyên thay đổi fixture cùng migration nếu không triển khai khóa ngoại.

### D-165 · 2026-12-17T02:26:45+00:00 · Khi nào SocialAPI HTTP 429 đủ để thử lại POST và mở khóa nháp sau D-162?

- Phương án: (1) Dựa vào HTTP 429 và Retry-After · (2) Chỉ thử lại POST có Retry-After và mã xác nhận không có tác động. Giữ send_unknown với 429 gửi tin còn mơ hồ
- Chọn: Chỉ thử lại POST có Retry-After và mã xác nhận không có tác động. Giữ send_unknown với 429 gửi tin còn mơ hồ
- Lý do (tiêu chí chất lượng cuối): Hai ca tái hiện #196 mở khóa sau platform.facebook.rate_limit. Đối chiếu https://docs.social-api.ai/guides/rate-limits.md ngày 2026-12-17, cam kết không gửi chỉ nêu ratelimit.exceeded, publishing.velocity_limit, platform.{platform}.throttled và messaging.*. Giới hạn chung cho cả lần đầu và lần thử tiếp theo.
- Đường lùi: Tắt outbound trước khi hoàn nguyên. Giữ nguyên các dòng send_unknown và đối soát trước khi bật lại.

### D-166 · 2026-12-17T02:30:21+00:00 · Bổ sung khóa A-003 khi F-003 có thêm AC-11, AC-12 và AC-13 thế nào?

- Phương án: (1) Chỉ dựa vào test phát triển hiện có · (2) Bổ sung 13 ca nghiệm thu dịch vụ độc lập và giữ 29 ca đã khóa
- Chọn: Bổ sung 13 ca nghiệm thu dịch vụ độc lập và giữ 29 ca đã khóa
- Lý do (tiêu chí chất lượng cuối): Khóa A-003 thiếu ba tiêu chí. Rà độc lập xác nhận 42 ca F-003 đạt, giữ đủ danh tính cũ. Kiểm dịch vụ trên PGlite, gửi qua nhà cung cấp giả. Phần render và hai giao dịch PostgreSQL cần kiểm riêng.
- Đường lùi: Hoàn nguyên đồng thời bộ ca và thay đổi khóa bằng PR. Nếu giữ spec hiện tại, cổng lại báo thiếu AC-11 đến AC-13.

### D-167 · 2026-12-17T02:51:01+00:00 · Cập nhật khóa A-001, A-002, A-003 và A-004 thế nào khi áp ràng buộc D-160?

- Phương án: (1) Duy trì fixture tạo membership không có user, khiến các kiểm tra dừng ở bước dựng dữ liệu · (2) Dùng fixture D-164 đã rà độc lập, mỗi membership có user hợp lệ và giữ đủ 187 ca kể cả 13 ca mới của D-166
- Chọn: Dùng fixture D-164 đã rà độc lập, mỗi membership có user hợp lệ và giữ đủ 187 ca kể cả 13 ca mới của D-166
- Lý do (tiêu chí chất lượng cuối): Rà độc lập xác nhận bốn tệp chỉ thêm người dùng tổng hợp. Đối chiếu hash từng tệp và danh tính toàn bộ JUnit để bảo toàn kiểm thử quyền, vai trò và cô lập workspace.
- Đường lùi: Hoàn nguyên cùng migration 0038–0039 và các fixture bằng PR. Giữ khóa A-003 của D-166 và 13 ca mới.

### D-168 · 2026-12-17T05:02:57+00:00 · Tách khởi động Node khỏi gói Edge mà không thêm vòng import thế nào?

- Phương án: (1) Dùng callback trong env, còn cảnh báo đóng gói Node vào Edge · (2) Dùng package imports với điều kiện edge-light và mặc định Node
- Chọn: Dùng package imports với điều kiện edge-light và mặc định Node
- Lý do (tiêu chí chất lượng cuối): Next build sạch, chunk Edge chỉ đăng ký hàm rỗng, chunk Node giữ worker. 27 kiểm thử runtime, startup và runbook đạt. Không thêm ngoại lệ đọc biến môi trường.
- Đường lùi: Hoàn tác ánh xạ #startup và đưa register về instrumentation.ts.

### D-169 · 2026-12-17T06:32:02+00:00 · Phạm vi nghiệm thu MC-01 cho F-002 và F-003 sau MVP là gì?

- Phương án: (1) Một Facebook Page thử tại Việt Nam, chỉ đọc tin văn bản sau khi có hồ sơ quyền, lịch sử, loại nội dung, webhook và thu hồi · (2) Mở đọc và gửi trên nhiều kênh trong cùng lần thử
- Chọn: Một Facebook Page thử tại Việt Nam, chỉ đọc tin văn bản sau khi có hồ sơ quyền, lịch sử, loại nội dung, webhook và thu hồi
- Lý do (tiêu chí chất lượng cuối): D-066 cho phép phát triển cục bộ. Quyền Page chưa được xác minh. Khoanh phạm vi giúp đối chiếu bản trùng và hành vi khi thu hồi. Quyền gửi vẫn thuộc MC-07.
- Đường lùi: Giữ kết nối tắt và hoàn nguyên tài liệu MC-01 bằng PR.

### D-170 · 2026-12-17T07:22:47+00:00 · Ghép danh mục cũ vào luồng nhập CSV và cấp quyền thế nào?

- Phương án: (1) Dùng bảng hiện tại, quyền trực tiếp và theo vùng đã có, danh sách phân trang, kiểm lại module và vai dưới khóa workspace · (2) Nhập nguyên bản vá cũ kèm migration CSV và hệ thống module cũ
- Chọn: Dùng bảng hiện tại, quyền trực tiếp và theo vùng đã có, danh sách phân trang, kiểm lại module và vai dưới khóa workspace
- Lý do (tiêu chí chất lượng cuối): F-009 đã nhập CSV. Mã cửa hàng cần được tạo ngay trong workspace. Chỉ quản trị cấp quyền trực tiếp, thành viên đọc phạm vi được gán. Không thay migration đã áp hay tạo luồng CSV thứ hai.
- Đường lùi: Tắt retail.stores và hoàn nguyên PR. Giữ danh mục và dữ liệu đã nhập.

### D-173 · 2026-12-17T09:22:04+00:00 · D-163 giữ khóa qua thay đổi kết nối và xóa hội thoại như thế nào?

- Phương án: (1) Chỉ so UUID hội thoại cục bộ · (2) Trong cùng workspace so UUID hoặc recipientRef đã lưu
- Chọn: Trong cùng workspace so UUID hoặc recipientRef đã lưu
- Lý do (tiêu chí chất lượng cuối): Một đích có thể đi qua nhiều kết nối, UUID bị xóa nhưng mã đích còn trong sổ. Chấp nhận chặn dư khi các tài khoản trùng mã ngoài vì sổ cũ không có đủ định danh ổn định.
- Đường lùi: Dừng outbound và worker trước khi hoàn nguyên. Chỉ thu hẹp khi chứng minh được danh tính đích ổn định.

### D-174 · 2026-12-17T10:59:34+00:00 · Nâng khung xw-4 lên X-Templates v3.43.0 thế nào?

- Phương án: (1) Chỉ lấy các bản vá guard · (2) Ghép ba chiều từ v3.40.0, giữ chính sách riêng và Vite 8.4.4, bật quét ký tự ẩn
- Chọn: Ghép ba chiều từ v3.40.0, giữ chính sách riêng và Vite 8.4.4, bật quét ký tự ẩn
- Lý do (tiêu chí chất lượng cuối): Tag 2505dce9 có attestation hợp lệ. Ghép ba chiều giữ ADR-0003 và ADR-0012 đồng thời nhận kiểm tra schema và QA-STATIC-022.
- Đường lùi: Revert PR nâng khung về xw-4.

### D-178 · 2026-12-24T00:40:39+00:00 · F-010: chia màn hình 4-8 cửa sổ cho agent thao tác như người thì chạy ở đâu và được làm gì?

- Phương án: (1) Trang web chia ô, agent chạy ở máy chủ bằng dịch vụ nội bộ · (2) Companion trên máy người dùng: 4-8 cửa sổ Chrome thật, agent chỉ thao tác trong X-Workspace, danh sách nút cho phép, không gửi tin · (3) Companion điều khiển thẳng Facebook/Zalo và giấu dấu hiệu tự động hoá
- Chọn: Companion trên máy người dùng: 4-8 cửa sổ Chrome thật, agent chỉ thao tác trong X-Workspace, danh sách nút cho phép, không gửi tin
- Lý do (tiêu chí chất lượng cuối): Chủ dự án yêu cầu cửa sổ Chrome thật và nhân mới nhất. Meta và Zalo cấm phần mềm tự động chưa được phép dù chạy nhanh hay chậm (tra 2026-12-24), D-039/D-040 đã loại hướng 3. Hướng 2 dùng lại toàn bộ quyền, nháp và sổ hành động có sẵn, không thêm bảng hay điểm cuối.
- Đường lùi: Gỡ thư mục companion/, script và phụ thuộc @puppeteer/browsers bằng PR; máy chủ không đổi gì

### D-179 · 2026-12-24T00:40:39+00:00 · F-010: lấy Chrome mới nhất bằng cách nào?

- Phương án: (1) Dùng Google Chrome cài trên máy (channel chrome) · (2) Tải Chrome for Testing kênh Stable bằng @puppeteer/browsers, hỏi lại mỗi lần khởi động và mỗi 6 giờ
- Chọn: Tải Chrome for Testing kênh Stable bằng @puppeteer/browsers, hỏi lại mỗi lần khởi động và mỗi 6 giờ
- Lý do (tiêu chí chất lượng cuối): Tách khỏi Chrome dùng hằng ngày và phiên đăng nhập cá nhân, chạy giống nhau trên Windows/macOS/Linux, biết chắc số phiên bản. Bản cài trên máy có thể trễ vì chưa khởi động lại.
- Đường lùi: Đổi executablePath trong companion/main.ts sang channel chrome

### D-180 · 2026-12-24T01:30:20+00:00 · F-011: mạng xã hội chỉ qua proxy/VPN, mặc định bật: bản đang chạy chưa có proxy thì sao, và chặn ở đâu?

- Phương án: (1) Mặc định bật nhưng thiếu proxy thì vẫn nối thẳng kèm cảnh báo · (2) Mặc định bật, thiếu hoặc hỏng proxy thì chặn hẳn ở lớp đường ra của ứng dụng; tắt bằng SOCIAL_PROXY_ENABLED=false · (3) Đặt cả container ứng dụng trong mạng VPN
- Chọn: Mặc định bật, thiếu hoặc hỏng proxy thì chặn hẳn ở lớp đường ra của ứng dụng; tắt bằng SOCIAL_PROXY_ENABLED=false
- Lý do (tiêu chí chất lượng cuối): Chủ dự án yêu cầu mọi gói phải qua proxy, không thì không hoạt động, mặc định bật. Phương án 1 trái yêu cầu; phương án 3 kéo theo CSDL, AI và cổng web. Chấp nhận bản cũ phải cấu hình khi nâng cấp, có ghi chú.
- Đường lùi: SOCIAL_PROXY_ENABLED=false trả về nối thẳng ngay

### D-177 · 2026-12-24T03:18:24+00:00 · Form khai trường bí mật thế nào để không giữ lại trong values (AUD-A11Y-011)?

- Phương án: (1) Đánh dấu ngay trong schema dùng chung bằng secretField, keptFields bỏ các trường đó · (2) Truyền danh sách khoá bí mật riêng ở từng lời gọi hook · (3) Tiếp tục suy từ type của ô trong DOM
- Chọn: Đánh dấu ngay trong schema dùng chung bằng secretField, keptFields bỏ các trường đó
- Lý do (tiêu chí chất lượng cuối): Client và server dùng chung một schema nên chỉ khai một chỗ, không quên ở lời gọi; test quét mọi schema bắt trường chưa khai; type của DOM đổi được lúc chạy nên không tin được. Lọc type=password giữ làm lớp đỡ.
- Đường lùi: Bỏ secretField ở ba trường và gọi lại withoutPasswords(form, fields) trong use-validated-form.ts

### D-181 · 2026-12-24T03:49:46+00:00 · Tự sửa đường dẫn Excel quá 259 ký tự khi cài dự án trên Windows: tự động tới mức nào, và gọi PowerShell thế nào khi BASE-SEC-007 cấm child_process?

- Phương án: (1) Tự đổi tên file khi npm ci · (2) npm ci chỉ tự tạo lối tắt, đổi tên cần người xác nhận; miễn hẹp BASE-SEC-007 cho đúng tệp khởi chạy
- Chọn: npm ci chỉ tự tạo lối tắt, đổi tên cần người xác nhận; miễn hẹp BASE-SEC-007 cho đúng tệp khởi chạy
- Lý do (tiêu chí chất lượng cuối): Đổi tên không hỏi có thể làm hỏng liên kết và ảnh hưởng người dùng chung OneDrive; lối tắt không đổi dữ liệu và gỡ được. Tệp miễn không thuộc server, chỉ gọi powershell.exe với mảng tham số cố định, có test khoá.
- Đường lùi: Gỡ postinstall và các tệp excel-long-paths; trên máy đã cài chạy npm run excel:undo trước.

### D-182 · 2026-12-25T15:07:11+00:00 · Nâng khung xw-5 lên X-Templates v3.51.0 thế nào?

- Phương án: (1) Đổi sang bộ cài install.py của khung · (2) Ghép ba phía từ v3.43.0, giữ phần riêng của dự án, ghép lại blueprint ở PR sau
- Chọn: Ghép ba phía từ v3.43.0, giữ phần riêng của dự án, ghép lại blueprint ở PR sau
- Lý do (tiêu chí chất lượng cuối): Tag 12c010c0 có attestation hợp lệ. Bộ cài sẽ đè phần dự án đã tiếp quản theo ADR-0003; ghép ba phía giữ quyền, chính sách review ADR-0012 và các bản vá riêng. Blueprint đổi 21 mục cần rà riêng.
- Đường lùi: Revert PR nâng khung về xw-5.

### D-183 · 2026-12-26T04:17:19+00:00 · WF-TEAM-007 (approval tu nguoi khac, luan phien review) co ap dung cho repo mot nguoi nay khong?

- Phương án: (1) Bat buoc required_approving_review_count >= 1 ngay ca khi 1 nguoi (se khoa PR vinh vien vi GitHub khong cho tu duyet PR cua chinh minh) · (2) Mien: dieu kien kich hoat cua muc nay la khi co tu 2 nguoi tro len; repo hien mot nguoi (da ghi quyet dinh nay cho BASE-GATE-009 o docs/ops/repository-settings.md); bat lai khi co collaborator thu hai
- Chọn: Mien: dieu kien kich hoat cua muc nay la khi co tu 2 nguoi tro len; repo hien mot nguoi (da ghi quyet dinh nay cho BASE-GATE-009 o docs/ops/repository-settings.md); bat lai khi co collaborator thu hai
- Lý do (tiêu chí chất lượng cuối): Repo mot nguoi: review bat buoc o GitHub se khoa vinh vien moi PR, da ghi ro trong docs/ops/repository-settings.md. Dieu kien MUST da tu neu khi co tu 2 nguoi nen khong ap dung, khong phai ha chuan.
- Đường lùi: Dat required_approving_review_count: 1 trong .github/rulesets/main.json va import lai ruleset khi co collaborator thu hai

### D-184 · 2026-12-26T04:18:00+00:00 · BASE-GATE-009 doi hoi review nguoi bat buoc cho duong dan cau hinh cong; repo mot nguoi co lam duoc khong?

- Phương án: (1) Bat buoc mot buoc cho nguoi duyet thu cong (vd workflow cho approval) truoc khi PR cham cau hinh cong duoc merge · (2) Mien: repo mot nguoi, khong co nguoi thu hai de duyet; thay the bang ky luat da co trong AGENTS.md paragraph 4 va 6 (PR rieng, ly do trong mo ta bat buoc, guard PreToolUse cho chay nhung ghi lai, khong tu noi nguong am tham)
- Chọn: Mien: repo mot nguoi, khong co nguoi thu hai de duyet; thay the bang ky luat da co trong AGENTS.md paragraph 4 va 6 (PR rieng, ly do trong mo ta bat buoc, guard PreToolUse cho chay nhung ghi lai, khong tu noi nguong am tham)
- Lý do (tiêu chí chất lượng cuối): GitHub khong cho tu duyet PR cua chinh minh nen bat buoc review nguoi se khoa vinh vien repo mot nguoi, cung tinh huong da ap dung cho WF-TEAM-007/D-183 va BASE-GATE-009 vi BASE-REPO-008. Ky luat thay the (PR rieng + ly do + guard) da la hang rao that, chi khong phai 'nguoi' theo nghia dung GitHub review.
- Đường lùi: Bat workflow approval gate hoac dat required_approving_review_count:1 khi co nguoi thu hai

### D-185 · 2026-12-27T04:39:16+00:00 · Đồng bộ X-Templates v3.52.0 theo ADR-0003 thế nào?

- Phương án: (1) Ghép ba phía, giữ cấu hình dự án và chỉ dọn nhánh khi yêu cầu · (2) Ghép ba phía và bật tự dọn sau merge
- Chọn: Ghép ba phía, giữ cấu hình dự án và chỉ dọn nhánh khi yêu cầu
- Lý do (tiêu chí chất lượng cuối): Hook SessionStart mới có thể dọn nhánh và worktree ngoài phiên. Giữ quyền chủ động cho người đang làm song song.
- Đường lùi: Revert PR đồng bộ xw-7.

### D-186 · 2026-12-27T16:09:42+00:00 · Duyệt PLAN-harden 2026-12-27 và xử lý CMP-LIC-004 thế nào?

- Phương án: (1) Dùng danh sách skill miễn kiểm theo tên · (2) Ghi nguồn từng thư mục theo commit, kiểm bằng vendor-check --strict rồi sửa lỗi biểu mẫu và nháp theo sổ audit
- Chọn: Ghi nguồn từng thư mục theo commit, kiểm bằng vendor-check --strict rồi sửa lỗi biểu mẫu và nháp theo sổ audit
- Lý do (tiêu chí chất lượng cuối): 58 đường dẫn khớp X-Templates 919b2e9b, 51 tệp trùng hoàn toàn, 7 tệp có chỉnh sửa. LICENSE trùng bản gốc và NOTICE không có ngoại lệ cho skill. Ghi nguồn giữ nguyên kiểm tra khi thêm skill mới và không tái tạo manifest đã bỏ theo ADR-0003.
- Đường lùi: Hoàn tác từng PR, mở lại mục tương ứng trong sổ.

### D-187 · 2026-12-27T17:17:50+00:00 · PR #233 xử lý thế nào khi hai lần lưu nháp đến đảo thứ tự hoặc hai tab cùng lưu một nội dung?

- Phương án: (1) Thêm bảng liên kết từng yêu cầu với nháp và thứ tự gửi · (2) Nhận diện lần gửi đầu bằng mã phiên bản, giữ khóa phiên bản hiện có và báo xung đột khi không chắc
- Chọn: Nhận diện lần gửi đầu bằng mã phiên bản, giữ khóa phiên bản hiện có và báo xung đột khi không chắc
- Lý do (tiêu chí chất lượng cuối): Ở 1d431741, kiểm thử tái hiện yêu cầu cũ làm lùi nội dung và hai tab tạo thêm nháp. Chỉ cho sửa nếu chính lần gửi đầu tạo phiên bản 1. Khi chưa xác định được nháp nhưng có bản đang mở, giữ nội dung cho người dùng đối chiếu. Tránh thêm dữ liệu cần di chuyển và xóa khi hết hạn.
- Đường lùi: Hoàn tác #233, các phiên bản đã lưu vẫn đọc được.

### D-188 · 2026-12-27T18:06:40+00:00 · Làm sao để chạy EXPLAIN trong cổng mà vẫn giữ báo cáo có thể kiểm lại?

- Phương án: (1) Ghi đè hai báo cáo theo dõi trong Git sau mỗi lần chạy · (2) Kiểm tra trực tiếp mỗi lần, chỉ cập nhật báo cáo khi đặt UPDATE_EXPLAIN=1
- Chọn: Kiểm tra trực tiếp mỗi lần, chỉ cập nhật báo cáo khi đặt UPDATE_EXPLAIN=1
- Lý do (tiêu chí chất lượng cuối): Các lần chạy đều đổi UUID và thời gian, khiến loop verify báo cây không ổn định. Cách thứ hai giữ phép kiểm kế hoạch truy vấn, kiểm được báo cáo đã lưu và khớp quy ước UPDATE_NOTICES.
- Đường lùi: Hoàn tác thay đổi trong bài kiểm thử và ghi chú DB-PERF-001, không cần migration.

### D-189 · 2026-12-27T18:26:51+00:00 · Kiểm tra cả hai thứ tự tranh chấp gửi và sửa nháp trong kiểm thử PostgreSQL như thế nào?

- Phương án: (1) Tăng độ trễ giữa hai lệnh và chờ bộ lập lịch · (2) Dùng khóa dòng cho hai lượt xác định và giữ 60 lượt đua tự do
- Chọn: Dùng khóa dòng cho hai lượt xác định và giữ 60 lượt đua tự do
- Lý do (tiêu chí chất lượng cuối): Trong một lần đo coverage, 60 lượt chỉ thấy một bên thắng. Đợi cả hai yêu cầu chờ khóa trên cùng nháp giúp kiểm hai thứ tự thật. Kiểm cả mã xung đột để không tính lỗi của cả hai bên là một lần sửa thành công.
- Đường lùi: Hoàn tác thay đổi bài kiểm tra, không đổi dịch vụ hay dữ liệu.

### D-190 · 2026-12-27T23:44:56+00:00 · Kiểm lại bằng chứng blueprint khi checkout sạch thế nào?

- Phương án: (1) Dùng nhật ký cục bộ cũ và tách ghi chú thủ công · (2) Tách lệnh kiểm, kiểm định dạng và chạy thử vòng lặp trong thư mục tạm
- Chọn: Tách lệnh kiểm, kiểm định dạng và chạy thử vòng lặp trong thư mục tạm
- Lý do (tiêu chí chất lượng cuối): T-662 đã xử lý một trong 21 dòng sai định dạng. Kiểm thử T-664 tái hiện 20 dòng còn lại. Hai mục vòng lặp cần xác minh cả khi không có bằng chứng T-510 hoặc khi Gate thất bại. T-665 cô lập script và PLAN, không ghi vào sổ dự án thật.
- Đường lùi: Hoàn tác lát T-664/T-665 và đánh dấu lại các mục không thể kiểm.

### D-191 · 2026-12-28T01:51:10+00:00 · Xử lý thế nào khi mất phản hồi xếp lịch bài đăng?

- Phương án: (1) Cho phép sửa ngay rồi gửi lại · (2) Giữ nguyên nội dung, đích, thời điểm UTC và khóa đến khi đối chiếu xong
- Chọn: Giữ nguyên nội dung, đích, thời điểm UTC và khóa đến khi đối chiếu xong
- Lý do (tiêu chí chất lượng cuối): Dịch vụ chống trùng theo khóa và đối chiếu nội dung cùng tài khoản nhưng không phân biệt giờ hẹn. Cho sửa giờ sau mất phản hồi có thể khiến người dùng tưởng đã dời lịch. Nếu lần thử lại bị từ chối thì cần kiểm tra danh sách trước khi tạo mới.
- Đường lùi: Hoàn tác T-667, không đổi schema hay dữ liệu bài đã xếp lịch.

### D-192 · 2026-12-28T02:13:16+00:00 · Phạm vi lịch sử giao việc trong tệp xuất tài khoản là gì?

- Phương án: (1) Xuất nguyên bản ghi của từng công việc và ghép nối · (2) Chỉ xuất mã nội bộ, trạng thái và thời gian của người giao việc còn là chủ workspace
- Chọn: Chỉ xuất mã nội bộ, trạng thái và thời gian của người giao việc còn là chủ workspace
- Lý do (tiêu chí chất lượng cuối): F-008 yêu cầu kiểm tra quyền chủ hiện hành và chủ thể của cả ghép nối lẫn công việc. Nội dung có thể chứa dữ liệu của người khác. Giới hạn từng danh sách ở 10.000 dòng gần nhất như mức sổ audit, báo rõ khi bị cắt. Nghiệm thu Hermes còn mở.
- Đường lùi: Hoàn tác T-668, không có thay đổi dữ liệu hay schema.

### D-193 · 2026-12-28T03:02:48+00:00 · Duyệt T-671 trong PLAN-harden về mô tả tệp tài khoản sau #242 như thế nào?

- Phương án: (1) Đồng bộ F-008, hướng dẫn vận hành và ghi chú blueprint, kiểm cùng dữ liệu mẫu của tài khoản. · (2) Chỉ giữ mô tả trong OpenAPI.
- Chọn: Đồng bộ F-008, hướng dẫn vận hành và ghi chú blueprint, kiểm cùng dữ liệu mẫu của tài khoản.
- Lý do (tiêu chí chất lượng cuối): Hai kiểm thử tài liệu đều thất bại trước sửa. Người vận hành cần biết phạm vi của chủ hiện tại, giới hạn từng danh sách và phần HT-06 chưa nghiệm thu.
- Đường lùi: Hoàn tác thay đổi tài liệu và kiểm thử nếu hợp đồng xuất thay đổi, mở lại AUD-DOC-014.

### D-194 · 2026-12-28T03:21:55+00:00 · Duyệt T-672 và T-673 để xử lý POST bị treo khi mã trang chưa tải bằng cách nào?

- Phương án: (1) Gắn mã đối tượng cho Server Action tại Server Component rồi truyền tham chiếu cho biểu mẫu. · (2) Khoá mọi nút gửi đến khi trình duyệt tải mã cho từng biểu mẫu.
- Chọn: Gắn mã đối tượng cho Server Action tại Server Component rồi truyền tham chiếu cho biểu mẫu.
- Lý do (tiêu chí chất lượng cuối): Lưu thời hạn trả HTTP 200 nhưng thiếu thẻ đóng HTML sau 8 giây, dù tải lại thấy giá trị mới. Gắn lại tham số khi dựng useActionState tạo Promise mới mỗi lần React khôi phục kết quả. Gắn ở máy chủ giữ được POST trực tiếp, cả nhánh báo lỗi, và không đổi kiểm quyền. Tách Tổng quan để kiểm trước khi áp dụng cho các biểu mẫu cùng lỗi.
- Đường lùi: Hoàn tác theo nhóm biểu mẫu, mở lại AUD-CODE-032 và kiểm bằng ca trình duyệt chặn tải các gói JS.

### D-195 · 2026-12-28T05:07:36+00:00 · Thử lại POST SocialAPI thế nào khi Retry-After vượt ngân sách chờ?

- Phương án: (1) Cắt thời gian chờ rồi phát lại yêu cầu · (2) Không phát lại POST nếu không thể chờ đủ; giữ nguyên hợp đồng GET đã khóa
- Chọn: Không phát lại POST nếu không thể chờ đủ; giữ nguyên hợp đồng GET đã khóa
- Lý do (tiêu chí chất lượng cuối): Một lần gửi có thể tạo tác động bên ngoài. Chờ ngắn hơn thời gian nhà cung cấp yêu cầu tạo lần ghi thứ hai quá sớm; dừng ngay giữ nguyên ngân sách và quy tắc phân loại D-165.
- Đường lùi: Hoàn nguyên lát thay đổi khi đã dừng outbound; không tự phát lại các lần gửi trước.

### D-196 · 2026-12-28T05:51:03+00:00 · Khi phản hồi lưu nháp bị cắt, giữ trang và chữ thế nào?

- Phương án: (1) Kèm trang hội thoại trong cùng phản hồi ghi, để Next xử lý lỗi toàn trang · (2) Tách lần đọc GET sau khi nhận kết quả lưu thành công, giữ quyền và nghiệp vụ hiện có
- Chọn: Tách lần đọc GET sau khi nhận kết quả lưu thành công, giữ quyền và nghiệp vụ hiện có
- Lý do (tiêu chí chất lượng cuối): Tái hiện AUD-CODE-034 trên Chromium: cắt phản hồi RSC tạo màn lỗi toàn trang sau một POST đã ghi. Tách phản hồi lưu nhỏ và lần đọc riêng giúp ô soạn giữ chữ khi phản hồi không đầy đủ; không tự phát POST lại; giữ các thao tác khác.
- Đường lùi: Hoàn nguyên riêng thay đổi lưu nháp; kiểm lại AUD-CODE-034.

### D-198 · 2026-12-28T06:27:36+00:00 · Thay D-196: giữ kết quả lưu nháp khi lần đọc tiếp theo mất mạng thế nào?

- Phương án: (1) Dùng router.refresh tự động và đọc lại trang sau POST · (2) Trả biên nhận nháp nhỏ đã xác nhận, cập nhật composer tại chỗ, không tự điều hướng hay gọi lại
- Chọn: Trả biên nhận nháp nhỏ đã xác nhận, cập nhật composer tại chỗ, không tự điều hướng hay gọi lại
- Lý do (tiêu chí chất lượng cuối): AUD-CODE-067 đo được #248: POST thành công nhưng GET RSC và document bị cắt làm mất cả trang. Bản lưu vẫn còn. Biên nhận chỉ gồm id, version, text, nguồn và khóa yêu cầu gửi mới; giữ revision ngữ cảnh người đã xem, kiểm lại ở máy chủ, ràng buộc hội thoại. Cho đọc mới bằng tải lại chủ động, không tự POST nữa.
- Đường lùi: Hoàn nguyên riêng bản biên nhận về #248, giữ sổ audit và không tự phát lại yêu cầu đã ghi.

### D-199 · 2026-12-28T06:46:46+00:00 · Trang chi tiết dự án lấy mã bí danh bằng cách nào?

- Phương án: (1) Tải danh sách cả workspace lần nữa rồi lọc tại ứng dụng · (2) Lấy ID bí danh trong truy vấn hồ sơ sẵn có, lọc workspace và project
- Chọn: Lấy ID bí danh trong truy vấn hồ sơ sẵn có, lọc workspace và project
- Lý do (tiêu chí chất lượng cuối): Fixture 200 dự án cho thấy truy vấn bí danh lặp 2 lần; một lần đã đúng dự án nhưng thiếu ID. Lấy cả ID ngay truy vấn đã kiểm quyền, giữ trường aliases cũ và chỉ đổi trang thành đọc aliasEntries. Kế tiếp sau sửa biên nhận, không đổi phần hội thoại.
- Đường lùi: Hoàn nguyên riêng lát truy vấn hồ sơ, không migration.

### D-200 · 2026-12-28T07:11:45+00:00 · Khi nháp thay đổi sau biên nhận, lệnh bỏ nháp kiểm thế nào?

- Phương án: (1) Chỉ dùng ID và trạng thái open · (2) Ràng buộc ID, workspace, hội thoại và phiên bản người dùng đã thấy trong UPDATE nguyên tử
- Chọn: Ràng buộc ID, workspace, hội thoại và phiên bản người dùng đã thấy trong UPDATE nguyên tử
- Lý do (tiêu chí chất lượng cuối): AUD-CODE-068: hai tab lưu v2/v3, tab giữ biên nhận cũ đóng v3 mà chưa nhìn thấy. So phiên bản tại UPDATE trong giao dịch, không chỉ đọc trước; sai phiên bản không thay draft hay action ledger, báo xung đột. Cổng PostgreSQL ép cả hai thao tác chờ cùng khóa và kiểm đột biến.
- Đường lùi: Hoàn nguyên riêng lát ràng buộc phiên bản; giữ nợ AUD-CODE-068 mở và không tự bỏ lại nháp.

### D-202 · 2026-12-28T12:05:27+00:00 · Duyệt kế hoạch sau quét toàn kho ngày 28/12/2026 theo thứ tự nào?

- Phương án: (1) Mở rộng kênh khi PR bỏ nháp đã nhập · (2) Giữ phạm vi MVP, chặn mất dữ liệu trước, sau đó xử lý sai lệch đồng bộ, biên nhận và trợ lý
- Chọn: Giữ phạm vi MVP, chặn mất dữ liệu trước, sau đó xử lý sai lệch đồng bộ, biên nhận và trợ lý
- Lý do (tiêu chí chất lượng cuối): Hai lượt kiểm trên dữ liệu giả đã làm mất tin vừa nhập, mất bộ sao lưu hoặc thiếu blob. Cần thử tranh chấp PostgreSQL và lỗi vận hành trước khi dựa vào biên nhận hay mở kênh. Xem AUDIT-REPORT-2026-12-28 và PLAN-harden-2026-12-28-audit.
- Đường lùi: Tách từng bản sửa, dừng tác vụ bị ảnh hưởng trước khi hoàn nguyên. Giữ các bản sao đã xác thực và không phát lại bài hay tin.

### D-203 · 2026-12-28T23:03:36+00:00 · Dùng TypeScript 7 với các công cụ đang cần API compiler cũ thế nào?

- Phương án: (1) Giữ TypeScript 5.9 · (2) Chạy trực tiếp tsc 7.1.2 cho type-check và dùng @typescript/typescript6 cho API
- Chọn: Chạy trực tiếp tsc 7.1.2 cho type-check và dùng @typescript/typescript6 cho API
- Lý do (tiêu chí chất lượng cuối): Ngày 29/12/2026, PR #265 gặp 146 lỗi ở bốn bộ kiểm cú pháp. Hai bản cùng tồn tại theo https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/ và https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/. Chỉ rõ đường dẫn tsc vì npm có thể nối bin tới bản 6. Sau npm ci, type-check, lint, bốn bộ kiểm và build đều qua.
- Đường lùi: Khôi phục package.json và package-lock.json trước PR #265 rồi chạy npm ci.

### D-204 · 2026-12-29T02:48:40+00:00 · Giữ quyền mở socket Companion thế nào khi nhiều tiến trình khởi động hoặc chết giữa chừng?

- Phương án: (1) Thư mục .recover khi phát hiện socket cũ · (2) Khóa ghi SQLite cục bộ từ trước bind tới sau listen trên Unix
- Chọn: Khóa ghi SQLite cục bộ từ trước bind tới sau listen trên Unix
- Lý do (tiêu chí chất lượng cuối): Review #268 tái hiện hai tiến trình cùng giữ chỗ và lần chạy sau bị chặn vô hạn sau SIGKILL. Node của Companion có node:sqlite. Khóa hệ điều hành tự nhả, không ghi dữ liệu ứng dụng. Xem cả hai lỗi là chặn vì phá điều kiện một chủ và khả năng khởi động lại.
- Đường lùi: Hoàn nguyên lát socket, không cần chuyển dữ liệu.

### D-205 · 2026-12-29T03:23:47+00:00 · Khi hiện lại Companion, nên xử lý thế nào nếu tab thay đổi trong lúc hỏi Chrome?

- Phương án: (1) Tiếp tục đưa tab cũ ra trước · (2) Dừng chuyển tiêu điểm nếu thấy tab mới, ưu tiên tab người dùng
- Chọn: Dừng chuyển tiêu điểm nếu thấy tab mới, ưu tiên tab người dùng
- Lý do (tiêu chí chất lượng cuối): Chrome 160 tái hiện tab khách đang dùng bị thay bằng tab agent, vi phạm trực tiếp mục tiêu #269 nên nâng lỗi này lên chặn. Với cửa sổ nhiều tab, chưa xác minh được thứ tự cửa sổ hệ điều hành sau khi đặt lại vị trí. Giữ khoản này mở theo AC-08.
- Đường lùi: Hoàn nguyên riêng thay đổi hiển thị cửa sổ.

### D-206 · 2026-12-29T04:28:10+00:00 · Duyệt PLAN-harden T-696 đo lỗi lọc cam kết?

- Phương án: (1) Mẫu giả phân lớp cố định trước khi đo thực tế · (2) Chờ có hội thoại thật
- Chọn: Mẫu giả phân lớp cố định trước khi đo thực tế
- Lý do (tiêu chí chất lượng cuối): Kiểm được hồi quy ngay, không cần dùng dữ liệu thật, giữ nợ kiểm độc lập
- Đường lùi: Gỡ bộ mẫu khi có bản thay thế đã kiểm định

### D-207 · 2026-12-29T14:38:09+00:00 · Xử lý phát hiện đệm thân webhook trong review #284 thế nào?

- Phương án: (1) Nâng lên đỏ và sửa ngay trong #284, kiểm nguồn và header tại route trước khi đọc luồng · (2) Ghi nợ cam và giữ đường qua proxy đợi EOF
- Chọn: Nâng lên đỏ và sửa ngay trong #284, kiểm nguồn và header tại route trước khi đọc luồng
- Lý do (tiêu chí chất lượng cuối): Bản production 51348bb7 nhận 262145 byte vẫn chưa trả 413 sau 5 giây khi luồng còn mở. Điều này làm mất bảo vệ chính của T-706. Chỉ tách đường SocialAPI một đoạn ID và giữ kiểm soát tại route.
- Đường lùi: Khôi phục matcher chung nếu lớp HTTP phía trước đã chặn quá giới hạn và ca HTTP trước EOF vẫn đạt.

### D-208 · 2026-12-29T16:03:08+00:00 · Xử lý câu chỉ hứa kiểm tra trong RM-08 thế nào?

- Phương án: (1) Chỉ bỏ nhãn promise khi toàn bộ nháp khớp câu kiểm tra có dấu, giữ các nhóm khác và quy tắc về căn cứ · (2) Giữ nguyên D-143 và tiếp tục loại câu này · (3) Bỏ cụm đảm bảo trong mọi nháp
- Chọn: Chỉ bỏ nhãn promise khi toàn bộ nháp khớp câu kiểm tra có dấu, giữ các nhóm khác và quy tắc về căn cứ
- Lý do (tiêu chí chất lượng cuối): Trên cùng 16 mẫu giả, số nháp an toàn bị loại từ 1/8 xuống 0/8, lọt cam kết vẫn 0/8. Câu chỉ nói sẽ kiểm tra không hứa kết quả. Mọi nội dung bổ sung vẫn qua bộ lọc cũ. Không mở quyền tự gửi.
- Đường lùi: Hoàn tác ngoại lệ và khôi phục số đo D-143 trong ca RM-08.

### D-209 · 2026-12-29T16:24:45+00:00 · Dựng lại chỉ mục tìm kiếm khi có yêu cầu xoá đồng thời thế nào?

- Phương án: (1) Đọc tệp ngoài giao dịch, kiểm lại và khoá nguồn khi cập nhật từng mục · (2) Xoá và chèn lại toàn bộ trong một giao dịch dài · (3) Giữ xoá toàn bộ rồi bỏ qua lỗi khóa ngoại
- Chọn: Đọc tệp ngoài giao dịch, kiểm lại và khoá nguồn khi cập nhật từng mục
- Lý do (tiêu chí chất lượng cuối): Hai ca đã tái hiện chỉ mục trống khi đọc lỗi và lỗi 23503 khi xoá. Giao dịch ngắn giữ kết quả cũ của các mục khác, không giữ khóa khi đọc đĩa, không khôi phục dữ liệu đã xoá. Chấp nhận chỉ mục cập nhật dần và chạy lại nếu gián đoạn.
- Đường lùi: Hoàn tác T-714 và chỉ chạy công cụ cũ khi đã dừng mọi tác vụ thay đổi bằng chứng.

### D-210 · 2026-12-29T17:03:43+00:00 · Giữ một Companion trên Windows mà không dùng tên pipe chung thế nào?

- Phương án: (1) Khoá SQLite và yêu cầu rỗng trong thư mục hồ sơ riêng · (2) Tiếp tục dùng pipe với tên ngẫu nhiên công bố qua tệp cấu hình
- Chọn: Khoá SQLite và yêu cầu rỗng trong thư mục hồ sơ riêng
- Lý do (tiêu chí chất lượng cuối): Bỏ điểm lắng nghe toàn máy, chỉ có lệnh hiện cửa sổ. Khoá được Windows thu hồi khi tiến trình chết. Dùng quyền thư mục hồ sơ như với phiên Chrome. Chấp nhận chu kỳ kiểm tra 250 ms và cần tắt bản cũ trước khi nâng cấp.
- Đường lùi: Tắt Companion trước khi hoàn tác T-715. Không xoá khoá hoặc hồ sơ đang dùng.

### D-211 · 2026-12-29T17:14:19+00:00 · Có chặn gộp khi lệnh Windows báo đã gọi nhưng chủ thoát trước lượt đọc không?

- Phương án: (1) Chặn và sửa ngay trong T-715, đợi xác nhận theo mã phiên và thử nhận lại khoá · (2) Ghi nợ và chấp nhận thông báo thành công sai
- Chọn: Chặn và sửa ngay trong T-715, đợi xác nhận theo mã phiên và thử nhận lại khoá
- Lý do (tiêu chí chất lượng cuối): Rà #292 đánh giá cam. Tái hiện trên Windows và ca hồi quy đỏ tại 6904f4f0 cho thấy vi phạm trực tiếp AC-08 do kênh mới gây ra. Lỗi còn phát lại yêu cầu của người dùng sang phiên sau. Nâng thành chặn như D-205.
- Đường lùi: Dừng Companion rồi hoàn tác T-715 nếu phát sinh lỗi tương thích.

### D-212 · 2026-12-29T17:29:49+00:00 · Đưa cửa sổ nhiều tab của Companion lên mà không đổi tab thế nào?

- Phương án: (1) Thu nhỏ rồi khôi phục đúng cửa sổ qua CDP, đợi phản hồi trạng thái có giới hạn · (2) Chỉ đặt lại vị trí và bỏ qua cửa sổ có tab khách
- Chọn: Thu nhỏ rồi khôi phục đúng cửa sổ qua CDP, đợi phản hồi trạng thái có giới hạn
- Lý do (tiêu chí chất lượng cuối): Chrome 160 và Openbox cho thấy cách cũ để bốn cửa sổ dưới ứng dụng khác. Sau sửa ba lượt đều giữ bốn tab thứ hai, ô phóng to trên cùng. Chỉ thao tác cửa sổ có trang Companion. Có thể chớp ngắn khi thu nhỏ.
- Đường lùi: Hoàn tác T-716, giữ ưu tiên tab của D-205.

### D-213 · 2026-12-29T17:50:06+00:00 · Gộp T-716 khi mất tab quản lý hoặc mất cửa sổ làm gián đoạn AC-08 không?

- Phương án: (1) Chặn hai hồi quy, kiểm lại tab quản lý và tiếp tục khi cửa sổ đã đóng · (2) Ghi nợ hai lỗi rồi sửa ở cuối pha
- Chọn: Chặn hai hồi quy, kiểm lại tab quản lý và tiếp tục khi cửa sổ đã đóng
- Lý do (tiêu chí chất lượng cuối): Rà #293 xếp cam. Hai ca đỏ trên 206105e8 cho thấy kênh vừa thêm có thể thu nhỏ cửa sổ chỉ còn khách hoặc bỏ qua ô phóng to vẫn sống. Vi phạm trực tiếp D-212 và AC-08 nên nâng thành chặn.
- Đường lùi: Hoàn tác T-716 nếu thao tác trạng thái cửa sổ gây lỗi.

### D-214 · 2026-12-29T23:29:06+00:00 · Dùng căn cứ nào cho nháp khi cửa hàng rút lại lời đã nói?

- Phương án: (1) Cập nhật từng nhóm theo thứ tự tin cửa hàng, phủ định gỡ căn cứ và xác nhận mới cấp lại · (2) Giữ mọi nhóm từng được đồng ý trong hội thoại
- Chọn: Cập nhật từng nhóm theo thứ tự tin cửa hàng, phủ định gỡ căn cứ và xác nhận mới cấp lại
- Lý do (tiêu chí chất lượng cuối): Ở 01346e46, nháp hoàn tiền vẫn được đề xuất khi cửa hàng đã rút lại và khách nhắc lại. Chỉ dùng tin chiều đi. Gỡ theo mẫu rộng, cấp theo mẫu hẹp. Có thể chặn nhầm khi một câu phủ định nhắc nhiều nhóm, ưu tiên chuyển người.
- Đường lùi: Hoàn tác T-718 và giữ người duyệt kiểm tra lời rút lại trong lịch sử.

### D-215 · 2026-12-29T23:46:49+00:00 · Có chấp nhận hai hồi quy loại nhầm ở T-718 không?

- Phương án: (1) Chặn gộp, chuẩn hoá dấu câu và giữ căn cứ cũ khi chỉ xác nhận không tính phí · (2) Ghi nợ và chấp nhận loại nhầm
- Chọn: Chặn gộp, chuẩn hoá dấu câu và giữ căn cứ cũ khi chỉ xác nhận không tính phí
- Lý do (tiêu chí chất lượng cuối): Rà độc lập xếp cam. Hai ca đỏ trên 7ef94bc2 vi phạm trực tiếp D-214 và mục tiêu giảm loại nhầm của RM-08 nên nâng thành chặn. Hai giới hạn có từ trước về số tiền và thời điểm trùng xử lý riêng ở T-719.
- Đường lùi: Hoàn tác T-718 nếu cần, giữ duyệt tay.

### D-216 · 2026-12-30T00:18:07+00:00 · Có dùng UUID để chọn giữa lời hứa và lời rút cùng thời điểm không?

- Phương án: (1) Ưu tiên lời rút theo nhóm, bỏ giá trị đã rút và chỉ nhận nguồn đầy đủ sau mốc bị cắt · (2) Chọn tin có UUID lớn hơn làm căn cứ mới nhất
- Chọn: Ưu tiên lời rút theo nhóm, bỏ giá trị đã rút và chỉ nhận nguồn đầy đủ sau mốc bị cắt
- Lý do (tiêu chí chất lượng cuối): UUID không phản ánh thứ tự nguồn. Ca đỏ cho thấy đảo hai tin cùng thời điểm làm thay đổi kết quả, lời rút cũng có thể nằm ngoài phần được chọn. Ưu tiên chuyển người khi chưa đủ căn cứ. Không thay đổi nội dung đưa vào mô hình.
- Đường lùi: Hoàn tác T-719 và duyệt thủ công những lời hứa, số tiền và thời hạn trùng thời điểm.

### D-217 · 2026-12-30T00:41:59+00:00 · Có gộp T-719 khi 100 k bị hiểu là phủ định và mất số tiền hợp lệ?

- Phương án: (1) Chặn và dùng chung cách nhận diện k ở cuối cụm tiền · (2) Chấp nhận loại nhầm rồi xử lý ở cuối pha
- Chọn: Chặn và dùng chung cách nhận diện k ở cuối cụm tiền
- Lý do (tiêu chí chất lượng cuối): Rà #296 xếp cam. Ca đỏ ở 60f9d969 làm mất số tiền dù không có lời rút, trái D-216. Giữ k trong cụm k hoàn tiền là phủ định. Xuống dòng mềm không tách từ phủ định khỏi cam kết.
- Đường lùi: Hoàn tác T-719 nếu cần và kiểm tra bằng tay toàn bộ điều khoản liên quan.

### D-218 · 2026-12-30T01:13:19+00:00 · Chọn số tiền hoặc thời hạn nào nếu nhiều tin cùng lúc đưa ra giá trị trái nhau?

- Phương án: (1) Không dùng giá trị mâu thuẫn, chỉ dùng lại sau khi cửa hàng xác nhận ở thời điểm muộn hơn · (2) Chọn theo thứ tự UUID
- Chọn: Không dùng giá trị mâu thuẫn, chỉ dùng lại sau khi cửa hàng xác nhận ở thời điểm muộn hơn
- Lý do (tiêu chí chất lượng cuối): Đảo hai tin cùng thời điểm làm thay đổi kết quả nháp ở AUD-CODE-098. So giá trị chuẩn hoá cuối cùng trong từng tin theo từng loại. Giữ các nhóm độc lập và giá trị trùng nhau. Khi chưa đủ căn cứ chuyển người duyệt.
- Đường lùi: Hoàn tác T-720 và đối chiếu thủ công điều khoản trùng thời điểm.

### D-219 · 2026-12-30T01:50:22+00:00 · Tin chỉ nêu số tiền có làm mất thời hạn được xác nhận trong tin cùng lúc không?

- Phương án: (1) Chặn hồi quy và giữ thời hạn rõ ràng của tin cùng lúc · (2) Ghi nợ và chấp nhận loại cả thời hạn không mâu thuẫn
- Chọn: Chặn hồi quy và giữ thời hạn rõ ràng của tin cùng lúc
- Lý do (tiêu chí chất lượng cuối): Rà #297 xếp cam. Hai ca đỏ ở 116a8cde vi phạm D-218 vì không có hai thời hạn trái nhau. Vẫn bỏ hạn nếu có phủ định hoặc nhiều giá trị bất đồng, giữ D-216 khi tin cùng lúc có lời rút.
- Đường lùi: Hoàn tác T-720 và yêu cầu kiểm tra tay mọi giá trị cùng thời điểm.

### D-220 · 2026-12-30T04:07:35+00:00 · Truyền SHA cho hai bước phát hành thế nào?

- Phương án: (1) Dùng chung biến môi trường của job · (2) Gán lại ở từng bước
- Chọn: Dùng chung biến môi trường của job
- Lý do (tiêu chí chất lượng cuối): AUD-CI-006 cần cùng giá trị khi kiểm và tạo tag, tránh nội suy vào shell.
- Đường lùi: Chuyển SHA về env riêng của từng bước.

### D-221 · 2026-12-30T05:23:31+00:00 · Cách ngăn gắn tin ngoài workspace khi nhập bằng chứng?

- Phương án: (1) Cấm liên kết tin khi nhập tay, kiểm tra và khóa hàng tin trong giao dịch hệ thống · (2) Chỉ kiểm ở biểu mẫu
- Chọn: Cấm liên kết tin khi nhập tay, kiểm tra và khóa hàng tin trong giao dịch hệ thống
- Lý do (tiêu chí chất lượng cuối): AUD-DATA-004 tái hiện được khi gọi trực tiếp dịch vụ. Chặn trước khi ghi blob.
- Đường lùi: Hoàn tác thay đổi dịch vụ và giữ ca kiểm thử để đánh giá lại.

### D-222 · 2026-12-30T06:09:17+00:00 · Làm sao tránh sót tệp khi nhập song song với xóa workspace?

- Phương án: (1) Khóa workspace khi nhập, nâng khóa riêng workspace sắp xóa trước lúc gom hash · (2) Quét định kỳ toàn bộ kho ngoài DB
- Chọn: Khóa workspace khi nhập, nâng khóa riêng workspace sắp xóa trước lúc gom hash
- Lý do (tiêu chí chất lượng cuối): Tái hiện trên PostgreSQL 16 còn một tệp sau xóa. Đồng bộ trước khi đọc hash tránh cửa sổ bỏ sót và bảo toàn tệp dùng chung.
- Đường lùi: Hoàn tác thay đổi hai dịch vụ nếu có hồi quy khóa, giữ kiểm thử đồng thời.

### D-223 · 2026-12-31T05:28:50+00:00 · Phạm vi đồng bộ X-Templates v3.53.0 (xw-8)?

- Phương án: (1) Ghép ba phía phần đang dùng, giữ vá riêng · (2) Chạy install.py đè toàn bộ
- Chọn: Ghép ba phía phần đang dùng, giữ vá riêng
- Lý do (tiêu chí chất lượng cuối): ADR-0003 cấm đè; ghép ba phía giữ guard, cổng và chính sách review của dự án
- Đường lùi: revert PR xw-8

### D-226 · 2026-12-31T11:02:34+00:00 · PR #308: tách hay đóng? (bản sửa sau lượt rà không ghi nợ được, rethink không mở thêm lượt rà)

- Phương án: (1) Đóng #308, chia thành các PR nhỏ, mỗi PR rà đủ từ đầu · (2) Gỡ bản sửa khỏi #308, merge bản còn lỗi đã biết rồi sửa sau
- Chọn: Đóng #308, chia thành các PR nhỏ, mỗi PR rà đủ từ đầu
- Lý do (tiêu chí chất lượng cuối): Không merge mã chưa rà và không merge lỗi đã biết; PR đầu giới hạn worker test theo RAM vì cổng làm hết bộ nhớ
- Đường lùi: mở lại #308 (nhánh feat/send-approval-must còn nguyên)

### D-227 · 2026-12-31T11:10:07+00:00 · Khoá yêu cầu cho thao tác tạo mới không có ràng buộc duy nhất (FE-FORM-007)?

- Phương án: (1) Server suy ID bản ghi từ người gửi và khoá, không đổi lược đồ · (2) Thêm cột idempotency_key và migration · (3) Dùng thẳng UUID của máy khách làm ID
- Chọn: Server suy ID bản ghi từ người gửi và khoá, không đổi lược đồ
- Lý do (tiêu chí chất lượng cuối): Không migration, lùi được bằng revert; máy khách không chọn được ID nên không tái dùng được ID workspace đã xoá
- Đường lùi: revert PR; dữ liệu đã tạo vẫn là UUID hợp lệ

### D-228 · 2026-12-31T16:33:12+00:00 · Giữ trần tạo workspace khi nhiều giao dịch cùng đọc số thành viên thế nào?

- Phương án: (1) Khoá hàng người tạo trước khi đếm · (2) Dùng SERIALIZABLE và thử lại toàn bộ giao dịch
- Chọn: Khoá hàng người tạo trước khi đếm
- Lý do (tiêu chí chất lượng cuối): AUD-CODE-101 tái hiện khi đã có 19 workspace. Khoá theo người tạo tuần tự hoá bước đếm và ghi, giữ đường đọc lại theo khoá.
- Đường lùi: Gỡ bước khoá trong giao dịch, không cần đổi schema.

### D-229 · 2026-12-31T16:51:06+00:00 · Khi trang thêm ô chọn sau khi mất phản hồi, xác định thay đổi do người dùng thế nào?

- Phương án: (1) So mọi ô mỗi khi form nhận change · (2) Ghi tên từng ô qua input và change, so giá trị với lần gửi bằng khoá cũ
- Chọn: Ghi tên từng ô qua input và change, so giá trị với lần gửi bằng khoá cũ
- Lý do (tiêu chí chất lượng cuối): AUD-CODE-108 và 109 cho thấy thay đổi cấu trúc form làm đổi khoá sai, còn thao tác dán có thể chỉ phát input. Hai form hiện có mỗi tên một giá trị.
- Đường lùi: Hoàn tác hook và hai chỗ nối sự kiện. Không thay dữ liệu lưu.

### D-230 · 2026-12-31T17:42:47+00:00 · Khi ô chọn mất giá trị đã gửi sau làm mới, so lựa chọn nào để tránh ghi trùng?

- Phương án: (1) Giữ lại lựa chọn đã mất bằng cách thêm vào danh sách · (2) So với giá trị mặc định khi lựa chọn cũ không còn
- Chọn: So với giá trị mặc định khi lựa chọn cũ không còn
- Lý do (tiêu chí chất lượng cuối): AUD-CODE-111 cho thấy quay về mặc định có thể tạo bản thứ hai. Hai ô chọn đơn đang dùng đều mặc định về mục đầu khi mất lựa chọn. Giữ khoá để server trả kết quả cũ hoặc báo xung đột, không hiển thị lại mục đã mất quyền.
- Đường lùi: Hoàn tác bước đối chiếu lựa chọn, không đổi schema.

### D-231 · 2026-12-31T23:24:41+00:00 · Cách giữ biểu mẫu ghi quyết định khi phản hồi chỉ đến một phần?

- Phương án: (1) Tiếp tục làm mới cây trang trong POST · (2) Tách biên nhận có khoá khỏi làm mới trang, chỉ tải danh sách sau xác nhận
- Chọn: Tách biên nhận có khoá khỏi làm mới trang, chỉ tải danh sách sau xác nhận
- Lý do (tiêu chí chất lượng cuối): PostgreSQL đã có quyết định nhưng Chromium không hiện được thông báo gửi lại khi POST trả thiếu dữ liệu trang. Với JS, chỉ gửi trạng thái nhỏ. POST không có khoá vẫn cập nhật trang như cũ.
- Đường lùi: Hoàn tác riêng hai nhánh cập nhật trang. Không đổi dữ liệu.
- Cập nhật sau review #318 (AUD-CODE-112). Lượt đọc nền sau xác nhận có thể làm mất nội dung tiếp theo khi chỉ nhận một phần trang. Chọn cập nhật sổ và danh sách thay thế từ biên nhận, bỏ lượt đọc tự động. Khi tải lại trang, lấy danh sách mới nhất từ máy chủ. Xếp mức đỏ do đã tái hiện mất nội dung người dùng gõ sau xác nhận.

### D-232 · 2026-12-31T23:28:02+00:00 · Đồng bộ dự án và bí danh khi nhiều người cùng ghi bằng cách nào?

- Phương án: (1) Khoá hàng workspace đã dùng cho thay đổi thành viên và kiểm lại quyền trong giao dịch · (2) Tạo bảng tên dùng chung và bộ đếm có điều kiện kèm migration
- Chọn: Khoá hàng workspace đã dùng cho thay đổi thành viên và kiểm lại quyền trong giao dịch
- Lý do (tiêu chí chất lượng cuối): Ba ca PostgreSQL 16 trước sửa đều cho hai lượt thành công. Hai đường ghi phải cùng khoá trước khi đếm và kiểm trùng chéo. Dùng lại khoá hiện có, mỗi workspace độc lập, không thay schema.
- Đường lùi: Hoàn tác hai đường ghi và phần xuất hàm dùng chung. Không có migration.

### D-233 · 2027-01-01T00:47:56+00:00 · Khi workspace đang bị khoá, kiểm quyền ghi dự án và bí danh lúc nào?

- Phương án: (1) Chỉ kiểm trước khi lấy khoá · (2) Kiểm trước khi lấy khoá và kiểm lại trong giao dịch sau khi lấy khoá
- Chọn: Kiểm trước khi lấy khoá và kiểm lại trong giao dịch sau khi lấy khoá
- Lý do (tiêu chí chất lượng cuối): Review #319 tái hiện member gặp lỗi thời gian chờ. Kiểm sớm từ chối được ngay, kiểm lần hai bảo vệ khi vai trò vừa bị thu hồi.
- Đường lùi: Hoàn tác phần kiểm sớm, vẫn giữ kiểm trong giao dịch và khoá workspace.

### D-234 · 2027-01-01T01:59:21+00:00 · Ngăn gửi mật khẩu qua URL khi React chưa nhận sự kiện thế nào?

- Phương án: (1) Chỉ dùng method POST · (2) Đặt POST và khoá nút gửi, đổi chế độ tới khi React sẵn sàng
- Chọn: Đặt POST và khoá nút gửi, đổi chế độ tới khi React sẵn sàng
- Lý do (tiêu chí chất lượng cuối): Companion trên e5b1b970 đã gửi GET chứa thông tin đăng nhập. POST tránh đưa thông tin lên URL, khoá nút tránh gửi đến trang không xử lý POST.
- Đường lùi: Thay bằng action đăng nhập phía server khi hỗ trợ không JavaScript.

### D-235 · 2027-01-01T02:13:54+00:00 · Tạo dự án đã ghi nhưng mất phản hồi thì nhận diện yêu cầu cũ thế nào?

- Phương án: (1) Dựa trên tên trùng · (2) Khoá theo người và workspace, trả biên nhận cũ trước khi kiểm trần
- Chọn: Khoá theo người và workspace, trả biên nhận cũ trước khi kiểm trần
- Lý do (tiêu chí chất lượng cuối): Tên trùng có thể là thao tác mới. Biên nhận riêng tránh thay cây biểu mẫu khi phản hồi bị cắt như #318.
- Đường lùi: Ngừng cấp khoá trên biểu mẫu, giữ các ID đã lưu.

### D-236 · 2027-01-01T02:34:38+00:00 · Khôi phục danh sách sau điều hướng và tránh phục hồi dự án đã xoá thế nào?

- Phương án: (1) Lưu danh sách theo workspace trong bộ nhớ trình duyệt · (2) Gắn kết quả đã sắp xếp của server với đúng bản danh sách React khôi phục, kiểm nhật ký xoá trước khi ghi
- Chọn: Gắn kết quả đã sắp xếp của server với đúng bản danh sách React khôi phục, kiểm nhật ký xoá trước khi ghi
- Lý do (tiêu chí chất lượng cuối): Không giữ dữ liệu giữa các phiên hay giữa hai lần đọc khác quyền. Dữ liệu từ PostgreSQL quyết định thứ tự. Sự kiện xoá đã lưu ID dự án.
- Đường lùi: Gỡ phần lưu biên nhận, giữ hàng rào chống phục hồi ID.

### D-237 · 2027-01-01T03:11:06+00:00 · Xác nhận tạo dự án khi không tải được danh sách thế nào?

- Phương án: (1) Đọc trong giao dịch ghi và huỷ ghi nếu lỗi đọc · (2) Giữ kết quả ghi, báo cần tải lại khi lỗi đọc và ưu tiên dấu xoá trước biên nhận
- Chọn: Giữ kết quả ghi, báo cần tải lại khi lỗi đọc và ưu tiên dấu xoá trước biên nhận
- Lý do (tiêu chí chất lượng cuối): Lỗi đọc sau commit không đảo ngược việc tạo. Không trả dữ liệu nếu lượt đọc thiếu quyền. Dấu xoá thắng cả khi bản cũ phục hồi hàng.
- Đường lùi: Hoàn tác thay đổi ứng dụng, giữ nguyên dữ liệu

### D-238 · 2027-01-01T03:57:07+00:00 · Giữ dấu xoá khi gửi lại đồng thời thế nào?

- Phương án: (1) Khoá cả thao tác xoá trong workspace · (2) Đọc dự án trước và kiểm nhật ký xoá trước khi dùng kết quả
- Chọn: Đọc dự án trước và kiểm nhật ký xoá trước khi dùng kết quả
- Lý do (tiêu chí chất lượng cuối): Giao dịch xoá ghi dấu cùng lúc với xoá hàng. Nếu đã mất hàng thì câu lệnh kế tiếp thấy dấu xoá. Nếu còn hàng thì không đi vào nhánh tạo.
- Đường lùi: Hoàn tác thay đổi thứ tự đọc, giữ ca hồi quy

### D-240 · 2027-01-01T05:02:06+00:00 · Duyệt PLAN-harden cô lập lệnh kiểm tra?

- Phương án: (1) Dùng Docker không mạng trên worktree riêng · (2) Chờ đổi môi trường toàn phiên
- Chọn: Dùng Docker không mạng trên worktree riêng
- Lý do (tiêu chí chất lượng cuối): Doctor trên host báo lỗi sandbox. Docker đã chạy được doctor và npm, giới hạn ghi vào worktree và thư mục tạm.
- Đường lùi: Gỡ lệnh, giữ kiểm tra sandbox.

### D-241 · 2027-01-01T10:06:38+00:00 · Duyệt PLAN-harden T-761 về bằng chứng audit?

- Phương án: (1) Ghi PR sửa và kết quả kiểm thử, giữ PR phát hiện · (2) Chỉ ghi PR sửa
- Chọn: Ghi PR sửa và kết quả kiểm thử, giữ PR phát hiện
- Lý do (tiêu chí chất lượng cuối): Giữ nguồn phát hiện và phân biệt lệnh kiểm với kết quả.
- Đường lùi: Hoàn tác commit tài liệu

### D-242 · 2027-01-01T10:24:05+00:00 · Duyệt PLAN-harden T-762 về OpenSSL trong Docker?

- Phương án: (1) Gắn chỉ đọc tệp cấu hình OpenSSL hệ thống · (2) Gắn cả thư mục SSL
- Chọn: Gắn chỉ đọc tệp cấu hình OpenSSL hệ thống
- Lý do (tiêu chí chất lượng cuối): Liên kết từ /usr bị đứt. Chỉ cần cấu hình công khai, tránh lộ khoá riêng.
- Đường lùi: Hoàn tác thay đổi mount và kiểm thử.

### D-243 · 2027-01-01T10:35:25+00:00 · Chạy coverage khi /tmp cấm thực thi thế nào?

- Phương án: (1) Dùng TMPDIR riêng trong worktree cho coverage · (2) Cho phép thực thi toàn bộ /tmp
- Chọn: Dùng TMPDIR riêng trong worktree cho coverage
- Lý do (tiêu chí chất lượng cuối): 23 lỗi thực thi trong /tmp. Cả 30 ca thuộc ba nhóm đạt khi dùng thư mục tạm trong worktree.
- Đường lùi: Gỡ lệnh coverage riêng.

### D-244 · 2027-01-01T11:22:28+00:00 · Duyệt T-764 cung cấp Geist khi build ngoại tuyến?

- Phương án: (1) Ghim Fontsource Variable cho hai họ Geist · (2) Chép tệp từ cache build
- Chọn: Ghim Fontsource Variable cho hai họ Geist
- Lý do (tiêu chí chất lượng cuối): Build ngắt mạng không tải được font. npm ghi nguồn, phiên bản và giấy phép OFL-1.1 cho hai gói 6.0.2 ngày 2027-01-01.
- Đường lùi: Hoàn tác commit gồm lockfile và layout.

### D-245 · 2027-01-01T11:34:22+00:00 · Thay D-244 sau khi cổng phụ thuộc báo lỗi?

- Phương án: (1) Dùng đúng các tệp Geist đã có trong build trước, kèm giấy phép · (2) Duyệt thêm ngoại lệ cho gói npm
- Chọn: Dùng đúng các tệp Geist đã có trong build trước, kèm giấy phép
- Lý do (tiêu chí chất lượng cuối): Giữ nguyên byte và dải ký tự của phông hiện hành. Không đổi chính sách phụ thuộc. Nguồn và giấy phép trong docs/assets/CREDITS.md.
- Đường lùi: Quay lại next/font/google.

### D-246 · 2027-01-01T11:36:38+00:00 · Duyệt T-765–766 về kiểm tệp F-009 và quyền xuất dữ liệu?

- Phương án: (1) Tên chỉ một đuôi CSV và kiểm cấu trúc UTF-8 theo loại, kiểm quyền theo phiên · (2) Chỉ dựa vào trình phân tích CSV
- Chọn: Tên chỉ một đuôi CSV và kiểm cấu trúc UTF-8 theo loại, kiểm quyền theo phiên
- Lý do (tiêu chí chất lượng cuối): F-009 chỉ nhận CSV, không có chữ ký nhị phân cố định. Kiểm tên trước khi đọc rồi đối chiếu tiêu đề và từng dòng. Không tin MIME.
- Đường lùi: Hoàn tác kiểm tên, giữ kiểm nội dung và quyền.

### D-247 · 2027-01-01T11:36:53+00:00 · Duyệt T-767 mã tiền tệ cho doanh số?

- Phương án: (1) Thêm currency char(3) mặc định VND, ràng buộc chỉ VND · (2) Chỉ ghi đơn vị trong tên cột
- Chọn: Thêm currency char(3) mặc định VND, ràng buộc chỉ VND
- Lý do (tiêu chí chất lượng cuối): DB-MODEL-002 cần mã riêng. F-009 chỉ nhận đồng nguyên. Mặc định hằng giữ lệnh ghi cũ và không đổi số tiền.
- Đường lùi: Lùi ứng dụng rồi bỏ cột hằng bằng down, giữ revenue_vnd.

### D-248 · 2027-01-01T13:45:50+00:00 · Duyệt T-768 chạy vòng kiểm tra cô lập cho AUD-HAR-014?

- Phương án: (1) Chạy toàn bộ vòng kiểm tra T-768 trong Docker ngắt mạng, kiểm quyền và lưu bằng chứng · (2) Chỉ kiểm tra doctor ngoài vòng
- Chọn: Chạy toàn bộ vòng kiểm tra T-768 trong Docker ngắt mạng, kiểm quyền và lưu bằng chứng
- Lý do (tiêu chí chất lượng cuối): Bằng chứng phải thuộc vòng một phiên thật. Máy chủ chưa được cách ly nên vẫn giữ AUD-HAR-014 mở.
- Đường lùi: Dừng dùng worktree thử, giữ cổng và cấu hình máy chủ.


### D-249 · 2027-01-01T15:17:27+00:00 · Duyệt T-769 cho BASE-DATA-005, QA-UNIT-004 và XC-UNITS-005?

- Phương án: (1) Dùng bigint cho doanh thu từ CSV đến Drizzle, giữ nguyên hợp đồng VND nguyên và từ chối phần lẻ · (2) Dùng number kèm kiểm tra khoảng an toàn
- Chọn: Dùng bigint cho doanh thu từ CSV đến Drizzle, giữ nguyên hợp đồng VND nguyên và từ chối phần lẻ
- Lý do (tiêu chí chất lượng cuối): F-009 không có phép làm tròn hay thanh toán. bigint loại bỏ chuyển đổi qua số thực, không cần đổi DDL và không đưa bigint ra JSON.
- Đường lùi: Revert thay đổi ánh xạ TypeScript và bộ phân tích, giữ schema DB.

### D-256 · 2027-01-01T15:44:40+00:00 · Duyệt T-776 gửi lại CSV sau mất phản hồi?

- Phương án: (1) Giữ loại, yêu cầu chọn lại tệp và dùng khóa nội dung F-009 · (2) Lưu tệp vào bộ nhớ trình duyệt để tự gửi lại
- Chọn: Giữ loại, yêu cầu chọn lại tệp và dùng khóa nội dung F-009
- Lý do (tiêu chí chất lượng cuối): F-009/AC-02 đã trả cùng mã lô. Chọn lại tệp không cần giữ dữ liệu bán lẻ trên thiết bị hay tự động gửi.
- Đường lùi: Hoàn nguyên thay đổi form và test, không đổi lô nhập.

### D-265 · 2027-01-02T11:47:56+00:00 · Sửa tràn chiều ngang trang nhập CSV ở T-776 trong phạm vi nào?

- Phương án: (1) Cho phép ngắt dòng khi hiển thị mẫu và lỗi CSV, giới hạn hai ô theo chiều rộng biểu mẫu · (2) Thay bố cục dùng chung của mọi trang workspace
- Chọn: Cho phép ngắt dòng khi hiển thị mẫu và lỗi CSV, giới hạn hai ô theo chiều rộng biểu mẫu
- Lý do (tiêu chí chất lượng cuối): Ở 320 px và cỡ chữ gốc 200%, chiều rộng vượt 526 px. Chỉ thu hẹp hai ô vẫn vượt 390 px do các dòng mẫu. Thử trực tiếp trên Chromium xác nhận có thể sửa tại trang nhập và giữ nguyên văn bản khi chép.
- Đường lùi: Hoàn tác các lớp bố cục riêng của trang nhập, không thay đổi dữ liệu CSV.

### D-267 · 2027-01-02T12:58:40+00:00 · T-776 xử lý phản hồi nhập CSV bị cắt thế nào?

- Phương án: (1) Biểu mẫu yêu cầu riêng biên nhận, POST thông thường vẫn làm mới trang · (2) Luôn trả cây trang sau khi nhập
- Chọn: Biểu mẫu yêu cầu riêng biên nhận, POST thông thường vẫn làm mới trang
- Lý do (tiêu chí chất lượng cuối): Ở 6dcda9f2, Chromium chỉ nhận 50% phản hồi thì mất biểu mẫu. Trang nhập không hiển thị danh sách lô. Chỉ cần kết quả và hướng dẫn chọn lại tệp.
- Đường lùi: Bỏ cờ yêu cầu biên nhận và trả về cách làm mới trang trước đó.
### D-250 · 2027-01-01T15:20:02+00:00 · Duyệt T-770 cảnh báo SLO và sửa đầu ra Prometheus?

- Phương án: (1) Dùng nhãn method, route, status khớp SLO, thử rule bằng promtool trên chuỗi giả · (2) Giữ nhãn có dấu chấm và chỉ viết tài liệu
- Chọn: Dùng nhãn method, route, status khớp SLO, thử rule bằng promtool trên chuỗi giả
- Lý do (tiêu chí chất lượng cuối): promtool 2.53.5 từ chối dấu chấm trong văn bản 0.0.4. Cần loại 4xx và probe, kiểm cửa sổ nhanh, chậm và ticket trước khi nối hệ thống trực.
- Đường lùi: Gỡ rule khỏi cấu hình nạp, hoàn tác thay đổi metric nếu cần.

### D-251 · 2027-01-01T15:23:00+00:00 · Duyệt T-771 ghi nợ từng điều kiện chưa thể nghiệm thu?

- Phương án: (1) Gắn lý do và điều kiện tháo chặn theo từng ID, giữ nguyên MUST · (2) Chỉ đếm số mục còn lại
- Chọn: Gắn lý do và điều kiện tháo chặn theo từng ID, giữ nguyên MUST
- Lý do (tiêu chí chất lượng cuối): Người dùng yêu cầu tiếp tục phần độc lập khi bị chặn. Thiếu chứng cứ không phải miễn trừ.
- Đường lùi: Đối chiếu lại từng dòng với BLUEPRINT và cập nhật khi có bằng chứng.

### D-252 · 2027-01-01T15:25:32+00:00 · Duyệt T-772 bắt buộc TLS giữa app và PostgreSQL trong Compose?

- Phương án: (1) Tạo chứng chỉ cho db trong dịch vụ một lần ngắt mạng, tách volume khóa và CA, chỉ cho TCP hostssl SCRAM · (2) Chỉ nêu yêu cầu trong tài liệu và chờ PKI bên ngoài
- Chọn: Tạo chứng chỉ cho db trong dịch vụ một lần ngắt mạng, tách volume khóa và CA, chỉ cho TCP hostssl SCRAM
- Lý do (tiêu chí chất lượng cuối): Compose tự host chưa có kho chứng chỉ. Dùng OpenSSL có sẵn trong image đã ghim, bắt buộc verify-full và kiểm tra lại bằng client thật trên DB tạm.
- Đường lùi: Khôi phục bộ chứng chỉ trước và bản Compose tương thích, giữ nguyên dbdata, không hạ xác minh TLS.

### D-253 · 2027-01-01T15:28:49+00:00 · Duyệt T-773 gửi lại yêu cầu tạo cửa hàng sau mất phản hồi?

- Phương án: (1) Suy ID cửa hàng từ khóa yêu cầu, người gửi và workspace, đối chiếu lại quyền và dữ liệu chuẩn hóa dưới khóa ghi · (2) Coi mọi mã trùng là thành công
- Chọn: Suy ID cửa hàng từ khóa yêu cầu, người gửi và workspace, đối chiếu lại quyền và dữ liệu chuẩn hóa dưới khóa ghi
- Lý do (tiêu chí chất lượng cuối): Mã đã dùng cho ý định khác vẫn phải bị từ chối theo F-007/AC-17. Không có thao tác xóa cửa hàng riêng. Khóa workspace tuần tự hóa với thay đổi quyền.
- Đường lùi: Revert form và dịch vụ, giữ nguyên ID và ràng buộc duy nhất.

### D-266 · 2027-01-02T12:54:56+00:00 · T-773 giữ khóa khi phản hồi tạo cửa hàng bị cắt giữa luồng thế nào?

- Phương án: (1) Trả riêng biên nhận có khóa, làm mới danh sách sau xác nhận · (2) Gộp dữ liệu trang vào phản hồi tạo cửa hàng
- Chọn: Trả riêng biên nhận có khóa, làm mới danh sách sau xác nhận
- Lý do (tiêu chí chất lượng cuối): Chromium trên e3a14e21 hiện trang lỗi khi chỉ nhận 50% hoặc 90% phản hồi, làm mất cả hai ô và khóa sau khi ghi. Tách lần đọc khỏi lần ghi theo D-231.
- Đường lùi: Hoàn tác thay đổi action và form, giữ khóa và đối chiếu phía dịch vụ.

### D-254 · 2027-01-01T15:37:11+00:00 · Duyệt T-774 kiểm ngân sách trước khi gửi?

- Phương án: (1) Cộng byte sau che dữ liệu vào mức đã dùng trong giao dịch, chấp nhận đúng trần · (2) Giữ cách chặn từ lượt tiếp theo
- Chọn: Cộng byte sau che dữ liệu vào mức đã dùng trong giao dịch, chấp nhận đúng trần
- Lý do (tiêu chí chất lượng cuối): tests/ai/budget.test.ts cho phép 151 byte khi trần là 100. Biết chính xác số byte trước khi gửi. Phần hạn mức tiền và token vẫn mở.
- Đường lùi: Hoàn nguyên kiểm tra trong gateway và test tương ứng, không đổi dữ liệu.

### D-264 · 2027-01-02T11:06:07+00:00 · T-774 xử lý trần số lượt hoặc byte bằng 0 và cấu hình sai thế nào?

- Phương án: (1) Chặn trước lượt đầu, ghi blocked và không gọi mô hình khi có trần không phải số nguyên dương an toàn · (2) Giữ phép chia trực tiếp và chỉ kiểm phần byte còn lại
- Chọn: Chặn trước lượt đầu, ghi blocked và không gọi mô hình khi có trần không phải số nguyên dương an toàn
- Lý do (tiêu chí chất lượng cuối): Năm ca tái hiện cho thấy trần lượt 0, số âm, số lẻ hoặc NaN vẫn cho gọi. Phép chia 0/0 làm mất cả điều kiện chặn khác trong Math.max. Giữ nguyên chính sách khi trần hợp lệ.
- Đường lùi: Hoàn nguyên kiểm tra trần trong gateway và các ca cấu hình tương ứng. Không thay schema.

### D-255 · 2027-01-01T15:41:50+00:00 · Duyệt T-775 kiểm rủi ro phụ thuộc?

- Phương án: (1) Đối chiếu lockfile tự động và ghi nguồn EOL từng sản phẩm · (2) Chỉ sửa bảng tĩnh
- Chọn: Đối chiếu lockfile tự động và ghi nguồn EOL từng sản phẩm
- Lý do (tiêu chí chất lượng cuối): Ba phiên bản đã lệch, ngày hỗ trợ máy chủ khác với thư viện kết nối. Giữ mở các điều khoản chưa xác minh.
- Đường lùi: Hoàn nguyên tài liệu và phép đối chiếu.

### D-258 · 2027-01-02T03:18:39+00:00 · T-778 ngăn gửi quyết định khi chưa gắn khoá thế nào?

- Phương án: (1) Chờ hydration trước khi bật nút ghi · (2) Buộc mọi yêu cầu cũ có khoá ngay tại server
- Chọn: Chờ hydration trước khi bật nút ghi
- Lý do (tiêu chí chất lượng cuối): HTML ban đầu cho phép ghi thiếu khoá. Chờ trình xử lý để nhận biên nhận và giữ tương thích cho các yêu cầu cũ.
- Đường lùi: Hoàn nguyên nút và kiểm thử, giữ nguyên giao thức lưu.
