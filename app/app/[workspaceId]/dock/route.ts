import { getContainer, requireWorkspace } from "@/src/server/runtime";
import { loadEnv, processEnv } from "@/src/config/env";
import { dockSummary } from "@/src/dock/summary";
import { ForbiddenError } from "@/src/auth/errors";
import { FeatureDisabledError } from "@/src/modules/require-feature";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ workspaceId: string }> },
) {
  const { workspaceId } = await params;
  const { user } = await requireWorkspace(workspaceId);
  const cfg = loadEnv(processEnv());
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
  try {
    return Response.json(
      await dockSummary(getContainer().db, {
        workspaceId,
        actorId: user.id,
        ai: Boolean(cfg.AI_BASE_URL),
        hermesWorkspace:
          cfg.AGENT_TASKS_ENABLED === "true"
            ? cfg.HERMES_WORKSPACE_ID
            : undefined,
      }),
      { headers },
    );
  } catch (e) {
    if (e instanceof ForbiddenError || e instanceof FeatureDisabledError)
      return new Response(null, { status: 404, headers });
    throw e;
  }
}
