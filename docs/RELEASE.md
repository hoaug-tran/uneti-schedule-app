# Phát hành

GitHub Actions kiểm tra, build, ký và tạo GitHub Release khi có commit mới trên `main`. Phiên bản lấy từ `Cargo.toml`, mô tả lấy từ mục cùng phiên bản trong [CHANGELOG.md](../CHANGELOG.md). Phiên bản có dấu gạch ngang, ví dụ `2.0.0-beta.1`, được tạo dạng pre-release.

## Khóa ký cập nhật

Ứng dụng chỉ cài bản cập nhật được ký bằng đúng khóa. Tạo khóa một lần, lưu khóa riêng ở ngoài thư mục project:

```powershell
npm run release:key -- "$HOME\uneti-schedule.key"
```

1. Commit file `src/app/updater/public.key` vừa được ghi. Đây là khóa công khai.
2. Trên GitHub, vào **Settings → Secrets and variables → Actions**, thêm `UPDATE_SIGNING_KEY` với nội dung file khóa riêng.
3. Sao lưu file khóa riêng ở nơi khác.

> [!CAUTION]
> Mất khóa riêng thì các máy đã cài không nhận được bản cập nhật nào nữa. Người dùng phải tự tải và cài lại.

## Các file trong một bản phát hành

| File | Dùng cho |
| --- | --- |
| `uneti-schedule-widget-<version>-setup.exe` | Bộ cài |
| `latest.json` | Bản 2.0 trở lên tự cập nhật, có chữ ký minisign |
| `latest.yml` | Bản 1.9 tự cập nhật lên 2.0 |

`npm run build` tạo bộ cài trong `dist/`. `npm run release:prepare` tạo các file còn lại và dừng nếu khóa riêng không khớp với `public.key`.

## Trước khi phát hành

1. Đổi `version` trong `Cargo.toml`, chạy `cargo check` để cập nhật `Cargo.lock` và viết mục tương ứng trong `CHANGELOG.md`.
2. Chạy các bước ở mục **Kiểm tra** trong [README](../README.md).
3. Thử nâng cấp theo [TEST_UPDATE_SERVER.md](TEST_UPDATE_SERVER.md).
