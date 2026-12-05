# Widget Lịch học UNETI

Tiếng Việt | [English](README.en.md)

UNETI Schedule Widget là ứng dụng desktop giúp sinh viên UNETI xem lịch học, tra bảng điểm, tính GPA và hỏi nhanh quy chế đào tạo ngay trên Windows.

![Phiên bản](https://img.shields.io/github/package-json/v/hoaug-tran/uneti-schedule-app?label=Phiên%20bản&style=for-the-badge&color=16a34a)
![Nền tảng](https://img.shields.io/badge/platform-Windows-2563eb?label=Nền%20tảng&style=for-the-badge)

---

## Giới thiệu

Widget này mình viết để theo dõi lịch học và điểm số ở UNETI cho tiện. Thay vì phải mở trình duyệt, đăng nhập vào cổng sinh viên rồi bấm qua nhiều bước mỗi lần cần xem - và đôi khi trang web trường còn chậm hoặc lỗi - thì giờ chỉ cần bấm vào tray icon là xong.

Ứng dụng lưu dữ liệu cục bộ để xem được khi offline, nên kể cả mất mạng hay cổng trường bảo trì, bạn vẫn mở lại lịch và bảng điểm đã tải trước đó. Khi đang chạy, có mạng và phiên đăng nhập còn hiệu lực, widget tự làm mới tuần hiện tại mỗi 1 giờ và tuần kế tiếp mỗi 6 giờ. Ngoài ra bạn có thể bấm Làm mới bất cứ lúc nào.

## Hình ảnh giao diện

<p align="center">
  <img src="assets/img/regular.png" width="100%" />
</p>
<p align="center"><i>Lịch học theo tuần</i></p>

<p align="center">
  <img src="assets/img/exam.png" width="100%" />
</p>
<p align="center"><i>Lịch thi</i></p>

<p align="center">
  <img src="assets/img/gpa.png" width="100%" />
</p>
<p align="center"><i>Bảng điểm và tổng kết GPA</i></p>

<p align="center">
  <img src="assets/img/course-detail.png" width="100%" />
</p>
<p align="center"><i>Chi tiết điểm thành phần và máy tính điểm dự kiến</i></p>

<p align="center">
  <img src="assets/img/aim.png" width="100%" />
</p>
<p align="center"><i>Mô phỏng điểm GPA và biến động xếp loại</i></p>

<p align="center">
  <img src="assets/img/suggest.png" width="100%" />
</p>
<p align="center"><i>Gợi ý môn cần cải thiện để đạt mục tiêu</i></p>

<p align="center">
  <img src="assets/img/ai-assistant.png" width="100%" />
</p>
<p align="center"><i>Trợ lý học tập AI kèm lịch sử đoạn chat</i></p>

<p align="center">
  <img src="assets/img/ai-settings.png" width="100%" />
</p>
<p align="center"><i>Cài đặt kết nối AI và quyền chia sẻ dữ liệu</i></p>

## Tính năng chính

- Xem lịch học, lịch thi theo tuần kèm nhắc lịch theo giờ Việt Nam
- Tự động làm mới: tuần hiện tại mỗi 1 giờ, tuần sau mỗi 6 giờ; hỗ trợ xem offline từ dữ liệu đã lưu
- Xem bảng điểm và tính GPA hệ 4, hệ 10 theo từng học kỳ và tích lũy; tự gộp môn học lại, môn cải thiện theo điểm cao nhất (QĐ 832) và tách riêng môn không tính GPA (GDTC, GDQP...)
- Bấm vào từng môn để xem bảng điểm thành phần, lịch sử các lần học trước và tính điểm dự kiến riêng cho môn lý thuyết/kết hợp (`40/60`) hoặc môn thực hành (trung bình cộng hệ số 1)
- Mô phỏng GPA 2 chiều (chọn điểm chữ hoặc gõ điểm hệ 10) và tự động gợi ý số môn ít nhất cần cải thiện để đạt mục tiêu (Xuất sắc, Giỏi, Khá)
- Trợ lý học tập AI tra cứu lịch học, lịch thi, điểm số, điểm rèn luyện, tiến độ chương trình khung, mô phỏng/lập kế hoạch GPA và hỏi đáp quy chế UNETI (QĐ 832); hỗ trợ server mặc định hoặc API riêng (OpenAI-compatible, Gemini, Groq, 9router, Ollama) và lưu lịch sử chat mã hóa cục bộ
- Giao diện Dark/Light, song ngữ Tiếng Việt/English, truy cập nhanh từ khay hệ thống và tự kiểm tra cập nhật mỗi 6 giờ

## Cài đặt

### Yêu cầu

- Windows 10/11 (64-bit)

### Cách cài

1. Tải file `.exe` từ [Releases](https://github.com/hoaug-tran/uneti-schedule-app/releases)
2. Chạy installer
3. Mở ứng dụng và đăng nhập bằng tài khoản sinh viên UNETI

> [!IMPORTANT]
> Lần đầu cần có mạng để đăng nhập và tải dữ liệu. Sau đó bạn vẫn mở xem được khi offline.

## Lưu ý & Từ chối trách nhiệm

> [!IMPORTANT]
> **TỪ CHỐI TRÁCH NHIỆM**
>
> Dự án này là một dự án mã nguồn mở độc lập, **KHÔNG** trực thuộc, không được ủy quyền hay liên kết với **Trường Đại học Kinh tế - Kỹ thuật Công nghiệp (UNETI)**.
>
> Ứng dụng truy cập cổng thông tin sinh viên dưới phiên đăng nhập của chính người dùng để tải dữ liệu lịch và điểm. Người dùng tự chịu trách nhiệm khi sử dụng. Tác giả không chịu trách nhiệm về các sai lệch hiển thị, lỡ lịch học/thi hay vấn đề phát sinh khác.

> [!NOTE]
> Bộ cài hiện chưa có chữ ký số nên Windows có thể báo "Unknown Publisher". Chỉ tải file từ trang Releases của repo này và kiểm tra đúng phiên bản trước khi cài.

## Sử dụng

### Đăng nhập

Mở ứng dụng lần đầu sẽ hiện cửa sổ đăng nhập cổng sinh viên UNETI. Bạn nhập tài khoản và mật khẩu trực tiếp trên trang của trường.

> [!NOTE]
> Ứng dụng không lưu mật khẩu. Chỉ lưu cookie phiên đã mã hóa bằng Windows Credential Manager hoặc cơ chế bảo vệ của hệ điều hành để tải dữ liệu cho tài khoản của bạn.

### Xem lịch

Sau khi đăng nhập, lịch tuần hiện tại sẽ tự hiển thị. Dùng nút "Trước" và "Sau" để chuyển tuần, hoặc bấm "Hôm nay" để quay lại tuần hiện tại.

### Xem bảng điểm, chi tiết môn và lập kế hoạch GPA

1. Bấm nút **GPA** trên thanh công cụ.
2. Widget tự tải bảng điểm, tổng kết học kỳ và chương trình khung từ cổng UNETI để tính GPA hệ 4 và hệ 10. Các môn học lại hoặc học cải thiện được tự động gộp theo điểm cao nhất (Điều 11 QĐ 832), đồng thời hiển thị thanh tóm tắt tín chỉ nợ, môn đã cải thiện và tỷ lệ học lại theo Điều 25.
3. **Xem chi tiết môn học**: Bấm trực tiếp vào tên bất kỳ môn nào để xem điểm chuyên cần, hệ số 1, hệ số 2, thực hành, điểm thi, tổng kết và lịch sử các lần học trước (nếu có).
4. **Tính điểm dự kiến cho từng môn**: Ngay trong trang chi tiết môn, bạn có thể nhập thử điểm để biết cần tối thiểu bao nhiêu điểm thi (công thức `0.4 × Quá trình + 0.6 × Thi` cho môn lý thuyết/kết hợp) hoặc điểm bài thực hành tiếp theo (trung bình cộng hệ số 1 cho môn thực hành) để đạt các mốc `D`, `C`, `B`, `B+`, `A`.
5. **Lập kế hoạch & mô phỏng GPA**: Chọn mục tiêu (**Xuất sắc ≥ 3.60**, **Giỏi ≥ 3.20**, **Khá ≥ 2.50**), bấm **Gợi ý tự động** để tìm ít môn nhất cần cải thiện, hoặc tự chọn điểm chữ / gõ điểm hệ 10 vào từng môn để xem GPA và xếp loại thay đổi ngay lập tức. Bấm **Xóa điểm dự kiến** để quay về điểm gốc.
6. Các học phần không tính GPA (Giáo dục thể chất, Giáo dục quốc phòng, chuẩn đầu ra...) được tự động tách riêng, không ảnh hưởng tới điểm tích lũy.

### Trợ lý học tập AI

Bấm biểu tượng chat cạnh nút **GPA** để mở Trợ lý học tập ngay trong cửa sổ widget:

- **Tra cứu dữ liệu học vụ**: Hỏi lịch học theo ngày/tuần, tìm lịch thi, xem điểm từng môn, điểm rèn luyện, danh sách môn nợ/chờ điểm và tiến độ tín chỉ theo chương trình khung của đúng ngành và khóa bạn đang học.
- **Mô phỏng GPA & hỏi quy chế**: Mô phỏng gộp nhiều môn cùng lúc (ví dụ nâng 2 môn cũ lên B+ xem GPA đạt bao nhiêu), lập kế hoạch đạt mục tiêu GPA và tra cứu quy chế đào tạo UNETI (QĐ 832) kèm trích dẫn điều khoản và số trang.
- **Tùy chọn kết nối AI**: Dùng luôn server mặc định có sẵn, hoặc chuyển sang **API riêng** (hỗ trợ OpenAI-compatible như OpenAI, Gemini, Groq, 9router hoặc Ollama chạy trên máy). Nút **Kiểm tra kết nối** hiển thị trực tiếp trạng thái và độ trễ (ms) trước khi lưu.
- **Lịch sử & quyền riêng tư**: Lịch sử đoạn chat được lưu cục bộ trên máy, mã hóa theo tài khoản và tự xóa khi bạn đăng xuất hoặc đổi tài khoản. Bạn có thể bật/tắt quyền cho phép AI đọc dữ liệu học vụ bất cứ lúc nào trong phần Cài đặt; ứng dụng không bao giờ gửi mật khẩu, cookie hay mã sinh viên.

> [!TIP]
> Server mặc định dùng GPU chia sẻ và xử lý theo hàng đợi nên có thể phản hồi chậm hơn khi nhiều người dùng cùng lúc. Nếu muốn phản hồi nhanh 1-3 giây, bạn có thể nhập API riêng trong Cài đặt AI.

### Làm mới dữ liệu

Bấm nút "Làm mới" để tải lại lịch học hoặc bảng điểm mới nhất từ cổng trường. Nên làm mới thủ công trước ngày thi hoặc đợt đăng ký học phần.

### Menu ở khay hệ thống

Chuột phải vào tray icon để mở menu:

- **Khởi động cùng Windows**: Tự chạy khi mở máy
- **Xoá dữ liệu lịch**: Xoá lịch đã lưu (dùng khi lịch bị lệch)
- **Đăng xuất**: Đăng xuất và xóa toàn bộ cookie, lịch, bảng điểm, lịch sử chat của tài khoản
- **Xem nhật ký**: Mở file log để kiểm tra khi gặp lỗi
- **Giới thiệu**: Xem phiên bản và thông tin tác giả
- **Tự động kiểm tra cập nhật**: Bật/tắt tự kiểm tra bản mới (mặc định bật)
- **Thoát**: Đóng hẳn ứng dụng

## FAQ

**Q: Ứng dụng có miễn phí không?**  
A: Có, miễn phí và mã nguồn mở theo giấy phép MIT.

**Q: Ứng dụng có lưu mật khẩu không?**  
A: Không. Ứng dụng chỉ lưu cookie phiên được mã hóa trên máy của bạn, không lưu mật khẩu.

**Q: Trợ lý học tập AI có gửi thông tin cá nhân hay mật khẩu không?**  
A: Không. Ứng dụng chỉ gửi câu hỏi và phần lịch/điểm cần thiết khi bạn bật chia sẻ dữ liệu học vụ. Mật khẩu, cookie, mã sinh viên và thông tin định danh cá nhân (họ tên, CCCD, số điện thoại, email...) không được gửi đi.

**Q: Tại sao thỉnh thoảng phải đăng nhập lại?**  
A: Cookie phiên của cổng sinh viên UNETI có thời hạn. Khi phiên hết hạn thì cần đăng nhập lại để tải dữ liệu mới.

**Q: Server AI mặc định phản hồi hơi chậm thì làm sao?**  
A: Server mặc định dùng tài nguyên GPU chia sẻ nên xử lý tuần tự theo hàng đợi. Bạn có thể bấm biểu tượng cài đặt trong màn hình Trợ lý và chuyển sang dùng API riêng (OpenAI, Gemini, Groq, 9router hoặc Ollama chạy cục bộ) để phản hồi nhanh hơn.

**Q: Ứng dụng có dùng offline được không?**  
A: Có. Lịch đã lưu dùng được trong tối đa 30 ngày (quá 6 giờ sẽ hiện cảnh báo để bạn nhớ làm mới). Khi có mạng lại và phiên còn hạn, app sẽ tự tải mới.

**Q: Dữ liệu lưu ở đâu?**  
A: `%APPDATA%/uneti-schedule-widget/`. Cookie, API key và lịch sử chat được bảo vệ bằng Windows Credential Manager hoặc cơ chế mã hóa `safeStorage` của hệ điều hành.

## Xử lý sự cố

### Không đăng nhập được

**Hiện tượng**: Bấm Đăng nhập nhưng không mở cửa sổ đăng nhập.

**Cách xử lý**:

1. Kiểm tra kết nối internet
2. Thử mở cổng sinh viên UNETI trên trình duyệt xem trang trường có vào được không
3. Tắt hẳn ứng dụng rồi mở lại
4. Chuột phải tray → Đăng xuất → Đăng nhập lại

### Lịch hoặc điểm bị sai / thiếu

**Hiện tượng**: Dữ liệu trong widget chưa khớp với cổng UNETI.

**Cách xử lý**:

1. Bấm nút "Làm mới" ở màn hình tương ứng (Lịch hoặc GPA)
2. Nếu lịch vẫn sai: Chuột phải tray → Xoá dữ liệu lịch → Làm mới lại
3. Kiểm tra log: Chuột phải tray → Xem nhật ký

### Chuyển tuần bị văng ra đăng nhập

**Nguyên nhân**: Cookie phiên đã hết hạn. Đăng nhập lại là dùng tiếp bình thường.

### Thông báo "Bạn đang Offline" không biến mất

1. Đợi 5-10 giây để ứng dụng nhận lại kết nối
2. Bấm nút "Làm mới"
3. Nếu vẫn còn, chuột phải tray → Thoát → Mở lại ứng dụng

### Không tự cập nhật được

**Nguyên nhân thường gặp**: mạng chập chờn, Windows Defender/antivirus chặn ghi file hoặc bộ cài tải về bị gián đoạn.

**Cách xử lý**:

1. Thoát hẳn ứng dụng
2. Tải bản mới nhất từ trang [Releases](https://github.com/hoaug-tran/uneti-schedule-app/releases)
3. Chạy bộ cài đè lên bản cũ (không cần gỡ trước)

### Không tự khởi động cùng Windows

1. Chuột phải tray → Tắt "Khởi động cùng Windows"
2. Đợi 2 giây rồi bật lại
3. Khởi động lại máy để kiểm tra

> [!WARNING]
> Nếu vẫn gặp lỗi, bạn có thể mở [issue](https://github.com/hoaug-tran/uneti-schedule-app/issues) trên GitHub hoặc gửi email cho mình.

## Phát triển

### Công nghệ sử dụng

- Electron 44.x
- JavaScript (ES Modules)
- JSON để lưu lịch học, bảng điểm và cấu hình cục bộ
- Keytar và Electron `safeStorage` để mã hóa cookie, API key và lịch sử chat
- Lucide Icons & Vanilla CSS

### Chạy từ source

```bash
git clone https://github.com/hoaug-tran/uneti-schedule-app.git
cd uneti-schedule-app
npm ci
npm run dev
```

### Kiểm thử và Build

```bash
npm run check
npm test
npm run build -- --publish never
```

Bộ cài nằm trong `dist/`. Nội dung GitHub Release được tự trích xuất từ mục khớp version trong [CHANGELOG.md](CHANGELOG.md).

Tài liệu kỹ thuật bổ sung:
- Kiến trúc Trợ lý học tập AI: [ARCHITECTURE.md](docs/ai/ARCHITECTURE.md)
- Kiểm tra máy chủ cập nhật cục bộ: [TEST_UPDATE_SERVER.md](docs/TEST_UPDATE_SERVER.md)

## Giấy phép

MIT License - xem file [LICENSE](LICENSE).

## Liên hệ

**Trần Kính Hoàng (hoaug)**

- GitHub: [@hoaug-tran](https://github.com/hoaug-tran)
- Facebook: [hoaugtr](https://facebook.com/hoaugtr)
- Email: hi@trkhoang.com

---

Made with ❤️ by Trần Kính Hoàng - Sinh viên Trường Đại học Kinh tế - Kỹ thuật Công Nghiệp (UNETI).
