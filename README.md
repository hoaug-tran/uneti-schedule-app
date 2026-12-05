<div align="center">

# Widget Lịch học UNETI

Xem lịch học, lịch thi, bảng điểm và GPA ngay trên Windows, kèm trợ lý AI để hỏi nhanh chuyện học vụ.

![Phiên bản](https://img.shields.io/github/package-json/v/hoaug-tran/uneti-schedule-app?label=Phi%C3%AAn%20b%E1%BA%A3n&style=for-the-badge&color=16a34a)
![Nền tảng](https://img.shields.io/badge/N%E1%BB%81n%20t%E1%BA%A3ng-Windows%2010%2F11-2563eb?style=for-the-badge)
![Ngôn ngữ](https://img.shields.io/badge/Ng%C3%B4n%20ng%E1%BB%AF-JavaScript-f7df1e?style=for-the-badge)
![Electron](https://img.shields.io/badge/Electron-44.x-47848f?style=for-the-badge)
![Giấy phép](https://img.shields.io/badge/Gi%E1%BA%A5y%20ph%C3%A9p-MIT-22c55e?style=for-the-badge)

[Tính năng](#tính-năng) | [Giao diện](#giao-diện) | [Cài đặt](#cài-đặt) | [Hướng dẫn](#hướng-dẫn-sử-dụng) | [Trợ lý AI](#trợ-lý-học-tập-ai) | [FAQ](#faq-và-xử-lý-sự-cố) | [English](README.en.md)

</div>

> [!CAUTION]
> **TỪ CHỐI TRÁCH NHIỆM**
>
> Đây là dự án mã nguồn mở độc lập, **KHÔNG** trực thuộc, không được ủy quyền hay liên kết với **Trường Đại học Kinh tế - Kỹ thuật Công nghiệp (UNETI)**.
>
> Ứng dụng truy cập cổng sinh viên bằng chính phiên đăng nhập của bạn để tải lịch và điểm. Bạn tự chịu trách nhiệm khi sử dụng. Tác giả không chịu trách nhiệm nếu hiển thị sai lệch, lỡ lịch học/thi hay phát sinh vấn đề khác.

## Giới thiệu

Mình viết widget này vì mỗi lần muốn xem lịch học là phải mở trình duyệt, đăng nhập cổng sinh viên rồi bấm qua mấy tab. Có hôm trang của trường còn chậm hoặc không vào được. Giờ chỉ cần bấm vào icon dưới khay hệ thống là có lịch ngay, mất mạng vẫn xem được bản đã lưu.

Sau đó mình thêm dần bảng điểm, tính GPA, mô phỏng điểm để biết cần cải thiện môn nào. Bản hiện tại có thêm **Trợ lý học tập AI** ngay trong widget: hỏi "mai học gì", "ngành mình còn thiếu bao nhiêu tín", "nâng hai môn này lên B+ thì GPA được bao nhiêu" là có câu trả lời dựa trên dữ liệu của chính bạn.

## Tính năng

| | |
| --- | --- |
| **Lịch học, lịch thi** | Xem theo tuần, nhắc lịch theo giờ Việt Nam. Tự làm mới tuần hiện tại mỗi 1 giờ, tuần sau mỗi 6 giờ. Xem offline được tối đa 30 ngày. |
| **Bảng điểm, GPA** | GPA hệ 4 và hệ 10 theo từng kỳ và tích lũy. Môn học lại, môn cải thiện tự lấy điểm cao nhất. Môn không tính GPA (thể dục, quốc phòng...) được tách riêng. |
| **Chi tiết môn học** | Bấm vào tên môn để xem từng đầu điểm, các lần học trước và tính thử điểm thi tối thiểu để đạt `D`, `C`, `B`, `B+`, `A`. Môn thực hành tính riêng theo trung bình cộng. |
| **Kế hoạch GPA** | Chọn mục tiêu Xuất sắc, Giỏi hoặc Khá, app gợi ý số môn ít nhất cần cải thiện. Có thể tự gõ điểm dự kiến để xem GPA đổi theo thời gian thực. |
| **Trợ lý học tập AI** | Hỏi đáp lịch học, lịch thi, điểm, điểm rèn luyện, tiến độ tín chỉ theo đúng ngành và khóa của bạn, mô phỏng nhiều môn cùng lúc, tra quy chế đào tạo. Dùng server mặc định hoặc API riêng. |
| **Riêng tư** | Không lưu mật khẩu. Cookie, API key và lịch sử chat được mã hóa theo máy. Có công tắc cho phép hoặc chặn AI đọc dữ liệu học vụ. |
| **Tiện ích** | Giao diện Dark/Light, tiếng Việt/English, chạy dưới khay hệ thống, tự kiểm tra cập nhật mỗi 6 giờ. |

## Giao diện

<table>
  <tr>
    <td align="center" width="50%"><img src="assets/img/regular.png" alt="Lịch học theo tuần" /><br /><sub>Lịch học theo tuần</sub></td>
    <td align="center" width="50%"><img src="assets/img/exam.png" alt="Lịch thi" /><br /><sub>Lịch thi</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="assets/img/gpa.png" alt="Bảng điểm và GPA" /><br /><sub>Bảng điểm và tổng kết GPA</sub></td>
    <td align="center" width="50%"><img src="assets/img/course-detail.png" alt="Chi tiết điểm môn học" /><br /><sub>Chi tiết điểm môn và tính điểm dự kiến</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="assets/img/aim.png" alt="Mô phỏng GPA" /><br /><sub>Mô phỏng GPA và biến động xếp loại</sub></td>
    <td align="center" width="50%"><img src="assets/img/suggest.png" alt="Gợi ý môn cải thiện" /><br /><sub>Gợi ý môn cần cải thiện</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="assets/img/ai-assistant.png" alt="Trợ lý học tập AI" /><br /><sub>Trợ lý AI và lịch sử đoạn chat</sub></td>
    <td align="center" width="50%"><img src="assets/img/ai-settings.png" alt="Cài đặt AI" /><br /><sub>Cài đặt kết nối AI</sub></td>
  </tr>
</table>

## Cài đặt

Cần **Windows 10/11 (64-bit)** và có mạng ở lần đăng nhập đầu tiên.

1. Tải file `.exe` mới nhất ở [Releases](https://github.com/hoaug-tran/uneti-schedule-app/releases).
2. Chạy bộ cài rồi mở ứng dụng.
3. Đăng nhập bằng tài khoản sinh viên UNETI.

> [!NOTE]
> Bộ cài chưa có chữ ký số nên Windows có thể báo "Unknown Publisher". Chỉ tải từ trang Releases của repo này và kiểm tra đúng phiên bản trước khi cài.

## Hướng dẫn sử dụng

**Lịch học.** Đăng nhập xong lịch tuần hiện tại tự hiện ra. Dùng **Trước** / **Sau** để đổi tuần, bấm **Làm mới** trước ngày thi hoặc đợt đăng ký học phần cho chắc.

**Bảng điểm và kế hoạch GPA.**

1. Bấm nút **GPA** trên thanh công cụ để xem điểm tích lũy, điểm từng kỳ và các môn đang chờ điểm.
2. Bấm vào tên một môn để xem chi tiết. Ở dưới có máy tính điểm: môn lý thuyết hoặc kết hợp tính `0.4 × Quá trình + 0.6 × Thi`, môn thực hành tính trung bình cộng các đầu điểm.
3. Chọn mục tiêu (**Xuất sắc ≥ 3.60**, **Giỏi ≥ 3.20**, **Khá ≥ 2.50**) rồi bấm **Gợi ý tự động**, hoặc tự chọn điểm chữ / gõ điểm hệ 10 cho từng môn. Bấm **Xóa điểm dự kiến** để quay về điểm thật.

**Menu khay hệ thống.** Chuột phải vào icon để bật **Khởi động cùng Windows**, **Xóa dữ liệu lịch**, **Đăng xuất** (xóa sạch cookie, lịch, bảng điểm và lịch sử chat), **Xem nhật ký**, bật/tắt tự cập nhật hoặc **Thoát**.

## Trợ lý học tập AI

Bấm biểu tượng chat cạnh nút **GPA** để mở. Hỏi bằng tiếng Việt thường, có dấu hay không dấu đều được.

| Bạn hỏi | Trợ lý làm gì |
| --- | --- |
| "Ngày mai tôi học gì?" | Đọc lịch đã lưu và liệt kê buổi học, phòng, tiết |
| "Ngành tôi còn thiếu bao nhiêu tín chỉ?" | Đối chiếu tín chỉ đã tích lũy với chương trình khung đúng ngành, khóa của bạn |
| "Cải thiện môn X và môn Y lên B+ thì GPA bao nhiêu?" | Mô phỏng gộp nhiều môn bằng công thức cố định, không để AI tự đoán số |
| "Điểm rèn luyện kỳ trước của tôi?" | Lấy từ tổng kết học kỳ |
| "Học lại thể dục có bị hạ bằng không?" | Tra quy chế đào tạo, trích điều khoản và số trang |

- **Kết nối:** dùng server mặc định hoặc nhập **API riêng** (OpenAI, Gemini, Groq, 9router, Ollama chạy trên máy). Nút **Kiểm tra kết nối** hiện trạng thái và ping (ms) ngay cạnh nút.
- **Lịch sử:** các đoạn chat lưu trên máy, mã hóa theo tài khoản, tự xóa khi đăng xuất hoặc đổi tài khoản.
- **Số liệu:** mọi con số GPA, điểm, tín chỉ do công cụ tính ra rồi mới được đưa vào câu trả lời, câu nào lệch dữ liệu sẽ bị chặn.

| AI nhận được | AI không bao giờ nhận |
| --- | --- |
| Câu hỏi của bạn | Mật khẩu, cookie đăng nhập |
| Phần lịch, điểm cần cho câu hỏi (khi bạn bật chia sẻ) | Mã sinh viên, họ tên, CCCD, số điện thoại, email, địa chỉ |
| Khóa, ngành, chuyên ngành, hệ đào tạo | Dữ liệu khi bạn tắt công tắc chia sẻ |

> [!TIP]
> Server mặc định chạy trên GPU dùng chung và xử lý theo hàng đợi nên có lúc chậm. Muốn trả lời trong 1-3 giây thì chuyển sang API riêng trong Cài đặt AI.

## FAQ và xử lý sự cố

### Câu hỏi thường gặp

| Câu hỏi | Trả lời |
| --- | --- |
| Có miễn phí không? | Có, mã nguồn mở theo giấy phép MIT. |
| Có lưu mật khẩu không? | Không. Chỉ lưu cookie phiên, mã hóa bằng Windows Credential Manager hoặc `safeStorage`. |
| Sao thỉnh thoảng phải đăng nhập lại? | Cookie của cổng UNETI có thời hạn, hết hạn thì đăng nhập lại. |
| Dùng offline được không? | Được. Lịch đã lưu dùng được tối đa 30 ngày, quá 6 giờ sẽ có cảnh báo để bạn nhớ làm mới. |
| Dữ liệu lưu ở đâu? | Trong `%APPDATA%/uneti-schedule-widget/`. Đăng xuất sẽ xóa sạch cookie, lịch, bảng điểm và lịch sử chat. |
| Trợ lý AI có đọc được mật khẩu, mã sinh viên của mình không? | Không. Chỉ gửi câu hỏi và phần lịch, điểm cần thiết, và chỉ khi bạn bật chia sẻ. Bảng chi tiết ở mục [Trợ lý học tập AI](#trợ-lý-học-tập-ai). |
| Dùng API riêng có mất phí không? | Do nhà cung cấp bạn chọn quyết định. Server mặc định và Ollama chạy trên máy thì không tính phí. |
| Có bản cho macOS hay Linux không? | Chưa, hiện chỉ hỗ trợ Windows 10/11 (64-bit). |

### Xử lý sự cố

| Hiện tượng | Cách xử lý |
| --- | --- |
| Không mở được cửa sổ đăng nhập | Kiểm tra mạng, thử vào cổng sinh viên trên trình duyệt, tắt hẳn app rồi mở lại. Vẫn không được thì chuột phải tray, chọn **Đăng xuất** rồi thử lại. |
| Lịch hoặc điểm chưa khớp với cổng trường | Bấm **Làm mới** ở tab tương ứng. Lịch vẫn lệch thì chuột phải tray, chọn **Xóa dữ liệu lịch** rồi làm mới lại, hoặc mở **Xem nhật ký** để xem lỗi. |
| Đổi tuần bị văng ra đăng nhập | Cookie đã hết hạn, đăng nhập lại là xong. |
| Báo "Bạn đang Offline" mãi không tắt | Đợi 5-10 giây rồi bấm **Làm mới**. Không hết thì chuột phải tray, chọn **Thoát** và mở lại. |
| Không tự cập nhật được | Thoát hẳn app, tải bản mới ở [Releases](https://github.com/hoaug-tran/uneti-schedule-app/releases) rồi cài đè lên bản cũ. |
| Không tự chạy cùng Windows | Chuột phải tray, tắt **Khởi động cùng Windows**, đợi 2 giây rồi bật lại. |
| AI trả lời chậm hoặc báo lỗi kết nối | Vào cài đặt trong Trợ lý, bấm **Kiểm tra kết nối** để xem ping. Server mặc định đông người thì chuyển sang API riêng. |

> [!TIP]
> Vẫn lỗi thì mở [issue](https://github.com/hoaug-tran/uneti-schedule-app/issues) hoặc gửi email cho mình, nhớ đính kèm nội dung từ **Xem nhật ký** (log đã được che thông tin nhạy cảm).

## Phát triển

### Yêu cầu

- Windows 10/11 (64-bit)
- Node.js 22.12 trở lên
- pnpm (khuyến nghị) hoặc npm. Repo có sẵn `pnpm-lock.yaml` và `package-lock.json`, CI dùng npm.

### Chạy từ source

```bash
git clone https://github.com/hoaug-tran/uneti-schedule-app.git
cd uneti-schedule-app
pnpm install
pnpm dev
```

Dùng npm thì thay bằng `npm ci` và `npm run dev`.

### Các lệnh

| Lệnh | Việc làm |
| --- | --- |
| `pnpm dev` | Chạy ứng dụng ở chế độ phát triển |
| `pnpm check` | Kiểm tra cú pháp toàn bộ source |
| `pnpm test` | Chạy toàn bộ unit test (Node test runner) |
| `pnpm build --publish never` | Đóng gói bộ cài NSIS vào `dist/`, tự tạo release notes từ CHANGELOG và kiểm tra lại bộ cài sau build |
| `pnpm update-server` | Mở máy chủ cập nhật cục bộ ở `http://localhost:8080` |
| `pnpm release:notes` | Trích mục phiên bản hiện tại trong CHANGELOG ra `dist/release-notes.md` |

Kiểm tra giao diện Electron cùng luồng AI (không cần mạng, dùng dữ liệu giả):

```bash
pnpm exec electron scripts/ai-ui-smoke.cjs
```

### Cấu trúc thư mục

```text
app/        Giao diện (renderer), logic GPA, lấy dữ liệu từ cổng UNETI, kiến thức quy chế
main/       Tiến trình chính Electron, IPC, bảo mật, cập nhật, toàn bộ phần AI
scripts/    Gateway AI, kiểm tra cú pháp, tạo release notes, xác minh bản build, smoke test
test/       Unit test và test hồi quy
training/   Dữ liệu và Modelfile cho model chạy trên Ollama
docs/       Tài liệu kỹ thuật
assets/     Ảnh dùng trong README
```

### Chạy AI gateway riêng

Server AI mặc định chạy qua `scripts/ai-gateway.js`, đứng trước Ollama và chỉ cho phép 10 công cụ chỉ đọc. Muốn tự dựng một cái:

```bash
ollama pull qwen3:8b
node scripts/ai-gateway.js
```

Các biến môi trường chính: `UNETI_AI_PORT`, `UNETI_AI_MODEL`, `UNETI_AI_EMBED_MODEL`, `UNETI_AI_GATEWAY_TOKEN`, `OLLAMA_URL`. Sau đó vào Cài đặt AI trong app, chọn **API riêng** và nhập địa chỉ gateway. Chi tiết nằm ở [Kiến trúc Trợ lý AI](docs/ai/ARCHITECTURE.md).

### Công nghệ

Electron 44.x, JavaScript (ES Modules), JSON để lưu dữ liệu cục bộ, Keytar và `safeStorage` để mã hóa, Lucide Icons, CSS thuần.

### Tài liệu thêm

- [CHANGELOG](CHANGELOG.md)
- [Kiến trúc Trợ lý AI](docs/ai/ARCHITECTURE.md)
- [Thử máy chủ cập nhật cục bộ](docs/TEST_UPDATE_SERVER.md)

## Giấy phép và liên hệ

Phát hành theo [MIT License](LICENSE).

**Trần Kính Hoàng (hoaug)** | [GitHub](https://github.com/hoaug-tran) | [Facebook](https://facebook.com/hoaugtr) | hi@trkhoang.com

<div align="center">

Made with ❤️ by Trần Kính Hoàng, Sinh viên / Nhân viên Trường Đại học Kinh tế - Kỹ thuật Công nghiệp (UNETI)

</div>
