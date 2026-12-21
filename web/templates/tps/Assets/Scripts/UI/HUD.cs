using System.Collections;
using UnityEngine;
using UnityEngine.UI;

// The on-screen display: health bar, ammo, score, wave messages, hit marker, damage flash and Game Over.
public class HUD : MonoBehaviour
{
    [Header("Player")]
    public Health playerHealth;
    public Weapon weapon;

    [Header("Health")]
    public Image healthFill;
    public Text healthText;
    public Image damageFlash;

    [Header("Weapon")]
    public Text ammoText;
    public Text reloadText;
    public Image crosshair;
    public Image hitMarker;

    [Header("Score and Waves")]
    public Text scoreText;
    public Text messageText;

    [Header("Game Over")]
    public GameObject gameOverPanel;
    public Text finalScoreText;

    private float flash;
    private float hitMarkerTime;
    private float messageUntil;

    void Start()
    {
        if (playerHealth != null) playerHealth.Damaged += OnPlayerDamaged;
        if (gameOverPanel != null) gameOverPanel.SetActive(false);
        if (hitMarker != null) hitMarker.enabled = false;
        if (messageText != null) messageText.text = "";
        SetScore(0);
    }

    void Update()
    {
        if (playerHealth != null)
        {
            if (healthFill != null) healthFill.fillAmount = Mathf.Lerp(healthFill.fillAmount, playerHealth.Fraction, Time.deltaTime * 10f);
            if (healthText != null) healthText.text = Mathf.CeilToInt(playerHealth.Current).ToString();
        }
        if (weapon != null)
        {
            if (ammoText != null) ammoText.text = weapon.AmmoInMagazine + " / " + weapon.reserveAmmo;
            if (reloadText != null) reloadText.enabled = weapon.IsReloading;
        }

        // red flash fades out
        flash = Mathf.MoveTowards(flash, 0f, Time.deltaTime * 2.5f);
        if (damageFlash != null) damageFlash.color = new Color(0.8f, 0f, 0f, flash * 0.45f);

        if (hitMarker != null) hitMarker.enabled = Time.time < hitMarkerTime;
        if (messageText != null && Time.time > messageUntil) messageText.text = "";
    }

    public void SetScore(int score)
    {
        if (scoreText != null) scoreText.text = "SCORE " + score;
    }

    public void ShowMessage(string text, float seconds)
    {
        if (messageText == null) return;
        messageText.text = text;
        messageUntil = Time.time + seconds;
    }

    public void ShowHitMarker()
    {
        hitMarkerTime = Time.time + 0.12f;
    }

    public void ShowGameOver(int score, int kills)
    {
        if (gameOverPanel != null) gameOverPanel.SetActive(true);
        if (finalScoreText != null) finalScoreText.text = "Score " + score + "\nEnemies defeated " + kills;
    }

    private void OnPlayerDamaged(float amount, Vector3 point, Vector3 direction)
    {
        flash = 1f;
    }
}
