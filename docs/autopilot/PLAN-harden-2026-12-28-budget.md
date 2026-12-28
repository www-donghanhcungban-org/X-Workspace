# Giữ chỗ trước khi gọi mô hình

- [x] `T-684` Giữ chỗ nguyên tử trước khi gọi mô hình theo workspace, cửa sổ 24 giờ trượt theo hợp đồng hiện tại và mục đích. Không giữ khóa CSDL qua cuộc gọi mạng. Kiểm lượt cuối 499/500, hết cửa sổ, hai workspace, lỗi và hủy. Ghi rõ khi nào tính hoặc trả lượt (nguồn: audit:AUD-CODE-075; files: src/ai/gateway.ts, tests/ai/) — Gate: `test -n "$TEST_DATABASE_URL" && npx vitest run tests/ai/budget.pg.test.ts -t AUD-CODE-075`
