"""Tra quy trình ngay trong CLI, kể cả khi dự án chỉ có dữ liệu Markdown."""

from __future__ import annotations

import contextlib
import io
import json
import sys
import tempfile
import unittest
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import xt

HEADER = "| Nhóm | Hạng mục | Việc | Skill | Bằng chứng | Ca biên | Theo dõi |"
DIVIDER = "| --- | --- | --- | --- | --- | --- | --- |"
GUIDES = """| Mã | Phạm vi | Skill | Dấu hiệu | Bắt đầu | Thực hiện | Kiểm | Dừng khi | Bàn giao |
|---|---|---|---|---|---|---|---|---|
| trang | frontend | ui-verify | web, tải chậm | mẫu | đo | kết quả | mất log | ảnh |
| thu | /ui-design | ui-design | web, bản thử | đoạn đầu | dựng | $(echo) | mất ảnh | mẫu |
"""
ROWS = {
    "README.md": "| 01 | frontend | Làm giao diện | ui-design | Mẫu giao diện | Lỗi bàn phím | Tỷ lệ hoàn thành |",
    "product.md": "| 01 | frontend | Tối ưu tốc độ tải web | ui-verify | Đo LCP | Mạng chậm | LCP p75 |",
    "delivery.md": "| 11 | devops | Khôi phục dữ liệu | platform-delivery | Biên bản | Bản sao hỏng | RTO |",
}


class FindWorkflowTest(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.framework = Path(directory.name)
        self.workflows = self.framework / "workflows"
        self.workflows.mkdir()
        for name, row in ROWS.items():
            self.write(name, f"# Mẫu\n\n{HEADER}\n{DIVIDER}\n{row}\n")

    def write(self, name: str, content: str) -> None:
        (self.workflows / name).write_text(content, encoding="utf-8")

    def find(self, *args: str) -> tuple[int, str, str]:
        return self.cli("--workflow", *args)

    def cli(self, *args: str) -> tuple[int, str, str]:
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = xt.main(["--framework", str(self.framework), "find", *args])
        return code, out.getvalue(), err.getvalue()

    def test_guide_without_workflow_files_uses_cues_not_steps(self) -> None:
        self.write("guides.md", GUIDES)
        (self.workflows / "delivery.md").unlink()
        for query in ("ban thu tren web web", "kho-thu", "thu", unicodedata.normalize("NFD", "Bản thử")):
            with self.subTest(query=query):
                code, output, err = self.cli("--guide", "--limit", "1", query)
                self.assertEqual((code, err), (0, ""))
                self.assertIn("thu · /ui-design", output)
                self.assertIn("Khớp", output)
                self.assertIn("$(echo)", output)
        for query in ("webhook", "mất log", "một bản mới thử", "trangxyz"):
            self.assertEqual(self.cli("--guide", query)[0], 1)
        self.assertEqual(self.cli("--guide", "--level", "MUST", "trang")[0], 2)
        code, output, err = self.cli("--guide", "--json", "--limit", "1", "web web")
        self.assertEqual((code, err), (0, ""))
        data = json.loads(output)
        self.assertEqual(data["total"], 2)
        (row,) = data["results"]
        self.assertEqual((row["name"], row["matched"]), ("trang", ["web"]))

    def test_guide_respects_explicit_accents_in_each_occurrence(self) -> None:
        self.write("guides.md", GUIDES.replace("tải chậm", "bí mật"))
        for query in ("bảo quản đồ ăn khi bị mất điện", "bị mat", "bi mất", unicodedata.normalize("NFD", "bị mất")):
            with self.subTest(query=query):
                self.assertEqual(self.cli("--guide", query)[0], 1)
        for query in ("bi mat", "bí mat", "bị mất bí mật", "BÍ MẬT bị mất", unicodedata.normalize("NFD", "bí mật")):
            with self.subTest(query=query):
                code, output, error = self.cli("--guide", "--json", query)
                self.assertEqual((code, error), (0, ""))
                self.assertEqual(json.loads(output)["results"][0]["matched"], ["bí mật"])

    def test_guide_keeps_distinct_labels_with_same_folded_words(self) -> None:
        self.write("guides.md", GUIDES.replace("tải chậm", "màu chữ, mẫu chữ"))
        for query in ("màu chữ", "mẫu chữ", "mau chu", "màu chữ mẫu chữ"):
            with self.subTest(query=query):
                code, output, err = self.cli("--guide", "--json", query)
                self.assertEqual((code, err), (0, ""))
                (label,) = json.loads(output)["results"][0]["matched"]
                self.assertIn(label, ("màu chữ", "mẫu chữ") if "mau" in query else query)
        self.assertEqual(self.cli("--guide", "máu chữ")[0], 1)

    def test_guide_keeps_equivalent_tone_placements(self) -> None:
        self.write("guides.md", GUIDES.replace("tải chậm", "lộ khóa"))
        for query in ("lộ khóa", "lộ khoá", "lo khoa", unicodedata.normalize("NFD", "lộ khoá")):
            with self.subTest(query=query):
                self.assertEqual(self.cli("--guide", query)[0], 0)
        self.assertEqual(self.cli("--guide", "lộ khoả")[0], 1)

    def test_attach_by_category_with_skill_override_and_fail_on_missing(self) -> None:
        self.write("guides.md", GUIDES)
        flags = ("--guide",)
        code, output, err = self.find(*flags, "--json", "frontend")
        self.assertEqual((code, err), (0, ""))
        rows = json.loads(output)["results"]
        self.assertEqual([r["guide"]["name"] for r in rows], ["thu", "trang"])
        self.assertEqual(rows[0]["guide"]["line"], 4)
        output = self.find(*flags, "Làm giao diện")[1]
        self.assertIn("Ca biên", output)
        self.assertIn("Dừng khi", output)
        self.assertNotIn("Khớp —", output)
        self.assertEqual(self.find(*flags, "devops")[0], 2)

    def test_bad_guide_is_an_input_error_even_after_valid_match(self) -> None:
        self.assertEqual(self.find("--guide", "web")[0], 2)
        for source in (
            GUIDES.replace("thu |", "trang |"),
            GUIDES.replace("ui-design | web", "UI | web"),
            GUIDES.replace("/ui-design", "frontend"),
            GUIDES.replace("/ui-design", "//bad"),
            GUIDES.replace("mất ảnh", ""),
            GUIDES.replace("bản thử", "..."),
            GUIDES.replace("bản thử", "abc,"),
        ):
            with self.subTest(source=source):
                self.write("guides.md", source)
                code, output, err = self.find("--guide", "--json", "web")
                self.assertEqual((code, output), (2, ""))
                self.assertIn("guides.md:4", err)
        self.assertEqual(self.find("frontend")[0], 0)

    def test_category_prefers_overview_and_limit_preserves_total(self) -> None:
        code, output, error = self.find("--json", "--limit", "1", "FRONTEND")
        self.assertEqual((code, error), (0, ""))
        result = json.loads(output)
        self.assertEqual(result["total"], 2)
        self.assertEqual(
            result["results"],
            [
                {
                    "path": "workflows/README.md",
                    "line": 5,
                    "group": "01",
                    "category": "frontend",
                    "task": "Làm giao diện",
                    "skill": "ui-design",
                    "evidence": "Mẫu giao diện",
                    "negative": "Lỗi bàn phím",
                    "metric": "Tỷ lệ hoàn thành",
                }
            ],
        )

    def test_task_lookup_without_accents_and_plain_text(self) -> None:
        for query in ("Toi uu toc do tai web", "toc do tai web", "toc do web", "ui verify"):
            with self.subTest(query=query):
                code, output, error = self.find(query)
                self.assertEqual((code, error), (0, ""))
                for text in ("/ui-verify", "workflows/product.md:5", "Đo LCP", "Mạng chậm", "LCP p75"):
                    self.assertIn(text, output)

    def test_natural_queries_keep_ai_and_ignore_filler(self) -> None:
        row = ROWS["product.md"].replace("Tối ưu tốc độ tải web", "Đánh giá AI")
        row_without_ai = row.replace("Đánh giá AI", "Đánh giá biểu mẫu")
        self.write("product.md", f"{HEADER}\n{DIVIDER}\n{row_without_ai}\n{row}\n")
        for query in (
            "Tôi muốn đánh giá AI thì làm thế nào",
            "Toi muon danh gia AI thi lam the nao",
            unicodedata.normalize("NFD", "Bạn giúp mình đánh giá AI với"),
            "AI",
        ):
            with self.subTest(query=query):
                code, output, error = self.find("--json", query)
                self.assertEqual((code, error), (0, ""))
                self.assertEqual(json.loads(output)["results"][0]["task"], "Đánh giá AI")

    def test_no_results_for_evidence_or_unrelated_words(self) -> None:
        for query in ("LCP", "web zebra", "web zebra squid kiwi mango", "tại vì mình"):
            with self.subTest(query=query):
                code, output, error = self.find("--json", query)
                self.assertEqual(code, 1)
                self.assertEqual(json.loads(output)["results"], [])
                self.assertIn("không có quy trình", error)
        self.assertEqual(self.find("zebra")[0:2], (1, ""))

    def test_flags_conflict_and_empty_query(self) -> None:
        for flag, value in (("--level", "MUST"), ("--status", "open"), ("--blueprint", "path.md")):
            with self.subTest(flag=flag):
                code, output, error = self.find(flag, value, "frontend")
                self.assertEqual((code, output), (2, ""))
                self.assertIn(flag, error)
        self.assertIn("mô tả việc", self.find("???")[2])

    def test_missing_or_non_utf8_file_fails(self) -> None:
        guide = self.workflows / "delivery.md"
        guide.unlink()
        for make_file in (False, True):
            with self.subTest(make_file=make_file):
                if make_file:
                    guide.write_bytes(b"\xff")
                code, output, error = self.find("frontend")
                self.assertEqual((code, output), (2, ""))
                self.assertIn("delivery.md", error)

    def test_malformed_tables(self) -> None:
        row = ROWS["product.md"]
        cases = (
            ("", "thiếu bảng"),
            (f"{HEADER.replace('Hạng mục', 'Nhãn')}\n{DIVIDER}\n{row}", "thiếu bảng"),
            (f"Văn bản {HEADER}\n{DIVIDER}\n{row}", "thiếu bảng"),
            (HEADER, "thiếu hàng phân cách"),
            (f"{HEADER}\n{DIVIDER.replace('---', 'xx', 1)}", "thiếu hàng phân cách"),
            (f"{HEADER}\n| --- |", "thiếu hàng phân cách"),
            (f"{HEADER}\n{DIVIDER}\n", "chưa có dữ liệu"),
            (f"{HEADER}\n{DIVIDER}\n| 01 | frontend |", "bảy ô"),
            (f"{HEADER}\n{DIVIDER}\n{row.replace('Đo LCP', '')}", "bảy ô"),
            (f"{HEADER}\n{DIVIDER}\n{row} hỏng", "bảy ô"),
            (f"{HEADER}\n{DIVIDER}\n{row.replace('01', 'a9')}", "hai chữ số"),
            (f"{HEADER}\n{DIVIDER}\n{row.replace('frontend', 'front end')}", "hạng mục và skill"),
            (f"{HEADER}\n{DIVIDER}\n{row.replace('ui-verify', '/ui-verify')}", "hạng mục và skill"),
        )
        for content, expected in cases:
            with self.subTest(content=content):
                self.write("product.md", content)
                code, output, error = self.find("frontend")
                self.assertEqual((code, output), (2, ""))
                self.assertIn(expected, error)

    def test_each_table_requires_its_own_data(self) -> None:
        empty = f"{HEADER}\n{DIVIDER}\n"
        table = empty + ROWS["product.md"] + "\n"
        for source, line in (
            (empty + "\n" + table, 1),
            (empty + table, 1),
            (table + "\n" + empty + "\n" + table, 5),
            (table + "\n" + empty, 5),
        ):
            with self.subTest(source=source):
                self.write("product.md", source)
                code, output, error = self.find("--json", "frontend")
                self.assertEqual((code, output), (2, ""))
                self.assertIn(f"product.md:{line}: bảng chưa có dữ liệu", error)
        self.write("guides.md", GUIDES + "\n" + "\n".join(GUIDES.splitlines()[:2]))
        self.assertIn("guides.md:6: bảng chưa có dữ liệu", self.cli("--guide", "web")[2])

    def test_multiple_tables_and_literal_text(self) -> None:
        row = ROWS["delivery.md"].replace("Biên bản", "echo $(pwd)")
        self.write("delivery.md", f"{HEADER}\n{DIVIDER}\n{row}\n\n# Lần hai\n\n{HEADER}\n{DIVIDER}\n{row}\n")
        code, output, error = self.find("khôi phục dữ liệu")
        self.assertEqual((code, error), (0, ""))
        self.assertEqual(output.count("echo $(pwd)"), 2)
        self.assertIn("workflows/delivery.md:9", output)

    def test_fenced_markdown_examples_are_not_catalog_rows(self) -> None:
        row = ROWS["product.md"]
        table = f"{HEADER}\n{DIVIDER}\n{row}\n"
        for fence in ("```", "~~~~"):
            with self.subTest(fence=fence):
                self.write("product.md", f"{fence}md\n{table}{fence}\n")
                code, output, error = self.find("--json", "frontend")
                self.assertEqual((code, output), (2, ""))
                self.assertIn("thiếu bảng", error)
                self.write("product.md", f"{fence}md\n{table}{fence}\n{table}")
                code, output, error = self.find("--json", "frontend")
                self.assertEqual((code, error), (0, ""))
                self.assertEqual(json.loads(output)["results"][1]["line"], 8)

    def test_shorter_fence_does_not_close_example(self) -> None:
        row = ROWS["product.md"]
        self.write("product.md", f"~~~~md\n~~~\n{HEADER}\n{DIVIDER}\n{row}\n~~~~\n")
        self.assertIn("thiếu bảng", self.find("frontend")[2])
