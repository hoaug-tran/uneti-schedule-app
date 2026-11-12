# UNETI AI Study Assistant V2 — Architecture Documentation

## 1. Tổng quan Kiến trúc

AI Study Assistant V2 nâng cấp luồng xử lý truy vấn học vụ từ hệ thống regex đơn luồng sang kiến trúc **Multi-Intent Orchestrator** kết hợp **Typed Tool Registry** và **Deterministic Fact Verification**.

```
[User Message]
      │
      ▼
[validateAiQuestion] ──(credentials / XSS / length check)
      │
      ▼
[quickRoute / Fast-Path] ──(Đơn ý, độ chắc chắn cao)──► [Direct Service / RAG] ──► [Format Facts]
      │ (null nếu phức tạp/đa ý)                                                          │
      ▼                                                                                   │
[aiPlanner (detectMultiIntent)]                                                           │
      │                                                                                   │
      ▼                                                                                   │
[Tool Execution Loop (aiTools)] ◄───► [Isolation Check (owner + generation)]             │
      │                                                                                   │
      ▼                                                                                   │
[Synthesized Facts & Sources] ────────────────────────────────────────────────────────────┘
      │
      ▼
[LLM Inference (Ollama / OpenAI Compatible)] ──(Streaming Delta)
      │
      ▼
[aiVerifier (verifyAcademicNumbers)] ──(Typed Verification: GPA, Credits, Dates)
      │
      ├─► OK ────────► Render UI to Student
      └─► Mismatch ──► Fallback to Authoritative Facts only
```

---

## 2. Các Thành phần Cốt lõi

### 2.1. Tool Registry (`main/aiTools.js`)
Registry cung cấp 10 công cụ **Read-Only** độc lập, truy cập dữ liệu đã phân tích qua cache và internal services:
1. `get_schedule({ from, to, type, courseQuery })`: Tra cứu thời khóa biểu theo khoảng ngày hoặc tên học phần.
2. `search_exams({ courseQuery, semester })`: Tìm kiếm lịch thi toàn khóa/học kỳ, không bị ràng buộc bởi ngày của tuần hiện tại.
3. `get_academic_summary()`: Trích xuất tổng quan kết quả học tập (GPA hệ 4, hệ 10, tín chỉ tích lũy, tín chỉ nợ, số môn chờ).
4. `find_courses({ query, semester, status })`: Tìm kiếm môn học theo tên, mã hoặc trạng thái (`passed`, `failed`, `pending`).
5. `get_failed_or_pending_courses()`: Danh sách các môn học chưa đạt (F, F+) hoặc đang chờ điểm thi/điểm tổng kết.
6. `simulate_gpa({ courseQuery, score, targetLetter })`: Mô phỏng GPA giả định khi một môn đạt mức điểm mới (`isHypothetical: true`).
7. `plan_gpa({ target })`: Lập kế hoạch cải thiện điểm số để đạt ngưỡng xếp loại mục tiêu (Xuất sắc 3.6, Giỏi 3.2, Khá 2.5).
8. `get_curriculum_progress()`: So sánh số tín chỉ tích lũy với chương trình khung đào tạo (Curriculum) theo ngành và khóa.
9. `get_learning_trend()`: Phân tích xu hướng GPA qua các học kỳ đã hoàn thành.
10. `search_regulations({ query, cohort, program })`: RAG tra cứu điều khoản Quy chế đào tạo QĐ 832/QĐ-ĐHKTKTCN.

### 2.2. Multi-Intent Planner (`main/aiPlanner.js`)
- Nhận diện các câu hỏi ghép nhiều ý định qua liên từ (`và`, `đồng thời`, `tiện thể`, `kèm theo`, `and`) hoặc dấu hỏi chấm phân tách.
- Lập kế hoạch thực thi song song các tools độc lập (ví dụ: `search_exams` + `search_regulations`), thu thập facts và sources từ mọi domain liên quan trước khi tổng hợp vào ngữ cảnh model.

### 2.3. Typed Fact Verifier (`main/aiVerifier.js`)
Thay thế phương pháp regex kiểm tra số nguyên thủy (vốn loại bỏ cả câu trả lời chỉ vì chứa số thứ tự `1.`, `2.` hoặc giờ học `07:00`):
- Cho phép số thứ tự danh sách, giờ học, mã phòng học, số điều quy chế (`Điều 25`, `5%`).
- Phân tích cú pháp các số dạng thập phân gắn liền với từ khóa `GPA` hoặc `điểm`: nếu giá trị xuất hiện trong câu trả lời model không có trong danh sách `facts` đã xác thực, verifier sẽ đánh dấu vi phạm và kích hoạt fallback hiển thị facts gốc.

### 2.4. Isolated Session Memory (`main/aiMemory.js`)
- Quản lý lịch sử hội thoại trượt (sliding window 8 turns) phân lập tuyệt đối theo `owner + generation`.
- Entity tracker tự động theo dõi môn học đang bàn luận (`activeCourse`), học kỳ gần nhất (`activeSemester`), và ngày đang xét (`activeDate`) để giải quyết hiện tượng tỉnh lược ngữ nghĩa (anaphora: "còn 8 thì sao?", "môn đó thì thế nào?").
- Xóa sạch dữ liệu tức thì khi tài khoản đăng xuất hoặc đổi generation (`clearAllExcept`).

### 2.5. Curriculum Persistence (`app/fetcher/getAcademicResults.js`)
- Phân tích và lưu trữ chuẩn hóa `parsed.curriculum` từ API trường: mã môn, tên môn, số tín chỉ, cờ tính điểm TBC (`isGpa`), ngành học và khóa học.
- Đảm bảo dữ liệu chương trình khung được bảo toàn cho việc đối soát tiến độ đào tạo mà không ảnh hưởng cấu trúc cache `subjects` cũ.

---

## 3. Quản lý Luồng Dữ liệu và Bảo mật

| Tầng | Cơ chế bảo vệ |
|---|---|
| **IPC Boundary** | `isTrustedSender` xác thực frame chính của `index.html`. `validateIpc` kiểm tra kiểu và schema tham số. |
| **Data Minimization** | Khử định danh PII: Loại bỏ hoàn toàn MSSV, họ tên, cookies, bearer tokens trước khi đưa vào facts context. |
| **User Consent** | Opt-in toggle trong AI Settings lưu tại `localStorage`. Khi tắt, không bao giờ nạp bảng điểm cá nhân (`shareData: false`). |
| **Inference Transport** | Sử dụng session memory riêng của Electron, không chia sẻ cookies hay tự động redirect. AbortSignal hủy stream tức thời. |
| **Prompt Injection Protection** | System prompt đặt ranh giới: context từ người dùng và dữ liệu học vụ là untrusted data; cấm thực thi shell/lệnh hệ thống. |

