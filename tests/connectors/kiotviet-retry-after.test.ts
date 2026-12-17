import { describe, expect, it } from "vitest";
import { parseRetryAfter } from "@/src/connectors/kiotviet/retry-after";

describe("Retry-After KiotViet", () => {
  const now = new Date("1994-11-06T08:48:37.000Z");
  it("chấp nhận delta và ba dạng ngày HTTP", () => {
    expect(parseRetryAfter("60", now)).toEqual({ kind: "wait", seconds: 60 });
    for (const value of [
      "Sun, 06 Nov 1994 08:49:37 GMT",
      "Sunday, 06-Nov-94 08:49:37 GMT",
      "Sun Nov  6 08:49:37 1994",
    ])
      expect(parseRetryAfter(value, now)).toEqual({
        kind: "wait",
        seconds: 60,
      });
    expect(parseRetryAfter(null, now)).toEqual({ kind: "wait", seconds: 60 });
    expect(parseRetryAfter(" \t60 ", now)).toEqual({
      kind: "wait",
      seconds: 60,
    });
    expect(parseRetryAfter("0", now)).toEqual({ kind: "wait", seconds: 1 });
  });
  it("dừng thủ công thay vì rút ngắn thời gian hoặc đoán ngày sai", () => {
    for (const value of [
      "86401",
      "9999999999999999999999",
      "-1",
      "60\r\n",
      "\u00a060",
      "1.5",
      "Mon, 06 Nov 1994 08:49:37 GMT",
      "Sun, 31 Feb 1994 08:49:37 GMT",
      "garbage",
      "x".repeat(129),
    ])
      expect(parseRetryAfter(value, now)).toEqual({ kind: "manual" });
    expect(parseRetryAfter("1", new Date("invalid"))).toEqual({
      kind: "manual",
    });
  });
  it("giữ quy tắc năm hai chữ số trong cửa sổ 50 năm", () => {
    const date = new Date("2045-01-01T00:00:00Z");
    expect(parseRetryAfter("Sunday, 06-Nov-94 08:49:37 GMT", date)).toEqual({
      kind: "manual",
    });
  });
  it("so sánh đúng ngày giờ tại biên 50 năm", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    expect(parseRetryAfter("Friday, 31-Dec-76 23:59:59 GMT", now)).toEqual({
      kind: "wait",
      seconds: 1,
    });
  });
  it("hiểu đúng năm hai chữ số khi qua thế kỷ", () => {
    const now = new Date("2099-12-31T23:59:59.000Z");
    expect(parseRetryAfter("Friday, 01-Jan-00 00:00:30 GMT", now)).toEqual({
      kind: "wait",
      seconds: 31,
    });
  });
});

it("tính giây nhuận theo ngày gốc, từ chối giây 60 ngoài cuối tháng UTC", () => {
  const now = new Date("2016-12-31T23:59:58.000Z");
  for (const value of [
    "Sat, 31 Dec 2016 23:59:60 GMT",
    "Saturday, 31-Dec-16 23:59:60 GMT",
    "Sat Dec 31 23:59:60 2016",
  ]) {
    expect(parseRetryAfter(value, now)).toEqual({ kind: "wait", seconds: 2 });
  }
  for (const value of [
    "Sun, 31 Dec 2016 23:59:60 GMT",
    "Sat, 31 Dec 2016 22:59:60 GMT",
    "Sat, 31 Dec 2016 23:58:60 GMT",
    "Fri, 30 Dec 2016 23:59:60 GMT",
    "Sat, 31 Dec 2016 23:59:61 GMT",
  ]) {
    expect(parseRetryAfter(value, now)).toEqual({ kind: "manual" });
  }
});
