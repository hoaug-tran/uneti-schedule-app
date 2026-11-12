const url =
  "https://media.uneti.edu.vn/Media/2_SVUNETI/FolderFunc/202408/Documents/qd-832-quy-che-dao-tao-dai-hoc-chinh-quy-20240826060057-e.pdf";
const scope =
  "QĐ 832/QĐ-ĐHKTKTCN ngày 20/09/2023; đại học chính quy theo tín chỉ, khóa tuyển sinh sau 03/05/2021. Cần đối chiếu văn bản bổ sung và chương trình của từng khóa/ngành; không tự kết luận tình trạng cá nhân.";
export const knowledgeVersion = "2026-10-23";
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
    "pham vi khoa tuyen sinh cu nhan ky su tong tin chi chuong trinh dao tao"
  ),
  chunk(
    "withdraw",
    "Điều 10: Rút bớt học phần",
    8,
    "Rút học phần chỉ được chấp nhận trong 2 tuần đầu học kỳ chính hoặc 1 tuần đầu học kỳ phụ. Sinh viên viết đơn gửi Phòng Đào tạo, được chấp thuận, có đồng ý của cố vấn học tập và không vi phạm khoản 3 Điều 9. Chỉ bỏ lớp sau khi giảng viên nhận thông báo của Phòng Đào tạo. Ngoài hạn, tự bỏ học phải nhận điểm không đạt.",
    "rut hoc phan huy mon bo lop thoi han dang ky"
  ),
  chunk(
    "retake",
    "Điều 11: Học lại và cải thiện điểm",
    8,
    "Học phần bắt buộc bị F, F+ phải đăng ký học lại đến khi đạt D trở lên. Học phần tự chọn bị F, F+ phải học lại hoặc đổi học phần tự chọn tương đương. Sinh viên có quyền học cải thiện hoặc đổi học phần tương đương; điểm trung bình chung tích lũy tính theo điểm học phần cao nhất trong các lần học. Học lại ở học kỳ phụ yêu cầu học phần đã đăng ký ít nhất một lần trong kỳ chính, trừ trường hợp đặc biệt được cho phép.",
    "hoc lai cai thien diem f f+ diem cao nhat hoc ky phu"
  ),
  chunk(
    "course-score",
    "Điều 16: Tính điểm học phần và điểm chữ",
    13,
    "Điểm theo thang 10, làm tròn một chữ số thập phân. Học phần lý thuyết hoặc có cả lý thuyết/thực hành/môn học/thí nghiệm/thảo luận: 40% điểm quá trình + 60% điểm thi kết thúc. Học phần thực hành, thực tập: trung bình các điểm đánh giá bộ phận. Quy đổi: A 8,5-10; B+ 7,8-8,4; B 7,0-7,7; C+ 6,3-6,9; C 5,5-6,2; D+ 4,8-5,4; D 4,0-4,7; F+ 3,0-3,9; F 0-2,9. F và F+ không đạt.",
    "tinh diem hoc phan qua trinh thi cuoi ky 40 60 quy doi diem chu f+"
  ),
  chunk(
    "incomplete",
    "Điều 16: Điểm I, X, R",
    14,
    "I là chưa hoàn thiện do được phép hoãn thi, kiểm tra; cần hoàn thành theo quy định. X dùng khi Phòng KT&ĐBCL chưa nhận báo cáo kết quả từ Khoa. R dùng với học phần được công nhận kết quả/chuyển đổi và trường hợp được phép thi sớm theo quy định. Không được coi môn chờ điểm là điểm 0.",
    "diem i x r cho diem chua hoan thien mien hoc chuyen doi"
  ),
  chunk(
    "gpa",
    "Điều 19-20: GPA và trọng số tín chỉ",
    16,
    "Thang 4: A=4,0; B+=3,5; B=3,0; C+=2,5; C=2,0; D+=1,5; D=1,0; F+=0,5; F=0,0. Điểm trung bình bằng tổng (điểm hệ 4 × tín chỉ) chia tổng tín chỉ các học phần tính điểm, làm tròn hai chữ số thập phân. Dùng kết quả cao nhất trong các lần học. Xét học bổng/khen thưởng học kỳ dùng kết quả lần thứ nhất; không dùng GPA cải thiện thay thế kết quả xét học bổng. Không tính học phần ngoài yêu cầu chương trình.",
    "gpa diem trung binh tich luy tin chi trong so cong thuc hoc bong lan dau"
  ),
  chunk(
    "year",
    "Điều 21: Xếp năm đào tạo",
    16,
    "Xếp năm đào tạo theo tín chỉ tích lũy, không tính GDTC-QP: năm thứ nhất dưới 38; năm thứ hai từ 38 đến dưới 76; năm thứ ba từ 76 đến dưới 114; năm thứ tư từ 114 trở lên. Số tín chỉ đăng ký hoặc tín chỉ tính GPA không mặc nhiên bằng tín chỉ tích lũy dùng để xếp năm.",
    "nam thu may xep nam dao tao 38 76 114 tin chi tich luy"
  ),
  chunk(
    "rank",
    "Điều 21: Xếp loại học lực",
    17,
    "Theo GPA hệ 4: Xuất sắc 3,60-4,00; Giỏi 3,20-3,59; Khá 2,50-3,19; Trung bình khá 2,20-2,49; Trung bình 2,00-2,19; Yếu 1,00-1,99; Kém dưới 1,00. Kết quả kỳ phụ được tính gộp vào học kỳ chính ngay trước đó để xếp hạng.",
    "xep loai hoc luc gioi kha xuat sac trung binh kem yeu gpa"
  ),
  chunk(
    "warning",
    "Điều 22: Cảnh báo học tập và buộc thôi học",
    17,
    "Cảnh báo khi không đăng ký đủ tín chỉ tối thiểu; hoặc vi phạm hai trong ba trường hợp: (1) tín chỉ không đạt trong kỳ vượt 50% tín chỉ đăng ký hoặc F/F+ tồn đọng vượt 24 tín chỉ; (2) GPA học kỳ dưới 0,80 ở kỳ đầu, dưới 1,00 ở kỳ sau; (3) GPA tích lũy dưới 1,20 năm thứ nhất, 1,40 năm thứ hai, 1,60 năm thứ ba, 1,80 các năm tiếp theo và cuối khóa. Buộc thôi học gồm cảnh báo 2 lần liên tiếp hoặc 4 lần toàn khóa, quá thời gian tối đa và các trường hợp kỷ luật theo Điều 22. Không thể xác nhận chỉ từ GPA hiện tại.",
    "canh bao hoc tap buoc thoi hoc no mon 24 tin chi 50 phan tram"
  ),
  chunk(
    "graduation",
    "Điều 24: Điều kiện tốt nghiệp",
    18,
    "Tốt nghiệp cần tích lũy đủ học phần và khối lượng chương trình; GPA tích lũy toàn khóa từ 2,00; chứng chỉ/chứng nhận ngoại ngữ và tin học đúng quy định từng đối tượng/thời điểm; quốc phòng - an ninh và hoàn thành GDTC cho ngành không chuyên; không bị truy cứu trách nhiệm hình sự hoặc kỷ luật đình chỉ tại thời điểm xét. Một số trường hợp tốt nghiệp sớm/muộn cần đơn. GPA đủ không có nghĩa tự động đủ điều kiện tốt nghiệp; quyết định do Nhà trường.",
    "dieu kien tot nghiep du tin chi ngoai ngu tin hoc chung chi the chat quoc phong"
  ),
  chunk(
    "degree-rank",
    "Điều 25: Hạng tốt nghiệp và hạ bậc",
    19,
    "Sinh viên toàn khóa loại Xuất sắc hoặc Giỏi bị giảm một mức nếu khối lượng học phần phải học lại vượt quá 5% tổng tín chỉ quy định của chương trình, hoặc bị kỷ luật từ mức cảnh cáo trở lên trong thời gian học. Không tự đồng nhất mọi học cải thiện với học phần phải học lại; cần lịch sử học, chương trình và xác nhận trường.",
    "ha bac ha hang tot nghiep hoc lai 5% nam phan tram ky luat gioi xuat sac"
  ),
  chunk(
    "transfer",
    "Điều 23: Công nhận và chuyển đổi tín chỉ",
    18,
    "Kết quả tích lũy từ chương trình, ngành, khóa hoặc cơ sở đào tạo khác được Nhà trường xem xét công nhận/chuyển đổi theo chuẩn đầu ra, nội dung, khối lượng và cách đánh giá. Khối lượng tối đa được công nhận/chuyển đổi không vượt quá 50% khối lượng học tập tối thiểu của chương trình. Việc công nhận do Hội đồng chuyên môn xem xét.",
    "mien hoc chuyen doi cong nhan tin chi truong khac"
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
