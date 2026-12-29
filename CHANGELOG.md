# Changelog

Các thay đổi được ghi theo phiên bản. Mô tả trên GitHub Release chỉ sử dụng nội
dung của phiên bản tương ứng trong file này.

## [2.0.0] - 2026-12-29

Phiên bản này viết lại toàn bộ ứng dụng bằng Rust, giao diện vẽ trực tiếp bằng GPU thay cho trình duyệt nhúng của Electron. Bố cục và các tính năng giữ nguyên.

### Hiệu năng

- Bộ cài giảm từ 117 MB còn 5,6 MB, dung lượng sau khi cài từ 376 MB còn 19 MB.
- RAM khi mở giảm từ khoảng 270 MB còn khoảng 90 MB. Khi ẩn xuống khay, ứng dụng giải phóng cửa sổ và còn khoảng 20 đến 50 MB.
- Mở nhanh gấp khoảng hai lần: từ 0,9 giây còn 0,4 giây.
- Chạy bằng một tiến trình thay vì bốn.

### Nâng cấp từ bản 1.9

- Bản 1.9 tự cập nhật lên 2.0 như các lần trước.
- Lần đầu mở, ứng dụng chép phiên đăng nhập, lịch, bảng điểm, lịch sử trò chuyện, API key và cài đặt từ bản cũ, rồi gỡ bản cũ.
- Nếu bản cũ được cài cho mọi người dùng, Windows hỏi quyền quản trị một lần để gỡ. Từ chối thì bản mới vẫn dùng bình thường.
- Nếu không đọc được lựa chọn chia sẻ dữ liệu với AI của bản cũ, ứng dụng đặt về tắt.
- Dữ liệu của bản cũ được xóa ở lần cập nhật kế tiếp hoặc khi đăng xuất.

### Cài đặt và cập nhật

- Cài cho từng người dùng, không cần quyền quản trị.
- WebView2 chỉ còn dùng cho trang đăng nhập UNETI. Nếu máy chưa có, ứng dụng báo và mở trang tải của Microsoft.
- Bản cập nhật phải có chữ ký đúng khóa của ứng dụng mới được cài.
- Bộ cài đã tải được dọn sau khi cập nhật xong.
- Gỡ ứng dụng sẽ xóa luôn mục khởi động cùng Windows. Nếu chọn xóa dữ liệu, dữ liệu còn lại của bản 1.9 cũng được xóa.

### Giao diện

- Các nhãn gọn hơn, bo góc nhẹ. Điểm chữ trong bảng điểm có cùng chiều rộng.
- Sinh viên chưa có điểm thấy dấu gạch thay cho GPA 0.00 và xếp loại Kém.
- Ứng dụng mở sẵn qua thứ Hai tự chuyển sang tuần mới.
- Bấm F11 không còn làm cửa sổ nhảy lên góc màn hình.
- Bấm Ctrl và dấu trừ không còn thu nhỏ giao diện.

### Dữ liệu và bảo mật

- Dữ liệu chuyển sang `%APPDATA%\com.hoaug.uneti.schedule`.
- Cookie, API key và lịch sử trò chuyện được mã hóa bằng Windows DPAPI.
- Cửa sổ đăng nhập không gọi được lệnh nào của ứng dụng.

## [1.9.6] - 2026-12-29

Phiên bản này bổ sung dữ liệu điểm danh và quy định của Trường cho Trợ lý học tập AI, sửa cách tính GPA tích lũy và lỗi làm mới ở màn hình GPA.

### Trợ lý học tập AI

- Ứng dụng trả lời các câu hỏi tiếng Việt thường gặp về lịch, điểm, điểm danh, giảng viên, tín chỉ và GPA bằng dữ liệu đã tải, không gọi model.
- Câu hỏi quy định thường gặp được trả lời theo nội dung văn bản và kèm nguồn.
- Bổ sung quy định về chuyên cần, cấm thi, kỳ thi phụ, khóa luận, chuyển ngành và học hai chương trình.
- Bổ sung quy định về điểm rèn luyện, học bổng, miễn giảm học phí, chuẩn đầu ra, học trực tuyến và kỷ luật.
- Bổ sung hướng dẫn phúc khảo, thủ tục hành chính, tài khoản sinh viên và thư viện.
- Sửa trích dẫn về bảo lưu, vắng thi và mức tín chỉ đăng ký theo Quyết định 832.
- Thêm công cụ điểm danh: số buổi và số tiết đã vắng, điểm chuyên cần, số tiết còn được vắng trước khi bị cấm thi.
- Hỏi lịch theo thứ, ngày, tuần hoặc tháng, trong khoảng tối đa một năm. Có thể đếm số buổi còn lại và tìm ngày trống.
- Tìm môn theo tên viết tắt, học kỳ, mức điểm hoặc điểm chữ. Có thể xem môn cao nhất, thấp nhất và môn đã học lại.
- Câu hỏi về học kỳ đã qua dùng điểm của học kỳ đó.
- Tính điểm thi cần đạt từ điểm quá trình, GPA khi học thêm tín chỉ và mức trung bình cần có để đạt hạng tốt nghiệp.
- Đối chiếu dữ liệu với mốc hạ bậc tốt nghiệp, cảnh báo học tập và điều kiện học bổng.
- Câu trả lời của model được đối chiếu thêm số tiền, tên giảng viên, phòng ban và thứ ngày. Khi tài liệu không đề cập, trợ lý báo chưa có thông tin.
- Câu hỏi tiếng Anh được trả lời bằng tiếng Anh.

### Kết quả học tập và kế hoạch GPA

- GPA tích lũy không tính học phần chưa đạt, theo cách tính của cổng UNETI. Trước đây GPA dự kiến và kế hoạch GPA bị thấp hơn khi còn môn nợ.
- Sửa lỗi nút làm mới ở màn hình GPA kẹt thông báo đang tải.
- Giữ lại mục tiêu, điểm dự kiến và chi tiết học phần đang mở sau khi làm mới.
- Đọc khoa, ngành và khóa học từ hồ sơ đã lưu lúc đăng nhập.

### Lịch học và thông báo

- Tuần không có buổi học hiển thị lịch trống thay vì báo chưa có dữ liệu.
- Thông báo nhắc lịch dùng ngôn ngữ đang chọn.

### Giao diện

- Hiển thị trạng thái kết nối AI bằng chữ. Trạng thái mất kết nối và lỗi khi trả lời được tách riêng.
- Sửa lỗi trạng thái kết nối AI kẹt ở bước kiểm tra.
- Thêm dòng nhắc kiểm tra lại thông tin phía trên ô nhập câu hỏi.
- Chuyển ghi chú về dữ liệu gửi đến AI từ dưới ô nhập vào cài đặt AI.
- Nhãn lịch học trực tuyến có màu riêng. Nút đăng xuất đổi theo ngôn ngữ đang chọn.

### Bảo mật và cập nhật

- AI gateway giới hạn 60 yêu cầu mỗi giờ cho một địa chỉ IP, giới hạn yêu cầu đọc trạng thái và ngắt kết nối nhận dữ liệu quá chậm.
- AI gateway chỉ báo sẵn sàng khi model đã có trong Ollama.
- Từ chối yêu cầu bỏ qua quy tắc của trợ lý trước khi gọi model.
- Cập nhật semver lên 7.8.6.

### Phát triển, kiểm thử và tài liệu

- Bổ sung test cho phần trả lời không qua model, câu hỏi quy định, điểm danh, GPA và AI gateway.
- Cập nhật README tiếng Việt, tiếng Anh và [tài liệu kiến trúc Trợ lý học tập AI](https://github.com/hoaug-tran/uneti-schedule-app/blob/v1.9.6/docs/ai/ARCHITECTURE.md).

## [1.9.5] - 2026-12-05

Phiên bản này mang đến Widget trợ lý học tập AI, màn hình chi tiết học phần và các công cụ theo dõi, mô phỏng GPA.

### Trợ lý học tập AI

- Tra cứu lịch học, lịch thi, kết quả học tập, điểm rèn luyện, tiến độ tín chỉ và quy chế UNETI.
- Hỏi tiếp trong cùng cuộc trò chuyện, mô phỏng nhiều môn hoặc cả học kỳ và lập kế hoạch theo GPA mục tiêu.
- Thêm thanh bên lưu lịch sử trò chuyện, cho phép mở lại hoặc xóa từng cuộc trò chuyện. Trong lúc chờ, bạn có thể theo dõi tiến trình, đọc câu trả lời theo luồng hoặc dừng yêu cầu.
- Kết nối máy chủ mặc định, API tương thích OpenAI hoặc Ollama. Kiểm tra trạng thái kết nối và xem độ trễ trong cài đặt AI.
- Tra cứu Quyết định 832 và tài liệu đào tạo kèm nguồn, số trang khi có dữ liệu. Kết hợp BM25F, cosine similarity và embedding tùy cấu hình, tổng hợp kết quả bằng Reciprocal Rank Fusion (RRF).
- Dùng 10 công cụ chỉ đọc để lấy và xử lý dữ liệu học vụ. Đối chiếu số liệu trong câu trả lời với kết quả công cụ; khi lệch, trợ lý thử sửa hoặc trả dữ liệu tính toán trực tiếp.
- Hiển thị Markdown trong trò chuyện bằng DOM thuần, không thực thi HTML từ model; chuẩn hóa ký hiệu `≥` và `≤`.

### Kết quả học tập và kế hoạch GPA

- Bấm vào tên học phần để xem điểm thành phần, điểm tổng kết và lịch sử các lần học. Có thể tính thử điểm thi cần đạt hoặc nhập điểm dự kiến ngay tại màn hình chi tiết.
- Tách cách tính điểm giữa học phần lý thuyết/kết hợp (40% quá trình, 60% thi) và học phần thực hành (trung bình cộng các đầu điểm hệ số 1).
- Gộp các lần học lại, học cải thiện theo học phần và sử dụng kết quả cao nhất khi tính GPA theo quy tắc đang triển khai từ Quyết định 832, Điều 11. Các lần học trước vẫn xem được trong chi tiết học phần.
- Thêm tín chỉ nợ, số môn đã cải thiện và tỷ lệ tín chỉ học lại để theo dõi điều kiện tại Điều 25. GPA mô phỏng không thay đổi điểm chính thức trên cổng sinh viên.
- Đồng bộ chương trình khung, học phần tương đương và thông tin ngành, khóa, chuyên ngành từ cổng UNETI. Chuẩn hóa dữ liệu để tránh đếm trùng học phần và phân biệt tín chỉ đăng ký, tín chỉ tích lũy, tín chỉ tính GPA với tín chỉ toàn chương trình.
- Tách các học phần Giáo dục thể chất, Giáo dục quốc phòng và an ninh (GDTC/GDQP) không tính GPA khi tổng hợp tiến độ học tập.

### Bảo mật và quyền riêng tư

- Thêm công tắc chia sẻ dữ liệu học vụ với AI. Khi tắt, trợ lý không đọc lịch, điểm hoặc gửi câu hỏi đến model; vẫn có thể tra cứu quy chế từ dữ liệu cục bộ.
- Chỉ sử dụng các trường thông tin học vụ cần thiết trong hồ sơ đưa vào ngữ cảnh AI; loại bỏ thông tin định danh trực tiếp khỏi hồ sơ này. Kiểm tra câu hỏi có chứa thông tin đăng nhập hoặc API key và che các chuỗi nhạy cảm phát hiện được trong phản hồi.
- Mã hóa API key bằng `safeStorage`; lưu lịch sử chat riêng theo tài khoản và mã hóa khi hệ thống hỗ trợ. Nếu `safeStorage` không khả dụng, lịch sử chat có thể được lưu cục bộ không mã hóa và ứng dụng hiển thị trạng thái bảo vệ tương ứng.
- Cô lập phiên trò chuyện theo tài khoản, hủy yêu cầu đang chạy khi phiên thay đổi và dọn lịch sử AI cùng API key đã lưu khi đăng xuất.
- Bổ sung xác thực nguồn gửi và tham số IPC cho các kênh AI, giới hạn endpoint HTTPS khi truy cập cổng UNETI. AI gateway chỉ kết nối Ollama qua loopback, có danh sách công cụ được phép, giới hạn tốc độ và hàng đợi.

### Phát triển, kiểm thử và tài liệu

- Bổ sung unit test và test hồi quy cho hội thoại nhiều lượt, mô phỏng GPA, tra cứu quy chế, nhà cung cấp AI, streaming, lưu lịch sử, quyền chia sẻ dữ liệu và cô lập phiên.
- Thêm bộ golden test và smoke test giao diện Electron với dữ liệu mô phỏng, bao gồm lịch sử chat, cài đặt AI, giao diện sáng/tối, chuyển ngôn ngữ và xử lý nội dung không an toàn.
- Thêm AI gateway cho Ollama, bộ dữ liệu, script tạo dữ liệu huấn luyện và Modelfile cho model cục bộ.
- Cập nhật README tiếng Việt và tiếng Anh, ảnh giao diện, cùng [tài liệu kiến trúc Trợ lý học tập AI](https://github.com/hoaug-tran/uneti-schedule-app/blob/v1.9.5/docs/ai/ARCHITECTURE.md).

### Bảo mật và cập nhật

- Cập nhật Electron lên 44.12.1, electron-builder lên 26.18.0 và electron-updater lên 6.8.11; đồng bộ các bản vá bảo mật và lockfile của npm, pnpm.
- Đồng bộ thông tin phiên bản và hoàn thiện cấu hình build cho bản phát hành mới.

## [1.9.4] - 2026-10-16

### Đăng nhập và dữ liệu tài khoản

- Ngăn nhiều lần bấm Đăng nhập tạo các phiên đăng nhập chồng nhau. Khi đóng cửa sổ đăng nhập hoặc Đăng xuất, yêu cầu đang chạy được hủy.
- Chỉ thông báo đăng nhập thành công khi cookie và hồ sơ đã được lưu. Nếu lưu thất bại, ứng dụng dọn dữ liệu của lần đăng nhập đó và báo lỗi để bạn thử lại.
- Gắn dữ liệu lịch và kết quả học tập đã lưu với từng tài khoản. Kết quả trả về từ phiên cũ không được ghi đè dữ liệu của tài khoản vừa đăng nhập.
- Khi Đăng xuất, xóa cookie, dữ liệu đăng nhập trong trình duyệt, lịch, kết quả học tập và các bản sao lưu liên quan. Nếu không xóa được, ứng dụng báo lỗi thay vì thông báo thành công.
- Lưu cookie bằng Windows Credential Manager hoặc cơ chế mã hóa của hệ điều hành. Dữ liệu theo định dạng mã hóa cũ được chuyển đổi khi lưu thành công.

### Lịch học và thông báo

- Thay dữ liệu lịch đã lưu bằng dữ liệu đầy đủ nhận từ API, tránh giữ lại buổi học đã bị xóa hoặc thay đổi ở những tuần khác.
- Hiển thị cảnh báo khi lịch đã lưu quá 6 giờ. Bạn vẫn có thể xem lịch khi mất mạng và nhấn Làm mới khi có kết nối; dữ liệu quá 30 ngày không được dùng làm cache.
- Phân biệt làm mới thành công, dùng dữ liệu đã lưu và phiên đăng nhập hết hạn. Không báo làm mới thành công khi không lấy được dữ liệu mới.
- Tính ngày, tuần học và giờ nhắc lịch theo múi giờ Việt Nam, kể cả khi máy sử dụng múi giờ khác. Hủy nhắc lịch đang chờ sau khi Đăng xuất.

### Điểm và kế hoạch GPA

- Kiểm tra dữ liệu đầu vào của công cụ GPA: điểm, số tín chỉ, mục tiêu và số lượng môn phải nằm trong giới hạn được hỗ trợ; từ chối giá trị không hợp lệ.
- Giữ các quy tắc tính điểm, học lại và môn chưa có điểm. Với ký hiệu điểm hành chính từ API, dùng điểm số hợp lệ đi kèm để tính thay vì từ chối toàn bộ bảng điểm.
- Chuyển tính toán kế hoạch GPA sang worker riêng, có giới hạn hàng đợi và thời gian xử lý để tránh chặn luồng chính của ứng dụng.
- Dọn event listener khi rời màn hình GPA để không tích lũy sau nhiều lần sửa điểm hoặc mở lại màn hình.

### Giao diện

- Bổ sung điều khiển danh sách chọn bằng các phím mũi tên, Home, End, Enter, Space và Escape; trả focus về nút mở khi đóng danh sách.
- Điều chỉnh bố cục và vùng cuộn cho cửa sổ nhỏ, giới hạn kích thước cửa sổ theo vùng hiển thị của màn hình.
- Dùng font có sẵn trên máy để giao diện không cần tải font qua mạng. Bổ sung trạng thái focus và hỗ trợ chế độ tương phản cao.
- Hiển thị nội dung từ API dưới dạng văn bản đã escape để dữ liệu không bị diễn giải thành HTML.

### Bảo mật và cập nhật

- Nâng Electron lên 44.7.2, electron-builder lên 26.15.3 và electron-updater lên 6.8.9; cập nhật các dependency liên quan và đồng bộ lockfile.
- Kiểm tra domain, thời hạn token và origin của API; không chuyển tiếp cookie qua redirect sang địa chỉ khác.
- Kiểm tra cửa sổ gửi IPC, main frame và tham số đầu vào; chặn điều hướng, popup và yêu cầu quyền không được phép. Áp dụng Content Security Policy và sandbox cho cửa sổ đăng nhập.
- Che thông tin nhạy cảm trong log; giới hạn dung lượng và thời gian lưu log. Ghi JSON qua file tạm rồi đổi tên; truyền lỗi lưu dữ liệu lên nơi gọi để xử lý.
- Kiểm tra cập nhật độc lập với trạng thái đăng nhập. Thay đổi thiết lập tự cập nhật có hiệu lực trong lúc ứng dụng đang chạy; không tạo thêm biểu tượng khay hệ thống.
- Hủy tải cập nhật khi cần và hoàn tất dọn tài nguyên trước khi thoát hoặc cài bản mới. Không đề xuất hạ phiên bản.
- Tiếp tục hỗ trợ phát hành và tự cập nhật bằng bộ cài chưa ký. Đối chiếu kích thước và SHA-512 của file tải về với metadata cập nhật.

### Build và phát hành

- Tự tạo mô tả GitHub Release từ riêng mục khớp version trong CHANGELOG.md. Dừng build nếu mục này thiếu, rỗng hoặc trùng; không dùng lại mô tả cũ.
- Thay script sửa latest.yml bằng bước xác minh version, tên bộ cài, kích thước, SHA-512 và blockmap sau build.
- CI chạy npm ci để cài dependency, kiểm tra cú pháp, test, kiểm tra dependency và build trên push main/dev hoặc pull request; chỉ push main mới chạy bước phát hành.
- Thêm test hồi quy cho đăng nhập, phiên tài khoản, lưu trữ, GPA, nhắc lịch và cách lấy nội dung phát hành từ changelog.

## [1.9.3] - 2026-10-02

- Bản phát hành 1.9.3. Xem các ghi chú đã công bố trên GitHub Release của phiên bản này.
