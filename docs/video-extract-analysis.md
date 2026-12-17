# Phân tích: Video Extract (tách audio và ảnh keyframe từ video)

Ngày: 2026-12-17. Trạng thái: đã làm, code ở `src/tools/video/extract/`.

Mockup tương tác: https://claude.ai/artifact/FhcRxZiXwAyNiXCt7MD5jQ

## Ý tưởng

Người dùng chọn hoặc kéo thả một video. Tool tự động:

- Tách audio của video, cho nghe thử và lưu (giữ nguyên hoặc đổi định dạng).
- Tách các ảnh keyframe, hiện thành lưới ảnh, cho chọn nhiều ảnh và lưu.
- Có khung preview video, đồng bộ với lưới ảnh.

## Kết luận

Làm được hoàn toàn bằng những gì đã có: ffmpeg.wasm (`src/wasm/ffmpeg`), `TrackRow` và `Waveform` của Vocal Isolator, `formats.ts` của Audio Converter, `zipFiles` và `downloadBlob`. Không cần model AI, không cần tải thêm gì ngoài lõi ffmpeg (~32 MB, đã cache nếu từng mở tool khác).

## Kỹ thuật

| Phần | Cách làm | Ghi chú |
| --- | --- | --- |
| Đọc thông tin video | `probe.ts` có sẵn: độ phân giải, codec, fps, thời lượng, có audio hay không | Mount file bằng WORKERFS (`mount: true`), video lớn không tốn RAM gấp đôi |
| Audio | **Original**: `-vn -c:a copy` sang container hợp (AAC → `.m4a`, Opus → `.webm`/`.ogg`, MP3 → `.mp3`). Gần như tức thì, không giảm chất lượng. **MP3 / WAV / FLAC**: encode lại, dùng lại `formats.ts` | Video không có audio: block audio hiện trạng thái trống, không báo lỗi |
| Keyframe (mặc định) | `-skip_frame nokey -ss S -t D -i in -vf showinfo -fps_mode passthrough -c:v libwebp -quality 92 -f image2pipe out.webp`. Chỉ giải mã I-frame nên nhanh. Mọi ảnh của một đoạn nằm trong một file (luồng WebP), tách bằng độ dài trong header RIFF. Lấy thời gian từng ảnh từ log `showinfo` (`pts_time`) | Video quay điện thoại thường có keyframe 1 đến 2 giây một lần: 3 phút có thể ra 100 đến 180 ảnh |
| Đổi cảnh (tuỳ chọn) | `-vf "select='gt(scene,0.3)',showinfo"`. Phải giải mã mọi frame, chậm hơn nhiều trong WASM | Nên scale nhỏ trước khi so (`scale=320:-1`) rồi lấy ảnh đủ độ phân giải sau theo thời gian |
| Mỗi N giây (tuỳ chọn) | `-vf "fps=1/N"` hoặc nhiều lệnh `-ss t -frames:v 1` (seek nhanh) | Dễ đoán số ảnh trước |
| Ẩn ảnh gần giống | Tính dHash (8x8) của mỗi thumbnail trên canvas, ẩn ảnh có khoảng cách Hamming nhỏ với ảnh trước | Cảnh tĩnh sinh nhiều keyframe giống nhau; bật mặc định, hiện số ảnh đã ẩn |
| Lưu ảnh | Trích ra WebP chất lượng 92. Khi lưu, đổi sang JPG hoặc PNG bằng `OffscreenCanvas.convertToBlob`; WebP lưu nguyên bản | Lưu 1 ảnh: tải thẳng. Nhiều ảnh: `zipFiles` (đã level 0, hợp với ảnh nén sẵn) |
| Tên file | `{tên video} - 00m42s000.jpg`, `{tên video}.m4a`, zip `{tên video} - frames.zip` | Sắp xếp theo tên là đúng thứ tự thời gian |

### Hiện kết quả dần dần

`engine.run` chỉ trả file khi lệnh xong. Với video dài, lưới ảnh sẽ trống rất lâu. Đề xuất chia video thành các đoạn khoảng 30 giây (`-ss start -t 30` trước `-i`), chạy lần lượt, đoạn nào xong thì ảnh của đoạn đó hiện ngay. Lợi ích:

- Người dùng thấy ảnh sau vài giây, có thể bắt đầu chọn trong lúc tool vẫn chạy.
- Thanh tiến trình chính xác (đoạn 4/8).
- Huỷ được giữa chừng mà vẫn giữ ảnh đã có.
- Bộ nhớ FS của ffmpeg được dọn sau mỗi đoạn.

Thứ tự chạy: audio (Original, nhanh) trước, rồi keyframe. Audio xong sớm nên block audio dùng được ngay.

### Giới hạn và an toàn bộ nhớ

- Giới hạn 300 ảnh. Vượt quá: dừng, báo "Video có hơn 300 keyframe, hãy dùng Mỗi N giây" và gợi ý N.
- Video 4K: ảnh JPEG khoảng 1 đến 2 MB một ảnh. Lưới hiện thumbnail (`createImageBitmap` với `resizeWidth`) thay vì ảnh gốc để cuộn mượt; giữ Blob gốc để lưu.
- Thu hồi mọi `URL.createObjectURL` khi đổi video hoặc rời trang.
- Codec ffmpeg.wasm không giải mã được (ví dụ một số AV1, ProRes): báo lỗi rõ ràng kèm codec, gợi ý chuyển định dạng.

## UI/UX

### Bố cục (desktop)

```
┌───────────────────────────────────────┬────────────────────┐
│ Preview video 16:9                    │ AUDIO              │
│ [▶]                                   │ ▶ ▁▃▅▇▅▃ waveform  │
│ ──|──|──|──●──|──|──|── (tick keyframe)│ Original|MP3|WAV|FLAC
│ 00:42.0 / 03:42.5                     │ [Save audio 3.4 MB]│
│ trip.mp4  3840×2160 · H.264 · 29.97fps│ CÁCH LẤY FRAME     │
│                       [Replace video] │ ◉ Keyframes        │
│                                       │ ○ Đổi cảnh ○ N giây│
│                                       │ ☑ Ẩn ảnh gần giống │
├───────────────────────────────────────┴────────────────────┤
│ FRAMES 48   [Select all]   Shift+click · ⌘A · Enter   S M L │
│ ┌────┐┌────┐┌────┐┌────┐┌────┐                             │
│ │☑   ││☐   ││☑NOW││☐   ││☐   │  timestamp ở góc dưới mỗi ảnh│
│ └────┘└────┘└────┘└────┘└────┘                             │
└────────────────────────────────────────────────────────────┘
        ┌─ 12 selected · ~5 MB  Clear  JPG|PNG|WebP [Save 12 images (.zip)] ─┐
        (thanh hành động dính đáy màn hình, chỉ nổi bật khi có ảnh được chọn)
```

Lý do: video là trung tâm nên chiếm cột lớn; audio là một kết quả duy nhất nên gọn ở cột phải, ngang tầm mắt; ảnh là kết quả nhiều nhất nên có cả chiều rộng màn hình. Nút lưu ảnh nằm ở thanh dính đáy để người dùng không phải cuộn lên sau khi chọn ở cuối lưới.

### Luồng

1. **Trống**: `FileDropArea` "Drop a video", gợi ý MP4, MOV, WebM, MKV. Kéo thả cả trang (giống các tool khác). Nhận file từ trang chủ qua `takePendingFile`.
2. **Bắt đầu ngay, không hỏi**: thả video là chạy luôn với mặc định (Keyframes, Original). Đổi chế độ thì chạy lại. Không bắt người dùng chọn cấu hình trước khi thấy kết quả.
3. **Đang xử lý**: video preview hiện ngay (dùng `<video>` với object URL, không cần chờ ffmpeg). Block audio hiện skeleton rồi chuyển sang waveform. Lưới ảnh hiện ô skeleton có shimmer, ảnh thật lấp dần theo đoạn. Một dòng trạng thái: "Đang lấy keyframe, 34 ảnh, đoạn 3/8" kèm nút Huỷ.
4. **Xong**: thông báo nhỏ "48 keyframe, đã ẩn 6 ảnh gần giống".

### Đồng bộ video và ảnh

- Click (hoặc Enter) vào ảnh: video tua đến thời điểm đó. Double click: mở lightbox.
- Thanh tua của video có vạch đánh dấu vị trí mỗi keyframe; click vạch thì tua đến đó.
- Khi video chạy, ảnh gần nhất trước thời điểm hiện tại có nhãn "NOW" và lưới tự cuộn đến nếu nó nằm ngoài màn hình (tắt khi người dùng đang tự cuộn).
- Chỉ một nguồn phát tại một thời điểm: phát audio thì video dừng và ngược lại (dùng `player` chung).

### Chọn ảnh

- Ô checkbox luôn hiện ở góc ảnh (không chỉ khi hover), vì trên điện thoại không có hover.
- Click ảnh: chọn hoặc bỏ chọn. Shift+click: chọn cả dải. ⌘/Ctrl+A: chọn tất cả. Esc: bỏ chọn.
- Ảnh được chọn có viền tím đậm và checkbox đặc; khác biệt bằng cả độ sáng, không chỉ màu.
- Nút "Select all" đổi thành "Clear selection" khi đã chọn hết.
- Lightbox: ảnh lớn, mũi tên trái phải chuyển ảnh, Space chọn hoặc bỏ chọn, có nút "Save this image".
- Cỡ thumbnail S, M, L để người dùng tự chọn mật độ.

### Thanh lưu ảnh

- "12 selected · about 5 MB", nút Clear, chọn định dạng JPG, PNG, WebP, nút chính đổi chữ theo số lượng: "Select frames to save" (mờ), "Save 1 image", "Save 12 images (.zip)".
- Dung lượng ước tính đổi theo định dạng, để người dùng biết PNG nặng hơn nhiều.

### Block audio

- Dùng lại `TrackRow`: nút phát, waveform click để tua.
- Thông tin nguồn: codec, sample rate, kênh, thời lượng.
- Chọn định dạng: Original (mặc định, ghi "No re-encode"), MP3, WAV, FLAC; nút lưu hiện dung lượng ước tính.
- Nút mở trong Audio Editor (`AddToEditorButton` có sẵn).
- Video không có tiếng: "Video này không có audio", block thu gọn.

### Điện thoại

- Xếp dọc: video, audio, cách lấy frame, lưới ảnh.
- Lưới 2 đến 3 cột; thanh lưu ảnh cố định đáy màn hình, rộng hết chiều ngang.
- Vùng chạm tối thiểu 44px cho checkbox (ô nhìn thấy 22px, vùng bấm lớn hơn).

### Khả năng truy cập

- Lưới ảnh là `listbox` với `aria-multiselectable`, mỗi ảnh là `option` có `aria-selected` và nhãn "Frame tại 00:42".
- Di chuyển bằng phím mũi tên trong lưới, Space chọn, Enter mở.
- Thông báo trạng thái (`role="status"`) cho tiến trình và số ảnh đã chọn.
- Tôn trọng `prefers-reduced-motion` cho shimmer và tự cuộn.

## Cấu trúc code đề xuất

Theo cách các tool audio đang làm:

```
src/tools/video/extract/
  VideoExtractTool.tsx     bố cục, trạng thái chung
  useVideoSource.ts        nhận file, probe, object URL video
  useAudioTrack.ts         tách audio, đổi định dạng, peaks cho waveform
  useKeyframes.ts          chạy theo đoạn, huỷ, giới hạn 300 ảnh
  keyframes.ts             dựng lệnh ffmpeg, đọc pts_time từ log (có test)
  dedupe.ts                dHash, lọc ảnh gần giống (có test)
  VideoPreview.tsx         <video> + thanh tua có vạch keyframe
  AudioCard.tsx            bọc TrackRow + chọn định dạng
  FrameGrid.tsx            lưới, chọn, phím tắt
  FrameLightbox.tsx
  SaveBar.tsx              thanh lưu dính đáy
```

Thêm vào `registry.ts` với `category: 'video'`, `accepts: ['video/*']`, icon `Film` hoặc `Images`, keywords: `extract audio`, `keyframe`, `frames`, `screenshot`, `thumbnail`, `mp4`.

## Ghi chú khi làm

- **Bộ mã hoá JPEG (mjpeg) bị treo trong bản ffmpeg.wasm đang dùng** (FFmpeg 5.1), kể cả khi chỉ xuất 1 ảnh. PNG, BMP và libwebp chạy bình thường. Chọn libwebp vì nhanh (khoảng 200 ms cho 9 ảnh 640×360) và nhỏ hơn PNG rất nhiều.
- Đoạn không có frame nào (ví dụ chế độ Đổi cảnh trên đoạn tĩnh) làm ffmpeg thoát với mã lỗi. Code nhận ra trường hợp này qua log (`isEmptyChunkFailure`) và coi là kết quả rỗng.
- `engine.run` cần biết trước tên file đầu ra, nên file đầu ra được tạo sẵn (rỗng) như một input để luôn đọc được.
- Ngưỡng ảnh gần giống: 3 bit trên 64 (dHash 9×8). Ngưỡng 5 ẩn quá nhiều trên video thử.
- Đã kiểm tra trong Chrome thật: keyframe, đổi cảnh (bắt đúng 3 cảnh ở 0s, 25s, 50s), mỗi N giây, timestamp khớp qua các đoạn, lưu zip, lưu 1 ảnh PNG, lưu audio M4A và MP3.

## Rủi ro

- **Tốc độ chế độ Đổi cảnh** trong WASM: video 1080p 3 phút có thể mất vài phút. Vì vậy Keyframes là mặc định, Đổi cảnh ghi rõ "Slower".
- **Số keyframe khó đoán**: video từ màn hình hoặc nén mạnh có thể có rất ít keyframe (10 giây một ảnh), video quay điện thoại thì rất nhiều. Giới hạn 300 và bộ lọc ảnh gần giống giải quyết phần lớn.
- **Video rất lớn** (vài GB): WORKERFS tránh copy, nhưng audio WAV đầu ra vẫn nằm trong RAM. Cảnh báo khi WAV ước tính trên 1 GB.
- **Codec không hỗ trợ**: trình duyệt có thể phát được (preview chạy) nhưng ffmpeg.wasm không giải mã được. Cần báo lỗi riêng cho trường hợp này.

## Bước tiếp theo đề xuất

1. Duyệt mockup, chốt bố cục và các chế độ.
2. Làm `keyframes.ts` + test đọc `pts_time` trước (phần rủi ro nhất), thử trên vài video thật: điện thoại, màn hình, 4K.
3. Dựng tool đầy đủ theo cấu trúc trên.
