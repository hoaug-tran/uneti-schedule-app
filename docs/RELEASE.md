# Phát hành

GitHub Actions build, ký và tạo GitHub Release khi có commit mới trên `main`. Phiên bản lấy từ `package.json`, mô tả lấy từ mục cùng phiên bản trong [CHANGELOG.md](../CHANGELOG.md). Phiên bản có dấu gạch ngang, ví dụ `2.0.0-beta.1`, được tạo dạng pre-release.

## Khóa ký cập nhật

Ứng dụng chỉ cài bản cập nhật được ký bằng đúng khóa. Tạo khóa một lần, ở ngoài thư mục project:

```powershell
npx tauri signer generate -w "$HOME\.tauri\uneti-schedule.key"
```

1. Chép nội dung `uneti-schedule.key.pub` vào `plugins.updater.pubkey` trong `src-tauri/tauri.conf.json`.
2. Trên GitHub, vào **Settings → Secrets and variables → Actions** và thêm:
   - `TAURI_SIGNING_PRIVATE_KEY`: nội dung `uneti-schedule.key`.
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: mật khẩu đã đặt khi tạo khóa.
3. Sao lưu file khóa và mật khẩu ở nơi khác.

> [!CAUTION]
> Mất khóa hoặc mật khẩu thì các máy đã cài không nhận được bản cập nhật nào nữa. Người dùng phải tự tải và cài lại.

## Các file trong một bản phát hành

| File | Dùng cho |
| --- | --- |
| `uneti-schedule-widget-<version>-setup.exe` | Bộ cài |
| `latest.json` | Bản 2.0 trở lên tự cập nhật, có chữ ký |
| `latest.yml` | Bản 1.9 tự cập nhật lên 2.0 |

`npm run release:prepare` tạo các file này trong `dist/` và dừng lại nếu chữ ký không khớp với khóa trong `tauri.conf.json`.

## Trước khi phát hành

1. Đổi `version` trong `package.json` và viết mục tương ứng trong `CHANGELOG.md`.
2. Chạy các bước ở mục **Kiểm tra** trong [README](../README.md).
3. Thử nâng cấp theo [TEST_UPDATE_SERVER.md](TEST_UPDATE_SERVER.md).
