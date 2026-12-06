# Kiến trúc Trợ lý học tập AI

Tài liệu này mô tả cách Trợ lý học tập xử lý một câu hỏi, các công cụ nó được phép gọi và những lớp bảo vệ dữ liệu của sinh viên. Dành cho người muốn đọc, sửa hoặc mở rộng phần AI.

## Mục lục

1. [Luồng xử lý](#1-luồng-xử-lý)
2. [Thành phần chính](#2-thành-phần-chính)
3. [Bộ công cụ chỉ đọc](#3-bộ-công-cụ-chỉ-đọc)
4. [Dữ liệu gửi cho AI](#4-dữ-liệu-gửi-cho-ai)
5. [Ràng buộc bảo mật](#5-ràng-buộc-bảo-mật)
6. [File liên quan](#6-file-liên-quan)

## 1. Luồng xử lý

```mermaid
flowchart TD
    Q[Câu hỏi người dùng] --> G[Kiểm tra đầu vào và quyền chia sẻ]
    G -->|shareData tắt| R[Chỉ tra quy chế cục bộ]
    G -->|hợp lệ| S[Phân loại phạm vi]
    S -->|ngoài học vụ| B[Chặn, không đọc dữ liệu]
    S -->|chào hỏi| H[Trả lời ngắn]
    S -->|học vụ| P[Lập kế hoạch công cụ]
    P --> T[Chạy công cụ chỉ đọc]
    T --> Y[Tổng hợp câu trả lời]
    Y --> V{Kiểm tra số liệu}
    V -->|khớp| O[Hiển thị]
    V -->|lệch| C[Tự sửa 1 lượt]
    C -->|vẫn lệch| F[Dùng kết quả công cụ làm câu trả lời]
    C -->|khớp| O
```

1. **Kiểm tra đầu vào:** `validateAiQuestion` chặn câu rỗng, quá dài, có mật khẩu hoặc API key. Khi công tắc chia sẻ tắt, AI không đọc dữ liệu cá nhân.
2. **Phân loại phạm vi:** model trả về JSON `study`, `greeting` hoặc `out_of_scope`. Yêu cầu ngoài học vụ (viết code, giải bài tập, thời tiết, ép bỏ quy tắc) bị chặn trước khi chạm vào dữ liệu.
3. **Lập kế hoạch và gọi công cụ:** model chọn công cụ cần dùng, tối đa 3 bước. Ưu tiên `tool_calls` gốc của OpenAI/Ollama, nếu endpoint không hỗ trợ thì chuyển sang JSON có cấu trúc.
4. **Tổng hợp và kiểm tra:** câu trả lời được đối chiếu với kết quả công cụ. Số nào không có trong dữ liệu sẽ bị chặn, lệch thì tự sửa một lần, vẫn lệch thì dùng kết quả công cụ.

## 2. Thành phần chính

| Thành phần | File | Việc làm |
| --- | --- | --- |
| Agent | `main/aiAgent.js` | Phân loại phạm vi, lập kế hoạch, vòng lặp công cụ, tự sửa |
| Điều phối | `main/aiAssistant.js` | Kiểm tra câu hỏi, làm sạch đầu ra, gọi agent |
| Công cụ | `main/aiTools.js` | 10 công cụ chỉ đọc, loại bỏ thông tin định danh |
| Kết nối model | `main/aiClient.js` | OpenAI-compatible và Ollama, `ping`, `health`, `chatTurn`, `embed` |
| Gateway | `scripts/ai-gateway.js` | Lọc tool, chặn role `system` từ client, giới hạn hàng đợi và tốc độ |
| Kiến thức quy chế | `main/aiKnowledge.js`, `app/knowledge/uneti.js` | Tra cứu quy chế QĐ 832 kèm nguồn và số trang |
| Kiểm tra số liệu | `main/aiVerifier.js` | Đối chiếu số trong câu trả lời với dữ liệu gốc |
| Lịch sử chat | `main/aiChatStore.js`, `main/aiMemory.js` | Lưu theo tài khoản, mã hóa, cô lập phiên |
| Giao diện | `app/aiChat.js` | Khung chat, lịch sử, cài đặt, hiển thị Markdown bằng DOM thuần |

### Tra cứu quy chế

Kết hợp ba cách xếp hạng rồi gộp bằng Reciprocal Rank Fusion: BM25F (tiêu đề > từ khóa > nội dung), cosine trên n-gram con của từ, và embedding (tùy chọn qua Ollama `/api/embed`). Không cộng điểm thủ công theo từ khóa. Mỗi đoạn kiến thức có nguồn, số trang và phạm vi áp dụng.

### Tương thích nhiều nhà cung cấp

Cùng một vòng lặp chạy được với server mặc định, OpenAI, Gemini, Groq, 9router và Ollama. Client tự thử `tools`, `response_format` và `temperature`, nếu endpoint từ chối thì hạ cấp rồi nhớ lại cho lần sau.

## 3. Bộ công cụ chỉ đọc

Chỉ 10 công cụ này nằm trong `AI_ALLOWED_TOOLS`, ở cả client, agent lẫn gateway. Công cụ lạ (`exec`, `shell`...) bị từ chối.

| Công cụ | Dùng để |
| --- | --- |
| `get_schedule` | Đọc lịch học, lịch thi theo ngày tương đối hoặc khoảng ngày. Báo rõ khi chưa có dữ liệu tuần đó thay vì kết luận được nghỉ |
| `search_exams` | Tìm lịch thi trên các tuần đã lưu |
| `get_academic_summary` | GPA, xếp loại, tín chỉ tích lũy, tín chỉ nợ, tín chỉ học lại, điểm rèn luyện, thông tin ngành và khóa |
| `find_courses` | Tìm môn theo tên, mã, học kỳ hoặc trạng thái |
| `get_failed_or_pending_courses` | Môn chưa đạt và môn chờ điểm |
| `simulate_gpa` | Mô phỏng GPA cho một môn, nhiều môn cùng lúc hoặc cả kỳ, nhận điểm hệ 10 và điểm chữ |
| `plan_gpa` | Điểm cần đạt để lên mục tiêu GPA, cho kỳ hiện tại và phương án cải thiện môn cũ |
| `get_curriculum_progress` | Đối chiếu với chương trình khung đúng ngành, chuyên ngành. Tách tín chỉ tính GPA và không tính GPA (GDTC, GDQP) |
| `get_learning_trend` | Diễn biến GPA và điểm rèn luyện qua các kỳ |
| `search_regulations` | Tra quy chế QĐ 832 và tài liệu Phòng Đào tạo |

## 4. Dữ liệu gửi cho AI

`extractSafeStudentProfile` chỉ giữ 8 trường học vụ ngay khi nhận dữ liệu từ cổng: khóa, khoa, ngành, chuyên ngành, bậc đào tạo, loại hình đào tạo, cơ sở, trạng thái học tập. Họ tên, mã sinh viên, CCCD, số điện thoại, email, địa chỉ, số tài khoản bị loại bỏ ngay từ đầu, không đi tiếp vào bất kỳ tầng nào.

Khối `<student_snapshot>` đưa vào ngữ cảnh chỉ gồm GPA, tín chỉ, môn chờ điểm và thông tin ngành/khóa ở trên, và chỉ được tạo sau khi đã xác nhận câu hỏi thuộc phạm vi học vụ.

Các khái niệm tín chỉ được tách riêng để AI không nhầm: `registeredCredits` (đã đăng ký), `accumulatedCredits` (đã tích lũy), tổng tín chỉ tính GPA của chương trình và tổng tín chỉ toàn chương trình (có GDTC, GDQP).

## 5. Ràng buộc bảo mật

| Tầng | Cơ chế |
| --- | --- |
| IPC | `isTrustedSender` xác thực đúng main frame và file entry, `validateIpc` kiểm tra kiểu dữ liệu, chặn prototype pollution |
| API cổng UNETI | Chỉ endpoint HTTPS nằm trong danh sách trắng, `redirect: "error"`, không ghi log query hay nội dung phản hồi thô |
| Quyền chia sẻ | Công tắc `shareData` kiểm soát việc đọc lịch và điểm, tắt là chặn hoàn toàn |
| Lưu trữ | API key và lịch sử chat mã hóa bằng `safeStorage`, cookie dùng Windows Credential Manager |
| Hiển thị | Markdown dựng bằng `createElement`/`createTextNode`, không dùng `innerHTML`, HTML trong câu trả lời chỉ hiện dạng chữ |
| Đầu ra | Che chuỗi giống token/API key, xóa thẻ `<think>`, chuẩn hóa `≥`, `≤` |
| Tài nguyên | `num_ctx: 8192`, `OUTPUT_TOKENS: 512`, `AGENT_MAX_STEPS: 3`, hàng đợi và giới hạn tốc độ ở gateway |

## 6. File liên quan

- Kiểm thử: `test/ai*.test.js`, `scripts/ai-ui-smoke.cjs` (Electron), `scripts/ai-smoke.js`
- Cấu hình giới hạn và prompt: `app/constants.js`
- Chuỗi giao diện song ngữ: `app/utils/i18n.js`
