// On-screen mobile controls (virtual joystick, look area and buttons) that drive Input.GetAxis /
// GetButton / GetKey, configured per project in Player Settings > Mobile Controls.
import { Input } from './core.js';

export function createMobileControls(host, cfg) {
  const root = document.createElement('div');
  root.className = 'uni-mobile-controls';
  Object.assign(root.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: '50', userSelect: 'none' });
  host.appendChild(root);
  const css = (el, o) => Object.assign(el.style, o);
  const parts = [];
  if (cfg.joystick) {
    const base = document.createElement('div'); const knob = document.createElement('div');
    css(base, { position: 'absolute', left: '24px', bottom: '24px', width: '140px', height: '140px', borderRadius: '50%', background: 'rgba(255,255,255,.14)', border: '2px solid rgba(255,255,255,.35)', pointerEvents: 'auto', touchAction: 'none' });
    css(knob, { position: 'absolute', left: '50%', top: '50%', width: '62px', height: '62px', marginLeft: '-31px', marginTop: '-31px', borderRadius: '50%', background: 'rgba(255,255,255,.55)' });
    base.appendChild(knob); root.appendChild(base); base.classList.add('ui-hit');
    let id = null;
    const move = (e) => { const r = base.getBoundingClientRect(); let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), dy = -(e.clientY - (r.top + r.height / 2)) / (r.height / 2); const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; } if (cfg.joystickAxis === 'Horizontal') dy = 0; Input._virtualAxes.h = dx; Input._virtualAxes.v = dy; knob.style.transform = `translate(${dx * r.width / 2}px, ${-dy * r.height / 2}px)`; };
    base.addEventListener('pointerdown', (e) => { e.stopPropagation(); id = e.pointerId; base.setPointerCapture(id); move(e); });
    base.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const up = (e) => { if (e.pointerId !== id) return; id = null; Input._virtualAxes.h = 0; Input._virtualAxes.v = 0; knob.style.transform = ''; };
    base.addEventListener('pointerup', up); base.addEventListener('pointercancel', up);
    parts.push(base);
  }
  if (cfg.look) {
    const area = document.createElement('div');
    css(area, { position: 'absolute', right: '0', top: '0', width: '55%', height: '100%', pointerEvents: 'auto', touchAction: 'none' });
    root.appendChild(area); area.classList.add('ui-hit');
    let id = null, lx = 0, ly = 0;
    area.addEventListener('pointerdown', (e) => { if (id !== null) return; e.stopPropagation(); id = e.pointerId; lx = e.clientX; ly = e.clientY; area.setPointerCapture(id); });
    area.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const s = cfg.lookSensitivity || 0.12; Input._pendLook.x += (e.clientX - lx) * s; Input._pendLook.y -= (e.clientY - ly) * s; lx = e.clientX; ly = e.clientY; });
    const up = (e) => { if (e.pointerId === id) id = null; };
    area.addEventListener('pointerup', up); area.addEventListener('pointercancel', up);
    parts.push(area);
  }
  const buttons = cfg.buttons || [];
  buttons.forEach((b, i) => {
    const el = document.createElement('div'); el.textContent = b.label || b.key;
    const col = i % 2, row = Math.floor(i / 2);
    css(el, { position: 'absolute', right: (24 + col * 92) + 'px', bottom: (36 + row * 92 + (col ? 40 : 0)) + 'px', width: '78px', height: '78px', borderRadius: '50%', background: 'rgba(255,255,255,.2)', border: '2px solid rgba(255,255,255,.45)', color: '#fff', font: '600 14px system-ui, sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'auto', touchAction: 'none', textShadow: '0 1px 2px #000' });
    el.classList.add('ui-hit'); root.appendChild(el);
    const keys = [b.key].concat(b.key === 'Space' ? ['btn:Jump'] : b.key === 'Mouse0' || b.key === 'LeftControl' ? ['btn:Fire1'] : []);
    if (b.button) keys.push('btn:' + b.button);
    el.addEventListener('pointerdown', (e) => { e.stopPropagation(); el.setPointerCapture(e.pointerId); el.style.background = 'rgba(255,255,255,.45)'; for (const k of keys) Input.pressVirtual(k, true); });
    const up = () => { el.style.background = 'rgba(255,255,255,.2)'; for (const k of keys) Input.pressVirtual(k, false); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  return { root, destroy() { root.remove(); Input._virtualAxes.h = 0; Input._virtualAxes.v = 0; for (const b of buttons) Input.pressVirtual(b.key, false); } };
}
