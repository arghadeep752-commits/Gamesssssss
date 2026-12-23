#ifndef EV_COMMON
#define EV_COMMON
#include "UnityCG.cginc"
float _EVFinale;      // 0 = lights on, 1 = after the stream is cut
float _EVExposure;
float4 _EVPhone;      // xyz = Vikku's phone light, w = strength
float4 _EVPhoneDir;

float3 EVDecode(float3 c) { return c * c * 4.0; }

// the narrow, cold light of the phone he holds
float3 EVPhoneLight(float3 wp, float3 n)
{
    float3 l = _EVPhone.xyz - wp;
    float d2 = max(dot(l, l), 0.05);
    l /= sqrt(d2);
    float cone = smoothstep(0.55, 0.92, dot(-l, _EVPhoneDir.xyz));
    return float3(0.75, 0.88, 1.0) * (_EVPhone.w * cone * saturate(dot(n, l)) / (1.0 + d2 * 0.9));
}

float3 EVFinish(float3 c, float2 sp)
{
    c *= _EVExposure;
    c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);
    float g = frac(52.9829189 * frac(dot(sp, float2(0.06711056, 0.00583715))));   // hides 8-bit steps in the dark
    return saturate(c) + (g - 0.5) / 255.0;
}
#endif
