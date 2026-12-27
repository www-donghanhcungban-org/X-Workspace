import { getAuth } from "../../../../server/auth.ts";
import { logFailure } from "../../../../server/inbox.ts";

async function handle(request: Request): Promise<Response> {
  try {
    return await (await getAuth()).handler(request);
  } catch (error) {
    // Lỗi của cơ sở dữ liệu kèm cả dòng dữ liệu, trong đó có email và chuỗi băm mật khẩu.
    logFailure("auth_failed", error);
    return Response.json({ code: "INTERNAL_SERVER_ERROR" }, { status: 500 });
  }
}

export { handle as GET, handle as POST };
