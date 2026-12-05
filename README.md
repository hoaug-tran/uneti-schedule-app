<div align="center">
  <img src="app/assets/uneti.webp" alt="UNETI Schedule Widget" width="64" />
  <h1>Widget Lịch học UNETI</h1>
  <p>Ứng dụng desktop cho sinh viên UNETI: xem lịch học/thi nhanh trên Windows, theo dõi bảng điểm &amp; tính GPA chi tiết, tích hợp Trợ lý học tập AI hỏi đáp lịch, điểm và quy chế QĐ 832.</p>

  <p>
    <img src="https://img.shields.io/github/package-json/v/hoaug-tran/uneti-schedule-app?label=Phi%C3%AAn%20b%E1%BA%A3n&style=for-the-badge&color=16a34a" alt="Phiên bản" />
    <img src="https://img.shields.io/badge/N%E1%BB%81n%20t%E1%BA%A3ng-Windows%2010%2F11-2563eb?style=for-the-badge" alt="Nền tảng" />
    <img src="https://img.shields.io/badge/Ng%C3%B4n%20ng%E1%BB%AF-Ti%E1%BA%BFng%20Vi%E1%BB%87t%20%7C%20English-7c3aed?style=for-the-badge" alt="Ngôn ngữ" />
  </p>

  <p>
    <a href="#tính-năng">Tính năng</a> |
    <a href="#giao-diện">Giao diện</a> |
    <a href="#cài-đặt">Cài đặt</a> |
    <a href="#hướng-dẫn-nhanh">Hướng dẫn</a> |
    <a href="#faq--xử-lý-sự-cố">FAQ &amp; Lỗi</a> |
    <a href="README.en.md">English</a>
  </p>
</div>

> [!CAUTION]
> **TỪ CHỐI TRÁCH NHIỆM**
>
> Dự án mã nguồn mở độc lập, **KHÔNG** trực thuộc, không được ủy quyền hay liên kết với **Trường Đại học Kinh tế - Kỹ thuật Công nghiệp (UNETI)**.
>
> Ứng dụng truy cập cổng sinh viên bằng chính phiên đăng nhập của người dùng để tải dữ liệu lịch và điểm. Người dùng tự chịu trách nhiệm khi sử dụng; tác giả không chịu trách nhiệm nếu xảy ra sai lệch hiển thị, lỡ lịch học/thi hay vấn đề phát sinh khác.

---

## Giới thiệu

Widget này mình viết để xem lịch học và theo dõi kết quả học tập ở UNETI cho gọn. Thay vì lần nào cũng phải mở trình duyệt, đăng nhập cổng sinh viên rồi bấm qua nhiều tab - nhiều lúc trang trường còn chậm hoặc không vào được - thì giờ chỉ cần bấm vào icon dưới khay hệ thống là xem được ngay.

Ngoài lịch học/thi và xem offline, bản hiện tại tích hợp thêm **bảng điểm chi tiết từng môn** (tự tách công thức `40/60` cho môn lý thuyết/kết hợp và trung bình cộng cho môn thực hành) cùng **Trợ lý học tập AI** ngay trong widget. Bạn có thể hỏi trực tiếp AI xem mai học gì, kiểm tra điểm rèn luyện, đối chiếu tín chỉ còn thiếu theo đúng ngành và khóa của mình, mô phỏng nâng điểm nhiều môn cùng lúc xem GPA tăng lên bao nhiêu, hoặc tra nhanh quy chế đào tạo UNETI (QĐ 832) có trích dẫn điều khoản và số trang.

## Tính năng

| Nhóm | Chi tiết |
| --- | --- |
| **Lịch học & Lịch thi** | Xem theo tuần, nhắc lịch theo giờ Việt Nam, tự làm mới tuần hiện tại mỗi 1 giờ và tuần sau mỗi 6 giờ, xem offline từ dữ liệu đã lưu (tối đa 30 ngày). |
| **Bảng điểm & GPA** | Tự tính GPA hệ 4 và hệ 10 theo kỳ và tích lũy; gộp môn học lại/cải thiện theo điểm cao nhất (Điều 11 QĐ 832); tách môn không tính GPA (GDTC, GDQP...); theo dõi tín chỉ nợ và tỷ lệ học lại theo Điều 25. |
| **Chi tiết môn học** | Bấm vào tên môn để xem điểm chuyên cần, hệ số 1, hệ số 2, thực hành, điểm thi, lịch sử các lần học trước và tính điểm thi/bài thực hành tối thiểu cần đạt cho từng mốc `D`, `C`, `B`, `B+`, `A`. |
| **Lập kế hoạch GPA** | Chọn mục tiêu (**Xuất sắc ≥ 3.60**, **Giỏi ≥ 3.20**, **Khá ≥ 2.50**), gợi ý tự động ít môn nhất cần cải thiện hoặc mô phỏng 2 chiều theo từng môn. |
| **Trợ lý học tập AI** | Hỏi đáp lịch học, lịch thi, điểm số, điểm rèn luyện, tiến độ chương trình khung theo đúng ngành/khóa, mô phỏng gộp nhiều môn và tra cứu quy chế QĐ 832. Hỗ trợ server mặc định hoặc API riêng (OpenAI-compatible, Gemini, Groq, 9router, Ollama). |
| **Riêng tư & Giao diện** | Lưu lịch sử chat mã hóa cục bộ theo tài khoản, bật/tắt chia sẻ dữ liệu học vụ cho AI, không lưu mật khẩu; hỗ trợ Dark/Light, Tiếng Việt/English, tự kiểm tra cập nhật mỗi 6 giờ. |

## Giao diện

<table>
  <tr>
    <td align="center" width="50%">
      <img src="assets/img/regular.png" alt="Lịch học theo tuần" /><br />
      <sub>Lịch học theo tuần</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/img/exam.png" alt="Lịch thi" /><br />
      <sub>Lịch thi</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="assets/img/gpa.png" alt="Bảng điểm và GPA" /><br />
      <sub>Bảng điểm và tổng kết GPA</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/img/course-detail.png" alt="Chi tiết điểm môn học" /><br />
      <sub>Chi tiết điểm thành phần &amp; tính điểm dự kiến</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="assets/img/aim.png" alt="Mô phỏng GPA" /><br />
      <sub>Mô phỏng GPA &amp; biến động xếp loại</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/img/suggest.png" alt="Gợi ý môn cải thiện" /><br />
      <sub>Gợi ý môn cần cải thiện để đạt mục tiêu</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="assets/img/ai-assistant.png" alt="Trợ lý học tập AI" /><br />
      <sub>Trợ lý học tập AI &amp; lịch sử đoạn chat</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/img/ai-settings.png" alt="Cài đặt AI" /><br />
      <sub>Cài đặt kết nối AI &amp; quyền chia sẻ dữ liệu</sub>
    </td>
  </tr>
</table>

## Cài đặt

Yêu cầu **Windows 10/11 (64-bit)** và kết nối mạng cho lần đăng nhập đầu tiên.

1. Tải file `.exe` mới nhất tại [Releases](https://github.com/hoaug-tran/uneti-schedule-app/releases).
2. Chạy bộ cài rồi mở ứng dụng.
3. Đăng nhập trực tiếp bằng tài khoản sinh viên UNETI để tải lịch và bảng điểm.

> [!NOTE]
> Bộ cài chưa có chữ ký số nên Windows có thể báo "Unknown Publisher". Chỉ tải từ trang Releases của repo này và kiểm tra đúng phiên bản trước khi cài.

## Hướng dẫn nhanh

### 1. Lịch học & Khay hệ thống
- Sau khi đăng nhập, lịch tuần hiện tại tự hiển thị. Dùng **Trước** / **Sau** để chuyển tuần, bấm **Làm mới** trước ngày thi hoặc đợt đăng ký học phần để đảm bảo dữ liệu mới nhất.
- Chuột phải vào icon ở khay hệ thống để: bật/tắt **Khởi động cùng Windows**, **Xoá dữ liệu lịch**, **Đăng xuất** (xóa sạch cookie, lịch, bảng điểm và lịch sử chat), **Xem nhật ký**, **Tự động kiểm tra cập nhật** hoặc **Thoát**.

### 2. Bảng điểm, Chi tiết môn & Kế hoạch GPA
- Mở tab **GPA** để xem điểm tích lũy, điểm học kỳ và danh sách môn đang chờ điểm. Môn học lại/cải thiện tự gộp theo điểm cao nhất.
- Bấm vào tên môn bất kỳ để xem toàn bộ đầu điểm thành phần, lịch sử các lần học trước và tính điểm dự kiến theo đúng công thức môn đó (`0.4 × Quá trình + 0.6 × Thi` cho môn lý thuyết/kết hợp; trung bình cộng hệ số 1 cho môn thực hành).
- Chọn mục tiêu xếp loại rồi bấm **Gợi ý tự động**, hoặc tự nhập điểm dự kiến / chọn điểm chữ cho từng môn để xem biến động GPA theo thời gian thực.

### 3. Trợ lý học tập AI
- Bấm biểu tượng chat cạnh nút **GPA** để mở Trợ lý. Bạn có thể hỏi tự nhiên như: *"Ngày mai tôi học gì?"*, *"Ngành tôi tổng bao nhiêu tín chỉ, còn thiếu những môn nào?"*, *"Cải thiện môn X và môn Y lên B+ thì GPA được bao nhiêu?"*, *"Học lại thể dục có tính hạ bậc bằng không?"*, *"Điểm rèn luyện kỳ trước của tôi bao nhiêu?"*.
- Bấm biểu tượng cài đặt để chuyển giữa **Server mặc định** và **API riêng** (OpenAI, Gemini, Groq, 9router hoặc Ollama chạy cục bộ), bấm **Kiểm tra kết nối** để xem trạng thái và ping (`ms`) ngay trên cùng dòng.
- Công tắc **Cho phép AI đọc dữ liệu học vụ** cho phép bạn kiểm soát quyền gửi lịch/điểm; tắt đi thì AI chỉ tra cứu quy chế cục bộ. Mật khẩu, cookie và thông tin định danh cá nhân (họ tên, mã sinh viên, CCCD, SĐT, email...) không bao giờ được gửi đi.

> [!TIP]
> Server AI mặc định dùng GPU chia sẻ theo hàng đợi nên có thể chậm khi đông người dùng. Nếu cần phản hồi 1-3 giây, bạn chuyển sang **API riêng** trong Cài đặt AI.

## FAQ & Xử lý sự cố

<details>
<summary><strong>Câu hỏi thường gặp (FAQ)</strong></summary>

- **Ứng dụng có miễn phí không?** Có, miễn phí và mã nguồn mở theo giấy phép MIT.
- **Có lưu mật khẩu không?** Không. Chỉ lưu cookie phiên mã hóa bằng Windows Credential Manager / Electron `safeStorage`.
- **Trợ lý AI có gửi thông tin cá nhân không?** Không. Chỉ gửi câu hỏi và phần dữ liệu lịch/điểm cần thiết khi bạn bật chia sẻ; không gửi mật khẩu, cookie, mã sinh viên hay thông tin định danh cá nhân.
- **Tại sao thỉnh thoảng phải đăng nhập lại?** Cookie phiên cổng UNETI có thời hạn; hết hạn thì đăng nhập lại để tiếp tục đồng bộ.
- **Có dùng offline được không?** Có. Lịch đã lưu dùng được tối đa 30 ngày (quá 6 giờ sẽ có cảnh báo để bạn nhớ làm mới).
- **Dữ liệu lưu ở đâu?** `%APPDATA%/uneti-schedule-widget/`. Cookie, API key và lịch sử chat đều được mã hóa bằng cơ chế của hệ điều hành.

</details>

<details>
<summary><strong>Xử lý sự cố thường gặp</strong></summary>

- **Không mở được cửa sổ đăng nhập**: Kiểm tra mạng, thử vào cổng UNETI trên trình duyệt, tắt hẳn app mở lại hoặc chuột phải tray -> **Đăng xuất** -> thử lại.
- **Lịch hoặc điểm chưa khớp cổng trường**: Bấm **Làm mới** ở tab tương ứng. Nếu lịch vẫn lệch: chuột phải tray -> **Xoá dữ liệu lịch** -> làm mới lại, hoặc mở **Xem nhật ký** để kiểm tra.
- **Chuyển tuần bị văng ra màn hình đăng nhập**: Cookie phiên đã hết hạn, chỉ cần đăng nhập lại.
- **Thông báo "Bạn đang Offline" không tắt**: Chờ 5-10 giây rồi bấm **Làm mới**, hoặc chuột phải tray -> **Thoát** và mở lại.
- **Không tự cập nhật được**: Tắt hẳn app, tải bản mới nhất từ [Releases](https://github.com/hoaug-tran/uneti-schedule-app/releases) rồi cài đè trực tiếp (không cần gỡ bản cũ).
- **Không tự khởi động cùng Windows**: Chuột phải tray -> tắt **Khởi động cùng Windows**, đợi 2 giây rồi bật lại.

Nếu vẫn gặp lỗi, bạn có thể mở [issue](https://github.com/hoaug-tran/uneti-schedule-app/issues) trên GitHub hoặc gửi email cho mình.

</details>

## Phát triển

Stack: Electron 44.x, JavaScript (ES Modules), JSON local store, Keytar + Electron `safeStorage`, Lucide Icons, Vanilla CSS.

```bash
git clone https://github.com/hoaug-tran/uneti-schedule-app.git
cd uneti-schedule-app
npm ci
npm run dev
```

Kiểm tra & build bộ cài (output tại `dist/`):

```bash
npm run check
npm test
npm run build -- --publish never
```

Tài liệu khác: [CHANGELOG.md](CHANGELOG.md) | [Kiến trúc Trợ lý AI](docs/ai/ARCHITECTURE.md) | [Test máy chủ cập nhật cục bộ](docs/TEST_UPDATE_SERVER.md).

## Giấy phép & Liên hệ

Phát hành theo [MIT License](LICENSE).

**Trần Kính Hoàng (hoaug)** - GitHub: [@hoaug-tran](https://github.com/hoaug-tran) | Facebook: [hoaugtr](https://facebook.com/hoaugtr) | Email: hi@trkhoang.com

---

Made with ❤️ by Trần Kính Hoàng - Sinh viên Trường Đại học Kinh tế - Kỹ thuật Công nghiệp (UNETI).
