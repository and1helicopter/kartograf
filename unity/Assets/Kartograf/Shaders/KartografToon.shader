// Картограф: cel shading for the map styles «anime» and «toon» (URP): one hard step between light and shade, the shade
// a cooler tone of the colour, real shadows from the sun, and an ink outline pushed out in screen space.
Shader "Kartograf/Toon"
{
    Properties
    {
        _BaseColor ("Color", Color) = (1,1,1,1)
        _BaseMap ("Texture", 2D) = "white" {}
        _ShadeColor ("Shade (multiplier)", Color) = (0.66,0.64,0.8,1)
        _ShadeStep ("Shade step", Range(-1,1)) = 0.08
        _ShadeSoft ("Shade softness", Range(0.001,0.5)) = 0.03
        _OutlineWidth ("Outline width (share of the screen)", Range(0,0.01)) = 0.0016
        _OutlineColor ("Outline colour", Color) = (0.13,0.1,0.15,1)
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }
        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
        CBUFFER_START(UnityPerMaterial)
            float4 _BaseColor; float4 _BaseMap_ST; float4 _ShadeColor; float _ShadeStep; float _ShadeSoft; float _OutlineWidth; float4 _OutlineColor;
        CBUFFER_END
        TEXTURE2D(_BaseMap); SAMPLER(sampler_BaseMap);
        ENDHLSL

        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode"="UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            #pragma multi_compile_fog
            #pragma multi_compile_instancing
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
            struct Attributes { float4 positionOS : POSITION; float3 normalOS : NORMAL; float2 uv : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct Varyings { float4 positionCS : SV_POSITION; float3 positionWS : TEXCOORD0; float3 normalWS : TEXCOORD1; float2 uv : TEXCOORD2; float fog : TEXCOORD3; UNITY_VERTEX_INPUT_INSTANCE_ID UNITY_VERTEX_OUTPUT_STEREO };
            Varyings vert(Attributes i)
            {
                Varyings o = (Varyings)0; UNITY_SETUP_INSTANCE_ID(i); UNITY_TRANSFER_INSTANCE_ID(i, o); UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
                VertexPositionInputs p = GetVertexPositionInputs(i.positionOS.xyz);
                o.positionCS = p.positionCS; o.positionWS = p.positionWS; o.normalWS = TransformObjectToWorldNormal(i.normalOS);
                o.uv = TRANSFORM_TEX(i.uv, _BaseMap); o.fog = ComputeFogFactor(p.positionCS.z);
                return o;
            }
            half4 frag(Varyings i) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(i);
                Light L = GetMainLight(TransformWorldToShadowCoord(i.positionWS));
                float3 n = normalize(i.normalWS);
                float lit = smoothstep(_ShadeStep - _ShadeSoft, _ShadeStep + _ShadeSoft, dot(n, L.direction)) * step(0.5, L.shadowAttenuation);
                half3 baseC = (SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, i.uv) * _BaseColor).rgb;
                half3 light = L.color * 0.82 + SampleSH(n) * 0.42;
                half3 c = baseC * lerp(_ShadeColor.rgb, half3(1, 1, 1), lit) * light;
                return half4(MixFog(c, i.fog), 1);
            }
            ENDHLSL
        }

        Pass
        {
            Name "Outline"
            Tags { "LightMode"="SRPDefaultUnlit" }
            Cull Front
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_fog
            #pragma multi_compile_instancing
            // UV3 holds the normals averaged over each corner (written by the importer), so faceted shapes stay closed
            struct Attributes { float4 positionOS : POSITION; float3 normalOS : NORMAL; float3 outlineOS : TEXCOORD3; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct Varyings { float4 positionCS : SV_POSITION; float fog : TEXCOORD0; UNITY_VERTEX_OUTPUT_STEREO };
            Varyings vert(Attributes i)
            {
                Varyings o = (Varyings)0; UNITY_SETUP_INSTANCE_ID(i); UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
                float3 nOS = dot(i.outlineOS, i.outlineOS) > 0.01 ? i.outlineOS : i.normalOS;
                float4 cs = TransformObjectToHClip(i.positionOS.xyz);
                float3 nCS = TransformWorldToHClipDir(TransformObjectToWorldNormal(nOS));
                float2 d = nCS.xy; float len = max(length(d), 1e-5); d /= len;
                d.x *= _ScreenParams.y / _ScreenParams.x;
                cs.xy += d * _OutlineWidth * 2.0 * cs.w;
                o.positionCS = cs; o.fog = ComputeFogFactor(cs.z);
                return o;
            }
            half4 frag(Varyings i) : SV_Target { return half4(MixFog(_OutlineColor.rgb, i.fog), 1); }
            ENDHLSL
        }

        UsePass "Universal Render Pipeline/Lit/SHADOWCASTER"
        UsePass "Universal Render Pipeline/Lit/DEPTHONLY"
        UsePass "Universal Render Pipeline/Lit/DEPTHNORMALS"
    }
    FallBack "Universal Render Pipeline/Lit"
}
