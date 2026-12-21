using System.Collections;
using UnityEngine;
using UnityEngine.SceneManagement;

// Keeps the score, shows the wave number and ends the game when the player dies.
// Other scripts reach it through GameManager.Instance (a simple singleton).
public class GameManager : MonoBehaviour
{
    public static GameManager Instance { get; private set; }

    public Health playerHealth;
    public HUD hud;
    public AudioClip waveSound;
    public AudioClip gameOverSound;

    public int Score { get; private set; }
    public int Kills { get; private set; }
    public bool IsGameOver { get; private set; }

    private AudioSource audioSource;

    void Awake()
    {
        Instance = this;
        Application.targetFrameRate = 60;
        Screen.sleepTimeout = SleepTimeout.NeverSleep;
        audioSource = GetComponent<AudioSource>();
    }

    void Start()
    {
        if (playerHealth != null) playerHealth.Died += OnPlayerDied;
        Time.timeScale = 1f;
    }

    public void EnemyKilled(EnemyAI enemy)
    {
        Kills++;
        Score += enemy.scoreValue;
        if (hud != null) hud.SetScore(Score);
    }

    public void WaveStarted(int wave)
    {
        if (hud != null) hud.ShowMessage("WAVE " + wave, 2f);
        if (waveSound != null && audioSource != null) audioSource.PlayOneShot(waveSound, 0.8f);
    }

    private void OnPlayerDied()
    {
        IsGameOver = true;
        if (gameOverSound != null && audioSource != null) audioSource.PlayOneShot(gameOverSound);
        StartCoroutine(GameOver());
    }

    private IEnumerator GameOver()
    {
        // slow motion for a moment, then the Game Over screen
        Time.timeScale = 0.35f;
        yield return new WaitForSecondsRealtime(1.6f);
        Time.timeScale = 1f;
        if (hud != null) hud.ShowGameOver(Score, Kills);
    }

    // the Restart button of the Game Over screen calls this
    public void Restart()
    {
        Time.timeScale = 1f;
        SceneManager.LoadScene(SceneManager.GetActiveScene().buildIndex);
    }
}
