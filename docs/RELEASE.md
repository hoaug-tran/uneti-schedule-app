# Phát hành

Mỗi lần có commit mới trên `main`, GitHub Actions kiểm tra, build, ký và tạo GitHub Release. Phiên bản lấy từ `Cargo.toml`, mô tả lấy từ mục cùng phiên bản trong [CHANGELOG.md](../CHANGELOG.md).

## Ra một phiên bản mới

1. Đổi `version` trong `Cargo.toml` rồi chạy `cargo check` để cập nhật `Cargo.lock`.
2. Viết mục `## [<version>] - <ngày>` trong `CHANGELOG.md`. Thiếu mục này thì bước ký dừng lại.
3. Chạy các lệnh ở mục **Kiểm tra** trong [README](../README.md#kiểm-tra).
4. Nếu có sửa bộ cài, phần cập nhật hoặc cách lưu dữ liệu, thử nâng cấp theo [TEST_UPDATE_SERVER.md](TEST_UPDATE_SERVER.md).
5. Mở pull request vào `main`. GitHub Actions chạy đủ các bước kiểm tra và build bộ cài, chưa ký và chưa phát hành.
6. Gộp pull request. Bản phát hành xuất hiện khi hai job `audit` và `build` đều đạt.

> [!IMPORTANT]
> Gộp vào `main` là phát hành cho người dùng. Ứng dụng chỉ cài phiên bản cao hơn bản đang có, nên muốn sửa một bản lỗi thì phải ra bản có số lớn hơn.

### Bản thử nghiệm

Phiên bản có dấu gạch ngang, ví dụ `2.1.0-beta.1`, được tạo dạng pre-release. Người dùng không tự nhận bản này vì ứng dụng chỉ đọc bản phát hành mới nhất chính thức. Muốn thử thì tải bộ cài từ trang Releases.

## GitHub Actions

| Job | Khi nào chạy | Việc làm |
| --- | --- | --- |
| `audit` | Pull request, push lên `main` hoặc `dev` | Tìm lỗ hổng đã công bố trong các crate |
| `build` | Như trên | Lint, test, chạy thử giao diện, build bộ cài. Trên `main` có thêm bước ký |
| `release` | Push lên `main` | Tạo tag và GitHub Release |

Một bản phát hành gồm:

| File | Dùng cho |
| --- | --- |
| `uneti-schedule-widget-<version>-setup.exe` | Bộ cài |
| `latest.json` | Bản 2.0 trở lên tự cập nhật, có chữ ký minisign |
| `latest.yml` | Bản 1.9 tự cập nhật lên 2.0, có mã SHA-512 |

## Khóa ký cập nhật

Từ bản 2.0, ứng dụng chỉ cài bản cập nhật được ký bằng đúng khóa. Khóa gồm hai phần:

| Phần | Nơi lưu |
| --- | --- |
| Khóa công khai | `src/app/updater/public.key`, đóng vào file chạy khi build |
| Khóa riêng | GitHub Secret `UPDATE_SIGNING_KEY` và một bản sao lưu ngoài project |

> [!CAUTION]
> Không đọc lại được khóa riêng từ GitHub Secret. Mất cả secret lẫn bản sao lưu thì các máy đã cài không tự cập nhật được nữa, người dùng phải tự tải và cài lại.
>
> Nếu khóa riêng bị lộ, người có khóa ký được bản cập nhật giả. Đừng commit, gửi qua chat hoặc đưa khóa vào nhật ký.

Bước ký dừng nếu khóa riêng không khớp với `public.key`. Lệnh tạo khóa cũng không ghi đè khóa đang có.

Bản fork cần khóa của riêng mình. Xóa nội dung `public.key` rồi chạy:

```powershell
npm run release:key -- "$HOME\uneti-schedule.key"
Get-Content "$HOME\uneti-schedule.key" -Raw | gh secret set UPDATE_SIGNING_KEY
```

Sau đó commit `public.key`, đổi các địa chỉ GitHub trong `src/core/config.rs` và `scripts/release/prepare.js`.

## Build và ký trên máy

```powershell
npm run build
$env:UPDATE_SIGNING_KEY = Get-Content "$HOME\uneti-schedule.key" -Raw
npm run release:prepare
Remove-Item Env:UPDATE_SIGNING_KEY
```

`npm run build` tạo bộ cài trong `dist/`. `npm run release:prepare` tạo `latest.json`, `latest.yml` và mô tả phát hành.
