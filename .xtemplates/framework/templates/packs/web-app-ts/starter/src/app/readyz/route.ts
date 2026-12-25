import { sql } from "kysely";
import { getDb } from "../../server/db.ts";

export const dynamic = "force-dynamic";

/** Sẵn sàng nhận khách: nối được cơ sở dữ liệu bằng tài khoản an toàn. */
export async function GET(): Promise<Response> {
  try {
    await sql`SELECT 1`.execute(await getDb());
    return Response.json({ status: "ready" });
  } catch (error) {
    console.error(JSON.stringify({ event: "not_ready", message: error instanceof Error ? error.message : "unknown" }));
    return Response.json({ status: "not_ready" }, { status: 503 });
  }
}
