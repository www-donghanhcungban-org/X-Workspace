---
status: accepted
implementation-status: implemented
date: 2026-12-29
decision-makers: phiên chính (D-203)
consulted: ADR-0001, PR #22, PR #265
informed: chủ dự án
---

# ADR-0018: Phiên bản công cụ kiểm thử và kiểm kiểu

## Bối cảnh

[ADR-0001](0001-stack.md) ghi lại lựa chọn ban đầu, gồm việc hoãn nâng Vitest và TypeScript đến khi có PR riêng. PR #22 đã nâng Vitest. Khi chuyển sang TypeScript 7, bốn bộ kiểm tra cú pháp vẫn dùng API JavaScript cũ. [D-203](../autopilot/DECISIONS.md) ghi kết quả kiểm tại PR #265.

## Các phương án đã cân nhắc

1. Dùng một phiên bản TypeScript 5 cho cả trình biên dịch và công cụ đọc mã nguồn.
2. Dùng TypeScript 7 để kiểm kiểu, giữ API TypeScript 6 cho các công cụ hiện tại.

## Quyết định

Chọn phương án 2 theo D-203. Quyết định này thay thế phần trì hoãn nâng phiên bản trong ADR-0001. Dự án dùng Vitest 5 và gọi trực tiếp `node_modules/@typescript/native/bin/tsc` khi chạy `npm run type-check`. Next.js, ESLint và các bộ kiểm JSX dùng gói `typescript` ánh xạ đến `@typescript/typescript6`. Phiên bản chính xác nằm trong `package-lock.json`.

## Hệ quả

Khi nâng cấp, chạy `npm ci`, `npm run type-check`, `npm run lint`, `npm test` và `npm run build`. Chỉ bỏ ánh xạ khi cả bốn bộ kiểm cú pháp và các bước trên cùng đạt. Nếu phải quay lui phần TypeScript, phục hồi cặp manifest và lockfile trước PR #265 trong một PR riêng rồi cài lại và chạy các bước kiểm.
