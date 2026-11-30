# Hàng chết (DLQ) pg-boss — xem và redrive (BE-JOB-004)

Mỗi hàng đợi `<tên>` có hàng chết `<tên>.dlq` (`src/jobs/policy.ts` `dlqName`), retention 30 ngày — dài hơn hàng gốc (~14 ngày mặc định pg-boss). Job vào DLQ khi: hết số lần thử (`JOB_RETRY`) hoặc lỗi vĩnh viễn (dữ liệu job sai, 4xx nghiệp vụ — không retry).

## Xem job trong DLQ

```bash
psql "$DATABASE_URL" -c "select id, name, data, output, retrycount, createdon from pgboss.job where name = '<tên>.dlq' order by createdon desc limit 50;"
```

`data` là payload gốc; `output` là lỗi cuối cùng ném ra.

## Cảnh báo khi DLQ > 0

Không có alerting thật nối sẵn (OPS-OBS-001/OPS-SLO-004 — cần OTel Collector/Grafana thật, đã `loop defer`, AGENTS.md §6). Tạm thời: truy vấn đếm theo lịch (cron/dashboard thủ công) cho tới khi có hạ tầng alerting:

```bash
psql "$DATABASE_URL" -c "select name, count(*) from pgboss.job where name like '%.dlq' group by name having count(*) > 0;"
```

## Redrive (gửi lại job từ DLQ vào hàng gốc)

1. Xác nhận nguyên nhân đã sửa (deploy bản vá, hoặc dữ liệu phụ thuộc đã có) — redrive một job còn lỗi gốc chỉ tạo thêm một bản ghi DLQ mới.
2. Lấy lại payload gốc từ cột `data`, gửi lại vào hàng gốc (không gửi thẳng vào `.dlq`):

```bash
psql "$DATABASE_URL" -c "
insert into pgboss.job (name, data, retrylimit, retrydelay)
select regexp_replace(name, '\\.dlq$', ''), data, 3, 30
from pgboss.job where name = '<tên>.dlq' and id = '<id>';
"
```

3. Xoá bản ghi DLQ đã redrive (tránh redrive lặp):

```bash
psql "$DATABASE_URL" -c "delete from pgboss.job where name = '<tên>.dlq' and id = '<id>';"
```

4. Theo dõi hàng gốc tới khi job chạy xong hoặc vào lại DLQ (nguyên nhân chưa sửa hết).
