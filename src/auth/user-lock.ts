import { eq } from "drizzle-orm";

import { user } from "../db/schema";
import type { Db } from "../db/types";
import { ForbiddenError } from "./errors";

/** Giữ người dùng tồn tại cho tới khi giao dịch thêm membership kết thúc. */
export async function lockUser(db: Db, userId: string): Promise<void> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, userId))
    .for("update");
  if (!row) throw new ForbiddenError();
}
