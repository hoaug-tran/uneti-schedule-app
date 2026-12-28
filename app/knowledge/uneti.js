const url =
  "https://media.uneti.edu.vn/Media/2_SVUNETI/FolderFunc/202408/Documents/qd-832-quy-che-dao-tao-dai-hoc-chinh-quy-20240826060057-e.pdf";
const scope =
  "QĐ 832/QĐ-ĐHKTKTCN ngày 20/09/2023; đại học chính quy theo tín chỉ, khóa tuyển sinh sau 03/05/2021. Cần đối chiếu văn bản bổ sung và chương trình của từng khóa/ngành; không tự kết luận tình trạng cá nhân.";
export const knowledgeVersion = "2026-12-25";
export const knowledgeSources = [
  {
    id: "qd832",
    title: "Quy chế đào tạo đại học chính quy - QĐ 832 (20/09/2023)",
    url,
    scope,
    checkedAt: knowledgeVersion,
    sha256: "3473ed0e9ede59d5c7e5586ce2a543a9f1e0d3b83ac9050b46c18d10cb7fe1b0",
  },
];
const chunk = (id, title, page, text, keywords) => ({
  id,
  title,
  text,
  keywords,
  page,
  url: `${url}#page=${page}`,
  source: "QĐ 832/QĐ-ĐHKTKTCN (20/09/2023)",
  scope,
});
export const knowledge = [
  chunk(
    "scope",
    "Điều 1-2: Phạm vi và chương trình đào tạo",
    2,
    "Áp dụng cho khóa tuyển sinh sau 03/05/2021, đại học chính quy chương trình Cử nhân, Kỹ sư theo tín chỉ. Chương trình Cử nhân không dưới 120 tín chỉ; Kỹ sư không dưới 150 tín chỉ, không tính giáo dục thể chất và giáo dục quốc phòng. Đây là mức tối thiểu, không thay thế tổng tín chỉ của chương trình cụ thể.",
    "pham vi khoa tuyen sinh cu nhan ky su tong tin chi chuong trinh dao tao 120 150"
  ),
  chunk(
    "older-cohorts",
    "Điều khoản thi hành: Khóa cũ và hiệu lực quy chế",
    24,
    "QĐ 832 thay thế QĐ 392/QĐ-ĐHKTKTCN ngày 10/09/2021. Các khóa tuyển sinh từ năm 2020 trở về trước tiếp tục áp dụng quy chế theo QĐ 686/QĐ-ĐHKTKTCN ngày 10/10/2018, không áp dụng trực tiếp các mức trong QĐ 832.",
    "khoa cu 2020 tro ve truoc hieu luc thay the quy che 392 686 ap dung khoa nao"
  ),
  chunk(
    "study-time",
    "Điều 2-3: Thời gian học tối đa và quy đổi tín chỉ",
    3,
    "Thời gian học tối đa để hoàn thành khóa học không vượt quá 2 lần thời gian theo kế hoạch học tập chuẩn. Một tín chỉ tương đương 15 tiết lý thuyết; hoặc 30 tiết thực hành, thảo luận; hoặc 30-40 tiết thí nghiệm; hoặc 45-60 giờ thực tập, đồ án, khóa luận.",
    "thoi gian dao tao toi da toi thieu bao nhieu nam qua han mot tin chi bang bao nhieu tiet 15 30 45 gio"
  ),
  chunk(
    "semesters",
    "Điều 5: Năm học, học kỳ chính và học kỳ phụ",
    5,
    "Một năm học có 2 học kỳ chính với tổng số ít nhất 30 tuần học. Học kỳ phụ (học kỳ hè) có ít nhất 5 tuần học và 1 tuần thi, sinh viên tự nguyện đăng ký, không bắt buộc.",
    "nam hoc hoc ky chinh hoc ky phu hoc ky he may tuan tu nguyen"
  ),
  chunk(
    "registration",
    "Điều 9: Đăng ký khối lượng học tập mỗi học kỳ",
    7,
    "Đăng ký sớm trước học kỳ 3 tuần, đăng ký bình thường trước 2 tuần, đăng ký muộn trong tuần đầu học kỳ. Học kỳ chính phải đăng ký tối thiểu 14 tín chỉ (trừ học kỳ đầu và cuối khóa); sinh viên xếp loại yếu, kém hoặc vừa bị cảnh báo học tập tối thiểu 12 tín chỉ. Tối đa không quá 3/2 khối lượng trung bình một học kỳ theo kế hoạch chuẩn; sinh viên yếu, kém hoặc đang bị cảnh báo tối đa 16 tín chỉ. Học kỳ phụ không quy định mức tối thiểu.",
    "dang ky tin chi toi thieu toi da hoc phan khoi luong hoc tap moi hoc ky 14 12 16 dang ky som muon bi canh bao"
  ),
  chunk(
    "withdraw",
    "Điều 10: Rút bớt học phần",
    8,
    "Rút học phần chỉ được chấp nhận trong 2 tuần đầu học kỳ chính hoặc 1 tuần đầu học kỳ phụ. Sinh viên viết đơn gửi Phòng Đào tạo, được chấp thuận, có đồng ý của cố vấn học tập và không vi phạm khoản 3 Điều 9. Chỉ bỏ lớp sau khi giảng viên nhận thông báo của Phòng Đào tạo. Ngoài hạn, tự bỏ học phải nhận điểm không đạt.",
    "rut hoc phan huy mon bo lop thoi han dang ky 2 tuan dau 1 tuan dau"
  ),
  chunk(
    "retake",
    "Điều 11: Học lại và cải thiện điểm",
    8,
    "Học phần bắt buộc bị F, F+ phải đăng ký học lại đến khi đạt D trở lên. Học phần tự chọn bị F, F+ phải học lại hoặc đổi học phần tự chọn tương đương. Sinh viên có quyền học cải thiện hoặc đổi học phần tương đương; điểm trung bình chung tích lũy tính theo điểm học phần cao nhất trong các lần học. Học lại ở học kỳ phụ yêu cầu học phần đã đăng ký ít nhất một lần trong kỳ chính, trừ trường hợp đặc biệt được cho phép.",
    "hoc lai cai thien diem f f+ diem cao nhat hoc ky phu mon bat buoc tu chon"
  ),
  chunk(
    "leave-of-absence",
    "Điều 27: Nghỉ học tạm thời (bảo lưu) và thôi học tự nguyện",
    20,
    "Sinh viên được xin nghỉ học tạm thời và bảo lưu kết quả khi được điều động vào lực lượng vũ trang, đại diện quốc gia dự thi, ốm, thai sản hoặc tai nạn phải điều trị dài ngày có xác nhận y tế, hoặc vì nhu cầu cá nhân. Nghỉ vì nhu cầu cá nhân cần đã học ít nhất một học kỳ, không thuộc diện bị xem xét buộc thôi học hoặc kỷ luật và GPA tích lũy từ 2,00; thời gian nghỉ này tính vào thời gian học tối đa. Muốn học lại phải gửi đơn ít nhất một tuần trước khi bắt đầu học kỳ mới. Sinh viên tự nguyện thôi học muốn quay lại phải dự tuyển như thí sinh khác.",
    "bao luu nghi hoc tam thoi xin nghi thoi hoc tu nguyen bao luu ket qua tro lai hoc dieu kien bao luu can dieu kien gi"
  ),
  chunk(
    "course-score",
    "Điều 16: Tính điểm học phần và điểm chữ",
    13,
    "Điểm theo thang 10, làm tròn một chữ số thập phân. Học phần lý thuyết hoặc có cả lý thuyết/thực hành/môn học/thí nghiệm/thảo luận: 40% điểm quá trình + 60% điểm thi kết thúc. Học phần thực hành, thực tập: trung bình các điểm đánh giá bộ phận. Quy đổi: A 8,5-10; B+ 7,8-8,4; B 7,0-7,7; C+ 6,3-6,9; C 5,5-6,2; D+ 4,8-5,4; D 4,0-4,7; F+ 3,0-3,9; F 0-2,9. F và F+ không đạt.",
    "tinh diem hoc phan qua trinh thi cuoi ky 40 60 quy doi diem chu thang 10 f+ thanh phan"
  ),
  chunk(
    "attendance",
    "Điều 13: Chuyên cần, điều kiện dự thi và cấm thi",
    10,
    "Điểm chuyên cần theo tỷ lệ vắng: đi học đầy đủ 10 điểm; vắng dưới 10% được 8; từ 10% đến dưới 20% được 6; từ 20% đến dưới 35% được 4; từ 35% đến dưới 50% được 2; từ 50% trở lên được 0. Vắng quá 50% số tiết của học phần lý thuyết bị cấm thi cả kỳ thi chính và kỳ thi phụ, điểm thi là 0. Học phần thực hành vắng quá 50% thì điểm học phần là 0.",
    "chuyen can diem danh vang nghi bao nhieu buoi tiet bi cam thi dieu kien du thi 50 phan tram ty le vang"
  ),
  chunk(
    "process-score",
    "Điều 13: Hệ số điểm quá trình và đánh giá lại điểm thành phần",
    10,
    "Trong điểm quá trình, điểm chuyên cần có hệ số bằng số tín chỉ, kiểm tra thường xuyên hệ số 1, kiểm tra định kỳ hệ số 2; số bài kiểm tra định kỳ bằng số tín chỉ. Đánh giá trực tuyến chiếm 50% trọng số điểm học phần, riêng bảo vệ khóa luận trực tuyến là 60%. Nếu có lý do chính đáng và được Phòng Đào tạo, Khoa đồng ý, sinh viên được thi hoặc đánh giá lại một điểm thành phần để học phần từ không đạt thành đạt; điểm học phần khi đó chỉ ở mức D, D+ hoặc C, C+.",
    "he so diem thuong xuyen dinh ky hs1 hs2 diem thanh phan danh gia lai truc tuyen"
  ),
  chunk(
    "incomplete",
    "Điều 16: Điểm I, X, R",
    14,
    "I là chưa hoàn thiện do được phép hoãn thi, kiểm tra; cần hoàn thành theo quy định. X dùng khi Phòng KT&ĐBCL chưa nhận báo cáo kết quả từ Khoa. R dùng với học phần được công nhận kết quả/chuyển đổi và trường hợp được phép thi sớm theo quy định. Không được coi môn chờ điểm là điểm 0.",
    "diem i x r cho diem chua hoan thien mien hoc chuyen doi hoan thi"
  ),
  chunk(
    "exam-rules",
    "Điều 15: Vắng thi, hoãn thi và phúc khảo",
    12,
    "Vắng thi kết thúc học phần không có lý do chính đáng nhận điểm 0 ở lần thi đó. Vắng thi có lý do chính đáng và được phép thì dự thi ở kỳ thi phụ hoặc kỳ thi sau, vẫn tính là điểm thi lần đầu. Phúc khảo, hoãn thi và miễn thi thực hiện theo văn bản riêng của Nhà trường; QĐ 832 không ghi thời hạn nộp đơn phúc khảo; ngày nộp nằm trong kế hoạch tổ chức thi từng học kỳ của Phòng KT&ĐBCL.",
    "vang thi cuoi ky co bi diem 0 khong bo thi hoan thi phuc khao thi bu ly do chinh dang mien thi lan dau"
  ),
  chunk(
    "exam-sessions",
    "Điều 14: Kỳ thi chính, kỳ thi phụ và thời gian ôn thi",
    11,
    "Mỗi học kỳ có một kỳ thi chính và một kỳ thi phụ. Kỳ thi phụ dành cho sinh viên chưa dự kỳ thi chính hoặc bị F, F+ ở kỳ thi chính, tổ chức sau kỳ thi chính ít nhất 2 tuần. Thời gian ôn thi ít nhất 2/3 ngày cho mỗi tín chỉ.",
    "thi lai lan 2 ky thi phu ky thi chinh thoi gian on thi truot thi lai"
  ),
  chunk(
    "thesis",
    "Điều 17-18: Khóa luận tốt nghiệp và học phần thay thế",
    14,
    "Khóa luận tốt nghiệp có khối lượng 9 tín chỉ, thực hiện trong 9 đến 12 tuần. Sinh viên không làm khóa luận học các học phần chuyên môn thay thế. Khóa luận bị F hoặc F+ phải làm lại hoặc học học phần chuyên môn thay thế có số tín chỉ tương đương. Phần trích này không nêu điều kiện GPA hay tín chỉ để đăng ký làm khóa luận; cần hỏi khoa quản lý ngành.",
    "khoa luan do an tot nghiep 9 tin chi hoc phan thay the bao ve truot khoa luan"
  ),
  chunk(
    "gpa",
    "Điều 19-20: GPA, trọng số tín chỉ và xét học bổng",
    16,
    "Thang 4: A=4,0; B+=3,5; B=3,0; C+=2,5; C=2,0; D+=1,5; D=1,0; F+=0,5; F=0,0. Điểm trung bình bằng tổng (điểm hệ 4 x tín chỉ) chia tổng tín chỉ các học phần tính điểm, làm tròn hai chữ số thập phân. Dùng kết quả cao nhất trong các lần học cho GPA tích lũy. Xét học bổng khuyến khích học tập/khen thưởng học kỳ dùng kết quả thi lần thứ nhất; không dùng GPA cải thiện thay thế kết quả xét học bổng. Không tính học phần ngoài yêu cầu chương trình.",
    "gpa diem trung binh tich luy tin chi trong so cong thuc hoc bong khuyen khich lan dau thang 4"
  ),
  chunk(
    "year",
    "Điều 21: Xếp năm đào tạo",
    16,
    "Xếp năm đào tạo theo tín chỉ tích lũy, không tính GDTC-QP: năm thứ nhất dưới 38; năm thứ hai từ 38 đến dưới 76; năm thứ ba từ 76 đến dưới 114; năm thứ tư từ 114 trở lên. Số tín chỉ đăng ký hoặc tín chỉ tính GPA không mặc nhiên bằng tín chỉ tích lũy dùng để xếp năm.",
    "nam thu may xep nam dao tao 38 76 114 tin chi tich luy sinh vien nam 1 2 3 4"
  ),
  chunk(
    "rank",
    "Điều 21: Xếp loại học lực",
    17,
    "Theo GPA hệ 4: Xuất sắc 3,60-4,00; Giỏi 3,20-3,59; Khá 2,50-3,19; Trung bình khá 2,20-2,49; Trung bình 2,00-2,19; Yếu 1,00-1,99; Kém dưới 1,00. Kết quả kỳ phụ được tính gộp vào học kỳ chính ngay trước đó để xếp hạng.",
    "xep loai hoc luc gioi kha xuat sac trung binh kem yeu gpa 3.6 3.2 2.5"
  ),
  chunk(
    "warning",
    "Điều 22: Cảnh báo học tập và buộc thôi học",
    17,
    "Cảnh báo học tập khi không đăng ký đủ tín chỉ tối thiểu; hoặc vi phạm hai trong ba trường hợp: (1) tín chỉ không đạt trong kỳ vượt 50% tín chỉ đăng ký hoặc F/F+ tồn đọng vượt 24 tín chỉ; (2) GPA học kỳ dưới 0,80 ở kỳ đầu, dưới 1,00 ở kỳ sau; (3) GPA tích lũy dưới 1,20 năm thứ nhất, 1,40 năm thứ hai, 1,60 năm thứ ba, 1,80 các năm tiếp theo và cuối khóa. Buộc thôi học (đuổi học) gồm cảnh báo 2 lần liên tiếp hoặc 4 lần toàn khóa, quá thời gian đào tạo tối đa và các trường hợp kỷ luật theo Điều 22. Không thể xác nhận chỉ từ GPA hiện tại.",
    "canh bao hoc tap buoc thoi hoc duoi hoc no mon 24 tin chi 50 phan tram 2 lan lien tiep 4 lan"
  ),
  chunk(
    "dismissal-pause",
    "Điều 22: Xin tạm dừng khi thuộc diện buộc thôi học",
    18,
    "Sinh viên thuộc diện bị xem xét buộc thôi học nếu có lý do chính đáng có thể làm đơn xin tạm dừng học 1 năm, chỉ được xét một lần trong toàn khóa. Việc chấp thuận do Nhà trường quyết định.",
    "xin tam dung hoc 1 nam sap bi buoc thoi hoc duoi hoc cuu xet ly do chinh dang"
  ),
  chunk(
    "transfer",
    "Điều 23: Công nhận và chuyển đổi tín chỉ",
    18,
    "Kết quả tích lũy từ chương trình, ngành, khóa hoặc cơ sở đào tạo khác được Nhà trường xem xét công nhận/chuyển đổi theo chuẩn đầu ra, nội dung, khối lượng và cách đánh giá. Khối lượng tối đa được công nhận/chuyển đổi không vượt quá 50% khối lượng học tập tối thiểu của chương trình. Việc công nhận do Hội đồng chuyên môn xem xét.",
    "mien hoc chuyen doi cong nhan tin chi truong khac 50%"
  ),
  chunk(
    "graduation",
    "Điều 24: Điều kiện xét tốt nghiệp",
    18,
    "Tốt nghiệp cần tích lũy đủ học phần và khối lượng chương trình; GPA tích lũy toàn khóa từ 2,00; chứng chỉ/chứng nhận ngoại ngữ và tin học đúng quy định từng đối tượng/thời điểm; quốc phòng - an ninh và hoàn thành GDTC cho ngành không chuyên; không bị truy cứu trách nhiệm hình sự hoặc kỷ luật đình chỉ tại thời điểm xét. Một số trường hợp tốt nghiệp sớm/muộn cần đơn. GPA đủ không có nghĩa tự động đủ điều kiện tốt nghiệp; quyết định do Nhà trường.",
    "dieu kien tot nghiep ra truong du tin chi ngoai ngu tin hoc chung chi the chat quoc phong"
  ),
  chunk(
    "degree-rank",
    "Điều 25: Hạng tốt nghiệp và hạ bậc bằng tốt nghiệp",
    19,
    "Hạng tốt nghiệp theo GPA tích lũy toàn khóa: Xuất sắc 3,60-4,00; Giỏi 3,20-3,59; Khá 2,50-3,19; Trung bình khá 2,20-2,49; Trung bình 2,00-2,19. Sinh viên toàn khóa đạt loại Xuất sắc hoặc Giỏi bị giảm một mức hạng tốt nghiệp (hạ bậc) nếu khối lượng học phần phải học lại vượt quá 5% tổng tín chỉ quy định của chương trình, hoặc bị kỷ luật từ mức cảnh cáo trở lên trong thời gian học. Học cải thiện (môn đã đạt từ D trở lên) không phải học lại nên không bị tính vào mốc 5% này. Giáo dục thể chất (GDTC) và Giáo dục quốc phòng - an ninh (GDQP-AN) không tính vào tổng tín chỉ chương trình đào tạo và không tính vào GPA (Điều 2, 19); khi tính mốc 5% cần đối chiếu danh mục học phần thuộc khối lượng chương trình và xác nhận của Phòng Đào tạo.",
    "ha bac ha hang tot nghiep giam mot muc hoc lai 5% nam phan tram ky luat gioi xuat sac bang tot nghiep the duc gdtc gdqp quoc phong cai thien"
  ),
  chunk(
    "degree-issue",
    "Điều 24-25: Cấp bằng và bổ sung chứng chỉ",
    18,
    "Bằng tốt nghiệp được cấp trong thời hạn 3 tháng kể từ khi sinh viên đáp ứng đủ điều kiện tốt nghiệp. Sinh viên đã hết thời gian học tối đa nhưng còn thiếu giáo dục quốc phòng - an ninh, giáo dục thể chất, ngoại ngữ hoặc tin học được hoàn thiện trong thời hạn 3 năm kể từ khi thôi học.",
    "nhan bang bao lau cap bang thoi han 3 thang no chung chi gdqp gdtc ngoai ngu 3 nam"
  ),
  chunk(
    "sick-leave",
    "Điều 26: Nghỉ ốm",
    20,
    "Sinh viên nghỉ ốm nộp đơn xin phép trong vòng một tuần kể từ ngày ốm, có xác nhận của cố vấn học tập và giấy của cơ sở y tế, gửi Phòng Công tác sinh viên; áp dụng cả khi ốm trong đợt thi.",
    "nghi om xin phep giay kham benh vien don xin nghi ngay"
  ),
  chunk(
    "change-program",
    "Điều 28: Chuyển ngành, chuyển cơ sở đào tạo và chuyển trường",
    20,
    "Sinh viên được xét chuyển ngành hoặc chuyển cơ sở khi không học năm thứ nhất hoặc năm cuối, không thuộc diện bị xem xét buộc thôi học, còn đủ thời gian học, đạt điều kiện trúng tuyển của ngành hoặc cơ sở đến trong cùng khóa tuyển sinh và được các bên đồng ý. Chuyển trường có thêm điều kiện riêng và không áp dụng khi đang bị kỷ luật từ cảnh cáo trở lên.",
    "muon chuyen nganh doi nganh sang nganh khac chuyen co so chuyen truong nam dinh ha noi dieu kien"
  ),
  chunk(
    "violations",
    "Điều 31: Xử lý vi phạm thi cử và giấy tờ giả",
    23,
    "Gian lận khi thi, kiểm tra bị xử lý theo quy chế thi hiện hành. Người thi hộ và người nhờ thi hộ bị đình chỉ học tập 1 năm nếu vi phạm lần thứ nhất, buộc thôi học nếu vi phạm lần thứ hai. Dùng hồ sơ, văn bằng, chứng chỉ giả làm điều kiện trúng tuyển hoặc tốt nghiệp bị buộc thôi học; bằng đã cấp bị thu hồi, hủy bỏ.",
    "gian lan quay cop thi ho nho thi ho phao dinh chi ky luat bang gia chung chi gia"
  ),
];
const orientationUrl =
  "https://uneti.edu.vn/wp-content/uploads/2024/08/Phong-Dao-tao.pdf";
const orientationScope =
  "Tài liệu Phòng Đào tạo cho năm học 2024-2025; cần kiểm tra thông báo mới cho khóa và năm học hiện tại.";
knowledgeSources.push({
  id: "orientation2024",
  title: "Phòng Đào tạo - Sinh hoạt công dân 2024-2025",
  url: orientationUrl,
  scope: orientationScope,
  checkedAt: knowledgeVersion,
});
knowledge.push(
  {
    id: "specialization",
    title: "Đăng ký chuyên ngành (tài liệu 2024-2025)",
    page: 4,
    text: "Tài liệu hướng dẫn đăng ký chuyên ngành trước học kỳ 5; mỗi sinh viên chọn một chuyên ngành. Việc mở lớp phụ thuộc số lượng đăng ký. Cần xem thông báo cụ thể của khoa.",
    keywords: "dang ky chuyen nganh hoc ky 5 khoa",
    url: `${orientationUrl}#page=4`,
    source: "Phòng Đào tạo - Sinh hoạt công dân 2024-2025",
    scope: orientationScope,
  },
  {
    id: "schedule-conflicts",
    title: "Lưu ý đăng ký học lại và lịch kết hợp (2024-2025)",
    page: 8,
    text: "Khi đăng ký học lại hoặc chuyển lớp, cần kiểm tra khóa, ngành, địa điểm và ca học; tránh trùng lịch trực tiếp với trực tuyến. Kiểm tra thời khóa biểu lớp trước khi đăng ký.",
    keywords: "trung lich hoc lai chuyen lop truc tuyen ket hop dia diem",
    url: `${orientationUrl}#page=8`,
    source: "Phòng Đào tạo - Sinh hoạt công dân 2024-2025",
    scope: orientationScope,
  }
);
const programUrl =
  "https://uneti.edu.vn/wp-content/uploads/2026/06/22.-CTDT_nganh-CNKT-Dieu-khien-TDH_2026-3.pdf";
const programScope =
  "Chỉ áp dụng cho ngành Công nghệ kỹ thuật điều khiển và tự động hóa, khóa 18 (2026); ngành và khóa khác phải xem chương trình đào tạo của mình.";
knowledgeSources.push({
  id: "program2026",
  title: "Chương trình đào tạo 2026 - CNKT điều khiển và tự động hóa",
  url: programUrl,
  scope: programScope,
  checkedAt: knowledgeVersion,
});
knowledge.push({
  id: "program-2026",
  title: "Chuẩn ngoại ngữ, tin học trong chương trình 2026 (ngành Điều khiển và TĐH)",
  page: 10,
  text: "Chương trình khóa 18 của ngành này yêu cầu ngoại ngữ tối thiểu bậc 3/6 theo khung năng lực ngoại ngữ Việt Nam và chuẩn kỹ năng sử dụng công nghệ thông tin cơ bản. Không suy ra yêu cầu này cho ngành hoặc khóa khác.",
  keywords:
    "chuan dau ra ngoai ngu tieng anh bac 3 b1 tin hoc co ban khoa 18 k18 2026",
  url: `${programUrl}#page=10`,
  source: "Chương trình đào tạo đại học năm 2026",
  scope: programScope,
});

const addDocument = ({ id, title, url: link, scope: note, chunks }) => {
  knowledgeSources.push({
    id,
    title,
    url: link,
    scope: note,
    checkedAt: knowledgeVersion,
  });
  for (const [chunkId, heading, text, keywords] of chunks)
    knowledge.push({
      id: chunkId,
      title: heading,
      text,
      keywords,
      page: null,
      url: link,
      source: title,
      scope: note,
    });
};
const files = "https://apiv3.uneti.edu.vn/uploads/ChatAI";

addDocument({
  id: "qd848",
  title: "Quy định đánh giá điểm rèn luyện - QĐ 848 (2023)",
  url: `${files}/DHKTKTCN_PCTCTSV_2025_12_04_Quy__inh__anh_gia__iem_ren_luyen_cua_nguoi_hoc_848_17082023_1784110210757.doc`,
  scope: "Áp dụng từ học kỳ 1 năm học 2023-2024.",
  chunks: [
    [
      "training-rank",
      "QĐ 848: Thang điểm và xếp loại điểm rèn luyện",
      "Điểm rèn luyện theo thang 100: Xuất sắc từ 90 đến 100; Tốt từ 80 đến dưới 90; Khá từ 65 đến dưới 80; Trung bình từ 50 đến dưới 65; Yếu từ 35 đến dưới 50; Kém dưới 35. Mỗi sinh viên có 65 điểm mặc định, sau đó cộng điểm thưởng và trừ điểm vi phạm, tối đa 100 và tối thiểu 0. Điểm rèn luyện năm học là trung bình cộng các học kỳ; điểm toàn khóa là trung bình cộng các năm học.",
      "diem ren luyen xep loai ren luyen bao nhieu diem thi duoc tot kha xuat sac trung binh yeu kem drl mac dinh 65 thang 100"
    ],
    [
      "training-bonus",
      "QĐ 848: Các mục được cộng điểm rèn luyện",
      "Điểm trung bình học tập hệ 10 của kỳ: trên 9,0 cộng 5; từ 8,0 đến 9,0 cộng 3; từ 7,0 đến dưới 8,0 cộng 2. Lớp trưởng, bí thư, chủ nhiệm câu lạc bộ hoàn thành nhiệm vụ cộng 5; lớp phó, phó bí thư cộng 3; tổ trưởng, cán sự cộng 2. Câu lạc bộ học thuật, nghiên cứu khoa học, dự thi cộng 2; câu lạc bộ Đoàn, Hội cộng 2; hoạt động chính trị, văn hóa, thể thao cộng 3; tình nguyện, hiến máu cộng 3; lao động công ích cộng 3; Đảng viên, đoàn viên ưu tú cộng 3; khen thưởng, đạt giải cộng 3; tuyên truyền trên mạng xã hội cộng 5; vượt khó cộng 2.",
      "cong diem ren luyen tang diem ren luyen hien mau tinh nguyen lop truong bi thu lop pho cau lac bo nghien cuu khoa hoc hoat dong doan"
    ],
    [
      "training-penalty",
      "QĐ 848: Các lỗi bị trừ điểm rèn luyện",
      "Mức trừ cho mỗi lần: vi phạm quy chế thi 4; phải thi lại 2; nghỉ học không lý do 2; đi muộn, trốn tiết 1; học hộ hoặc nhờ học hộ 5; đóng học phí trễ hạn 5; không khai báo nội trú, ngoại trú 3; không tham gia bảo hiểm y tế 3; sai trang phục, dùng điện thoại trong giờ, hút thuốc, không đeo thẻ, mất vệ sinh mỗi lỗi 2; vi phạm giao thông, tệ nạn 5; không dự tuần sinh hoạt công dân 3; gây mất trật tự, đoàn kết 5; vi phạm pháp luật 15.",
      "tru diem ren luyen bi tru bao nhieu diem nghi hoc khong phep dong hoc phi muon tre han thi lai di muon hoc ho bao hiem y te"
    ],
    [
      "training-limits",
      "QĐ 848: Hạ bậc rèn luyện, xếp loại Kém và hậu quả",
      "Không nộp phiếu đánh giá rèn luyện: xếp loại Kém. Nộp phiếu nhưng vắng họp xét không lý do: hạ một bậc. Bị kỷ luật khiển trách: không vượt quá loại Khá; cảnh cáo: không vượt quá Trung bình. Vi phạm quy chế thi mức khiển trách bị hạ một bậc. Xếp loại Yếu, Kém hai học kỳ liên tiếp phải tạm ngừng học ít nhất một học kỳ; hai học kỳ liên tiếp lần thứ hai bị buộc thôi học. Khiếu nại kết quả gửi Phòng CT&CTSV trước khi có quyết định công nhận.",
      "khong nop phieu ren luyen quen nop phieu danh gia ha bac ren luyen kem yeu 2 ky lien tiep dinh chi thoi hoc khieu nai diem ren luyen"
    ],
  ],
});

addDocument({
  id: "qd863",
  title: "Quy định học bổng khuyến khích học tập - QĐ 863 (2025)",
  url: `${files}/DHKTKTCN_PCTCTSV_2025_12_04_Quy__inh_ve_xet__cap_hoc_bong_khuyen_khich_hoc_tap__oi_voi_sinh_vien__ao_tao__ai_hoc_chinh_quy_QD_863_27052025_1784110504711.doc`,
  scope: "Đại học chính quy văn bằng 1; thay QĐ 748/2018 và QĐ 676/2022.",
  chunks: [
    [
      "scholarship-conditions",
      "QĐ 863: Điều kiện xét học bổng khuyến khích học tập",
      "Sinh viên được xét học bổng học kỳ khi: học tập loại Khá trở lên (điểm trung bình học kỳ từ 2,5 hệ 4), rèn luyện loại Khá trở lên, không bị kỷ luật từ khiển trách trong kỳ xét, đã đóng đủ học phí. Số tín chỉ trong kỳ xét từ 15 trở lên với học kỳ 1 đến 7, từ 8 trở lên với học kỳ 8, không tính GDQP-AN và GDTC. Kết quả tính theo lần thi thứ nhất; sinh viên thi lại bị loại khỏi danh sách. Đủ điều kiện chưa chắc được nhận vì quỹ có hạn, xét từ cao xuống thấp.",
      "hoc bong khuyen khich hoc tap dieu kien gpa bao nhieu duoc hoc bong bao nhieu tin chi xet hoc bong thi lai co duoc hoc bong"
    ],
    [
      "scholarship-level",
      "QĐ 863: Loại và mức học bổng khuyến khích học tập",
      "Loại học bổng cần cả hai tiêu chí: Xuất sắc = học tập Xuất sắc và rèn luyện Xuất sắc, hệ số 1,2; Giỏi = học tập Giỏi trở lên và rèn luyện Tốt trở lên, hệ số 1,1; Khá = học tập Khá trở lên và rèn luyện Khá trở lên, hệ số 1,0. Mức học bổng = tổng tín chỉ tính điểm trung bình trong kỳ x học phí một tín chỉ x hệ số. Suất Xuất sắc tối đa 20%, Giỏi tối đa 20%, Khá tối thiểu 60%. Quỹ học bổng bằng 8% tổng thu học phí đại học chính quy.",
      "muc hoc bong bao nhieu tien loai hoc bong gioi xuat sac kha he so 1.2 1.1 quy hoc bong 8% suat"
    ],
  ],
});

addDocument({
  id: "qd672",
  title: "Quy định miễn, giảm học phí - QĐ 672 (05/09/2022)",
  url: `${files}/DHKTKTCN_PCTCTSV_2025_12_04_Quy__inh_ve_mien__giam_hoc_phi_va_ho_tro_chi_phi_hoc_tap_QD_672_05092022_1784110424645.docx`,
  scope:
    "Đại học chính quy văn bằng 1. Chính sách nhà nước có thể đã thay đổi, cần xác nhận với Phòng CT&CTSV.",
  chunks: [
    [
      "fee-exemption",
      "QĐ 672: Đối tượng được miễn, giảm học phí",
      "Miễn học phí: người có công và con người có công (liệt sỹ, thương binh, bệnh binh, nhiễm chất độc hóa học); sinh viên khuyết tật; người từ 16 đến 22 tuổi không có nguồn nuôi dưỡng đang hưởng trợ cấp xã hội; hệ cử tuyển; dân tộc thiểu số thuộc hộ nghèo, cận nghèo; dân tộc thiểu số rất ít người ở vùng khó khăn. Giảm 70%: dân tộc thiểu số ở thôn, xã đặc biệt khó khăn, khu vực III. Giảm 50%: con cán bộ, công nhân bị tai nạn lao động, bệnh nghề nghiệp hưởng trợ cấp thường xuyên.",
      "mien giam hoc phi doi tuong con thuong binh liet sy ho ngheo can ngheo dan toc thieu so khuyet tat giam 70% 50%"
    ],
    [
      "fee-exemption-procedure",
      "QĐ 672: Hồ sơ và phạm vi miễn, giảm học phí",
      "Hồ sơ gồm đơn theo mẫu, giấy xác nhận đối tượng có chứng thực và giấy khai sinh có chứng thực, nộp Phòng CT&CTSV qua Bộ phận Một cửa. Nộp một lần cho cả khóa; riêng dân tộc thiểu số thuộc hộ nghèo, cận nghèo nộp lại vào tháng 2 hằng năm. Không truy lĩnh thời gian trước ngày nộp đủ hồ sơ. Chỉ áp dụng cho học phần học lần đầu trong chương trình, không áp dụng học lại, học kỳ phụ hoặc học ngoài chương trình. Học hai ngành chỉ hưởng ở một ngành.",
      "ho so mien giam hoc phi nop o dau khi nao hoc lai co duoc mien giam hoc phi thu tuc don"
    ],
  ],
});

addDocument({
  id: "qd794",
  title: "Đánh giá đạt chuẩn đầu ra - QĐ 794 (17/09/2024)",
  url: `${files}/DHKTKTCN_PDT_2025_12_09_Quy__inh__anh_gia__at_chuan__au_ra_chuong_trinh__ao_tao_trinh__o__ai_hoc_QD_794_17092024_1784122640628.docx`,
  scope: "Đại học chính quy, khóa tuyển sinh từ năm 2023.",
  chunks: [
    [
      "learning-outcomes",
      "QĐ 794: Đạt chuẩn đầu ra chương trình đào tạo",
      "Áp dụng cho khóa tuyển sinh từ 2023. Sinh viên đạt chuẩn đầu ra khi đạt chuẩn ngoại ngữ và tin học, mỗi chuẩn đầu ra thành phần từ 4,0 trở lên và điểm chuẩn đầu ra chương trình từ 5,5 trở lên (thang 10). Đạt chuẩn đầu ra là điều kiện bắt buộc để xét tốt nghiệp. Nếu chưa đạt thì học cải thiện các học phần điểm thấp liên quan, lấy điểm cao nhất. Ngoại ngữ được đánh giá bằng kỳ thi năng lực tiếng Anh do Trường tổ chức hoặc chứng chỉ tương đương.",
      "chuan dau ra dieu kien dat chuan dau ra khoa 2023 5,5 4,0 khong dat chuan dau ra tieng anh dau ra ngoai ngu"
    ],
  ],
});

addDocument({
  id: "qd865",
  title: "Học cùng lúc hai chương trình - QĐ 865 (20/08/2025)",
  url: `${files}/DHKTKTCN_PDT_2025_12_09_Quy__inh_ve_viec_hoc_cung_luc_hai_chuong_trinh_QD_865_20082025_1784122484682.docx`,
  scope: "Thay QĐ 633/2020; áp dụng cùng Điều 29 QĐ 832.",
  chunks: [
    [
      "second-program",
      "QĐ 865: Điều kiện học cùng lúc hai chương trình (song bằng)",
      "Đăng ký sớm nhất khi đã xếp năm thứ hai của chương trình thứ nhất. Cần GPA tích lũy loại Khá trở lên và đáp ứng ngưỡng bảo đảm chất lượng của chương trình thứ hai; hoặc loại Trung bình và đáp ứng điều kiện trúng tuyển của chương trình thứ hai. Đơn gửi Phòng CT&CTSV đầu học kỳ. Tổng tín chỉ hai chương trình trong một kỳ không quá 3/2 khối lượng trung bình một kỳ của chương trình thứ nhất.",
      "song bang hai chuong trinh nganh 2 van bang 2 hoc cung luc dang ky nganh thu hai dieu kien"
    ],
    [
      "second-program-stop",
      "QĐ 865: Tạm dừng, buộc dừng và tốt nghiệp chương trình thứ hai",
      "GPA tính riêng từng chương trình. Phải tạm dừng chương trình thứ hai khi GPA tích lũy của chương trình thứ nhất hoặc thứ hai dưới 2,00, được quay lại khi đạt từ 2,00. Bị buộc dừng chương trình thứ hai khi bị thôi học chương trình thứ nhất hoặc bị cảnh báo ở chương trình thứ hai trong hai học kỳ liên tiếp. Chỉ được xét tốt nghiệp chương trình thứ hai khi đủ điều kiện tốt nghiệp chương trình thứ nhất và đã đăng ký chương trình thứ hai trước đó ít nhất 2 năm.",
      "song bang tam dung chuong trinh thu hai bi dung nganh 2 tot nghiep nganh hai gpa duoi 2"
    ],
  ],
});

addDocument({
  id: "qd796",
  title: "Đào tạo trực tuyến - QĐ 796 (17/09/2024)",
  url: `${files}/DHKTKTCN_PDT_2025_12_09_Quy__inh_ve_quan_ly_va_to_chuc__ao_tao_truc_tuyen_QD__796_17092024_1784122593971.docx`,
  scope: "Đại học chính quy.",
  chunks: [
    [
      "online-learning",
      "QĐ 796: Học trực tuyến",
      "Tổng khối lượng học trực tuyến không quá 30% tổng tín chỉ chương trình. Lớp trực tuyến tổ chức từ 7:00 đến 20:30, thứ Hai đến thứ Bảy, trên Google Meet hoặc Zoom. Học phần thực hành không thi kết thúc bằng hình thức trực tuyến. Không được ghi hình hoặc phát tán bài giảng khi chưa được giảng viên đồng ý.",
      "hoc online truc tuyen toi da bao nhieu 30% google meet zoom quay video ghi hinh bai giang thi online"
    ],
  ],
});

addDocument({
  id: "qd849",
  title: "Quy chế công tác sinh viên - QĐ 849 (25/09/2023)",
  url: `${files}/DHKTKTCN_PCTCTSV_2025_12_04_Quy_che_Cong_tac_sinh_vien__oi_voi_chuong_trinh__ao_tao__ai_hoc_he_chinh_quy_QD_849_25092025_1784110111207.doc`,
  scope: "Đại học chính quy; Điều 20 đã được sửa bởi QĐ 1090 ngày 29/09/2025.",
  chunks: [
    [
      "class-discipline",
      "QĐ 849: Khung xử lý đi muộn, trốn tiết, học hộ và nợ học phí",
      "Đi muộn quá 15 phút hoặc trốn tiết: lần 1-2 nhắc nhở, lần 3 không được vào lớp và viết kiểm điểm, lần 4-6 khiển trách, lần 7-9 cảnh cáo, trên 9 lần đình chỉ 1 năm. Học hộ hoặc nhờ học hộ: lần 1 khiển trách, lần 2 cảnh cáo, lần 3 đình chỉ, lần 4 buộc thôi học. Không đóng học phí đúng hạn và quá thời gian được hoãn: không được dự thi và bị xóa tên khỏi danh sách lớp.",
      "di muon di tre tron tiet bao nhieu lan hoc ho diem danh ho no hoc phi khong dong hoc phi bi gi cam thi xoa ten"
    ],
    [
      "student-honors",
      "QĐ 849: Danh hiệu sinh viên Khá, Giỏi, Xuất sắc",
      "Danh hiệu xét theo học kỳ và năm học: Khá khi học tập và rèn luyện từ loại Khá trở lên; Giỏi khi học tập từ Giỏi và rèn luyện từ Tốt trở lên; Xuất sắc khi điểm trung bình từ 3,6 và rèn luyện Xuất sắc. Không xét danh hiệu cho sinh viên bị kỷ luật hoặc có điểm thi lần một dưới mức trung bình trong kỳ, năm đó.",
      "danh hieu sinh vien gioi sinh vien xuat sac khen thuong giay khen dieu kien"
    ],
  ],
});

addDocument({
  id: "qd1090",
  title: "Sửa đổi Quy chế công tác sinh viên - QĐ 1090 (29/09/2025)",
  url: `${files}/DHKTKTCN_PCTCTSV_2025_12_04_Sua__oi__bo_sung_mot_so__ieu_cua_Quy_che_Cong_tac_sinh_vien__oi_voi_chuong_trinh__ao_tao__ai_hoc_he_chinh_quy_QD_1090_29092025_1784110549028.docx`,
  scope: "Sửa Điều 20 QĐ 849.",
  chunks: [
    [
      "discipline-forms",
      "QĐ 1090: Hình thức kỷ luật và thời hạn hiệu lực",
      "Có bốn hình thức kỷ luật sinh viên: khiển trách, cảnh cáo, đình chỉ học tập có thời hạn, buộc thôi học. Khiển trách hết hiệu lực sau 3 tháng, cảnh cáo sau 6 tháng nếu không tái phạm. Đình chỉ có thể là một học kỳ, một năm hoặc theo thời gian án treo. Bị phạt tù giam thì buộc thôi học. Khiếu nại quyết định kỷ luật gửi Phòng CT&CTSV, sau đó đến Hiệu trưởng.",
      "ky luat sinh vien khien trach canh cao dinh chi buoc thoi hoc hieu luc bao lau xoa ky luat khieu nai an treo"
    ],
  ],
});

addDocument({
  id: "support-guide",
  title: "Hướng dẫn thủ tục trên support.uneti.edu.vn (07/2026)",
  url: `${files}/2026_03_25_AI_HDSD_TREN_WEB_SUPPORT_SV_1784802673658.docx`,
  scope: "Tài liệu dành cho sinh viên; thời hạn cụ thể xem thông báo từng kỳ.",
  chunks: [
    [
      "review-procedure",
      "Thủ tục phúc khảo điểm thi và thắc mắc điểm quá trình",
      "Phúc khảo gửi trực tuyến tại support.uneti.edu.vn, mục Thủ tục hành chính, Một cửa - Khảo thí, Phúc khảo. Thời hạn theo ngày nộp đơn phúc khảo trong kế hoạch tổ chức thi của từng học kỳ. Lệ phí được chuyển vào công nợ, nộp cùng học phí kỳ kế tiếp. Thắc mắc điểm quá trình phải gửi trong 7 ngày từ khi điểm được công bố, sau khi đã phản hồi với giảng viên, tại mục Kết quả học tập.",
      "phuc khao nop don phuc khao o dau may ngay le phi phuc khao sai diem qua trinh thac mac diem thuong ky 7 ngay"
    ],
    [
      "exam-procedures",
      "Thủ tục hoãn thi, đăng ký thi lại, hủy thi lại và trùng lịch thi",
      "Gửi trực tuyến tại support.uneti.edu.vn, mục Một cửa - Khảo thí. Hoãn thi cần đơn theo mẫu và minh chứng như giấy viện hoặc nhiệm vụ Trường giao. Đăng ký thi lại tại đây khi bị trùng lịch hoặc lỗi trang sinhvien.uneti.edu.vn; lệ phí thi lại nộp cùng học phí kỳ sau. Hủy đăng ký thi lại phải trước ngày thi 5 ngày và chưa nộp lệ phí. Trùng lịch thi hoặc không thấy lịch thi thì gửi yêu cầu ở mục Lịch thi.",
      "xin hoan thi thu tuc dang ky thi lai o dau huy dang ky thi lai trung lich thi khong thay lich thi le phi thi lai"
    ],
    [
      "english-exemption",
      "Thủ tục miễn học, miễn thi Tiếng Anh và miễn chứng chỉ",
      "Có chứng chỉ Tiếng Anh hợp lệ thì nộp đơn kèm bản sao công chứng trực tiếp tại Bộ phận Một cửa, chỉ nhận trong khoảng 2 tuần trước và 1 tuần sau khi học kỳ bắt đầu. Miễn chứng chỉ Tiếng Anh hoặc GDQP-AN cũng nộp trực tiếp tại Một cửa của Phòng Đào tạo kèm minh chứng.",
      "mien hoc tieng anh mien thi tieng anh co ielts toeic chung chi nop o dau khi nao mien chung chi"
    ],
    [
      "documents-procedure",
      "Thủ tục xin bảng điểm và giấy xác nhận sinh viên",
      "Gửi trực tuyến tại support.uneti.edu.vn: bảng điểm tạm thời, xác nhận chờ xét tốt nghiệp, xác nhận nợ môn, xác nhận thời khóa biểu (Một cửa - Đào tạo); giấy xác nhận đang học, đối tượng chính sách, vay vốn (Một cửa - CT&CTSV). Phải đến trực tiếp Bộ phận Một cửa: bảng điểm tốt nghiệp, xác nhận hoàn thành khóa học, bản sao và sửa thông tin văn bằng, vé tháng xe buýt, thuê nhà ở sinh viên, cấp lại thẻ BHYT, sổ ưu đãi, giấy giới thiệu.",
      "xin bang diem giay xac nhan sinh vien vay von xe bus the bao hiem y te giay gioi thieu thuc tap o dau truc tuyen"
    ],
    [
      "student-status-procedure",
      "Thủ tục bảo lưu, thôi học, chuyển cơ sở và đăng ký xét tốt nghiệp",
      "Bảo lưu, thôi học, trở lại học, nghỉ học tạm thời, chuyển địa điểm học và chuyển trường nộp đơn trực tiếp tại Bộ phận Một cửa của Phòng CT&CTSV, kèm minh chứng. Chuyển địa điểm học chỉ áp dụng từ cơ sở Hà Nội về cơ sở Nam Định. Xét, thi hoặc hoãn xét tốt nghiệp nộp trực tiếp tại Một cửa của Phòng Đào tạo; đơn xét tốt nghiệp kèm giấy xác nhận nhân sự và giấy khai sinh công chứng, đơn hoãn cần xác nhận của cố vấn học tập.",
      "nop don bao luu o dau thu tuc bao luu thu tuc xet tot nghiep nop don thoi hoc chuyen dia diem hoc mot cua phong nao"
    ],
    [
      "account-support",
      "Hỗ trợ email trường, LMS và mật khẩu",
      "Quên mật khẩu email, lỗi xác minh 2 lớp hoặc cấp mới LMS: gửi yêu cầu tại support.uneti.edu.vn, Một cửa - Đào tạo, Xử lý vấn đề Email / LMS, do Phòng Công nghệ thông tin xử lý. Tài khoản LMS dùng chung với sinhvien.uneti.edu.vn; quên mật khẩu này thì liên hệ Phòng CT&CTSV để đặt lại.",
      "quen mat khau email truong lms khong dang nhap duoc sinhvien.uneti.edu.vn reset mat khau xac minh 2 lop"
    ],
  ],
});

addDocument({
  id: "library-rules",
  title: "Nội quy thư viện UNETI (2025)",
  url: `${files}/DHKTKTCN_TTTV_2025_12_01_Noi_quy_thu_vien_HD_01122025_1784081072033.docx`,
  scope: "Quy định sử dụng thư viện cho sinh viên của Trường.",
  chunks: [
    [
      "library",
      "Thư viện: giờ mở cửa, mượn và gia hạn sách",
      "Mở cửa thứ Hai đến thứ Sáu, trừ ngày lễ. Minh Khai (tầng 1 HA5) và Lĩnh Nam (tầng 2 HA10): 8:00-12:00 và 13:00-17:00; Nam Định: 7:30-11:30 và 13:00-17:00. Sinh viên mượn tối đa 6 tài liệu, mượn về nhà 30 ngày mỗi tài liệu, gia hạn 1 lần thêm 15 ngày, thực hiện trước hạn 3 ngày. Quá hạn từ 3 ngày bị phạt 2.000 đồng mỗi cuốn mỗi ngày. Phòng học nhóm miễn phí tại Nam Định, nhóm từ 3 người, mỗi lần 60 đến 180 phút, đặt tại lib.uneti.edu.vn.",
      "thu vien mo cua may gio muon sach bao nhieu cuon bao lau gia han qua han phat dat phong hoc nhom"
    ],
  ],
});

addDocument({
  id: "support-portal",
  title: "Cổng hỗ trợ UNETI (support.uneti.edu.vn)",
  url: "https://support.uneti.edu.vn",
  scope: "Thông tin liên hệ công khai của Trường.",
  chunks: [
    [
      "contact",
      "Địa chỉ các cơ sở và số điện thoại của Trường",
      "Cơ sở Hà Nội: số 454-456 Minh Khai, phường Vĩnh Tuy và số 218 Lĩnh Nam, phường Hoàng Mai; điện thoại 024.38621504, 024.38623938. Cơ sở Ninh Bình: số 353 Trần Hưng Đạo, phường Nam Định và khu xưởng Thực hành, phường Thành Nam; điện thoại 0228.3848706, 0228.3845747. Website uneti.edu.vn; sinh viên gửi yêu cầu trực tuyến tại support.uneti.edu.vn.",
      "dia chi truong o dau co so ha noi minh khai linh nam nam dinh ninh binh so dien thoai lien he hotline website"
    ],
  ],
});
