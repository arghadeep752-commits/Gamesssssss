THIRD PERSON SHOOTER - sample project
=====================================

A complete little mobile shooter to learn from and build on. Press Play to try it.
If you have used Unity, everything here works the way you know: GameObjects, components,
prefabs, MonoBehaviour scripts in C#, the Animator, NavMesh agents, UI with a Canvas.

HOW TO PLAY
  Left joystick ........ run
  Drag on the right .... look around
  Big button ........... fire (hold it and drag to aim while shooting)
  Crosshair button ..... aim (tap again to stop)
  Arrow button ......... jump
  Circle arrow ......... reload
  In the editor you can also use WASD, Space, R and the mouse (hold the right button to aim).

Enemies come in waves from the edges of the arena. Each wave has more of them.
They drop health (green) and ammo (yellow) boxes sometimes.

WHERE THINGS ARE
  Scenes/Arena ............. the level
  Scripts/Input ............ PlayerInputs: every input of the player in one place
  Scripts/Player ........... ThirdPersonController (movement, jump, animation values)
                             ThirdPersonCamera (orbit camera over the shoulder)
  Scripts/Weapons .......... Weapon (fire rate, ammo, reload, effects), PlayerShooter
  Scripts/Enemies .......... EnemyAI (chase on the NavMesh, shoot when it can see you)
  Scripts/Game ............. Health, GameManager (score, game over), WaveSpawner, Pickup
  Scripts/UI ............... HUD, on-screen joystick and buttons
  Prefabs .................. Enemy, Impact, Tracer, HealthPickup, AmmoPickup
  Animations ............... Player and Enemy Animator Controllers (open them with a double tap)

THINGS TO TRY
  * Select Player > Model > ... > Rifle and change Damage, Fire Rate or Magazine Size
    in the Weapon component.
  * Select Game Manager and change First Wave Size or Max Alive in the Wave Spawner.
  * Open Prefabs/Enemy and make the enemies faster (Nav Mesh Agent > Speed)
    or tougher (Health > Max Health).
  * Move or add cover: duplicate a Crate in Environment. Enemies walk around it by themselves,
    because the NavMesh is built from the colliders in the scene when the game starts
    (Window > AI > Navigation shows it, and lets you change the agent size).
  * Open Animations/Player: the Locomotion state is a 2D blend tree (MoveX, MoveZ) that mixes
    the Idle and Run clips, so the character runs forwards, backwards and sideways.
  * Add a new weapon: put a model under the Hand bone of the player, give it a Weapon
    component and a Muzzle child, and drag it into the Weapon field of PlayerShooter.

HOW THE PIECES TALK
  PlayerInputs <- on-screen controls (UIVirtualJoystick, UIVirtualButton, UIVirtualTouchZone)
  ThirdPersonController reads PlayerInputs and moves the CharacterController
  ThirdPersonCamera reads the look input; PlayerShooter fires the Weapon at the crosshair
  Weapon raycasts; anything with a script that implements IDamageable (Health) takes damage
  Health raises Damaged and Died events; EnemyAI, HUD and GameManager listen to them
  WaveSpawner Instantiates the Enemy prefab at the Spawn Points

CREDITS
  Models, textures and sounds: made for this template (CC0, free to use in any game).
