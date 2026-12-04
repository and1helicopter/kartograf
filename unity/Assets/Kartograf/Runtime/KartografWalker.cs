// Картограф → Unity: a simple walker for trying out a streamed map. WASD — walk, mouse — look (right button, or click
// to capture the cursor, Esc to release), Shift — run, F — fly / walk, Space — jump (fly: up), C — down when flying,
// mouse wheel — speed. Waits on the spot until the ground under it has loaded.
using UnityEngine;
#if ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem;
#endif

namespace Kartograf.Runtime
{
    [RequireComponent(typeof(CharacterController))]
    public sealed class KartografWalker : MonoBehaviour
    {
        public Transform view;
        [Tooltip("Шаг, м/с · Walking speed, m/s")] public float walkSpeed = 5f;
        [Tooltip("Бег с Shift, во столько раз быстрее · Running with Shift, this many times faster")] public float runFactor = 6f;
        [Tooltip("Полёт, м/с (колёсико меняет) · Flying, m/s (the wheel changes it)")] public float flySpeed = 120f;
        public float mouseSensitivity = 0.12f;
        public bool flying;

        CharacterController cc; float yaw, pitch, vy; bool ready; KartografStreamer streamer;

        void Start()
        {
            cc = GetComponent<CharacterController>();
            if (view == null && Camera.main != null) view = Camera.main.transform;
            yaw = transform.eulerAngles.y;
            streamer = FindObjectOfType<KartografStreamer>();
        }

        void Update()
        {
            // stand still until the tile under us is there, then drop onto the ground
            if (!ready)
            {
                if (streamer != null && !streamer.IsReadyAt(transform.position)) return;
                RaycastHit hit;
                if (Physics.Raycast(new Vector3(transform.position.x, 50000f, transform.position.z), Vector3.down, out hit, 100000f))
                { cc.enabled = false; transform.position = hit.point + Vector3.up * 1.2f; cc.enabled = true; ready = true; }
                else if (streamer == null) ready = true;
                return;
            }
            Look();
            Vector2 mv = Move2(); bool run = Key(1), up = Key(2), down = Key(3);
            if (KeyDown(4)) { flying = !flying; vy = 0; }
            float wheel = Wheel(); if (wheel != 0) { if (flying) flySpeed = Mathf.Clamp(flySpeed * (wheel > 0 ? 1.25f : 0.8f), 5f, 3000f); else walkSpeed = Mathf.Clamp(walkSpeed * (wheel > 0 ? 1.2f : 0.83f), 1f, 60f); }
            Vector3 fwd = Quaternion.Euler(0, yaw, 0) * Vector3.forward, right = Quaternion.Euler(0, yaw, 0) * Vector3.right;
            Vector3 v = (fwd * mv.y + right * mv.x);
            if (flying)
            {
                if (view != null) v = view.forward * mv.y + view.right * mv.x;
                v = v * (flySpeed * (run ? 4f : 1f)) + Vector3.up * ((up ? 1 : 0) - (down ? 1 : 0)) * flySpeed;
                cc.Move(v * Time.deltaTime);
            }
            else
            {
                v *= walkSpeed * (run ? runFactor : 1f);
                if (cc.isGrounded) { vy = -1f; if (KeyDown(2)) vy = 6f; } else vy -= 20f * Time.deltaTime;
                cc.Move((v + Vector3.up * vy) * Time.deltaTime);
            }
        }

        void Look()
        {
            bool captured = Cursor.lockState == CursorLockMode.Locked;
            if (MouseDown0() && !captured) { Cursor.lockState = CursorLockMode.Locked; Cursor.visible = false; captured = true; }
            if (KeyDown(5)) { Cursor.lockState = CursorLockMode.None; Cursor.visible = true; captured = false; }
            if (!captured && !MouseHeld1()) return;
            Vector2 d = MouseDelta() * mouseSensitivity;
            yaw += d.x; pitch = Mathf.Clamp(pitch - d.y, -88f, 88f);
            transform.rotation = Quaternion.Euler(0, yaw, 0);
            if (view != null) view.localRotation = Quaternion.Euler(pitch, 0, 0);
        }

        // input that works with either the new Input System or the old Input Manager
        // keys: 1 Shift, 2 Space, 3 C, 4 F, 5 Escape
#if ENABLE_INPUT_SYSTEM
        static Vector2 Move2() { var k = Keyboard.current; if (k == null) return Vector2.zero; return new Vector2((k.dKey.isPressed ? 1 : 0) - (k.aKey.isPressed ? 1 : 0), (k.wKey.isPressed ? 1 : 0) - (k.sKey.isPressed ? 1 : 0)); }
        static bool Key(int c) { var k = Keyboard.current; if (k == null) return false; switch (c) { case 1: return k.leftShiftKey.isPressed; case 2: return k.spaceKey.isPressed; case 3: return k.cKey.isPressed; case 4: return k.fKey.isPressed; default: return k.escapeKey.isPressed; } }
        static bool KeyDown(int c) { var k = Keyboard.current; if (k == null) return false; switch (c) { case 2: return k.spaceKey.wasPressedThisFrame; case 4: return k.fKey.wasPressedThisFrame; case 5: return k.escapeKey.wasPressedThisFrame; default: return false; } }
        static Vector2 MouseDelta() { var m = Mouse.current; return m == null ? Vector2.zero : m.delta.ReadValue(); }
        static float Wheel() { var m = Mouse.current; return m == null ? 0f : m.scroll.ReadValue().y; }
        static bool MouseDown0() { var m = Mouse.current; return m != null && m.leftButton.wasPressedThisFrame; }
        static bool MouseHeld1() { var m = Mouse.current; return m != null && m.rightButton.isPressed; }
#else
        static Vector2 Move2() { return new Vector2((Input.GetKey(KeyCode.D) ? 1 : 0) - (Input.GetKey(KeyCode.A) ? 1 : 0), (Input.GetKey(KeyCode.W) ? 1 : 0) - (Input.GetKey(KeyCode.S) ? 1 : 0)); }
        static bool Key(int c) { switch (c) { case 1: return Input.GetKey(KeyCode.LeftShift); case 2: return Input.GetKey(KeyCode.Space); case 3: return Input.GetKey(KeyCode.C); case 4: return Input.GetKey(KeyCode.F); default: return Input.GetKey(KeyCode.Escape); } }
        static bool KeyDown(int c) { switch (c) { case 2: return Input.GetKeyDown(KeyCode.Space); case 4: return Input.GetKeyDown(KeyCode.F); case 5: return Input.GetKeyDown(KeyCode.Escape); default: return false; } }
        static Vector2 MouseDelta() { return new Vector2(Input.GetAxisRaw("Mouse X"), Input.GetAxisRaw("Mouse Y")) * 8f; }
        static float Wheel() { return Input.mouseScrollDelta.y; }
        static bool MouseDown0() { return Input.GetMouseButtonDown(0); }
        static bool MouseHeld1() { return Input.GetMouseButton(1); }
#endif
    }
}
