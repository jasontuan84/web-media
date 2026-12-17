<div align="center">

<img src="public/favicon.svg" alt="WebMedia logo" width="72" height="72" />

# WebMedia

**Bộ công cụ audio và video cho creator, chạy 100% trên trình duyệt bằng WebAssembly.**
File của bạn không bao giờ rời khỏi máy.

[![Version](https://img.shields.io/badge/version-1.0.0-8b5cf6)](CHANGELOG.md)
[![Node](https://img.shields.io/badge/node-%E2%89%A524-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-required-F69220?logo=pnpm&logoColor=white)](https://pnpm.io)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![ffmpeg.wasm](https://img.shields.io/badge/ffmpeg.wasm-0.12-007808?logo=ffmpeg&logoColor=white)](https://ffmpegwasm.netlify.app)

[**Live demo**](https://web-media.tuanquynh.com/) · [Changelog](CHANGELOG.md) · [Roadmap](TODO.md)

<img src="docs/screenshot.png" alt="Trang chủ WebMedia" width="820" />

</div>

## Mục lục

- [Tính năng](#tính-năng)
- [Bắt đầu](#bắt-đầu)
- [Dependencies](#dependencies)
- [Chi tiết từng tool](#chi-tiết-từng-tool)
- [Kiến trúc](#kiến-trúc)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Giới hạn](#giới-hạn)
- [License](#license)
- [Tác giả](#tác-giả)

## Thông tin

| | |
| --- | --- |
| Phiên bản | **1.0.0** ([CHANGELOG](CHANGELOG.md)) |
| Demo | [web-media.tuanquynh.com](https://web-media.tuanquynh.com/) |
| Tác giả | Jason Tuan · [tuanquynh.com](https://tuanquynh.com) · jasontuan.dev@gmail.com |
| Yêu cầu | Node 24+, pnpm, trình duyệt hỗ trợ WebAssembly (Chrome, Edge, Firefox, Safari bản mới) |

## Tính năng

- **Riêng tư tuyệt đối**: mọi xử lý chạy cục bộ trong trình duyệt, không upload lên server.
- **Không cần cài đặt**: mở trang là dùng, kéo thả file ở trang chủ để được gợi ý tool phù hợp.
- **Sức mạnh WebAssembly**: ffmpeg.wasm cho encode/decode, onnxruntime-web (WebGPU hoặc WASM) cho AI.
- **Giao diện creator**: theme tối/sáng/theo hệ thống, nền aurora, kính mờ, tôn trọng giảm chuyển động.

| Tool | Route | Nhóm | Mô tả |
| --- | --- | --- | --- |
| Audio Converter | `/tools/audio-convert` | Audio | Chuyển qua lại MP3, M4A, WAV, FLAC theo lô, chọn chất lượng |
| Audio Splitter | `/tools/audio-split` | Audio | Cắt audio thành nhiều part tại điểm bất kỳ hoặc theo khoảng thời gian, nhận cả video |
| Vocal Isolator | `/tools/vocal-isolator` | Audio | Tách bài hát thành Vocals và Music bằng AI, nhận diện tone và quãng giọng |
| Audio Editor | `/tools/audio-edit` | Audio | Editor đa track: sắp xếp, cắt, trim, fade, mix rồi export |
| Video Extract | `/tools/video-extract` | Video | Tách audio và keyframe từ video, chọn frame và lưu tất cả |

## Bắt đầu

```bash
git clone git@github.com:jasontuan84/web-media.git
cd web-media
pnpm install
pnpm models       # tải model AI (166 MB) vào public/models, không bắt buộc
pnpm dev          # http://localhost:5173
```

| Lệnh             | Tác dụng                                              |
| ---------------- | ----------------------------------------------------- |
| `pnpm dev`       | Chạy dev server, có header COOP/COEP                  |
| `pnpm build`     | Typecheck rồi build production vào `dist/`            |
| `pnpm preview`   | Chạy thử bản build                                    |
| `pnpm typecheck` | Chỉ chạy TypeScript                                   |
| `pnpm check`     | Biome: lint, format, sắp xếp import và class Tailwind |
| `pnpm check:fix` | Tự sửa những gì Biome sửa được                        |
| `pnpm test`      | Chạy unit test (Vitest)                               |
| `pnpm models`    | Tải và kiểm tra SHA-256 model AI vào `public/models/` |

## Dependencies

### Runtime

| Package | Version | Vai trò |
| --- | --- | --- |
| `react`, `react-dom` | ^19.3.1 | UI |
| `react-router` | ^8.5.4 | Routing, lazy load từng tool |
| `@ffmpeg/ffmpeg` | ^0.12.15 | ffmpeg.wasm API chạy trong Web Worker |
| `@ffmpeg/core` | ^0.12.10 | Core ffmpeg WASM single thread, serve từ chính domain |
| `@ffmpeg/util` | ^0.12.2 | Tiện ích tải file cho ffmpeg.wasm |
| `onnxruntime-web` | ^1.31.1 | Chạy model HT-Demucs (WebGPU / WASM) |
| `fflate` | ^0.8.4 | Đóng gói zip |
| `lucide-react` | ^1.92.0 | Icon |
| `clsx` | ^2.1.1 | Ghép class |

### Development

| Package | Version | Vai trò |
| --- | --- | --- |
| `vite` | ^8.4.3 | Dev server, bundler |
| `@vitejs/plugin-react` | ^6.3.1 | Plugin React cho Vite |
| `typescript` | ~7.0.2 | Kiểm tra kiểu |
| `tailwindcss`, `@tailwindcss/vite` | ^4.3.5 | Styling (Tailwind v4, không cần file config) |
| `@biomejs/biome` | ^2.6.11 | Lint và format thay ESLint + Prettier |
| `vitest` | ^5.1.2 | Unit test |
| `@types/react`, `@types/react-dom`, `@types/node` | ^19.3 / ^26.6 | Type definitions |

Danh sách chính xác nằm trong [`package.json`](package.json) và [`pnpm-lock.yaml`](pnpm-lock.yaml).

## Chi tiết từng tool

### Audio Converter

- Nhận nhiều file một lúc: chọn file, kéo thả vào ô, hoặc thả ở bất kỳ đâu trên trang. File không hỗ trợ bị bỏ qua kèm thông báo.
- Mỗi file có nút play, thời lượng và sóng âm (bấm vào sóng âm để tua). Sóng âm dùng decoder của trình duyệt, nếu không được thì dùng ffmpeg.wasm.
- Bấm Convert để chuyển toàn bộ danh sách, từng file một, có tiến độ từng file và nút dừng.
- Nút Download của mỗi file chỉ bật sau khi file đó convert xong. Có nút tải tất cả dạng `.zip`.
- Đổi cài đặt sau khi convert: file nào ra kết quả khác sẽ được đánh dấu và convert lại ở lần bấm sau.
- Cài đặt được lưu lại cho lần sau (localStorage).

| Đầu ra | Tuỳ chọn                                     | Mặc định     | Lệnh ffmpeg                                   |
| ------ | -------------------------------------------- | ------------ | --------------------------------------------- |
| MP3    | 128 / 192 / 256 / 320 kbps CBR               | 192 kbps     | `libmp3lame`, thẻ ID3v2.3                     |
| M4A    | AAC 128 / 192 / 256 kbps, hoặc ALAC lossless | AAC 256 kbps | `aac` hoặc `alac`, muxer `ipod`, `+faststart` |
| WAV    | 16-bit, 24-bit, 32-bit float                 | 16-bit       | `pcm_s16le`, `pcm_s24le`, `pcm_f32le`         |
| FLAC   | 16-bit, 24-bit                               | 16-bit       | `flac`, compression level 5                   |

Nâng cao (mọi định dạng): sample rate (giữ nguyên, 44.1 kHz, 48 kHz) và kênh (giữ nguyên, stereo, mono). Luồng audio đầu tiên được giữ, tag văn bản được chép sang, ảnh bìa bị bỏ.

Logic thuần nằm ở `src/tools/audio/convert/formats.ts` và có unit test.

### Audio Splitter

- Nhận một file audio hoặc video (chọn, kéo thả, hoặc thả ở bất kỳ đâu trên trang). Với video, audio được tách tự động: AAC, MP3, FLAC, ALAC, PCM được copy nguyên stream; codec khác (Opus, Vorbis…) được chuyển sang FLAC.
- Timeline kiểu CapCut: mỗi part là một clip có sóng âm riêng, bấm để chọn. Clip đang chọn có tay kéo trắng ở hai đầu để chỉnh điểm cắt. Thước thời gian, playhead kéo được, zoom 1x đến 32x, tự cuộn theo khi phát.
- Thanh công cụ: Undo/Redo, **Split** tại playhead (phím S), **Delete**/Restore clip đang chọn (phím Del), **Split evenly** thành N clip bằng nhau, **Reset** xoá hết điểm cắt và khôi phục mọi clip (vẫn undo được).
- **Snap** (nút nam châm, phím N, bật sẵn): khi kéo hoặc bấm trong vòng 10px quanh một điểm cắt hay đầu/cuối file, playhead hút đúng vào vị trí đó; tay kéo của clip hút vào playhead. Vạch vàng báo đang snap. Giữ Alt khi kéo để tạm bỏ snap.
- Khung **Selected clip**: nghe thử, nối với clip sau, xoá hoặc khôi phục.
- Khung **Cut a range**: nhập Start/End (`75`, `1:15.5`, `1m15s`) hoặc lấy từ playhead, bấm **Apply**: cắt tại hai mốc và chọn luôn clip ở giữa. Range tiếp theo tự nối ngay sau. Hàng **Length** (15s, 20s, 30s, 40s, 50s, 60s, Custom) đặt End = Start + độ dài; độ dài được giữ khi đổi Start (phím I/O lấy Start/End từ playhead) và khi Apply liên tục, sửa End bằng tay thì bỏ giữ.
- Clip bị xoá vẫn giữ chỗ trên timeline (gạch chéo) và không được export.
- Danh sách Clips đồng bộ với timeline. Export từng clip, nút Download chỉ bật khi đã export, tải tất cả dạng zip.
- Export "Original": MP3 và AAC được cắt bằng stream copy (không giảm chất lượng, chính xác tới frame ~25 ms); WAV, FLAC, ALAC được encode lại cùng codec (lossless, chính xác tới sample). Có thể chọn MP3, M4A, WAV, FLAC để re-encode.
- Phím tắt: Space phát, S cắt, Del xoá clip, ⌘Z/⌘⇧Z hoàn tác/làm lại, ←/→ nhích 0,1 giây (Shift 1 giây), Esc bỏ chọn, N bật/tắt snap, +/− zoom.

Logic thuần nằm ở `src/tools/audio/split/clips.ts` (timeline, lịch sử undo) và `src/tools/audio/split/split.ts` (thời gian, lệnh ffmpeg), đều có unit test.

### Vocal Isolator

- Nhận một file audio hoặc video giống Splitter (dùng chung hook nguồn `useSplitSource`). File gốc có nút play, thời lượng và sóng âm tua được.
- Hai engine:
  - **AI** (mặc định): HT-Demucs v4 dạng ONNX (MIT), chạy bằng onnxruntime-web trong Web Worker. Dùng WebGPU nếu có (thử một đoạn, ra NaN thì bỏ), không thì WASM nhiều luồng. Khoảng 4 giây cho mỗi đoạn 7,8 giây trên CPU 4 luồng.
  - **Fast**: lấy phần giữa của mix stereo theo tương quan L/R từng tần số (STFT), không cần tải gì, cần file stereo.
- Model AI tải một lần (166 MB) khi người dùng đồng ý, có thanh tiến độ, tốc độ, thời gian còn lại, nút Cancel và nút "Skip, use Fast". Tải xong được kiểm tra SHA-256, lưu trong Cache Storage và dùng lại offline. Có nút xoá model.
- Hai nguồn model, thử lần lượt: `/models/htdemucs_fp16weights.onnx` trên chính site, nếu không có (hoặc trả về HTML) thì tải từ Hugging Face CDN.
- Cài đặt: Quality (Standard: 1 lượt, overlap 25%; High: 2 lượt dịch pha, overlap 50%), Music track (Instruments hoặc Mix − vocals), với Fast thì Strength và dải tần giọng. Bật/tắt nhận diện tone.
- Kết quả: hai track Vocals và Music, mỗi track có play, thời lượng, sóng âm tua được và nút Download. Khung **Export as** bên phải chọn MP3 320 kbps, M4A, WAV, FLAC và tải cả hai dạng zip.
- **Key & vocal range**: tone đoán từ cao độ giọng hát (YIN) kết hợp chroma của phần nhạc, so với profile Krumhansl-Kessler; hiển thị tone, tone thay thế, độ tin cậy, quãng giọng (thấp nhất đến cao nhất, nốt hát nhiều nhất) trên bàn phím piano.
- Giới hạn 30 phút mỗi file vì cần nhiều bản float đầy đủ trong bộ nhớ.

Logic thuần ở `src/tools/audio/vocal/settings.ts` và `src/lib/dsp/` (FFT, WAV, chia đoạn, center extraction, nhận diện tone), đều có unit test.

**Triển khai:** `pnpm build` chép `public/models/*.onnx` vào `dist/models/` nếu đã chạy `pnpm models`. Một số hosting giới hạn dung lượng mỗi file (ví dụ Cloudflare Pages 25 MB); khi đó bỏ file model, site sẽ tự tải từ CDN. File model không được commit (đã có trong `.gitignore`).

## Kiến trúc

```
React UI  ──►  src/wasm (engine)  ──►  ffmpeg.wasm (chạy trong Web Worker riêng)
```

- UI không gọi ffmpeg trực tiếp, chỉ đi qua `ffmpegEngine` hoặc hook `useFFmpeg()`.
- Engine chỉ tải core (khoảng 32 MB) khi có tool cần đến. Trang chủ không bao giờ tải nó.
- Các job chạy lần lượt theo hàng đợi, có báo tiến độ và có thể huỷ bằng `AbortSignal`. Sau mỗi job, file tạm trong bộ nhớ được xoá.
- Huỷ job sẽ dừng hẳn worker rồi tạo worker mới, vì `AbortSignal` của ffmpeg.wasm chỉ từ chối promise mà không dừng việc encode.
- `writeFile` của ffmpeg.wasm chuyển quyền sở hữu buffer sang worker, nên engine luôn gửi bản sao.
- Lỗi của ffmpeg được trả về dưới dạng `FFmpegError`, kèm 20 dòng log cuối.
- Nếu ffmpeg.wasm bị crash (ví dụ `memory access out of bounds` sau nhiều job), engine tạo worker mới và chạy lại job đó một lần.
- File lớn được mount (WORKERFS) thay vì copy vào bộ nhớ của WASM. `ffmpegEngine.inspect()` đọc thời lượng và stream của file.
- Sóng âm: file ngắn được decode bằng trình duyệt; file trên 20 phút hoặc 150 MB được ffmpeg giảm về mono tần số thấp để không tốn bộ nhớ.

## Giao diện

- Tông tím chủ đạo, theme tối mặc định (có sáng và theo hệ thống).
- Nền "aurora" chuyển động chậm, bề mặt kính mờ (`glass`), chữ gradient (`text-gradient`), viền gradient xoay (`border-glow`), nút phát sáng (`btn-glow`). Các utility này nằm trong `src/index.css`.
- Tôn trọng cài đặt giảm chuyển động của hệ điều hành.

## Cấu trúc thư mục

```
src/
  wasm/                   Lớp WebAssembly, không phụ thuộc UI
    capabilities.ts       Phát hiện WASM, SharedArrayBuffer, WebCodecs, số core
    ffmpeg/engine.ts      Singleton ffmpeg.wasm: lazy load, hàng đợi, progress, dọn FS
    ffmpeg/useFFmpeg.ts   Hook React: status, progress, run()
    separator/            Worker onnxruntime-web (Demucs, Fast), tải/cache model
  tools/
    types.ts              ToolDefinition, ToolCategory
    categories.ts         Audio, Video
    registry.ts           Danh sách tool, tìm kiếm, lọc theo MIME
  pages/
    home/                 Hero, DropZone, CategorySection, ToolCard
    tool/ToolPage.tsx     Route /tools/:slug, lazy load component của tool
    NotFoundPage.tsx
    audio/convert/        Audio Converter: formats (logic thuần), queue, UI
    audio/split/          Audio Splitter: split (logic thuần), nguồn, export, editor, UI
    audio/vocal/          Vocal Isolator: settings (logic thuần), xử lý, model card, key card, UI
  components/layout/      Header, Footer, Logo, ThemeToggle, Aurora, RootLayout
  components/ui/          Button, Segmented, accent
  components/tool/        FileDropArea, thả file toàn trang
  components/media/       Waveform
  hooks/useTheme.ts
  lib/                    format, download, zip, media, probe, waveform, player, pendingFile
  lib/dsp/                FFT, WAV, chia đoạn overlap, center extraction, nhận diện tone
scripts/fetch-models.mjs  Tải model AI vào public/models
public/_headers           Header COOP/COEP cho Netlify, Cloudflare Pages
```

## Thêm một tool

1. Tạo component (export default), ví dụ `src/tools/video/extract-audio/ExtractAudioTool.tsx`.
2. Trong component:
   - Dùng `useFFmpeg()` để chạy lệnh ffmpeg và hiển thị tiến độ.
   - Gọi `takePendingFile()` để nhận file người dùng đã thả ở trang chủ (nếu có).
3. Thêm một entry vào mảng `tools` trong `src/tools/registry.ts`:

```ts
{
  slug: 'extract-audio',
  name: 'Extract audio',
  description: 'Save the soundtrack of a video as MP3, WAV or AAC.',
  category: 'video',
  icon: FileAudio,
  accepts: ['video/*'],
  load: () => import('./video/extract-audio/ExtractAudioTool'),
}
```

Tool sẽ tự xuất hiện ở trang chủ, trong ô tìm kiếm và tại `/tools/<slug>`. Mỗi tool được tách thành một chunk riêng.

## Cross-origin isolation

`vite.config.ts` (dev, preview) và `public/_headers` (hosting tĩnh) đặt hai header:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Hai header này bật `SharedArrayBuffer`, cần cho bản đa luồng `@ffmpeg/core-mt` sau này. Hệ quả: mọi tài nguyên từ domain khác (font, ảnh, script) phải có CORS hoặc CORP, nếu không sẽ bị chặn. Khi đổi header, sửa cả hai nơi.

## Module WASM tự viết

Khi cần logic mà ffmpeg không có (ví dụ phát hiện khoảng lặng), viết bằng Rust và `wasm-pack` trong thư mục `wasm/` ở gốc repo, build ra package rồi bọc lại trong `src/wasm/`. Phần này chưa được dựng, xem [TODO.md](TODO.md).

## Giới hạn

- WASM 32-bit dùng tối đa 4 GB bộ nhớ, thực tế mỗi tab chỉ ổn định ở mức 1 đến 2 GB. File quá lớn có thể làm tab bị crash.
- Bản single thread chậm hơn ffmpeg native khoảng 2 đến 5 lần.
- Vocal Isolator chạy AI trên CPU khá chậm (khoảng 2 phút cho bài 3 phút). onnxruntime-web phải tắt graph optimization để không hết bộ nhớ WASM.
- Nhận diện tone là ước lượng: dễ nhầm giữa tone trưởng và tone thứ song song (C major và A minor).

## License

Mã nguồn dự án hiện chưa gắn license công khai (mọi quyền thuộc tác giả). License của các thành phần bên thứ ba:

| Thành phần | License |
| --- | --- |
| Model HT-Demucs ONNX (StemSplitio/htdemucs-onnx) | MIT |
| onnxruntime-web | MIT |
| `@ffmpeg/core` | GPL-2.0-or-later |

`@ffmpeg/core` theo GPL-2.0-or-later. Cần xem xét trước khi phát hành nếu sản phẩm là thương mại hoặc không công khai mã nguồn.

## Tác giả

**Jason Tuan**

- Website: [tuanquynh.com](https://tuanquynh.com)
- Email: jasontuan.dev@gmail.com
- GitHub: [@jasontuan84](https://github.com/jasontuan84)
