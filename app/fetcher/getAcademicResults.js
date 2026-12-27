import { callSupportApi } from "./supportApi.js";
import { saveAcademicResults, loadAcademicResults } from "./academicDb.js";
import { getStudentId, loadUser } from "./userStore.js";
import {
  createAuthError,
  captureSession,
  assertSession,
  isAuthError,
} from "./sessionState.js";
import { CONFIG } from "../config.js";
import { API_FIELDS, NON_GPA_SUBJECT_PATTERNS } from "../constants.js";
import { normalizeText, courseKeyOf, numberOf } from "../utils/format.js";
import { logger } from "../utils/logger.js";

const activeFetches = new Map();
const lastFetches = new Map();

function cleanStr(val) {
  const s = String(val ?? "").trim();
  return s || null;
}

export function extractSafeStudentProfile(row) {
  if (!row || typeof row !== "object") return null;
  const profile = {
    cohort: cleanStr(row.KhoaHoc),
    faculty: cleanStr(row.Khoa),
    major: cleanStr(row.ChuyenNganh || row.NganhHoc),
    specialization: cleanStr(row.HT_DM_SinhVien_ChuyenNganh),
    degreeLevel: cleanStr(row.BacDaoTao),
    trainingType: cleanStr(row.LoaiHinhDaoTao),
    campus: cleanStr(row.CoSo),
    academicStatus: cleanStr(row.TrangThaiHocTap),
  };
  return Object.values(profile).some(Boolean) ? profile : null;
}

export function normalizeAttendance(rows) {
  if (!Array.isArray(rows)) return null;
  return rows
    .filter((row) => row && typeof row === "object")
    .map((row) => ({
      semester: cleanStr(row[API_FIELDS.ATTENDANCE_SEMESTER]),
      classSectionId: cleanStr(row[API_FIELDS.ATTENDANCE_CLASS_SECTION_ID]),
      subjectName: cleanStr(row[API_FIELDS.ATTENDANCE_SUBJECT_NAME]),
      lecturer: cleanStr(row[API_FIELDS.ATTENDANCE_LECTURER]),
      excused: numberOf(row[API_FIELDS.ATTENDANCE_EXCUSED]) ?? 0,
      unexcused: numberOf(row[API_FIELDS.ATTENDANCE_UNEXCUSED]) ?? 0,
      absentPeriods: numberOf(row[API_FIELDS.ATTENDANCE_ABSENT_PERIODS]) ?? 0,
      totalPeriods: numberOf(row[API_FIELDS.ATTENDANCE_TOTAL_PERIODS]) ?? 0,
    }))
    .filter((row) => row.subjectName);
}

function parseBoolField(raw) {
  return (
    raw === true ||
    raw === 1 ||
    raw === "1" ||
    String(raw).toLowerCase() === "true"
  );
}

function normalizeCurriculumRow(item) {
  const code = String(
    item[API_FIELDS.CURRICULUM_COURSE_ID] || item.MaHocPhan || ""
  ).trim();
  const name = String(
    item[API_FIELDS.CURRICULUM_COURSE_NAME] ||
      item.TenHocPhan ||
      item.TenMonHoc ||
      ""
  ).trim();
  const rawCredits = item[API_FIELDS.CURRICULUM_CREDITS] ?? item.SoTinChi;
  const credits = Number(rawCredits) || 0;
  const rawIsGpa =
    item[API_FIELDS.CURRICULUM_IS_GPA] !== undefined
      ? item[API_FIELDS.CURRICULUM_IS_GPA]
      : item.IsTinhTBC;
  const isGpa =
    rawIsGpa === undefined || rawIsGpa === null
      ? !NON_GPA_SUBJECT_PATTERNS.some(
          (p) => p.test(name) || p.test(code)
        )
      : parseBoolField(rawIsGpa);
  const category = String(
    item[API_FIELDS.CURRICULUM_CATEGORY] || item.LoaiHocPhan || ""
  ).trim();
  const track = String(
    item[API_FIELDS.CURRICULUM_TRACK] || item.LoaiNganhHoc || ""
  ).trim();
  const role = String(
    item[API_FIELDS.CURRICULUM_ROLE] || item.LoaiMonHoc || ""
  ).trim();
  const mandatoryRaw =
    item[API_FIELDS.CURRICULUM_MANDATORY] !== undefined
      ? item[API_FIELDS.CURRICULUM_MANDATORY]
      : item.BatBuoc;
  return {
    courseId: code,
    courseName: name,
    credits,
    isGpa,
    category: category || null,
    track: track || null,
    role: role || null,
    mandatory:
      mandatoryRaw === undefined || mandatoryRaw === null
        ? null
        : parseBoolField(mandatoryRaw),
    semester: item.HocKy || item.KyHoc || null,
  };
}

function isSpecializationCategory(category) {
  return normalizeText(category || "") === "chuyen nganh rieng";
}

function isReplacementRole(role) {
  return normalizeText(role || "").includes("thay the");
}

export function computeCurriculumSummary({
  ctkBody = [],
  majorCtkBody = [],
  profile = null,
  subjects = [],
} = {}) {
  const studentRows = ctkBody
    .filter((item) => item && typeof item === "object")
    .map(normalizeCurriculumRow)
    .filter((row) => row.courseId);
  const majorRows = majorCtkBody
    .filter((item) => item && typeof item === "object")
    .map(normalizeCurriculumRow)
    .filter((row) => row.courseId);

  const cohort =
    cleanStr(ctkBody[0]?.[API_FIELDS.CURRICULUM_KHOA_HOC]) ||
    cleanStr(majorCtkBody[0]?.[API_FIELDS.CURRICULUM_KHOA_HOC]) ||
    profile?.cohort ||
    null;
  const major =
    cleanStr(ctkBody[0]?.[API_FIELDS.CURRICULUM_NGANH_HOC]) ||
    cleanStr(majorCtkBody[0]?.[API_FIELDS.CURRICULUM_NGANH_HOC]) ||
    profile?.major ||
    null;

  if (!studentRows.length && !majorRows.length && !cohort && !major) return null;

  const commonMap = new Map();
  const trackGroups = new Map();

  const registerRow = (row, allowCommon) => {
    const key = row.courseId.toLowerCase();
    if (isSpecializationCategory(row.category)) {
      const trackName = row.track || "Mặc định";
      if (!trackGroups.has(trackName)) trackGroups.set(trackName, new Map());
      if (!trackGroups.get(trackName).has(key)) {
        trackGroups.get(trackName).set(key, row);
      }
    } else if (allowCommon && !commonMap.has(key)) {
      commonMap.set(key, row);
    }
  };

  for (const row of studentRows) {
    registerRow(row, true);
  }
  const hasStudentCurriculum = studentRows.length > 0;
  const hasStudentTracks = trackGroups.size > 0;
  for (const row of majorRows) {
    if (!hasStudentCurriculum) {
      registerRow(row, true);
    } else if (!hasStudentTracks && isSpecializationCategory(row.category)) {
      registerRow(row, false);
    }
  }

  const availableSpecializations = [...trackGroups.keys()];
  let selectedSpecialization = profile?.specialization || null;
  let chosenTrackName = null;

  if (availableSpecializations.length > 0) {
    if (selectedSpecialization) {
      const normSpec = normalizeText(selectedSpecialization);
      chosenTrackName =
        availableSpecializations.find(
          (t) =>
            normalizeText(t) === normSpec ||
            normalizeText(t).includes(normSpec) ||
            normSpec.includes(normalizeText(t))
        ) || null;
    }
    if (!chosenTrackName && subjects.length > 0) {
      const takenCodes = new Set();
      const takenNames = new Set();
      for (const s of subjects) {
        if (s.subjectId) takenCodes.add(String(s.subjectId).trim().toLowerCase());
        if (s.courseId) {
          const cid = String(s.courseId).trim().toLowerCase();
          takenCodes.add(cid);
          if (cid.length >= 6) takenCodes.add(cid.slice(-6));
        }
        if (s.subjectName) takenNames.add(normalizeText(s.subjectName));
      }
      let bestOverlap = 0;
      for (const [trackName, courseMap] of trackGroups.entries()) {
        let overlap = 0;
        for (const c of courseMap.values()) {
          if (
            takenCodes.has(c.courseId.toLowerCase()) ||
            takenNames.has(normalizeText(c.courseName))
          ) {
            overlap++;
          }
        }
        if (overlap > bestOverlap) {
          bestOverlap = overlap;
          chosenTrackName = trackName;
        }
      }
    }
    if (!chosenTrackName) {
      chosenTrackName = availableSpecializations[0];
    }
    if (!selectedSpecialization && chosenTrackName !== "Mặc định") {
      selectedSpecialization = chosenTrackName;
    }
  }

  const activeCourses = [...commonMap.values()];
  const activeCodes = new Set(activeCourses.map((c) => c.courseId.toLowerCase()));

  if (chosenTrackName && trackGroups.has(chosenTrackName)) {
    const trackCourses = [...trackGroups.get(chosenTrackName).values()];
    const hasThesisOrMandatory = trackCourses.some((c) => !isReplacementRole(c.role));
    for (const c of trackCourses) {
      if (hasThesisOrMandatory && isReplacementRole(c.role)) continue;
      if (activeCodes.has(c.courseId.toLowerCase())) continue;
      activeCodes.add(c.courseId.toLowerCase());
      activeCourses.push(c);
    }
  }

  let totalRequiredCredits = 0;
  let nonGpaCredits = 0;
  for (const c of activeCourses) {
    if (c.isGpa) totalRequiredCredits += c.credits;
    else nonGpaCredits += c.credits;
  }
  const totalProgramCredits = totalRequiredCredits + nonGpaCredits;

  return {
    cohort,
    major,
    specialization: selectedSpecialization,
    availableSpecializations:
      availableSpecializations.length > 1 ? availableSpecializations : undefined,
    totalRequiredCredits: totalRequiredCredits || null,
    nonGpaCredits,
    totalProgramCredits: totalProgramCredits || null,
    totalCourses: activeCourses.length,
    courses: activeCourses,
  };
}

export async function getAcademicResults(options = {}) {
  const snapshot = captureSession();
  const requestKey = snapshot.generation;
  const force = options?.force === true;
  const throttleMs = CONFIG.ACADEMIC_REFRESH_THROTTLE_MS || 60000;
  if (!force && Date.now() - (lastFetches.get(requestKey) || 0) < throttleMs) {
    const cached = await loadAcademicResults();
    if (cached?.subjects?.length) {
      return cached;
    }
  }

  if (activeFetches.has(requestKey)) return activeFetches.get(requestKey);

  const activeFetchPromise = (async () => {
    try {
      logger.info("[academic] fetching academic results from support API");

      const studentId = await getStudentId();
      if (!studentId) {
        throw createAuthError(
          "Student ID not found. Please log in to UNETI Support."
        );
      }

      assertSession(snapshot);
      const gradesUrl = `${CONFIG.UNETI_GRADES_ENDPOINT}?${API_FIELDS.GRADES_STUDENT_ID}=${encodeURIComponent(studentId)}`;
      const gpaUrl = `${CONFIG.UNETI_GPA_ENDPOINT}?${API_FIELDS.GRADES_STUDENT_ID}=${encodeURIComponent(studentId)}`;
      const scheduleUrl = `${CONFIG.UNETI_SCHEDULE_ENDPOINT}?${API_FIELDS.GRADES_STUDENT_ID}=${encodeURIComponent(studentId)}`;
      const curriculumEquivEndpoint =
        CONFIG.UNETI_CURRICULUM_EQUIV_ENDPOINT || CONFIG.UNETI_CURRICULUM_ENDPOINT;
      const curriculumUrl = `${curriculumEquivEndpoint}?${API_FIELDS.CURRICULUM_STUDENT_ID}=${encodeURIComponent(studentId)}`;

      const [
        gradesJson,
        gpaJson,
        schedJson,
        curriculumJson,
        attendanceJson,
        user,
      ] = await Promise.all([
          callSupportApi({
            signal: snapshot.signal,
            endpoint: gradesUrl,
            method: "GET",
            label: "academic-grades",
          }),
          callSupportApi({
            signal: snapshot.signal,
            endpoint: gpaUrl,
            method: "GET",
            label: "academic-gpa",
          }),
          callSupportApi({
            signal: snapshot.signal,
            endpoint: scheduleUrl,
            method: "GET",
            label: "academic-schedule",
          }).catch((error) => {
            if (isAuthError(error) || snapshot.signal.aborted) throw error;
            return null;
          }),
          callSupportApi({
            signal: snapshot.signal,
            endpoint: curriculumUrl,
            method: "GET",
            label: "academic-curriculum",
          }).catch(async (error) => {
            if (isAuthError(error) || snapshot.signal.aborted) throw error;
            if (curriculumEquivEndpoint !== CONFIG.UNETI_CURRICULUM_ENDPOINT) {
              const fallbackUrl = `${CONFIG.UNETI_CURRICULUM_ENDPOINT}?${API_FIELDS.CURRICULUM_STUDENT_ID}=${encodeURIComponent(studentId)}`;
              return callSupportApi({
                signal: snapshot.signal,
                endpoint: fallbackUrl,
                method: "GET",
                label: "academic-curriculum-fallback",
              }).catch((fallbackErr) => {
                if (isAuthError(fallbackErr) || snapshot.signal.aborted) {
                  throw fallbackErr;
                }
                return null;
              });
            }
            return null;
          }),
          callSupportApi({
            signal: snapshot.signal,
            endpoint: `${CONFIG.UNETI_ATTENDANCE_ENDPOINT}?${API_FIELDS.GRADES_STUDENT_ID}=${encodeURIComponent(studentId)}`,
            method: "GET",
            label: "academic-attendance",
          }).catch((error) => {
            if (isAuthError(error) || snapshot.signal.aborted) throw error;
            return null;
          }),
          loadUser(),
        ]);

      assertSession(snapshot);
      const profile = extractSafeStudentProfile(user);
      const gradesBody = gradesJson?.body || [];
      const gpaBody = gpaJson?.body || [];
      const schedBody = schedJson?.body || [];
      const ctkBody =
        curriculumJson?.body ||
        (Array.isArray(curriculumJson) ? curriculumJson : []);

      for (const rows of [gradesBody, gpaBody, schedBody, ctkBody]) {
        if (
          !Array.isArray(rows) ||
          rows.length > 10000 ||
          rows.some(
            (row) => !row || typeof row !== "object" || Array.isArray(row)
          )
        )
          throw new Error("Invalid academic response");
      }
      const studentKhoaHoc =
        ctkBody[0]?.[API_FIELDS.CURRICULUM_KHOA_HOC] || profile?.cohort || null;
      const studentNganhHoc =
        ctkBody[0]?.[API_FIELDS.CURRICULUM_NGANH_HOC] || profile?.major || null;

      let majorCtkBody = [];
      if (
        studentKhoaHoc &&
        studentNganhHoc &&
        CONFIG.UNETI_MAJOR_CURRICULUM_ENDPOINT
      ) {
        const majorCurriculumUrl = `${CONFIG.UNETI_MAJOR_CURRICULUM_ENDPOINT}?KhoaHoc=${encodeURIComponent(studentKhoaHoc)}&NganhHoc=${encodeURIComponent(studentNganhHoc)}`;
        const majorJson = await callSupportApi({
          signal: snapshot.signal,
          endpoint: majorCurriculumUrl,
          method: "GET",
          label: "academic-major-curriculum",
        }).catch((error) => {
          if (isAuthError(error) || snapshot.signal.aborted) throw error;
          return null;
        });
        majorCtkBody =
          majorJson?.body || (Array.isArray(majorJson) ? majorJson : []);
      }

      const curriculumMap = new Map();
      function registerCurriculumCourse(code, name, credits, isTinhTBC) {
        const parsedCredits = Number(credits) || 0;
        const entry = {
          code: code ? String(code).trim() : "",
          name: name ? String(name).trim() : "",
          credits: parsedCredits,
          isTinhTBC:
            isTinhTBC === true ||
            isTinhTBC === 1 ||
            isTinhTBC === "1" ||
            String(isTinhTBC).toLowerCase() === "true",
        };
        if (code) {
          curriculumMap.set(`code:${String(code).trim().toLowerCase()}`, entry);
        }
        if (name) {
          curriculumMap.set(`name:${normalizeText(name)}`, entry);
        }
      }

      for (const item of majorCtkBody) {
        registerCurriculumCourse(
          item[API_FIELDS.CURRICULUM_COURSE_ID],
          item[API_FIELDS.CURRICULUM_COURSE_NAME],
          item[API_FIELDS.CURRICULUM_CREDITS],
          item[API_FIELDS.CURRICULUM_IS_GPA]
        );
      }

      for (const item of ctkBody) {
        registerCurriculumCourse(
          item[API_FIELDS.CURRICULUM_COURSE_ID],
          item[API_FIELDS.CURRICULUM_COURSE_NAME],
          item[API_FIELDS.CURRICULUM_CREDITS],
          item[API_FIELDS.CURRICULUM_IS_GPA]
        );
      }

      for (const item of gradesBody) {
        const rawExclude = item[API_FIELDS.GRADES_EXCLUDED_GPA];
        const isExcluded =
          rawExclude === true ||
          rawExclude === 1 ||
          rawExclude === "1" ||
          String(rawExclude).toLowerCase() === "true";
        registerCurriculumCourse(
          item[API_FIELDS.GRADES_COURSE_ID] ||
            item[API_FIELDS.GRADES_SUBJECT_ID],
          item[API_FIELDS.GRADES_SUBJECT_NAME],
          item[API_FIELDS.GRADES_CREDITS],
          !isExcluded
        );
      }

      const semesterSummaries = {};
      for (const item of gpaBody) {
        const semName = item[API_FIELDS.GPA_SEMESTER_NAME] || "Không rõ học kỳ";
        semesterSummaries[semName] = {
          semGpa10: item[API_FIELDS.GPA_SEMESTER_10] ?? null,
          semGpa4: item[API_FIELDS.GPA_SEMESTER_4] ?? null,
          cumGpa10: item[API_FIELDS.GPA_CUMULATIVE_10] ?? null,
          cumGpa4: item[API_FIELDS.GPA_CUMULATIVE_4] ?? null,
          registeredCredits: item[API_FIELDS.GPA_REGISTERED_CREDITS] ?? 0,
          accumulatedCredits: item[API_FIELDS.GPA_ACCUMULATED_CREDITS] ?? 0,
          debtCredits: item[API_FIELDS.GPA_DEBT_CREDITS] ?? 0,
          academicRank: item[API_FIELDS.GPA_ACADEMIC_RANK] || "",
          semesterRank: "",
          academicAction: "",
          trainingPoint: item[API_FIELDS.GPA_TRAINING_POINT] ?? null,
          trainingRank: item[API_FIELDS.GPA_TRAINING_RANK] || "",
        };
      }

      const latestSem = gpaBody[0] || null;
      const globalSummary = latestSem
        ? {
            registeredCredits:
              latestSem[API_FIELDS.GPA_REGISTERED_CREDITS] ?? 0,
            accumulatedCredits:
              latestSem[API_FIELDS.GPA_ACCUMULATED_CREDITS] ?? 0,
            debtCredits: latestSem[API_FIELDS.GPA_DEBT_CREDITS] ?? 0,
            academicRank: latestSem[API_FIELDS.GPA_ACADEMIC_RANK] || "",
            cumGpa4: latestSem[API_FIELDS.GPA_CUMULATIVE_4] ?? null,
            cumGpa10: latestSem[API_FIELDS.GPA_CUMULATIVE_10] ?? null,
          }
        : {
            registeredCredits: 0,
            accumulatedCredits: 0,
            debtCredits: 0,
            academicRank: "",
            cumGpa4: null,
            cumGpa10: null,
          };

      const gradeSubjects = gradesBody.map((g) => {
        const letter = (g[API_FIELDS.GRADES_LETTER] || "").trim().toUpperCase();
        const point = g[API_FIELDS.GRADES_GRADE_POINT] ?? null;
        const finalScore = g[API_FIELDS.GRADES_FINAL_SCORE] ?? null;
        const isPending = !letter && point === null && finalScore === null;
        const subjectId = g[API_FIELDS.GRADES_SUBJECT_ID] || "";
        const courseId = g[API_FIELDS.GRADES_COURSE_ID] || "";
        const classSectionId = g[API_FIELDS.GRADES_CLASS_SECTION_ID] || "";
        const subjectName = g[API_FIELDS.GRADES_SUBJECT_NAME] || "";

        const rawExclude = g[API_FIELDS.GRADES_EXCLUDED_GPA];
        const isMarkedExclude =
          rawExclude === true ||
          rawExclude === 1 ||
          rawExclude === "1" ||
          String(rawExclude).toLowerCase() === "true";

        const matchedCurriculum =
          (courseId
            ? curriculumMap.get(`code:${courseId.toLowerCase()}`)
            : null) || curriculumMap.get(`name:${normalizeText(subjectName)}`);

        let isPatternExcluded = false;
        for (const pattern of NON_GPA_SUBJECT_PATTERNS) {
          if (pattern.test(subjectName) || pattern.test(courseId)) {
            isPatternExcluded = true;
            break;
          }
        }

        const credits =
          numberOf(
            g[API_FIELDS.GRADES_CREDITS] ?? matchedCurriculum?.credits
          ) ?? 0;
        const excludedFromGpa =
          isMarkedExclude ||
          (matchedCurriculum ? !matchedCurriculum.isTinhTBC : false) ||
          isPatternExcluded ||
          Number(credits) <= 0;

        const courseKey = courseKeyOf({ courseId, subjectId, classSectionId });

        return {
          subjectId,
          courseId,
          classSectionId,
          courseKey,
          excludedFromGpa,
          subjectCode: classSectionId || courseId,
          subjectName,
          credits,
          letter,
          gradePoint: point,
          finalScore,
          isPending,
          semester: g[API_FIELDS.GRADES_SEMESTER] || "Không rõ học kỳ",
          className: g[API_FIELDS.GRADES_CLASS_NAME] || "",
          raw: g,
        };
      });

      const gradeClassSectionIds = new Set(
        gradeSubjects.map((s) => s.classSectionId).filter(Boolean)
      );

      const schedDots = [
        ...new Set(schedBody.map((x) => x.TenDot).filter(Boolean)),
      ];
      const latestSchedDot =
        schedDots.length > 0 ? schedDots[schedDots.length - 1] : null;
      const currentSchedItems = latestSchedDot
        ? schedBody.filter((item) => item.TenDot === latestSchedDot)
        : schedBody;

      const scheduleSubjectMap = new Map();
      for (const item of currentSchedItems) {
        const classSectionId =
          item.MaLopHocPhan || item[API_FIELDS.GRADES_CLASS_SECTION_ID] || "";
        if (
          !classSectionId ||
          gradeClassSectionIds.has(classSectionId) ||
          scheduleSubjectMap.has(classSectionId)
        ) {
          continue;
        }

        const subjectName =
          item.TenMonHoc || item[API_FIELDS.GRADES_SUBJECT_NAME] || "";
        if (!subjectName) {
          continue;
        }

        let extractedCourseCode =
          item.MaHocPhan ||
          item[API_FIELDS.GRADES_COURSE_ID] ||
          item.MaMonHoc ||
          "";
        if (!extractedCourseCode && classSectionId.length >= 10) {
          extractedCourseCode = classSectionId.slice(4, 10);
        }

        const matchedCurriculum =
          (extractedCourseCode
            ? curriculumMap.get(`code:${extractedCourseCode.toLowerCase()}`)
            : null) || curriculumMap.get(`name:${normalizeText(subjectName)}`);

        let isPatternExcluded = false;
        for (const pattern of NON_GPA_SUBJECT_PATTERNS) {
          if (pattern.test(subjectName) || pattern.test(extractedCourseCode)) {
            isPatternExcluded = true;
            break;
          }
        }

        const credits =
          matchedCurriculum?.credits ??
          numberOf(item.SoTinChi ?? item[API_FIELDS.GRADES_CREDITS]) ??
          0;
        const excludedFromGpa =
          (matchedCurriculum ? !matchedCurriculum.isTinhTBC : false) ||
          isPatternExcluded ||
          credits <= 0;

        const semesterLabel =
          item.TenDot ||
          (item.HocKy && item.NamHoc
            ? `${item.HocKy} (${item.NamHoc})`
            : "Học kỳ hiện tại");
        const courseKey = courseKeyOf({
          courseId: extractedCourseCode,
          classSectionId,
        });

        scheduleSubjectMap.set(classSectionId, {
          subjectId: item.MaMonHoc || item[API_FIELDS.GRADES_SUBJECT_ID] || "",
          courseId: extractedCourseCode || classSectionId,
          classSectionId,
          courseKey,
          excludedFromGpa,
          subjectCode: classSectionId,
          subjectName,
          credits,
          letter: "",
          gradePoint: null,
          finalScore: null,
          isPending: true,
          semester: semesterLabel,
          className: item.TenLopHoc || item[API_FIELDS.GRADES_CLASS_NAME] || "",
          raw: item,
        });
      }

      const pendingSubjects = [...scheduleSubjectMap.values()];
      logger.info(
        `[academic] schedule contributed ${pendingSubjects.length} pending subjects`
      );

      const combined = [...pendingSubjects, ...gradeSubjects];
      const subjects = combined.map((item, index) => ({
        ...item,
        sourceIndex: index,
      }));

      const curriculum = computeCurriculumSummary({
        ctkBody,
        majorCtkBody,
        profile,
        subjects,
      });

      const parsed = {
        source_url: "https://support.uneti.edu.vn/hoc-tap/ket-qua-hoc-tap",
        profile,
        subjects,
        summary: globalSummary,
        semesterSummaries,
        currentSemester: latestSchedDot,
        curriculum,
        attendance: normalizeAttendance(attendanceJson?.body),
      };

      assertSession(snapshot);
      await saveAcademicResults(parsed, { owner: studentId, snapshot });
      assertSession(snapshot);
      logger.info(
        `[academic] saved ${subjects.length} subjects and GPA summaries`
      );
      lastFetches.clear();
      lastFetches.set(requestKey, Date.now());
      return parsed;
    } finally {
      activeFetches.delete(requestKey);
    }
  })();

  activeFetches.set(requestKey, activeFetchPromise);
  return activeFetchPromise;
}
