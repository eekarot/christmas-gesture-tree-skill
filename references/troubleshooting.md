# Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Browser says camera unavailable | Permission denied, another app owns camera, or `file://` URL | Use `http://localhost:5173`, allow camera access, close video apps |
| Hand not detected | Poor lighting, hand cropped, palm turned away | Face palm toward camera, move closer, keep wrist and fingertips visible |
| Gesture changes too often | Camera angle or threshold sensitivity | Improve hand pose and lighting first; adjust smoothing only if repeatable |
| Model file missing | First setup did not finish | Run `npm run setup` again |
| MediaPipe WASM error | WASM files not copied or runtime mismatch | Run `npm run setup`; do not mix CDN and local runtime versions. Since 2.0.1, `npm run check` reports which of the four files is missing |
| Cannot see "开启摄像头 / 添加照片" | The buttons sit under the intro headline; on mid-height windows the gesture guide panel used to overlap them (fixed in 2.0.1) | Maximise the window (or press F11) and reload. Verified clickable from 1920×1080 down to 700×480 |
| `npm run build` fails with `safe-delete` / `trash` | Sandboxed terminal intercepts removal of `dist` | Delete the `dist` folder by hand, then rerun |
| Story thumbnails blank | Fixed in 2.0.1 (thumbnail now uses the blob URL, not the not-yet-loaded texture) | Update to 2.0.1 |
| Black/slow 3D view | WebGL disabled or GPU acceleration off | Update browser, enable hardware acceleration, close heavy tabs |
| Port already in use | Another local service uses 5173 | Run `npm run dev -- --port 5174` |
| GIF export fails | Browser memory pressure or unsupported canvas readback | Close heavy tabs, keep GIF export at its default 5 seconds, use current Chrome/Edge |
| Video saved as WebM | Browser does not expose an MP4 MediaRecorder codec | This is expected; use the WebM file or try a browser with MP4 MediaRecorder support |
| Story dates look unexpected | Sorting uses file modification time, not necessarily EXIF capture time | Rename/reorder manually with ↑ ↓, or sort by filename |

The app has on-screen buttons and mouse drag as fallbacks if camera access is unavailable. Video/GIF export records the Three.js scene canvas only; it intentionally excludes the webpage controls and webcam preview.
