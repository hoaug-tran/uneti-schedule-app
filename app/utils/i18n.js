const LANGUAGES = {
  VI: "vi",
  EN: "en",
};

const TRANSLATIONS = {
  vi: {
    aiScheduleDay: "Lịch ngày {date}",
    aiScheduleWeek: "Lịch từ {from} đến {to}",
    aiScheduleItem: "{subject} - {time} - {room}",
    aiUnderstanding: "Đang hiểu yêu cầu…",
    aiCourseResult:
      "Nếu {subject} đạt {score}/10, GPA tích lũy mô phỏng từ {current} thành {projected}. Điểm chính thức không thay đổi.",
    aiClarifyRequest:
      "Mình chưa xác định được yêu cầu. Bạn muốn xem lịch ngày nào, hay tính GPA cho môn/học kỳ nào?",
    aiChooseSemester:
      "Chưa xác định chắc học kỳ hiện tại. Bạn muốn tính học kỳ nào? Các kỳ có môn chờ điểm: {semesters}.",
    aiTermAssumption:
      "Mô phỏng kỳ {semester}: {count} học phần, {credits} tín chỉ, đều đạt {score}/10.",
    aiTermResult:
      "Nếu {count} học phần tính GPA ({credits} tín chỉ) kỳ {semester} đều đạt {score}/10, GPA kỳ là {termGpa}; GPA tích lũy mô phỏng từ {current} thành {projected}. Đây là giả định, không thay đổi điểm.",
    aiBriefSummary:
      "GPA tích lũy: {gpa}; tín chỉ tích lũy: {credits}. Có {pending} học phần chờ điểm.",
    aiBriefLocalSummary:
      "GPA do app tính: {gpa}, trên {credits} tín chỉ có điểm. Có {pending} học phần chờ điểm.",

    title: "Lịch học UNETI",
    updated: "Cập nhật",
    cachedDataWarning:
      "Lịch đã lưu quá 6 giờ. Nhấn Làm mới khi có kết nối mạng.",
    week: "Tuần",
    checkUpdate: "Cập nhật",
    login: "Đăng nhập",
    loginAgain: "Đăng nhập lại",
    logout: "Đăng xuất",
    refresh: "Làm mới",
    minimize: "Thu nhỏ",
    exit: "Thoát",
    previous: "Trước",
    currentWeek: "Hiện tại",
    next: "Sau",
    noData: "Chưa có dữ liệu",
    noDataDesc: "Chưa có dữ liệu lịch. Bạn cần đăng nhập để tải lịch.",
    period: "Tiết",
    instructor: "GV",
    noClass: "Không có lịch học trong ngày",
    checking: "Đang kiểm tra...",
    loading: "Đang tải...",
    loginSuccess: "Đăng nhập thành công, lịch đã cập nhật!",
    loginFailed: "Đăng nhập thất bại:",
    scheduleUpdated: "Lịch đã cập nhật!",
    loadFailed: "Không tải được lịch:",
    sessionExpired: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.",
    renderError: "Có lỗi khi hiển thị:",
    checkError: "Lỗi kiểm tra:",
    latestVersion: "Bạn đang dùng phiên bản mới nhất",
    newUpdate: "Có bản cập nhật mới",
    clickToUpdate: "Bấm để cập nhật ngay.",
    updateNow: "Cập nhật ngay",
    updating: "Đang cập nhật",
    updateFailed: "Không thể bắt đầu tải cập nhật.",
    updateDownloaded: "Đã tải xong, đang khởi động lại...",
    updateError: "Lỗi khi kiểm tra cập nhật",
    offlineWarning: "Bạn đang Offline, lịch có thể không là mới nhất",
    onlineRestored: "Bạn đang Online",
    offlineMode: "Đang dùng dữ liệu đã lưu (Offline)",
    fetchingWeek: "Đang tải lịch tuần...",
    fetchingGpa: "Đang làm mới điểm & GPA...",
    fetchSuccess: "Đã tải lịch thành công",
    gpaRefreshSuccess: "Đã cập nhật bảng điểm & GPA!",
    gpaRefreshError: "Lỗi làm mới bảng điểm:",
    noDataForWeek: "Không có dữ liệu cho tuần này",
    trayStartWithWindows: "Khởi động cùng Windows",
    trayClearSchedule: "Xoá dữ liệu lịch",
    trayClearUserData: "Đăng xuất",
    trayViewLogs: "Xem nhật ký",
    trayAbout: "Giới thiệu",
    trayAutoUpdate: "Tự động kiểm tra cập nhật",
    trayExit: "Thoát",
    refreshReminder:
      "Để đảm bảo lịch luôn chính xác, bạn nên bấm Làm mới thường xuyên",
    aboutTitle: "Về Widget Lịch học UNETI",
    aboutDeveloper: "Phát triển bởi",
    aboutVersion: "Phiên bản",
    aboutGitHub: "GitHub",
    aboutEmail: "Email",
    updateChecking: "Đang kiểm tra cập nhật...",
    updateAvailable: "Có bản cập nhật mới",
    updateAvailableMessage:
      "Có bản cập nhật mới: v{version}. Bấm để cập nhật ngay!",
    updateDownloading: "Đang tải cập nhật",
    updateRestarting: "Đang khởi động lại...",
    updateNotAvailable: "Bạn đang dùng bản mới nhất",
    updateSuccess: "Cập nhật thành công lên phiên bản {version}!",
    updateLater: "Để sau",
    updateRestart: "Khởi động lại",
    updateCurrentVersion: "Phiên bản hiện tại",
    updateNewVersion: "Phiên bản mới",
    trayCheckUpdate: "Kiểm tra cập nhật",
    staleDataWarning:
      "Dữ liệu lịch có thể đã cũ. Vui lòng Đăng xuất và Đăng nhập lại để làm mới.",
    gpaTitle: "GPA tích lũy",
    gpaCurrentTitle: "GPA hiện tại: {gpa} - {credits}",
    gpaLoading: "Đang tải dữ liệu học tập...",
    gpaNoDataTitle: "Không có dữ liệu",
    gpaNoDataDesc: "Chưa tìm thấy bảng điểm môn học nào.",
    gpaTargetExcellent: "Xuất sắc (≥ 3.60)",
    gpaTargetGood: "Giỏi (≥ 3.20)",
    gpaTargetFair: "Khá (≥ 2.50)",
    gpaAchieved: "Đã đạt mục tiêu {target}. Giữ vững phong độ!",
    gpaImproveNeeded: "Cần cải thiện điểm A cho {count} môn để đạt mục tiêu",
    gpaColSubject: "Môn học",
    gpaColCredits: "TC",
    gpaColLetter: "Điểm chữ",
    gpaColScore: "Tổng kết",
    gpaColSuggest: "Gợi ý",
    gpaSemSummary: "GPA học kỳ: {gpa} - {credits} TC tích lũy",
    gpaCurrentSemSummary: "{credits} TC đăng ký",
    gpaTagNoGpa: "Không tính GPA",
    gpaTagPending: "Chưa có điểm",
    gpaTagNeedA: "Cần A",
    gpaTagPendingLetter: "Chờ điểm",
    scheduleTab: "Lịch",
    unknownSemester: "Học kỳ chưa xác định",
    gpaCreditsUnit: "TC",
    gpaNotLoggedInTitle: "Chưa đăng nhập",
    gpaNotLoggedInDesc: "Bạn cần đăng nhập để xem bảng điểm và tính GPA.",
    gpaSummaryActual: "Thực tế",
    gpaSummaryProjected: "Dự kiến",
    gpaSummaryDelta: "Chênh lệch",
    gpaSummaryCredits: "TC tích lũy",
    gpaSummaryRank: "Xếp loại",
    gpaPlanImprove: "Cần cải thiện",
    gpaPlanAchieved: "Đã đạt {target}",
    gpaPlanImpossible: "Mục tiêu vượt mức tối đa",
    gpaResetBtn: "Xóa điểm dự kiến",
    gpaAutoSuggestBtn: "Gợi ý tự động",
    gpaProjectedCol: "Dự kiến",
    gpaTargetCol: "Mục tiêu",
    gpaTargetLabel: "Mục tiêu",
    gpaCustomSelected: "Đã chọn: {count} môn ({credits} TC)",
    gpaCustomSelectSubject: "Chọn",
    gpaCustomUnselect: "Xoá",
    gpaCustomReset: "Đặt lại gợi ý",
    gpaCustomNeedMore: "Cần chọn thêm ít nhất {credits} TC",
    gpaCustomDeficit: "Còn thiếu {delta} GPA",
    gpaCustomTargetAchieved: "Đạt mục tiêu ({gpa})",
    gpaCustomInsufficientNotice: "Chưa đủ để đạt mục tiêu",
    gpaCustomNeedGrade: "Cần {grade}",
    gpaCustomClickToToggle: "Bấm để chọn/bỏ chọn môn cải thiện",
    aiTitle: "Trợ lý học tập",
    aiBack: "Về lịch học",
    aiConnectionSettings: "Cài đặt kết nối",
    aiHeading: "Trợ lý",
    aiNewChat: "Cuộc trò chuyện mới",
    aiSettings: "Cài đặt AI",
    aiWelcome: "Bạn cần hỗ trợ gì?",
    aiPlaceholder: "Hỏi về lịch học, điểm số…",
    aiQuestionLabel: "Nhập câu hỏi",
    aiSend: "Gửi",
    aiStop: "Dừng trả lời",
    aiTomorrow: "Lịch ngày mai",
    aiTomorrowPrompt: "Ngày mai tôi học gì?",
    aiGpa: "GPA hiện tại",
    aiGpaPrompt: "Tóm tắt GPA và tín chỉ của tôi",
    aiPolicy: "Quy chế học lại",
    aiPolicyPrompt: "Quy định học lại và cải thiện điểm?",
    aiServerNotice: "Câu hỏi và dữ liệu liên quan được gửi tới server AI.",
    aiDefaultServer: "Server mặc định",
    aiCustom: "API riêng",
    aiModelPlaceholder: "Nhập tên model của nhà cung cấp",
    aiOptional: "Không bắt buộc",
    aiProvider: "Loại API",
    aiDeleteKey: "Xóa key đã lưu",
    aiServerInfo: "Kết nối trực tiếp tới server mặc định.",
    aiTest: "Kiểm tra kết nối",
    aiSave: "Lưu",
    aiPrivacyTitle: "Dữ liệu & nguồn tham khảo",
    aiPrivacy:
      "Chỉ gửi câu hỏi và phần lịch/điểm cần thiết. Không gửi thông tin đăng nhập. Chat được xóa khi đổi tài khoản. Quy chế cần đối chiếu đúng khóa và văn bản bổ sung.",
    aiConnection: "Kết nối",
    aiReplying: "Đang trả lời…",
    aiSources: "Nguồn tham khảo",
    aiDetails: "Chi tiết dữ liệu",
    aiRetryModel: "Thử lại AI",
    aiContext: "Đang đọc dữ liệu…",
    aiRetrieving: "Đang tra nguồn…",
    aiConnecting: "Đang kết nối AI…",
    aiQueued: "Đang chờ lượt…",
    aiProcessing: "AI đang xử lý…",
    aiGenerating: "AI đang soạn…",
    aiSavedKey: "Đã lưu key - để trống để giữ",
    aiKeyPendingRemoval: "Key sẽ được xóa khi lưu",
    aiTesting: "Đang kiểm tra…",
    aiUnlistedModel:
      "Đã kết nối. Model chưa được liệt kê; kiểm tra lại tên hoặc alias.",
    aiConnected: "Kết nối thành công.",
    aiStopped: "Đã dừng.",
    aiSending: "Đang gửi…",
    aiRetry: "Thử lại",
    aiInvalidConnection: "Cấu hình kết nối không hợp lệ.",
    aiMissingConnection: "Nhập địa chỉ API và tên model.",
    aiInvalidKey: "API key không hợp lệ.",
    aiHttpsRequired: "Dùng HTTPS hoặc HTTP trên máy này.",
    aiInvalidProvider: "Loại API không hợp lệ.",
    aiInvalidSettings: "Cấu hình không hợp lệ.",
    aiChooseMode: "Chọn kết nối mặc định hoặc tùy chỉnh.",
    aiDefaultConfiguration: "Kết nối mặc định không cần cấu hình thêm.",
    aiHttp400: "API không chấp nhận tham số yêu cầu",
    aiHttp401: "API key thiếu hoặc không đúng",
    aiHttp403: "API từ chối quyền truy cập",
    aiHttp404: "Không tìm thấy API hoặc model",
    aiHttp429: "AI đang giới hạn lượt gọi, hãy thử lại sau",
    aiHttp502: "Server AI chưa sẵn sàng",
    aiHttp503: "AI đang bận",
    aiHttp504: "Server AI phản hồi quá lâu",
    aiRequestFailed: "Không gọi được API",
    aiResponseTooLarge: "Phản hồi AI quá lớn.",
    aiInvalidJson:
      "Địa chỉ API trả về trang web thay vì JSON. Kiểm tra Base URL.",
    aiTimeout: "AI phản hồi quá lâu. Bạn vẫn có thể xem dữ liệu đã lấy.",
    aiOffline:
      "Không kết nối được AI. Kiểm tra server hoặc địa chỉ API trong Cài đặt.",
    aiInvalidModels: "API danh sách model không đúng định dạng.",
    aiEmptyResponse: "Model không trả nội dung.",
    aiEmptyModel:
      "Model không trả nội dung. Thử model khác hoặc kiểm tra quyền trên API.",
    aiKeyUnavailable:
      "Không đọc được API key đã lưu. Hãy nhập lại trong Cài đặt.",
    aiBusy: "Đang xử lý câu hỏi trước. Bấm Dừng nếu muốn hỏi câu khác.",
    aiOutputLimit: "Phản hồi AI vượt giới hạn.",
    aiIncomplete: "AI không hoàn thành được câu trả lời.",
    aiAnswerLimit: "Câu trả lời vượt giới hạn.",
    aiInvalidStream: "Dữ liệu stream AI không hợp lệ.",
    aiStreamLimit: "Dữ liệu stream AI quá lớn.",
    aiDisconnected: "Kết nối kết thúc trước khi AI trả lời xong.",
    aiServer: "Server",
    aiModel: "Model",
    aiBaseUrl: "Base URL",
    aiApiKey: "API key",
    aiSourcePage: "Trang {page} - {scope}",
    aiUpdated: "Cập nhật: {time}",
    aiCustomNotice: "Câu hỏi và dữ liệu liên quan được gửi tới API bạn chọn.",
    aiFallback:
      "Không tạo được lời giải thích. Bạn có thể xem dữ liệu đã lấy bên dưới.",
    aiNoContext:
      "Chưa có dữ liệu phù hợp trong app. Bạn muốn hỏi về lịch học hay điểm số?",
    aiAnswerUnavailable: "Không xử lý được yêu cầu AI.",
    changeLanguage: "Đổi ngôn ngữ (Language)",
    gpaSignInUpdate: "Đăng nhập để cập nhật",
    gpaStudying: "Đang học",
    gpaProjectedLabel: "Điểm dự kiến {subject}",
    gpaSummerSemester: "Học kỳ phụ",
    gpaPlanMinimum: "Cải thiện tối thiểu {credits} tín chỉ để đạt {target}",
    gpaPlanSummary: "Cải thiện: {count} môn ({credits} tín chỉ)",
    updateDownloadRetry: "Không thể tải bản cập nhật. Bấm để tải từ GitHub.",
    updateConnectRetry:
      "Không thể kết nối đến máy chủ cập nhật. Bấm để tải từ GitHub.",
    updateChecksum:
      "Tệp cập nhật bị lỗi toàn vẹn (checksum). Bấm để tải thủ công từ GitHub.",
    updateNetwork:
      "Không thể kết nối đến máy chủ cập nhật. Vui lòng kiểm tra mạng.",
    updateSlow:
      "Kết nối tải bản cập nhật quá chậm. Bấm để tải thủ công từ GitHub.",
    updateInterrupted:
      "Mạng không ổn định, gián đoạn tải bản cập nhật. Bấm để tải thủ công từ GitHub.",
    updateReadyNotification:
      "Bản cập nhật mới đã sẵn sàng. Nhấn để mở widget và áp dụng.",
    sessionExpiredNotification:
      "Phiên đăng nhập đã hết hạn. Vui lòng mở widget để đăng nhập lại.",
    minimizedNotification:
      "Ứng dụng đã được thu nhỏ xuống khay hệ thống (System Tray). Bấm vào biểu tượng để mở lại.",
    aiInvalidQuestion: "Câu hỏi không hợp lệ (tối đa 2.000 ký tự).",
    aiCredentialsInQuestion:
      "Câu hỏi có vẻ chứa thông tin đăng nhập hoặc API key. Hãy bỏ thông tin đó trước khi gửi.",
    aiInvalidDate: "Ngày hỏi lịch không hợp lệ.",
    aiMissingValue: "chưa có",
    aiPendingGrade: "chờ điểm",
    aiMissingLetter: "chưa có điểm chữ",
    aiExcludedGpa: "; không tính GPA",
    aiNoGpaCredits:
      "Chưa có tín chỉ đủ dữ liệu để tính GPA; giá trị 0 ở trên không phải GPA chính thức.",
    aiNoTranscript: "Chưa có bảng điểm trong app.",
    aiExam: "Thi",
    aiClass: "Học",
    aiUnknownTime: "chưa rõ giờ",
    aiUnknown: "chưa rõ",
    aiStaleSchedule: "Lịch đã cũ; nên làm mới trước khi sử dụng.",
    aiMissingPolicy:
      "Knowledge hiện chưa có đoạn tài liệu đủ liên quan. Hãy kiểm tra văn bản mới nhất của trường; mình không suy đoán quy định.",
    aiScheduleRangeHint:
      "Hiện mình tra lịch theo ngày hoặc tuần. Hãy chọn ngày (ví dụ 25/10/2026), ‘tuần này’ hoặc ‘tuần sau’ để tránh thiếu dữ liệu.",
    aiNoClasses:
      "Không có buổi phù hợp trong lịch đã lưu; cần làm mới trước khi kết luận được nghỉ.",
    aiScheduleTruncated:
      "Chỉ liệt kê 40 buổi; xem lịch trong app để kiểm tra đầy đủ.",
    aiFreeSchedule:
      "Lịch trống chỉ phản ánh dữ liệu đã tải; không xác nhận các hoạt động ngoài app.",
    aiLoadTranscript:
      "Chưa có bảng điểm đã lưu. Mở GPA và bấm Làm mới rồi hỏi lại.",
    aiStaleTranscript:
      "Bảng điểm được lưu hơn 24 giờ trước; hãy làm mới để đối chiếu.",
    aiMissingCourse:
      "Chưa xác định được môn. Hãy dùng đúng tên hoặc mã môn trong bảng điểm, ví dụ ‘Môn Cơ sở dữ liệu lên A thì GPA bao nhiêu?’.",
    aiMissingScore:
      "Bạn muốn mô phỏng điểm nào? Hãy hỏi kèm tên/mã môn và điểm 0-10 hoặc điểm chữ A, B+, B, C+, C, D+, D, F+, F.",
    aiSimulationScope:
      "Đây là giả định theo cách tính trong app, không thay đổi điểm hay kế hoạch đã lưu; không phải kết luận hạng tốt nghiệp.",
    aiMissingTarget:
      "Bạn muốn đạt GPA bao nhiêu (0-4), hoặc mức Khá, Giỏi, Xuất sắc?",
    aiPlanCount: "Phương án đề xuất: cải thiện {count} môn, GPA dự kiến {gpa}.",
    aiTargetAchieved: "Đã đạt mục tiêu GPA trong dữ liệu hiện có.",
    aiTargetImpossible:
      "Chưa tìm được phương án đạt mục tiêu bằng việc cải thiện các môn có điểm hiện tại.",
    aiPlanScope:
      "Phương án chỉ xét môn có điểm dùng tính GPA, không dự đoán toàn bộ các môn tương lai. Cần đối chiếu điều kiện đăng ký học cải thiện và quy định tốt nghiệp.",
    aiWrongLanguage:
      "Diễn giải AI lẫn ngôn ngữ; dùng kết quả và nguồn đã kiểm tra bên dưới.",
    aiWrongCalculation:
      "Diễn giải AI chưa khớp phép tính; xem kết quả đã tính bên dưới.",
    aiUnsupportedNumber:
      "Diễn giải AI chứa số không có trong dữ kiện; dùng thẻ kết quả để đối chiếu.",
    aiLocalGpa: "GPA hệ 4 tính trong app: {gpa} ({rank}).",
    aiGpaCredits:
      "Tín chỉ có điểm dùng tính GPA: {credits}; không phải tổng tín chỉ đủ điều kiện tốt nghiệp.",
    aiPendingSummary:
      "{pending} lượt học phần chờ điểm; {failed} học phần tính GPA chưa đạt.",
    aiOfficialGpa:
      "GPA tích lũy hệ 4 do cổng trường trả về: {gpa}. Nếu khác số app tính, cần đối chiếu môn miễn/đổi và dữ liệu thiếu.",
    aiOfficialCredits: "Tín chỉ tích lũy cổng trường: {credits}.",
    aiDebtCredits:
      "Tín chỉ còn nợ theo cổng trường: {credits}; không suy ra toàn bộ tín chỉ còn thiếu để tốt nghiệp.",
    aiSemesterSummary:
      "Học kỳ {semester}: GPA kỳ hệ 4 {gpa}; tín chỉ đăng ký {credits}.",
    aiSemesterHint: "Chưa xác định được học kỳ. Các kỳ đã lưu: {semesters}.",
    aiRemainingCourses:
      "Còn {count} lượt học phần, xem đầy đủ trong bảng điểm.",
    aiTodaySummary: "Ngày {date}: lịch đã lưu có {count} buổi.",
    aiMissingDay:
      "Chưa có dữ liệu lịch đã lưu cho ngày {date}; không thể kết luận được nghỉ.",
    aiMissingWeek:
      "Chưa có lịch đã lưu cho tuần {week}. Mở tuần tương ứng và bấm Làm mới. Không thể kết luận bạn được nghỉ.",
    aiDateRange: "Phạm vi: {from} đến {to}.",
    aiAmbiguousCourse:
      "Có nhiều môn phù hợp: {courses}. Hãy dùng mã môn cụ thể.",
    aiExcludedCourse: "{subject} không được tính GPA theo dữ liệu app.",
    aiSimulatedCourse: "Mô phỏng {subject} ({code}) đạt {score} ({letter}).",
    aiSimulatedGpa:
      "GPA hiện tại: {current}; GPA mô phỏng: {projected} ({rank}).",
    aiSimulatedCredits: "Tín chỉ dùng tính GPA sau mô phỏng: {credits}.",
    aiTargetSummary: "Mục tiêu GPA: {target}; GPA hiện tại: {current}.",
    aiProjectedGpa: "GPA dự kiến theo phương án: {gpa}.",
    aiGradeValue: "điểm {score}, {letter}",
    aiCourseRow: "{subject} ({code}): {credits} tín chỉ; {grade}{excluded}.",
    aiClassRow: "{type} {subject}; {time}; phòng {room}.",
    aiScheduleRow:
      "{day}: {type} {subject}; tiết {periods}; {time}; phòng {room}.",
    aiPlanRow:
      "{subject} ({code}): {credits} tín chỉ, từ {current} hệ 4 lên {target}.",
    aiConsentLabel:
      "Cho phép AI sử dụng dữ liệu học vụ (lịch học & điểm) để trả lời",
    aiShareRequired:
      "Câu hỏi chưa được gửi. Hãy cho phép chia sẻ câu hỏi và dữ liệu liên quan để trò chuyện.",
    fetchError: "Không tải được dữ liệu. Vui lòng thử lại.",
  },
  en: {
    aiScheduleDay: "Schedule for {date}",
    aiScheduleWeek: "Schedule from {from} to {to}",
    aiScheduleItem: "{subject} - {time} - {room}",
    aiUnderstanding: "Understanding your request…",
    aiCourseResult:
      "If {subject} scores {score}/10, simulated cumulative GPA changes from {current} to {projected}. Official grades do not change.",
    aiClarifyRequest:
      "Could you clarify the date, course or semester you want me to check?",
    aiChooseSemester:
      "Which semester should I simulate? Semesters with pending grades: {semesters}.",
    aiTermAssumption:
      "Simulating semester {semester}: {count} courses, {credits} credits, all at {score}/10.",
    aiTermResult:
      "If all {count} GPA courses ({credits} credits) in semester {semester} score {score}/10, the semester GPA is {termGpa}; cumulative GPA changes from {current} to {projected}. This is a simulation; official grades do not change.",
    aiBriefSummary:
      "Cumulative GPA: {gpa}; earned credits: {credits}. {pending} course attempts await grades.",
    aiBriefLocalSummary:
      "App-calculated GPA: {gpa}, based on {credits} graded credits. {pending} course attempts await grades.",

    title: "UNETI Schedule",
    updated: "Updated",
    cachedDataWarning:
      "Saved schedule is over 6 hours old. Refresh when connected.",
    week: "Week",
    checkUpdate: "Update",
    login: "Login",
    loginAgain: "Re-login",
    logout: "Logout",
    refresh: "Refresh",
    minimize: "Minimize",
    exit: "Exit",
    previous: "Previous",
    currentWeek: "Current",
    next: "Next",
    noData: "No data",
    noDataDesc: "No schedule data. You need to login to load schedule.",
    period: "Period",
    instructor: "Instructor",
    noClass: "No class today",
    checking: "Checking...",
    loading: "Loading...",
    loginSuccess: "Login successful, schedule updated!",
    loginFailed: "Login failed:",
    scheduleUpdated: "Schedule updated!",
    loadFailed: "Failed to load schedule:",
    sessionExpired: "Session expired, please login again.",
    renderError: "Error rendering:",
    checkError: "Check error:",
    latestVersion: "You are using the latest version",
    newUpdate: "New update available",
    clickToUpdate: "Click to update.",
    updateNow: "Update Now",
    updating: "Updating",
    updateFailed: "Failed to start update download.",
    updateDownloaded: "Downloaded, restarting...",
    updateError: "Error checking for updates",
    offlineWarning: "You are Offline, schedule may not be up to date",
    onlineRestored: "You are Online",
    offlineMode: "Using cached data (Offline)",
    fetchingWeek: "Loading week schedule...",
    fetchingGpa: "Refreshing grades & GPA...",
    fetchSuccess: "Schedule loaded successfully",
    gpaRefreshSuccess: "Grades & GPA updated successfully!",
    gpaRefreshError: "Failed to refresh grades:",
    noDataForWeek: "No data for this week",
    trayStartWithWindows: "Start with Windows",
    trayClearSchedule: "Clear Schedule Data",
    trayClearUserData: "Clear User Data (Logout)",
    trayViewLogs: "View Logs",
    trayAbout: "About",
    trayAutoUpdate: "Auto CheckUpdate",
    trayExit: "Exit",
    refreshReminder: "To ensure schedule accuracy, please refresh regularly",
    aboutTitle: "About UNETI Schedule Widget",
    aboutDeveloper: "Developed by",
    aboutVersion: "Version",
    aboutGitHub: "GitHub",
    aboutEmail: "Email",
    updateChecking: "Checking for updates...",
    updateAvailable: "New update available",
    updateAvailableMessage:
      "New update available: v{version}. Click to update now!",
    updateDownloading: "Downloading update",
    updateNotAvailable: "You're using the latest version",
    updateSuccess: "Successfully updated to version {version}!",
    updateLater: "Later",
    updateRestart: "Restart Now",
    updateCurrentVersion: "Current version",
    updateNewVersion: "New version",
    trayCheckUpdate: "Check for Updates",
    staleDataWarning:
      "Schedule data may be outdated. Please Logout and Login again to refresh.",
    gpaTitle: "Cumulative GPA",
    gpaCurrentTitle: "Current GPA: {gpa} - {credits}",
    gpaLoading: "Loading academic data...",
    gpaNoDataTitle: "No Data",
    gpaNoDataDesc: "No academic transcript records found.",
    gpaTargetExcellent: "Excellent (≥ 3.60)",
    gpaTargetGood: "Good (≥ 3.20)",
    gpaTargetFair: "Fair (≥ 2.50)",
    gpaAchieved: "Achieved goal {target}. Keep up the great work!",
    gpaImproveNeeded:
      "Need to improve to grade A in {count} subjects to hit target",
    gpaColSubject: "Subject",
    gpaColCredits: "Credits",
    gpaColLetter: "Letter Grade",
    gpaColScore: "Final Score",
    gpaColSuggest: "Suggestion",
    gpaSemSummary: "Semester GPA: {gpa} - {credits} Earned Credits",
    gpaCurrentSemSummary: "{credits} Registered Credits",
    gpaTagNoGpa: "Non-GPA",
    gpaTagPending: "No Grade Yet",
    gpaTagNeedA: "Need A",
    gpaTagPendingLetter: "Pending",
    scheduleTab: "Schedule",
    unknownSemester: "Unknown Semester",
    gpaCreditsUnit: "Credits",
    gpaNotLoggedInTitle: "Not Logged In",
    gpaNotLoggedInDesc:
      "Please log in to view your academic transcript and GPA.",
    gpaSummaryActual: "Actual",
    gpaSummaryProjected: "Projected",
    gpaSummaryDelta: "Change",
    gpaSummaryCredits: "Earned Credits",
    gpaSummaryRank: "Academic Rank",
    gpaPlanImprove: "Improve",
    gpaPlanAchieved: "Achieved {target}",
    gpaPlanImpossible: "Target exceeds maximum",
    gpaResetBtn: "Reset Projected",
    gpaAutoSuggestBtn: "Auto suggest",
    gpaProjectedCol: "Projected",
    gpaTargetCol: "Target",
    gpaTargetLabel: "Target",
    gpaCustomSelected: "Selected: {count} courses ({credits} cr)",
    gpaCustomSelectSubject: "Select",
    gpaCustomUnselect: "Remove",
    gpaCustomReset: "Reset suggestions",
    gpaCustomNeedMore: "Need at least {credits} more credits",
    gpaCustomDeficit: "Deficit of {delta} GPA",
    gpaCustomTargetAchieved: "Target achieved ({gpa})",
    gpaCustomInsufficientNotice: "Insufficient to reach target",
    gpaCustomNeedGrade: "Need {grade}",
    gpaCustomClickToToggle: "Click to select/unselect for improvement",
    aiTitle: "Study assistant",
    aiBack: "Back to schedule",
    aiConnectionSettings: "Connection settings",
    aiHeading: "Assistant",
    aiNewChat: "New conversation",
    aiSettings: "AI settings",
    aiWelcome: "How can I help?",
    aiPlaceholder: "Ask about your schedule or grades…",
    aiQuestionLabel: "Enter your question",
    aiSend: "Send",
    aiStop: "Stop response",
    aiTomorrow: "Tomorrow’s schedule",
    aiTomorrowPrompt: "What classes do I have tomorrow?",
    aiGpa: "Current GPA",
    aiGpaPrompt: "Summarize my GPA and credits",
    aiPolicy: "Retake rules",
    aiPolicyPrompt: "What are the rules for retakes and grade improvement?",
    aiServerNotice:
      "Your question and relevant records are sent to the AI server.",
    aiDefaultServer: "Default server",
    aiCustom: "Custom API",
    aiModelPlaceholder: "Enter the model ID from your provider",
    aiOptional: "Optional",
    aiProvider: "API type",
    aiDeleteKey: "Remove saved key",
    aiServerInfo: "Connects directly to the default server.",
    aiTest: "Test connection",
    aiSave: "Save",
    aiPrivacyTitle: "Data and sources",
    aiPrivacy:
      "Only your question and relevant schedule or grade records are sent. Login credentials are excluded. Switching accounts clears the chat. Check which cohort and supplementary rules apply.",
    aiConnection: "Connection",
    aiReplying: "Preparing a response…",
    aiSources: "Sources",
    aiDetails: "Record details",
    aiRetryModel: "Retry response",
    aiContext: "Reading your records…",
    aiRetrieving: "Looking up sources…",
    aiConnecting: "Connecting…",
    aiQueued: "Waiting in queue…",
    aiProcessing: "Processing…",
    aiGenerating: "Writing…",
    aiSavedKey: "Saved key - leave blank to keep",
    aiKeyPendingRemoval: "Key will be removed when you save",
    aiTesting: "Testing…",
    aiUnlistedModel: "Connected. Model is not listed; check its ID or alias.",
    aiConnected: "Connected.",
    aiStopped: "Stopped.",
    aiSending: "Sending…",
    aiRetry: "Retry",
    aiInvalidConnection: "Invalid connection settings.",
    aiMissingConnection: "Enter the API URL and model ID.",
    aiInvalidKey: "Invalid API key.",
    aiHttpsRequired: "Use HTTPS, or HTTP on this computer.",
    aiInvalidProvider: "Invalid API type.",
    aiInvalidSettings: "Invalid settings.",
    aiChooseMode: "Select the default or a custom connection.",
    aiDefaultConfiguration:
      "The default connection needs no additional settings.",
    aiHttp400: "The API rejected the request parameters",
    aiHttp401: "API key is missing or invalid",
    aiHttp403: "Access denied by the API",
    aiHttp404: "API or model not found",
    aiHttp429: "Request limit reached. Try again later",
    aiHttp502: "The AI server is unavailable",
    aiHttp503: "The AI server is busy",
    aiHttp504: "The AI server timed out",
    aiRequestFailed: "The API request failed",
    aiResponseTooLarge: "The AI response is too large.",
    aiInvalidJson:
      "The API returned an unexpected response. Check the base URL.",
    aiTimeout:
      "The AI response timed out. Your retrieved records are still available.",
    aiOffline: "Cannot connect. Check your connection or API settings.",
    aiInvalidModels: "Unexpected model list format.",
    aiEmptyResponse: "The model returned no content.",
    aiEmptyModel:
      "The model returned no content. Check access or try a different model.",
    aiKeyUnavailable:
      "Cannot read the saved API key. Enter it again in Settings.",
    aiBusy:
      "A response is in progress. Stop it before sending another question.",
    aiOutputLimit: "The AI response exceeded its limit.",
    aiIncomplete: "The AI could not complete the response.",
    aiAnswerLimit: "The response exceeded its limit.",
    aiInvalidStream: "Invalid AI response stream.",
    aiStreamLimit: "The response stream is too large.",
    aiDisconnected: "The connection ended before the response was complete.",
    aiServer: "Server",
    aiModel: "Model",
    aiBaseUrl: "Base URL",
    aiApiKey: "API key",
    aiSourcePage: "Page {page} - {scope}",
    aiUpdated: "Updated: {time}",
    aiCustomNotice:
      "Your question and relevant records are sent to your selected API.",
    aiFallback:
      "Unable to generate an explanation. You can still view your retrieved records below.",
    aiNoContext:
      "No relevant records are available. Are you asking about your schedule or grades?",
    aiAnswerUnavailable: "Unable to process this request.",
    changeLanguage: "Change language",
    gpaSignInUpdate: "Sign in to update",
    gpaStudying: "In progress",
    gpaProjectedLabel: "Projected grade for {subject}",
    gpaSummerSemester: "Summer semester",
    gpaPlanMinimum: "Improve at least {credits} credits to reach {target}",
    gpaPlanSummary: "Improve: {count} courses ({credits} credits)",
    updateDownloadRetry:
      "Unable to download the update. Download it from GitHub.",
    updateConnectRetry:
      "Cannot connect to the update server. Download it from GitHub.",
    updateChecksum:
      "The update failed its integrity check. Download it from GitHub.",
    updateNetwork: "Cannot connect to the update server. Check your network.",
    updateSlow: "The update download timed out. Download it from GitHub.",
    updateInterrupted:
      "The update download was interrupted. Download it from GitHub.",
    updateReadyNotification:
      "An update is ready. Open the widget to install it.",
    sessionExpiredNotification:
      "Your session expired. Open the widget to sign in again.",
    minimizedNotification:
      "The app is running in the system tray. Click its icon to reopen it.",
    aiInvalidQuestion: "Enter a question of up to 2,000 characters.",
    aiCredentialsInQuestion:
      "Remove login credentials or API keys before sending your question.",
    aiInvalidDate: "Invalid schedule date.",
    aiMissingValue: "unavailable",
    aiPendingGrade: "pending",
    aiMissingLetter: "no letter grade",
    aiExcludedGpa: "; excluded from GPA",
    aiNoGpaCredits:
      "There are no graded credits available to calculate GPA. The displayed zero is not an official GPA.",
    aiNoTranscript: "No transcript is saved in the app.",
    aiExam: "Exam",
    aiClass: "Class",
    aiUnknownTime: "time unavailable",
    aiUnknown: "unknown",
    aiStaleSchedule:
      "Your saved schedule may be outdated. Refresh it before relying on it.",
    aiMissingPolicy:
      "No relevant source is available. Check the latest university rules.",
    aiScheduleRangeHint:
      "Ask for a specific date or week so I can check the saved schedule.",
    aiNoClasses:
      "No matching classes are saved. Refresh the schedule before assuming you have no classes.",
    aiScheduleTruncated:
      "Only the first 40 sessions are listed. Open the schedule to see all sessions.",
    aiFreeSchedule:
      "An empty schedule only reflects saved records, not activities outside the app.",
    aiLoadTranscript: "No transcript is saved. Open GPA and refresh it first.",
    aiStaleTranscript:
      "Your transcript is over 24 hours old. Refresh it to check for changes.",
    aiMissingCourse: "Use the exact course name or code from your transcript.",
    aiMissingScore:
      "Which grade should I simulate? Include the course name or code and a score from 0-10 or a letter grade.",
    aiSimulationScope:
      "This simulation follows the app’s calculation rules. It does not change your grades or saved plan, or determine your graduation classification.",
    aiMissingTarget: "What GPA do you want to reach (0-4)?",
    aiPlanCount:
      "Suggested plan: improve {count} courses for a projected GPA of {gpa}.",
    aiTargetAchieved: "Your current records already meet this GPA target.",
    aiTargetImpossible:
      "No plan reaches this target by improving the currently graded courses.",
    aiPlanScope:
      "This plan only uses currently graded GPA courses. Check retake eligibility and graduation rules separately.",
    aiWrongLanguage:
      "The response used an unexpected language. Check the verified records below.",
    aiWrongCalculation:
      "The explanation does not match the calculation. Check the calculated results below.",
    aiUnsupportedNumber:
      "The explanation contains unsupported numbers. Check the verified results below.",
    aiLocalGpa: "App GPA (4-point): {gpa} ({rank}).",
    aiGpaCredits:
      "Graded credits used for GPA: {credits}. This is not the total required for graduation.",
    aiPendingSummary:
      "{pending} course attempts await grades; {failed} GPA courses are not passed.",
    aiOfficialGpa:
      "Official cumulative GPA (4-point): {gpa}. If it differs from the app, check transferred credits and missing records.",
    aiOfficialCredits: "Official earned credits: {credits}.",
    aiDebtCredits:
      "Unpassed credits reported by the portal: {credits}. This is not the full graduation credit deficit.",
    aiSemesterSummary:
      "Semester {semester}: GPA (4-point) {gpa}; registered credits {credits}.",
    aiSemesterHint: "Which semester? Saved semesters: {semesters}.",
    aiRemainingCourses:
      "{count} more course attempts are available in your transcript.",
    aiTodaySummary: "Saved schedule for {date}: {count} sessions.",
    aiMissingDay:
      "No schedule is saved for {date}. This does not confirm a free day.",
    aiMissingWeek:
      "No schedule is saved for the week of {week}. Open that week and refresh it. This does not confirm a free week.",
    aiDateRange: "Date range: {from} to {to}.",
    aiAmbiguousCourse:
      "Several courses match: {courses}. Use a specific course code.",
    aiExcludedCourse: "{subject} is excluded from GPA in the app records.",
    aiSimulatedCourse: "Simulating {subject} ({code}) at {score} ({letter}).",
    aiSimulatedGpa:
      "Current GPA: {current}; simulated GPA: {projected} ({rank}).",
    aiSimulatedCredits: "GPA credits after simulation: {credits}.",
    aiTargetSummary: "Target GPA: {target}; current GPA: {current}.",
    aiProjectedGpa: "Projected GPA under this plan: {gpa}.",
    aiGradeValue: "grade {score}, {letter}",
    aiCourseRow: "{subject} ({code}): {credits} credits; {grade}{excluded}.",
    aiClassRow: "{type} {subject}; {time}; room {room}.",
    aiScheduleRow:
      "{day}: {type} {subject}; periods {periods}; {time}; room {room}.",
    aiPlanRow:
      "{subject} ({code}): {credits} credits, from {current} to {target} on the 4-point scale.",
    aiConsentLabel:
      "Allow AI to use academic context (schedule & grades) for answers",
    aiShareRequired:
      "Your question has not been sent. Allow sharing your question and relevant records to chat.",
    fetchError: "Unable to load records. Please try again.",
    updateRestarting: "Restarting…",
  },
};

class i18n {
  constructor() {
    this.currentLang = this.loadLanguage();
  }

  loadLanguage() {
    try {
      const stored = localStorage.getItem("app-language");
      if (stored && TRANSLATIONS[stored]) return stored;
    } catch {}
    return LANGUAGES.VI;
  }

  setLanguage(lang) {
    if (TRANSLATIONS[lang]) {
      this.currentLang = lang;
      try {
        localStorage.setItem("app-language", lang);
      } catch {}
      if (typeof document !== "undefined") {
        document.documentElement.lang = lang;
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("languagechange", { detail: { lang } })
        );
        window.appAPI?.setLanguage?.(lang);
      }
    }
  }

  t(key, params = {}) {
    const text =
      TRANSLATIONS[this.currentLang][key] || TRANSLATIONS.vi[key] || key;
    return text.replace(/\{(\w+)\}/g, (match, name) =>
      Object.hasOwn(params, name) ? String(params[name]) : match
    );
  }

  getLang() {
    return this.currentLang;
  }

  getAvailableLanguages() {
    return Object.keys(TRANSLATIONS);
  }
}

export const i18nInstance = new i18n();
