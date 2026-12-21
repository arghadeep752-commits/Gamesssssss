// Compiles the template scripts plus a larger Unity-style script and checks the C# runtime helpers.
import { compileProject } from '../web/engine/csharp.js';
import { templates } from '../web/core/templates.js';
import { templateFiles } from './make_game.mjs';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
for (const t of [...templates(), { id: 'rollaball' }]) {
  const { files } = templateFiles(t.id);
  const cs = Object.entries(files).filter(([p]) => p.endsWith('.cs')).map(([path, text]) => ({ path, source: text }));
  if (!cs.length) continue;
  const r = compileProject(cs, {}); ok(r.ok, `template ${t.id} compiles (${cs.length} scripts)`);
  if (!r.ok) console.log(r.errors);
}
const big = `using System.Collections; using System.Collections.Generic; using UnityEngine;
public enum State { Idle, Run, Dead }
public interface IDamageable { void TakeDamage(float amount); }
[System.Serializable] public class Wave { public int count = 3; public float delay = 1f; }
public class Enemy : MonoBehaviour, IDamageable {
  [Header("Stats")] [Range(0, 100)] public float health = 100f; public State state = State.Idle;
  [SerializeField] private float speed = 3.5f; public List<Wave> waves = new List<Wave>();
  private Dictionary<string, int> hits = new Dictionary<string, int>();
  public event System.Action<Enemy> Died;
  void Start() { StartCoroutine(Patrol()); }
  IEnumerator Patrol() { while (state != State.Dead) { transform.Translate(Vector3.forward * speed * Time.deltaTime); yield return null; } }
  public void TakeDamage(float amount) { health = Mathf.Max(0, health - amount); if (!hits.TryGetValue("hit", out int n)) n = 0; hits["hit"] = n + 1; if (health <= 0) Die(); }
  void Die() { state = State.Dead; Died?.Invoke(this); Debug.Log($"Dead after {hits["hit"]} hits at {transform.position}"); Destroy(gameObject, 2f); }
  int Score(int a) => a * 2; float Score(float a) => a * 1.5f;
  void OnTriggerEnter(Collider other) { if (other.CompareTag("Player")) { var d = other.GetComponent<IDamageable>(); d?.TakeDamage(10); } }
  void Update() { switch (state) { case State.Idle: if (Input.GetKeyDown(KeyCode.Space)) state = State.Run; break; default: break; } foreach (var w in waves) { for (int i = 0; i < w.count; i++) { } } }
}`;
const r = compileProject([{ path: "Assets/Enemy.cs", source: big }], {}); ok(r.ok, 'large script compiles'); if (!r.ok) console.log(r.errors);
const bad = compileProject([{ path: "Assets/Bad.cs", source: 'using UnityEngine;\npublic class Bad : MonoBehaviour {\n  void Start() {\n    int x = 1\n  }\n}' }], {});
ok(!bad.ok && bad.errors[0].code === 'CS1002' && bad.errors[0].line === 4, 'missing ; reported as CS1002 on line 4');
if (fail) { console.log(fail + ' failures'); process.exit(1); } else console.log('all compiler checks passed');
