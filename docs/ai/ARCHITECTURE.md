# Kiến trúc Trợ lý học tập AI

## 1. Luồng xử lý

Trợ lý học tập chạy theo pipeline 4 bước, tách biệt rõ tầng kiểm soát phạm vi, tầng gọi công cụ đọc dữ liệu học vụ và tầng đối chiếu số liệu:

```
[Câu hỏi người dùng]
      |
      v
[1. Cổng kiểm tra đầu vào & quyền chia sẻ]
      |-- validateAiQuestion: chặn chuỗi rỗng/quá dài, chặn mật khẩu & API key
      |-- shareData = false: không đọc dữ liệu cá nhân, chỉ tra quy chế cục bộ
      |
      v
[2. Phân loại phạm vi & Lập kế hoạch công cụ (main/aiAgent.js)]
      |-- out_of_scope (code, bài tập, thời tiết, ngoài học vụ) -> chặn ngay (0 lần đọc dữ liệu)
      |-- greeting                                              -> trả lời ngắn (0 lần đọc dữ liệu)
      |-- call_tools -> hỗ trợ Native Tool Calling và Structured JSON fallback
      |
      v
[3. 10 công cụ chỉ đọc được allowlist (main/aiTools.js)]
      |-- Lịch: get_schedule, search_exams
      |-- Điểm & tiến độ: get_academic_summary, find_courses, get_failed_or_pending_courses,
      |                   get_curriculum_progress, get_learning_trend
      |-- Tính toán GPA: simulate_gpa (đơn môn, nhiều môn, toàn kỳ), plan_gpa
      |-- Quy chế: search_regulations (Hybrid RAG: BM25F + Cosine + Embedding RRF)
      |
      v
[4. Tổng hợp phản hồi, kiểm tra số liệu & làm sạch hiển thị]
      |-- Gắn <student_snapshot> (chỉ chứa thông tin học vụ không định danh PII)
      |-- verifyAcademicNumbers (main/aiVerifier.js): kiểm tra GPA/điểm so với dữ kiện gốc
      |-- Tự sửa 1 lượt nếu phát hiện sai số hoặc lẫn ngôn ngữ; fallback an toàn nếu vẫn lệch
      |-- cleanAiText & renderFormattedAnswer: lọc ký tự thừa, chuẩn hóa ≥/≤, render DOM thuần
```

---

## 2. Thành phần chính

### 2.1. Agent & Điều phối (`main/aiAgent.js`, `main/aiAssistant.js`)
- Dùng Structured JSON (`AI_SCOPE_SCHEMA`, `AI_AGENT_PLAN_SCHEMA`) để phân loại phạm vi và chọn công cụ thay cho regex routing.
- Các yêu cầu ngoài học vụ (viết code, giải bài tập, thời tiết, prompt injection) bị chặn trước khi đọc cache học vụ.
- Tương thích nhiều nhà cung cấp (OpenAI-compatible và Ollama): ưu tiên native `tools` / `tool_calls`, tự động chuyển sang chế độ JSON tool-calling nếu endpoint không hỗ trợ native tools.

### 2.2. Bộ 10 công cụ chỉ đọc (`main/aiTools.js`)
Tất cả công cụ đều chỉ đọc, nằm trong danh sách trắng `AI_ALLOWED_TOOLS` và không trả về thông tin định danh cá nhân (họ tên, mã sinh viên, cookie, token):
1. `get_schedule`: đọc lịch học/thi theo ngày tương đối (`today`, `tomorrow`, `this_week`, `next_week`...) hoặc khoảng ngày `from`/`to`; báo rõ khi chưa có cache tuần thay vì suy đoán được nghỉ.
2. `search_exams`: tìm lịch thi trên toàn bộ các tuần đã lưu.
3. `get_academic_summary`: tổng quan GPA chính thức/nội bộ, xếp loại, tín chỉ tích lũy, tín chỉ nợ, tín chỉ học lại, điểm rèn luyện mới nhất và thông tin ngành/khóa.
4. `find_courses`: tìm học phần theo tên, mã, học kỳ hoặc trạng thái (`passed`, `failed`, `pending`, `excluded`).
5. `get_failed_or_pending_courses`: liệt kê môn chưa đạt (`F`/`F+`) và môn đang chờ điểm.
6. `simulate_gpa`: mô phỏng GPA hệ 4 cho 1 môn, nhiều môn cùng lúc (`courses[]`) hoặc toàn học kỳ hiện tại; nhận cả điểm hệ 10 và điểm chữ (`A`, `B+`, ...).
7. `plan_gpa`: tính phương án đạt mục tiêu GPA hệ 4 cho kỳ hiện tại (GPA kỳ tối thiểu, số môn A cần đạt) và phương án cải thiện môn cũ.
8. `get_curriculum_progress`: đối chiếu tín chỉ đã tích lũy và môn còn thiếu với chương trình khung của đúng ngành/chuyên ngành sinh viên, tách rõ tín chỉ tính GPA và tín chỉ không tính GPA (GDTC/GDQP).
9. `get_learning_trend`: trả về diễn biến GPA và điểm rèn luyện qua các học kỳ.
10. `search_regulations`: tra cứu quy chế QĐ 832 và tài liệu Phòng Đào tạo theo thuật toán kết hợp BM25F, subword cosine và dense embedding (RRF).

### 2.3. Client, Gateway & Lịch sử chat (`main/aiClient.js`, `scripts/ai-gateway.js`, `main/aiChatStore.js`)
- `main/aiClient.js`: dùng session cách ly (không chia sẻ cookie đăng nhập cổng trường), hỗ trợ `ping`, `health` (đo độ trễ ms), `chatTurn` và `embed`. Server mặc định chạy tại `https://ai.trkhoang.com/v1` với model `qwen3:8b`.
- `scripts/ai-gateway.js`: gateway chạy cạnh Ollama loopback (`127.0.0.1:11434`), kiểm tra danh sách trắng `AI_ALLOWED_TOOLS`, chặn role `system` chèn từ client, giới hạn hàng đợi/tốc độ gọi và che dữ liệu nhạy cảm trên stream SSE.
- `main/aiChatStore.js` & `main/aiMemory.js`: lưu lịch sử đoạn chat cục bộ theo từng tài khoản, mã hóa bằng Electron `safeStorage` khi khả dụng, cô lập theo `owner` và tự xóa khi đăng xuất hoặc đổi tài khoản.

### 2.4. Hiển thị an toàn (`app/aiChat.js`, `main/aiVerifier.js`)
- `renderFormattedAnswer` tạo phần tử DOM trực tiếp (`document.createElement`, `document.createTextNode`) cho in đậm, code inline và danh sách, không dùng `innerHTML`.
- Chuẩn hóa `>=`/`<=` thành `≥`/`≤` ở cả tầng xử lý đầu ra lẫn tầng hiển thị.
- `verifyAcademicNumbers` đối chiếu số liệu trong câu trả lời với dữ kiện công cụ, cho phép các phép hiệu/tổng hợp lệ từ dữ kiện và ngưỡng xếp loại chuẩn, đồng thời chặn số liệu không có cơ sở.

---

## 3. Ràng buộc bảo mật

| Tầng | Cơ chế |
|---|---|
| **IPC** | `isTrustedSender` xác thực đúng `mainFrame` và file entry cục bộ; `validateIpc` kiểm tra kiểu dữ liệu và chặn prototype pollution. |
| **API cổng UNETI** | `supportApi.js` chỉ cho phép các endpoint HTTPS nằm trong danh sách trắng, `redirect: "error"`, không ghi log query hay nội dung phản hồi thô. |
| **Dữ liệu sinh viên** | `extractSafeStudentProfile` chỉ giữ 8 trường học vụ (khóa, khoa, ngành, chuyên ngành, bậc, loại hình, cơ sở, trạng thái học tập), loại bỏ toàn bộ PII ngay khi nhận dữ liệu. |
| **Lưu trữ cục bộ** | API key và lịch sử chat mã hóa bằng `safeStorage`; cookie dùng Windows Credential Manager / `safeStorage`. |
| **Quyền chia sẻ** | Công tắc `shareData` kiểm soát việc đọc lịch/điểm; tắt đi sẽ chặn mọi truy vấn vào dữ liệu cá nhân. |
