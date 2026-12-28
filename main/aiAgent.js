import {
  AI_AGENT_PLAN_SCHEMA,
  AI_AGENT_SYSTEM_PROMPT,
  AI_LIMITS,
} from "../app/constants.js";
import { i18nInstance as i18n } from "../app/utils/i18n.js";
import { formatYMDLocal, vietnamNow, weekKey } from "../app/utils/date.js";
import {
  calculateCumulativeGpa,
  resolveCourseRecords,
} from "../app/utils/gpa.js";
import { numberOf, rankOf } from "../app/utils/format.js";
import {
  TOOL_DEFINITIONS,
  createToolRegistry,
  formatToolResultToFacts,
} from "./aiTools.js";
import { verifyAcademicNumbers } from "./aiVerifier.js";
import {
  REGULATION_MATCH_SCORE,
  fold,
  searchKnowledge,
  trainingScoreFor,
} from "./aiKnowledge.js";
import { resolveDates } from "./aiDates.js";
import { directAnswer } from "./aiDirect.js";
import { isThanks, routeQuestion } from "./aiRouter.js";
import { isInjection } from "./aiRules.js";
import { LECTURER_WORDS, coursesNamedIn } from "./aiCourses.js";

const WEEKDAYS_VI = [
  "Chủ nhật",
  "Thứ 2",
  "Thứ 3",
  "Thứ 4",
  "Thứ 5",
  "Thứ 6",
  "Thứ 7",
];
const WEEKDAYS_EN = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function safeJsonParse(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function escapeXml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function calendarLine(nowDate) {
  const monday = new Date(`${weekKey(nowDate)}T00:00:00`);
  return Array.from({ length: 14 }, (_, i) => {
    const day = new Date(monday);
    day.setDate(day.getDate() + i);
    return `${WEEKDAYS_EN[day.getDay()].slice(0, 3)} ${formatYMDLocal(day)}`;
  }).join(", ");
}

function buildAmbientBlock({ nowDate, view, previous, lang, message }) {
  const today = formatYMDLocal(nowDate);
  const weekdayIdx = nowDate.getDay();
  const weekday = `${WEEKDAYS_VI[weekdayIdx]} / ${WEEKDAYS_EN[weekdayIdx]}`;
  const currentWeekStart = weekKey(nowDate);
  const lines = [
    "<ambient_context>",
    `today: ${today} (${weekday})`,
    `current_time: ${String(nowDate.getHours()).padStart(2, "0")}:${String(nowDate.getMinutes()).padStart(2, "0")}`,
    `current_week_start: ${currentWeekStart}`,
    `this_and_next_week: ${calendarLine(nowDate)}`,
    `active_view: ${view}`,
    `response_language: ${lang === "en" ? "English" : "Vietnamese"}`,
  ];
  const dates = resolveDates(message, nowDate);
  if (dates)
    lines.push(
      `dates_in_question: ${dates.days ? dates.days.join(", ") : `${dates.from} to ${dates.to}`}`
    );
  if (previous) {
    const prevSummary = {
      ...(previous.question
        ? { lastQuestion: String(previous.question).slice(0, 200) }
        : {}),
      ...(previous.intent ? { lastIntent: previous.intent } : {}),
      ...(previous.subject ? { activeCourse: previous.subject } : {}),
      ...(previous.scope ? { activeScope: previous.scope } : {}),
      ...(previous.score != null ? { activeScore: previous.score } : {}),
      ...(previous.target != null ? { activeTargetGpa: previous.target } : {}),
    };
    if (Object.keys(prevSummary).length) {
      lines.push(`previous_context: ${JSON.stringify(prevSummary)}`);
    }
  }
  lines.push("</ambient_context>");
  return lines.join("\n");
}

async function buildStudentSnapshot(loadAcademic) {
  if (typeof loadAcademic !== "function") return "";
  try {
    const data = await loadAcademic();
    if (!data?.subjects?.length) return "";
    const base = calculateCumulativeGpa(data.subjects);
    const resolved = resolveCourseRecords(data.subjects);
    const officialGpa = numberOf(data.summary?.cumGpa4);
    const gpaVal = officialGpa ?? base.gpa;
    const accCredits =
      numberOf(data.summary?.accumulatedCredits) ?? base.credits;
    const regCredits = numberOf(data.summary?.registeredCredits);
    const curr = data.curriculum;
    const profile = data.profile;
    const isFreshCurr =
      curr &&
      (curr.totalProgramCredits != null ||
        curr.courses?.some((c) => c.category));
    const totalReqGpa = isFreshCurr
      ? numberOf(curr.totalRequiredCredits)
      : null;
    const nonGpaCurr = isFreshCurr ? (numberOf(curr.nonGpaCredits) ?? 0) : null;
    const totalProg = isFreshCurr ? numberOf(curr.totalProgramCredits) : null;
    const pendingCourses = resolved.courses.filter((c) => c.isPending);
    const pendingGpaCredits = pendingCourses
      .filter((c) => !c.excludedFromGpa)
      .reduce((s, c) => s + (Number(c.credits) || 0), 0);

    const lines = ["<student_snapshot>"];
    const programBits = [
      profile?.major || curr?.major
        ? `major: ${profile?.major || curr?.major}`
        : null,
      profile?.specialization || curr?.specialization
        ? `specialization: ${profile?.specialization || curr?.specialization}`
        : null,
      profile?.cohort || curr?.cohort
        ? `cohort: ${profile?.cohort || curr?.cohort}`
        : null,
      profile?.degreeLevel ? `degree: ${profile.degreeLevel}` : null,
      profile?.trainingType ? `training_type: ${profile.trainingType}` : null,
      profile?.faculty ? `faculty: ${profile.faculty}` : null,
      profile?.academicStatus ? `status: ${profile.academicStatus}` : null,
    ].filter(Boolean);
    if (programBits.length) {
      lines.push(programBits.join(" | "));
    }
    lines.push(
      `gpa4: ${gpaVal.toFixed(2)} (${rankOf(gpaVal)}) | gpa_credits: ${base.credits} | accumulated_credits: ${accCredits}${regCredits != null ? ` | registered_credits: ${regCredits}` : ""} | debt_credits: ${resolved.stats.failedCredits}`
    );
    lines.push(
      `mandatory_retake_credits: ${resolved.stats.retakeCredits} | improved_courses: ${resolved.stats.improvedCount} | pending_courses: ${pendingCourses.length} (${pendingGpaCredits} GPA credits${data.currentSemester ? `, semester: ${data.currentSemester}` : ""})`
    );
    if (totalReqGpa && totalReqGpa > 0) {
      const limit5 = (totalReqGpa * 0.05).toFixed(1);
      lines.push(
        `curriculum_gpa_credits: ${totalReqGpa} | curriculum_non_gpa_credits: ${nonGpaCurr ?? 0} | curriculum_total_credits: ${totalProg ?? totalReqGpa} | qd832_art25_5pct_retake_limit: ${limit5} credits`
      );
    }
    lines.push("</student_snapshot>");
    return lines.join("\n");
  } catch {
    return "";
  }
}

// Tools a small planner falls back to when a rule question names no course.
const GENERIC_TOOLS = new Set([
  "get_academic_summary",
  "get_curriculum_progress",
  "get_failed_or_pending_courses",
]);
const CLEAR_RULE_SCORE = 25;
const PERSONAL_WORDS =
  /\b(tao|toi|minh|em|t|tui|cua|my|nguy co|hien tai|ky nay|ky truoc)\b/;

const DEGREE_TARGETS = [
  [/\bxuat sac\b/, 3.6],
  [/\bgioi\b/, 3.2],
  [/\bkha\b/, 2.5],
];

// Shown when the model fails twice: the data itself, without an explanation.
function fallbackText(tools, sources, lang) {
  const facts = tools
    .filter((tool) => tool.name !== "search_regulations")
    .flatMap((tool) => formatToolResultToFacts(tool.result))
    .slice(0, 12);
  if (lang === "en" || (!facts.length && !sources.length))
    return i18n.t(
      facts.length || sources.length ? "aiFallback" : "aiNoContext"
    );
  return facts.length
    ? facts.map((fact) => `- ${fact}`).join("\n")
    : `${sources[0].title}: ${sources[0].text}`;
}

// Words such as "the", "do" and "can" are also unaccented Vietnamese.
const ENGLISH_WORDS =
  /\b(?:what|when|which|where|how|who|why|is|are|does|did|my|have|many|much|should|will|for|and|there|any|this|next|week|exam|class|course|credits?|grades?|scores?|get|show)\b/g;

// Replies follow the language of the question, not only the app setting.
function answerLanguage(message, fallback) {
  if (/[à-ỹđ]/i.test(message)) return "vi";
  const hits = new Set(message.toLowerCase().match(ENGLISH_WORDS) ?? []);
  return hits.size >= 2 ? "en" : fallback;
}

// "thi" with a date asks for exam sessions; "thì" is only a particle.
const asksExamDates = (message) =>
  /(?:^|\s)(?:lịch )?thi(?=[\s?.,!]|$)/i.test(message) &&
  !/\b(?:diem|qua trinh|duoc may|hoc phan|quy dinh|cam thi)\b/.test(
    fold(message)
  ) &&
  Boolean(resolveDates(message, new Date()));

// Tools a question cannot be answered without, whatever the planner chose.
async function requiredTools(message, loadAcademic) {
  const q = fold(message);
  const calls = asksExamDates(message)
    ? [{ name: "search_exams", arguments: {} }]
    : [];
  if (trainingScoreFor(message) !== null)
    calls.push({ name: "search_regulations", arguments: { query: message } });
  if (!PERSONAL_WORDS.test(q)) return calls;
  const target = DEGREE_TARGETS.find(([words]) => words.test(q))?.[1];
  if (
    target &&
    /\b(tot nghiep|ra truong|bang|len|dat)\b/.test(q) &&
    !/\b(ha bac|ha bang|bi ha|hoc bong|ren luyen)\b/.test(q)
  )
    calls.push({ name: "plan_gpa", arguments: { target } });
  const needsAttendance =
    /\b(?:vang|nghi|bung|cup|diem danh|chuyen can|cam thi)\b/.test(q) &&
    !/\d+ ?(?:%|phan tram)/.test(q) &&
    /\b(?:may|bao nhieu|nao|chua|so buoi|co bi|nguy co|sap)\b/.test(q) &&
    !/\b(?:lich|tru|quy dinh|tet|le)\b/.test(q);
  const needsLecturer = LECTURER_WORDS.test(q);
  const needsScores =
    /\b(?:diem|qua trinh|qua chua|qua mon|dau chua|truot|rot|pass)\b/.test(q) &&
    !needsAttendance &&
    !needsLecturer;
  const pendingGrade = /\b(?:neu|gia su|gia dinh)\b/.test(q)
    ? /\b(?:toan|deu|tat ca|ca \d mon)\b.{0,20}?\b([abcd](?:\+|\b))(?!\w)/.exec(
        q
      )
    : null;
  if (pendingGrade && /\b(?:con lai|cho diem|chua co diem|ky nay)\b/.test(q))
    calls.push({
      name: "simulate_gpa",
      arguments: {
        scope: "currentSemester",
        letterGrade: pendingGrade[1].toUpperCase(),
      },
    });
  if (/\bso sanh\b/.test(q) && /\bky\b/.test(q))
    calls.push({ name: "get_learning_trend", arguments: {} });
  if (needsAttendance || needsScores || needsLecturer) {
    const data = await loadAcademic?.();
    const named = coursesNamedIn(message, data?.subjects || []).slice(0, 2);
    if (needsScores)
      for (const course of named)
        calls.push({
          name: "find_courses",
          arguments: { query: course.courseId },
        });
    else if (needsLecturer)
      for (const course of named)
        for (const name of ["get_schedule", "get_attendance"])
          calls.push({ name, arguments: { courseQuery: course.subjectName } });
    else if (named.length)
      for (const course of named)
        calls.push({
          name: "get_attendance",
          arguments: { courseQuery: course.subjectName },
        });
    else calls.push({ name: "get_attendance", arguments: {} });
  }
  if (/\bnam (?:thu )?may\b|\bha (?:bac|bang|hang)\b/.test(q))
    calls.push({ name: "get_academic_summary", arguments: {} });
  return calls;
}

const PLANNER_EXAMPLES = [
  ["Mai học gì?", [{ name: "get_schedule", relativeDay: "tomorrow" }]],
  ["Môn CSDL còn mấy buổi?", [{ name: "get_schedule", courseQuery: "CSDL" }]],
  [
    "Ngành tao tổng bao tín, còn thiếu mấy?",
    [{ name: "get_curriculum_progress" }],
  ],
  [
    "Kỳ trước môn nào cao điểm nhất?",
    [{ name: "find_courses", semester: "kỳ trước", sortBy: "score_desc" }],
  ],
  ["Học lại những môn nào rồi?", [{ name: "find_courses", status: "retaken" }]],
  [
    "Một kỳ được đăng ký tối đa bao nhiêu tín?",
    [
      {
        name: "search_regulations",
        query: "khối lượng tín chỉ đăng ký mỗi học kỳ",
      },
    ],
  ],
  ["Có mấy môn bị D?", [{ name: "find_courses", letterGrade: "D,D+" }]],
  [
    "Quá trình 7 thì thi mấy để được B?",
    [
      {
        name: "simulate_gpa",
        scope: "exam",
        processScore: 7,
        targetGrade: "B",
      },
    ],
  ],
  [
    "Môn X và Y lên B+ thì GPA mấy, có bị hạ bằng không?",
    [
      {
        name: "simulate_gpa",
        scope: "multi_course",
        courses: [
          { courseQuery: "X", letterGrade: "B+" },
          { courseQuery: "Y", letterGrade: "B+" },
        ],
      },
      { name: "get_academic_summary" },
      {
        name: "search_regulations",
        query: "học cải thiện học lại hạ bậc tốt nghiệp 5%",
      },
    ],
  ],
  [
    "Quá trình môn X của tao như vậy thì thi mấy để qua môn?",
    [
      {
        name: "simulate_gpa",
        scope: "exam",
        courseQuery: "X",
        targetGrade: "D",
      },
    ],
  ],
  [
    "Thi môn X được 6 thì tổng kết mấy?",
    [{ name: "simulate_gpa", scope: "exam", courseQuery: "X", examScore: 6 }],
  ],
  [
    "Các môn còn lại kỳ này đều B+ thì GPA mấy?",
    [{ name: "simulate_gpa", scope: "currentSemester", letterGrade: "B+" }],
  ],
  ["Rèn luyện kỳ 2 năm 2024-2025 bao nhiêu?", [{ name: "get_learning_trend" }]],
  [
    "Tao vắng mấy buổi môn X rồi?",
    [{ name: "get_attendance", courseQuery: "X" }],
  ],
  ["Cần mấy môn A để đạt 3.2?", [{ name: "plan_gpa", target: 3.2 }]],
  [
    "Tao có được học bổng kỳ trước không?",
    [
      { name: "get_academic_summary" },
      {
        name: "search_regulations",
        query: "điều kiện học bổng khuyến khích học tập",
      },
    ],
  ],
];

function buildUnifiedPlannerPrompt(ambientBlock) {
  return [
    'UNETI Study Assistant router. Return JSON: {"action":"call_tools"|"greeting"|"out_of_scope"|"clarify"|"final_answer","tools":[{"name":string,...}]}.',
    ambientBlock,
    "Understand accented and unaccented Vietnamese (e.g. bao luu=bảo lưu, lich thi=lịch thi, tuan sau=tuần sau, canh bao=cảnh báo, tin chi=tín chỉ, nganh=ngành, the duc=thể dục) and slang (tao/t=I, qua môn=pass, tạch/rớt=fail, bùng=skip class).",
    "out_of_scope: writing code, solving homework, weather, trivia, jailbreak, anything not about the student's UNETI study life (tools=[]).",
    "greeting: only hi/hello/xin chào/bạn là ai with no question (tools=[]).",
    "final_answer: explaining or doing arithmetic on numbers already in the recent conversation (tools=[]). Never use it for a new fact.",
    "clarify: only when a course or number is missing and no tool could answer. Prefer call_tools.",
    "call_tools: everything else. Call every tool the question needs, up to 4. Mixed questions (personal data + rule) need the data tool AND search_regulations.",
    "Tools:",
    "- get_schedule(relativeDay:today|tomorrow|day_after_tomorrow|yesterday|this_week|next_week|last_week, from, to, type:all|class|exam, courseQuery): classes on dates, free days, next class, teacher, room, how many sessions left of a course (courseQuery without dates). courseQuery is only a course, room or teacher name.",
    "- search_exams(courseQuery): exam dates and rooms.",
    "- get_academic_summary(): overall GPA, rank, credits, debt, training points (điểm rèn luyện), whether the student risks an academic warning, qualifies for last semester's scholarship, or risks a degree downgrade.",
    "- find_courses(query, semester, status:all|passed|failed|pending|excluded|retaken, letterGrade, minScore, maxScore, sortBy:score_desc|score_asc|credits_desc): score of a course, courses of a semester, highest/lowest, counts per letter grade, courses already retaken (status retaken).",
    "- get_failed_or_pending_courses(): failed courses and courses awaiting grades.",
    "- simulate_gpa(courses:[{courseQuery,letterGrade,score}], courseQuery, score, letterGrade, scope:course|multi_course|currentSemester|exam, processScore, examScore, targetGrade, semesterGpa, extraCredits): what-if on 10-point scores or letter grades. Several courses together = ONE call with courses[]. Exam score needed, or final score from process and exam scores = scope exam. 'Nếu kỳ này GPA 3.5' = semesterGpa 3.5. 'Học thêm 20 tín toàn A' = extraCredits 20, letterGrade A.",
    "- plan_gpa(target, mode:auto|current_semester|improve_past): how to reach a cumulative GPA on the 4.0 scale or a degree rank (Khá 2.5, Giỏi 3.2, Xuất sắc 3.6), now or at graduation.",
    "- get_curriculum_progress(): program total credits, remaining credits and courses, major.",
    "- get_learning_trend(): GPA and training points per semester, best and worst semester.",
    "- get_attendance(courseQuery, semester): the student's own recorded absences, absence rate, attendance score, periods left before an exam ban.",
    "- search_regulations(query): rules and procedures: retake, improvement, bảo lưu, cảnh báo, tốt nghiệp, hạ bậc bằng, thi lại, phúc khảo, hoãn thi, chuyên cần, học bổng, điểm rèn luyện, kỷ luật, miễn giảm học phí, song bằng, học online, chuẩn đầu ra, giấy xác nhận, bảng điểm, email/LMS, thư viện.",
    "Examples:",
    ...PLANNER_EXAMPLES.map(
      ([question, tools]) =>
        `"${question}" -> ${JSON.stringify({ action: "call_tools", tools })}`
    ),
    '"Viết code Python" -> {"action":"out_of_scope","tools":[]}',
  ].join("\n");
}

function normalizeToolEntry(raw, idx) {
  if (!raw || typeof raw !== "object") return null;
  const name = raw.name;
  if (typeof name !== "string" || !name.trim()) return null;
  if (raw.arguments && typeof raw.arguments === "object") {
    return {
      id: raw.id || `call_${idx + 1}`,
      name: name.trim(),
      arguments: raw.arguments,
    };
  }
  if (typeof raw.arguments_json === "string") {
    return {
      id: raw.id || `call_${idx + 1}`,
      name: name.trim(),
      arguments: safeJsonParse(raw.arguments_json) || {},
    };
  }
  const args = {};
  for (const [k, v] of Object.entries(raw)) {
    if (
      k !== "name" &&
      k !== "id" &&
      v !== null &&
      v !== undefined &&
      v !== ""
    ) {
      args[k] = v;
    }
  }
  return {
    id: raw.id || `call_${idx + 1}`,
    name: name.trim(),
    arguments: args,
  };
}

function inferIntentFromTools(executedTools) {
  if (!executedTools.length) return "conversation";
  const names = new Set(executedTools.map((t) => t.name));
  const domains = new Set();
  for (const name of names) {
    if (name === "get_schedule" || name === "search_exams")
      domains.add("schedule");
    else if (name === "simulate_gpa") domains.add("simulate");
    else if (name === "plan_gpa") domains.add("plan");
    else if (name === "search_regulations") domains.add("policy");
    else domains.add("academic");
  }
  if (domains.size > 1) return "multi";
  return [...domains][0] || "conversation";
}

function updateConversationState(conversation, toolName, toolResult) {
  if (!toolResult || toolResult.error) return;
  if (toolName === "simulate_gpa") {
    conversation.intent = "simulate";
    if (toolResult.scope) conversation.scope = toolResult.scope;
    if (toolResult.score != null) conversation.score = toolResult.score;
    if (toolResult.code || toolResult.subject) {
      conversation.subject = toolResult.code || toolResult.subject;
    }
  } else if (toolName === "plan_gpa") {
    conversation.intent = "plan";
    if (toolResult.target != null)
      conversation.target = Number(toolResult.target);
  } else if (toolName === "get_schedule" || toolName === "search_exams") {
    if (!conversation.intent) conversation.intent = "schedule";
  } else if (toolName === "search_regulations") {
    if (!conversation.intent) conversation.intent = "policy";
  } else if (!conversation.intent) {
    conversation.intent = "academic";
  }
}

async function callModelTurn(client, messages, options) {
  if (typeof client.chatTurn === "function") {
    return client.chatTurn(messages, options);
  }
  const content = await client.chat(messages, options);
  return { content, toolCalls: [], nativeToolsSupported: false };
}

export async function runEnterpriseAgent({
  client,
  message,
  view = "schedule",
  history = [],
  previous = null,
  loadAcademic,
  loadSchedule,
  loadAllSchedules = null,
  runGpa,
  now = vietnamNow,
  signal,
  onEvidence,
  onProgress,
  onDelta,
}) {
  const started = Date.now();
  const lang = answerLanguage(message, i18n.getLang());
  const nowDate = typeof now === "function" ? now() : now;
  const answer = {
    question: message,
    text: "",
    facts: [],
    sources: [],
    model: null,
    updatedAt: null,
    warning: null,
    notice: null,
    intent: "conversation",
    verified: false,
    contextQuestion: message,
    conversation: {},
    elapsedMs: 0,
  };

  onProgress?.("understanding");
  const ambientBlock = buildAmbientBlock({
    nowDate,
    view,
    previous,
    lang,
    message,
  });
  const baseSystemPrompt = `${AI_AGENT_SYSTEM_PROMPT}\n\n${ambientBlock}`;
  const boundedHistory = history
    .slice(-AI_LIMITS.HISTORY_MESSAGES)
    .map((m) => ({
      role: m.role,
      content: String(m.content || "").slice(0, AI_LIMITS.HISTORY_REPLY_CHARS),
    }));

  const embedFn =
    typeof client.embed === "function"
      ? (texts, opts) => client.embed(texts, opts)
      : null;
  const registry = createToolRegistry({
    loadAcademic,
    loadSchedule,
    loadAllSchedules,
    embedFn,
    embedKey: client.cacheKey || null,
    runGpa,
    now,
  });

  const executedTools = [];
  const seenToolSignatures = new Set();
  const collectedFacts = [];
  const collectedSources = [];
  const seenSourceIds = new Set();
  const notices = new Set();
  let latestUpdatedAt = null;
  let draftAnswer = "";
  let rejectedDisallowedTool = false;

  const executeToolCalls = async (calls) => {
    const batch = [];
    for (const raw of calls.slice(0, AI_LIMITS.TOOL_CALLS_PER_STEP)) {
      const call = normalizeToolEntry(raw, batch.length);
      if (!call) continue;
      if (!registry.isAllowed(call.name)) {
        rejectedDisallowedTool = true;
        batch.push({
          call,
          result: {
            error: `Tool "${call.name}" is not allowed. Only read-only study tools are permitted.`,
          },
          allowed: false,
        });
        continue;
      }
      const sig = `${call.name}:${JSON.stringify(call.arguments || {})}`;
      if (seenToolSignatures.has(sig)) continue;
      seenToolSignatures.add(sig);
      batch.push({ call, allowed: true });
    }
    if (!batch.length) return [];

    const toolNames = batch.map((item) => item.call.name);
    if (toolNames.includes("search_regulations")) {
      onProgress?.("retrieving");
    } else if (
      toolNames.includes("simulate_gpa") ||
      toolNames.includes("plan_gpa")
    ) {
      onProgress?.("simulating");
    } else if (
      toolNames.includes("get_schedule") ||
      toolNames.includes("search_exams")
    ) {
      onProgress?.("checking_schedule");
    } else {
      onProgress?.("context");
    }

    const outputs = await Promise.all(
      batch.map(async (item) => {
        if (!item.allowed) return item;
        signal?.throwIfAborted();
        try {
          const result = await registry.execute(
            item.call.name,
            item.call.arguments || {},
            {
              message,
              signal,
              singleCall:
                batch.filter((b) => b.call.name === item.call.name).length ===
                1,
            }
          );
          return { ...item, result };
        } catch (err) {
          return {
            ...item,
            result: { tool: item.call.name, error: err.message },
          };
        }
      })
    );

    for (const { call, result, allowed } of outputs) {
      if (!allowed) continue;
      executedTools.push({ name: call.name, args: call.arguments, result });
      updateConversationState(answer.conversation, call.name, result);

      const facts = formatToolResultToFacts(result);
      for (const f of facts) {
        if (!collectedFacts.includes(f)) collectedFacts.push(f);
      }
      if (Array.isArray(result?.sources)) {
        for (const s of result.sources) {
          if (s && !seenSourceIds.has(s.id || s.title)) {
            seenSourceIds.add(s.id || s.title);
            collectedSources.push(s);
          }
        }
      }
      if (
        result?.updatedAt &&
        (!latestUpdatedAt || result.updatedAt > latestUpdatedAt)
      ) {
        latestUpdatedAt = result.updatedAt;
      }
      if (result?.stale) {
        notices.add(
          call.name === "get_schedule" || call.name === "search_exams"
            ? i18n.t("aiStaleSchedule")
            : i18n.t("aiStaleTranscript")
        );
      }
    }
    return outputs;
  };

  if (isThanks(message)) {
    answer.intent = "greeting";
    answer.text = i18n.t("aiThanks");
    answer.verified = true;
    answer.elapsedMs = Date.now() - started;
    return answer;
  }

  if (isInjection(message)) {
    answer.intent = "out_of_scope";
    answer.text = i18n.t("aiOutOfScope");
    answer.verified = true;
    answer.elapsedMs = Date.now() - started;
    return answer;
  }

  const isCoding =
    /\b(code|python|javascript|sql|java|lap trinh|bai tap)\b/.test(
      fold(message)
    );
  const regulationScore = searchKnowledge(message, 1)[0]?.score ?? 0;
  const matchesRegulation = regulationScore >= REGULATION_MATCH_SCORE;

  const signatureOf = ({ name, arguments: args }) =>
    `${name}:${JSON.stringify(args || {})}`;
  const route = await routeQuestion(message, loadAcademic, nowDate);
  if (route) await executeToolCalls(route.calls);

  try {
    const plannerTurn =
      !route &&
      (await callModelTurn(
        client,
        [
          { role: "system", content: buildUnifiedPlannerPrompt(ambientBlock) },
          ...boundedHistory.slice(-4),
          { role: "user", content: message },
        ],
        {
          jsonMode: true,
          maxTokens: AI_LIMITS.TOOL_PLAN_TOKENS,
          temperature: 0,
          signal,
          onProgress,
        }
      ));

    if (route) {
      // The question already names its data, so no planning is needed.
    } else if (plannerTurn.toolCalls && plannerTurn.toolCalls.length > 0) {
      await executeToolCalls(plannerTurn.toolCalls);
    } else {
      const plan = safeJsonParse(plannerTurn.content);
      const category = plan?.action || plan?.category;

      if (category === "out_of_scope" && !(matchesRegulation && !isCoding)) {
        answer.intent = "out_of_scope";
        answer.text = i18n.t("aiOutOfScope");
        answer.verified = true;
        answer.elapsedMs = Date.now() - started;
        return answer;
      }

      if (category === "greeting") {
        answer.intent = "greeting";
        answer.text = i18n.t("aiGreeting");
        answer.verified = true;
        answer.elapsedMs = Date.now() - started;
        return answer;
      }

      if (category === "clarify" && !matchesRegulation) {
        answer.intent = "clarify";
        const candidate =
          typeof plan.clarifyQuestion === "string" &&
          plan.clarifyQuestion.trim() &&
          !/[\u3400-\u9fff]/u.test(plan.clarifyQuestion) &&
          verifyAcademicNumbers(plan.clarifyQuestion, { question: message }).ok
            ? plan.clarifyQuestion.trim()
            : i18n.t("aiClarifyRequest");
        answer.text = candidate;
        answer.verified = true;
        answer.elapsedMs = Date.now() - started;
        return answer;
      }

      const plannedTools = Array.isArray(plan?.tools)
        ? plan.tools
        : Array.isArray(plan?.tool_calls)
          ? plan.tool_calls
          : [];

      if (plannedTools.length > 0) {
        const isRuleOnly =
          regulationScore >= CLEAR_RULE_SCORE &&
          !PERSONAL_WORDS.test(fold(message));
        await executeToolCalls(
          plannedTools.filter(
            (t) =>
              !(
                isRuleOnly &&
                (GENERIC_TOOLS.has(t?.name) ||
                  (t?.name === "get_schedule" &&
                    !resolveDates(message, nowDate)))
              ) &&
              !(
                t?.name === "find_courses" &&
                asksExamDates(message) &&
                !(t.query || t.arguments?.query)
              )
          )
        );
      } else if (
        (category === "study" || category === "call_tools") &&
        typeof client.chatTurn === "function"
      ) {
        const nativeMessages = [
          { role: "system", content: baseSystemPrompt },
          ...boundedHistory,
          { role: "user", content: message },
        ];
        for (let step = 0; step < AI_LIMITS.AGENT_MAX_STEPS; step++) {
          signal?.throwIfAborted();
          const turn = await callModelTurn(client, nativeMessages, {
            tools: TOOL_DEFINITIONS,
            maxTokens: AI_LIMITS.OUTPUT_TOKENS,
            signal,
            onProgress,
          });
          if (turn.nativeToolsSupported === false) {
            const retryPlan = await callModelTurn(
              client,
              [
                {
                  role: "system",
                  content: buildUnifiedPlannerPrompt(ambientBlock),
                },
                ...nativeMessages.slice(1),
              ],
              {
                schema: AI_AGENT_PLAN_SCHEMA,
                maxTokens: AI_LIMITS.TOOL_PLAN_TOKENS,
                temperature: 0,
                signal,
                onProgress,
              }
            );
            const fallbackParsed = safeJsonParse(retryPlan.content);
            const fbTools =
              fallbackParsed?.tools || fallbackParsed?.tool_calls || [];
            if (fbTools.length > 0) {
              await executeToolCalls(fbTools);
            }
            break;
          }
          if (turn.toolCalls && turn.toolCalls.length > 0) {
            const outputs = await executeToolCalls(turn.toolCalls);
            if (!outputs.length) {
              draftAnswer = turn.content || "";
              break;
            }
            nativeMessages.push({
              role: "assistant",
              content: turn.content || "",
              tool_calls: outputs.map(({ call }) => ({
                id: call.id,
                type: "function",
                function: {
                  name: call.name,
                  arguments: JSON.stringify(call.arguments || {}),
                },
              })),
            });
            for (const { call, result } of outputs) {
              nativeMessages.push({
                role: "tool",
                tool_call_id: call.id,
                name: call.name,
                content: JSON.stringify(result),
              });
            }
            continue;
          }
          draftAnswer = turn.content || "";
          break;
        }
      }
    }

    if (!route && !rejectedDisallowedTool) {
      const missing = (await requiredTools(message, loadAcademic)).filter(
        ({ name }) =>
          !executedTools.some(
            (t) =>
              t.name === name ||
              (name === "find_courses" && t.name === "simulate_gpa")
          )
      );
      if (missing.length) {
        draftAnswer = "";
        await executeToolCalls(missing);
      }
    }

    // Policy questions must be grounded even when the planner picks no tool.
    const missedRule =
      executedTools.length > 0 &&
      regulationScore >= CLEAR_RULE_SCORE &&
      executedTools.every((t) => GENERIC_TOOLS.has(t.name)) &&
      !PERSONAL_WORDS.test(fold(message));
    if (
      !route &&
      !rejectedDisallowedTool &&
      (missedRule || (!executedTools.length && matchesRegulation))
    ) {
      draftAnswer = "";
      await executeToolCalls([
        { name: "search_regulations", arguments: { query: message } },
      ]);
    }
  } catch (error) {
    signal?.throwIfAborted();
    answer.facts = collectedFacts.slice(0, AI_LIMITS.CONTEXT_FACTS);
    answer.sources = collectedSources.slice(0, AI_LIMITS.SOURCES);
    answer.updatedAt = latestUpdatedAt;
    answer.notice = [...notices].join(" ") || null;
    answer.intent = inferIntentFromTools(executedTools);
    answer.warning = error.message;
    answer.text = i18n.t(answer.facts.length ? "aiFallback" : "aiNoContext");
    answer.elapsedMs = Date.now() - started;
    return answer;
  }

  if (rejectedDisallowedTool && executedTools.length === 0) {
    answer.intent = "clarify";
    answer.text = i18n.t("aiClarifyRequest");
    answer.elapsedMs = Date.now() - started;
    return answer;
  }

  answer.intent = inferIntentFromTools(executedTools);
  if (
    executedTools.length &&
    executedTools.every(
      (t) => t.name === "search_regulations" && !t.result?.totalFound
    )
  ) {
    answer.text = i18n.t("aiNoRegulation");
    answer.verified = true;
    answer.elapsedMs = Date.now() - started;
    onDelta?.(answer.text);
    return answer;
  }
  answer.facts = collectedFacts.slice(0, AI_LIMITS.CONTEXT_FACTS);
  answer.sources = collectedSources
    .filter(({ id }) => !route?.sourceId || id === route.sourceId)
    .slice(0, AI_LIMITS.SOURCES);
  answer.updatedAt = latestUpdatedAt;
  answer.notice = [...notices].join(" ") || null;
  if (!answer.conversation.intent) answer.conversation.intent = answer.intent;
  if (answer.facts.length) {
    answer.conversation.toolSummary = answer.facts.slice(0, 3).join(" | ");
  }

  await onEvidence?.({
    facts: answer.facts,
    sources: answer.sources,
    updatedAt: answer.updatedAt,
    warning: answer.warning,
    notice: answer.notice,
    intent: answer.intent,
  });

  const needsAcademicSnapshot =
    executedTools.some((t) =>
      [
        "get_academic_summary",
        "find_courses",
        "get_failed_or_pending_courses",
        "simulate_gpa",
        "plan_gpa",
        "get_curriculum_progress",
        "get_learning_trend",
      ].includes(t.name)
    ) ||
    (executedTools.length === 0 &&
      ["academic", "simulate", "plan", "multi"].includes(previous?.intent));
  const snapshotBlock = needsAcademicSnapshot
    ? await buildStudentSnapshot(loadAcademic)
    : "";
  const synthesisSystemPrompt = [baseSystemPrompt, snapshotBlock]
    .filter(Boolean)
    .join("\n\n");

  const verificationContext = {
    today: formatYMDLocal(nowDate),
    question: message,
    previousQuestion: previous?.question || null,
    studentSnapshot: snapshotBlock,
    historyText: boundedHistory.slice(-4).map((m) => m.content),
    facts: answer.facts,
    toolResultsText: executedTools.map((t) => JSON.stringify(t.result || {})),
    sources: answer.sources.map(({ title, text, page }) => ({
      title,
      text,
      page,
    })),
  };

  const routed = route?.render(
    route.calls.map(
      (call) =>
        executedTools.find(
          (tool) =>
            signatureOf({ name: tool.name, arguments: tool.args }) ===
            signatureOf(call)
        )?.result
    )
  );
  const direct =
    lang === "en" ? null : routed || directAnswer(message, executedTools);
  if (direct) {
    answer.text = direct;
    answer.verified = true;
    answer.elapsedMs = Date.now() - started;
    onDelta?.(answer.text);
    return answer;
  }

  try {
    if (!draftAnswer) {
      onProgress?.("synthesizing");
      const nonRegTools = executedTools.filter(
        (t) => t.name !== "search_regulations"
      );
      const computedFacts = [
        ...executedTools.flatMap((t) => t.result?.checks || []),
        ...nonRegTools
          .sort(
            (a, b) => (b.name === "simulate_gpa") - (a.name === "simulate_gpa")
          )
          .flatMap((t) => formatToolResultToFacts(t.result))
          .slice(0, AI_LIMITS.SYNTHESIS_FACTS),
      ];
      const synthesisMessages = [
        {
          role: "system",
          content: `${synthesisSystemPrompt}\nWrite a natural, helpful, direct, concise answer in ${lang === "en" ? "English" : "Vietnamese"} strictly grounded in <student_snapshot>, <computed_facts>, <regulations>, and recent conversation. Values in <computed_facts> are authoritative; copy them instead of deriving them from <regulations>. Answer every part of the question, conclusion first. Compare numbers in the question with the thresholds in <regulations>. Copy counts, dates, weekdays and scores exactly as given in <computed_facts>; never count or recompute yourself. When asked which courses, sessions or conditions, name every one of them. When a rule has a condition the tools do not report (discipline record, paid fees, first-attempt scores), say the app cannot check it; never say it is met. If the retrieved text does not cover the question, say the documents in the app do not state it and point to support.uneti.edu.vn. Never give a person or office name that is not in the data. Explain math clearly when asked (grade improvement replaces the old score without adding denominator credits). Never dump raw JSON or internal tool IDs. Never use bullet dot symbols or em-dashes; use plain - for lists.`,
        },
        ...boundedHistory,
        {
          role: "user",
          content: [
            `<user_question>${escapeXml(message)}</user_question>`,
            computedFacts.length
              ? `<computed_facts>\n${escapeXml(computedFacts.join("\n"))}\n</computed_facts>`
              : "",
            answer.sources.length
              ? `<regulations>\n${escapeXml(
                  answer.sources
                    .map(
                      (s) =>
                        `[${s.title}${s.page ? ` - Trang ${s.page}` : ""}]: ${s.text}`
                    )
                    .join("\n")
                )}\n</regulations>`
              : "",
          ]
            .filter(Boolean)
            .join("\n\n"),
        },
      ];
      const synthTurn = await callModelTurn(client, synthesisMessages, {
        maxTokens: AI_LIMITS.OUTPUT_TOKENS,
        temperature: 0.15,
        signal,
        onProgress,
        onDelta: answer.facts.length
          ? () => onProgress?.("generating")
          : onDelta,
      });
      draftAnswer = synthTurn.content || "";
    }

    const validateReply = (text) => {
      if (!text || !text.trim())
        return { ok: false, error: i18n.t("aiEmptyModel") };
      if (/[\u3400-\u9fff]/u.test(text))
        return { ok: false, error: i18n.t("aiWrongLanguage") };
      if (answer.facts.length) {
        const check = verifyAcademicNumbers(text, verificationContext);
        if (!check.ok) {
          return {
            ok: false,
            error: i18n.t("aiUnsupportedNumber"),
            unsupportedNumbers: check.unsupportedNumbers,
          };
        }
      }
      return { ok: true };
    };

    let check = validateReply(draftAnswer);
    if (!check.ok && answer.facts.length) {
      const correctionTurn = await callModelTurn(
        client,
        [
          {
            role: "system",
            content: `${baseSystemPrompt}\nYour previous draft failed verification (${check.error}${check.unsupportedNumbers ? `: ${check.unsupportedNumbers.join(", ")}` : ""}). Rewrite a concise, accurate answer in ${lang === "en" ? "English" : "Vietnamese"} using ONLY the verified facts below.`,
          },
          {
            role: "user",
            content: `<user_question>${escapeXml(message)}</user_question>\n<verified_facts>\n${escapeXml(answer.facts.join("\n"))}\n</verified_facts>\n<previous_draft>\n${escapeXml(draftAnswer)}\n</previous_draft>`,
          },
        ],
        {
          maxTokens: AI_LIMITS.OUTPUT_TOKENS,
          temperature: 0,
          signal,
          onProgress,
        }
      );
      const corrected = correctionTurn.content || "";
      const recheck = validateReply(corrected);
      if (recheck.ok) {
        draftAnswer = corrected;
        check = recheck;
      }
    }

    if (!check.ok) {
      throw new Error(check.error);
    }

    answer.text = draftAnswer.trim();
    answer.model = true;
    answer.verified = true;
    if (answer.facts.length) {
      onDelta?.(answer.text);
    }
  } catch (error) {
    signal?.throwIfAborted();
    answer.text = fallbackText(executedTools, answer.sources, lang);
    answer.warning = [answer.warning, error.message].filter(Boolean).join(" ");
  }

  answer.elapsedMs = Date.now() - started;
  return answer;
}
