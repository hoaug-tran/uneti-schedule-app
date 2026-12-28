import { formatYMDLocal, weekKey } from "../app/utils/date.js";
import { normalizeQuery } from "./aiKnowledge.js";

const WEEKDAY_WORDS = {
  hai: 1,
  ba: 2,
  tu: 3,
  nam: 4,
  sau: 5,
  bay: 6,
};
// "may" is left out: it is also unaccented Vietnamese.
const MONTH_NAMES =
  "january february march april - june july august september october november december".split(
    " "
  );

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function calendarDate(day, month, year, today) {
  const make = (y) => {
    const date = new Date(y, month - 1, day);
    return date.getMonth() === month - 1 && date.getDate() === day
      ? date
      : null;
  };
  if (year) return make(year < 100 ? 2000 + year : year);
  const candidates = [-1, 0, 1]
    .map((offset) => make(today.getFullYear() + offset))
    .filter(Boolean);
  return (
    candidates.sort((a, b) => Math.abs(a - today) - Math.abs(b - today))[0] ??
    null
  );
}

function monthRange(month, year, today) {
  const first = calendarDate(1, month, year, addDays(today, -15));
  return first
    ? [first, new Date(first.getFullYear(), first.getMonth() + 1, 0)]
    : null;
}

// First day of Tết in Vietnam. The calendar data in Node is a day late for 2027
// and follows China, which differs from Vietnam in 2030.
const LUNAR_NEW_YEARS = [
  [2027, 2, 6],
  [2028, 1, 26],
  [2029, 2, 13],
  [2030, 2, 2],
  [2031, 1, 23],
];

const nextLunarNewYear = (today) =>
  LUNAR_NEW_YEARS.map(
    ([year, month, day]) => new Date(year, month - 1, day)
  ).find((date) => date > today) ?? null;

function weekOffsetOf(text) {
  if (/\btuan (?:sau|toi) nua\b/.test(text)) return 2;
  if (/\btuan (?:sau|toi|ke tiep)\b/.test(text)) return 1;
  if (/\btuan (?:truoc|vua roi|vua qua)\b/.test(text)) return -1;
  if (/\btuan nay\b/.test(text)) return 0;
  return null;
}

function weekdaysIn(text) {
  const days = new Set();
  const pattern =
    /(?<!\b(?:lan|nam|chuong trinh|nganh|ky|mon|bang) )\bthu (?:([2-7])\b(?!\s*[%/]|\s*(?:tin|mon|ky))|(hai|ba|tu|nam|sau|bay)\b)/g;
  for (const [, digit, word] of text.matchAll(pattern))
    days.add(digit ? Number(digit) - 1 : WEEKDAY_WORDS[word]);
  if (/\bchu nhat\b|\bcn\b/.test(text)) days.add(7);
  if (/\bcuoi tuan\b/.test(text)) days.add(6).add(7);
  return days;
}

// Small models miscount weekdays, so dates in the question are resolved here.
export function resolveDates(message, now) {
  const text = normalizeQuery(message).replace(
    new RegExp(`\\b(${MONTH_NAMES.join("|")}) (\\d{1,2})\\b`, "g"),
    (_, name, day) => `${day}/${MONTH_NAMES.indexOf(name) + 1}`
  );
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const ranges = [];
  const addDay = (date) => date && ranges.push([date, date]);

  const explicit =
    /(?<!\b(?:diem|duoc|dat) )\b(\d{1,2})\s*(?:\/|-|thang)\s*(\d{1,2})(?:\s*(?:\/|-|nam)\s*(\d{4}|\d{2}))?\b(?!\s*(?:%|tin|mon|diem|cau))/g;
  let rest = text.replace(
    /\b(\d{4})-(\d{2})-(\d{2})\b/g,
    (_, year, month, day) => {
      addDay(calendarDate(Number(day), Number(month), Number(year), today));
      return " ";
    }
  );
  rest = rest.replace(explicit, (raw, day, month, year) => {
    const date =
      Number(month) <= 12 && (raw.includes("/") || raw.includes("thang"))
        ? calendarDate(Number(day), Number(month), Number(year) || 0, today)
        : null;
    if (!date) return raw;
    addDay(date);
    return " ";
  });
  const monthMatch = rest.match(
    /\bthang (\d{1,2})(?:\s*(?:\/|nam)\s*(\d{4}))?\b/
  );
  if (monthMatch && Number(monthMatch[1]) >= 1 && Number(monthMatch[1]) <= 12) {
    const range = monthRange(
      Number(monthMatch[1]),
      Number(monthMatch[2]) || 0,
      today
    );
    if (range) ranges.push(range);
  }
  const monthOffset = /\bthang (?:sau|toi)\b/.test(rest)
    ? 1
    : /\bthang truoc\b/.test(rest)
      ? -1
      : /\bthang nay\b/.test(rest)
        ? 0
        : null;
  if (monthOffset !== null)
    ranges.push([
      new Date(today.getFullYear(), today.getMonth() + monthOffset, 1),
      new Date(today.getFullYear(), today.getMonth() + monthOffset + 1, 0),
    ]);

  const until =
    /\b(?:den|toi|cho den) (?:het|cuoi) (thang|tuan)\b(?! (?:sau|toi|\d))/.exec(
      rest
    )?.[1];
  if (until) {
    const last =
      until === "thang"
        ? new Date(today.getFullYear(), today.getMonth() + 1, 0)
        : addDays(new Date(`${weekKey(today)}T00:00:00`), 6);
    ranges.push([last, last]);
    if (!/\btu\b/.test(rest)) ranges.push([today, today]);
  }

  if (/\btet\b/.test(rest) && !/\btet (?:duong|tay)\b/.test(rest)) {
    const newYear = nextLunarNewYear(today);
    if (newYear) ranges.push([today, addDays(newYear, -1)]);
  }

  if (/\bhom nay\b|\b(?:sang|chieu|toi) nay\b/.test(rest)) addDay(today);
  if (
    /\b(?:ngay|sang|chieu|toi) mai\b|(?<!\b(?:co|thay|ten) )\bmai\b/.test(rest)
  )
    addDay(addDays(today, 1));
  if (/\b(?:ngay kia|ngay mot|mot nua)\b/.test(rest)) addDay(addDays(today, 2));
  if (/\bhom qua\b/.test(rest)) addDay(addDays(today, -1));
  if (/\bhom kia\b/.test(rest)) addDay(addDays(today, -2));
  const ahead = rest.match(
    /\b(\d{1,2}) (ngay|tuan) (?:toi|sap toi|tiep theo)\b/
  );
  if (ahead)
    ranges.push([
      today,
      addDays(today, Number(ahead[1]) * (ahead[2] === "tuan" ? 7 : 1) - 1),
    ]);

  const offset = weekOffsetOf(rest);
  const weekdays = ranges.length ? new Set() : weekdaysIn(rest);
  if (weekdays.size) {
    const monday = addDays(
      new Date(`${weekKey(today)}T00:00:00`),
      (offset ?? 0) * 7
    );
    const past = /\b(?:vua roi|vua qua|da hoc|truoc)\b/.test(rest);
    for (const weekday of weekdays) {
      let date = addDays(monday, weekday - 1);
      if (offset === null && !past && date < today) date = addDays(date, 7);
      addDay(date);
    }
    const days = [...new Set(ranges.map(([date]) => formatYMDLocal(date)))];
    days.sort();
    return { from: days[0], to: days.at(-1), days };
  }
  if (offset !== null) {
    const monday = addDays(new Date(`${weekKey(today)}T00:00:00`), offset * 7);
    ranges.push([monday, addDays(monday, 6)]);
    if (offset && /\btuan nay\b/.test(rest))
      ranges.push([
        addDays(monday, -7 * offset),
        addDays(monday, 6 - 7 * offset),
      ]);
  }
  if (!ranges.length) return null;
  if (/\b(?:tu (?:gio|nay|hom nay)|(?:den|toi) het|con lai)\b/.test(rest))
    ranges.push([today, today]);
  const from = ranges.reduce((min, [a]) => (a < min ? a : min), ranges[0][0]);
  const to = ranges.reduce((max, [, b]) => (b > max ? b : max), ranges[0][1]);
  return { from: formatYMDLocal(from), to: formatYMDLocal(to), days: null };
}
