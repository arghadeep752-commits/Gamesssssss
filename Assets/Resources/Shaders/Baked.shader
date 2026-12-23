// The house: paint colour x baked light in the vertices, surface detail from a real photo.
Shader "EvilVlogger/Baked"
{
    Properties { _MainTex ("Photo detail", 2D) = "gray" {} _Detail ("Detail strength", Float) = 0 _Glow ("Glowing", Float) = 0 }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "EVCommon.cginc"
            sampler2D _MainTex; float4 _MainTex_ST; float _Detail, _Glow;
            struct A { float4 v : POSITION; float3 n : NORMAL; float2 uv : TEXCOORD0; float4 off : TEXCOORD1; float4 on : COLOR; };
            struct V { float4 p : SV_POSITION; float2 uv : TEXCOORD0; float3 c : TEXCOORD1; float3 w : TEXCOORD2; float3 n : TEXCOORD3; float3 al : TEXCOORD4; };
            V vert(A i)
            {
                V o; o.p = UnityObjectToClipPos(i.v); o.uv = TRANSFORM_TEX(i.uv, _MainTex);
                float3 a = EVDecode(i.on.rgb), b = EVDecode(i.off.rgb) * 1.9 + a * float3(0.012, 0.017, 0.03);
                o.c = lerp(a, b, _EVFinale);
                o.al = saturate(normalize(a + b + 1e-4)) * 0.35;
                o.w = mul(unity_ObjectToWorld, i.v).xyz; o.n = UnityObjectToWorldNormal(i.n);
                return o;
            }
            float4 frag(V i) : SV_Target
            {
                float3 t = lerp(1.0, tex2D(_MainTex, i.uv).rgb * 2.0, _Detail);
                float3 c = i.c * t + i.al * t * EVPhoneLight(i.w, normalize(i.n)) * (1.0 - _Glow);
                return float4(EVFinish(c * lerp(1.0, 1.0 - _EVFinale, _Glow), i.p.xy), 1);
            }
            ENDCG
        }
    }
}
