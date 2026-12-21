using UnityEngine;
using UnityEngine.EventSystems;

// On-screen joystick (bottom left). Drag the handle; the direction goes to PlayerInputs.MoveInput.
// Works like the joystick in Unity's Starter Assets mobile controls.
public class UIVirtualJoystick : MonoBehaviour, IPointerDownHandler, IDragHandler, IPointerUpHandler
{
    [Header("Rect References")]
    public RectTransform containerRect;
    public RectTransform handleRect;

    [Header("Settings")]
    [Tooltip("How far the handle moves from the center, in canvas units")]
    public float joystickRange = 70f;
    public float magnitudeMultiplier = 1f;

    [Header("Output")]
    public PlayerInputs playerInputs;

    void Start()
    {
        UpdateHandle(Vector2.zero);
    }

    public void OnPointerDown(PointerEventData eventData)
    {
        OnDrag(eventData);
    }

    public void OnDrag(PointerEventData eventData)
    {
        Vector2 position;
        RectTransformUtility.ScreenPointToLocalPointInRectangle(containerRect, eventData.position, eventData.pressEventCamera, out position);

        // -1..1 inside the joystick circle
        Vector2 direction = Vector2.ClampMagnitude(position / joystickRange, 1f);
        UpdateHandle(direction * joystickRange);
        if (playerInputs != null) playerInputs.MoveInput(direction * magnitudeMultiplier);
    }

    public void OnPointerUp(PointerEventData eventData)
    {
        UpdateHandle(Vector2.zero);
        if (playerInputs != null) playerInputs.MoveInput(Vector2.zero);
    }

    private void UpdateHandle(Vector2 position)
    {
        if (handleRect != null) handleRect.anchoredPosition = position;
    }
}
