# Gesture design and behavior

## Gesture priority

Pinch has priority over fist/open-palm because thumb and index finger may otherwise be counted as extended. The app requires several consecutive frames before switching gesture state to reduce flicker.

## Landmark indices

MediaPipe Hand Landmarker returns 21 landmarks. The app uses wrist (0), thumb tip (4), index tip/PIP (8/6), middle tip/PIP (12/10), ring tip/PIP (16/14), and pinky tip/PIP (20/18).

## Heuristic classifier

- Pinch: normalized distance between thumb tip and index tip is below a threshold.
- Finger extension: tip-to-wrist distance is sufficiently larger than PIP-to-wrist distance.
- Fist: no more than one finger is extended.
- Open palm: at least four fingers are extended.
- Otherwise: neutral; retain the last visual state and continue palm tracking.

These are practical heuristics, not a universal hand-pose classifier. Camera angle, mirrored preview, hand rotation, distance, and lighting affect detection. Tune thresholds only if users report repeatable problems.

## Scene transitions

Each particle has two deterministic target arrays: a cone/spiral tree and a spherical star cloud. The render loop interpolates current positions toward the active target instead of rebuilding geometry. This keeps transitions smooth and avoids allocating thousands of objects per frame.

## Photo focus

Uploaded photos become framed Three.js planes. Their projected screen positions are compared with the mirrored hand position on pinch. The nearest photo is animated toward the foreground and enlarged. If the user has uploaded no photos, the UI explains the upload action.


## v2 creation tools

- Theme presets recolor particle vertex buffers, star/light accents, photo frames, scene background, and fog.
- Photo story order can use the file modification timestamp or filename; manual ↑ / ↓ controls provide a deterministic custom order. The displayed date is not guaranteed to be EXIF capture time.
- The story caption is drawn to a CanvasTexture inside the Three.js scene so it is included in scene recordings.
- Video export uses `HTMLCanvasElement.captureStream()` and `MediaRecorder`; it selects MP4 only when the browser reports support, otherwise WebM.
- GIF export samples the rendered scene at 480×270 for about five seconds and encodes frames locally with gifenc.
