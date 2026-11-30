# SLA vá lỗ hổng và hết hạn hỗ trợ runtime (OPS-MAINT-003/004)

Thời hạn vá tính từ lúc một công cụ dưới đây **báo đỏ lần đầu** (không phải lúc phát hiện công khai), vì đó là thời
điểm dự án biết. Mức độ theo CVSS/khuyến nghị của công cụ quét, không tự hạ mức để né hạn.

## Nguồn phát hiện (đã có trong CI)

| Công cụ / workflow                         | Phạm vi                                                          | Tần suất                                    |
| ------------------------------------------ | ---------------------------------------------------------------- | ------------------------------------------- |
| `dependency-review.yml`                    | Dependency npm mới thêm trong PR                                 | mỗi PR                                      |
| `npm audit` (gate/CI)                      | Dependency npm đã có trong lockfile                              | mỗi PR + lịch                               |
| `.github/workflows/image-scan.yml` (Trivy) | Image Docker production + OS nền (Debian gói hệ thống)           | mỗi PR đụng Dockerfile/lockfile + hằng tuần |
| `.github/workflows/runtime-eol.yml`        | Hết hỗ trợ bảo mật: Node, Next.js, Postgres, Debian (base image) | hằng tuần + khi đổi file ghim phiên bản     |

## SLA theo mức độ

| Mức độ                                                                  | Hạn vá (kể từ ngày báo đỏ)                                            | Ghi chú                                                                                |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| CRITICAL                                                                | 7 ngày                                                                | Có bản vá public chặn merge (gate đỏ) cho tới khi vá hoặc có override có lý do ghi lại |
| HIGH                                                                    | 30 ngày                                                               | Gate đỏ; override có lý do ghi lại nếu bản vá chưa phát hành                           |
| MEDIUM                                                                  | 90 ngày                                                               | Theo dõi qua `npm audit`/Dependabot, không chặn gate                                   |
| LOW                                                                     | Lượt bảo trì định kỳ kế tiếp (`/maintain`)                            | Không chặn gate                                                                        |
| EOL runtime (Node/Next.js/Postgres/Debian) sắp hết hỗ trợ trong 90 ngày | Nâng trước khi hết hạn 90 ngày (chính `runtime-eol.yml` đỏ ở mốc này) | Không đợi hết hạn thật mới nâng                                                        |

Không có bản vá công khai trong hạn: ghi lý do + biện pháp giảm thiểu tạm thời (ví dụ chặn ở WAF/feature flag)
vào `docs/ops/supply-chain.md` hoặc issue theo dõi, không âm thầm bỏ qua cảnh báo (`ignore-unfixed: true` của
Trivy đã loại trừ CVE chưa có bản vá khỏi việc chặn gate — SLA này áp cho phần còn lại, có bản vá nhưng chưa áp).

## Khi SLA quá hạn

1. Không tắt/giảm ngưỡng severity của công cụ quét để né đỏ (vi phạm "không nới cổng", AGENTS.md §4).
2. Nếu bản vá chưa phát hành khi hết hạn: ghi rõ trong PR/issue lý do + ngày kiểm tra lại, không tự ý đóng cảnh báo.
3. Nếu cần nâng major (breaking change) để vá: theo `/upgrade`, không trì hoãn chỉ vì tốn công sửa.

## Báo cáo SLA

Chưa có cảnh báo CRITICAL/HIGH thật nào quá hạn tại thời điểm viết tài liệu này (2026-11-30, nhánh
`fix/reconcile-framework-upgrade`) — bảng trên là khung áp dụng cho lần phát hiện kế tiếp, không phải báo cáo
hồi cứu (dự án chưa có lịch sử cảnh báo dài để báo cáo SLA thực tế).
