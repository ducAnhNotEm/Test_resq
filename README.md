# 🚨 ResQ – Hệ thống Cứu hộ Giao thông & Điều phối Thông minh

> **ResQ** là nền tảng cứu hộ giao thông thông minh thời gian thực (**Real-time Smart Traffic Rescue Platform**), kết nối **Người điều khiển phương tiện** (trên **Điện thoại** & **Màn hình ô tô**), **Gara / Đội cứu hộ đối tác** và **Tổng đài điều phối ResQ**.

---

## 📑 Mục lục

1. [Tổng quan tính năng](#-tổng-quan-tính-năng)
2. [Kiến trúc & Cấu trúc thư mục](#-kiến-trúc--cấu-trúc-thư-mục)
3. [Yêu cầu môi trường](#-yêu-cầu-môi-trường)
4. [Cài đặt & Cấu hình (`.env`)](#-cài-đặt--cấu-hình-env)
5. [Khởi chạy hệ thống](#-khởi-chạy-hệ-thống)
6. [Chế độ Màn hình Ô tô & Đăng nhập QR dùng 1 lần](#-chế-độ-màn-hình-ô-tô--đăng-nhập-qr-dùng-1-lần)
7. [Tài khoản thử nghiệm & Phân quyền](#-tài-khoản-thử-nghiệm--phân-quyền)
8. [Kiểm thử tự động (Testing)](#-kiểm-thử-tự-động-testing)
9. [Khắc phục sự cố thường gặp](#-khắc-phục-sự-cố-thường-gặp)

---

## 🌟 Tổng quan tính năng

- **🚨 ReSOS (Cứu hộ khẩn cấp):** Giữ nút SOS 3 giây để phát còi cảnh báo, gửi tọa độ GPS thời gian thực về tổng đài và nhắn tin cho danh bạ khẩn cấp; hỗ trợ phát hiện va chạm (`CrashDetection`).
- **🛠️ ReFix (Sửa chữa & Cứu hộ lưu động):** Đặt thợ sửa xe / kéo xe cẩu theo sự cố (vá lốp, ắc quy, động cơ, kéo xe...), tự động xếp hạng gara gần nhất theo khoảng cách, ETA và hạng đối tác.
- **🗺️ ReMaps (Bản đồ & Dẫn đường thông minh):** Dữ liệu bản đồ Goong Maps, tìm kiếm địa điểm, cảnh báo tốc độ, camera giao thông và mô hình xe cứu hộ 3D (Three.js) đồng bộ realtime qua WebSocket.
- **🚗 Chế độ Màn hình Ô tô (Car Mode):** Giao diện màn ngang chuyên biệt (thanh điều hướng dọc bên trái, bố cục 2 cột, nút chạm lớn), đăng nhập không cần bàn phím thông qua **mã QR dùng 1 lần** quét từ ứng dụng ResQ trên điện thoại.
- **🤖 Trợ lý Q-Bin:** Trợ lý AI hỗ trợ chẩn đoán sự cố xe, tra cứu địa điểm và hướng dẫn xử lý nhanh.
- **⭐ Phân hạng Gara (Partner Tiers):** Hệ thống hạng đối tác (`Free / Bạc / Vàng / Kim Cương / Premium`) với cơ chế chống gian lận và đánh giá chất lượng phục vụ.

---

## 🏗 Kiến trúc & Cấu trúc thư mục

```text
ResQ/
├── server/                     # Backend REST API, WebSocket Relay & Web Admin
│   ├── src/
│   │   ├── index.ts            # Khởi tạo HTTP server & WebSocket hub
│   │   ├── http.ts             # REST API (Auth, QR pairing, SOS, Orders, Places, Geo...)
│   │   ├── auth.ts             # Băm mật khẩu scrypt, HMAC-SHA256 token & AttemptLimiter
│   │   ├── realtime.ts         # WebSocket telemetry relay & theo dõi vị trí realtime
│   │   ├── db.ts               # SQLite schema, migration, QR sessions & seed dữ liệu
│   │   ├── goong.ts            # Proxy Goong Maps REST API + TTL cache
│   │   ├── storePlans.ts       # Logic phân hạng & quyền lợi gara đối tác
│   │   └── virtualDrive.ts     # Mô phỏng xe ảo chạy theo tuyến đường thật khi demo
│   ├── admin/                  # Web Admin điều phối (HTML/CSS/JS + Three.js 3D)
│   ├── scripts/                # Tiện ích (online.ts, rotate-passwords, apify-crawl...)
│   ├── test/                   # Bộ kiểm thử server (131 test cases)
│   └── package.json
│
├── resq-mobile/                # Ứng dụng di động & màn hình ô tô (React Native / Expo SDK 58)
│   ├── src/
│   │   ├── car/                # Giao diện màn ngang chế độ Ô tô (CarShellLayout, CarHome, CarMap...)
│   │   ├── screens/            # Màn hình điện thoại (Auth, CarQrLogin, QrScanner, Home, ReMaps, ReFix, SOS...)
│   │   ├── navigation/         # AppNavigator (rẽ nhánh Phone / Car / Staff / Admin)
│   │   ├── context/            # AuthContext, AccountDataContext, ThemeContext
│   │   ├── features/           # LocationProvider, QR, Realtime (wsTransport), Route, Truck3D, Q-Bin...
│   │   ├── services/           # REST client (api.ts), weatherService, fuelApi, newsService
│   │   └── config.ts           # Cấu hình URL server động & Goong Map key
│   ├── tests/                  # Bộ kiểm thử logic mobile (122 test cases)
│   ├── app.json                # Cấu hình Expo (orientation: default, location, camera)
│   └── package.json
│
├── render.yaml                 # Cấu hình deploy lên Render
└── README.md
```

---

## 💻 Yêu cầu môi trường

| Công cụ | Phiên bản | Ghi chú |
|---|---|---|
| **Node.js** | **`>= 22.18.0`** | Bắt buộc để chạy trực tiếp TypeScript bằng `--experimental-strip-types` không cần bước build riêng. |
| **npm** | `>= 10.x` | Đi kèm Node.js. |
| **Expo Go** | Hỗ trợ Expo SDK 58 | Cài trên Android hoặc iOS để chạy app nhanh trong quá trình phát triển/demo. |

Kiểm tra nhanh phiên bản Node.js:
```bash
node -v
```

---

## ⚙️ Cài đặt & Cấu hình (`.env`)

### 1. Cài đặt thư viện
```bash
cd server && npm install
cd ../resq-mobile && npm install
```

### 2. Cấu hình biến môi trường (`resq-mobile/.env`)
Tạo file `resq-mobile/.env` từ file mẫu:
```powershell
# Windows (PowerShell)
Copy-Item resq-mobile\.env.example resq-mobile\.env
```
```bash
# macOS / Linux
cp resq-mobile/.env.example resq-mobile/.env
```

Điền các khóa Goong Maps vào `resq-mobile/.env`:
```env
EXPO_PUBLIC_GOONG_API_KEY=your_goong_rest_api_key
EXPO_PUBLIC_GOONG_MAP_KEY=your_goong_map_tiles_key
# (Tùy chọn) URL server dùng chung (vd: Render)
# EXPO_PUBLIC_SHARED_SERVER_URL=https://your-server.onrender.com
```
> Server (`server/`) tự động đọc `EXPO_PUBLIC_GOONG_API_KEY` từ `resq-mobile/.env` nếu không đặt riêng `server/.env`.

---

## 🚀 Khởi chạy hệ thống

Mở 2 terminal song song cho **Server** và **Mobile App**:

### Phương án 1: Chế độ Online qua Cloudflare Tunnel (Khuyên dùng khi Demo)
- **Terminal 1 (Server + Tunnel + Web Admin):**
  ```bash
  cd server
  npm run online
  ```
  - Web Admin: `http://localhost:8787/admin`
  - Terminal sẽ in ra URL public (`https://....trycloudflare.com`) và mã QR kết nối server.

- **Terminal 2 (Expo Mobile):**
  ```bash
  cd resq-mobile
  npx expo start -c --tunnel
  ```
  Quét mã QR bằng **Expo Go** (Android) hoặc **Camera** (iPhone). Nếu cần trỏ app tới URL tunnel mới, chọn **Đổi máy chủ** tại màn đăng nhập và dán URL (không kèm `/admin`).

### Phương án 2: Chạy nội bộ qua Wi-Fi / Localhost
- **Terminal 1:**
  ```bash
  cd server
  npm run dev
  ```
- **Terminal 2:**
  ```bash
  cd resq-mobile
  npx expo start -c
  ```

---

## 🚗 Chế độ Màn hình Ô tô & Đăng nhập QR dùng 1 lần

Chế độ ô tô hỗ trợ màn hình ngang và đăng nhập không cần bàn phím:

1. **Trên thiết bị Ô tô (hoặc máy thứ 2):**
   - Tại màn chọn thiết bị, chọn **Màn hình ô tô** → bấm **Tiếp tục**.
   - Ứng dụng tự xoay ngang và hiển thị **mã QR dùng 1 lần** (hiệu lực 180 giây, tự làm mới khi cần).
2. **Trên Điện thoại (đã đăng nhập tài khoản ResQ):**
   - Vào tab **Cài đặt** → chọn **Liên kết màn hình ô tô (Quét QR)**.
   - Quét mã QR hiển thị trên màn hình ô tô (hoặc nhập mã thủ công nếu test trên máy ảo) → bấm **Xác nhận**.
3. **Kết quả:**
   - Server cấp token riêng cho phiên ô tô và vô hiệu hóa mã QR ngay sau lần đọc đầu tiên (`single-use`).
   - Màn hình ô tô tự động đăng nhập và chuyển vào giao diện dashboard màn ngang.

---

## 👥 Tài khoản thử nghiệm & Phân quyền

Mật khẩu mặc định của các tài khoản mẫu: **`ResQ@2026`**

| Vai trò | Email | Nền tảng |
|---|---|---|
| **Điều phối viên (Admin)** | `admin@resq.vn` | Web Admin (`http://localhost:8787/admin`) |
| **Khách hàng (Customer)** | `khachhang@resq.vn` | Mobile App (Điện thoại / Ô tô) |
| **Gara đối tác (Staff)** | `gara@resq.vn` | Mobile App (có thể đổi vai Khách hàng ↔ Gara) |

---

## 🧪 Kiểm thử tự động (Testing)

### Server (`131` test cases)
```bash
cd server
npm test
```

### Mobile (`122` test cases + TypeScript check)
```bash
cd resq-mobile
npm run typecheck
npm run typecheck:test
npm test
```

---

## 🔧 Khắc phục sự cố thường gặp

- **App không kết nối được server khi chạy `npm run online`:** URL Cloudflare Quick Tunnel thay đổi mỗi lần khởi động lại; hãy dán lại URL mới vào mục **Đổi máy chủ** trên màn đăng nhập.
- **Lỗi `route_missing` / thiếu API mới:** Server đang chạy bản cũ chưa khởi động lại — tắt terminal server và chạy lại `npm run online` (hoặc `npm run dev`).
- **Camera quét QR không mở trên simulator:** Dùng chế độ **Nhập mã thủ công** ngay trên màn `Liên kết màn hình ô tô (Quét QR)` để dán `qrId` hoặc chuỗi `resq://qr-login?qrId=...`.
