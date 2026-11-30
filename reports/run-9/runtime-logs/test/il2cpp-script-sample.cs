using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace GridProto
{
	public class TouchButton : MonoBehaviour, IPointerDownHandler, IEventSystemHandler, IPointerUpHandler
	{
		public Action onPress;

		public Graphic fill;

		public Color normalColor;

		public Color pressedColor;

		private float scale;

		private float appliedScale;

		public bool IsHeld { get; private set; }

		public void OnPointerDown(PointerEventData e)
		{
		}

		public void OnPointerUp(PointerEventData e)
		{
		}

		private void OnDisable()
		{
		}

		private void Update()
		{
		}
	}
}
