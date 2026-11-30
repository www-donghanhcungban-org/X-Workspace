// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

const signOut = vi.fn().mockResolvedValue(undefined);
vi.mock("@/src/auth/client", () => ({
  authClient: { signOut: (...args: unknown[]) => signOut(...args) },
}));

const { SignOutButton } = await import("@/app/app/sign-out-button");

describe("SignOutButton (FE-TEST-001)", () => {
  it("bấm nút gọi signOut rồi điều hướng về /login", async () => {
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "Đăng xuất" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledOnce());
    expect(replace).toHaveBeenCalledWith("/login");
    expect(refresh).toHaveBeenCalledOnce();
  });
});
