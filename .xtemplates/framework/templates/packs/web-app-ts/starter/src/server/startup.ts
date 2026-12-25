import "server-only";
import { getAuth } from "./auth.ts";

export async function refuseUnsafeStart(): Promise<void> {
  try {
    await getAuth();
  } catch (error) {
    console.error(JSON.stringify({ event: "startup_refused", message: error instanceof Error ? error.message : "unknown" }));
    process.exit(1);
  }
}
