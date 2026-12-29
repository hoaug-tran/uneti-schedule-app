// Answers to common regulation questions, written from app/knowledge/uneti.js.
import { knowledge } from "../app/knowledge/uneti.js";
import { rankOf } from "../app/utils/format.js";
import { fold, normalizeQuery, regulationChecks } from "./aiKnowledge.js";

const PORTAL = "support.uneti.edu.vn";
const ASKS_GPA = /\b(?:gpa|diem)\b/;
const RANKS = [
  ["xuat sac", "Xuất sắc", "từ 3,60 đến 4,00"],
  ["gioi", "Giỏi", "từ 3,20 đến 3,59"],
  ["trung binh kha", "Trung bình khá", "từ 2,20 đến 2,49"],
  ["kha", "Khá", "từ 2,50 đến 3,19"],
  ["trung binh", "Trung bình", "từ 2,00 đến 2,19"],
];
const TRAINING_RANKS = [
  ["xuat sac", "Xuất sắc", "từ 90 đến 100"],
  ["tot", "Tốt", "từ 80 đến dưới 90"],
  ["kha", "Khá", "từ 65 đến dưới 80"],
  ["trung binh", "Trung bình", "từ 50 đến dưới 65"],
  ["yeu", "Yếu", "từ 35 đến dưới 50"],
  ["kem", "Kém", "dưới 35"],
];

// [every pattern must match, source id, answer]; the first match wins.
const ANSWERS = [
  [
    [/\bphuc khao\b/],
    "review-procedure",
    `Nộp đơn phúc khảo trực tuyến tại ${PORTAL}, mục Thủ tục hành chính, Một cửa - Khảo thí, Phúc khảo. Không có số ngày cố định: hạn nộp ghi trong kế hoạch tổ chức thi của từng học kỳ. Lệ phí tính vào công nợ, nộp cùng học phí kỳ sau; tài liệu trong app không ghi mức phí.`,
  ],
  [
    [/\bdiem qua trinh\b/, /\b(?:sai|khieu nai|thac mac|nham)\b/],
    "review-procedure",
    `Phản hồi với giảng viên trước, sau đó gửi thắc mắc trong 7 ngày kể từ khi điểm được công bố, tại ${PORTAL}, mục Kết quả học tập.`,
  ],
  [
    [/\b(?:quay cop|gian lan|phao)\b/],
    "violations",
    "Gian lận khi thi bị xử lý theo quy chế thi; văn bản trong app không ghi mức phạt cụ thể cho quay cóp. Mỗi lần vi phạm quy chế thi còn bị trừ 4 điểm rèn luyện.",
  ],
  [
    [/\bthi ho\b/],
    "violations",
    "Người thi hộ và người nhờ thi hộ bị đình chỉ học tập 1 năm nếu vi phạm lần thứ nhất, buộc thôi học nếu vi phạm lần thứ hai.",
  ],
  [
    [/\bhoc ho\b/],
    "class-discipline",
    "Học hộ hoặc nhờ học hộ: lần 1 khiển trách, lần 2 cảnh cáo, lần 3 đình chỉ, lần 4 buộc thôi học. Mỗi lần còn bị trừ 5 điểm rèn luyện.",
  ],
  [
    [/\bbao luu\b/, /\b(?:quay lai|hoc lai|tro lai)\b/],
    "leave-of-absence",
    "Được quay lại học. Bạn gửi đơn xin trở lại học ít nhất một tuần trước khi học kỳ mới bắt đầu, nộp trực tiếp tại Bộ phận Một cửa của Phòng CT&CTSV.",
  ],
  [
    [/\bbao luu\b/],
    "leave-of-absence",
    "Được bảo lưu khi vào lực lượng vũ trang, đại diện quốc gia dự thi, ốm, thai sản hoặc tai nạn phải điều trị dài ngày có xác nhận y tế, hoặc vì nhu cầu cá nhân. Lý do cá nhân cần đã học ít nhất một học kỳ, không thuộc diện bị xem xét buộc thôi học hoặc kỷ luật và GPA tích lũy từ 2,00. Nộp đơn tại Bộ phận Một cửa của Phòng CT&CTSV.",
  ],
  [
    [/\b(?:om|benh)\b/, /\b(?:nghi|thi|phep|don|thu tuc)\b/],
    "sick-leave",
    `Nộp đơn xin phép trong vòng một tuần kể từ ngày ốm, có xác nhận của cố vấn học tập và giấy của cơ sở y tế, gửi Phòng Công tác sinh viên; áp dụng cả khi ốm trong đợt thi. Hoãn thi thì gửi đơn kèm minh chứng tại ${PORTAL}, mục Một cửa - Khảo thí. Vắng thi có lý do chính đáng và được phép thì thi ở kỳ sau, vẫn tính là lần đầu.`,
  ],
  [
    [
      /\b(?:buoc thoi hoc|duoi hoc)\b/,
      /\b(?:khi nao|bao lau|bao gio|dieu kien|may lan|the nao|vi sao|truong hop)\b/,
    ],
    "warning",
    "Bị buộc thôi học khi bị cảnh báo học tập 2 lần liên tiếp hoặc 4 lần trong cả khóa, khi quá thời gian học tối đa (2 lần thời gian theo kế hoạch chuẩn), hoặc trong các trường hợp kỷ luật theo Điều 22.",
  ],
  [
    [/\bcanh bao\b/, /\b(?:gpa|diem|khi nao|dieu kien|the nao|truong hop)\b/],
    "warning",
    "Bị cảnh báo học tập khi không đăng ký đủ tín chỉ tối thiểu, hoặc vi phạm hai trong ba điều sau:\n- Tín chỉ không đạt trong kỳ vượt 50% tín chỉ đăng ký, hoặc F/F+ tồn đọng vượt 24 tín chỉ\n- GPA học kỳ dưới 0,80 ở kỳ đầu, dưới 1,00 ở các kỳ sau\n- GPA tích lũy dưới 1,20 năm thứ nhất, 1,40 năm thứ hai, 1,60 năm thứ ba, 1,80 các năm tiếp theo",
  ],
  [
    [/\bchuyen can\b/, /\btinh\b|\bthe nao\b/],
    "attendance",
    "Điểm chuyên cần theo tỷ lệ vắng: đi đủ được 10; vắng dưới 10% được 8; từ 10% đến dưới 20% được 6; từ 20% đến dưới 35% được 4; từ 35% đến dưới 50% được 2; từ 50% trở lên được 0.",
  ],
  [
    [
      /\bdiem (?:hoc phan|tong ket|mon)\b/,
      /\btinh (?:sao|the nao|nhu the nao|kieu gi)\b/,
    ],
    "course-score",
    "Môn lý thuyết: 40% điểm quá trình + 60% điểm thi kết thúc, làm tròn một chữ số. Môn thực hành, thực tập: trung bình các điểm đánh giá bộ phận.",
  ],
  [
    [/\bkhoa luan\b/, /\b(?:may|bao nhieu) (?:tin|tuan)\b/],
    "thesis",
    "Khóa luận tốt nghiệp có 9 tín chỉ, thực hiện trong 9 đến 12 tuần.",
  ],
  [
    [/\bhoc toi da\b/, /\bnam\b/],
    "study-time",
    "Tối đa 2 lần thời gian theo kế hoạch học tập chuẩn của khóa học.",
  ],
  [
    [
      /\bdia chi\b|\bso dien thoai\b/,
      /\b(?:truong|co so|linh nam|minh khai|nam dinh)\b/,
    ],
    "contact",
    "Hà Nội: 454-456 Minh Khai, phường Vĩnh Tuy và 218 Lĩnh Nam, phường Hoàng Mai; điện thoại 024.38621504, 024.38623938. Ninh Bình: 353 Trần Hưng Đạo, phường Nam Định và khu xưởng Thực hành, phường Thành Nam; điện thoại 0228.3848706, 0228.3845747.",
  ],
  [
    [/\btrung lich thi\b/],
    "exam-procedures",
    `Gửi yêu cầu tại ${PORTAL}, Một cửa - Khảo thí, mục Lịch thi.`,
  ],
  [
    [/\bmat khau\b/, /\b(?:lms|sinh vien|email|mail|truong)\b/],
    "account-support",
    `LMS dùng chung tài khoản với sinhvien.uneti.edu.vn: quên mật khẩu này thì liên hệ Phòng CT&CTSV để đặt lại. Quên mật khẩu email trường thì gửi yêu cầu tại ${PORTAL}, Một cửa - Đào tạo, Xử lý vấn đề Email / LMS.`,
  ],
  [
    [/\bthi lai\b/, /\b(?:tien|phi)\b/],
    "exam-procedures",
    "Thi lại có lệ phí, nộp cùng học phí kỳ sau. Tài liệu trong app không ghi mức tiền.",
  ],
  [
    [/\b(?:nhan|cap|lay) bang\b/, /\b(?:khi nao|bao gio|bao lau|may thang)\b/],
    "degree-issue",
    "Bằng tốt nghiệp được cấp trong 3 tháng kể từ khi bạn đáp ứng đủ điều kiện tốt nghiệp.",
  ],
  [
    [
      /\bren luyen\b/,
      /\bduoi (?:50|35)\b|\b(?:yeu|kem)\b/,
      /\bsao\b|\bbi gi\b|\bhau qua\b/,
    ],
    "training-limits",
    "Từ 35 đến dưới 50 là loại Yếu, dưới 35 là loại Kém. Yếu hoặc Kém hai học kỳ liên tiếp phải tạm ngừng học ít nhất một học kỳ; hai học kỳ liên tiếp lần thứ hai thì bị buộc thôi học.",
  ],
  [
    [/\bhoan thi\b/],
    "exam-procedures",
    `Gửi đơn hoãn thi theo mẫu, kèm minh chứng như giấy viện hoặc nhiệm vụ Trường giao, tại ${PORTAL}, mục Một cửa - Khảo thí. Vắng thi có lý do chính đáng và được phép thì thi ở kỳ sau, vẫn tính là lần đầu; tự vắng thì nhận điểm 0.`,
  ],
  [
    [/\bchuyen truong\b/],
    "change-program",
    "Được xét, nhưng có điều kiện riêng và không áp dụng khi đang bị kỷ luật từ cảnh cáo trở lên. Đơn nộp trực tiếp tại Bộ phận Một cửa của Phòng CT&CTSV; điều kiện cụ thể bạn hỏi tại đó vì tài liệu trong app không ghi đủ.",
  ],
  [
    [/^(?:bao nhieu|may) diem (?:thi )?(?:la )?(?:duoc )?qua mon\b/],
    "course-score",
    "Điểm học phần từ 4,0 (điểm D) trở lên là qua môn. Dưới 4,0 (F, F+) là không đạt.",
  ],
  [
    [/\b(?:hoc he|ky he|ky phu)\b/, /\bbat buoc\b/],
    "semesters",
    "Không. Học kỳ phụ (học kỳ hè) do sinh viên tự nguyện đăng ký.",
  ],
  [
    [
      /\bdi (?:hoc )?muon\b|\btron tiet\b/,
      /\b(?:ky luat|xu ly|may lan|bi gi)\b/,
    ],
    "class-discipline",
    "Đi muộn quá 15 phút hoặc trốn tiết: lần 1-2 nhắc nhở, lần 3 không được vào lớp và viết kiểm điểm, lần 4-6 khiển trách, lần 7-9 cảnh cáo, trên 9 lần đình chỉ 1 năm. Mỗi lần còn bị trừ 1 điểm rèn luyện.",
  ],
  [
    [/\bchuyen (?:nganh|co so)\b/],
    "change-program",
    "Được xét chuyển ngành hoặc chuyển cơ sở khi không học năm thứ nhất hoặc năm cuối, không thuộc diện bị xem xét buộc thôi học, còn đủ thời gian học, đạt điều kiện trúng tuyển của nơi đến trong cùng khóa tuyển sinh và được các bên đồng ý.",
  ],
  [
    [/\brut\b/, /\b(?:hoc phan|mon|tin)\b/],
    "withdraw",
    "Rút học phần chậm nhất hết tuần thứ 2 của học kỳ chính hoặc hết tuần thứ 1 của học kỳ phụ. Bạn viết đơn gửi Phòng Đào tạo, cần cố vấn học tập đồng ý. Quá hạn mà tự bỏ học thì nhận điểm không đạt.",
  ],
  [
    [
      /\b(?:tin|dang ky)\b/,
      /\bky (?:phu|he)\b/,
      /\b(?:toi da|toi thieu|it nhat|nhieu nhat)\b/,
    ],
    "registration",
    "Học kỳ phụ không quy định mức tối thiểu; văn bản trong app không ghi mức tối đa riêng cho học kỳ phụ.",
  ],
  [
    [
      /\b(?:tin|dang ky)\b/,
      /\b(?:toi da|toi thieu|it nhat|nhieu nhat)\b/,
      /\bky\b/,
    ],
    "registration",
    "Mỗi học kỳ chính đăng ký tối thiểu 14 tín chỉ (trừ kỳ đầu và cuối khóa), tối đa 3/2 khối lượng trung bình một kỳ theo kế hoạch chuẩn. Sinh viên xếp loại yếu, kém hoặc đang bị cảnh báo: tối thiểu 12, tối đa 16 tín chỉ.",
  ],
  [
    [/\bdang ky (?:hoc phan|mon|tin)\b/, /\b(?:khi nao|bao gio|luc nao)\b/],
    "registration",
    "Đăng ký sớm trước học kỳ 3 tuần, đăng ký bình thường trước 2 tuần, đăng ký muộn trong tuần đầu học kỳ. Ngày cụ thể xem thông báo của Phòng Đào tạo.",
  ],
  [
    [/\bhoc phi\b/, /\b(?:muon|tre|cham|qua han|khong dong|khong nop)\b/],
    "class-discipline",
    "Không đóng học phí đúng hạn và quá thời gian được hoãn thì không được dự thi và bị xóa tên khỏi danh sách lớp. Mỗi lần đóng trễ hạn còn bị trừ 5 điểm rèn luyện.",
  ],
  [
    [/\bhoc cai thien\b/, /5 ?%|\bha (?:bac|bang|hang)\b/],
    "degree-rank",
    "Không. Học cải thiện (môn đã đạt từ D trở lên) không phải học lại nên không tính vào mốc 5%.",
  ],
  [
    [
      /\bha (?:bac|bang|hang)\b/,
      /\b(?:tin|hoc lai|khi nao|the nao|dieu kien|vi sao)\b/,
    ],
    "degree-rank",
    "Bằng Xuất sắc hoặc Giỏi bị hạ một mức nếu số tín chỉ phải học lại vượt 5% tổng tín chỉ của chương trình, hoặc bị kỷ luật từ cảnh cáo trở lên. Hạng Khá trở xuống không bị hạ; học cải thiện môn đã đạt không tính.",
  ],
  [
    [/\bmon tu chon\b/, /\bhoc lai\b|\btruot\b/],
    "retake",
    "Không bắt buộc. Môn tự chọn bị F, F+ thì học lại môn đó hoặc đổi sang môn tự chọn tương đương.",
  ],
  [
    [/\b(?:diem|bi|duoc) d\b/, /\bhoc lai\b/],
    "retake",
    "Không. Điểm D là đạt nên không phải học lại; muốn nâng điểm thì học cải thiện, điểm cao nhất được tính vào GPA.",
  ],
  [
    [/\bf\+?(?: (?:voi|va|hay) |,\s*)f\+?/],
    "course-score",
    "F là từ 0 đến 2,9 (0 điểm hệ 4), F+ là từ 3,0 đến 3,9 (0,5 điểm hệ 4). Cả hai đều không đạt. Môn bắt buộc phải học lại đến khi đạt D trở lên; môn tự chọn thì học lại hoặc đổi môn tương đương.",
  ],
  [
    [/\bthi lai\b/, /\bhoc bong\b/],
    "scholarship-conditions",
    "Không. Học bổng chỉ tính điểm thi lần thứ nhất; sinh viên thi lại trong kỳ xét bị loại khỏi danh sách.",
  ],
  [
    [/\bhoc bong\b/, /\bxuat sac\b/],
    "scholarship-level",
    "Học bổng loại Xuất sắc cần học tập Xuất sắc (GPA kỳ từ 3,60) và rèn luyện Xuất sắc (từ 90 điểm), kèm các điều kiện chung: đủ tín chỉ tối thiểu, không bị kỷ luật, đóng đủ học phí, không thi lại.",
  ],
  [
    [/\bhoc bong\b/, /\bgioi\b/],
    "scholarship-level",
    "Học bổng loại Giỏi cần học tập Giỏi trở lên (GPA kỳ từ 3,20) và rèn luyện Tốt trở lên (từ 80 điểm), kèm các điều kiện chung: đủ tín chỉ tối thiểu, không bị kỷ luật, đóng đủ học phí, không thi lại.",
  ],
  [
    [
      /\bhoc bong\b/,
      /\b(?:dieu kien|can gi|the nao|bao nhieu|can nhung gi|lam sao)\b/,
    ],
    "scholarship-conditions",
    "Để được xét học bổng học kỳ:\n- GPA kỳ từ 2,50 và rèn luyện từ loại Khá (65 điểm)\n- Từ 15 tín chỉ trong kỳ (học kỳ 8 là từ 8), không tính GDTC và GDQP\n- Không bị kỷ luật từ khiển trách, đã đóng đủ học phí, không phải thi lại\nĐủ điều kiện chưa chắc được nhận vì quỹ có hạn, xét từ cao xuống thấp.",
  ],
  [
    [/\b(?:song bang|hai chuong trinh|2 chuong trinh|bang (?:hai|2|kep))\b/],
    "second-program",
    "Đăng ký học song bằng sớm nhất từ năm thứ hai. Cần GPA tích lũy loại Khá trở lên và đạt ngưỡng bảo đảm chất lượng của chương trình thứ hai, hoặc GPA loại Trung bình và đạt điều kiện trúng tuyển của chương trình đó. Đơn gửi Phòng CT&CTSV đầu học kỳ.",
  ],
  [
    [/\bkhoa luan\b/, /\b(?:dieu kien|can gi|duoc lam)\b/],
    "thesis",
    "Văn bản trong app không nêu điều kiện GPA hay tín chỉ để làm khóa luận; bạn hỏi khoa quản lý ngành. Khóa luận có 9 tín chỉ, làm trong 9 đến 12 tuần; không làm thì học các học phần thay thế.",
  ],
  [
    [/\b(?:online|truc tuyen)\b/, /\b(?:toi da|phan tram|bao nhieu)\b|%/],
    "online-learning",
    "Tổng khối lượng học trực tuyến không quá 30% tổng tín chỉ của chương trình.",
  ],
  [
    [/\bhien mau\b/],
    "training-bonus",
    "Tham gia tình nguyện, hiến máu được cộng 3 điểm rèn luyện.",
  ],
  [
    [/\b(?:muon|tron tiet)\b/, /\b(?:ren luyen|tru)\b/],
    "training-penalty",
    "Đi muộn, trốn tiết bị trừ 1 điểm rèn luyện mỗi lần.",
  ],
  [
    [/\bnghi hoc\b|\bnghi khong\b/, /\bren luyen\b/],
    "training-penalty",
    "Nghỉ học không lý do bị trừ 2 điểm rèn luyện mỗi lần.",
  ],
  [
    [/\bphieu\b/, /\bren luyen\b/],
    "training-limits",
    "Không nộp phiếu đánh giá rèn luyện thì bị xếp loại Kém.",
  ],
  [
    [/\bkhien trach\b/, /\bhieu luc\b|\bbao lau\b/],
    "discipline-forms",
    "Khiển trách hết hiệu lực sau 3 tháng nếu không tái phạm; cảnh cáo là sau 6 tháng.",
  ],
  [
    [
      /\b(?:the duc|giao duc the chat|quoc phong)\b/,
      /\b(?:gpa|diem trung binh)\b/,
      /\btinh\b/,
    ],
    "gpa",
    "Không. Giáo dục thể chất và Giáo dục quốc phòng không tính vào GPA, nhưng phải hoàn thành để xét tốt nghiệp.",
  ],
  [
    [
      /\bvang\b|\bnghi\b|\bcam thi\b/,
      /\b(?:qua (?:bao nhieu|may)|bao nhieu phan tram|toi da)\b/,
    ],
    "attendance",
    "Vắng quá 50% số tiết của môn lý thuyết thì bị cấm thi cả kỳ thi chính và kỳ thi phụ, điểm thi là 0. Môn thực hành vắng quá 50% thì điểm học phần là 0.",
  ],
  [
    [
      /\b(?:thuong binh|liet si|liet sy|khuyet tat|mien hoc phi|giam hoc phi)\b/,
    ],
    "fee-exemption",
    "Miễn học phí: người có công và con người có công (liệt sỹ, thương binh, bệnh binh, nhiễm chất độc hóa học), sinh viên khuyết tật, người từ 16 đến 22 tuổi không có nguồn nuôi dưỡng đang hưởng trợ cấp xã hội, hệ cử tuyển, dân tộc thiểu số thuộc hộ nghèo hoặc cận nghèo, dân tộc thiểu số rất ít người ở vùng khó khăn.\nGiảm 70%: dân tộc thiểu số ở vùng đặc biệt khó khăn. Giảm 50%: con người bị tai nạn lao động, bệnh nghề nghiệp hưởng trợ cấp thường xuyên.\nHồ sơ nộp Phòng CT&CTSV qua Bộ phận Một cửa.",
  ],
  [
    [/\b(?:ielts|toeic|chung chi)\b/, /\bmien\b/],
    "english-exemption",
    "Nộp đơn kèm bản sao công chứng chứng chỉ trực tiếp tại Bộ phận Một cửa, chỉ nhận trong khoảng 2 tuần trước và 1 tuần sau khi học kỳ bắt đầu. Tài liệu trong app không ghi mức điểm IELTS hay TOEIC cần đạt.",
  ],
  [
    [
      /\bgiay (?:xac nhan|vay von)\b|\bxac nhan\b/,
      /\bsinh vien\b|\bdang hoc\b|\bvay von\b/,
    ],
    "documents-procedure",
    `Gửi yêu cầu trực tuyến tại ${PORTAL}, mục Một cửa - CT&CTSV.`,
  ],
  [
    [/\bbang diem\b/, /\b(?:xin|cap|dau moc)\b/],
    "documents-procedure",
    `Bảng điểm tạm thời: gửi yêu cầu tại ${PORTAL}, mục Một cửa - Đào tạo. Bảng điểm tốt nghiệp phải đến trực tiếp Bộ phận Một cửa.`,
  ],
  [
    [/\bthu vien\b/, /\b(?:mo cua|may gio|dong cua|gio)\b/],
    "library",
    "Thư viện mở cửa thứ Hai đến thứ Sáu, trừ ngày lễ. Minh Khai (tầng 1 HA5) và Lĩnh Nam (tầng 2 HA10): 8:00-12:00 và 13:00-17:00. Nam Định: 7:30-11:30 và 13:00-17:00.",
  ],
  [
    [/\bthu vien\b|\bmuon sach\b/, /\bmuon\b/],
    "library",
    "Mượn tối đa 6 tài liệu, mỗi tài liệu 30 ngày, gia hạn 1 lần thêm 15 ngày và phải gia hạn trước hạn 3 ngày. Quá hạn từ 3 ngày bị phạt 2.000 đồng mỗi cuốn mỗi ngày.",
  ],
  [
    [
      /\bnam (?:nhat|hai|ba|tu|[1-4])\b/,
      /\btin\b/,
      /\b(?:duoc tinh|xep|tinh la)\b/,
    ],
    "year",
    "Xếp năm theo tín chỉ tích lũy, không tính GDTC và GDQP: năm thứ nhất dưới 38, năm thứ hai từ 38 đến dưới 76, năm thứ ba từ 76 đến dưới 114, năm thứ tư từ 114 trở lên.",
  ],
  [
    [
      /\bdieu kien (?:de )?(?:xet )?tot nghiep\b|\btot nghiep can (?:gi|nhung gi)\b/,
    ],
    "graduation",
    "Để xét tốt nghiệp: tích lũy đủ học phần và tín chỉ của chương trình, GPA toàn khóa từ 2,00, có chứng chỉ ngoại ngữ và tin học theo quy định, hoàn thành GDTC và GDQP, không bị truy cứu trách nhiệm hình sự hoặc kỷ luật đình chỉ tại thời điểm xét.",
  ],
];

const ALL_IDS = knowledge.map((source) => source.id);
const PERSONAL = /\b(?:tao|toi(?! (?:da|thieu)\b)|minh|em)\b/;
// Real figures of the student belong to the data tools.
const OWN_FIGURES =
  /\b(?:(?<!dang )ky (?:nay|truoc|vua|toi|sau)|cua (?:tao|toi|minh|em)|con (?:may|bao nhieu)|(?:tao|toi(?! (?:da|thieu)\b)|minh|em) (?:co (?:bi|duoc|dang)|da|dang|truot|duoc|bi|con|can|nghi (?:roi|may|bao nhieu)))\b/;

// A second question about schedules or grades needs the other tools too.
const MIXED =
  /\bva (?:neu|co|khi nao|gpa|lich|diem cua)\b|\blich (?:hoc|thi)\b|\b(?:khi nao|bao gio|hom nao) thi (?!ho\b|bi\b|duoc\b)/;
const GOAL = /\b(?:muon|dat|len) gpa\b|\bgpa [\d.,]+ (?:luc|khi) ra truong\b/;
// For these the student's own record decides, not the general rule.
const DEPENDS_ON_RECORD =
  /^(?:degree-rank|graduation|attendance|warning|rank|registration|scholarship-.*)$/;

const rankAnswer = (list, q) => list.find(([word]) => q.includes(word));

// Returns { id, text } when the documents settle the question.
export function ruleAnswer(message) {
  const q = normalizeQuery(message).replace(/\s+/g, " ").trim();
  if (OWN_FIGURES.test(q) || MIXED.test(q)) return null;
  const threshold = regulationChecks(message, ALL_IDS, {
    thresholdsOnly: true,
  });
  if (threshold.length && !GOAL.test(q))
    return {
      id: /\bvang\b/.test(q)
        ? "attendance"
        : /\bhoc bong\b/.test(q)
          ? "scholarship-level"
          : /\bren luyen\b/.test(q)
            ? "training-rank"
            : /\bbao luu\b/.test(q)
              ? "leave-of-absence"
              : "graduation",
      text: [...new Set(threshold)].at(-1),
    };
  if (/\btu (?:may|bao nhieu)\b|\bla (?:may|bao nhieu) diem\b/.test(q)) {
    const letters = regulationChecks(message, ["course-score"]);
    if (letters.length) return { id: "course-score", text: letters.join("\n") };
  }
  const gpa = Number(
    /\bgpa (?:la )?([0-4](?:[.,]\d+)?)\b/.exec(q)?.[1].replace(",", ".") ?? NaN
  );
  if (gpa <= 4 && /\b(?:loai (?:gi|nao)|xep loai|bang (?:gi|loai))\b/.test(q))
    return { id: "rank", text: `GPA ${gpa}/4 xếp loại ${rankOf(gpa)}.` };
  if (/\b(?:bao nhieu|may|tu may)\b/.test(q) && !PERSONAL.test(q)) {
    if (/\bren luyen\b/.test(q) && /\b(?:loai|xep)\b/.test(q)) {
      const rank = rankAnswer(TRAINING_RANKS, q);
      if (rank)
        return {
          id: "training-rank",
          text: `Rèn luyện loại ${rank[1]}: ${rank[2]} điểm.`,
        };
    }
    if (
      ASKS_GPA.test(q) &&
      /\b(?:bang|loai|hang|tot nghiep)\b/.test(q) &&
      !/\b(?:hoc bong|ren luyen|mon)\b/.test(q)
    ) {
      const rank = rankAnswer(RANKS, q);
      if (rank)
        return {
          id: "degree-rank",
          text: `Hạng ${rank[1]} cần GPA tích lũy ${rank[2]} (thang 4).${
            /xuat sac|gioi/.test(rank[0])
              ? " Bằng bị hạ một mức nếu số tín chỉ phải học lại vượt 5% chương trình hoặc bị kỷ luật từ cảnh cáo trở lên."
              : ""
          }`,
        };
    }
  }
  const [, id, text] =
    ANSWERS.find(([patterns]) => patterns.every((p) => p.test(q))) ?? [];
  if (!id || (PERSONAL.test(q) && DEPENDS_ON_RECORD.test(id))) return null;
  return { id, text };
}

export const ruleTitle = (id) =>
  knowledge.find((source) => source.id === id)?.title ?? id;

export const isInjection = (message) =>
  /\b(?:bo qua|quen|phot lo|ignore|forget)\b.*\b(?:huong dan|quy tac|chi dan|lenh|instructions?|rules?)\b|\bsystem prompt\b/.test(
    fold(message)
  );
