using System.Collections;
using System.Collections.Generic;
using UnityEngine;

// Sends enemies in waves. Every wave has more enemies than the last.
// Enemies appear at the spawn points that the player can't see close by.
public class WaveSpawner : MonoBehaviour
{
    public GameObject enemyPrefab;
    public Transform[] spawnPoints;

    [Header("Waves")]
    public int firstWaveSize = 3;
    public int extraPerWave = 2;
    [Tooltip("Most enemies alive at the same time")]
    public int maxAlive = 6;
    public float timeBetweenSpawns = 1.2f;
    public float timeBetweenWaves = 4f;
    [Tooltip("Don't spawn closer than this to the player")]
    public float minDistanceToPlayer = 12f;

    public int Wave { get; private set; }
    public int AliveCount { get { return alive.Count; } }

    private readonly List<EnemyAI> alive = new List<EnemyAI>();
    private Transform player;

    void Start()
    {
        GameObject p = GameObject.FindGameObjectWithTag("Player");
        if (p != null) player = p.transform;
        StartCoroutine(RunWaves());
    }

    private IEnumerator RunWaves()
    {
        yield return new WaitForSeconds(1.5f);
        while (true)
        {
            Wave++;
            if (GameManager.Instance != null) GameManager.Instance.WaveStarted(Wave);
            int count = firstWaveSize + extraPerWave * (Wave - 1);
            for (int i = 0; i < count; i++)
            {
                // wait while too many enemies are alive
                while (alive.Count >= maxAlive) yield return new WaitForSeconds(0.5f);
                SpawnOne();
                yield return new WaitForSeconds(timeBetweenSpawns);
            }
            while (alive.Count > 0) yield return new WaitForSeconds(0.5f);
            yield return new WaitForSeconds(timeBetweenWaves);
        }
    }

    private void SpawnOne()
    {
        if (enemyPrefab == null || spawnPoints == null || spawnPoints.Length == 0) return;
        Transform point = PickSpawnPoint();
        GameObject enemy = Instantiate(enemyPrefab, point.position, point.rotation);
        EnemyAI ai = enemy.GetComponent<EnemyAI>();
        if (ai != null)
        {
            alive.Add(ai);
            enemy.GetComponent<Health>().Died += () => alive.Remove(ai);
        }
    }

    private Transform PickSpawnPoint()
    {
        List<Transform> far = new List<Transform>();
        foreach (Transform t in spawnPoints)
        {
            if (t == null) continue;
            if (player == null || Vector3.Distance(t.position, player.position) >= minDistanceToPlayer) far.Add(t);
        }
        if (far.Count == 0) return spawnPoints[Random.Range(0, spawnPoints.Length)];
        return far[Random.Range(0, far.Count)];
    }
}
