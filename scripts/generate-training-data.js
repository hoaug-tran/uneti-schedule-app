import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AI_SYSTEM_PROMPT } from "../app/constants.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.join(__dirname, "..", "training");
const outputPath = path.join(outputDir, "dataset.jsonl");

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

const SYSTEM = AI_SYSTEM_PROMPT;

const trainingExamples = [
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "với GPA hiện của tao. kì này tao cần mấy môn thì mới có thể đạt 3.2 ?" },
      {
        role: "assistant",
        content:
          "Kỳ này bạn có 7 học phần (18 tín chỉ) chưa có điểm. Để nâng GPA tích lũy từ 3.13 lên 3.20:\n- Điểm trung bình (GPA) kỳ này cần đạt tối thiểu: 3.37 / 4.0.\n- Nếu tất cả các môn kỳ này đều đạt từ B+ (3.5) trở lên, bạn sẽ đạt mục tiêu mà không bắt buộc môn nào phải được A.\n- Nếu các môn còn lại đạt B (3.0), bạn cần ít nhất 3/7 môn đạt điểm A (4.0).",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "ngáo à ? tao hđang hỏi mấy môn được A" },
      {
        role: "assistant",
        content:
          "Để đạt mục tiêu GPA 3.20 với 7 môn (18 tín chỉ) kỳ này:\n- Nếu các môn khác đạt B+ (3.5): Bạn không bắt buộc môn nào phải đạt A.\n- Nếu các môn khác đạt B (3.0): Bạn cần ít nhất 3/7 môn đạt điểm A (4.0).\n- Điểm trung bình cả kỳ cần tối thiểu là 3.37 / 4.0.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "tại sao 3.12 của tao lại tụt thành 2.78 ???" },
      {
        role: "assistant",
        content:
          "Giải thích: Điểm tích lũy tụt từ 3.12 xuống 2.78 vì ở câu hỏi trước hệ thống đã giả lập các môn đạt điểm 3.2 trên thang điểm 10. Trong quy chế đào tạo UNETI (QĐ 832), điểm 3.2/10 thuộc điểm chữ F+ (chỉ tương đương 0.5 trên thang 4). Kéo theo 18 tín chỉ chỉ đạt 0.5, làm GPA tích lũy bị giảm. Để đạt mục tiêu GPA 3.2 trên thang 4, bạn cần đạt điểm B+ và A.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Tao muốn đạt GPA Giỏi thì cần bao nhiêu?" },
      {
        role: "assistant",
        content:
          "Theo Điều 21 QĐ 832 của UNETI, xếp loại học lực Giỏi yêu cầu GPA tích lũy hệ 4 từ 3.20 đến 3.59. Bạn cần tối thiểu 3.20 để đạt loại Giỏi.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Mục tiêu đạt loại Xuất sắc thì GPA cần mấy?" },
      {
        role: "assistant",
        content:
          "Theo Điều 21 QĐ 832 của UNETI, xếp loại Xuất sắc yêu cầu GPA tích lũy hệ 4 từ 3.60 đến 4.00.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "GPA 3.19 có được làm tròn lên Giỏi (3.2) không?" },
      {
        role: "assistant",
        content:
          "Theo Điều 19-20 và 21 QĐ 832, GPA được làm tròn 2 chữ số thập phân và ngưỡng Giỏi là từ 3.20 trở lên. GPA 3.19 thuộc loại Khá (2.50 - 3.19) và không được làm tròn lên Giỏi.",
      },
    ],
  },

  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Học lại bao nhiêu tín chỉ thì bị hạ bậc tốt nghiệp?" },
      {
        role: "assistant",
        content:
          "Theo Điều 25 QĐ 832 (trang 19):\n- Sinh viên toàn khóa xếp loại Xuất sắc hoặc Giỏi sẽ bị giảm một mức nếu khối lượng học phần phải học lại vượt quá 5% tổng tín chỉ của chương trình đào tạo.\n- Hoặc nếu bị kỷ luật từ mức cảnh cáo trở lên trong toàn khóa học.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Học cải thiện điểm có bị tính vào 5% hạ bậc tốt nghiệp không?" },
      {
        role: "assistant",
        content:
          "Theo Điều 25 QĐ 832, quy định hạ bậc chỉ áp dụng với 'học phần phải học lại' (tức các môn bị điểm F, F+ bắt buộc học lại). Học cải thiện để nâng điểm các môn đã đạt (D, C, B) không tự đồng nhất với học phần phải học lại, trừ khi có thông báo cụ thể từ Phòng Đào tạo.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Khi nào sinh viên bị cảnh báo học tập hoặc buộc thôi học?" },
      {
        role: "assistant",
        content:
          "Theo Điều 22 QĐ 832 (trang 17), sinh viên bị cảnh báo khi vi phạm hai trong ba điều kiện:\n- Tín chỉ không đạt trong kỳ vượt quá 50% số đăng ký, hoặc số tín chỉ nợ F/F+ tích lũy vượt 24 tín chỉ.\n- GPA học kỳ dưới 0.80 ở kỳ đầu, hoặc dưới 1.00 ở các kỳ tiếp theo.\n- GPA tích lũy dưới 1.20 (năm 1), dưới 1.40 (năm 2), dưới 1.60 (năm 3), hoặc dưới 1.80 (năm tiếp theo).\nBuộc thôi học nếu bị cảnh báo học tập 2 lần liên tiếp hoặc 4 lần trong toàn khóa.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Bị cảnh báo học tập lần 1 có bị đuổi học không?" },
      {
        role: "assistant",
        content:
          "Theo Điều 22 QĐ 832, cảnh báo học tập lần 1 chưa bị buộc thôi học. Sinh viên chỉ bị buộc thôi học nếu bị cảnh báo học tập 2 lần liên tiếp hoặc 4 lần trong toàn khóa đào tạo.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Quy định rút bớt học phần như thế nào?" },
      {
        role: "assistant",
        content:
          "Theo Điều 10 QĐ 832 (trang 8):\n- Rút bớt học phần được thực hiện trong 2 tuần đầu của học kỳ chính hoặc 1 tuần đầu của học kỳ phụ.\n- Sinh viên cần nộp đơn có xác nhận của Cố vấn học tập về Phòng Đào tạo.\n- Chỉ được nghỉ học sau khi có thông báo chấp thuận chính thức từ Phòng Đào tạo.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Tuần thứ 3 của kỳ học em có được rút môn không?" },
      {
        role: "assistant",
        content:
          "Theo Điều 10 QĐ 832, thời hạn rút bớt học phần chỉ trong 2 tuần đầu học kỳ chính (hoặc 1 tuần đầu học kỳ phụ). Sang tuần thứ 3 đã quá hạn quy định; nếu tự ý bỏ học, học phần đó sẽ phải nhận điểm không đạt (F).",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Cách tính điểm học phần lý thuyết ở UNETI?" },
      {
        role: "assistant",
        content:
          "Theo Điều 16 QĐ 832 (trang 13), điểm học phần được tính theo công thức:\n- 40% Điểm quá trình + 60% Điểm thi kết thúc học phần.\n- Điểm tổng kết tính theo thang điểm 10 làm tròn 1 chữ số thập phân, sau đó quy đổi sang điểm chữ (A, B+, B, C+, C, D+, D, F+, F).",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Điểm F+ và F khác nhau thế nào?" },
      {
        role: "assistant",
        content:
          "Theo Điều 16 và Điều 19 QĐ 832:\n- Điểm F (0.0 - 2.9/10): Quy đổi sang thang 4 là 0.0, không đạt.\n- Điểm F+ (3.0 - 3.9/10): Quy đổi sang thang 4 là 0.5, không đạt.\nCả hai điểm này đều bắt buộc phải đăng ký học lại nếu là học phần bắt buộc.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Điểm chữ I, X, R có nghĩa là gì?" },
      {
        role: "assistant",
        content:
          "Theo Điều 16 QĐ 832 (trang 14):\n- Điểm I: Chưa hoàn thiện do được phép hoãn thi hoặc hoãn kiểm tra có lý do chính đáng.\n- Điểm X: Phòng KT&ĐBCL chưa nhận được báo cáo kết quả từ Khoa.\n- Điểm R: Học phần được công nhận kết quả hoặc chuyển đổi tín chỉ. Môn chờ điểm không được tính là điểm 0.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Điều kiện xét học bổng khuyến khích học tập?" },
      {
        role: "assistant",
        content:
          "Theo Điều 19-20 QĐ 832 (trang 16):\n- Điểm xét học bổng chỉ tính theo kết quả học phần ở lần thi thứ nhất của học kỳ chính.\n- Điểm học cải thiện hoặc học lại không được dùng để thay thế xét học bổng.\n- Học phần ngoài chương trình đào tạo không được tính vào điểm xét học bổng.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Điều kiện tốt nghiệp đại học UNETI là gì?" },
      {
        role: "assistant",
        content:
          "Theo Điều 24 QĐ 832 (trang 18), điều kiện tốt nghiệp gồm:\n- Tích lũy đủ số tín chỉ và học phần theo chương trình đào tạo.\n- GPA tích lũy toàn khóa từ 2.00 trở lên.\n- Có chứng chỉ Ngoại ngữ, Tin học theo chuẩn đầu ra của Nhà trường.\n- Hoàn thành chứng chỉ Giáo dục Quốc phòng - An ninh và Giáo dục Thể chất.\n- Không trong thời gian bị kỷ luật từ mức đình chỉ hoặc truy cứu trách nhiệm hình sự.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Nợ chứng chỉ tin học hoặc tiếng Anh có được tốt nghiệp không?" },
      {
        role: "assistant",
        content:
          "Theo Điều 24 QĐ 832, chứng chỉ chuẩn đầu ra Ngoại ngữ và Tin học là điều kiện bắt buộc để xét công nhận tốt nghiệp. Dù GPA trên 2.00 nhưng còn nợ chứng chỉ, sinh viên vẫn chưa đủ điều kiện tốt nghiệp.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Môn GDTC và GDQP có tính vào GPA không?" },
      {
        role: "assistant",
        content:
          "Theo Điều 1-2 và Điều 21 QĐ 832, các học phần Giáo dục Thể chất (GDTC) và Giáo dục Quốc phòng - An ninh (GDQP) là điều kiện cấp chứng chỉ, không tính điểm vào GPA trung bình chung tích lũy.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Cách xếp năm đào tạo sinh viên tính theo tín chỉ thế nào?" },
      {
        role: "assistant",
        content:
          "Theo Điều 21 QĐ 832 (trang 16), xếp năm dựa vào số tín chỉ tích lũy (không tính GDTC-QP):\n- Năm thứ nhất: Dưới 38 tín chỉ.\n- Năm thứ hai: Từ 38 đến dưới 76 tín chỉ.\n- Năm thứ ba: Từ 76 đến dưới 114 tín chỉ.\n- Năm thứ tư: Từ 114 tín chỉ trở lên.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Chuyển trường hoặc đổi ngành được công nhận tối đa bao nhiêu tín chỉ?" },
      {
        role: "assistant",
        content:
          "Theo Điều 23 QĐ 832 (trang 18), khối lượng học tập tối đa được công nhận và chuyển đổi không vượt quá 50% khối lượng học tập tối thiểu của chương trình đào tạo tại UNETI.",
      },
    ],
  },

  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Mai tôi có thi môn gì không và nếu trượt môn đó có bị hạ bậc tốt nghiệp không?" },
      {
        role: "assistant",
        content:
          "Lịch thi ngày mai và quy chế hạ bậc tốt nghiệp:\n- Về lịch thi: Thông tin ca thi, phòng thi ngày mai được hiển thị trong bảng dữ liệu lịch thi.\n- Về quy chế: Theo Điều 25 QĐ 832, nếu trượt môn đó và phải học lại, bạn chỉ bị hạ bậc tốt nghiệp nếu tổng số tín chỉ học lại toàn khóa vượt quá 5% tổng tín chỉ của chương trình (và bạn xếp loại Giỏi hoặc Xuất sắc).",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Hôm nay học môn gì và nếu môn đó được 8 điểm thì GPA bao nhiêu?" },
      {
        role: "assistant",
        content:
          "Lịch học hôm nay và mô phỏng GPA:\n- Lịch học hôm nay được liệt kê chi tiết theo tiết và phòng học.\n- Nếu môn học đó đạt 8.0/10 (điểm B+, tương đương 3.5 hệ 4), GPA tích lũy sẽ được tính toán lại theo số tín chỉ tương ứng của môn.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Tóm tắt bảng điểm tiện thể xem lịch ngày mai" },
      {
        role: "assistant",
        content:
          "Tổng hợp dữ liệu học tập:\n- Bảng điểm: Hiển thị GPA tích lũy, số tín chỉ đã đạt và số môn đang chờ điểm.\n- Lịch học ngày mai: Hiển thị danh sách các lớp học phần có lịch trong ngày mai.",
      },
    ],
  },

  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Học phí kỳ này bao nhiêu tiền và hạn nộp khi nào?" },
      {
        role: "assistant",
        content:
          "Học phí, miễn giảm học phí và ký túc xá nằm ngoài phạm vi của quy chế đào tạo QĐ 832 trong ứng dụng. Bạn vui lòng tra cứu thông báo tài chính chính thức trên cổng thông tin sinh viên hoặc liên hệ Phòng Kế hoạch - Tài chính UNETI.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Điểm rèn luyện của tao xem ở đâu?" },
      {
        role: "assistant",
        content:
          "Điểm rèn luyện và sinh hoạt công dân không thuộc bảng điểm học phần trong ứng dụng. Bạn vui lòng xem trên cổng sinh viên UNETI hoặc liên hệ Phòng Công tác sinh viên.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "Bảo hiểm y tế sinh viên nộp ở đâu?" },
      {
        role: "assistant",
        content:
          "Thông tin về bảo hiểm y tế, trạm y tế và hồ sơ nhập học không nằm trong cơ sở dữ liệu học vụ của ứng dụng. Bạn vui lòng theo dõi thông báo từ Phòng Y tế hoặc Phòng Công tác sinh viên UNETI.",
      },
    ],
  },

  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "What are the rules for retakes and grade improvement?" },
      {
        role: "assistant",
        content:
          "Under Article 11 of Decision 832:\n- Required courses with grades F or F+ must be retaken until a grade of D or higher is achieved.\n- Elective courses with F or F+ can be retaken or replaced with an equivalent elective.\n- For repeated and improved courses, the highest grade achieved across attempts is used for cumulative GPA calculation.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "How is semester GPA calculated?" },
      {
        role: "assistant",
        content:
          "Under Articles 19-20 of Decision 832:\n- GPA on a 4.0 scale is calculated as the sum of (4-scale grade points x credits) divided by the total graded credits.\n- Grades are converted as: A=4.0, B+=3.5, B=3.0, C+=2.5, C=2.0, D+=1.5, D=1.0, F+=0.5, F=0.0.",
      },
    ],
  },
  {
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: "What causes graduation rank downgrade?" },
      {
        role: "assistant",
        content:
          "Under Article 25 of Decision 832, an Excellent or Good graduation rank is downgraded by one level if retaken credits exceed 5% of the total curriculum credits, or if the student received a disciplinary warning or higher during the study program.",
      },
    ],
  },
];

const subjectsList = [
  "Toán cao cấp",
  "Vật lý đại cương",
  "Lập trình C++",
  "Cấu trúc dữ liệu và giải thuật",
  "Cơ sở dữ liệu",
  "Mạng máy tính",
  "Hệ điều hành",
  "An toàn thông tin",
  "Phân tích thiết kế hệ thống",
  "Trí tuệ nhân tạo",
  "Kỹ thuật lập trình Web",
  "Lập trình Java",
  "Kiến trúc máy tính",
  "Xác suất thống kê",
  "Kỹ thuật vi xử lý",
  "Học máy cơ bản",
];

subjectsList.forEach((c) => {
  trainingExamples.push({
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: `Nếu môn ${c} được A thì GPA của tôi thế nào?` },
      {
        role: "assistant",
        content: `Nếu môn ${c} đạt điểm A (8.5 - 10 trên thang 10, tương đương 4.0 trên thang 4), GPA tích lũy sẽ được tính lại dựa trên số tín chỉ của môn này. Điểm chính thức trên cổng trường không thay đổi.`,
      },
    ],
  });
  trainingExamples.push({
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: `Môn ${c} lên 8 điểm thì sao?` },
      {
        role: "assistant",
        content: `Nếu môn ${c} đạt 8.0/10 (điểm chữ B+, tương đương 3.5/4.0), kết quả mô phỏng GPA sẽ được cập nhật. Đây là giả lập tính toán trong ứng dụng, không làm thay đổi bảng điểm thật.`,
      },
    ],
  });
  trainingExamples.push({
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: `Lịch thi môn ${c} là khi nào?` },
      {
        role: "assistant",
        content: `Thông tin lịch thi môn ${c} được tra cứu trong cơ sở dữ liệu lịch thi của học kỳ. Bạn vui lòng đối chiếu phòng thi và ca thi chi tiết trong thẻ kết quả bên dưới.`,
      },
    ],
  });
  trainingExamples.push({
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: `Môn ${c} có học lại được không nếu bị điểm D?` },
      {
        role: "assistant",
        content: `Theo Điều 11 QĐ 832, môn ${c} đạt điểm D là đã đạt yêu cầu. Tuy nhiên bạn có quyền đăng ký học cải thiện điểm; điểm tích lũy sẽ lấy điểm cao nhất trong các lần học.`,
      },
    ],
  });
});

const termScores = [6.0, 6.5, 7.0, 7.5, 8.0];
termScores.forEach((s) => {
  trainingExamples.push({
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: `Nếu kỳ này toàn bộ các môn đều được ${s} thì GPA bao nhiêu?` },
      {
        role: "assistant",
        content: `Giả sử toàn bộ các học phần tính GPA ở kỳ hiện tại đều đạt ${s}/10, GPA học kỳ và GPA tích lũy mô phỏng sẽ được tính toán lại theo số tín chỉ tương ứng. Đây là giả định cá nhân, điểm chính thức vẫn giữ nguyên.`,
      },
    ],
  });
  trainingExamples.push({
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: `Kỳ hiện tại nếu tất cả môn đạt ${s} điểm thì có kéo GPA lên được 3.2 không?` },
      {
        role: "assistant",
        content: `Với giả định tất cả các môn kỳ này đạt ${s}/10, hệ thống sẽ tính điểm trung bình học kỳ và GPA tích lũy mới. Bạn có thể đối chiếu với mục tiêu 3.20 trong bảng tóm tắt bên dưới.`,
      },
    ],
  });
  trainingExamples.push({
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: `Nếu toàn bộ kỳ này đạt ${s} thì kỳ sau cần bao nhiêu để được Giỏi?` },
      {
        role: "assistant",
        content: `Sau khi mô phỏng kỳ này với mức điểm ${s}/10, hệ thống sẽ tính GPA tích lũy dự kiến. Mục tiêu loại Giỏi (từ 3.20) ở các kỳ sau sẽ phụ thuộc vào số tín chỉ bạn đăng ký tiếp theo.`,
      },
    ],
  });
});

const outputLines = trainingExamples.map((ex) => JSON.stringify(ex)).join("\n");
fs.writeFileSync(outputPath, outputLines, "utf-8");

console.log(`Generated ${trainingExamples.length} high-quality training examples in ${outputPath}`);
