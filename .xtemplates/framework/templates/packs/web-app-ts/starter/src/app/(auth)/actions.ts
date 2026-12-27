"use server";

import { getIP } from "better-auth/api";
import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { getAuth } from "../../server/auth.ts";
import { getDb } from "../../server/db.ts";
import { countMail, sendLink } from "../../server/inbox.ts";
import { mailSettings } from "../../server/mail.ts";

export interface LinkState {
  status: "idle" | "invalid" | "wait" | "sent";
  email: string;
  minutes?: number;
  /** Bản dev không gửi thư thật: màn hình chỉ chỗ xem thư. */
  local?: boolean;
}

/** Không trả gì cho biết email đã có tài khoản hay chưa; phần việc phụ thuộc điều đó nằm trong `after`, chạy sau khi đã trả lời. */
export async function requestLink(_previous: LinkState, form: FormData): Promise<LinkState> {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!z.email().max(254).safeParse(email).success) return { status: "invalid", email };
  const [auth, db] = [await getAuth(), await getDb()];
  const wait = await countMail(auth, db, email, getIP(await headers(), auth.options) ?? "");
  if (wait > 0) return { status: "wait", email, minutes: Math.ceil(wait / 60) };
  after(() => sendLink(auth, db, email));
  return { status: "sent", email, local: mailSettings() === null };
}
