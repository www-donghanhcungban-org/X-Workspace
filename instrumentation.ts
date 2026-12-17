// Next.js biên dịch hai đích. Bộ phân giải chọn điểm vào trước khi đóng gói.
import { register as start } from "#startup";

export async function register() {
  await start();
}
