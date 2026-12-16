# Changelog

Mọi thay đổi đáng chú ý của dự án được ghi ở đây.

Định dạng theo [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), đánh số phiên bản theo [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 1.0.0 - 2026-12-16

### Added

- Tool Audio Converter (`/tools/audio-convert`):
  - Chuyển qua lại MP3, M4A (AAC hoặc ALAC), WAV (16, 24, 32-bit float) và FLAC (16, 24-bit)
  - Nhiều file một lúc: chọn file, kéo thả, hoặc thả ở bất kỳ đâu trên trang
  - Mỗi file có nút play, thời lượng và sóng âm bấm để tua
  - Convert toàn bộ danh sách, tiến độ từng file, nút dừng
  - Nút Download của từng file chỉ bật sau khi convert xong, tải tất cả dạng zip
  - Mức chất lượng có tên dễ hiểu, ước lượng dung lượng đầu ra, cảnh báo khi chuyển từ nén sang lossless
  - Tuỳ chọn nâng cao: sample rate, số kênh; cài đặt được nhớ cho lần sau
- Giao diện tím kiểu creator: theme tối mặc định, nền aurora, kính mờ, viền gradient xoay, nút phát sáng
- Footer có thông tin tác giả và số phiên bản (lấy từ `package.json`)
- Vitest với test cho logic convert, zip và sóng âm
- README, TODO và CHANGELOG

### Fixed

- Huỷ job giờ dừng hẳn ffmpeg: trước đây worker vẫn tiếp tục encode
- Dùng lại cùng một dữ liệu đầu vào cho nhiều job không còn lỗi buffer bị detach

## 0.1.0 - 2026-12-16

### Added

- Khung dự án: Vite 8, React 19, TypeScript, React Router, alias `@/`
- Tailwind CSS v4, theme sáng, tối, theo hệ thống, không nháy khi tải trang
- Biome cho lint, format, sắp xếp import và class Tailwind, cấu hình VS Code
- Lớp WebAssembly (`src/wasm`):
  - Engine ffmpeg.wasm dùng chung: lazy load, hàng đợi job, tiến độ, huỷ, dọn file tạm
  - Hook `useFFmpeg()`
  - Phát hiện khả năng trình duyệt (WASM, SharedArrayBuffer, WebCodecs, số core)
- Header COOP/COEP cho dev, preview và hosting tĩnh (`public/_headers`)
- Registry tool: kiểu dữ liệu, nhóm Audio và Video, tìm kiếm, lọc theo MIME
- Trang chủ:
  - Hero với ô kéo thả file, tự nhận biết audio hay video và làm nổi bật nhóm phù hợp
  - Block Audio và Video với placeholder khi chưa có tool
  - Ô tìm kiếm tool, hiện khi đã có tool
- Trang tool `/tools/:slug` (lazy load) và trang 404
