# Kiến trúc Trợ lý học tập AI

Tài liệu này mô tả cách Trợ lý học tập xử lý một câu hỏi, các công cụ nó được phép gọi và những lớp bảo vệ dữ liệu của sinh viên. Dành cho người muốn đọc, sửa hoặc mở rộng phần AI. Các phần còn lại của ứng dụng nằm trong [Kiến trúc ứng dụng](../ARCHITECTURE.md).

## Mục lục

1. [Luồng xử lý](#1-luồng-xử-lý)
2. [Thành phần chính](#2-thành-phần-chính)
3. [Bộ công cụ chỉ đọc](#3-bộ-công-cụ-chỉ-đọc)
4. [Dữ liệu gửi cho AI](#4-dữ-liệu-gửi-cho-ai)
5. [Ràng buộc bảo mật](#5-ràng-buộc-bảo-mật)
6. [Chạy gateway riêng](#6-chạy-gateway-riêng)
7. [File liên quan](#7-file-liên-quan)

## 1. Luồng xử lý

```mermaid
flowchart TD
    Q[Câu hỏi người dùng] --> G[Kiểm tra đầu vào và quyền chia sẻ]
    G -->|shareData tắt| R[Chỉ tra quy chế cục bộ]
    G -->|hợp lệ| N{Câu hỏi rõ dữ liệu cần lấy?}
    N -->|có| D[Chạy công cụ, app tự viết câu trả lời]
    D --> O
    N -->|không| P[Phân loại và chọn công cụ]
    P -->|ngoài học vụ| B[Chặn, không đọc dữ liệu]
    P -->|chào hỏi| H[Trả lời ngắn]
    P -->|chưa rõ ý| L[Hỏi lại]
    P -->|hỏi quy chế nhưng không chọn công cụ| K[Tự tra quy chế]
    K --> Y
    P --> T[Chạy công cụ chỉ đọc]
    T --> Y[Tổng hợp câu trả lời]
    Y --> V{Kiểm tra số liệu}
    V -->|khớp| O[Hiển thị]
    V -->|lệch| C[Tự sửa 1 lượt]
    C -->|vẫn lệch| F[Dùng kết quả công cụ làm câu trả lời]
    C -->|khớp| O
```

1. **Kiểm tra đầu vào:** `Question::new` chặn câu rỗng, quá dài, có mật khẩu hoặc API key. Khi công tắc chia sẻ tắt, AI không đọc dữ liệu cá nhân. Yêu cầu bỏ qua quy tắc hoặc in system prompt bị từ chối bằng code, không gửi đến model.
2. **Trả lời trực tiếp:** `router::route` nhận các câu hỏi thông dụng về lịch, điểm, điểm danh, giảng viên, tín chỉ, mô phỏng và kế hoạch GPA. Những câu này được chạy công cụ và trả lời bằng code, không gọi model. Câu hỏi quy định thường gặp được trả lời bằng câu viết sẵn từ văn bản trong `regulation-answers.json`, kèm đúng nguồn. Quy định khác, câu hỏi về người khác, câu nối tiếp hoặc môn không có trong bảng điểm được chuyển sang bước sau. Câu hỏi tiếng Anh vẫn được chọn công cụ bằng code nhưng do model viết câu trả lời.
3. **Phân loại và chọn công cụ:** một lượt gọi model trả về JSON gồm hành động và danh sách công cụ. Yêu cầu ngoài học vụ (viết code, giải bài tập, thời tiết) bị chặn trước khi chạm vào dữ liệu.
4. **Chạy công cụ:** nếu model không trả kế hoạch, agent chuyển sang `tool_calls` gốc, tối đa 3 bước. Câu hỏi khớp rõ với quy chế luôn được tra `search_regulations`, kể cả khi model không chọn công cụ hoặc chọn nhầm công cụ tổng quan. Ngày trong câu hỏi, điểm quá trình và điểm thi được đọc bằng code, ưu tiên hơn tham số model đưa ra. Các câu cần dữ liệu cụ thể (mục tiêu GPA, điểm danh, tên môn có trong bảng điểm) được bổ sung công cụ còn thiếu bằng code.
5. **Tổng hợp và kiểm tra:** kết quả công cụ được đổi thành các câu ngắn trong `<computed_facts>`, model chỉ viết lại từ đó. Câu trả lời được đối chiếu với kết quả công cụ, số tiền, tên giảng viên và phòng ban cũng phải có trong dữ liệu, thứ phải khớp với ngày. Ngôn ngữ trả lời theo ngôn ngữ của câu hỏi. Câu hỏi về quy định mà kho tài liệu không có thì trả lời thẳng là chưa có thông tin, không gọi model. Số nào không có trong dữ liệu sẽ bị chặn, lệch thì tự sửa một lần, vẫn lệch thì dùng kết quả công cụ.

## 2. Thành phần chính

Trợ lý chạy trong tiến trình Rust của ứng dụng. Đường dẫn không ghi thư mục gốc được tính từ `src/ai/`.

| Thành phần | File | Việc làm |
| --- | --- | --- |
| Agent | `agent/` | Phân loại, chọn công cụ, vòng lặp công cụ, tự sửa |
| Trả lời trực tiếp | `router/`, `answers/` | Nhận câu hỏi rõ ràng, gọi công cụ và viết câu trả lời từ kết quả |
| Câu trả lời quy định | `rules.rs`, `resources/ai/regulation-answers.json` | Câu trả lời viết sẵn cho quy định thường gặp. Khi sửa `knowledge.json` cần sửa cả file này |
| Điều phối | `assistant/` | Kiểm tra câu hỏi, giữ ngữ cảnh hội thoại, gọi agent |
| Công cụ | `tools/` | 11 công cụ chỉ đọc, loại bỏ thông tin định danh |
| Lịch | `tools/schedule/`, `dates.rs` | Đổi thứ, ngày, tuần, tháng trong câu hỏi thành ngày cụ thể; lọc và đếm buổi học, buổi thi |
| Môn học | `courses/` | Khớp tên môn, tên viết tắt, mã môn và học kỳ |
| Đối chiếu quy chế | `tools/checks.rs`, `knowledge/checks.rs` | Mốc hạ bậc tốt nghiệp, cảnh báo học tập, học bổng, kế hoạch tốt nghiệp |
| Kết nối model | `client/` | Giao thức OpenAI và Ollama, kiểm tra kết nối, đọc câu trả lời theo luồng |
| Kiến thức quy chế | `knowledge/`, `resources/ai/knowledge.json` | Tra cứu QĐ 832, các quyết định về rèn luyện, học bổng, miễn giảm, kỷ luật, hướng dẫn thủ tục và chương trình 2026 kèm nguồn, số trang nếu có |
| Kiểm tra số liệu | `verifier.rs` | Đối chiếu số trong câu trả lời với dữ liệu gốc |
| Lịch sử chat | `assistant/chats.rs`, `assistant/conversation.rs` | Lưu theo tài khoản, mã hóa, cô lập phiên |
| Gateway | `scripts/ai-gateway.js` | Lọc tool, chặn role `system` từ client, giới hạn hàng đợi và tốc độ |
| Giao diện | `src/ui/chat/` | Khung chat, lịch sử, cài đặt, hiển thị Markdown |

Prompt, mô tả công cụ và kho kiến thức nằm trong `resources/ai/`, được đóng vào file chạy khi build.

### Tra cứu quy chế

Kết hợp hai cách xếp hạng rồi gộp bằng Reciprocal Rank Fusion: BM25F (tiêu đề > từ khóa > nội dung) và cosine trên n-gram con của từ. Việc tra cứu chạy hoàn toàn trên máy, không cộng điểm thủ công theo từ khóa. Mỗi đoạn kiến thức có nguồn, phạm vi áp dụng và số trang nếu tài liệu có.

Các ngưỡng dễ đọc nhầm (chuyên cần, xếp loại rèn luyện, GPA tối thiểu, loại học bổng) được so sánh bằng code rồi đưa kết luận cho model.

### Tương thích nhiều nhà cung cấp

Cùng một vòng lặp chạy được với server mặc định, OpenAI, Gemini, Groq, 9router và Ollama. Client tự thử `tools`, `response_format` và `temperature`, nếu endpoint từ chối thì hạ cấp rồi nhớ lại cho lần sau.

## 3. Bộ công cụ chỉ đọc

Ứng dụng chỉ chạy 11 công cụ khai báo trong `resources/ai/tools.json`. Gateway giữ danh sách riêng là `AI_ALLOWED_TOOLS` trong `app/constants.js`; khi thêm công cụ cần sửa cả hai. Công cụ lạ (`exec`, `shell`...) bị từ chối.

| Công cụ | Dùng để |
| --- | --- |
| `get_schedule` | Đọc lịch học, lịch thi theo ngày tương đối hoặc khoảng ngày. Tuần nằm giữa các tuần đã đồng bộ mà không có buổi nào là tuần trống; ngoài khoảng đó thì báo chưa có lịch |
| `search_exams` | Tìm lịch thi trên các tuần đã lưu, buổi sắp thi xếp trước |
| `get_academic_summary` | GPA, xếp loại, tín chỉ tích lũy, tín chỉ nợ, tín chỉ học lại, điểm rèn luyện, thông tin ngành và khóa; đối chiếu mốc hạ bậc, cảnh báo và học bổng |
| `find_courses` | Tìm môn theo tên, mã, học kỳ, trạng thái, điểm chữ hoặc khoảng điểm; sắp xếp và thống kê |
| `get_failed_or_pending_courses` | Môn chưa đạt, môn chờ điểm và môn đã học lại |
| `simulate_gpa` | Mô phỏng GPA cho một môn, nhiều môn cùng lúc hoặc cả kỳ, nhận điểm hệ 10 và điểm chữ; tính điểm thi cần đạt và GPA khi học thêm tín chỉ |
| `plan_gpa` | Điểm cần đạt để lên mục tiêu GPA, cho kỳ hiện tại, đến khi tốt nghiệp và phương án cải thiện môn cũ |
| `get_curriculum_progress` | Đối chiếu với chương trình khung đúng ngành, chuyên ngành. Tách tín chỉ tính GPA và không tính GPA (GDTC, GDQP) |
| `get_learning_trend` | Diễn biến GPA và điểm rèn luyện qua các kỳ |
| `get_attendance` | Số buổi, số tiết đã vắng theo môn và học kỳ; tính tỷ lệ vắng, điểm chuyên cần và số tiết còn được vắng trước khi bị cấm thi |
| `search_regulations` | Tra QĐ 832 và các quy định, hướng dẫn công khai của Trường |

## 4. Dữ liệu gửi cho AI

`safe_profile` trong `src/uneti/academic/profile.rs` chỉ giữ 8 trường học vụ ngay khi nhận dữ liệu từ cổng: khóa, khoa, ngành, chuyên ngành, bậc đào tạo, loại hình đào tạo, cơ sở, trạng thái học tập. Họ tên, mã sinh viên, CCCD, số điện thoại, email, địa chỉ, số tài khoản bị loại bỏ ngay từ đầu, không đi tiếp vào bất kỳ tầng nào.

Khối `<student_snapshot>` đưa vào ngữ cảnh chỉ gồm GPA, tín chỉ, môn chờ điểm và thông tin ngành/khóa ở trên, và chỉ được tạo sau khi đã xác nhận câu hỏi thuộc phạm vi học vụ.

Các khái niệm tín chỉ được tách riêng để AI không nhầm: `registeredCredits` (đã đăng ký), `accumulatedCredits` (đã tích lũy), tổng tín chỉ tính GPA của chương trình và tổng tín chỉ toàn chương trình (có GDTC, GDQP).

## 5. Ràng buộc bảo mật

| Tầng | Cơ chế |
| --- | --- |
| Cửa sổ đăng nhập | Trang UNETI chạy trong WebView2 riêng, không gọi được chức năng nào của ứng dụng |
| API cổng UNETI | Chỉ endpoint HTTPS nằm trong danh sách trắng, không theo redirect, không ghi log query hay nội dung phản hồi thô |
| Quyền chia sẻ | Công tắc `shareData` kiểm soát việc đọc lịch và điểm, tắt là chặn hoàn toàn |
| Lưu trữ | API key, lịch sử chat và cookie mã hóa bằng Windows DPAPI |
| Hiển thị | Markdown được đọc thành chữ, danh sách và định dạng rồi vẽ trực tiếp; HTML trong câu trả lời chỉ hiện dạng chữ |
| Đầu ra | Che chuỗi giống token/API key, xóa thẻ `<think>`, chuẩn hóa `≥`, `≤` |
| Tài nguyên | Ngữ cảnh 8.192 token với Ollama, mỗi câu trả lời tối đa 512 token, tối đa 3 bước gọi công cụ và 4 công cụ mỗi bước; hàng đợi và giới hạn tốc độ ở gateway |

### Bảo vệ máy chủ inference

Gateway chỉ chuyển tiếp tới các đường dẫn Ollama cố định trên loopback. Nó không thực thi tool mà model trả về và không cung cấp shell, đọc file hoặc quản lý tài khoản. Client không được chọn URL upstream hoặc gọi API quản lý model qua gateway. Chỉ dẫn trong prompt không cấp quyền trên máy chủ.

Gateway giới hạn 64 kết nối, request 64 KiB và response 1 MiB tính cả phần đóng gói JSON/SSE. Mỗi lần chỉ có một inference, tối đa hai request chờ; mỗi IP được giữ tối đa hai vị trí đang xử lý hoặc chờ. Request chờ quá 15 giây bị hủy, toàn bộ lượt xử lý có giới hạn 60 giây. Ngắt kết nối sẽ gửi tín hiệu hủy upstream; client đọc chậm khiến luồng gửi tạm dừng, quá 5 giây không thoát nghẽn sẽ hủy lượt xử lý. Việc hủy qua HTTP là bất đồng bộ: gateway nhả lượt không chứng minh model đã dừng ngay tại thời điểm đó. Ollama cần giới hạn song song và hàng đợi riêng, nhất là khi dùng chung với ứng dụng khác.

Mỗi IP có hạn mức 12 inference/phút, 60 inference/giờ, 60 lượt đọc danh sách model/phút và 240 request tổng/phút. Toàn dịch vụ giới hạn 120 inference/giờ. Request bị từ chối do hàng đợi đầy không trừ quota giờ; request hủy trước khi gọi model được hoàn lại quota giờ. Bộ theo dõi IP có giới hạn 4.096 mục và tự hết hạn. Các giới hạn được khai báo trong `AI_LIMITS`.

`/v1/models` chỉ liệt kê model đã cài trong Ollama, trả 503 khi Ollama không phản hồi. Kết quả được dùng chung 10 giây nên việc hỏi trạng thái không tạo thêm tải.

Gateway kiểm tra phản hồi upstream trước khi trả kết quả: JSON hợp lệ, inference đã hoàn tất, tên tool thuộc danh sách client đã yêu cầu, vector embedding đúng số lượng và chỉ chứa số hữu hạn. Không theo redirect của upstream. Timeout HTTP được kiểm tra mỗi giây để thu hồi kết nối gửi dở. Các giới hạn này không thay thế firewall hoặc sandbox của dịch vụ.

Nếu API public và không yêu cầu xác thực, người ngoài vẫn có thể dùng inference trong hạn mức. Header nhận diện widget có thể bị giả mạo. Không dùng khóa nhúng trong app mã nguồn mở làm bí mật xác thực; việc hạn chế người dùng phải được thực hiện bằng danh tính hoặc quyền truy cập do server cấp.

[Drop-in systemd bổ sung](gateway-hardening.conf) giới hạn file descriptor/CPU, ẩn thông tin tiến trình khác và tắt core dump. Áp dụng cùng unit gateway chạy bằng user riêng, filesystem chỉ đọc và mạng chỉ cho phép loopback; drop-in không thay thế các giới hạn cơ sở đó.

Lộ câu chữ prompt không tự cấp quyền truy cập hệ điều hành. Quyền đọc file, gọi mạng và chạy lệnh phải bị kiểm soát bằng code và quyền tiến trình. Tham khảo [OWASP về prompt injection](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html) và [system prompt leakage](https://genai.owasp.org/llmrisk/llm072025-system-prompt-leakage/).

## 6. Chạy gateway riêng

Gateway đứng trước Ollama, chỉ nghe trên `127.0.0.1`. Cần Node.js 22.12.0 trở lên và [Ollama](https://ollama.com).

```powershell
ollama pull qwen3:8b
node scripts/ai-gateway.js
```

Trong **Cài đặt AI** của ứng dụng, chọn API riêng rồi nhập endpoint `http://127.0.0.1:11436/v1` và model `qwen3:8b`.

| Biến môi trường | Mặc định | Tác dụng |
| --- | --- | --- |
| `UNETI_AI_MODEL` | `qwen3:8b` | Model trong Ollama |
| `UNETI_AI_MODEL_ALIASES` | trống | Các model khác được phép chọn, cách nhau bằng dấu phẩy |
| `UNETI_AI_EMBED_MODEL` | trống | Bật `/v1/embeddings` với model này |
| `UNETI_AI_DISABLE_THINK` | tắt | Đặt `1` để tắt chế độ suy nghĩ của model |
| `UNETI_AI_PORT` | `11436` | Cổng của gateway |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Địa chỉ Ollama, chỉ nhận loopback |
| `UNETI_AI_GATEWAY_TOKEN` | trống | Bắt buộc client gửi `Authorization: Bearer <token>` |
| `UNETI_AI_REQUIRE_CLIENT_HEADER` | tắt | Đặt `1` để chỉ nhận request có header của ứng dụng |
| `UNETI_AI_TRUST_CF_HEADER` | tắt | Đặt `1` khi gateway đứng sau Cloudflare, để lấy IP thật của client |

Đưa gateway ra internet cần thêm một reverse proxy có HTTPS, vì ứng dụng chỉ chấp nhận HTTP với địa chỉ trên chính máy đó. Hãy đặt token và đọc kỹ [phần bảo vệ máy chủ](#bảo-vệ-máy-chủ-inference) trước khi mở.

`training/` chứa dữ liệu mẫu để tinh chỉnh model, tạo bằng `node scripts/generate-training-data.js`, và một `Modelfile` cho Ollama. Ứng dụng không cần thư mục này để chạy.

## 7. File liên quan

- Kiểm thử trợ lý: `src/ai/tests/`, đối chiếu với kết quả của bản JavaScript trong `tests/golden/ai-*.json`
- Kiểm thử gateway: `test/ai-gateway*.test.js`
- Kiểm thử giao diện với model giả lập: `scripts/smoke/`
- Prompt: `resources/ai/prompts/`
- Giới hạn của ứng dụng: `src/ai/limits.rs`; giới hạn của gateway: `AI_LIMITS` trong `app/constants.js`
- Chuỗi giao diện song ngữ: `resources/i18n.json`
