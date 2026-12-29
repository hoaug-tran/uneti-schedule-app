# Kiến trúc ứng dụng

Tài liệu này dành cho người muốn đọc hoặc sửa mã nguồn. Phần trợ lý AI có [tài liệu riêng](ai/ARCHITECTURE.md).

Ứng dụng là một file `.exe` viết bằng Rust, chạy trong một tiến trình. Giao diện vẽ bằng GPU qua Direct3D 11 với [GPUI](https://www.gpui.rs). WebView2 chỉ được mở khi đăng nhập, vì trang đăng nhập là của UNETI.

## Mục lục

1. [Các module](#1-các-module)
2. [Giao diện và phần chạy nền](#2-giao-diện-và-phần-chạy-nền)
3. [Vòng đời cửa sổ](#3-vòng-đời-cửa-sổ)
4. [Đăng nhập và tải dữ liệu](#4-đăng-nhập-và-tải-dữ-liệu)
5. [Dữ liệu trên máy](#5-dữ-liệu-trên-máy)
6. [Nâng cấp từ bản 1.9](#6-nâng-cấp-từ-bản-19)
7. [Cập nhật](#7-cập-nhật)
8. [Kiểm thử](#8-kiểm-thử)

## 1. Các module

```mermaid
flowchart TD
    UI[ui: màn hình và thành phần dùng chung] --> APP[app: khay, đăng nhập, nhắc lịch, cập nhật]
    UI --> GPA[gpa: tính GPA]
    UI --> AI[ai: trợ lý]
    APP --> AI
    APP --> UNETI[uneti: cổng sinh viên]
    APP --> ELECTRON[electron: dữ liệu bản 1.9]
    AI --> UNETI
    AI --> GPA
    UNETI --> GPA
    ELECTRON --> UNETI
    UNETI --> STORAGE[storage: file và mã hóa]
    ELECTRON --> STORAGE
```

| Module | Việc làm |
| --- | --- |
| `src/ui/` | Lịch, bảng điểm, trợ lý, thông báo trong cửa sổ, giao diện sáng và tối |
| `src/app/` | Khay hệ thống, cửa sổ đăng nhập, nhắc lịch, khởi động cùng Windows, cập nhật |
| `src/uneti/` | Gọi API của cổng UNETI, đổi phản hồi thành lịch và bảng điểm |
| `src/gpa/` | Thang điểm, GPA, điểm thi cần đạt và kế hoạch cải thiện. Không đọc file, không gọi mạng |
| `src/ai/` | Trợ lý học tập |
| `src/storage/` | Ghi JSON an toàn, cài đặt, mã hóa bằng Windows DPAPI |
| `src/electron/` | Đọc dữ liệu bản 1.9 rồi gỡ bản đó |
| `src/core/` | Ngày giờ, bản dịch, nhật ký, lỗi và cấu hình dùng chung |

## 2. Giao diện và phần chạy nền

GPUI vẽ và nhận thao tác trên luồng chính. Gọi mạng, nhắc lịch và cập nhật chạy trên Tokio.

`Backend` giữ các dịch vụ và được chuyển cho cả hai phía. Phần chạy nền báo về giao diện bằng `Event` qua một kênh duy nhất; `ui::handle` nhận và chuyển tới đúng màn hình. Phần chạy nền không gọi thẳng vào giao diện.

| Việc định kỳ | Chu kỳ |
| --- | --- |
| Làm mới lịch | 1 giờ một lần, từ 6 giờ đến 24 giờ |
| Giữ phiên đăng nhập | 15 phút |
| Kiểm tra buổi học sắp tới | 2 phút, báo trước tối đa 20 phút |
| Kiểm tra phiên bản mới | 6 giờ |

Ứng dụng cũng làm mới lịch khi máy thức dậy sau chế độ ngủ.

## 3. Vòng đời cửa sổ

```mermaid
stateDiagram-v2
    [*] --> Awake: mở ứng dụng
    Awake --> Hidden: bấm ra ngoài, Thu nhỏ hoặc Ctrl+W
    Hidden --> Awake: mở lại từ khay
    Hidden --> Asleep: sau 30 giây
    Asleep --> Awake: tạo lại cửa sổ
```

Khi ẩn quá 30 giây, ứng dụng hủy cửa sổ và trả lại bộ nhớ đồ họa. RAM giảm từ khoảng 90 MB còn 19 - 51 MB, tùy dữ liệu đã mở. Màn hình đang xem và câu đang gõ dở được giữ trong các entity của GPUI, nên mở lại vẫn đúng chỗ cũ.

Mỗi lúc chỉ có một ứng dụng chạy. Mở lần thứ hai sẽ gọi cửa sổ đang có. Bộ cài dùng tham số `--quit` để yêu cầu ứng dụng thoát trước khi thay file.

## 4. Đăng nhập và tải dữ liệu

1. `app::login` mở trang đăng nhập UNETI trong một cửa sổ WebView2 riêng. Cửa sổ này chỉ đi được tới các trang HTTPS của UNETI và không gọi được chức năng nào của ứng dụng.
2. Sau khi đăng nhập, ứng dụng lấy cookie phiên cùng hồ sơ sinh viên rồi đóng cửa sổ. Mật khẩu không đi qua mã của ứng dụng.
3. `uneti::api` gọi các endpoint trong danh sách cố định, chờ tối đa 15 giây.
4. Kết quả được đổi sang định dạng riêng và lưu lại để xem khi mất mạng.

Mỗi lần đăng nhập, đăng xuất hoặc xóa lịch, `Session` chuyển sang thế hệ mới. Yêu cầu còn chạy từ thế hệ trước bị hủy, nên dữ liệu của tài khoản cũ không ghi đè lên tài khoản mới.

## 5. Dữ liệu trên máy

Thư mục chính là `%APPDATA%\com.hoaug.uneti.schedule\`.

| File | Nội dung | Mã hóa DPAPI |
| --- | --- | --- |
| `config.json` | Cài đặt và kết nối AI | Chỉ API key |
| `store\cookies.dat` | Cookie phiên | Có |
| `store\ai-chats.json` | Lịch sử trò chuyện, tách theo tài khoản | Có |
| `store\user.json` | Hồ sơ sinh viên | Không |
| `store\schedules.json` | Lịch học, lịch thi | Không |
| `store\academic-results.json` | Bảng điểm, điểm danh, chương trình khung | Không |
| `logs\` | Nhật ký 7 ngày gần nhất | Không, đã che token và khóa |

Dữ liệu của trang đăng nhập nằm ở `%LOCALAPPDATA%\com.hoaug.uneti.schedule\browser\`.

Lịch đã lưu được đánh dấu cũ sau 6 giờ và không dùng nữa sau 30 ngày.

## 6. Nâng cấp từ bản 1.9

`app::upgrade` chạy mỗi lần mở ứng dụng:

1. Tìm hồ sơ của bản 1.9. Không có thì bỏ qua.
2. Chép phiên đăng nhập, lịch, bảng điểm, lịch sử trò chuyện, API key và cài đặt. Dữ liệu mã hóa của bản cũ được giải mã rồi mã hóa lại. Mục nào bản 2.0 đã có thì giữ nguyên.
3. Chép xong mới gỡ bản cũ. Nếu bước chép lỗi, bản cũ được giữ lại và lần mở sau thử tiếp.
4. Bản cũ cài cho mọi người dùng cần quyền quản trị để gỡ. Windows hỏi một lần; từ chối thì ứng dụng không hỏi lại.
5. Xóa hồ sơ cũ ở lần cập nhật kế tiếp, khi bản cũ đã được gỡ.

## 7. Cập nhật

Bộ cài NSIS cài cho từng người dùng vào `%LOCALAPPDATA%\Programs\UNETI Schedule Widget`, không cần quyền quản trị.

Mỗi bản phát hành có hai file mô tả cập nhật:

- `latest.yml` cho bản 1.9, kiểm tra bằng SHA-512.
- `latest.json` cho bản 2.0 trở lên, có chữ ký minisign.

Từ 2.0, ứng dụng kiểm chữ ký của bộ cài bằng khóa công khai đóng sẵn trong file chạy. Số phiên bản cũng nằm trong phần được ký, nên không thể lấy bộ cài cũ giả làm bản mới. File sai chữ ký không được chạy.

Cách ký và ra bản mới: [RELEASE.md](RELEASE.md).

## 8. Kiểm thử

| Loại | Nơi | Kiểm tra |
| --- | --- | --- |
| Unit test Rust | Cạnh mã nguồn | Từng module |
| Golden | `tests/golden/` | Kết quả GPA, lịch và trợ lý giống bản JavaScript 1.9.6 |
| Smoke | `scripts/smoke/` | Mở ứng dụng thật với cổng UNETI và model giả lập: đăng nhập, xem lịch, tính điểm, hỏi trợ lý, đăng xuất |
| Node | `test/` | Script phát hành và gateway AI |

Các biến dưới đây chỉ có tác dụng trong bản debug:

| Biến | Tác dụng |
| --- | --- |
| `UNETI_TEST_USER_DATA` | Đổi thư mục dữ liệu |
| `UNETI_TEST_SERVER` | Dùng cổng UNETI giả lập, dạng `127.0.0.1:port` |
| `UNETI_UNATTENDED` | Không hiện thông báo Windows, không tự ẩn khi bấm ra ngoài |
| `UNETI_SLEEP_DELAY_MS` | Đổi thời gian chờ trước khi hủy cửa sổ |
| `UNETI_BROWSER_ARGS` | Tham số thêm cho WebView2 |
| `UNETI_UPDATE_ENDPOINT` | Đổi địa chỉ `latest.json` |
| `UNETI_ELECTRON_PROFILE` | Đường dẫn hồ sơ bản 1.9 cần chép |

> [!WARNING]
> Bản release chạy trên máy đang dùng 1.9 sẽ chép dữ liệu thật rồi gỡ bản đó. Khi phát triển hãy dùng `npm run dev`; thử bộ cài thì dùng Windows Sandbox hoặc máy ảo.
