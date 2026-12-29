import {
  formatYMDLocal,
  parseYMDLocal,
  periodSpan,
  periodTime,
  vietnamNow,
  weekKey,
} from "../app/utils/date.js";
import { SCHEDULE_TYPES } from "../app/constants.js";
import { resolveDates } from "./aiDates.js";
import { matchesName } from "./aiCourses.js";
import { fold } from "./aiKnowledge.js";

const MAX_RANGE_DAYS = 370;
const MAX_ITEMS = 30;
const DAY_MS = 86400000;
const WEEKDAYS = [
  "Chủ nhật",
  "Thứ 2",
  "Thứ 3",
  "Thứ 4",
  "Thứ 5",
  "Thứ 6",
  "Thứ 7",
];
const KINDS = {
  [SCHEDULE_TYPES.EXAM]: "Thi",
  [SCHEDULE_TYPES.LECTURE]: "Lý thuyết",
  [SCHEDULE_TYPES.PRACTICE]: "Thực hành",
  [SCHEDULE_TYPES.ONLINE]: "Học trực tuyến",
};

export const weekdayOf = (ymd) => WEEKDAYS[parseYMDLocal(ymd).getDay()];

const addDays = (ymd, days) => {
  const date = parseYMDLocal(ymd);
  date.setDate(date.getDate() + days);
  return formatYMDLocal(date);
};

const daysBetween = (from, to) =>
  Math.round((parseYMDLocal(to) - parseYMDLocal(from)) / DAY_MS);

const isValidYmd = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  formatYMDLocal(parseYMDLocal(value)) === value;

function relativeRange(relativeDay, today) {
  const offsets = {
    yesterday: -1,
    today: 0,
    tomorrow: 1,
    day_after_tomorrow: 2,
  };
  if (Object.hasOwn(offsets, relativeDay)) {
    const day = addDays(today, offsets[relativeDay]);
    return { from: day, to: day };
  }
  const weeks = { last_week: -7, this_week: 0, next_week: 7 };
  if (!Object.hasOwn(weeks, relativeDay)) return null;
  const monday = addDays(weekKey(parseYMDLocal(today)), weeks[relativeDay]);
  return { from: monday, to: addDays(monday, 6) };
}

const isExam = (row) => row.type === SCHEDULE_TYPES.EXAM;
const isLink = (room) => /^https?:\/\//i.test(String(room || ""));

const byTime = (a, b) =>
  a.day.localeCompare(b.day) || (a.periods?.[0] ?? 0) - (b.periods?.[0] ?? 0);

const clockOf = (date) =>
  `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

const hasEnded = (row, today, clock) =>
  row.day < today ||
  (row.day === today && (periodTime(row.periods).slice(-5) || "24") <= clock);

function describe(row, today, withLink, clock = "00:00") {
  return {
    day: row.day,
    weekday: weekdayOf(row.day),
    daysFromToday: daysBetween(today, row.day),
    kind: KINDS[row.type] || row.type || "Học",
    ...(hasEnded(row, today, clock) ? { ended: true } : {}),
    subject: row.subject,
    session: row.session || null,
    periods: periodSpan(row.periods) || null,
    time: periodTime(row.periods) || row.session || "Không rõ giờ",
    room: isLink(row.room) ? "Trực tuyến" : row.room || "Chưa xếp phòng",
    ...(withLink && isLink(row.room) ? { link: row.room } : {}),
    ...(row.teacher ? { teacher: row.teacher } : {}),
  };
}

// The planner sometimes repeats these instead of naming a course.
const GENERIC_QUERY =
  /^(?:(?:tat ca|all|lich|buoi|ky|cac|mon|hoc|thi|exams?|class(?:es)?) ?)+$/;

const courseOf = (query, now) =>
  query && !GENERIC_QUERY.test(fold(query).trim()) && !resolveDates(query, now)
    ? query
    : null;

function matchesRow(row, query) {
  const q = fold(query)
    .replace(/^(?:mon|phong|thay|co)\s+/, "")
    .trim();
  if (q.length < 2) return true;
  return (
    matchesName(q, row.subject) ||
    fold(row.room).includes(q) ||
    fold(row.teacher).includes(q)
  );
}

// "Mạng máy tính" must not also return "Đánh giá hiệu năng mạng máy tính".
function rowsOfCourse(rows, query) {
  const exact = rows.filter((row) => fold(row.subject) === fold(query));
  return exact.length ? exact : rows.filter((row) => matchesRow(row, query));
}

function countBy(rows, keyOf) {
  const counts = {};
  for (const row of rows) counts[keyOf(row)] = (counts[keyOf(row)] || 0) + 1;
  return counts;
}

const busyWeeks = (all) =>
  Object.keys(all || {})
    .filter((key) => all[key]?.data?.length)
    .sort();

async function readWeeks(keys, { loadSchedule, loadAllSchedules }) {
  const all = (loadAllSchedules && (await loadAllSchedules())) || {};
  const known = busyWeeks(all);
  const rows = [];
  const missing = [];
  let stale = false;
  let updatedAt = null;
  for (const key of keys) {
    const entry =
      all[key] ?? (loadSchedule ? await loadSchedule(key) : null) ?? null;
    const isPastSync = known.length > 0 && key > known.at(-1);
    if (Array.isArray(entry?.data) && (entry.data.length || !isPastSync)) {
      rows.push(...entry.data);
      stale ||= Boolean(entry.stale);
      if (entry.updated_at > (updatedAt ?? 0)) updatedAt = entry.updated_at;
    } else if (!(known[0] < key && key < known.at(-1))) {
      // The portal sync only stores weeks with classes, so a gap is a free week.
      missing.push(key);
    }
  }
  return {
    rows,
    missing,
    stale,
    updatedAt,
    lastDay: known.length ? addDays(known.at(-1), 6) : null,
  };
}

function resolveRange(args, message, today, singleCall) {
  const asked = singleCall ? resolveDates(message, parseYMDLocal(today)) : null;
  if (asked) return asked;
  if (args.relativeDay) return relativeRange(args.relativeDay, today);
  if (args.from) return { from: args.from, to: args.to || args.from };
  return { from: today, to: null };
}

export async function getSchedule(input, context, deps) {
  const now =
    typeof deps.now === "function" ? deps.now() : (deps.now ?? vietnamNow());
  const args = { ...input, courseQuery: courseOf(input.courseQuery, now) };
  const today = formatYMDLocal(now);
  const message = context.message || "";
  const range = resolveRange(
    args,
    message,
    today,
    context.singleCall !== false
  );
  if (!range)
    return {
      tool: "get_schedule",
      error: "Tham số ngày tương đối không hợp lệ.",
    };

  const all = deps.loadAllSchedules ? await deps.loadAllSchedules() : null;
  const lastKnown = busyWeeks(all).at(-1);
  const { from } = range;
  const to =
    range.to ??
    (args.courseQuery && lastKnown && addDays(lastKnown, 6) >= today
      ? addDays(lastKnown, 6)
      : addDays(from, 6));
  if (
    !isValidYmd(from) ||
    !isValidYmd(to) ||
    from > to ||
    daysBetween(from, to) > MAX_RANGE_DAYS
  )
    return {
      tool: "get_schedule",
      error:
        "Khoảng ngày không hợp lệ (cần định dạng YYYY-MM-DD, ngày bắt đầu ≤ ngày kết thúc và không quá một năm).",
    };

  const keys = [];
  for (let key = weekKey(parseYMDLocal(from)); key <= to; key = addDays(key, 7))
    keys.push(key);
  const { rows, missing, stale, updatedAt, lastDay } = await readWeeks(keys, {
    loadSchedule: deps.loadSchedule,
    loadAllSchedules: async () => all,
  });
  if (missing.length === keys.length)
    return {
      tool: "get_schedule",
      cacheAvailable: false,
      from,
      to,
      week: missing[0],
      missingWeeks: missing.slice(0, 8),
      error:
        lastDay && missing[0] > lastDay
          ? `Lịch đã tải từ cổng trường chỉ có đến ${lastDay}, chưa có lịch tuần ${missing[0]}. Không thể kết luận là nghỉ học; Trường có thể chưa xếp lịch, hãy làm mới lịch để kiểm tra lại.`
          : `Chưa có dữ liệu lịch học tuần ${missing.slice(0, 8).join(", ")} trong bộ nhớ đệm. Không thể kết luận là nghỉ học; hãy mở và làm mới lịch tuần này.`,
    };

  const inRange = rows.filter((row) =>
    range.days ? range.days.includes(row.day) : row.day >= from && row.day <= to
  );
  const typed = inRange.filter((row) =>
    args.type === "exam"
      ? isExam(row)
      : args.type === "class"
        ? !isExam(row)
        : true
  );
  const found = (
    args.courseQuery ? rowsOfCourse(typed, args.courseQuery) : typed
  ).sort(byTime);

  const clock = clockOf(now);
  const upcoming = found.find((row) => !hasEnded(row, today, clock));
  const pastTeachers =
    args.courseQuery && !found.length
      ? [
          ...new Set(
            rowsOfCourse(
              Object.values(all || {}).flatMap((week) => week?.data || []),
              args.courseQuery
            )
              .map((row) => row.teacher)
              .filter(Boolean)
          ),
        ]
      : [];
  const withLink = /\b(link|meet|zoom|online|truc tuyen)\b/.test(fold(message));
  const busyDays = new Set(typed.map((row) => row.day));
  const freeDays = [];
  if (daysBetween(from, to) <= 13)
    for (let day = from; day <= to; day = addDays(day, 1))
      if ((!range.days || range.days.includes(day)) && !busyDays.has(day))
        freeDays.push(`${weekdayOf(day)} ${day}`);

  return {
    tool: "get_schedule",
    cacheAvailable: true,
    today: `${weekdayOf(today)} ${today}, ${clock}`,
    from,
    to,
    ...(from === to ? { weekday: weekdayOf(from) } : {}),
    ...(range.days ? { days: range.days } : {}),
    ...(pastTeachers.length ? { pastTeachers } : {}),
    ...(args.courseQuery ? { query: args.courseQuery } : {}),
    totalFound: found.length,
    countByKind: countBy(found, (row) => KINDS[row.type] || row.type || "Học"),
    ...(found.length > 1
      ? { countBySubject: countBy(found, (row) => row.subject) }
      : {}),
    ...(args.courseQuery ? {} : { daysWithoutClass: freeDays }),
    next: upcoming ? describe(upcoming, today, withLink) : null,
    items: found
      .slice(0, MAX_ITEMS)
      .map((row) => describe(row, today, withLink, clock)),
    ...(found.length > MAX_ITEMS ? { itemsShown: MAX_ITEMS } : {}),
    ...(missing.length ? { missingWeeks: missing.slice(0, 8) } : {}),
    stale,
    updatedAt,
  };
}

// Date of the exam each course has in the saved weeks.
export function examDays(all, courses, now) {
  const today = formatYMDLocal(now);
  const exams = Object.values(all || {})
    .flatMap((week) => week?.data || [])
    .filter(isExam)
    .sort(byTime);
  return courses.map((name) => {
    const rows = exams.filter((row) => fold(row.subject) === fold(name));
    const row = rows.find((item) => item.day >= today) ?? rows.at(-1);
    return row ? { day: row.day, done: row.day < today } : null;
  });
}

export async function searchExams(input, context, deps) {
  const now =
    typeof deps.now === "function" ? deps.now() : (deps.now ?? vietnamNow());
  const args = { ...input, courseQuery: courseOf(input.courseQuery, now) };
  const today = formatYMDLocal(now);
  const all = deps.loadAllSchedules ? await deps.loadAllSchedules() : null;
  const keys = Object.keys(all || {}).length
    ? Object.keys(all).sort()
    : [weekKey(now)];
  const { rows, missing, stale, updatedAt, lastDay } = await readWeeks(keys, {
    loadSchedule: deps.loadSchedule,
    loadAllSchedules: async () => all,
  });
  if (missing.length === keys.length)
    return {
      tool: "search_exams",
      cacheAvailable: false,
      query: args.courseQuery || null,
      error:
        "Chưa có dữ liệu lịch thi trong bộ nhớ đệm. Hãy làm mới lịch trong app.",
    };

  const range =
    context.singleCall === false
      ? null
      : resolveDates(context.message || "", now);
  const allExams = rows.filter(isExam);
  const exams = (
    args.courseQuery ? rowsOfCourse(allExams, args.courseQuery) : allExams
  )
    .filter((row) => !range || (row.day >= range.from && row.day <= range.to))
    .sort(byTime);
  const upcoming = exams.filter((row) => row.day >= today);
  const past = exams.filter((row) => row.day < today).reverse();
  const listed = [
    ...upcoming.slice(0, 20),
    ...past.slice(0, args.courseQuery || range ? 10 : 3),
  ];
  return {
    tool: "search_exams",
    cacheAvailable: true,
    today: `${weekdayOf(today)} ${today}`,
    query: args.courseQuery || null,
    ...(range ? { from: range.from, to: range.to } : {}),
    scheduleKnownUntil: lastDay,
    totalFound: exams.length,
    upcomingCount: upcoming.length,
    pastCount: past.length,
    exams: listed.map((row) => ({
      ...describe(row, today, false),
      status: row.day >= today ? "sắp thi" : "đã qua",
    })),
    stale,
    updatedAt,
  };
}

const distanceOf = (days) =>
  days === 0 ? "hôm nay" : days > 0 ? `còn ${days} ngày` : "đã qua";

const lineOf = (item) =>
  `${item.weekday} ${item.day}: ${item.kind} ${item.subject} (${item.time}, ${item.room === "Trực tuyến" ? "trực tuyến" : `phòng ${item.room}`}${item.teacher ? `, GV ${item.teacher}` : ""}${item.link ? `, link ${item.link}` : ""}).`;

const countsOf = (counts) =>
  Object.entries(counts)
    .map(([name, count]) => `${name}: ${count}`)
    .join("; ");

export function scheduleFacts(result) {
  if (result.error) return [result.error];
  if (result.tool === "search_exams") {
    if (!result.exams.length)
      return [
        result.query
          ? `Không tìm thấy lịch thi cho "${result.query}" trong dữ liệu đã lưu.`
          : "Không có lịch thi trong dữ liệu đã lưu.",
      ];
    return [
      `${result.from ? `Lịch thi từ ${result.from} đến ${result.to}: ${result.totalFound} buổi, gồm ` : "Lịch thi: "}${result.upcomingCount} buổi sắp tới, ${result.pastCount} buổi đã qua.`,
      ...result.exams
        .slice(0, 15)
        .map(
          (item) =>
            `${lineOf(item).slice(0, -1)}, ${distanceOf(item.daysFromToday)}.`
        ),
    ];
  }
  const span =
    result.from === result.to
      ? `${weekdayOf(result.from)} ${result.from}`
      : `Từ ${result.from} đến ${result.to}`;
  const facts = result.items.length
    ? [
        `${span}: ${result.totalFound} buổi (${countsOf(result.countByKind)}).`,
        ...(result.countBySubject
          ? [`Số buổi theo môn: ${countsOf(result.countBySubject)}.`]
          : []),
        ...(result.next
          ? [
              `Buổi sắp tới gần nhất: ${lineOf(result.next).slice(0, -1)}, ${distanceOf(result.next.daysFromToday)}.`,
            ]
          : []),
        ...result.items.slice(0, 17).map(lineOf),
      ]
    : [
        `${span} không có tiết học hay lịch thi nào${result.query ? ` khớp "${result.query}"` : ""}.`,
        ...(result.pastTeachers
          ? [
              `Giảng viên từng dạy ${result.query}: ${result.pastTeachers.join(", ")}.`,
            ]
          : []),
      ];
  if (result.items.length > 17)
    facts.push(
      `Danh sách trên mới gồm 17 buổi đầu trong ${result.totalFound} buổi.`
    );
  if (result.daysWithoutClass?.length && result.from !== result.to)
    facts.push(`Ngày trống lịch: ${result.daysWithoutClass.join(", ")}.`);
  if (result.missingWeeks)
    facts.push(
      `Chưa có dữ liệu lịch các tuần: ${result.missingWeeks.join(", ")}.`
    );
  return facts;
}
