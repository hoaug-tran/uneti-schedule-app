import { inferStudyIntent } from "./aiIntent.js";
import { detectMultiIntent, planExecution } from "./aiPlanner.js";
import { createToolRegistry, formatToolResultToFacts } from "./aiTools.js";
import { verifyAcademicNumbers } from "./aiVerifier.js";
import {
  simulationScore,
  isSemesterScope,
  semesterCourses,
  simulateSemester,
} from "./aiSimulation.js";
import { i18nInstance as i18n } from "../app/utils/i18n.js";
import {
  AI_LIMITS,
  AI_SYSTEM_PROMPT,
  SCHEDULE_TYPES,
} from "../app/constants.js";
import { fold, searchKnowledge, normalizeQuery } from "./aiKnowledge.js";
import {
  calculateGpa,
  gradeOfScore10,
  isGpaSubject,
} from "../app/utils/gpa.js";
import { courseKeyOf, rankOf, numberOf } from "../app/utils/format.js";
import { GRADE_BANDS } from "../app/constants.js";
import {
  vietnamNow,
  formatYMDLocal,
  weekKey,
  periodTime,
  periodSpan,
} from "../app/utils/date.js";

const fmt = (value) => Number(value).toFixed(2);

export const cleanAiText = (str) =>
  String(str ?? "")
    .replace(/[•·]/g, "-")
    .replace(/[—–]/g, "-");

export function sanitizeAiOutput(ans) {
  if (!ans || typeof ans !== "object") return ans;
  if (typeof ans.text === "string") {
    ans.text = cleanAiText(ans.text);
  }
  if (Array.isArray(ans.facts)) {
    ans.facts = ans.facts.map((f) =>
      typeof f === "string" ? cleanAiText(f) : f
    );
  }
  return ans;
}

export function validateAiQuestion(request) {
  if (
    !request ||
    typeof request !== "object" ||
    Array.isArray(request) ||
    Object.keys(request).some(
      (k) => !["message", "shareData", "requestId", "view"].includes(k)
    ) ||
    (request.view !== undefined &&
      !["schedule", "academic"].includes(request.view)) ||
    (request.requestId !== undefined &&
      (!Number.isSafeInteger(request.requestId) || request.requestId < 1)) ||
    typeof request.message !== "string" ||
    !request.message.trim() ||
    request.message.length > AI_LIMITS.QUESTION_CHARS ||
    typeof request.shareData !== "boolean"
  )
    throw new Error(i18n.t("aiInvalidQuestion"));
  if (
    /\bBearer\s+[a-zA-Z0-9._-]{12,}|\bsk-[a-zA-Z0-9_-]{16,}|(?:password|api[_ -]?key|access[_-]?token)\s*[:=]\s*\S{6,}/i.test(
      request.message
    )
  )
    throw new Error(i18n.t("aiCredentialsInQuestion"));
  return {
    message: request.message.trim(),
    shareData: request.shareData,
    view: request.view || "schedule",
  };
}

export function quickRoute(message) {
  const text = normalizeQuery(message);
  const multi = detectMultiIntent(message);
  if (multi.isMulti) return null;

  if (
    /quy che|quy dinh|ha bac|ha hang|canh bao|thoi hoc|dieu kien|hoc bong|tot nghiep|rut (mon|hoc phan)|diem qua trinh|diem thi|chung chi|diem f\+|cach tinh|cong thuc/.test(
      text
    )
  )
    return { intent: "policy" };

  if (
    /cai thien|nang diem|nang gpa|tang gpa|muc tieu|(?:can|bao nhieu|may)\s+mon|may\s+mon\s+(?:duoc\s+|dat\s+)?a\b|(?:can|bao nhieu)\s+mon\s+a\b|(?:de|lam sao|co the|muon)\s+(?:dat|duoc|len|thanh)\s*(?:gpa\s*)?[234]\b|(?:dat|duoc).*(?:gioi|kha|xuat sac)/.test(
      text
    )
  ) {
    const target = /xuat sac/.test(text)
      ? 3.6
      : /gioi/.test(text)
        ? 3.2
        : /\bkha\b/.test(text)
          ? 2.5
          : Number(
              text
                .match(/(?:gpa|muc tieu|dat|duoc|len|thanh|can)\s*(\d[.,]\d{1,2})/)?.[1]
                ?.replace(",", ".") ||
              text.match(/\b([23][.,]\d{1,2}|4(?:\.0)?)\b/)?.[1]?.replace(",", ".")
            );
    return { intent: "plan", target: Number.isFinite(target) ? target : null };
  }

  if (
    /^(?:tai sao|vi sao|sao lai|sao)\b|tai sao|vi sao|sao lai tut|tut thanh|giai thich|ngao a|sai roi|nham roi|y tao la|tao dang hoi/.test(
      text
    )
  ) {
    return { intent: "conversation" };
  }

  if (
    /neu|gia su|mo phong/.test(text) &&
    /mon|gpa|diem|(?:ky|ki) (?:nay|hien tai)/.test(text)
  )
    return { intent: "simulate" };
  if (
    (/\b(lich|mai|nay|tuan|ngay kia|hom kia|hom qua|thu [2-7]|chu nhat|khi nao)\b/.test(
      text
    ) &&
      /hoc|thi|ranh|trong|lich/.test(text)) ||
    /lich thi|khi nao thi|\bphong thi\b|\bthi\b.*\bphong\b/.test(text)
  )
    return { intent: "schedule" };
  if (
    /neu|gia su|mo phong|\blen\b|\bthanh\b/.test(text) &&
    /mon|gpa|diem/.test(text)
  )
    return { intent: "simulate" };
  if (/gpa|diem|tin chi|ket qua|cho diem|no mon|mon no|\bno\b/.test(text))
    return { intent: "academic" };
  return null;
}

export function scheduleRange(message, now = vietnamNow()) {
  const text = normalizeQuery(message),
    day = new Date(now);
  day.setHours(0, 0, 0, 0);
  const explicit = message.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  const dmy = message.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
  let single = false;
  if (explicit || dmy) {
    const ymd =
      explicit?.[1] ??
      `${dmy[3] ?? day.getFullYear()}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    const parsed = new Date(`${ymd}T00:00:00`);
    if (!Number.isFinite(parsed.getTime()) || formatYMDLocal(parsed) !== ymd)
      throw new Error(i18n.t("aiInvalidDate"));
    day.setTime(parsed.getTime());
    single = true;
  } else if (/ngay kia/.test(text)) {
    day.setDate(day.getDate() + 2);
    single = true;
  } else if (/hom kia/.test(text)) {
    day.setDate(day.getDate() - 2);
    single = true;
  } else if (/hom qua/.test(text)) {
    day.setDate(day.getDate() - 1);
    single = true;
  } else if (/\bmai\b/.test(text)) {
    day.setDate(day.getDate() + 1);
    single = true;
  } else if (/hom nay/.test(text)) single = true;
  else {
    const weekday = text.match(/thu\s*([2-7])\b/);
    const offset = /tuan sau|tuan toi/.test(text)
      ? 7
      : /tuan truoc/.test(text)
        ? -7
        : 0;
    const monday = new Date(`${weekKey(day)}T00:00:00`);
    monday.setDate(
      monday.getDate() +
        offset +
        (weekday ? Number(weekday[1]) - 2 : /chu nhat/.test(text) ? 6 : 0)
    );
    day.setTime(monday.getTime());
    single = Boolean(weekday || /chu nhat/.test(text));
  }
  const end = new Date(day);
  if (!single) end.setDate(end.getDate() + 6);
  return {
    from: formatYMDLocal(day),
    to: formatYMDLocal(end),
    key: weekKey(day),
    examOnly: /\bthi\b/.test(text),
    free: /ranh|trong|nghi/.test(text),
  };
}

export function resolveCourse(subjects, message, suggested = "") {
  const query = fold(message),
    hint = fold(suggested).trim();
  const words = query.split(/[^a-z0-9_-]+/);
  const exactCodes = new Map(
    subjects
      .filter((row) => {
        const code = fold(row.courseId).trim();
        return code.length > 1 && words.includes(code);
      })
      .map((row) => [courseKeyOf(row), row])
  );
  if (exactCodes.size) return [...exactCodes.values()];

  const directMatches = new Map();
  for (const row of subjects) {
    const key = courseKeyOf(row),
      name = fold(row.subjectName).trim(),
      code = fold(row.courseId).trim();
    if (
      key &&
      ((name.length > 2 && query.includes(name)) ||
        (code.length > 1 && query.split(/\s+/).includes(code)))
    ) {
      directMatches.set(key, row);
    }
  }
  if (directMatches.size) return [...directMatches.values()];

  if (hint) {
    const hintMatches = new Map();
    for (const row of subjects) {
      const key = courseKeyOf(row),
        name = fold(row.subjectName).trim(),
        code = fold(row.courseId).trim();
      if (key && (name.includes(hint) || code === hint)) {
        hintMatches.set(key, row);
      }
    }
    if (hintMatches.size) return [...hintMatches.values()];
  }

  return [];
}

function academicFacts(data, message) {
  const subjects = data.subjects ?? [],
    base = calculateGpa(subjects);
  const pending = subjects.filter((row) => row.isPending);
  const failed = base.subjects.filter((row) => row.point < 1);
  const matched = resolveCourse(subjects, message);
  const facts = [
    i18n.t("aiLocalGpa", { gpa: fmt(base.gpa), rank: rankOf(base.gpa) }),
    i18n.t("aiGpaCredits", { credits: base.credits }),
    i18n.t("aiPendingSummary", {
      pending: pending.length,
      failed: failed.length,
    }),
  ];
  const official = data.summary;
  if (official) {
    if (numberOf(official.cumGpa4) !== null)
      facts.push(i18n.t("aiOfficialGpa", { gpa: fmt(official.cumGpa4) }));
    if (numberOf(official.accumulatedCredits) !== null)
      facts.push(
        i18n.t("aiOfficialCredits", {
          credits: numberOf(official.accumulatedCredits),
        })
      );
    if (numberOf(official.debtCredits) !== null)
      facts.push(
        i18n.t("aiDebtCredits", { credits: numberOf(official.debtCredits) })
      );
  }
  const semesters = Object.entries(data.semesterSummaries ?? {});
  if (
    /hoc ky|ky nay|ki nay|ky truoc|ki truoc/.test(fold(message)) &&
    semesters.length
  ) {
    const text = normalizeQuery(message);
    const matchedSemesters = semesters.filter(([name]) =>
      text.includes(fold(name))
    );
    const chosen =
      matchedSemesters.length === 1
        ? matchedSemesters[0]
        : /ky nay|ki nay|hien tai/.test(text)
          ? semesters[0]
          : /ky truoc|ki truoc/.test(text)
            ? semesters[1]
            : null;
    if (chosen) {
      const [name, semester] = chosen;
      facts.push(
        i18n.t("aiSemesterSummary", {
          semester: name,
          gpa:
            numberOf(semester.semGpa4) === null
              ? i18n.t("aiMissingValue")
              : fmt(semester.semGpa4),
          credits:
            numberOf(semester.registeredCredits) ?? i18n.t("aiMissingValue"),
        })
      );
    } else
      facts.push(
        i18n.t("aiSemesterHint", {
          semesters: semesters
            .slice(0, 15)
            .map(([name]) => name)
            .join(", "),
        })
      );
  }
  const listed = matched.length
    ? matched
    : /cho diem/.test(fold(message))
      ? pending
      : /no mon|mon no|\bno\b|khong dat|rot|truot/.test(fold(message))
        ? failed
        : [];
  facts.push(
    ...listed.slice(0, 30).map((row) =>
      i18n.t("aiCourseRow", {
        subject: row.subjectName,
        code: row.courseId || courseKeyOf(row),
        credits: row.credits,
        grade: row.isPending
          ? i18n.t("aiPendingGrade")
          : i18n.t("aiGradeValue", {
              score: row.finalScore ?? i18n.t("aiMissingValue"),
              letter: row.letter || i18n.t("aiMissingLetter"),
            }),
        excluded: row.excludedFromGpa ? i18n.t("aiExcludedGpa") : "",
      })
    )
  );
  if (listed.length > 30)
    facts.push(i18n.t("aiRemainingCourses", { count: listed.length - 30 }));
  if (!base.credits) facts.push(i18n.t("aiNoGpaCredits"));
  return facts;
}

export function createStudyAssistant({
  client,
  loadAcademic,
  loadSchedule,
  loadAllSchedules = null,
  runGpa,
  now = vietnamNow,
}) {
  const executeAnswer = async (
    request,
    {
      signal,
      previous = null,
      history = [],
      onEvidence,
      onProgress,
      onDelta,
    } = {}
  ) => {
      const { message, shareData, view } = validateAiQuestion(request);
      const started = Date.now();
      let academicData = null;
      let route = quickRoute(message);

      const followup =
        previous &&
        (!route || !previous.intent || route.intent === previous.intent) &&
        /^(con |the |vay |neu |len |thanh |doi |mon do|toan bo|tat ca|ca ky|ca ki|cac mon|tuan sau|ngay mai)/.test(
          fold(message)
        );
      let effective = followup
        ? `${previous.question}\n${message}`.slice(
            -AI_LIMITS.CONTEXT_QUESTION_CHARS
          )
        : message;
      if (followup && !route)
        route = previous.intent
          ? { intent: previous.intent }
          : quickRoute(effective);
      if (
        route?.intent !== "plan" &&
        isSemesterScope(message) &&
        simulationScore(message, previous) !== undefined
      )
        route = { intent: "simulate" };
      if (route?.intent === "simulate") {
        route.score = simulationScore(message, previous);
        if (route.score == null) route = { intent: "conversation" };
      }
      const answer = {
        question: message,
        text: "",
        facts: [],
        sources: [],
        model: null,
        updatedAt: null,
        warning: null,
        intent: route?.intent ?? "help",
      };

      if (!shareData) {
        answer.text = i18n.t("aiShareRequired");
        answer.sources = searchKnowledge(message);
        return answer;
      }
      onProgress?.("context");

      const multi = detectMultiIntent(message);
      if (multi.isMulti) {
        const plannedCalls = await planExecution(
          client,
          message,
          null,
          previous,
          signal,
          now
        );
        if (plannedCalls && plannedCalls.length > 0) {
          const toolsRegistry = createToolRegistry({
            loadAcademic,
            loadSchedule,
            loadAllSchedules,
            runGpa,
            now,
          });

          const multiFacts = [];
          const multiSources = [];
          for (const call of plannedCalls) {
            signal?.throwIfAborted();
            const toolResult = await toolsRegistry.execute(
              call.name,
              call.args,
              { message }
            );
            const facts = formatToolResultToFacts(toolResult);
            multiFacts.push(...facts);
            if (toolResult.sources) {
              multiSources.push(...toolResult.sources);
            }
          }

          answer.intent = "multi";
          answer.facts = multiFacts.slice(0, 20);
          answer.sources = multiSources.slice(0, 3);

          await onEvidence?.({
            facts: answer.facts,
            sources: answer.sources,
            updatedAt: answer.updatedAt,
            intent: "multi",
          });

          const context = {
            today: formatYMDLocal(now()),
            view,
            question: message,
            previousQuestion: previous?.question || null,
            facts: answer.facts,
            sources: answer.sources.map(({ title, text }) => ({
              title,
              text,
            })),
          };

          try {
            onProgress?.("generating");
            const reply = await client.chat(
              [
                {
                  role: "system",
                  content: `${AI_SYSTEM_PROMPT} Trả lời đầy đủ các phần người dùng hỏi dựa trên các dữ kiện sau.`,
                },
                {
                  role: "user",
                  content: JSON.stringify({
                    question: message,
                    context,
                  }),
                },
              ],
              {
                signal,
                maxTokens: AI_LIMITS.OUTPUT_TOKENS || 384,
                onProgress,
                onDelta: (delta) => onProgress?.("generating"),
              }
            );

            if (/[\u3400-\u9fff]/u.test(reply))
              throw new Error(i18n.t("aiWrongLanguage"));

            if (answer.facts.length) {
              const verification = verifyAcademicNumbers(reply, context);
              if (!verification.ok) {
                throw new Error(i18n.t("aiUnsupportedNumber"));
              }
            }
            answer.text = reply;
            answer.model = true;
          } catch (chatError) {
            signal?.throwIfAborted();
            answer.warning = [answer.warning, chatError.message]
              .filter(Boolean)
              .join(" ");
            answer.text = answer.facts.length
              ? answer.facts.join("\n")
              : i18n.t("aiNoContext");
          }
          answer.elapsedMs = Date.now() - started;
          return answer;
        }
      }

      if (
        (!route &&
          view !== "academic" &&
          !/hom nay|today/.test(normalizeQuery(message))) ||
        (route?.intent === "academic" &&
          isSemesterScope(message) &&
          !/tom tat|summary|summarize/.test(normalizeQuery(message)))
      )
        route = await inferStudyIntent(
          client,
          message,
          previous,
          signal,
          onProgress
        );
      if (route?.intent === "clarify")
        return {
          ...answer,
          intent: "clarify",
          text: i18n.t(route.error ? "aiRequestFailed" : "aiClarifyRequest"),
          warning: route.error || null,
        };
      if (!route) route = { intent: "conversation" };
      answer.intent = route.intent;
      answer.contextQuestion = effective;
      answer.conversation = {
        intent: route.intent,
        ...(route.intent === "simulate"
          ? {
              score: route.score,
              scope:
                route.scope === "currentSemester" ||
                isSemesterScope(effective) ||
                previous?.scope === "currentSemester"
                  ? "currentSemester"
                  : "course",
            }
          : {}),
      };
      if (route.intent === "conversation") {
        const isAcademicQuestion =
          /gpa|diem|tut|tang|3\.|2\.|sao|tai sao|vi sao|giai thich/i.test(
            normalizeQuery(message)
          ) ||
          previous?.intent === "simulate" ||
          previous?.intent === "plan" ||
          previous?.intent === "academic";

        if (isAcademicQuestion) {
          const data = await loadAcademic();
          signal?.throwIfAborted();
          answer.updatedAt = data?.updated_at;
          answer.facts = data?.subjects?.length
            ? academicFacts(data, message).slice(0, 10)
            : [i18n.t("aiNoTranscript")];
          if (previous?.question) {
            answer.facts.unshift(`Ngữ cảnh trước: "${previous.question}"`);
          }
          if (previous?.text) {
            answer.facts.unshift(`Kết quả trước: ${previous.text.slice(0, 150)}`);
          }
        } else if (
          route.topic === "none" ||
          !/^(?:(?:hom nay|today)(?:\s+(?:the nao|co gi|how.*))?|tinh hinh the nao)\s*[?!]*$/.test(
            normalizeQuery(message)
          )
        ) {
          answer.facts = [];
        } else if (view === "academic" || previous?.intent === "academic") {
          const data = await loadAcademic();
          signal?.throwIfAborted();
          answer.updatedAt = data?.updated_at;
          answer.facts = data?.subjects?.length
            ? academicFacts(data, message).slice(0, 6)
            : [i18n.t("aiNoTranscript")];
        } else {
          const today = formatYMDLocal(now()),
            data = await loadSchedule(weekKey(now()));
          signal?.throwIfAborted();
          answer.updatedAt = data?.updated_at;
          const rows = data?.data?.filter((row) => row.day === today) || [];
          answer.facts = data
            ? [
                i18n.t("aiTodaySummary", { date: today, count: rows.length }),
                ...rows.slice(0, 8).map((row) =>
                  i18n.t("aiClassRow", {
                    type:
                      row.type === SCHEDULE_TYPES.EXAM
                        ? i18n.t("aiExam")
                        : i18n.t("aiClass"),
                    subject: row.subject,
                    time:
                      periodTime(row.periods) ||
                      row.session ||
                      i18n.t("aiUnknownTime"),
                    room: row.room || i18n.t("aiUnknown"),
                  })
                ),
              ]
            : [i18n.t("aiMissingDay", { date: today })];
          if (data?.stale) answer.notice = i18n.t("aiStaleSchedule");
        }
      }
      if (route.intent === "policy") {
        onProgress?.("retrieving");
        answer.sources = searchKnowledge(effective);
        if (!answer.sources.length)
          return {
            ...answer,
            text: i18n.t("aiMissingPolicy"),
            sources: [],
          };
        answer.facts = answer.sources.map(
          (source) => `${source.title}: ${source.text}`
        );
      } else if (route.intent === "schedule") {
        if (/thang|ca nam|nam hoc/.test(fold(message)))
          return {
            ...answer,
            text: i18n.t("aiScheduleRangeHint"),
          };
        const requestedDay = now();
        if (Number.isInteger(route.dayOffset))
          requestedDay.setDate(requestedDay.getDate() + route.dayOffset);
        const range = scheduleRange(
            Number.isInteger(route.dayOffset)
              ? formatYMDLocal(requestedDay)
              : message,
            now()
          ),
          data = await loadSchedule(range.key);
        signal?.throwIfAborted();
        if (!data)
          return {
            ...answer,
            text: i18n.t("aiMissingWeek", { week: range.key }),
          };
        answer.updatedAt = data.updated_at;
        let rows = (data.data || [])
          .filter(
            (row) =>
              row.day >= range.from &&
              row.day <= range.to &&
              (!range.examOnly || row.type === SCHEDULE_TYPES.EXAM)
          );
        if (
          !rows.length &&
          (range.examOnly || /\bthi\b|khi nao thi|lich thi/i.test(message)) &&
          loadAllSchedules
        ) {
          const allWeeks = (await loadAllSchedules()) || {};
          const examRows = [];
          const q = fold(message);
          for (const entry of Object.values(allWeeks)) {
            if (Array.isArray(entry.data)) {
              for (const r of entry.data) {
                if (
                  r.type === SCHEDULE_TYPES.EXAM ||
                  /thi/i.test(r.type || "")
                ) {
                  if (
                    !q ||
                    fold(r.subject)
                      .split(" ")
                      .some((w) => w.length > 2 && q.includes(w))
                  ) {
                    examRows.push(r);
                  }
                }
              }
            }
          }
          if (examRows.length > 0) {
            rows = examRows;
          }
        }
        rows.sort(
          (a, b) =>
            a.day.localeCompare(b.day) ||
            (a.periods?.[0] ?? 0) - (b.periods?.[0] ?? 0)
        );
        answer.facts = [
          i18n.t("aiDateRange", { from: range.from, to: range.to }),
          ...rows.slice(0, 40).map((row) =>
            i18n.t("aiScheduleRow", {
              day: row.day,
              type:
                row.type === SCHEDULE_TYPES.EXAM
                  ? i18n.t("aiExam")
                  : i18n.t("aiClass"),
              subject: row.subject,
              periods: periodSpan(row.periods) || i18n.t("aiUnknown"),
              time:
                periodTime(row.periods) ||
                row.session ||
                i18n.t("aiUnknownTime"),
              room: row.room || i18n.t("aiUnknown"),
            })
          ),
        ];
        if (!rows.length) answer.facts.push(i18n.t("aiNoClasses"));
        if (rows.length > 40) answer.facts.push(i18n.t("aiScheduleTruncated"));
        if (range.free) answer.facts.push(i18n.t("aiFreeSchedule"));
        if (data.stale) answer.notice = i18n.t("aiStaleSchedule");
        const oneDay = range.from === range.to;
        answer.text =
          i18n.t(oneDay ? "aiScheduleDay" : "aiScheduleWeek", {
            date: range.from,
            from: range.from,
            to: range.to,
          }) +
          "\n" +
          (rows.length
            ? rows
                .slice(0, 40)
                .map(
                  (row) =>
                    (oneDay ? "" : row.day + ": ") +
                    i18n.t("aiScheduleItem", {
                      subject:
                        (row.type === SCHEDULE_TYPES.EXAM
                          ? i18n.t("aiExam") + " "
                          : "") + row.subject,
                      time:
                        periodTime(row.periods) ||
                        row.session ||
                        i18n.t("aiUnknownTime"),
                      room: row.room || i18n.t("aiUnknown"),
                    })
                )
                .join("\n")
            : i18n.t("aiNoClasses"));
        answer.verified = true;
      } else if (route.intent !== "conversation") {
        const data = (academicData = await loadAcademic());
        signal?.throwIfAborted();
        if (!data?.subjects?.length)
          return {
            ...answer,
            text: i18n.t("aiLoadTranscript"),
          };
        answer.updatedAt = data.updated_at;
        if (Date.now() - data.updated_at > 86400000)
          answer.notice = i18n.t("aiStaleTranscript");
        if (route.intent === "academic")
          answer.facts = academicFacts(data, effective);
        if (
          route.intent === "simulate" &&
          (route.scope === "currentSemester" ||
            isSemesterScope(message) ||
            (previous?.scope === "currentSemester" &&
              route.scope !== "course")) &&
          !resolveCourse(data.subjects, message, route.subject).length
        ) {
          const selection = semesterCourses(data);
          if (!selection.semester || !selection.courses.length)
            return {
              ...answer,
              text: i18n.t("aiChooseSemester", {
                semesters: selection.choices.join(", "),
              }),
            };
          if (typeof route.score !== "number" || !gradeOfScore10(route.score))
            return { ...answer, text: i18n.t("aiMissingScore") };
          const base = calculateGpa(data.subjects);
          const { result, term } = await simulateSemester(
            data,
            selection,
            route.score,
            runGpa
          );
          answer.facts = [
            i18n.t("aiTermAssumption", {
              semester: selection.semester,
              count: term.subjects.length,
              credits: term.credits,
              score: route.score,
            }),
            i18n.t("aiSimulatedGpa", {
              current: fmt(base.gpa),
              projected: fmt(result.gpa),
              rank: rankOf(result.gpa),
            }),
            i18n.t("aiSimulationScope"),
          ];
          answer.text = i18n.t("aiTermResult", {
            semester: selection.semester,
            count: term.subjects.length,
            credits: term.credits,
            score: route.score,
            termGpa: fmt(term.gpa),
            current: fmt(base.gpa),
            projected: fmt(result.gpa),
          });
          answer.verified = true;
          answer.elapsedMs = Date.now() - started;
          return answer;
        }
        if (route.intent === "simulate") {
          const direct = resolveCourse(
            data.subjects,
            message,
            route.subject ||
              (previous?.scope === "course" ? previous.subject : "")
          );
          const matches = direct.length
            ? direct
            : resolveCourse(data.subjects, effective, route.subject);
          const text = normalizeQuery(message);
          const scoreMatch = text.match(
            /(?:len|thanh|duoc|dat|diem)\s*([+-]?\d+(?:[.,]\d+)?)(?![\d.,])/
          );
          const grade =
            message
              .match(
                /(?:lên|len|thành|thanh|đạt|dat|được|duoc)\s*([ABCDF]\+?)(?![a-z+])/i
              )?.[1]
              ?.toUpperCase() || route.grade;
          const band = GRADE_BANDS.find((row) => row[2] === grade);
          const score = scoreMatch
            ? Number(scoreMatch[1].replace(",", "."))
            : band
              ? band[0]
              : route.score;
          if (matches.length !== 1)
            return {
              ...answer,
              text: matches.length
                ? i18n.t("aiAmbiguousCourse", {
                    courses: matches
                      .map(
                        (row) =>
                          `${row.subjectName} (${row.courseId || courseKeyOf(row)})`
                      )
                      .join(", "),
                  })
                : i18n.t("aiMissingCourse"),
            };
          const subject = matches[0];
          answer.conversation.scope = "course";
          answer.conversation.subject = courseKeyOf(subject);
          if (!isGpaSubject(subject))
            return {
              ...answer,
              text: i18n.t("aiExcludedCourse", {
                subject: subject.subjectName,
              }),
            };
          if (typeof score !== "number" || !gradeOfScore10(score))
            return {
              ...answer,
              text: i18n.t("aiMissingScore"),
            };
          const base = calculateGpa(data.subjects),
            result = await runGpa("simulate", data.subjects, {
              [courseKeyOf(subject)]: score,
            });
          answer.facts = [
            i18n.t("aiSimulatedCourse", {
              subject: subject.subjectName,
              code: subject.courseId || courseKeyOf(subject),
              score: score,
              letter: gradeOfScore10(score).letter,
            }),
            i18n.t("aiSimulatedGpa", {
              current: fmt(base.gpa),
              projected: fmt(result.gpa),
              rank: rankOf(result.gpa),
            }),
            i18n.t("aiSimulatedCredits", { credits: result.credits }),
            i18n.t("aiSimulationScope"),
          ];
          if (
            !/giai thich|phan tich|vi sao|explain|why/.test(
              normalizeQuery(message)
            )
          ) {
            answer.text = i18n.t("aiCourseResult", {
              subject: subject.subjectName,
              score,
              current: fmt(base.gpa),
              projected: fmt(result.gpa),
            });
            answer.verified = true;
          }
        }
        if (route.intent === "plan") {
          let target = route.target;
          if (target == null || !Number.isFinite(target)) {
            const text = fold(effective);
            const parsed =
              text
                .match(
                  /(?:gpa|muc tieu|dat|duoc|len|thanh|can)\s*(\d[.,]\d{1,2})/
                )?.[1]
                ?.replace(",", ".") ||
              text
                .match(/\b([23][.,]\d{1,2}|4(?:\.0)?)\b/)?.[1]
                ?.replace(",", ".");
            target = /xuat sac/.test(text)
              ? 3.6
              : /gioi/.test(text)
                ? 3.2
                : /\bkha\b/.test(text)
                  ? 2.5
                  : (parsed ? Number(parsed) : null);
          }
          if (
            (target == null || !Number.isFinite(target)) &&
            previous?.target != null &&
            Number.isFinite(Number(previous.target))
          ) {
            target = Number(previous.target);
          }
          answer.conversation.target = target;
          answer.conversation.intent = "plan";
          if (
            typeof target !== "number" ||
            !Number.isFinite(target) ||
            target < 0 ||
            target > 4
          )
            return {
              ...answer,
              text: i18n.t("aiMissingTarget"),
            };

          const base = calculateGpa(data.subjects);
          const pending = (data.subjects || []).filter(
            (s) => s.isPending && isGpaSubject(s)
          );

          const isSemesterQuery =
            isSemesterScope(message) ||
            isSemesterScope(effective) ||
            /ky nay|ki nay|mon a|may mon/.test(fold(message));

          if (isSemesterQuery && pending.length > 0) {
            const pendingCredits = pending.reduce(
              (sum, s) => sum + (s.credits || s.credit || 0),
              0
            );
            const totalCreditsAfter = base.credits + pendingCredits;
            const currentPoints = base.gpa * base.credits;
            const neededPoints = target * totalCreditsAfter;
            const diffPoints = neededPoints - currentPoints;
            const neededSemGpa =
              pendingCredits > 0 ? diffPoints / pendingCredits : 0;
            const maxPossiblePoints = currentPoints + 4.0 * pendingCredits;
            const maxPossibleGpa =
              totalCreditsAfter > 0
                ? maxPossiblePoints / totalCreditsAfter
                : base.gpa;

            if (base.gpa >= target) {
              answer.facts = [
                i18n.t("aiTargetSummary", {
                  target: fmt(target),
                  current: fmt(base.gpa),
                }),
                i18n.t("aiTargetAchieved"),
              ];
              answer.text = `GPA tích lũy hiện tại của bạn là ${fmt(base.gpa)}, đã đạt mục tiêu ${fmt(target)}.`;
            } else if (neededSemGpa > 4.0) {
              answer.facts = [
                i18n.t("aiTargetSummary", {
                  target: fmt(target),
                  current: fmt(base.gpa),
                }),
                i18n.t("aiTargetImpossible"),
                `GPA kỳ này cần: ${fmt(neededSemGpa)} (vượt quá 4.0)`,
              ];
              answer.text = `Để đạt mục tiêu GPA ${fmt(target)}, kỳ này bạn cần đạt GPA kỳ tối thiểu là ${fmt(neededSemGpa)}. Tuy nhiên ngay cả khi toàn bộ ${pending.length} môn (${pendingCredits} tín chỉ) kỳ này đều đạt A (4.0), GPA tích lũy tối đa sau kỳ này chỉ đạt ${fmt(maxPossibleGpa)}. Bạn sẽ cần duy trì điểm cao ở các kỳ tiếp theo hoặc học cải thiện các môn cũ.`;
            } else {
              const sorted = [...pending].sort(
                (a, b) =>
                  (b.credits || b.credit || 0) - (a.credits || a.credit || 0)
              );

              let countA_withBp = 0;
              let currentGain_Bp = 3.5 * pendingCredits;
              for (const c of sorted) {
                if (currentGain_Bp >= diffPoints) break;
                const cr = c.credits || c.credit || 0;
                currentGain_Bp += (4.0 - 3.5) * cr;
                countA_withBp++;
              }

              let countA_withB = 0;
              let currentGain_B = 3.0 * pendingCredits;
              for (const c of sorted) {
                if (currentGain_B >= diffPoints) break;
                const cr = c.credits || c.credit || 0;
                currentGain_B += (4.0 - 3.0) * cr;
                countA_withB++;
              }

              answer.facts = [
                i18n.t("aiTargetSummary", {
                  target: fmt(target),
                  current: fmt(base.gpa),
                }),
                `Kỳ này có ${pending.length} môn (${pendingCredits} tín chỉ) đang học`,
                `GPA kỳ cần đạt tối thiểu: ${fmt(neededSemGpa)} / 4.0`,
                `Số môn A cần đạt: từ ${countA_withBp} đến ${countA_withB} môn`,
              ];

              const lines = [
                `Kỳ này bạn có ${pending.length} học phần (${pendingCredits} tín chỉ) chưa có điểm. Để nâng GPA tích lũy từ ${fmt(base.gpa)} lên ${fmt(target)}:`,
                `- Điểm trung bình (GPA) kỳ này cần đạt tối thiểu: ${fmt(neededSemGpa)} / 4.0.`,
              ];
              if (countA_withBp === 0) {
                lines.push(
                  `- Nếu tất cả các môn kỳ này đều đạt từ B+ (3.5) trở lên, bạn sẽ đạt mục tiêu mà không bắt buộc môn nào phải được A.`
                );
              } else {
                lines.push(
                  `- Nếu các môn còn lại đạt B+ (3.5), bạn cần ít nhất ${countA_withBp}/${pending.length} môn đạt điểm A (4.0).`
                );
              }
              if (countA_withB > 0 && countA_withB <= pending.length) {
                lines.push(
                  `- Nếu các môn còn lại đạt B (3.0), bạn cần ít nhất ${countA_withB}/${pending.length} môn đạt điểm A (4.0).`
                );
              }

              answer.text = lines.join("\n");
            }
            answer.verified = true;
            answer.elapsedMs = Date.now() - started;
            return answer;
          }

          const result = await runGpa("plan", data.subjects, target);
          answer.facts = [
            i18n.t("aiTargetSummary", {
              target: fmt(target),
              current: fmt(result.gpa),
            }),
            result.achieved
              ? i18n.t("aiTargetAchieved")
              : result.possible
                ? i18n.t("aiProjectedGpa", { gpa: fmt(result.projectedGpa) })
                : i18n.t("aiTargetImpossible"),
            ...result.suggestions.slice(0, 20).map((row) =>
              i18n.t("aiPlanRow", {
                subject: row.subjectName,
                code: row.subjectCode,
                credits: row.credit,
                current: row.point,
                target: row.improveTo,
              })
            ),
            i18n.t("aiPlanScope"),
          ];
          answer.text = [
            answer.facts[0],
            result.achieved
              ? i18n.t("aiTargetAchieved")
              : result.possible
                ? i18n.t("aiPlanCount", {
                    count: result.suggestions.length,
                    gpa: fmt(result.projectedGpa),
                  })
                : i18n.t("aiTargetImpossible"),
            ...answer.facts.slice(2, -1),
            i18n.t("aiPlanScope"),
          ].join("\n");
          answer.verified = true;
        }
      }
      signal?.throwIfAborted();
      if (
        route.intent === "academic" &&
        /tom tat|summary|summarize/.test(normalizeQuery(message))
      ) {
        const data = academicData;
        signal?.throwIfAborted();
        const base = calculateGpa(data.subjects);
        const officialGpa = numberOf(data.summary?.cumGpa4),
          officialCredits = numberOf(data.summary?.accumulatedCredits);
        answer.text = i18n.t(
          officialCredits === null ? "aiBriefLocalSummary" : "aiBriefSummary",
          {
            gpa: fmt(officialGpa ?? base.gpa),
            credits: officialCredits ?? base.credits,
            pending: data.subjects.filter((row) => row.isPending).length,
          }
        );
        answer.verified = true;
      }
      if (answer.verified) {
        answer.elapsedMs = Date.now() - started;
        return answer;
      }
      await onEvidence?.({
        facts: answer.facts,
        sources: answer.sources,
        updatedAt: answer.updatedAt,
        warning: answer.warning,
        notice: answer.notice,
        intent: answer.intent,
      });
      const context = {
        today: formatYMDLocal(now()),
        view,
        question: message,
        previousQuestion: previous?.question || null,
        facts:
          route.intent === "policy"
            ? []
            : answer.facts.slice(0, AI_LIMITS.CONTEXT_FACTS),
        ...(answer.facts.length > AI_LIMITS.CONTEXT_FACTS
          ? { moreFactsInApp: true }
          : {}),
        sources: answer.sources
          .slice(0, AI_LIMITS.SOURCES)
          .map(({ title, text }) => ({ title, text })),
      };
      try {
        if (route.intent === "policy") {
          const first = answer.sources[0],
            second = answer.sources[1];
          answer.sources =
            second && first.score - second.score < 3
              ? [first, second]
              : [first];
          answer.facts = answer.sources.map(
            (source) => `${source.title}: ${source.text}`
          );
          answer.text = answer.sources
            .map((source) => source.text)
            .join("\n\n");
          answer.elapsedMs = Date.now() - started;
          return answer;
        }
        answer.text = await client.chat(
          [
            {
              role: "system",
              content: `${AI_SYSTEM_PROMPT} Response language: ${i18n.getLang() === "en" ? "English" : "Vietnamese"}.`,
            },
            ...history.slice(-AI_LIMITS.HISTORY_MESSAGES),
            {
              role: "user",
              content: JSON.stringify({
                question: effective.slice(-AI_LIMITS.CONTEXT_QUESTION_CHARS),
                context,
              }),
            },
          ],
          {
            signal,
            maxTokens: AI_LIMITS.OUTPUT_TOKENS,
            onProgress,
            onDelta: () => onProgress?.("generating"),
          }
        );
        if (/[\u3400-\u9fff]/u.test(answer.text))
          throw new Error(i18n.t("aiWrongLanguage"));
        if (
          /gpa th[uự]c t[eế] s[eẽ]|chưa đủ thông tin.*gpa|cần.*(?:cập nhật|thời gian).*tính/i.test(
            answer.text
          )
        )
          throw new Error(i18n.t("aiWrongCalculation"));
        if (answer.facts.length) {
          const verification = verifyAcademicNumbers(answer.text, context);
          if (!verification.ok) {
            throw new Error(i18n.t("aiUnsupportedNumber"));
          }
        }
        answer.model = true;
        onDelta?.(answer.text);
      } catch (error) {
        signal?.throwIfAborted();
        answer.text = i18n.t(
          answer.facts.length ? "aiFallback" : "aiNoContext"
        );
        answer.warning = [answer.warning, error.message]
          .filter(Boolean)
          .join(" ");
      }
      answer.elapsedMs = Date.now() - started;
      return answer;
    };

  return {
    async answer(request, options = {}) {
      const safeDelta = options?.onDelta
        ? (delta) => options.onDelta(cleanAiText(delta))
        : undefined;
      const res = await executeAnswer(request, {
        ...options,
        ...(safeDelta ? { onDelta: safeDelta } : {}),
      });
      return sanitizeAiOutput(res);
    },
  };
}
