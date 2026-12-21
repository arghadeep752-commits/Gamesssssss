using UnityEngine;

// All the player's input in one place, like the Starter Assets "StarterAssetsInputs" script.
// On a phone the on-screen controls (UIVirtualJoystick, UIVirtualButton, UIVirtualTouchZone) write into it.
// In the editor you can also play with a keyboard and mouse: WASD to move, Space to jump, R to reload,
// hold the right mouse button to aim and look, left mouse button to fire.
public class PlayerInputs : MonoBehaviour
{
    [Header("Character Input Values")]
    public Vector2 move;
    public Vector2 look;
    public bool jump;
    public bool fire;
    public bool aim;
    public bool reload;

    [Header("Settings")]
    [Tooltip("Turn this off to use only the on-screen controls")]
    public bool keyboardAndMouse = true;
    [Tooltip("Degrees the camera turns for each pixel the mouse moves")]
    public float mouseSensitivity = 2f;

    private bool keyboardMoving;

    // Called by the on-screen controls
    public void MoveInput(Vector2 newMoveDirection) { move = newMoveDirection; }
    public void LookInput(Vector2 lookDelta) { look += lookDelta; }
    public void JumpInput(bool pressed) { jump = pressed; }
    public void FireInput(bool pressed) { fire = pressed; }
    public void AimInput(bool pressed) { if (pressed) aim = !aim; } // tap to aim, tap again to stop
    public void ReloadInput(bool pressed) { if (pressed) reload = true; }

    // The camera calls this once a frame: it gets the look movement since last frame
    public Vector2 ConsumeLook()
    {
        Vector2 l = look;
        look = Vector2.zero;
        return l;
    }

    void Update()
    {
        if (!keyboardAndMouse) return;

        Vector2 keys = new Vector2(Input.GetAxisRaw("Horizontal"), Input.GetAxisRaw("Vertical"));
        if (keys.sqrMagnitude > 0.01f)
        {
            move = Vector2.ClampMagnitude(keys, 1f);
            keyboardMoving = true;
        }
        else if (keyboardMoving)
        {
            move = Vector2.zero;
            keyboardMoving = false;
        }

        if (Input.GetKeyDown(KeyCode.Space)) jump = true;
        if (Input.GetKeyDown(KeyCode.R)) reload = true;
        if (Input.GetMouseButtonDown(0)) fire = true;
        if (Input.GetMouseButtonUp(0)) fire = false;

        // right mouse button: aim and look around
        if (Input.GetMouseButtonDown(1)) aim = true;
        if (Input.GetMouseButtonUp(1)) aim = false;
        if (Input.GetMouseButton(1))
            look += new Vector2(Input.GetAxis("Mouse X"), Input.GetAxis("Mouse Y")) * mouseSensitivity;
    }
}
