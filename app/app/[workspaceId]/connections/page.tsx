import { can } from "@/src/auth/permissions";
import { PLATFORMS } from "@/src/providers/types";
import type { SocialEgressMode } from "@/src/security/social-fetch";
import { getContainer, requireWorkspace } from "@/src/server/runtime";

import { loadEnv, processEnv } from "@/src/config/env";

import {
  addAccountAction,
  addConnectionAction,
  setWebhookSecretAction,
} from "./actions";
import { ClearWebhookSecretButton } from "./clear-webhook-secret-button";
import { AddAccountForm, AddConnectionForm, WebhookSecretForm } from "./forms";
import { RemoveAccountButton } from "./remove-account-button";
import { RemoveConnectionButton } from "./remove-connection-button";

export const metadata = { title: "Kết nối — X-Workspace" };

/** Đường ra mạng xã hội do người vận hành đặt ở máy chủ (F-011). */
const EGRESS_NOTE: Record<SocialEgressMode, string> = {
  proxy:
    "Proxy/VPN đang bật: mọi kết nối tới mạng xã hội đi qua proxy đã cấu hình. Proxy hỏng thì kết nối dừng, không đi thẳng.",
  blocked:
    "Mạng xã hội đang bị chặn: hệ thống chỉ cho đi qua proxy/VPN nhưng chưa cấu hình proxy. Nhờ người vận hành đặt SOCIAL_PROXY_URL, hoặc tắt bằng SOCIAL_PROXY_ENABLED=false.",
  direct:
    "Proxy/VPN đang tắt: máy chủ nối thẳng tới mạng xã hội bằng địa chỉ mạng của chính nó.",
};

export default async function ConnectionsPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { user, workspace } = await requireWorkspace(workspaceId);
  const { services, registry, socialEgress } = getContainer();
  const [connections, accounts] = await Promise.all([
    services.connections.list({ actorId: user.id, workspaceId }),
    services.accounts.list({ actorId: user.id, workspaceId }),
  ]);
  const canManage = can(workspace.role, "connections.manage");
  const providers = registry.list().map((p) => ({ id: p.id, label: p.label }));
  // URL công khai của app (BETTER_AUTH_URL), bỏ dấu `/` cuối để ghép đường dẫn không bị `//`.
  const publicUrl = loadEnv(processEnv()).BETTER_AUTH_URL.replace(/\/+$/, "");

  return (
    <main className="flex flex-col gap-8">
      <section aria-labelledby="conn-title">
        <h1 id="conn-title" className="text-xl font-semibold">
          Kết nối nguồn dữ liệu
        </h1>
        <p
          role="note"
          className={`mt-3 rounded border border-border p-3 text-sm ${socialEgress === "blocked" ? "text-danger" : "text-muted-foreground"}`}
        >
          {EGRESS_NOTE[socialEgress]}
        </p>
        {connections.length === 0 ? (
          <p className="mt-2 text-muted-foreground">
            Chưa có kết nối nào.
            {canManage
              ? " Thêm kết nối đầu tiên bên dưới."
              : " Nhờ quản trị viên thêm kết nối."}
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-6">
            {connections.map((c) => {
              const mine = accounts.filter((a) => a.connectionId === c.id);
              const provider = registry.get(c.provider);
              const platforms = PLATFORMS.filter(
                (p) =>
                  provider &&
                  Object.hasOwn(provider.support, p) &&
                  (provider.support[p]?.length ?? 0) > 0,
              );
              return (
                <li
                  key={c.id}
                  className="rounded border border-border p-4"
                  aria-label={`Kết nối ${c.label}`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="font-medium">
                      {c.label}{" "}
                      <span className="text-sm text-muted-foreground">
                        ({provider?.label ?? c.provider})
                      </span>
                    </h2>
                    {canManage && (
                      <RemoveConnectionButton
                        workspaceId={workspaceId}
                        connectionId={c.id}
                        label={c.label}
                      />
                    )}
                  </div>
                  {mine.length === 0 ? (
                    <p className="mt-2 text-muted-foreground">
                      Chưa có tài khoản nào.
                    </p>
                  ) : (
                    <ul className="mt-3 flex flex-col gap-2">
                      {mine.map((a) => (
                        <li
                          key={a.id}
                          className="flex items-center justify-between gap-4 rounded bg-muted px-3 py-2"
                        >
                          <span>
                            <span className="font-medium">{a.displayName}</span>{" "}
                            <span className="text-sm text-muted-foreground">
                              {a.platform} · {a.externalId}
                            </span>
                          </span>
                          {canManage && (
                            <RemoveAccountButton
                              workspaceId={workspaceId}
                              accountId={a.id}
                              displayName={a.displayName}
                            />
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {canManage && c.provider === "socialapi" && (
                    <details className="mt-4">
                      <summary className="cursor-pointer text-primary underline">
                        Nhận tin theo thời gian thực (webhook)
                        {c.webhookEnabled ? " — đã bật" : ""}
                      </summary>
                      <div className="mt-3 flex flex-col gap-3">
                        <p className="text-sm">
                          Trong SocialAPI, tạo webhook trỏ tới địa chỉ này rồi
                          dán secret vào ô bên dưới:
                        </p>
                        <code
                          className="block break-all rounded bg-muted px-3 py-2 text-sm"
                          aria-label={`Địa chỉ webhook của ${c.label}`}
                        >
                          {`${publicUrl}/api/webhooks/socialapi/${c.id}`}
                        </code>
                        <WebhookSecretForm
                          submitAction={setWebhookSecretAction.bind(
                            null,
                            workspaceId,
                            c.id,
                          )}
                        />
                        {c.webhookEnabled && (
                          <ClearWebhookSecretButton
                            workspaceId={workspaceId}
                            connectionId={c.id}
                            label={c.label}
                          />
                        )}
                      </div>
                    </details>
                  )}
                  {canManage && platforms.length > 0 && (
                    <details className="mt-4">
                      <summary className="cursor-pointer text-primary underline">
                        Thêm tài khoản vào kết nối này
                      </summary>
                      <div className="mt-3">
                        <AddAccountForm
                          submitAction={addAccountAction.bind(
                            null,
                            workspaceId,
                            c.id,
                          )}
                          platforms={platforms}
                        />
                      </div>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {canManage && (
        <section aria-labelledby="conn-new">
          <h2 id="conn-new" className="text-lg font-medium">
            Thêm kết nối
          </h2>
          <div className="mt-3">
            <AddConnectionForm
              submitAction={addConnectionAction.bind(null, workspaceId)}
              providers={providers}
            />
          </div>
        </section>
      )}
    </main>
  );
}
