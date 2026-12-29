<div align="center">

# Widget lịch học UNETI

Lịch học, lịch thi và chuyện điểm số, ngay trên Windows. Viết bằng Rust, bộ cài 5,6 MB.

[![Release](https://img.shields.io/github/v/release/hoaug-tran/uneti-schedule-app?style=flat-square&color=16a34a)](https://github.com/hoaug-tran/uneti-schedule-app/releases/latest)
![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011-2563eb?style=flat-square)
[![MIT](https://img.shields.io/badge/License-MIT-555?style=flat-square)](LICENSE)

**[Tải bản mới nhất](https://github.com/hoaug-tran/uneti-schedule-app/releases/latest)**

[Cài đặt](#cài-đặt) | [Giao diện](#giao-diện) | [Sử dụng](#sử-dụng) | [Trợ lý AI](#trợ-lý-học-tập-ai) | [Phát triển](#phát-triển) | [English](README.en.md)

</div>

## Lưu ý & Từ chối trách nhiệm

> [!IMPORTANT]
> **TỪ CHỐI TRÁCH NHIỆM**
>
> Đây là dự án mã nguồn mở độc lập và **KHÔNG** trực thuộc, được ủy quyền hay liên kết với **Trường Đại học Kinh tế - Kỹ thuật Công nghiệp (UNETI)**.
>
> Ứng dụng hoạt động bằng cách truy cập cổng thông tin sinh viên bằng phiên đăng nhập của bạn để tải lịch và kết quả học tập. Người dùng tự chịu trách nhiệm khi sử dụng. Tác giả không chịu trách nhiệm về bất kỳ lỗi hiển thị, lỡ lịch học/thi hay các vấn đề khác phát sinh từ việc sử dụng phần mềm.

## Giới thiệu

Widget này mình viết để theo dõi lịch học UNETI cho tiện. Thay vì mỗi lần xem lịch lại phải mở trình duyệt và đăng nhập cổng sinh viên, mình có thể mở ngay từ khay hệ thống. Lịch đã lưu vẫn xem được khi mất mạng hoặc khi trang của trường gặp sự cố.

Ngoài lịch học và lịch thi, ứng dụng có bảng điểm, chi tiết học phần, mô phỏng GPA và trợ lý AI để hỏi về dữ liệu học tập hoặc quy chế UNETI. Lịch được làm mới mỗi giờ, từ 6 giờ đến 24 giờ, khi ứng dụng đang chạy, có kết nối và phiên đăng nhập còn hiệu lực; bạn cũng có thể bấm **Làm mới** bất cứ lúc nào.

## Có gì trong widget?

- **Lịch học và lịch thi.** Xem theo tuần, nhận thông báo trước giờ học hoặc giờ thi khoảng 20 phút và xem lịch đã lưu khi mất mạng.
- **Bảng điểm và học phần.** Theo dõi GPA hệ 4, hệ 10, điểm thành phần và lịch sử học lại; các môn không tính GPA được tách riêng.
- **Kế hoạch GPA.** Thử điểm dự kiến, tính điểm thi cần đạt và tìm phương án cải thiện theo mục tiêu.
- **Trợ lý học tập AI.** Hỏi về lịch, điểm, tiến độ tín chỉ và quy chế UNETI; dùng máy chủ mặc định hoặc API riêng.

Có giao diện sáng/tối, tiếng Việt/tiếng Anh và tùy chọn khởi động cùng Windows. Khi bật tự cập nhật, ứng dụng kiểm tra phiên bản mới mỗi 6 giờ.

## Nhẹ hơn bản 1.9

Bản 1.9 chạy trên Electron nên phải mang theo cả một trình duyệt. Bản 2.0 viết lại bằng Rust và tự vẽ giao diện bằng GPU.

| | 1.9 (Electron) | 2.0 (Rust) |
| --- | --- | --- |
| Bộ cài | 117 MB | 5,6 MB |
| Dung lượng sau khi cài | 376 MB | 19 MB |
| RAM khi đang mở | 273 MB | khoảng 90 MB |
| RAM khi ẩn dưới khay | 271 MB | 19 - 51 MB |
| Thời gian mở | 0,9 giây | 0,4 giây |
| Số tiến trình | 4 | 1 |

<sub>Đo trên một laptop Ryzen 9 5900HX, Windows 11, RAM tính theo bộ nhớ riêng của tiến trình. Lần mở đầu tiên sau khi bật máy chậm hơn, khoảng 0,7 - 1,1 giây. Máy khác sẽ cho số khác.</sub>

## Giao diện

<p align="center">
  <a href="assets/img/regular.png"><img src="assets/img/regular.png" width="48%" alt="Lịch học theo tuần" /></a>
  <a href="assets/img/exam.png"><img src="assets/img/exam.png" width="48%" alt="Lịch thi" /></a>
  <br />
  <sub>Lịch học và lịch thi</sub>
</p>

<p align="center">
  <a href="assets/img/gpa.png"><img src="assets/img/gpa.png" width="48%" alt="Bảng điểm và GPA" /></a>
  <a href="assets/img/course-detail.png"><img src="assets/img/course-detail.png" width="48%" alt="Chi tiết học phần" /></a>
  <br />
  <sub>Bảng điểm và chi tiết học phần</sub>
</p>

<p align="center">
  <a href="assets/img/aim.png"><img src="assets/img/aim.png" width="48%" alt="Mô phỏng GPA" /></a>
  <a href="assets/img/suggest.png"><img src="assets/img/suggest.png" width="48%" alt="Gợi ý cải thiện" /></a>
  <br />
  <sub>Mô phỏng GPA và gợi ý môn cần cải thiện</sub>
</p>

## Cài đặt

Ứng dụng hỗ trợ **Windows 10/11 (64-bit)**.

1. Tải file `.exe` ở [bản mới nhất](https://github.com/hoaug-tran/uneti-schedule-app/releases/latest).
2. Chạy bộ cài và làm theo hướng dẫn.
3. Mở ứng dụng và đăng nhập bằng tài khoản UNETI.

> [!IMPORTANT]
> Lần đầu cần internet để đăng nhập. Sau đó bạn có thể xem lịch đã lưu khi mất mạng, tối đa 30 ngày.

> [!NOTE]
> Bộ cài hiện chưa có chữ ký số nên Windows có thể hiển thị tên nhà phát hành là "Unknown Publisher". Chỉ tải từ trang Releases của project và kiểm tra đúng phiên bản trước khi cài.

> [!NOTE]
> Ứng dụng dùng Microsoft Edge WebView2 chỉ để mở trang đăng nhập UNETI. WebView2 có sẵn trên Windows 11 và phần lớn máy Windows 10. Nếu máy chưa có, ứng dụng sẽ báo khi đăng nhập kèm đường dẫn tải của Microsoft.

### Nâng cấp từ bản 1.9

Bản 2.0 cài cho từng người dùng và không cần quyền quản trị. Lần đầu mở, ứng dụng chép phiên đăng nhập, lịch, bảng điểm, lịch sử trò chuyện, API key và cài đặt từ bản cũ, rồi gỡ bản cũ. Nếu bản cũ được cài cho mọi người dùng, Windows sẽ hỏi quyền quản trị một lần để gỡ; bạn có thể từ chối và tự gỡ sau.

Dữ liệu của bản cũ được giữ đến lần cập nhật kế tiếp hoặc đến khi bạn đăng xuất.

## Sử dụng

### Đăng nhập và xem lịch

Bấm **Đăng nhập** để mở trang đăng nhập của UNETI, rồi nhập tài khoản và mật khẩu cổng sinh viên như bình thường.

> [!NOTE]
> Bạn nhập mật khẩu trên trang đăng nhập UNETI. Ứng dụng chỉ lưu cookie phiên, mã hóa bằng Windows DPAPI theo tài khoản Windows của bạn.

Sau khi đăng nhập, lịch sẽ tự động hiển thị. Dùng nút **Trước** và **Sau** để chuyển tuần, **Hiện tại** để về tuần này.

Bấm **Làm mới** để lấy lịch mới nhất từ cổng trường. Dù ứng dụng có tự đồng bộ, bạn vẫn nên kiểm tra lại trước ngày thi hoặc những buổi học quan trọng.

Bấm ra ngoài hoặc bấm **Thu nhỏ** thì ứng dụng ẩn xuống khay hệ thống và vẫn chạy để nhắc lịch. Bấm vào biểu tượng ở khay để mở lại đúng chỗ đang xem. Nhấn `Esc` để quay lại màn hình trước, `Ctrl+W` để ẩn cửa sổ.

### Bảng điểm và kế hoạch GPA

1. Bấm nút **GPA** trên thanh điều hướng.
2. Ứng dụng tự động tải kết quả học tập chính thức từ trang sinh viên UNETI và tính toán GPA hệ 4, hệ 10 (theo kỳ và toàn khóa). Kỳ đang học được tự động nhận diện và hiển thị số tín chỉ đăng ký cùng danh sách môn chờ điểm thi.
3. **Chọn mục tiêu**: Chọn xếp loại mong muốn (**Xuất sắc ≥ 3.60**, **Giỏi ≥ 3.20**, **Khá ≥ 2.50**).
4. **Gợi ý tự động**: Bấm **Gợi ý tự động**, ứng dụng chọn phương án cần nâng ít môn lên điểm A nhất trong các phương án được xét để đạt xếp loại mục tiêu.
5. **Mô phỏng tùy chỉnh**: Bạn có thể tự chọn mục tiêu (A, B+, B, C, D) cho từng môn ở cột **Mục tiêu**, hoặc gõ thẳng điểm số vào ô **Dự kiến**. Sửa ô này thì ô kia và bảng tổng kết GPA phía trên đổi theo. Bấm **Xóa điểm dự kiến** để quay về điểm thực tế.
6. Các môn không tính GPA (như Thể dục, Quốc phòng, kiểm tra Tiếng Anh đầu vào TOEIC...) được nhận diện và tự phân loại riêng, không ảnh hưởng đến điểm tích lũy.

**Xem chi tiết học phần.**

Bấm vào tên học phần trong bảng điểm để xem điểm thành phần, điểm tổng kết và lịch sử các lần học. Bạn có thể tính điểm thi tối thiểu cần đạt để được D, C, B, B+ hoặc A, hoặc nhập điểm dự kiến để thử kết quả.

Môn lý thuyết hoặc kết hợp tính theo công thức `0.4 × Quá trình + 0.6 × Thi`; môn thực hành tính trung bình cộng các đầu điểm. Các phép mô phỏng chỉ thực hiện trên máy, không thay đổi điểm chính thức trên cổng sinh viên.

### Các tùy chọn ở khay hệ thống

Chuột phải vào biểu tượng khay hệ thống để mở menu:

- **Khởi động cùng Windows**: Tự động chạy khi khởi động máy
- **Xoá dữ liệu lịch**: Xoá lịch đã lưu (dùng khi lịch bị lỗi)
- **Đăng xuất**: Đăng xuất và xoá phiên đăng nhập, lịch, bảng điểm, lịch sử trò chuyện và API key trên máy
- **Xem nhật ký**: Mở file nhật ký để tìm nguyên nhân khi có lỗi. Nhật ký được giữ 7 ngày
- **Giới thiệu**: Người viết, trang GitHub và email liên hệ
- **Tự động kiểm tra cập nhật**: Báo khi có phiên bản mới (mặc định bật)
- **Thoát**: Thoát ứng dụng

## Trợ lý học tập AI

Bạn có thể mở trợ lý bằng biểu tượng trò chuyện cạnh nút **GPA**. Trợ lý sử dụng dữ liệu học vụ của bạn để trả lời các câu hỏi về lịch, điểm, tiến độ học tập và quy chế UNETI. Bạn có thể hỏi bằng tiếng Việt có dấu, không dấu hoặc tiếng Anh.

Ví dụ:

- “Mai học gì, phòng nào?”
- “Ngành mình còn thiếu bao nhiêu tín chỉ?”
- “Cải thiện hai môn này lên B+ thì GPA được bao nhiêu?”
- “Kỳ này toàn B+ thì có lên được 3.2 không?”
- “Điểm rèn luyện kỳ trước của mình?”
- “Học lại thể dục có bị hạ bằng không?”
- “Quá trình 7 thì thi mấy để được B?”
- “Mình vắng mấy buổi rồi, có bị cấm thi không?”
- “Kỳ trước mình có đủ điều kiện học bổng không?”

Trợ lý tra cứu lịch, điểm, điểm danh, tiến độ tín chỉ theo ngành, chuyên ngành và khóa; mô phỏng nhiều môn hoặc cả học kỳ; tính điểm thi cần đạt và phân tích kết quả học tập. Kho quy định gồm Quyết định 832 và các tài liệu công khai của Trường về điểm rèn luyện, học bổng, miễn giảm học phí, kỷ luật, thủ tục và thư viện.

<p align="center">
  <a href="assets/img/ai-assistant.png"><img src="assets/img/ai-assistant.png" width="80%" alt="Trợ lý học tập AI và lịch sử trò chuyện" /></a>
</p>

**Số liệu và nguồn trả lời**

Câu hỏi thông dụng bằng tiếng Việt về lịch, điểm, điểm danh, tín chỉ và mô phỏng GPA được ứng dụng trả lời trực tiếp từ dữ liệu, không gửi tới model. Quy định thường gặp được trả lời theo nội dung văn bản kèm nguồn. Các phép tính GPA, điểm dự kiến và tín chỉ được thực hiện bằng công cụ của ứng dụng, thay vì để model tự tính. Trợ lý sử dụng 11 công cụ chỉ đọc để lấy dữ liệu, chạy mô phỏng và tra cứu quy chế.

Ứng dụng đối chiếu số liệu trong câu trả lời với kết quả công cụ. Khi phát hiện lệch, trợ lý thử sửa hoặc trả dữ liệu tính toán trực tiếp. Quy chế có thể kèm tài liệu nguồn, điều khoản và số trang nếu kho kiến thức có thông tin đó. AI vẫn có thể trả lời sai; nếu thiếu dữ liệu, hãy làm mới lịch hoặc bảng điểm rồi hỏi lại.

**Kết nối AI**

- **Máy chủ mặc định:** không cần API key riêng. Máy chủ dùng chung GPU và xử lý theo hàng đợi nên thời gian trả lời có thể thay đổi.
- **API riêng:** dùng endpoint tương thích OpenAI, chẳng hạn OpenAI, Gemini, Groq, 9router qua API tương thích, hoặc Ollama trên máy. Nhập endpoint, model và API key nếu nhà cung cấp yêu cầu.

Vào **Cài đặt AI**, bấm **Kiểm tra kết nối** để xem trạng thái và độ trễ. API riêng có thể tính phí theo nhà cung cấp. Ollama cục bộ không cần API trả phí nhưng dùng tài nguyên máy của bạn.

<p align="center">
  <a href="assets/img/ai-settings.png"><img src="assets/img/ai-settings.png" width="72%" alt="Cài đặt kết nối AI" /></a>
</p>

## Dữ liệu và quyền riêng tư

Ứng dụng không lưu mật khẩu. Dữ liệu cục bộ nằm trong `%APPDATA%\com.hoaug.uneti.schedule\`.

**Dữ liệu trên máy**

- Cookie phiên, API key riêng và lịch sử trò chuyện được mã hóa bằng Windows DPAPI. Chỉ tài khoản Windows đã lưu mới giải mã được.
- Lịch, bảng điểm và hồ sơ sinh viên lấy từ cổng trường được lưu dạng JSON không mã hóa để xem khi mất mạng. Lịch sử trò chuyện lưu riêng theo từng tài khoản sinh viên.
- Đăng xuất sẽ thực hiện xóa cookie, lịch, bảng điểm, thông tin người dùng, lịch sử trò chuyện của tài khoản và API key đã lưu. Thao tác này không xóa dữ liệu mà nhà cung cấp AI bên ngoài đang giữ.

**Dữ liệu gửi đến AI**

- Khi bật chia sẻ, câu hỏi, ngữ cảnh trò chuyện và dữ liệu học vụ liên quan có thể được gửi đến dịch vụ AI đã chọn.
- Hồ sơ học vụ đưa vào AI loại bỏ họ tên, mã sinh viên, CCCD, số điện thoại, email và địa chỉ. Mật khẩu và cookie không được dùng làm ngữ cảnh cho model. Không nhập thông tin nhạy cảm vào câu hỏi.
- Khi tắt chia sẻ, câu hỏi không được gửi đến model; trợ lý chỉ tra cứu quy chế cục bộ hoặc thông báo cần bật chia sẻ. Lịch và điểm không được đưa vào ngữ cảnh AI.

Nếu dùng API bên ngoài, dữ liệu chịu chính sách xử lý và lưu trữ của nhà cung cấp. Chi tiết triển khai: [`assistant`](src/ai/assistant), [`chats.rs`](src/ai/assistant/chats.rs), [`secret.rs`](src/storage/secret.rs).

## Câu hỏi thường gặp

- **Ứng dụng có miễn phí không?**

  Có, hoàn toàn miễn phí và open-source.

- **Ứng dụng có lưu mật khẩu không?**

  Không. Ứng dụng chỉ lưu cookie session được mã hóa tại máy của bạn, không lưu mật khẩu.

- **Tại sao nhiều khi phải đăng nhập lại?**

  Cookie của trường (UNETI) với mỗi tài khoản của sinh viên có thời hạn. Khi hết hạn thì phải đăng nhập lại.

- **Lịch có chính xác không?**

  Lịch được lấy từ UNETI. Khi mất mạng hoặc không tải được dữ liệu mới, lịch đã lưu có thể chưa phản ánh thay đổi của trường; hãy đối chiếu cổng sinh viên khi cần.

- **Ứng dụng có hoạt động offline không?**

  Có. Ứng dụng có thể dùng lịch đã lưu trong tối đa 30 ngày; thời điểm cập nhật hiện ở góc dưới. Khi có mạng và phiên đăng nhập còn hiệu lực, ứng dụng sẽ thử tải dữ liệu mới.

- **Dữ liệu lưu ở đâu?**

  `%APPDATA%\com.hoaug.uneti.schedule\`. Cookie, API key và lịch sử trò chuyện được mã hóa bằng Windows DPAPI.

- **Gỡ ứng dụng có mất dữ liệu không?**

  Không, trừ khi bạn chọn xóa dữ liệu ứng dụng trong lúc gỡ. Khi chọn, lịch, bảng điểm, phiên đăng nhập, lịch sử trò chuyện và cài đặt đều bị xóa, kể cả phần còn lại của bản 1.9.

## Xử lý sự cố

**Không đăng nhập được**

Bấm nút Đăng nhập nhưng không mở cửa sổ đăng nhập.

1. Kiểm tra kết nối internet. Nếu ứng dụng báo thiếu WebView2, bấm vào thông báo để tải từ Microsoft
2. Kiểm tra xem cổng sinh viên UNETI có đăng nhập được trên trình duyệt không
3. Tắt ứng dụng đi và mở lại
4. Chuột phải vào biểu tượng khay hệ thống → Đăng xuất → Thử lại

**Lịch bị sai hoặc thiếu**

Lịch không khớp với trang web UNETI.

1. Bấm nút "Làm mới"
2. Nếu vẫn sai: Chuột phải vào biểu tượng khay hệ thống → Xoá dữ liệu lịch → Thử lại
3. Kiểm tra log: Chuột phải biểu tượng khay hệ thống → Xem nhật ký

**Chuyển tuần bị văng ra đăng nhập**

Khi chuyển tuần bấm nút Trước/Sau bị chuyển hướng về màn hình đăng nhập.

**Nguyên nhân**: Cookie hết hạn.

**Giải pháp**: Đăng nhập lại để ứng dụng tiếp tục tải dữ liệu từ cổng trường.

**Vẫn báo Offline dù đã có mạng**

Thông báo "Bạn đang Offline, lịch có thể không là mới nhất" không biến mất.

1. Đợi 5-10 giây
2. Bấm nút "Làm mới"
3. Khởi động lại ứng dụng
4. Nếu vẫn bị, chuột phải vào biểu tượng khay hệ thống → Thoát → Mở lại ứng dụng

**Ứng dụng không tự cập nhật / không thể cập nhật**

Ứng dụng không tự cập nhật phiên bản mới, hoặc đơn giản là không thể tự động cập nhật.

**Nguyên nhân có thể**:

- Kết nối mạng không ổn định
- Quyền ghi file bị chặn bởi antivirus / Windows Defender
- File cập nhật tải về không đúng chữ ký nên ứng dụng từ chối cài
- Lỗi trong ứng dụng hoặc bộ cài; xem nhật ký để xác định nguyên nhân

**Giải pháp**:

1. Thoát hoàn toàn ứng dụng
2. Truy cập trang [Releases](https://github.com/hoaug-tran/uneti-schedule-app/releases)
3. Tải và cài đặt **phiên bản mới nhất**
4. Cài đè lên bản cũ, không cần gỡ trước và không mất dữ liệu

> [!NOTE]
> Sau khi nâng cấp, ứng dụng có thể yêu cầu đăng nhập lại nếu phiên đã hết hạn hoặc định dạng dữ liệu lưu thay đổi.

**Ứng dụng không tự động khởi động**

Dù đã bật "Khởi động cùng Windows" nhưng không tự khởi động.

1. Chuột phải vào biểu tượng khay hệ thống → Tắt "Khởi động cùng Windows"
2. Đợi 2 giây
3. Chuột phải vào biểu tượng khay hệ thống → Bật lại
4. Khởi động lại máy để kiểm tra

> [!WARNING]
> Nếu vẫn gặp lỗi, vui lòng mở [issue](https://github.com/hoaug-tran/uneti-schedule-app/issues) trên GitHub.

## Phát triển

**Công nghệ:**

- Rust, giao diện vẽ bằng GPU qua Direct3D 11 với [GPUI](https://www.gpui.rs)
- WebView2 chỉ dùng cho trang đăng nhập UNETI
- JSON để lưu lịch và kết quả học tập, Windows DPAPI để mã hóa
- Lucide Icons

| Thư mục | Nội dung |
| --- | --- |
| `src/ui/` | Giao diện: lịch, bảng điểm, trợ lý và các thành phần dùng chung |
| `src/app/` | Khay hệ thống, đăng nhập, nhắc lịch, thông báo và cập nhật |
| `src/uneti/` | Đọc lịch, điểm từ cổng UNETI và lưu trên máy |
| `src/gpa/` | Tính GPA và kế hoạch GPA |
| `src/ai/` | Trợ lý học tập |
| `src/electron/` | Chép dữ liệu và gỡ bản 1.9 |
| `resources/` | Biểu tượng, bản dịch và kho kiến thức của trợ lý |
| `installer/` | Bộ cài NSIS |
| `scripts/release/` | Build bộ cài, ký và chuẩn bị bản phát hành |
| `scripts/smoke/` | Chạy thử giao diện với cổng UNETI giả lập |
| `scripts/ai-gateway.js` | Máy chủ AI mặc định, chạy bằng Node.js |

### Chạy từ mã nguồn

Cần Node.js 22.12.0 trở lên, [Rust](https://rustup.rs) và Visual Studio Build Tools có phần "Desktop development with C++". Phiên bản Rust được ghim trong `rust-toolchain.toml`. Để tạo bộ cài cần thêm [NSIS](https://nsis.sourceforge.io) 3.

```bash
git clone https://github.com/hoaug-tran/uneti-schedule-app.git
cd uneti-schedule-app
npm run dev
```

### Build

```bash
npm run build
```

Bộ cài nằm trong `dist/`.

### Kiểm tra

```bash
npm run lint
npm test
```

Kiểm tra giao diện, đăng nhập và trợ lý AI bằng cổng UNETI và model giả lập chạy trên máy:

```bash
cargo build --features ui-test
npm run test:smoke
```

Các file trong `tests/golden/` là kết quả của bản JavaScript 1.9.6, dùng để bảo đảm bản Rust tính giống hệt.

### Tài liệu

- [Kiến trúc ứng dụng](docs/ARCHITECTURE.md): các module, vòng đời cửa sổ, dữ liệu trên máy, nâng cấp từ 1.9
- [Kiến trúc Trợ lý học tập AI](docs/ai/ARCHITECTURE.md): công cụ, nguồn kiến thức, cách chạy gateway riêng
- [Phát hành](docs/RELEASE.md): khóa ký, GitHub Actions, các bước ra bản mới
- [Thử cập nhật trên máy](docs/TEST_UPDATE_SERVER.md)

## Giấy phép

MIT License - xem file [LICENSE](LICENSE).
