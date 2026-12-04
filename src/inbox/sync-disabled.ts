import { FeatureDisabledError } from "../modules/require-feature";

/** Chỉ báo inbox không khả dụng trước khi bắt đầu lượt đồng bộ. */
export class InboxSyncDisabledError extends FeatureDisabledError {
  constructor() {
    super();
    this.name = "InboxSyncDisabledError";
  }
}
