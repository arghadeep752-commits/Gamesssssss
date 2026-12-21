using UnityEngine;
using UnityEngine.EventSystems;

// An on-screen button for the player: Fire, Aim, Jump or Reload.
// While you hold the Fire button you can also drag it to turn the camera, like most mobile shooters.
public class UIVirtualButton : MonoBehaviour, IPointerDownHandler, IPointerUpHandler, IDragHandler
{
    public enum Action { Fire, Aim, Jump, Reload }

    public Action action = Action.Fire;
    public PlayerInputs playerInputs;

    [Tooltip("Dragging this button turns the camera (pixels to degrees)")]
    public bool dragToLook = true;
    public float lookSensitivity = 0.12f;

    [Header("Look")]
    public Color normalColor = new Color(1f, 1f, 1f, 0.35f);
    public Color pressedColor = new Color(1f, 1f, 1f, 0.65f);

    private UnityEngine.UI.Image image;

    void Start()
    {
        image = GetComponent<UnityEngine.UI.Image>();
        if (image != null) image.color = normalColor;
    }

    public void OnPointerDown(PointerEventData eventData)
    {
        Send(true);
        if (image != null) image.color = pressedColor;
    }

    public void OnPointerUp(PointerEventData eventData)
    {
        Send(false);
        if (image != null) image.color = normalColor;
    }

    public void OnDrag(PointerEventData eventData)
    {
        if (dragToLook && playerInputs != null)
            playerInputs.LookInput(eventData.delta * lookSensitivity);
    }

    private void Send(bool pressed)
    {
        if (playerInputs == null) return;
        switch (action)
        {
            case Action.Fire: playerInputs.FireInput(pressed); break;
            case Action.Aim: playerInputs.AimInput(pressed); break;
            case Action.Jump: playerInputs.JumpInput(pressed); break;
            case Action.Reload: playerInputs.ReloadInput(pressed); break;
        }
    }
}
