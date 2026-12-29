# Kiểm tra TypeScript 7 và công cụ đọc cây cú pháp

- [x] `T-695` Giữ tsc 7 cho kiểm kiểu và API tương thích cho Next.js, ESLint và bốn bộ kiểm JSX. Đối chiếu tsc, lint, build và các ca kiểm thử sau khi cài sạch. Không hạ ngưỡng. (nguồn: PR #265; files: package.json, package-lock.json, docs/autopilot/DECISIONS.md) — Gate: `npm run type-check && npm run lint && npx vitest run tests/config/design-system.test.ts tests/config/test-strategy.test.ts tests/config/form-action-binding.test.ts tests/config/form-aria-fence.test.ts`
