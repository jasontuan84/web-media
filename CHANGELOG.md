# Changelog

Mọi thay đổi đáng chú ý của dự án được ghi ở đây.

Định dạng theo [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), đánh số phiên bản theo [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

### Added

- Tool Vocal Isolator (`/tools/vocal-isolator`):
  - Tách bài hát hoặc video thành hai track Vocals và Music, mỗi track có play, thời lượng, sóng âm tua được và Download
  - Engine AI (HT-Demucs v4, onnxruntime-web, WebGPU hoặc WASM nhiều luồng) và engine Fast (center extraction, không cần tải)
  - Model AI 166 MB tải một lần khi người dùng đồng ý: tiến độ, tốc độ, thời gian còn lại, Cancel, Skip; kiểm tra SHA-256, lưu Cache Storage, xoá được
  - Hai nguồn model: tự host trên site, tự chuyển sang Hugging Face CDN khi site không có
  - Cài đặt Quality, Music track (Instruments hoặc Mix − vocals), Strength và dải tần cho Fast
  - Tiến trình theo bước, thời gian còn lại, nút Stop
  - Export as MP3/M4A/WAV/FLAC, tải từng track hoặc cả hai dạng zip
  - Nhận diện tone (trưởng/thứ, độ tin cậy, tone thay thế) và quãng giọng hiển thị trên bàn phím piano
- Lệnh `pnpm models` tải model AI vào `public/models`
- Tool Audio Splitter (`/tools/audio-split`):
  - Nhận audio hoặc video, tự tách audio từ video (copy stream khi được, nếu không thì FLAC)
  - Timeline kiểu CapCut: mỗi part là một clip chọn được, tay kéo hai đầu để chỉnh điểm cắt, zoom tới 32x
  - Split tại playhead (S), xoá/khôi phục clip (Del), chia đều N clip, Reset về một clip, undo/redo (⌘Z, ⌘⇧Z)
  - Snap: playhead hút vào điểm cắt và đầu/cuối file, tay kéo clip hút vào playhead; bật/tắt bằng nút nam châm (N), giữ Alt để tạm bỏ
  - Cut a range: nhập Start/End hoặc lấy từ playhead, bấm Apply để cắt và chọn clip ở giữa
  - Chọn nhanh độ dài range (15s đến 60s hoặc Custom): End = Start + độ dài, giữ nguyên khi đổi Start và khi Apply liên tục
  - Nghe thử từng clip, export từng clip, tải riêng hoặc zip
  - Export "Original" không re-encode cho MP3/AAC, lossless và chính xác tới sample cho WAV/FLAC/ALAC
- Engine: mount file (WORKERFS) thay vì copy, `inspect()` đọc thông tin stream, tự phục hồi khi ffmpeg.wasm crash
- Sóng âm trong Audio Converter: rê chuột xem thời gian, bấm để phát từ vị trí đó, kéo để tua

### Fixed

- Sóng âm của file dài không còn decode toàn bộ trong trình duyệt (tránh tốn hàng GB bộ nhớ)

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
