// Finds the player's hand off the main thread, so aiming never stutters.
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
let hand = null, last = 0;
self.onmessage = async ({ data }) => {
  if (data.init) {
    try {
      const files = await FilesetResolver.forVisionTasks(data.base + 'wasm');
      hand = await HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: data.base + 'hand_landmarker.task', delegate: 'CPU' }, runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: 0.45, minHandPresenceConfidence: 0.45, minTrackingConfidence: 0.4 });
      self.postMessage({ ready: true });
    } catch (e) { self.postMessage({ error: String(e && e.message || e) }); }
    return;
  }
  const t0 = performance.now(); let pts = null;
  try { last = Math.max(last + 1, data.t); const r = hand.detectForVideo(data.img, last); if (r.landmarks && r.landmarks[0]) pts = r.landmarks[0].map(p => [p.x, p.y, p.z]); } catch (e) { self.postMessage({ error: String(e && e.message || e) }); }
  data.img.close(); self.postMessage({ pts, ms: performance.now() - t0, t: data.t });
};
