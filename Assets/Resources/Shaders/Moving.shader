// Doors, items and Vikku: own colour, lit by the light measured where they stand.
Shader "EvilVlogger/Moving"
{
    Properties { _MainTex ("Photo detail", 2D) = "gray" {} _Detail ("Detail strength", Float) = 0 _Glow ("Glowing", Float) = 0
                 _Amb ("Light here", Vector) = (0.1,0.1,0.1,0) _Dir ("Light direction", Vector) = (0,1,0,0) }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "EVCommon.cginc"
            sampler2D _MainTex; float4 _MainTex_ST; float _Detail, _Glow; float4 _Amb, _Dir;
            struct A { float4 v : POSITION; float3 n : NORMAL; float2 uv : TEXCOORD0; float4 c : COLOR; };
            struct V { float4 p : SV_POSITION; float2 uv : TEXCOORD0; float3 c : TEXCOORD1; float3 w : TEXCOORD2; float3 n : TEXCOORD3; };
            V vert(A i)
            {
                V o; o.p = UnityObjectToClipPos(i.v); o.uv = TRANSFORM_TEX(i.uv, _MainTex); o.c = EVDecode(i.c.rgb);
                o.w = mul(unity_ObjectToWorld, i.v).xyz; o.n = UnityObjectToWorldNormal(i.n);
                return o;
            }
            float4 frag(V i) : SV_Target
            {
                float3 n = normalize(i.n);
                float3 t = lerp(1.0, tex2D(_MainTex, i.uv).rgb * 2.0, _Detail);
                float wrap = 0.35 + 1.3 * saturate(dot(n, _Dir.xyz) * 0.6 + 0.4);
                float3 lit = i.c * t * (_Amb.rgb * wrap + EVPhoneLight(i.w, n));
                return float4(EVFinish(lerp(lit, i.c, _Glow), i.p.xy), 1);
            }
            ENDCG
        }
    }
}
