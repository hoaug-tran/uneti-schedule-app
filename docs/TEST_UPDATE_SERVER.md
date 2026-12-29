# Thử cập nhật trên máy

Hướng dẫn này build hai phiên bản bằng khóa ký tạm rồi cho bản thấp tự cập nhật lên bản cao. Làm trong Windows Sandbox hoặc máy ảo, không cài đè lên bản đang dùng.

## 1. Tạo khóa tạm

```powershell
npx tauri signer generate --ci -p "" -w tmp/test.key
```

Thư mục `tmp/` không được đưa vào git. Không dùng khóa này để phát hành.

## 2. Build hai phiên bản

Tạo `tmp/update-test.json`, thay `pubkey` bằng nội dung `tmp/test.key.pub`:

```json
{
  "version": "2.0.0",
  "bundle": { "createUpdaterArtifacts": true },
  "plugins": {
    "updater": {
      "pubkey": "NỘI DUNG test.key.pub",
      "endpoints": ["http://127.0.0.1:8080/latest.json"],
      "dangerousInsecureTransportProtocol": true
    }
  }
}
```

Build, đổi `version` thành `2.0.1` rồi build lần nữa:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content tmp/test.key -Raw
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ''
npm run build -- --config tmp/update-test.json
```

Hai bộ cài và file `.sig` nằm trong `src-tauri/target/release/bundle/nsis/`.

## 3. Phục vụ bản cập nhật

Đặt bộ cài 2.0.1 vào một thư mục, đổi tên thành `setup.exe` và tạo `latest.json` cạnh nó. `signature` là nội dung file `.sig`:

```json
{
  "version": "2.0.1",
  "platforms": {
    "windows-x86_64": {
      "signature": "NỘI DUNG FILE .sig",
      "url": "http://127.0.0.1:8080/setup.exe"
    }
  }
}
```

Trong thư mục đó, chạy một máy chủ HTTP tĩnh ở cổng 8080, ví dụ:

```powershell
python -m http.server 8080 --bind 127.0.0.1
```

## 4. Cập nhật

Cài và mở bản 2.0.0, bấm **Cập nhật**. Kiểm tra:

- Ứng dụng tải xong, cài và tự mở lại với phiên bản 2.0.1.
- Vẫn còn đăng nhập, lịch, bảng điểm, lịch sử trò chuyện và cài đặt.
- Sửa một ký tự trong `signature` thì ứng dụng báo lỗi và không cài.

Để thử nâng cấp từ 1.9, xem cách tạo `latest.yml` trong `scripts/release/prepare.js`.
