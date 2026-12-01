---
name: christmas-gesture-tree
description: Create, install, launch, customize, record, or troubleshoot a fully local gesture-controlled 3D Christmas tree. Use when a user asks for a hand-tracked particle Christmas tree, fist/open-palm/pinch gestures, photo ornaments, four visual themes, a photo story slideshow, or a local MP4/WebM or GIF export of the scene. Designed for non-coders; the agent should do the setup and explain only the few actions the user must take.
---

# Christmas Gesture Tree Skill

Version: 2.0.1

Help a non-technical user create and run a local, webcam-controlled 3D Christmas tree. The deliverable is a local browser app, not a hosted website and not an AI-generated video.

## Product promise

- Runs on the user's computer at `http://localhost:5173`.
- Uses the webcam and on-device MediaPipe Hand Landmarker for gesture detection.
- Uses Three.js/WebGL for the particle tree, star field, photo ornaments, and transitions.
- No cloud server, database, LLM API key, login, or upload of camera frames/photos.
- First setup needs internet to install npm packages and download the MediaPipe model/WASM assets. After setup, the app's runtime is local. Camera access requires localhost (or HTTPS); do not tell the user to open `index.html` directly.

## Supported gestures

1. Fist: transition particles from the surrounding cloud into a conical Christmas tree.
2. Open palm: scatter particles outward into a star cloud.
3. Thumb-index pinch: focus the photo ornament nearest the hand's screen position; if no photos exist, explain how to add one.
4. Move the palm: rotate/tilt the scene. The app smooths movement to avoid jitter.
5. Upload photos: multiple local images become framed ornaments on the tree. Images are processed in the browser and are not sent to a server.

The app also includes mouse drag, keyboard, and on-screen controls as fallbacks. Gesture thresholds are heuristic and depend on camera angle, lighting, and hand orientation; never promise perfect recognition.

## Workflow

### 1. Confirm the environment without burdening the user

- Inspect the current workspace and OS. Do not overwrite an existing project.
- Check `node --version` and `npm --version` if shell access is available. Require Node.js 20 or newer.
- If Node.js is missing, provide the official Node.js download page and ask the user to install it; do not silently install system software.
- Default project directory: `christmas-gesture-tree` under the current workspace. If the user names a directory, use that instead.

### 2. Create the app from the bundled template

- Copy the complete contents of `assets/app-template/` into the target project directory.
- Preserve user files. If the target is non-empty, inspect it and either integrate safely or ask before replacing conflicting files.
- Install dependencies with `npm install`.
- Run `npm run setup` to copy MediaPipe WASM assets into `public/wasm` and download the Hand Landmarker model into `public/models/hand_landmarker.task`. This script is idempotent: re-running it overwrites files in place and never deletes an existing copy, so it is safe to retry.
- If network access is blocked, explain that the first-time model download is required and show the exact retry command. Do not substitute a CDN runtime because the project is intended to work locally after setup. If the in-script download stalls, fetch the same URL with curl into `public/models/hand_landmarker.task` and re-run `npm run setup`.
- Run `npm run check` and fix errors before launching. It validates all four required MediaPipe files (`vision_wasm_internal.js/.wasm` and `vision_wasm_nosimd_internal.js/.wasm`), then type-checks and builds. A missing or truncated file fails here instead of failing later in the browser.
- Keep the bundled `start-windows.bat` and `start-macos-linux.sh` launchers in the copied app; they are optional one-click launch paths for non-technical users.

### 3. Launch

- Start `npm run dev -- --host 127.0.0.1` in a persistent terminal/session. If the user prefers a one-click launcher, use `start-windows.bat` on Windows or `bash start-macos-linux.sh` on macOS/Linux.
- Tell the user to open `http://localhost:5173` in Chrome or Edge, then click **开启摄像头** and allow camera access.
- For v2, explain the theme selector, **照片故事** editor, **录制视频** toggle, and **导出 GIF** button in plain language. Explain that MP4 support depends on the browser; WebM is the automatic fallback.
- Do not claim the browser opened unless the environment confirms it. If browser opening is available, open the local URL.
- Keep the server running while the user interacts. If the environment cannot keep a process alive, provide the one command needed to start it again.

### 4. Explain the controls in plain language

- 握拳：聚合成圣诞树。
- 张开手掌：粒子炸开成星云。
- 拇指和食指捏合：聚焦照片。
- 左右/上下移动手掌：旋转场景。
- 上传照片：添加自己的照片装饰，最多 18 张。
- 主题下拉：经典金色、圣诞绿、冰雪蓝、赛博朋克，切换后粒子、灯光、背景和相框一起变。
- 照片故事：可改说明、按修改时间或文件名排序、↑↓ 调顺序、移除、自动播放（每张约 4 秒）。
- 录制视频：点一次开始、再点一次停止并保存；浏览器支持时导出 MP4，否则自动导出 WebM。
- 导出 GIF：固定 480×270、约 5 秒、本地用 gifenc 编码，生成期间按钮显示进度。
- 鼠标拖动和页面按钮可作为备用操作。

Video and GIF capture the 3D canvas only — no page UI and no webcam preview. The first two buttons ("开启摄像头", "添加照片") sit right under the intro headline on the left, directly above the gesture guide panel.

Avoid technical explanations unless asked. Ask the user to keep one hand visible, palm facing the camera, with good front lighting and a plain background.

### 5. Troubleshoot in this order

- Camera blocked: check browser site permissions; use `localhost`, not `file://`; close other apps using the camera.
- No hand detected: improve lighting, move hand into the preview, face palm toward camera, keep the whole hand in frame.
- Model/WASM missing: rerun `npm run setup` and `npm run check`. Since 2.0.1 the check fails loudly when any of the four MediaPipe files is absent or truncated, instead of passing and breaking later in the browser.
- Cannot find the "开启摄像头 / 添加照片" buttons: they live under the intro headline on the left, above the gesture guide panel. Since 2.0.1 they stay clickable from a 1920×1080 window down to 700×480; if they are still hidden, the window is extremely short — maximise it (F11) and reload.
- `npm run build`/`npm run check` fails with a `safe-delete` or `trash` error inside a sandboxed terminal: delete the `dist` folder manually (Explorer or PowerShell) and rerun; some agent sandboxes intercept directory removal.
- WebGL issue: update Chrome/Edge and enable hardware acceleration; lower particle count in `src/main.ts` only if necessary.
- Port busy: start with `npm run dev -- --port 5174` and tell the user the new URL.
- GIF or recording fails: close other GPU-heavy tabs, keep the GIF at its default five seconds, and do not run a recording and a GIF export at the same time.
- npm install failure: report the exact failing package/network error; do not delete the lockfile or global npm cache without permission.

## Safety and privacy

- Camera access must be initiated by the user through the UI. Do not turn on the camera silently.
- Camera frames are processed in the browser; do not add telemetry, analytics, remote logging, or network image uploads.
- Uploaded photos remain in browser memory for the current session. Do not persist, upload, or copy them elsewhere unless the user explicitly asks.
- Do not run destructive cleanup commands. Do not overwrite existing files without confirmation.
- Do not claim offline-first until the model and WASM assets have been downloaded successfully. After successful setup, normal app runtime should not need external requests.

## Completion checklist

Before saying the project is ready, verify:

- `npm run check` passes. Since 2.0.1 this means all four MediaPipe files and the model were verified, then TypeScript and the production build succeeded.
- `public/models/hand_landmarker.task` exists and is larger than 1 MB.
- `public/wasm/` contains all four files: `vision_wasm_internal.js`, `vision_wasm_internal.wasm`, `vision_wasm_nosimd_internal.js`, `vision_wasm_nosimd_internal.wasm`.
- The dev server starts and serves the app.
- The two primary buttons ("开启摄像头", "添加照片") are visible and clickable at a short window size too — check around 1024×600 and 1280×700, not only at full screen; at those heights the gesture guide panel used to cover them.
- The user knows the local URL and must click the camera permission button.
- Explain that video/GIF export captures the 3D canvas, not the surrounding app controls or webcam preview.
- Never promise MP4 on every browser; report the actual selected format or the WebM fallback.

If a webcam is unavailable in the agent environment, do not claim gesture recognition has been hardware-tested. State that build/setup checks passed and ask the user to test the camera on their machine.
