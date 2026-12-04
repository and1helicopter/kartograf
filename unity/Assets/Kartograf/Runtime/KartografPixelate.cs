// Картограф → Unity: the pixel style's camera. The camera renders into a small texture (screen ÷ pixel) with point
// filtering, which is drawn over the whole screen — chunky crisp pixels in any render pipeline, no post stack needed.
using UnityEngine;

namespace Kartograf.Runtime
{
    [RequireComponent(typeof(Camera))]
    public sealed class KartografPixelate : MonoBehaviour
    {
        [Tooltip("Размер пикселя на экране · Pixel size on screen")] [Range(1, 12)] public int pixel = 4;
        Camera cam, blank; RenderTexture rt; int w, h;

        void OnEnable() { cam = GetComponent<Camera>(); }

        void LateUpdate()
        {
            if (pixel <= 1) { Release(); return; }
            int W = Mathf.Max(16, Screen.width / pixel), H = Mathf.Max(16, Screen.height / pixel);
            if (rt == null || W != w || H != h)
            {
                Release(); w = W; h = H;
                rt = new RenderTexture(W, H, 24) { filterMode = FilterMode.Point, name = "Kartograf pixels" }; rt.Create();
                cam.targetTexture = rt;
                // something has to draw to the screen itself: a camera that renders nothing, under the picture
                if (blank == null) { var g = new GameObject("Kartograf screen"); g.hideFlags = HideFlags.DontSave; blank = g.AddComponent<Camera>(); blank.cullingMask = 0; blank.clearFlags = CameraClearFlags.SolidColor; blank.backgroundColor = Color.black; blank.depth = cam.depth - 10; }
            }
        }

        void OnGUI()
        {
            if (rt == null || Event.current.type != EventType.Repaint) return;
            GUI.depth = 100; GUI.DrawTexture(new Rect(0, 0, Screen.width, Screen.height), rt, ScaleMode.StretchToFill, false);
        }

        void Release()
        {
            if (cam != null) cam.targetTexture = null;
            if (rt != null) { rt.Release(); Destroy(rt); rt = null; }
        }

        void OnDisable() { Release(); if (blank != null) { Destroy(blank.gameObject); blank = null; } }
    }
}
