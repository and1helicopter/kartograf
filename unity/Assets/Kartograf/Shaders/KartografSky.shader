// Картограф: the sky of a map style — a gradient from the horizon to the zenith, the ground colour below the horizon,
// a sun disk with a glow. Optional bands for the pixel style. Works as a skybox in URP and in the built-in pipeline.
Shader "Kartograf/SkyGradient"
{
    Properties
    {
        _Zenith ("Zenith", Color) = (0.25,0.5,0.85,1)
        _Horizon ("Horizon", Color) = (0.78,0.88,0.95,1)
        _Ground ("Ground", Color) = (0.42,0.41,0.37,1)
        _SunColor ("Sun", Color) = (1,0.95,0.86,1)
        _SunDir ("Direction to the sun", Vector) = (0.4,0.6,0.4,0)
        _SunSize ("Sun size", Range(0,0.2)) = 0.025
        _Exponent ("Gradient exponent", Range(0.2,4)) = 0.6
        _Bands ("Bands (0 = smooth)", Float) = 0
    }
    SubShader
    {
        Tags { "Queue"="Background" "RenderType"="Background" "PreviewType"="Skybox" }
        Cull Off ZWrite Off
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            fixed4 _Zenith, _Horizon, _Ground, _SunColor; float4 _SunDir; float _SunSize, _Exponent, _Bands;
            struct v2f { float4 pos : SV_POSITION; float3 dir : TEXCOORD0; };
            v2f vert(appdata_base v) { v2f o; o.pos = UnityObjectToClipPos(v.vertex); o.dir = v.vertex.xyz; return o; }
            fixed4 frag(v2f i) : SV_Target
            {
                float3 d = normalize(i.dir);
                float t = pow(saturate(d.y), _Exponent);
                if (_Bands > 0.5) t = floor(t * _Bands + 0.5) / _Bands;
                fixed3 c = d.y >= 0 ? lerp(_Horizon.rgb, _Zenith.rgb, t) : lerp(_Horizon.rgb, _Ground.rgb, saturate(-d.y * 5));
                float s = dot(d, normalize(_SunDir.xyz));
                float disk = smoothstep(1 - _SunSize, 1 - _SunSize * 0.6, s);
                float glow = pow(saturate(s), 64) * 0.35 + pow(saturate(s), 8) * 0.12;
                c += _SunColor.rgb * (disk + glow);
                return fixed4(c, 1);
            }
            ENDCG
        }
    }
}
