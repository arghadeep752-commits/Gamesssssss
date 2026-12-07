// Liquid-glass lens. A thick convex lens with a flat middle and a steep
// bevel: the middle magnifies what it carries, the bevel bends it hard and
// splits the colours, and a milky frost turns it into the resting dome.
// Tuned against the reel with tool/dev/lens_proto.py, which runs the same math.

#include <flutter/runtime_effect.glsl>

uniform vec2 uCenter;     // 0-1   lens centre, logical px
uniform float uRadius;    // 2     lens radius, logical px
uniform float uFrost;     // 3     0 clear glass, 1 milky dome
uniform float uRefract;   // 4     strength of the bevel
uniform float uDisperse;  // 5     colour split at the bevel
uniform float uIri;       // 6     thin-film tint along the rim while moving
uniform float uMag;       // 7     sample scale in the middle (<1 magnifies)
uniform float uContent;   // 8     how much of the carried content shows
uniform float uSpan;      // 9     texture half-size in lens radii
uniform vec2 uStretch;    // 10-11 liquid stretch along the motion
uniform float uDpr;       // 12    device pixel ratio, for a crisp edge
uniform float uQuality;   // 13    0 one sample, 1 three samples
uniform vec4 uBg;         // 14-17 page colour behind the lens
uniform sampler2D uTex;   // content the lens carries, premultiplied

out vec4 fragColor;

vec3 contentAt(vec2 sq, vec3 bg) {
  vec2 uv = sq / (2.0 * uSpan) + 0.5;
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  vec4 t = texture(uTex, clamp(uv, 0.0, 1.0)) * inside;
  return t.rgb * uContent + bg * (1.0 - t.a * uContent);
}

vec2 refractOffset(vec3 n, float eta) {
  float cosi = n.z;
  float k = 1.0 - eta * eta * (1.0 - cosi * cosi);
  vec3 t = vec3(0.0, 0.0, -eta) + (eta * cosi - sqrt(max(k, 0.0))) * n;
  return t.xy / max(-t.z, 0.25);
}

void main() {
  vec2 p = FlutterFragCoord().xy;
  vec2 d = p - uCenter;

  float s = length(uStretch);
  vec2 dir = vec2(1.0, 0.0);
  if (s > 0.0001) {
    dir = uStretch / s;
  }
  vec2 perp = vec2(-dir.y, dir.x);
  float a = dot(d, dir) / (1.0 + s);
  float b = dot(d, perp) / (1.0 - 0.45 * s);
  vec2 q = (dir * a + perp * b) / uRadius;
  float r = length(q);

  float alpha = clamp((1.0 - r) * uRadius * uDpr + 0.5, 0.0, 1.0);
  if (alpha <= 0.0) {
    fragColor = vec4(0.0);
    return;
  }

  // Surface: h(r) = (1 - r^k)^(1/k). Flat in the middle, steep at the rim.
  float flatness = 2.6;
  float rr = min(r, 0.999);
  float rk = pow(rr, flatness);
  float h = pow(max(1.0 - rk, 0.0), 1.0 / flatness);
  float slope = pow(rr, flatness - 1.0) * pow(max(1.0 - rk, 0.0001), 1.0 / flatness - 1.0);
  slope = clamp(slope, 0.0, 8.0) * uRefract;
  vec2 outward = q / max(r, 0.0001);
  vec3 n = normalize(vec3(outward * slope, 1.0));

  vec3 bg = uBg.rgb;
  vec2 base = q * uMag;
  vec3 col = vec3(0.0);
  if (uQuality > 0.5) {
    float er = 1.0 / (1.5 - 0.09 * uDisperse);
    float eg = 1.0 / 1.5;
    float eb = 1.0 / (1.5 + 0.09 * uDisperse);
    col.r = contentAt(base + refractOffset(n, er) * 0.6, bg).r;
    col.g = contentAt(base + refractOffset(n, eg) * 0.6, bg).g;
    col.b = contentAt(base + refractOffset(n, eb) * 0.6, bg).b;
  } else {
    col = contentAt(base + refractOffset(n, 1.0 / 1.5) * 0.6, bg);
  }

  // Frost: milky glass, whiter where it is thick and towards the top.
  float mw = 0.30 + 0.38 * h + 0.10 * clamp(-q.y, 0.0, 1.0);
  vec3 milk = mix(bg, vec3(1.0), mw);
  col = mix(col, milk, uFrost);

  // Light from the top left.
  vec3 L = normalize(vec3(-0.45, -0.85, 0.75));
  vec3 halfway = normalize(L + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(n, halfway), 0.0), 220.0) * (0.12 + 0.18 * uFrost);
  col += vec3(spec);
  float fres = pow(max(1.0 - n.z, 0.0), 2.5);
  float top = clamp(0.5 - q.y * 0.5, 0.0, 1.0);
  col = mix(col, vec3(1.0), fres * 0.16 * top);
  col *= 1.0 - 0.08 * fres * max(q.y, 0.0);
  float ring = smoothstep(0.955, 0.985, r) * (1.0 - smoothstep(0.985, 1.0, r));
  col = mix(col, vec3(1.0), ring * 0.28);

  // Thin-film tint along the rim while the glass moves, strongest below.
  float band = smoothstep(0.80, 0.94, r) * (1.0 - smoothstep(0.97, 1.0, r));
  band *= 0.35 + 0.65 * clamp(q.y * 0.8 + 0.4, 0.0, 1.0);
  vec3 iri = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + 0.55 + r * 0.9 + q.y * 0.22 + q.x * 0.12));
  col = mix(col, iri, band * uIri * 0.75);

  col = clamp(col, 0.0, 1.0);
  fragColor = vec4(col * alpha, alpha);
}
