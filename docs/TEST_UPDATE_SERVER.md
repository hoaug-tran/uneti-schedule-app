# Thử cập nhật trên máy

Hướng dẫn này build hai phiên bản bằng khóa ký tạm rồi cho bản thấp tự cập nhật lên bản cao. Cài và chạy trong Windows Sandbox hoặc máy ảo, không cài đè lên bản đang dùng.

## 1. Chuẩn bị bản sao

Làm trong một worktree riêng để không lẫn khóa tạm vào mã nguồn. Thư mục `tmp/` không được đưa vào git.

```powershell
git worktree add --detach tmp/update-test
cd tmp/update-test
Clear-Content src/app/updater/public.key
npm run release:key -- ../update-test.key
```

Trong `src/core/config.rs`, đổi địa chỉ `latest.json` thành `http://127.0.0.1:8080/latest.json`. Không dùng khóa này để phát hành.

## 2. Build hai phiên bản

```powershell
$env:UPDATE_SIGNING_KEY = Get-Content ../update-test.key -Raw
npm run build
```

Đổi `version` trong `Cargo.toml` thành `2.0.1`, chạy `cargo check`, thêm mục `2.0.1` vào `CHANGELOG.md`, rồi build và ký:

```powershell
npm run build
npm run release:prepare
```

Trong `dist/latest.json`, đổi `url` thành `http://127.0.0.1:8080/uneti-schedule-widget-2.0.1-setup.exe`.

## 3. Phục vụ bản cập nhật

Chép thư mục `dist/` vào máy ảo rồi chạy một máy chủ HTTP tĩnh ở cổng 8080 trong thư mục đó, ví dụ:

```powershell
python -m http.server 8080 --bind 127.0.0.1
```

## 4. Cập nhật

Cài và mở bản 2.0.0, bấm **Cập nhật**. Kiểm tra:

- Ứng dụng tải xong, cài và tự mở lại với phiên bản 2.0.1.
- Vẫn còn đăng nhập, lịch, bảng điểm, lịch sử trò chuyện và cài đặt.
- Sửa một ký tự trong `signature` thì ứng dụng báo lỗi và không cài.

Để thử nâng cấp từ 1.9, sửa `resources/app-update.yml` của bản 1.9 trong máy ảo:

```yaml
provider: generic
url: http://127.0.0.1:8080
updaterCacheDirName: uneti-schedule-widget-updater
```
