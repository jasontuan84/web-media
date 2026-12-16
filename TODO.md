# TODO

Đánh dấu `[x]` khi xong và ghi lại vào [CHANGELOG.md](CHANGELOG.md).

## Đang chờ quyết định

- [ ] Chốt danh sách tool còn lại cho Audio và Video
- [ ] Ngôn ngữ giao diện: tiếng Anh, tiếng Việt hay song ngữ (i18n)
- [ ] Tên miền và tên sản phẩm chính thức (hiện tạm là "WebMedia")
- [ ] Xem xét license GPL của `@ffmpeg/core` với mô hình sản phẩm

## Tool

### Audio

- [x] Audio Converter: MP3, M4A, WAV, FLAC
- [x] Audio Splitter: cắt tại điểm, theo khoảng, nhận video
- [x] Vocal Isolator: AI (Demucs) và Fast, nhận diện tone và quãng giọng
- [ ] Vocal Isolator: thêm stem Drums/Bass/Other, chuyển tone (pitch shift) bản Music
- [ ] Vocal Isolator: đo tốc độ WebGPU trên máy thật, cân nhắc model nhỏ hơn cho mobile
- [ ] Audio Splitter: đặt tên từng clip, fade in/out ngắn khi re-encode, kéo thả để đổi thứ tự

### Video

- [ ] (chờ danh sách)

## Hạ tầng tool dùng chung

- [x] Component nhận file trong trang tool (kéo thả, chọn file, nhận file từ trang chủ)
- [x] Thanh tiến độ, nút huỷ, hiển thị lỗi dễ hiểu
- [x] Tải kết quả: một file, nhiều file (zip)
- [x] Trình phát audio kèm sóng âm cho file đầu vào
- [x] Nghe thử file kết quả trước khi tải (Vocal Isolator)
- [ ] Preview video và lưới ảnh cho các tool video
- [ ] Giới hạn và cảnh báo kích thước file theo bộ nhớ thiết bị
- [ ] Đọc metadata file bằng ffprobe (codec, bitrate, sample rate)
- [x] Hiển thị trạng thái tải core ffmpeg lần đầu (khoảng 32 MB)
- [ ] Thanh Convert cố định ở cuối màn hình trên mobile

## WebAssembly

- [ ] Chuyển sang `@ffmpeg/core-mt` khi trình duyệt có cross-origin isolation, giữ bản single thread làm dự phòng
- [ ] Build ffmpeg rút gọn, chỉ gồm codec cần dùng, để giảm dung lượng tải
- [ ] Thử WebCodecs cho các tác vụ decode nhanh (ví dụ trích keyframe)
- [ ] Cài Rust và `wasm-pack`, dựng thư mục `wasm/` cho module tự viết

## Chất lượng

- [x] Vitest cho logic thuần của Audio Converter, zip, sóng âm
- [ ] Vitest cho `registry`, `format`, `capabilities`
- [ ] Playwright cho luồng chính (thả file, chạy tool, tải kết quả)
- [ ] CI: Biome, typecheck, build, test trên mỗi PR (Azure DevOps Pipelines)
- [ ] Kiểm tra accessibility (axe) và Lighthouse

## Phát hành

- [ ] Chọn hosting tĩnh hỗ trợ header COOP/COEP
- [ ] Service Worker cache core ffmpeg, chạy được offline (PWA)
- [ ] SEO: mỗi tool có title, description, Open Graph riêng
- [ ] Trang giới thiệu quyền riêng tư
