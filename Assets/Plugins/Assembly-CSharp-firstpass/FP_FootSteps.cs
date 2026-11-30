using System.Collections.Generic;
using UnityEngine;

public class FP_FootSteps : MonoBehaviour
{
	public AudioClip jumpSound;

	public AudioClip landSound;

	public List<Footsteps> footsteps;

	private FP_Controller playerController;

	private int randomStep;

	private void Start()
	{
	}

	public void PlayFootstepSounds(AudioSource audioSource)
	{
	}

	public void ResetFootstepSounds(AudioSource audioSource)
	{
	}
}
