using System;
using UnityEngine;

[Serializable]
public class HeadBob
{
	public Transform MainCamera;

	public float BobFrequency;

	public float BobHeight;

	public float BobSwayAngle;

	public float BobSideMovement;

	public float heightSpeedMultiplier;

	public float strideSpeedLengthen;

	public float jumpLandMove;

	public float jumpLandTilt;
}
