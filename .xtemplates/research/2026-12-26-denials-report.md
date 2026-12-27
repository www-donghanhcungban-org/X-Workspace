# Sổ từ chối của Auto và nhật ký guard: số đo tới 2026-12-26

> Phục vụ `T-5269`, một phần `T-5270` ([PLAN](../docs/autopilot/PLAN-auto-mode-2026-12-04.md)) và `T-5776`
> ([PLAN](../docs/autopilot/PLAN-measure-2026-12-19.md)). Nguồn: `python3 scripts/xt.py loop stats --json` ở checkout chính trên
> WSL, một máy. Đây là quan sát, không phải thử nghiệm có đối chứng, trừ phép đo độ trễ.

## Bộ phân loại Auto (T-5269)

Sổ có 24 lần từ chối, từ 2026-12-04 đến 2026-12-24 (20 ngày), trong 10 phiên.

| Nhãn | Số lần |
|---|---|
| `unavailable` (bộ phân loại không chạy được) | 11 |
| `Undermining Oversight` | 9 |
| `Destructive or Unwanted Actions` | 4 |

- Phiên chính 18 lần, subagent 6 lần.
- Ba phiên có từ 3 lần trở lên (9, 3 và 3); bảy phiên còn lại có 1 hoặc 2 lần. Sổ không ghi lời gọi được cho qua, nên đây là chặn
  trên của chuỗi liên tiếp. Không phiên nào tới 20 lần cộng dồn.
- 11 trên 24 lần là do dịch vụ, không phải do nội dung lệnh. Đổi luật của khung không giảm được nhóm này.

**Kết luận:** không đổi gì thêm. 13 lần từ chối có phán quyết trong 20 ngày là ít, và sổ không lưu nội dung lệnh nên không nói được
lần nào oan. Lời nhắc của Stop hook từ 3 lần mỗi phiên vẫn đúng chỗ: nó chạm ba phiên.

## Nhật ký guard (T-5776)

Tỷ lệ chặn chung là 5.048 trên 9.575 lần xét (53 %). Con số này sai vì bộ test gọi guard ở gốc repo và ghi vào cùng nhật ký.
Tách theo phiên:

| Nguồn | Lần xét | Bị chặn | Tỷ lệ |
|---|---|---|---|
| Ba phiên có mã UUID (phiên thật) | 1.363 | 15 | 1,1 % |
| Mã rỗng, `s`, `s-1`, `ses_1` (mã giả trong test) | 8.212 | 5.033 | 61 % |

Từ nay `dev-task.sh` đặt `XT_GATE_RUN`, dòng do test ghi mang dấu `gate`, và `loop stats` không tính chúng. Dòng cũ không có dấu
nên tỷ lệ chung chỉ sạch dần khi nhật ký có dòng mới; đọc `by_session` trong lúc chờ. Chạy thẳng `python3 -m unittest` ngoài
`dev-task.sh` vẫn không được đánh dấu.

**Kết luận:** chưa sửa luật nào. Bảng theo mã lý do gồm cả dòng của test nên chưa chỉ ra được lý do đứng đầu ở phiên thật, và 15 lần
chặn trên 1.363 lần xét không cho thấy lệnh chỉ đọc bị chặn oan hàng loạt.

## Độ trễ hook guard

`pre-bash-guard.sh` với payload `ls -la`, 15 lần mỗi nhánh, CPython 3.15.2, 18 nhân, tải 1 phút khoảng 2 đến 3.

| Nhánh | Nhỏ nhất | Trung vị | Lớn nhất |
|---|---|---|---|
| Có bytecode ghim (ADR-0190) | 186 ms | 204 ms | 217 ms |
| Kho rỗng, biên dịch từ nguồn | 620 ms | 648 ms | 695 ms |

Bytecode ghim bớt khoảng 440 ms mỗi lời gọi. Sửa `guard.py` mà chưa ghi lại dòng ghim thì mọi lệnh Bash chịu mức 648 ms.

## Điều của T-5270

- `gh pr ready` dạng lệnh gốc chạy được ở một phiên Auto (PR #1502, một lần), không bị từ chối.
- Sáu lần từ chối xảy ra trong subagent. Sổ không cho biết phiên chính có hiện hộp thoại hay không: **chưa kết luận**.
- Nén do hội thoại quá dài cho bộ phân loại trước mốc `autoCompactWindow`: **chưa kết luận**, chưa có số tách nguyên nhân nén.
