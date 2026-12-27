# Chiều sâu quy trình từ nhu cầu đến ngừng dịch vụ

Ngày khảo sát 26/12/2026 · X-Templates 3.51.0 · mốc `515ee9f1` · [PLAN chung, D-981](../docs/autopilot/PLAN-lean-quality-2026-12-26.md). Câu hỏi là khi nhận một tính năng, đội có chọn đúng yêu cầu, phát hiện được kết quả sai và biết lùi khi tác động xấu hay không. Đối tượng gồm người làm khung, đội nhận blueprint, người sử dụng và người vận hành.

## 1. Đã đo gì

`python3 scripts/xt.py validate` exit 0, 241 tệp Markdown, 2.905 ID. Dùng bộ đọc và quy tắc chọn của khung theo phụ lục, 14 hồ sơ × (không ngành hoặc một trong 8 ngành) × 3 quy mô = 378 cấu hình. Tập MUST của S nằm trong M, M nằm trong L trên mẫu. Cả 2.905 ID có trong tài liệu được chọn ít nhất một lần trước lọc MAY, 1.550 ID thành MUST ít nhất một lần. Tính cả ID lịch sử trong tổng. Phép đo không bật feature, không thêm module, không thử nhiều ngành đồng thời. Không kết luận mọi tổ hợp có nghĩa nghiệp vụ.

| Hồ sơ | MUST S / M / L khi không ngành | Ca thử đặc thù đề xuất, ngoài bộ chung |
|---|---|---|
| static-site | 71 / 386 / 902 | Đổi slug, nháp không lọt vào đầu ra |
| web-app | 70 / 474 / 1157 | Trang bán hàng và tài khoản riêng cùng host |
| api-service | 74 / 404 / 965 | Khách cũ gọi sau nâng, yêu cầu lặp |
| mobile-app | 71 / 406 / 948 | Offline rồi kết nối lại, locale trang kho khác ứng dụng |
| desktop-app | 70 / 405 / 947 | Bản nâng lỗi giữ được dữ liệu và bản chạy trước |
| cli-tool | 70 / 273 / 579 | Đầu vào sai trả mã lỗi, giữ stdout cho máy |
| library-sdk | 72 / 273 / 579 | Chạy consumer cũ với bản mới |
| data-ml | 74 / 451 / 1092 | Backfill hai lần, dữ liệu đến muộn, lệch phân phối |
| ai-agent | 75 / 452 / 1093 | Nguồn thiếu, từ chối tác dụng ngoài quyền |
| agentic-system | 77 / 454 / 1095 | Khởi động lại giữa bàn giao, tác dụng đúng một lần |
| game | 78 / 363 / 817 | Khôi phục phiên, tránh cấp đôi vật phẩm |
| blockchain | 77 / 406 / 968 | Mạng thử cục bộ, giao dịch thất bại không ghi có |
| embedded-iot | 77 / 327 / 728 | Mô phỏng mất điện giữa cập nhật, phục hồi firmware |
| monorepo | 72 / 474 / 1157 | Thay gói chung chạy đúng tập phụ thuộc |

Đối chiếu lệnh công khai `python3 scripts/xt.py compose --profile <slug> --scale M` với static-site, web-app và cli-tool, lần lượt 386, 474, 273 hàng bắt buộc. Trên static-site có PRF-STATIC-004. Trên web-app M, FE-RENDER-010/019 là MUST@L ở nguồn, chưa vào tập bắt buộc. Đây là lý do thử phân loại **theo bề mặt công khai trong cùng sản phẩm**. CLI nội bộ là đối chứng không cần SEO. Số ID không cho biết đã chạy bao nhiêu phép kiểm.

## 2. Đối chiếu từng nhóm với việc còn phải chứng minh

Cột đếm là số ID từ bộ đọc, chưa trừ mục ngừng dùng. Cột cuối là đề xuất thử và nơi xử lý, chưa phải lỗi đã tái hiện. Tên thư mục dẫn đến nguồn. Những quy trình không có checklist vẫn thuộc phạm vi đọc, riêng 06 có 36 tệp nhưng chỉ 8 tệp mang ID.

| Nhà hiện tại | ID | Nền sẵn có và phép thử tiếp theo |
|---|---:|---|
| [00 phương pháp](../framework/00-method/README.md) | 0 | G0–G8 và hợp đồng bằng chứng. T-5887 thử thiếu chứng cứ, sai SHA và miễn hết hạn |
| [01 nền](../framework/01-baseline/README.md) | 152 | Cấu hình, log, phụ thuộc, tài liệu. T-5890 khởi động sạch, thiếu cấu hình phải dừng an toàn |
| [02 hồ sơ](../framework/02-profiles/README.md) | 292 | T-5888 chạy bảng trên, đối chiếu lựa chọn chính và backlog |
| [03 ngành](../framework/03-industries/README.md) | 180 | T-5888 thử các ngoại lệ ngành bên dưới |
| [04 chuẩn](../framework/04-standards/README.md) | 83 | T-5889 ghim phiên bản, nguồn, pháp vực và xử lý chuẩn thay thế |
| [05 kiến trúc](../framework/05-architecture/README.md) | 93 | Quyết định, biên, tích hợp. T-5890 mô phỏng mất phụ thuộc, kiểm lùi quyết định |
| [06 thiết kế](../framework/06-design-ux/README.md) | 159 | Có nghiên cứu, thương hiệu, marketing, đo, thí nghiệm và ảnh kho. T-5894/5899 kiểm lời hứa qua tác vụ thực |
| [07 giao diện](../framework/07-frontend/README.md) | 151 | T-5894/5895 thử form lỗi, cache cũ, HTML đầu, công khai và riêng tư |
| [08 máy chủ](../framework/08-backend/README.md) | 173 | T-5891/5892 nối quyền, hàng đợi, hợp đồng và webhook đến kết quả cuối |
| [09 dữ liệu](../framework/09-database/README.md) | 140 | T-5892 kiểm cạnh tranh, di trú có dữ liệu, khôi phục và đối soát |
| [10 luồng giao](../framework/10-workflow/README.md) | 164 | T-5890/5893 truy vết spec → bản dựng → phát hành → bàn giao |
| [11 điều phối](../framework/11-autonomous-loop/README.md) | 184 | T-5902 kiểm giới hạn hành động, lặp, chi phí và phục hồi, dùng nợ DE-I01…14 |
| [12 bảo mật](../framework/12-security/README.md) | 184 | T-5891 từ đe doạ đến thử sai vai trò, thu hồi và kiểm log |
| [13 AI](../framework/13-ai-engineering/README.md) | 197 | T-5902 đánh giá dữ liệu, truy xuất, trích nguồn, công cụ và dừng |
| [14 kiểm thử](../framework/14-testing-quality/README.md) | 168 | T-5893 chứng minh test phát hiện sai lệch có chủ đích, đo tải và phục hồi |
| [15 vận hành](../framework/15-operations/README.md) | 164 | T-5893/5901 nối SLO, phát hành, sự cố, hỗ trợ, bảo trì và nghỉ dịch vụ |
| [16 tuân thủ](../framework/16-compliance-privacy/README.md) | 150 | T-5889 kiểm từ chối, rút quyền, lưu giữ, bản quyền và nghĩa vụ ngành |
| [17 sản phẩm](../framework/17-product-project/README.md) | 126 | T-5890/5899/5900 từ giả định đến đo kích hoạt, giữ chân và doanh thu |
| [18 xuyên suốt](../framework/18-cross-cutting/README.md) | 145 | T-5896/5897/5901 thử locale, tiền, thời gian, chi phí tài nguyên, DX và tài liệu công khai |

**Lát ngành cho T-5888.** Với dữ liệu tổng hợp, mỗi cặp có đường thành công và một biến thể phải bị phát hiện. Web-app × ecommerce giữ đúng đơn khi hết hàng, × saas-multitenant đổi tổ chức mất quyền cũ, × education ẩn hồ sơ người học khác, × government nộp hồ sơ được bằng bàn phím. API × fintech đối soát thông báo trùng, × healthcare chặn truy cập ngoài phạm vi, × logistics nhận mốc vận chuyển đảo thứ tự. Static-site × media-content sửa bài và rút bản quyền ảnh. Thử thêm web-app M với từng fact auth, jwt, oauth, reset, payment, pii và tổ hợp payment + pii, đối chiếu danh sách thăng mức, thử ghép lại không mất ghi chú. Không dùng bộ giả để ký đủ điều kiện ngành.

## 3. Nguồn đối chiếu và tác động lên thiết kế phép thử

Đã đọc nguồn chính chủ ngày **26/12/2026**. Dưới đây là diễn giải áp dụng cho PLAN. Hướng dẫn của nhà cung cấp có phạm vi riêng, cần đọc lại ở G2 khi đổi nền tảng, chính sách hoặc thị trường.

| Bằng chứng ngoài khung | Cách dùng trong đợt này |
|---|---|
| [GDS discovery](https://www.gov.uk/service-manual/agile-delivery/how-the-discovery-phase-works), [nghiên cứu người dùng](https://www.gov.uk/service-manual/user-research/how-user-research-improves-service-design) | Kiểm nhu cầu theo hành trình, kể cả kênh ngoài phần mềm. Cho phép dừng giả thuyết trước khi dựng |
| [GDS đo dịch vụ](https://www.gov.uk/service-manual/measuring-success/how-to-set-performance-metrics-for-your-service), [thử nghiệm](https://docs.data-community.publishing.service.gov.uk/analysis/abmv/) | Ghim mốc, phân khúc, giả thuyết, đơn vị ngẫu nhiên, hiệu ứng cần phát hiện, mẫu và điều kiện dừng trước khi xem kết quả |
| [GDS hỗ trợ](https://www.gov.uk/service-manual/helping-people-to-use-your-service/designing-assisted-digital), [ngừng dịch vụ](https://www.gov.uk/service-manual/agile-delivery/retiring-your-service) | Theo dõi nhu cầu còn lại, kênh thay thế, thời hạn chuyển API và dữ liệu. Đây là kinh nghiệm dịch vụ công Anh |
| [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/), [ICO về ngoại lệ thống kê](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/what-are-the-exceptions/) | Thử người dùng ngoài kiểm máy. Ví dụ Anh cho thấy ngoại lệ thống kê phụ thuộc điều kiện. Không suy rộng sang nước khác hoặc tự nới PM-METRIC-004 |
| [SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final), [ASVS 5.0.0](https://asvs.owasp.org/) | Đặt kiểm tra an toàn vào từng giai đoạn, gắn phiên bản khi ánh xạ yêu cầu web. Không áp ASVS nguyên bộ lên mọi hồ sơ |
| [OpenAPI 3.2](https://spec.openapis.org/oas/v3.2), [sự kiện thuê bao](https://docs.stripe.com/billing/subscriptions/webhooks) | Đối chiếu hợp đồng với hành vi và thay đổi quyền sau sự kiện bất đồng bộ. Dùng bộ giả, trạng thái cụ thể phụ thuộc cổng thanh toán |
| [DORA](https://dora.dev/guides/dora-metrics/), [SRE về SLO](https://sre.google/static/pdf/SloAdoptionAndUsageInSre.pdf), [NIST về phục hồi](https://csrc.nist.gov/Topics/Security-and-Privacy/security-programs-and-operations/contingency-planning) | Đo cùng dịch vụ và luồng, diễn tập khôi phục cả dữ liệu lẫn khả năng làm việc. Tránh xếp hạng đội khác bối cảnh |
| [NIST AI RMF Core](https://airc.nist.gov/airmf-resources/airmf/5-sec-core/) | Phân trách nhiệm, xác định bối cảnh, đo và quản lý rủi ro theo trường hợp. Khung tự nguyện, không phải chứng nhận |

## 4. Tìm kiếm, phân phối và tăng trưởng

[Site mẫu](../framework/templates/packs/site-cms-ts/starter/test/build.test.ts) đã có test metadata, JSON-LD, sitemap, robots và nháp. [Rendering](../framework/07-frontend/rendering-and-routing.md) có FE-RENDER-010/016/019…021. [Đa ngôn ngữ](../framework/18-cross-cutting/i18n-and-l10n.md) có XC-I18N-014. [Tài liệu agent](../framework/18-cross-cutting/docs-for-ai-agents.md) có XC-DOCAI-010 về llms.txt. Đã đọc test, chưa chạy bộ dựng site trong nghiên cứu này. Tìm từ khoá AEO/GEO trong framework chưa xác định được quy trình riêng. Đích là đo từng kênh từ một nguồn nội dung đã kiểm chứng.

| Phạm vi, nguồn đọc 26/12/2026 | Việc cần thử và bằng chứng để giữ |
|---|---|
| SEO kỹ thuật, on-page và quyền truy cập · [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html) | T-5895 lập bảng URL → status, quyền, canonical, robots, sitemap, tiêu đề, liên kết, JSON-LD và HTML thực. So trước/sau đổi slug. Trang riêng cần kiểm quyền trực tiếp, kể cả khi bot bỏ qua robots |
| Content, semantic, off-page · [Google về spam](https://developers.google.com/search/docs/essentials/spam-policies) | T-5896 một nhu cầu → trang gốc, thực thể, nguồn, người sửa, ngày rà, liên kết nội bộ và lượt giới thiệu hợp lệ. Phát hiện tuyên bố không nguồn, trang tạo hàng loạt vô ích và mua liên kết thao túng |
| AEO và GEO · [Google AI Search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide), [crawler](https://developers.openai.com/api/docs/bots) | T-5896 AEO thử người đọc tìm đúng câu trả lời và điều kiện ngoại lệ. GEO đối chiếu câu được dẫn với nguồn gốc, ngày và URL. Google không đòi llms.txt hay schema AI riêng. Quản lý OAI-SearchBot và GPTBot độc lập theo chính sách chủ nội dung |
| Search Analytics và AI Visibility · [Bing AI Performance](https://blogs.bing.com/webmaster/2026/2/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview/), [Google](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) | T-5896 lưu kỳ, trang, thị trường, truy vấn nếu có và phạm vi báo cáo. Tách hiển thị, nhấp, lần dẫn, truy cập và hoàn tất. Truy vấn mẫu của Bing không đủ tính thị phần hoặc thứ hạng |
| Local và international · [Business Profile](https://support.google.com/business/answer/7091), [Google hreflang](https://developers.google.com/search/docs/specialty/international/localized-versions) | T-5897 so tên, địa chỉ, giờ mở cửa với nguồn được phép, không tạo địa điểm giả. Kiểm URL tự tham chiếu, hai chiều và locale thiếu. Vị trí người tìm có thể ảnh hưởng kết quả |
| Thương mại, ảnh, video · [ecommerce](https://developers.google.com/search/docs/specialty/ecommerce), [ảnh](https://developers.google.com/search/docs/appearance/google-images), [video](https://developers.google.com/search/docs/appearance/video) | T-5897 đối chiếu giá, tồn, biến thể, trang lọc, ảnh, văn bản thay thế, thumbnail và trang xem. Sửa mẫu gốc rồi dựng lại, kiểm bản cũ không tồn tại trong cache |
| ASO và social · [Apple](https://developer.apple.com/app-store/product-page/), [Play](https://support.google.com/googleplay/android-developer/answer/12053285), [phạm vi báo cáo social](https://developers.google.com/search/docs/monitor-debug/analyze-social-video-content) | T-5898 kiểm ảnh, mô tả, locale, preview, liên kết sâu và đường dự phòng. Đo từng kho theo cài hoặc mở, tách lượt tìm trên Google khỏi lượt xem trong mạng xã hội |

**Ví dụ đo xuyên suốt.** Trang giá tiếng Việt đổi chính sách gia hạn. Lấy một phiên bản có ngày hiệu lực và một trang đối chứng chưa sửa. Cùng thị trường, thiết bị, kỳ quan sát và bộ câu hỏi đã chốt, kiểm câu “khi nào hết quyền nếu huỷ?” và biến thể thiếu ngày. Bản thiếu căn cứ phải ghi chưa đủ thông tin. Bản cũ bị dẫn thì lưu URL, thời điểm và sai lệch, sửa nguồn/canonical/cache rồi đo lại. Chỉ dùng báo cáo được phép hoặc mẫu giả có nhãn. Không tự gửi truy vấn hàng loạt.

- CTR = lượt nhấp / hiển thị cùng báo cáo. Với mẫu câu hỏi quan sát hợp lệ, báo số câu có dẫn đúng / số câu quan sát được, kèm số lần không có câu trả lời, sai nguồn và mất quan sát riêng. Không tạo tỷ lệ khi nền tảng chỉ cho tổng lần dẫn.
- Chuyển đổi = số người đủ điều kiện hoàn tất / số người đủ điều kiện vào luồng trong cùng cửa sổ. Giữ chân D7 = số quay lại ngày 7 / nhóm kích hoạt đã đủ 7 ngày. Khử trùng sự kiện, cố định múi giờ và tách hoàn tiền, khiếu nại, huỷ. Thiếu quyền, mẫu số 0 hoặc mất dữ liệu ghi chưa xác định.
- [PM-METRIC-001…016](../framework/17-product-project/metrics-and-analytics.md) đã có schema, funnel, quyền riêng tư, mốc và A/B. T-5899 thử dữ liệu giả đi từ lời hứa đến hoàn tất và quay lại, đối chiếu tổng nguồn. T-5900 nối [IND-ECOM-006/015/019](../framework/03-industries/ecommerce.md) với giá, quyền sử dụng và đối soát. Không liên kết danh tính giữa các nguồn khi thiếu căn cứ. Quan sát trước/sau chỉ cho tín hiệu, không chứng minh nguyên nhân.

## 5. Giới hạn và lựa chọn

Ưu tiên đúng và an toàn, sau đó khả năng lùi, sức bảo trì và trải nghiệm, cuối cùng chi phí. Áp thêm checklist chung dễ đếm nhưng tăng tải cả hồ sơ không liên quan. Tách thêm hệ thống quản lý tạo hai nguồn trạng thái. D-981 chọn mở rộng theo rủi ro ngay trong PLAN, dùng chứng cứ sẵn có trước khi thêm test. Đổi hướng khi phép thử bỏ sót tác hại chung cho mọi hồ sơ, khi ấy xét lại baseline theo quy ước và ADR.

Chưa chấm L3–L5 theo từng ID, chưa chạy audit ký pha, chưa đo người dùng, hiệu quả tìm kiếm, doanh thu hoặc tính phù hợp pháp luật từng dự án. Không chọn nhà cung cấp, thêm phụ thuộc, xác nhận giấy phép phần mềm hay cam kết vị trí, trích dẫn và tăng trưởng. Khi dùng tài sản, dữ liệu hoặc dịch vụ thật cần kiểm quyền sử dụng, điều khoản và điểm dừng tương ứng.

## Phụ lục tái lập

Tại mốc trên, chạy đoạn sau bằng `PYTHONPATH=scripts python3` từ gốc repo. Đọc hàm nội bộ để đo tập chọn, bỏ qua ghi tệp và dựng Markdown. Khi hàm thay đổi phải đối chiếu lại với CLI.

```python
from pathlib import Path
from collections import Counter
import xt, xt_blueprint as bp

docs, errors = xt.load_docs(Path("framework"))
assert not errors
profiles = [d.path.stem for d in docs if d.kind == "profile"]
industries = [d.path.stem for d in docs if d.kind == "industry"]
items = {i.id for d in docs for i in d.items}
seen, required = set(), set()
print(len(docs), len(items), len(profiles), len(industries))
for folder in sorted({d.rel.split("/")[0] for d in docs}):
    group = [d for d in docs if d.rel.split("/")[0] == folder]
    print(folder, len(group), sum(bool(d.items) for d in group), sum(len(d.items) for d in group))
for p in profiles:
    totals = []
    for industry in [None, *industries]:
        prof, inds = bp.find_by_slug(docs, "profile", p), []
        if industry:
            inds.append(bp.find_by_slug(docs, "industry", industry))
        order = bp._compose_order(xt, docs, p, prof, inds, [])
        prev = set()
        for scale in "SML":
            levels = {i.id: xt.effective_level(i, scale, d.kind, False) for d in order for i in d.items}
            must = {k for k, v in levels.items() if v == "MUST"}
            assert prev <= must
            prev = must
            seen.update(levels)
            required.update(must)
            if not industry:
                totals.append(len(must))
    print(p, *totals)
print(len(seen), len(required), Counter(d.rel for d in docs for i in d.items if i.id not in seen))
```
