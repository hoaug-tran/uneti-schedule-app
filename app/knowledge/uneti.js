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
    "bao luu nghi hoc tam thoi xin nghi thoi hoc tu nguyen bao luu ket qua tro lai hoc"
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
    "Vắng thi kết thúc học phần không có lý do chính đáng nhận điểm 0 ở lần thi đó. Vắng thi có lý do chính đáng và được phép thì dự thi ở kỳ thi phụ hoặc kỳ thi sau, vẫn tính là điểm thi lần đầu. Phúc khảo, hoãn thi và miễn thi thực hiện theo văn bản riêng của Nhà trường; QĐ 832 không ghi thời hạn nộp đơn phúc khảo, cần xem thông báo của Phòng KT&ĐBCL.",
    "vang thi bo thi hoan thi phuc khao thi bu diem 0 ly do chinh dang mien thi lan dau"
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
    "Khóa luận tốt nghiệp có khối lượng 9 tín chỉ, thực hiện trong 9 đến 12 tuần. Sinh viên không làm khóa luận học các học phần chuyên môn thay thế. Khóa luận bị F hoặc F+ phải làm lại hoặc học học phần chuyên môn thay thế có số tín chỉ tương đương.",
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
    "Sinh viên toàn khóa đạt loại Xuất sắc hoặc Giỏi bị giảm một mức hạng tốt nghiệp (hạ bậc) nếu khối lượng học phần phải học lại vượt quá 5% tổng tín chỉ quy định của chương trình, hoặc bị kỷ luật từ mức cảnh cáo trở lên trong thời gian học. Học cải thiện (môn đã đạt từ D trở lên) không phải học lại nên không bị tính vào mốc 5% này. Giáo dục thể chất (GDTC) và Giáo dục quốc phòng - an ninh (GDQP-AN) không tính vào tổng tín chỉ chương trình đào tạo và không tính vào GPA (Điều 2, 19); khi tính mốc 5% cần đối chiếu danh mục học phần thuộc khối lượng chương trình và xác nhận của Phòng Đào tạo.",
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
    "second-program",
    "Điều 29: Học cùng lúc hai chương trình",
    22,
    "Sinh viên được đăng ký học chương trình thứ hai sớm nhất khi đã xếp năm thứ hai. Cần GPA tích lũy loại Khá trở lên và đáp ứng ngưỡng bảo đảm chất lượng, hoặc loại Trung bình và đạt điều kiện trúng tuyển của chương trình thứ hai. Nếu GPA chương trình thứ nhất dưới Trung bình hoặc bị cảnh báo học tập thì phải dừng chương trình thứ hai ở học kỳ kế tiếp. Chỉ được xét tốt nghiệp chương trình thứ hai khi đủ điều kiện tốt nghiệp chương trình thứ nhất và đã đăng ký chương trình thứ hai muộn nhất 2 năm trước thời điểm xét. Tổng thời gian học không vượt thời gian tối đa của chương trình thứ nhất.",
    "song bang hai chuong trinh nganh 2 van bang 2 hoc cung luc"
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
