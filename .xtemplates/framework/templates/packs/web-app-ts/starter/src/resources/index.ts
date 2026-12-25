import { customers } from "./customers.ts";
import type { Resource } from "./define.ts";

/** Thêm một tài nguyên: viết tệp khai báo, thêm vào đây, rồi `pnpm db:new <tên>` để sinh câu SQL tạo bảng. */
export const resources: readonly Resource[] = [customers];

export const findResource = (name: string): Resource | undefined => resources.find((item) => item.name === name);
