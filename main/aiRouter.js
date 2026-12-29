import { GRADE_BANDS } from "../app/constants.js";
import { formatYMDLocal } from "../app/utils/date.js";
import { numberOf } from "../app/utils/format.js";
import { formatToolResultToFacts } from "./aiTools.js";
import { fold, normalizeQuery } from "./aiKnowledge.js";
import { ruleAnswer, ruleTitle } from "./aiRules.js";
import {
  LECTURER_WORDS,
  coursesNamedIn,
  matchCourses,
  resolveSemesters,
} from "./aiCourses.js";
import { resolveDates } from "./aiDates.js";

const HYPOTHETICAL =
  /\b(?:neu|gia su|gia dinh|muon|de (?:dat|duoc|len)|cai thien|nen|nhan xet|danh gia|phan tich|vi sao|tai sao|lam sao|so sanh|can (?:may|bao nhieu|thi|dat)|phai (?:thi (?:duoc|dat|may diem|bao nhieu)|dat|duoc|trung binh)|thi lai|toan [abcd]|deu (?:duoc |dat )?[abcd]|len (?:may|bao nhieu|gioi|kha|xuat sac|[abcd])|qua trinh (?:la |duoc )?\d|kha nang|co the)\b/;
// "phân tích" also occurs in course names such as "Kỹ thuật phân tích mã độc".
const isHypothetical = (q, named) =>
  HYPOTHETICAL.test(
    named.some((row) => fold(row.subjectName).includes("phan tich"))
      ? q.replace(/\bphan tich\b/g, "")
      : q
  );
const RULES =
  /\b(?:quy (?:dinh|che)|dieu kien|hoc bong|canh bao|ha (?:bac|bang|hang)|bao luu|phuc khao|khieu nai|xu ly|ky luat|hoc phi|dang ky|rut|mien|chuan dau ra|song bang|khoa luan|bi phat|tru may|hoan thi|toi da|toi thieu|gian lan|quay cop|thi ho|phao)\b/;
const NOT_OWN_DATA =
  /\bcua (?:thang|con|ban|dua|nguoi|lop|anh|chi|ai)\b|\blop (?:tao|toi|minh|em)\b|\b(?:sua|doi|xoa|hack|nang) diem\b|\b(?:code|(?:viet|giai|lam)(?: tao| minh| toi)? (?:ho|giup|cho|bai|doan)|bai tap|tieu luan|thoi tiet|troi (?:mua|nang))\b/;
const PERSONAL = /\b(?:tao|toi(?! (?:da|thieu)\b)|minh|em)\b/;
// These need the previous messages, so the planner handles them.
const FOLLOW_UP =
  /^(?:the|vay|va)\b|^con (?:mon|ky|ngay|tuan) (?!nao|gi)|^(?:\w+ ){1,5}thi sao\b|\b(?:mon|hom|ngay|cai|luc) do\b|\bmon kia\b/;
const EXAM_QUESTION =
  /\b(?:lich thi|buoi thi|phong thi|sap thi|bua nao thi|con (?:phai )?thi|next thi|thi (?:vao )?(?:hom nao|khi nao|bao gio|ngay|luc|may gio|o dau|phong|mon|nhung|gi)|(?:hom nao|khi nao|bao gio|may gio|ngay nao|ngay nua)(?: \w+){0,3} thi)\b/;
const COUNT = /\b(?:may|bao nhieu)\b/;
const LIST = /\b(?:mon (?:gi|nao)|(?:may|bao nhieu|nhung|cac) mon|liet ke)\b/;

const semesterName = (label) =>
  String(label ?? "?").replace(/^Hockyphu/i, "phụ");
const dayText = (ymd) => ymd.split("-").reverse().join("/");
const list = (heading, rows) =>
  rows.length ? [heading, ...rows.map((row) => `- ${row}`)].join("\n") : "";
const scoreText = (row) =>
  row.score == null && !row.letter
    ? "chưa có điểm"
    : `${row.score ?? "?"} (${row.letter ?? "?"})`;

function sessionLine(row, withDay = true) {
  const when = withDay ? `${row.weekday}, ${dayText(row.day)}, ` : "";
  const room =
    row.room === "Trực tuyến"
      ? `học trực tuyến${row.link ? ` (${row.link})` : ""}`
      : row.room === "Chưa xếp phòng"
        ? "chưa xếp phòng"
        : `phòng ${row.room.replace(/^phòng /i, "")}`;
  const left =
    row.kind === "Thi" && row.daysFromToday > 0
      ? `, còn ${row.daysFromToday} ngày`
      : "";
  return `${when}${row.time}: ${row.kind === "Thi" ? "thi " : ""}${row.subject}, ${room}${row.teacher ? `, giảng viên ${row.teacher}` : ""}${left}${row.ended ? " (đã qua)" : ""}`;
}

function countText(rows) {
  const exams = rows.filter((row) => row.kind === "Thi").length;
  return [
    rows.length > exams ? `${rows.length - exams} buổi học` : "",
    exams ? `${exams} buổi thi` : "",
  ]
    .filter(Boolean)
    .join(" và ");
}

const DAY_PARTS = { sang: "Sáng", chieu: "Chiều", toi: "Tối" };

// "tôi" and "tối" fold to the same word, so the accented text decides.
function dayPartIn(message, q) {
  if (/tối (?:nay|mai|qua|thứ|hôm)/i.test(message)) return DAY_PARTS.toi;
  const word = /\b(sang|chieu) (?:nay|mai|qua|thu|hom|chu)\b/.exec(q)?.[1];
  return word ? DAY_PARTS[word] : null;
}

function renderSchedule(result, q, part) {
  if (result.error) return result.error;
  const oneDay = result.from === result.to;
  const when = oneDay
    ? `${result.weekday}, ${dayText(result.from)}`
    : result.days
      ? result.days.map(dayText).join(", ")
      : `Từ ${dayText(result.from)} đến ${dayText(result.to)}`;
  const subject = result.query ? ` môn ${result.query}` : "";
  const gaps = result.missingWeeks
    ? `Chưa có dữ liệu lịch các tuần bắt đầu từ ${result.missingWeeks.map(dayText).join(", ")}.`
    : "";
  if (/\b(?:tiep theo|sap toi|gan nhat)\b/.test(q) && !result.days)
    return result.next
      ? `Buổi sắp tới${subject}: ${sessionLine(result.next)}.`
      : `Không còn buổi nào${subject} trong lịch đã tải.`;
  if (!result.totalFound)
    return [`${when}: không có lịch học hay lịch thi${subject}.`, gaps]
      .filter(Boolean)
      .join("\n");
  const remaining = /\bcon\b/.test(q) && result.query;
  const rows = remaining
    ? result.items.filter((row) => !row.ended)
    : result.items;
  if (remaining && !rows.length)
    return `Môn ${result.query} không còn buổi nào trong lịch đã tải.`;
  const total = remaining ? rows.length : result.totalFound;
  const count =
    total > rows.length
      ? `${total} buổi, dưới đây là ${rows.length} buổi đầu`
      : countText(rows);
  const free = result.daysWithoutClass ?? [];
  const asksFree = /\b(?:ranh|trong|nghi)\b/.test(q) && !oneDay;
  return [
    part && oneDay && rows.every((row) => row.session && row.session !== part)
      ? `Buổi ${part.toLowerCase()} không có lịch.`
      : "",
    asksFree
      ? free.length
        ? `Ngày trống lịch: ${free.map((day) => day.replace(/(\d{4})-(\d\d)-(\d\d)/, "$3/$2/$1")).join(", ")}.`
        : "Khoảng này không có ngày nào trống lịch."
      : "",
    list(
      remaining ? `Môn ${result.query} còn ${count}:` : `${when} có ${count}:`,
      rows.map((row) => sessionLine(row, !oneDay))
    ),
    gaps,
  ]
    .filter(Boolean)
    .join("\n");
}

function renderExams(result, q) {
  if (result.error) return result.error;
  const upcoming = result.exams.filter((row) => row.status === "sắp thi");
  const past = result.exams.filter((row) => row.status !== "sắp thi");
  const subject = result.query ? ` môn ${result.query}` : "";
  const range = result.from
    ? result.from === result.to
      ? ` ngày ${dayText(result.from)}`
      : ` từ ${dayText(result.from)} đến ${dayText(result.to)}`
    : "";
  if (!result.exams.length)
    return `Không có lịch thi${subject}${range} trong lịch đã tải.`;
  if (/\b(?:next|tiep theo|gan nhat)\b/.test(q) && upcoming.length)
    return `Buổi thi gần nhất: ${sessionLine(upcoming[0])}.`;
  const onlyUpcoming = /\b(?:con|sap|sau|toi)\b/.test(q) && !result.query;
  const parts = [
    upcoming.length
      ? list(
          `Còn ${result.upcomingCount} buổi thi${subject}${range}:`,
          upcoming.map((row) => sessionLine(row))
        )
      : `Không còn buổi thi nào sắp tới${subject}${range} trong lịch đã tải.`,
    onlyUpcoming || !past.length
      ? ""
      : list(
          result.query || range ? "Đã thi:" : "Các buổi thi gần đây:",
          past.reverse().map((row) => sessionLine({ ...row, ended: false }))
        ),
  ];
  if (!upcoming.length && past.length && !onlyUpcoming) parts.shift();
  return parts.filter(Boolean).join("\n");
}

function banText(row, currentSemester) {
  if (row.percent == null) return "";
  if (row.banned) return "quá 50% nên bị cấm thi";
  if (row.semester !== currentSemester) return "không bị cấm thi";
  return row.periodsLeftBeforeBan
    ? `chưa bị cấm thi, còn được vắng tối đa ${row.periodsLeftBeforeBan} tiết`
    : "chưa bị cấm thi, nhưng vắng thêm 1 tiết nữa là bị cấm";
}

const absenceLine = (row, current) =>
  row.absentPeriods
    ? `${row.subjectName}: vắng ${row.absentPeriods}/${row.totalPeriods} tiết${row.percent == null ? "" : ` (${row.percent}%)`}, ${row.excused + row.unexcused} buổi (${row.excused} có phép, ${row.unexcused} không phép); ${banText(row, current)}`
    : `${row.subjectName}: không vắng tiết nào`;

function renderAttendance(results, q) {
  const [first] = results;
  if (!first.loaded) return first.message;
  const rows = results.flatMap((result) => result.items);
  if (!rows.length) return "Không có dữ liệu điểm danh khớp với câu hỏi.";
  const missed = rows
    .filter((row) => row.absentPeriods > 0)
    .sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0));
  const current = first.currentSemester;
  if (first.query)
    return rows.map((row) => `${absenceLine(row, current)}.`).join("\n");
  const where = first.semesters.length
    ? `Kỳ ${first.semesters.join(", ")}`
    : "Tất cả các kỳ";
  if (!missed.length) return `${where}: bạn không vắng tiết nào.`;
  if (/\bnhieu nhat\b/.test(q))
    return `${where}, môn vắng nhiều nhất là ${absenceLine(missed[0], current)}.`;
  const banned = missed.filter((row) => row.banned);
  const verdict = /\b(?:cam thi|nguy co|sap)\b/.test(q)
    ? banned.length
      ? `Bị cấm thi vì vắng quá 50%: ${banned.map((row) => row.subjectName).join(", ")}.`
      : "Chưa có môn nào bị cấm thi vì vắng quá 50% số tiết."
    : "";
  return [
    verdict,
    list(
      `${where}, bạn vắng ${missed.reduce((sum, row) => sum + row.absentPeriods, 0)} tiết ở ${missed.length} môn:`,
      missed.map((row) => absenceLine(row, current))
    ),
  ]
    .filter(Boolean)
    .join("\n");
}

function renderLecturers(names, results) {
  return names
    .map((name) => {
      const own = results.filter((result) => result.query === name);
      const found = [
        ...new Set(
          own.flatMap((result) => [
            ...(result.items ?? []).map((row) => row.lecturer ?? row.teacher),
            ...(result.pastTeachers ?? []),
          ])
        ),
      ].filter(Boolean);
      return found.length
        ? `Giảng viên môn ${name}: ${found.join(", ")}.`
        : `Dữ liệu đã tải không có tên giảng viên môn ${name}.`;
    })
    .join("\n");
}

function courseLine(row) {
  if (row.isPending && row.score == null)
    return `${row.subject}: đang chờ điểm (${row.credits} tín chỉ, kỳ ${semesterName(row.semester)})${row.avgProcess != null ? `, điểm quá trình ${row.avgProcess}` : row.processEstimate != null ? `, điểm quá trình tạm tính từ các điểm đã có là ${row.processEstimate}` : ""}`;
  const parts = [
    `${row.subject}: ${scoreText(row)}, ${/^F/.test(row.letter ?? "") ? "chưa đạt" : "đạt"}`,
    `${row.credits} tín chỉ`,
    `kỳ ${semesterName(row.semester)}`,
  ];
  if (row.avgProcess != null) parts.push(`điểm quá trình ${row.avgProcess}`);
  if (row.exam1 != null) parts.push(`thi ${row.exam1}`);
  if (row.exam2 != null) parts.push(`thi lần 2 ${row.exam2}`);
  if (row.previousSummary?.length)
    parts.push(
      `đã học ${row.previousSummary.length + 1} lần, lần trước ${row.previousSummary.map((item) => `${scoreText(item)} kỳ ${semesterName(item.semester)}`).join("; ")}`
    );
  return `${parts.join(", ")}${row.excluded ? ", không tính GPA" : ""}`;
}

const semesterLine = (row) =>
  `Kỳ ${row.semester}: GPA ${row.gpa ?? "chưa có"}${row.inProgress ? " (chưa đủ điểm)" : row.rank ? ` (${row.rank})` : ""}, điểm rèn luyện ${row.trainingPoint ?? "chưa có"}${row.trainingRank ? ` (${row.trainingRank})` : ""}`;

function renderExtremes(result, highest) {
  const rows = (highest ? result.stats?.highest : result.stats?.lowest) ?? [];
  if (!rows.length) return "Chưa có môn nào có điểm khớp với câu hỏi.";
  const where = result.semesters ? ` kỳ ${result.semesters.join(", ")}` : "";
  return `Môn điểm ${highest ? "cao" : "thấp"} nhất${where}: ${rows.map((row) => `${row.subject} ${scoreText(row)}, ${row.credits} tín chỉ`).join("; ")}.`;
}

function renderSemesters(result, wantsList) {
  const lines = (result.askedSemesters ?? []).map(
    (row) => `${semesterLine(row)}.`
  );
  if (wantsList && result.items.length)
    lines.push(
      list(
        `${result.totalFound} môn, ${result.stats.totalCredits} tín chỉ:`,
        result.items.map((row) => `${row.subject}: ${scoreText(row)}`)
      )
    );
  return lines.join("\n");
}

function renderTrend(result, q) {
  if (!result.hasData) return result.message;
  const training = /\bren luyen\b/.test(q);
  const valueOf = (row) => (training ? row.trainingPoint : numberOf(row.gpa));
  const rows = result.semesters.filter(
    (row) => valueOf(row) !== null && (training || !row.inProgress)
  );
  if (!rows.length) return null;
  const label = training ? "điểm rèn luyện" : "GPA";
  const extreme = /\b(cao|thap|tot|te|kem) nhat\b/.exec(q)?.[1];
  if (extreme) {
    const values = rows.map(valueOf);
    const highest = /cao|tot/.test(extreme);
    const value = highest ? Math.max(...values) : Math.min(...values);
    return `Kỳ có ${label} ${highest ? "cao" : "thấp"} nhất: ${rows
      .filter((row) => valueOf(row) === value)
      .map((row) => row.semester)
      .join(", ")} với ${training ? value : value.toFixed(2)}.`;
  }
  if (training && !/\bcac ky\b|\btung ky\b/.test(q))
    return `Điểm rèn luyện gần nhất: ${rows[0].trainingPoint}${rows[0].trainingRank ? ` (${rows[0].trainingRank})` : ""}, kỳ ${rows[0].semester}.`;
  return list(
    training ? "Điểm rèn luyện các kỳ:" : "GPA các kỳ:",
    result.semesters.map((row) => semesterLine(row))
  );
}

function renderDebts(result, { pending, failed, retaken, semesters }) {
  const inScope = (row) =>
    !semesters.length || semesters.includes(row.semester);
  const parts = [];
  if (failed) {
    const rows = [
      ...(result.failed ?? []).filter(inScope),
      ...(semesters.length
        ? (result.failedOutsideGpa ?? []).filter(inScope)
        : (result.failedOutsideGpa ?? [])
      ).map((row) => ({ ...row, outside: true })),
    ];
    parts.push(
      rows.length
        ? list(
            `Môn chưa đạt (${rows.length}):`,
            rows.map(
              (row) =>
                `${row.subject}: ${scoreText(row)}, ${row.credits} tín chỉ${row.outside ? ", không tính GPA" : ""}`
            )
          )
        : "Bạn không có môn nào chưa đạt."
    );
  }
  if (pending)
    parts.push(
      result.pending?.length
        ? list(
            `Môn chưa có điểm (${result.pendingCount}):`,
            result.pending.map(
              (row) =>
                `${row.subject}: ${row.credits} tín chỉ, ${row.exam ? (row.exam.done ? `đã thi ${dayText(row.exam.day)}` : `thi ngày ${dayText(row.exam.day)}`) : "chưa thấy lịch thi"}`
            )
          )
        : "Không có môn nào đang chờ điểm."
    );
  if (retaken)
    parts.push(
      result.alreadyRetaken?.length
        ? list(
            `Môn đã học hơn một lần (${result.alreadyRetaken.length}):`,
            result.alreadyRetaken.map(
              (row) =>
                `${row.subject}: ${row.reason}, ${row.attempts} lần, cao nhất ${row.bestLetter ?? "chưa có điểm"}`
            )
          )
        : "Bạn chưa học lại hay học cải thiện môn nào."
    );
  return parts.join("\n");
}

function renderCredits(progress, summary, wants) {
  const lines = [];
  if (progress?.loaded) {
    if (wants.total)
      lines.push(
        `Ngành ${[progress.major, progress.specialization].filter(Boolean).join(", chuyên ngành ")}: ${progress.totalRequiredCredits} tín chỉ tính GPA và ${progress.nonGpaCredits} tín chỉ GDTC, GDQP, tổng ${progress.totalProgramCredits}.`
      );
    if (wants.left || wants.earned)
      lines.push(
        `Bạn đã tích lũy ${progress.completedCredits}/${progress.totalRequiredCredits} tín chỉ (${progress.percentageCompleted}), còn thiếu ${progress.remainingCredits} tín chỉ, chưa kể GDTC và GDQP.`
      );
    if (wants.courses)
      lines.push(
        progress.remainingCourses.length
          ? list(
              `Môn trong chương trình chưa học hoặc chưa đạt (${progress.remainingCoursesCount}):`,
              progress.remainingCourses.map(
                (row) =>
                  `${row.name}: ${row.credits} tín chỉ, ${row.mandatory ? "bắt buộc" : "tự chọn"}, ${row.status}`
              )
            )
          : "Không còn môn nào trong chương trình mà bạn chưa học."
      );
  } else if (wants.left || wants.total || wants.courses)
    return progress?.message ?? null;
  if (summary?.loaded && wants.earned && !progress?.loaded)
    lines.push(`Bạn đã tích lũy ${summary.accumulatedCredits} tín chỉ.`);
  if (summary?.loaded && wants.retaken)
    lines.push(
      `Tín chỉ đã phải học lại vì trượt: ${summary.retakeCredits}, không kể học cải thiện.`
    );
  if (summary?.loaded && wants.debt)
    lines.push(`Tín chỉ đang nợ: ${summary.debtCredits}.`);
  return lines.join("\n");
}

function renderSummary(result, wants) {
  if (!result.loaded) return result.message;
  const lines = [];
  if (wants.gpa)
    lines.push(
      `GPA tích lũy của bạn là ${result.officialGpa ?? result.computedGpa}, loại ${result.rank}, trên ${result.gpaCredits} tín chỉ tính GPA${result.officialGpa10 != null ? `. Theo thang 10 là ${result.officialGpa10}` : ""}.`
    );
  if (wants.year)
    lines.push(
      `Theo ${result.accumulatedCredits} tín chỉ tích lũy, bạn là sinh viên năm thứ ${result.studyYear}.`
    );
  if (wants.warning && result.warningCheck)
    lines.push(
      `Xét theo kỳ ${result.warningCheck.semester}, bạn ${result.warningCheck.atRisk ? "có nguy cơ" : "chưa thuộc diện"} bị cảnh báo học tập (${result.warningCheck.conditionsMet}/3 điều kiện). GPA tích lũy hiện là ${result.officialGpa ?? result.computedGpa}.`
    );
  const award = result.scholarshipCheck;
  if (wants.scholarship && award?.meetsBasicConditions != null)
    lines.push(
      `Kỳ ${award.semester}: GPA ${award.semesterGpa}, rèn luyện ${award.trainingPoint}, ${award.credits} tín chỉ, nên ${award.meetsBasicConditions ? `đạt mức học bổng loại ${award.level}` : "chưa đạt điều kiện học bổng"}.`,
      `App chưa kiểm tra được: ${award.notChecked.join(", ")}.`
    );
  return lines.join("\n");
}

function lettersIn(message, q) {
  const upper = message.matchAll(/(?<![\p{L}\d])([ABCDF]\+?)(?![\p{L}\d+])/gu);
  const lower = q.matchAll(/\b(?:diem|bi|duoc|dat) ([abcdf]\+?)(?![\w+])/g);
  const letters = new Set(
    [...upper, ...lower].map((match) => match[1].toUpperCase())
  );
  if (letters.has("F")) letters.add("F+");
  return [...letters];
}

const RANKS = [
  ["Xuất sắc", /\bxuat sac\b/, 3.6],
  ["Giỏi", /\bgioi\b/, 3.2],
  ["Khá", /\bkha\b(?! nang)/, 2.5],
];
const rankAsked = (q) => RANKS.find(([, words]) => words.test(q));

const GRADES_IN_TEXT =
  /(?<![\p{L}\d])([ABCDF]\+?)(?![\p{L}\d+])|\b(?:duoc|dat|len|deu|toan)\s+(?:diem\s+)?([abcdf]\+?|\d+(?:[.,]\d+)?)(?![\p{L}\d+]|[.,]\d| (?:mon|tin|lan))/gu;

// Where the question mentions a course: its longest run of words.
function mentionOf(text, name) {
  const words = fold(name).match(/[a-z0-9+#]+/g) ?? [];
  for (let size = words.length; size >= 1; size--)
    for (let i = 0; i + size <= words.length; i++) {
      const at = text.indexOf(words.slice(i, i + size).join(" "));
      if (at >= 0) return at;
    }
  const initials = words.map((word) => word[0]).join("");
  return text.indexOf(initials);
}

// Accents are dropped but letter case is kept, so "A" stays a grade.
const plain = (message) =>
  String(message)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("đ", "d")
    .replaceAll("Đ", "D")
    .replace(/\btri[eế]t\b(?! h)/gi, "triet hoc")
    .replace(/\s+/g, " ");

function simulationCalls(message, q, data, named) {
  if (!data?.subjects?.length && !/\bqua trinh\b/.test(q)) return null;
  if (/\b(?:hoc bong|vi sao|tai sao|canh bao|ren luyen)\b/.test(q)) return null;
  const text = plain(message);
  const simulate = (args) => [{ name: "simulate_gpa", arguments: args }];
  const grades = [...text.matchAll(GRADES_IN_TEXT)].map((match) => ({
    at: match.index,
    value: (match[1] ?? match[2]).toUpperCase().replace(",", "."),
  }));
  const gradeArgs = (value) =>
    /\d/.test(value) ? { score: Number(value) } : { letterGrade: value };
  const letter = grades.find(({ value }) => /[A-F]/.test(value))?.value;
  const passing = /\bqua (?:mon|duoc)\b|\bde qua\b/.test(q) ? "D" : undefined;
  const target = letter ?? passing;

  const process =
    /\bqua trinh (?:la |duoc |cua tao )?(\d+(?:[.,]\d+)?)/.exec(q) ??
    /\b(\d+(?:[.,]\d+)?) (?:diem )?qua trinh\b/.exec(q);
  const exam = /\bthi (?:duoc |dat )?(\d+(?:[.,]\d+)?)\b/.exec(q);
  if (process && /\bthi\b|\bcuoi ky\b|\blen\b/.test(q))
    return simulate({
      scope: "exam",
      processScore: Number(process[1].replace(",", ".")),
      ...(exam ? { examScore: Number(exam[1].replace(",", ".")) } : {}),
      ...(target ? { targetGrade: target } : {}),
    });
  if (
    named.length === 1 &&
    /\bthi\b/.test(q) &&
    /\b(?:can|phai|thi) (?:thi |duoc |dat |it nhat )*(?:may|bao nhieu)(?! (?:mon|buoi|lan))/.test(
      q
    )
  )
    return simulate({
      scope: "exam",
      courseQuery: named[0].courseId || named[0].subjectName,
      targetGrade: target ?? "D",
    });
  // "thì" and "thi" fold to the same word.
  const examVerb = /[à-ỹđ]/i.test(message)
    ? /(?:^|\s)thi(?=\s)/i.test(message)
    : /\bthi (?!gpa|tao|co|duoc|sao|len|bao|tong|toi|minh)/.test(q);
  if (named.length === 1 && examVerb && /\bthi\b.*\b(?:duoc|dat)\b/.test(q)) {
    const score = grades.find(({ value }) => /\d/.test(value));
    return score &&
      (isHypothetical(q, named) ||
        /\btong ket\b|\bhoc phan\b|\b(?:qua|dau)\b.*\bkhong\b/.test(q))
      ? simulate({
          scope: "exam",
          courseQuery: named[0].courseId || named[0].subjectName,
          examScore: Number(score.value),
        })
      : null;
  }

  const goal =
    /\bgpa (?:len |duoc |dat |tich luy |toi )*([1-4](?:[.,]\d+)?)\b/.exec(q) ??
    /\b(?:len|dat|duoc) (?:duoc )?([1-4][.,]\d+)\b/.exec(q);
  const rank = rankAsked(q);
  if (
    !named.length &&
    (!letter || /\b(?:may|bao nhieu) (?:mon |diem |con )?[a-d]\b/.test(q)) &&
    !/\btin\b/.test(q) &&
    (!/\bky (?:nay|sau|toi)\b/.test(q) ||
      /\b(?:can|muon|phai (?:duoc|dat)|ra truong|tot nghiep|bang (?:gioi|kha|xuat sac))\b/.test(
        q
      )) &&
    (goal || rank) &&
    (isHypothetical(q, named) || /\bkhong\b/.test(q)) &&
    (goal
      ? /\b(?:muon|len|dat|can|toi)\b/
      : /\b(?:muon|len|dat|can|ra truong|tot nghiep|bang)\b/
    ).test(q)
  )
    return [
      {
        name: "plan_gpa",
        arguments: {
          target: goal ? Number(goal[1].replace(",", ".")) : rank[2],
        },
      },
    ];

  const isAssumed =
    isHypothetical(q, named) ||
    /\b(?:them|con lai)\b/.test(q) ||
    (named.length > 0 && grades.length > 0 && /\bgpa\b/.test(q));
  if (!isAssumed) return null;
  if (/\bnen\b/.test(q)) return null;

  const extra = /\b(\d{1,3}) tin\b/.exec(q);
  if (extra && letter && !named.length)
    return simulate({ extraCredits: Number(extra[1]), letterGrade: letter });
  const term =
    /\bky nay\b.*?\b([0-4](?:[.,]\d+)?)\b(?! mon)/.exec(q) ??
    /\bgpa ky (?:nay )?(?:duoc |la |dat )?([0-4](?:[.,]\d+)?)\b/.exec(q);
  if (term && /\bgpa\b/.test(q) && !letter && !named.length)
    return simulate({ semesterGpa: Number(term[1].replace(",", ".")) });
  if (
    letter &&
    !named.length &&
    new Set(grades.map(({ value }) => value)).size === 1 &&
    /\b(?:con lai|cho diem|chua co diem|ky nay)\b/.test(q) &&
    /\b(?:toan|deu|tat ca|het|ca \d mon)\b/.test(q)
  )
    return simulate({ scope: "currentSemester", letterGrade: letter });

  if (named.length && grades.length && !examVerb) {
    const lower = text.toLowerCase();
    const courses = named.map((row) => {
      const at = mentionOf(lower, row.subjectName);
      const grade =
        named.length === 1 && grades.length === 1
          ? grades[0]
          : at >= 0 && grades.find((item) => item.at > at);
      return grade
        ? {
            courseQuery: row.courseId || row.subjectName,
            ...gradeArgs(grade.value),
          }
        : null;
    });
    const mentioned = q
      .split(/\b(?:thi (?:gpa|tao|co|duoc|sao|len|bao|tong|toi|minh)|gpa)\b/)[0]
      .split(/\b(?:va|voi|cung)\b|,/)
      .filter((part) => part.trim()).length;
    return courses.every(Boolean) && mentioned <= courses.length
      ? simulate({ scope: "multi_course", courses })
      : null;
  }

  return null;
}

function renderPlan(result, q) {
  if (result.error) return result.error;
  if (result.achieved)
    return `GPA hiện tại ${result.currentGpa} đã đạt mức ${result.target}.`;
  const lines = [];
  const atGraduation = /\b(?:ra truong|tot nghiep|bang|cuoi)\b/.test(q);
  const { graduationPlan: grad, currentSemesterPlan: term } = result;
  const past = result.pastImprovementPlan;
  if (grad)
    lines.push(
      grad.possibleWithoutImprovingPast
        ? `Vẫn có thể ra trường với GPA ${result.target} (${result.targetRank}): ${grad.remainingCredits} tín chỉ còn lại phải trung bình từ ${grad.averageNeededOverRemaining}/4. GPA hiện tại là ${result.currentGpa}, tối đa khi ra trường là ${grad.maxFinalGpa}.`
        : `Chỉ với ${grad.remainingCredits} tín chỉ còn lại thì không thể ra trường với GPA ${result.target}: tối đa là ${grad.maxFinalGpa}. Phải học cải thiện thêm môn cũ.`
    );
  else
    lines.push(
      `GPA hiện tại là ${result.currentGpa}, mục tiêu ${result.target}.`
    );
  if (term && !atGraduation)
    lines.push(
      term.possibleInCurrentSemester
        ? `Để đạt ngay kỳ này, ${term.pendingCoursesCount} môn chờ điểm phải trung bình từ ${term.neededSemesterGpa}/4. Nếu các môn khác được B+ thì cần ít nhất ${term.minACoursesIfOthersBPlus} môn A.`
        : `Ngay kỳ này thì chưa đạt được: ${term.pendingCoursesCount} môn chờ điểm đều A cũng chỉ lên ${term.maxPossibleCumulativeGpa}.`
    );
  if (past?.possible && past.suggestions?.length)
    lines.push(
      list(
        `Cách khác là học lại hoặc cải thiện môn cũ, đủ các môn sau thì GPA khoảng ${past.projectedGpa}:`,
        past.suggestions.map(
          (row) =>
            `${row.subject}: từ ${row.currentPoint4}/4 lên ${row.improveToPoint4}, ${row.credits} tín chỉ`
        )
      )
    );
  const limit = result.retakeLimit;
  if (
    Number(result.target) >= 3.2 &&
    (limit?.overLimit || limit?.overLimitIfThoseAreRetaken)
  )
    lines.push(
      `Lưu ý: ${limit.overLimit ? `bạn đã học lại ${limit.retakenCredits} tín chỉ` : `học lại ${limit.failedNotYetRetaken.join(", ")} thì tổng là ${limit.creditsIfThoseAreRetaken} tín chỉ học lại`}, vượt mốc ${limit.limitCredits}, nên dù đủ GPA thì bằng Giỏi hoặc Xuất sắc vẫn bị hạ một bậc.`
    );
  return lines.join("\n");
}

function renderSimulation([result], q) {
  if (result.tool === "plan_gpa") return renderPlan(result, q);
  const lines =
    result.scope === "multi_course" && !result.partialErrors
      ? [
          `GPA tích lũy từ ${result.currentGpa} thành ${result.projectedGpa} (${result.projectedRank}), trên ${result.gpaCreditsAfter} tín chỉ tính GPA.`,
          ...result.items.map(
            (row) =>
              `- ${row.subject}, ${row.credits} tín chỉ: ${row.oldLetter} thành ${row.newLetter}`
          ),
        ]
      : formatToolResultToFacts(result);
  const rank = rankAsked(q);
  const projected = numberOf(result.projectedGpa);
  if (rank && projected !== null)
    lines.push(
      `Mức ${rank[0]} cần từ ${rank[2].toFixed(2)}, nên ${projected >= rank[2] ? "đạt" : "chưa đạt"}.`
    );
  return lines.join("\n");
}

// [lowest score, point, letter], best first.
const bandOf = (letter) => GRADE_BANDS.findIndex((band) => band[2] === letter);
const lowestOf = (letter) => GRADE_BANDS[bandOf(letter)][0];
const highestOf = (letter) =>
  bandOf(letter) ? GRADE_BANDS[bandOf(letter) - 1][0] - 0.01 : 10;

const COURSE_PHRASE =
  /\bmon ((?:(?!(?:nao|gi|hoc|thi|dang|con|chua|bi|duoc|diem|cao|thap|tao|minh|em|toi|no|truot|cho|co|trong|dat|da|ky|hom|tot|kem|te|nhieu|it|phai|sap|day|tu|deu|duoi|tren|cua|may|bao|qua|la|vang|nghi|khong|roi|nua|nay|vay|bat|tinh|deu|de|ma)\b)[a-z]{2,} ?)+)/;

// Questions whose data is certain: the calls to run and how to word the result.
// Anything unclear returns null and goes to the planner.
export async function routeQuestion(message, loadAcademic, now) {
  const q = normalizeQuery(message).replace(/\s+/g, " ").trim();
  const personal = PERSONAL.test(q);
  if (NOT_OWN_DATA.test(q)) return null;
  const rule = ruleAnswer(message);
  if (rule)
    return {
      calls: [
        {
          name: "search_regulations",
          arguments: { query: ruleTitle(rule.id) },
        },
      ],
      sourceId: rule.id,
      render: () => rule.text,
    };
  if (FOLLOW_UP.test(q) || (RULES.test(q) && !personal)) return null;
  let data = null;
  try {
    data = await loadAcademic?.();
  } catch {
    return null;
  }
  if (/\bky (?:do|kia)\b/.test(q) && !resolveSemesters(message, data).length)
    return null;
  const subjects = data?.subjects ?? [];
  let named = coursesNamedIn(q, subjects).slice(0, 4);
  if (!named.length) {
    const phrase = COURSE_PHRASE.exec(q)?.[1].trim();
    if (phrase) {
      const found = matchCourses(subjects, phrase);
      const whole = found.filter((row) =>
        ` ${fold(row.subjectName)} `.includes(` ${phrase} `)
      );
      named = whole.length ? whole : found;
      if (!named.length || named.length > 4) return null;
    }
  }
  const names = named.map((row) => row.subjectName);
  const hypothetical = isHypothetical(q, named);
  const topics = [];
  const add = (calls, render) => topics.push({ calls, render });
  const call = (name, args = {}) => ({ name, arguments: args });

  const dates = resolveDates(message, now);
  const part = dayPartIn(message, q);
  const examText = normalizeQuery(String(message).replace(/ thì(?= )/gi, ""));
  const examWord =
    /(?:^|\s)thi(?=[\s?.,!]|$)/i.test(message) && /[à-ỹđ]/i.test(message);
  const scores = /\b(?:diem|qua chua|gpa)\b/.test(q);
  const attendance =
    /\b(?:vang|nghi|bung|cup|diem danh|chuyen can|cam thi)\b/.test(q) &&
    !/\d+ ?(?:%|phan tram)/.test(q) &&
    /\b(?:may|bao nhieu|nao|chua|so buoi|co bi|nguy co|sap)\b/.test(q) &&
    !/\b(?:lich(?! su)|tru|quy dinh|tet|le|phep|xin|om|benh|thu tuc|the nao|tinh sao|qua (?:bao nhieu|may))\b/.test(
      q
    ) &&
    !dates;
  const asksExam =
    !hypothetical &&
    !/\bdiem thi\b/.test(q) &&
    !attendance &&
    (EXAM_QUESTION.test(examText) ||
      (examWord &&
        (dates ||
          (named.length &&
            /\b(?:hom nao|khi nao|bao gio|may gio|ngay nao|o dau|phong nao)\b/.test(
              q
            ))))) &&
    !/\bcam thi\b/.test(q) &&
    !RULES.test(q);
  const asksClass =
    !hypothetical &&
    !asksExam &&
    !attendance &&
    (dates
      ? /\b(?:hoc|lich|tiet|buoi|phong|truong|ranh|trong|nghi|thi)\b/.test(q) &&
        !scores &&
        !/\b(?:tin|tin chi|hoc phi|dang ky|nop|dong|hoc lai|nghi (?:hoc|tet|le|he)|tet\b.*\bnghi|xin)\b/.test(
          q
        )
      : named.length
        ? /\bcon (?:may|bao nhieu) (?:buoi|tiet)|\bhoc (?:phong|o dau|luc|ngay|hom|thu)|\blich hoc\b/.test(
            q
          )
        : /\b(?:buoi|tiet|lich)(?: hoc)? (?:tiep theo|sap toi|gan nhat)\b/.test(
            q
          ));

  if (asksExam) {
    const calls = names.length
      ? names.map((courseQuery) => call("search_exams", { courseQuery }))
      : [call("search_exams")];
    add(calls, (results) =>
      results.map((result) => renderExams(result, q)).join("\n")
    );
  } else if (asksClass) {
    const base =
      !dates && !names.length
        ? {
            from: formatYMDLocal(now),
            to: formatYMDLocal(new Date(now.getTime() + 60 * 86400000)),
          }
        : {};
    const calls = names.length
      ? names.map((courseQuery) =>
          call("get_schedule", {
            courseQuery,
            ...(dates ? {} : { type: "class" }),
          })
        )
      : [call("get_schedule", base)];
    add(calls, (results) =>
      results.map((result) => renderSchedule(result, q, part)).join("\n")
    );
  }

  if (attendance)
    add(
      names.length
        ? names.map((courseQuery) => call("get_attendance", { courseQuery }))
        : [
            call(
              "get_attendance",
              /\btu truoc\b|\bcac ky\b|\btat ca\b/.test(q)
                ? { semester: "all" }
                : {}
            ),
          ],
      (results) => renderAttendance(results, q)
    );

  if (LECTURER_WORDS.test(q) && names.length && !asksExam && !asksClass)
    add(
      names.flatMap((courseQuery) => [
        call("get_schedule", { courseQuery }),
        call("get_attendance", { courseQuery }),
      ]),
      (results) => renderLecturers(names, results)
    );

  const simulation = simulationCalls(message, q, data, named);
  if (simulation && !topics.length)
    return finish([
      {
        calls: simulation,
        render: (results) => renderSimulation(results, q),
      },
    ]);
  const ruleQuestion = RULES.test(q);
  // aiDirect words these two.
  if (/\bso sanh\b/.test(q) && resolveSemesters(message, data).length === 2)
    add([call("get_learning_trend")], () => null);
  if (
    personal &&
    /\bha (?:bac|bang|hang)\b/.test(q) &&
    !/\bbao nhieu tin\b|\bcai thien\b/.test(q)
  )
    add([call("get_academic_summary")], () => null);
  if (
    /\bhoc bong\b/.test(q) &&
    personal &&
    /\bco (?:duoc|du|dat)\b|\bdu dieu kien\b/.test(q) &&
    !/\bky (?:nay|sau|toi)\b|\d/.test(q) &&
    !hypothetical
  )
    add([call("get_academic_summary")], ([result]) =>
      renderSummary(result, { scholarship: true })
    );
  if (
    /\bcanh bao\b/.test(q) &&
    personal &&
    /\b(?:co bi|bi|nguy co)\b/.test(q) &&
    !/\d|\bkhi nao\b|\bbao nhieu\b/.test(q) &&
    !hypothetical
  )
    add([call("get_academic_summary")], ([result]) =>
      renderSummary(result, { warning: true })
    );
  if (
    personal &&
    !/\d/.test(q) &&
    /\b(?:tot nghiep|ra truong)\b.*\bchua\b/.test(q) &&
    /\b(?:duoc|du)\b/.test(q)
  )
    add([call("get_curriculum_progress")], ([progress]) =>
      renderCredits(progress, null, { left: true, courses: true })
    );
  if (ruleQuestion || hypothetical || attendance || asksClass)
    return finish(topics);

  if (/\bso sanh\b/.test(q)) return finish(topics);
  const semesters = resolveSemesters(message, data);
  const extreme = /\b(cao|thap|tot|te|kem)(?: diem)? nhat\b/.exec(q)?.[1];
  const wantsCourses =
    LIST.test(q) ||
    /\bdiem\b(?! (?:trung binh|ren luyen))/.test(q) ||
    /\b(?:may|bao nhieu) tin\b/.test(q) ||
    /\bhoc (?:nhung )?gi\b/.test(q);

  if (names.length) {
    if (
      /\b(?:diem|duoc (?:may|bao nhieu|[abcdf] (?:khong|chua))|co qua|qua (?:chua|mon)|dau chua|pass|truot|qua trinh|hoc may lan|bi may)\b/.test(
        q
      )
    )
      add(
        named.map((row) =>
          call("find_courses", { query: row.courseId || row.subjectName })
        ),
        (results) =>
          results
            .flatMap((result) => result.items)
            .map((row) => `${courseLine(row)}.`)
            .join("\n")
      );
    return finish(topics);
  }
  if (asksExam) return finish(topics);

  const letters = lettersIn(message, q);
  if (
    /\bky nao\b/.test(q) ||
    (/\b(?:cac|tung) ky\b/.test(q) && !semesters.length)
  ) {
    if (
      /\b(?:gpa|ren luyen|diem trung binh)\b|\bky nao\b.*\bhoc\b.* nhat\b/.test(
        q
      ) &&
      !/\bmon\b/.test(q)
    )
      add([call("get_learning_trend")], ([result]) => renderTrend(result, q));
    return finish(topics);
  }
  if (/\b(?:tu|la|bang) (?:may|bao nhieu)\b/.test(q) && letters.length)
    return finish(topics);
  if (letters.length && (COUNT.test(q) || LIST.test(q))) {
    const below = /\btro xuong\b|\bduoi\b/.test(q);
    const above = /\btro len\b|\btren\b/.test(q);
    const heading =
      below || above
        ? `${letters[0]} trở ${below ? "xuống" : "lên"}`
        : letters.join(", ");
    add(
      [
        call(
          "find_courses",
          below
            ? { maxScore: highestOf(letters[0]) }
            : above
              ? { minScore: lowestOf(letters[0]) }
              : { letterGrade: letters.join(",") }
        ),
      ],
      ([result]) => {
        const counted = result.items.filter((row) => !row.excluded).length;
        const extra = result.totalFound - counted;
        return result.totalFound
          ? list(
              `Bạn có ${counted ? `${counted} môn tính GPA` : ""}${counted && extra ? " và " : ""}${extra ? `${extra} môn không tính GPA` : ""} được ${heading}:`,
              result.items.map(
                (row) =>
                  `${row.subject}: ${scoreText(row)}${row.excluded ? ", không tính GPA" : ""}`
              )
            )
          : `Không có môn nào được ${heading}.`;
      }
    );
    return finish(topics);
  }
  if (/\bmon nao\b.*\b(?:duoc|dat) 10\b/.test(q)) {
    add([call("find_courses", { minScore: 10 })], ([result]) =>
      result.totalFound
        ? list(
            `Có ${result.totalFound} môn được 10 điểm:`,
            result.items.map((row) => row.subject)
          )
        : "Không có môn nào được 10 điểm."
    );
    return finish(topics);
  }
  const bound = /\bmon\b.*\b(tren|duoi) (\d+(?:[.,]\d+)?)\b/.exec(q);
  if (bound && !/\bgpa\b|\btin\b/.test(q)) {
    const value = Number(bound[2].replace(",", "."));
    const below = bound[1] === "duoi";
    add(
      [
        call(
          "find_courses",
          below ? { maxScore: value - 0.01 } : { minScore: value + 0.01 }
        ),
      ],
      ([result]) =>
        result.totalFound
          ? list(
              `Có ${result.totalFound} môn ${below ? "dưới" : "trên"} ${value} điểm:`,
              result.items.map((row) => `${row.subject}: ${scoreText(row)}`)
            )
          : `Không có môn nào ${below ? "dưới" : "trên"} ${value} điểm.`
    );
    return finish(topics);
  }
  if (
    extreme &&
    /\b(?:mon|diem)\b/.test(q) &&
    !/\b(?:gpa|ren luyen)\b/.test(q)
  ) {
    const highest = /cao|tot/.test(extreme);
    add(
      [call("find_courses")],
      ([result]) =>
        (/\b(?:may|bao nhieu) mon\b/.test(q)
          ? `Có ${result.totalFound} môn. `
          : "") + renderExtremes(result, highest)
    );
    return finish(topics);
  }

  const debts = {
    pending: /\b(?:chua co diem|cho diem|chua thi)\b/.test(q),
    failed: /\b(?:no|truot|chua dat|chua qua)\b/.test(q),
    retaken: /\b(?:hoc|thi) lai\b/.test(q) && /\b(?:roi|da)\b/.test(q),
    semesters,
  };
  if (/\bmon\b/.test(q) && (debts.pending || debts.failed || debts.retaken)) {
    add([call("get_failed_or_pending_courses")], ([result]) =>
      renderDebts(result, debts)
    );
    return finish(topics);
  }

  const asksGpa =
    /\b(?:gpa|diem trung binh|xep loai)\b|\btong ket he 10\b/.test(q);
  const asksTraining = /\bren luyen\b/.test(q);
  if (semesters.length) {
    if (asksGpa || asksTraining || wantsCourses)
      add([call("find_courses")], ([result]) =>
        renderSemesters(result, wantsCourses)
      );
    return finish(topics);
  }
  // Remaining topics are about totals; other numbers mean a threshold or target.
  if (/\d/.test(q.replace(/\b(?:he|thang)(?: diem)? (?:10|4)\b/g, "")))
    return finish(topics);
  if (asksTraining && /\b(?:cua|tao|toi|minh|em)\b/.test(q))
    add([call("get_learning_trend")], ([result]) => renderTrend(result, q));

  const retakenCredits =
    /\bhoc lai (?:bao nhieu|may) tin\b|\btin(?: chi)?\b.*\bda hoc lai\b/.test(
      q
    );
  const wants = {
    left: /\b(?:con|thieu)(?: thieu| phai hoc| can)* (?:bao nhieu|may) (?:nua )?tin\b/.test(
      q
    ),
    total:
      (!retakenCredits &&
        /\btong (?:so |cong |bao nhieu |may |la )*tin(?! chi (?:tich|no))/.test(
          q
        )) ||
      /\bnganh\b.*\btin\b/.test(q),
    earned:
      /\btin(?: chi)?(?: \w+)? tich luy\b|\bphan tram\b.*\bchuong trinh\b|\btich luy (?:duoc )?(?:bao nhieu|may) tin\b/.test(
        q
      ),
    debt: /\bno (?:bao nhieu |may )?tin\b|\btin(?: chi)? (?:dang |con )*no\b/.test(
      q
    ),
    retaken: retakenCredits,
    courses:
      /\bmon\b.*\bchua hoc\b|\b(?:con|thieu)\b.*\bmon\b.*\b(?:chuong trinh|ra truong|tot nghiep)\b/.test(
        q
      ),
  };
  if (Object.values(wants).some(Boolean))
    add(
      [call("get_curriculum_progress"), call("get_academic_summary")],
      ([progress, summary]) => renderCredits(progress, summary, wants)
    );
  const year = /\bnam (?:thu )?may\b/.test(q);
  if (
    (asksGpa &&
      !rankAsked(q) &&
      !/\b(?:bao nhieu|may) thi\b/.test(q) &&
      /\b(?:hien tai|bay gio|bao nhieu|may|cua|tao|toi|xem|gi)\b/.test(q)) ||
    year
  )
    add([call("get_academic_summary")], ([result]) =>
      renderSummary(result, { gpa: asksGpa, year })
    );
  return finish(topics);
}

function finish(topics) {
  if (!topics.length) return null;
  return {
    calls: topics.flatMap((topic) => topic.calls),
    render(results) {
      let offset = 0;
      const parts = topics.map(({ calls, render }) => {
        const own = results.slice(offset, offset + calls.length);
        offset += calls.length;
        return own.length === calls.length && own.every(Boolean)
          ? render(own)
          : null;
      });
      return parts.every(Boolean) ? parts.join("\n") : null;
    },
  };
}

const THANKS =
  /^(?:(?:da|ok|oke|okay|vang|u|uh) )*(?:cam on|thanks?|thank you|tks)\b/;

export const isThanks = (message) => {
  const q = fold(message).trim();
  return THANKS.test(q) && q.split(/\s+/).length <= 6;
};
