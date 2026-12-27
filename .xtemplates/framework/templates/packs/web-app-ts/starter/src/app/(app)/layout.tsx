import type { ReactNode } from "react";
import { NavLink } from "../../components/nav-link.tsx";
import { ShownOrgProvider } from "../../components/shown-org.tsx";
import { SignOutButton } from "../../components/sign-out-button.tsx";
import { allows } from "../../resources/define.ts";
import { resources } from "../../resources/index.ts";
import { requireMember } from "../../server/session.ts";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const member = await requireMember();
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <a
        href="#noi-dung"
        className="sr-only z-10 rounded-control bg-accent p-3 text-on-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Tới nội dung chính
      </a>
      <aside className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2 lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:flex-nowrap lg:items-stretch lg:border-r lg:border-b-0 lg:p-5">
        <p className="line-clamp-2 min-w-0 flex-1 font-semibold leading-snug lg:mb-4 lg:flex-none lg:px-3 lg:text-lead">
          {member.orgName}
        </p>
        <nav aria-label="Chính" className="order-last flex w-full gap-1 overflow-x-auto lg:order-none lg:grow lg:flex-col">
          {resources
            .filter((resource) => allows(resource, "read", member.role))
            .map((resource) => (
              <NavLink key={resource.name} href={`/${resource.name}`}>
                {resource.label}
              </NavLink>
            ))}
        </nav>
        <SignOutButton />
      </aside>
      <main id="noi-dung" className="mx-auto w-full max-w-6xl px-4 py-section sm:px-8">
        <ShownOrgProvider id={member.orgId}>{children}</ShownOrgProvider>
      </main>
    </div>
  );
}
