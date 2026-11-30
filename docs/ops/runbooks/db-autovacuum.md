# Autovacuum và tuổi XID (DB-PERF-008)

Ảnh `postgres:16` (`docker-compose.yml`) có `autovacuum = on` theo mặc định của Postgres — không tắt ở đâu trong cấu hình của dự án. Phần dưới chỉnh việc riêng cho bảng ghi nhiều (`messages`, `inbox_items`, `action_ledger`, `audit_events`) và cách phát hiện sớm tình trạng sắp cạn ID giao dịch (XID wraparound) khi chưa có alerting thật (OPS-OBS-001/OPS-SLO-004, đã `loop defer`).

## Xác nhận autovacuum đang bật

```bash
psql "$DATABASE_URL" -c "show autovacuum;"
psql "$DATABASE_URL" -c "select relname, last_autovacuum, last_autoanalyze, n_dead_tup from pg_stat_user_tables order by n_dead_tup desc limit 10;"
```

`n_dead_tup` cao kèm `last_autovacuum` cũ (hoặc null) trên bảng ghi nhiều — kiểm `autovacuum_vacuum_scale_factor` của bảng đó (mặc định 0.2 nghĩa là chờ tới 20% bảng chết mới vacuum, quá thưa với bảng hàng triệu dòng).

## Chỉnh riêng cho bảng ghi nhiều

Migration `drizzle/0025_autovacuum_tuning.sql` (xem cạnh file này) hạ ngưỡng cho `messages`, `inbox_items`, `action_ledger`, `audit_events` xuống 2% + ngưỡng tuyệt đối 1000 dòng chết, để vacuum chạy thường xuyên hơn trên bảng lớn thay vì chờ tỉ lệ phần trăm của cả bảng:

```sql
ALTER TABLE "messages" SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_threshold = 1000);
```

## Cảnh báo tuổi XID (wraparound)

Postgres cưỡng bức dừng ghi khi tuổi XID của database chạm giới hạn an toàn (~2 tỷ giao dịch, autovacuum freeze thường tự xử lý trước đó rất xa). Theo dõi thủ công tới khi có alerting thật:

```bash
psql "$DATABASE_URL" -c "select datname, age(datfrozenxid) as xid_age from pg_database order by xid_age desc;"
```

Ngưỡng: `xid_age` > 150 000 000 → cảnh báo (kiểm `autovacuum_freeze_max_age`, mặc định 200 000 000, đã gần); > 1 500 000 000 → khẩn cấp, chạy `VACUUM FREEZE` tay ngay:

```bash
psql "$DATABASE_URL" -c "VACUUM (FREEZE, VERBOSE, ANALYZE) messages;"
```

Việc nối truy vấn này vào alerting thật (Grafana/OTel) thuộc OPS-SLO-006, cần hạ tầng alerting thật — `loop defer`, AGENTS.md §6.
