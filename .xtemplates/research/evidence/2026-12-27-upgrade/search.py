"""Chạy từ checkout cần đo. Dùng cùng một bộ câu cho hai mốc Git."""
import json
import sys
from pathlib import Path
from statistics import quantiles
from time import perf_counter_ns

sys.path.insert(0, str(Path.cwd() / "scripts"))
import xt_find as xf

routes = xf._guides(Path("framework"))
labels = {guide.name for guide in routes.values()}
cases = {}
for line in Path(__file__).with_name("queries.txt").read_text(encoding="utf-8").splitlines():
    label, *questions = line.split("|")
    if label not in labels | {"-"} or len(questions) % 2:
        raise ValueError(label)
    for i, question in enumerate(questions):
        key = xf._workflow_words(question)
        if not key or key in cases:
            raise ValueError(question)
        cases[key] = (label, i % 2)
if {label for label, _ in cases.values()} != labels | {"-"}:
    raise ValueError("Thiếu nhóm")
for split in range(2):
    hits = top = empty = rejected = other = known = 0
    times = []
    for query, (label, part) in cases.items():
        if part != split:
            continue
        start = perf_counter_ns()
        names = [g.name for g in xf._match_guides(routes, query)]
        times.append((perf_counter_ns() - start) / 1e6)
        if label == "-":
            other += 1
            rejected += not names
        else:
            known += 1
            hits += label in names[:3]
            top += label in names[:1]
            empty += not names
    if (known, other) != (120, 30):
        raise ValueError((known, other))
    print(json.dumps(dict(split=split, top1=top, top3=hits, empty=empty, rejected=rejected,
                          match_p95_ms=round(quantiles(times, n=100, method="inclusive")[94], 3))))
