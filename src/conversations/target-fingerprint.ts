import { rowsFingerprintOf } from "../actions/text-hash";

/** Danh tính đích do server đọc; không chứa khoá hay nội dung tin. */
export interface ReplyTargetBinding {
  workspaceId: string;
  conversationId: string;
  conversationRef: string;
  participantId: string;
  socialAccountId: string;
  accountRef: string;
  connectionId: string;
  provider: string;
  platform: string;
}

export function replyTargetFingerprint(target: ReplyTargetBinding): string {
  return rowsFingerprintOf([
    [
      "reply-target-v1",
      target.workspaceId,
      target.conversationId,
      target.conversationRef,
      target.participantId,
      target.socialAccountId,
      target.accountRef,
      target.connectionId,
      target.provider,
      target.platform,
    ],
  ]);
}
