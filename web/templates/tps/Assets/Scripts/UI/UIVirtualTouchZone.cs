using UnityEngine;
using UnityEngine.EventSystems;

// An invisible area on the right half of the screen: drag on it to look around.
public class UIVirtualTouchZone : MonoBehaviour, IPointerDownHandler, IDragHandler, IPointerUpHandler
{
    public PlayerInputs playerInputs;
    [Tooltip("Degrees the camera turns for each pixel you drag")]
    public float sensitivity = 0.15f;
    public bool invertY = false;

    public void OnPointerDown(PointerEventData eventData) { }

    public void OnDrag(PointerEventData eventData)
    {
        if (playerInputs == null) return;
        Vector2 delta = eventData.delta * sensitivity;
        if (invertY) delta.y = -delta.y;
        playerInputs.LookInput(delta);
    }

    public void OnPointerUp(PointerEventData eventData) { }
}
