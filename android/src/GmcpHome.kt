package org.godotengine.editor.gmcp

import android.app.Activity
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.text.InputFilter
import android.text.InputType
import android.text.format.DateUtils
import android.view.Gravity
import android.view.View
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import org.godotengine.editor.R
import java.io.File

/** The start page on the Godot side: go on with a game, open another one or make a new one. */
internal class GmcpHome(private val activity: Activity, private val kit: GmcpKit, private val sheet: GmcpSheet, private val host: Host) {
	interface Host {
		fun openProject(project: GmcpProjects.Project)
		fun closeHome()
		fun showGodotList()
		fun chooseBackground(on: Boolean)
		fun allowAlways()
		fun alwaysAllowed(): Boolean
	}

	private class Game(val dir: File, val name: String, val godot: String) {
		val changed get() = File(dir, "project.godot").lastModified()
	}

	private val main = Handler(Looper.getMainLooper())
	private val column = kit.column()
	private val games = kit.column()
	private var searching = true

	val view: View = FrameLayout(activity).apply {
		background = kit.night()
		isClickable = true
		addView(ScrollView(activity).apply {
			isVerticalScrollBarEnabled = false
			isFillViewport = true
			addView(column.apply { setPadding(kit.dp(20), kit.dp(16), kit.dp(20), kit.dp(24)) })
		}, FrameLayout.LayoutParams(MATCH, MATCH))
	}

	fun build() {
		column.removeAllViews()
		val open = GmcpApp.project
		column.addView(header(open != null), kit.line())
		column.addView(games, kit.line(top = 16))
		column.addView(background(), kit.line(top = 16))
		fillGames(GmcpApp.store.knownProjects.mapNotNull { line ->
			val part = line.split('\t')
			if (part.size == 3 && File(part[0], "project.godot").isFile) Game(File(part[0]), part[1], part[2]) else null
		})
		refresh()
	}

	/** Looks through the phone storage for projects. */
	fun refresh() {
		searching = true
		GmcpApp.slowWorker.execute {
			val found = GmcpApp.projects.list()
			main.post {
				searching = false
				GmcpApp.remember(found)
				fillGames(found.map { Game(it.dir, it.name, it.godot) })
			}
		}
	}

	private fun header(closable: Boolean) = kit.row().apply {
		addView(kit.logo(15), LinearLayout.LayoutParams(kit.dp(54), kit.dp(54)))
		val words = kit.column()
		words.addView(kit.text("Your games", 23f, GmcpLook.INK, 2))
		words.addView(kit.text("Build them with Claude, play them right here", 13.5f, GmcpLook.SOFT), kit.line(top = 3))
		addView(words, kit.line(0, weight = 1f, left = 14))
		if (closable) addView(kit.iconButton(R.drawable.gmcp_close, "Back to Godot") { host.closeHome() })
	}

	private fun fillGames(all: List<Game>) {
		games.removeAllViews()
		val sorted = all.sortedByDescending { it.changed }
		val last = GmcpApp.store.project
		val now = GmcpApp.project
		val first = sorted.firstOrNull { it.dir.path == (now?.path ?: last) } ?: sorted.firstOrNull { it.godot != "3" }
		if (first != null) {
			games.addView(continueCard(first, first.dir == now), kit.line())
		} else {
			games.addView(emptyCard(), kit.line())
		}
		val buttons = kit.row()
		buttons.addView(kit.button("New game", if (first == null) GmcpKit.Kind.MAIN else GmcpKit.Kind.PLAIN, R.drawable.gmcp_plus) { newGame() }, LinearLayout.LayoutParams(0, MATCH, 1f))
		buttons.addView(kit.button("Godot's own list", GmcpKit.Kind.QUIET) { host.showGodotList() }, LinearLayout.LayoutParams(0, MATCH, 1f).apply { marginStart = kit.dp(10) })
		games.addView(buttons, kit.line(top = 12))
		val rest = sorted.filter { it !== first }
		if (rest.isNotEmpty()) games.addView(kit.text("More games", 15f, GmcpLook.SOFT, 1), kit.line(top = 20, bottom = 2))
		var row: LinearLayout? = null
		rest.take(40).forEachIndexed { i, game ->
			if (i % 2 == 0) {
				row = kit.row()
				games.addView(row, kit.line(top = 10))
			}
			row?.addView(gameCard(game), LinearLayout.LayoutParams(0, MATCH, 1f).apply { if (i % 2 == 1) marginStart = kit.dp(10) })
		}
		if (rest.size % 2 == 1) row?.addView(View(activity), LinearLayout.LayoutParams(0, MATCH, 1f).apply { marginStart = kit.dp(10) })
	}

	private fun ago(time: Long): String =
		if (time <= 0) "" else "Changed " + DateUtils.getRelativeTimeSpanString(time, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS, DateUtils.FORMAT_ABBREV_RELATIVE).toString().replaceFirstChar { it.lowercase() }

	private fun continueCard(game: Game, isOpen: Boolean) = kit.column().apply {
		background = kit.framed(20)
		setPadding(kit.dp(16), kit.dp(16), kit.dp(16), kit.dp(16))
		val top = kit.row()
		top.addView(kit.tile(game.name, 52), LinearLayout.LayoutParams(kit.dp(52), kit.dp(52)))
		val words = kit.column()
		words.addView(kit.text(game.name, 18f, GmcpLook.INK, 2, 1))
		words.addView(kit.text(if (isOpen) "Open now" else ago(game.changed), 13f, if (isOpen) GmcpLook.GOOD else GmcpLook.SOFT), kit.line(top = 4))
		top.addView(words, kit.line(0, weight = 1f, left = 14))
		addView(top, kit.line())
		val row = kit.row()
		row.addView(
			kit.button(if (isOpen) "Back to the editor" else "Continue", GmcpKit.Kind.MAIN, R.drawable.gmcp_arrow) { if (isOpen) host.closeHome() else choose(game) },
			LinearLayout.LayoutParams(0, MATCH, 1.4f)
		)
		row.addView(kit.button("Backups", GmcpKit.Kind.PLAIN, R.drawable.gmcp_backup) { showBackups(game.dir, game.name) }, LinearLayout.LayoutParams(0, MATCH, 1f).apply { marginStart = kit.dp(10) })
		addView(row, kit.line(top = 14))
	}

	private fun emptyCard() = kit.column().apply {
		background = kit.framed(20)
		setPadding(kit.dp(18), kit.dp(18), kit.dp(18), kit.dp(18))
		addView(kit.text(if (searching) "Looking for your games" else "No games yet", 18f, GmcpLook.INK, 2))
		addView(kit.text("Make a new one here, or just tell Claude what you want to play.", 14f, GmcpLook.SOFT), kit.line(top = 6))
	}

	private fun gameCard(game: Game) = kit.row().apply {
		background = kit.touch(kit.fill(GmcpLook.CARD, 16, GmcpLook.LINE), 16)
		setPadding(kit.dp(10), kit.dp(10), kit.dp(10), kit.dp(10))
		addView(kit.tile(game.name, 40), LinearLayout.LayoutParams(kit.dp(40), kit.dp(40)))
		val words = kit.column()
		words.addView(kit.text(game.name, 14.5f, GmcpLook.INK, 1, 1))
		words.addView(kit.text(if (game.godot == "3") "Godot 3" else ago(game.changed), 12f, GmcpLook.FAINT, 0, 1), kit.line(top = 3))
		addView(words, kit.line(0, weight = 1f, left = 10))
		contentDescription = game.name
		kit.press(this) { choose(game) }
	}

	private fun choose(game: Game) {
		val project = GmcpProjects.Project(game.dir, game.name, game.godot)
		when (game.godot) {
			"3" -> sheet.tell("${game.name} is from Godot 3", "Open it in Godot's own list. Godot converts it there, and it is best to keep a copy first.", R.drawable.gmcp_info)
			GmcpProjects.GODOT -> host.openProject(project)
			else -> sheet.ask(
				"Update ${game.name}?", "It was made with Godot ${game.godot}. Gmcp makes a backup first, then Godot ${GmcpProjects.GODOT} updates the files.",
				"Update and open", icon = R.drawable.gmcp_backup
			) {
				GmcpApp.slowWorker.execute {
					GmcpApp.backups.make(game.dir, "before the update to Godot ${GmcpProjects.GODOT}")
					main.post { host.openProject(project) }
				}
			}
		}
	}

	// ------------------------------------------------------------ a new game

	private fun choice(names: List<String>, onPick: (Int) -> Unit): View {
		val row = kit.row().apply { background = kit.fill(GmcpLook.CARD, 14, GmcpLook.LINE); setPadding(kit.dp(4), kit.dp(4), kit.dp(4), kit.dp(4)) }
		val parts = names.map { kit.text(it, 14f, GmcpLook.SOFT, 1, 1).apply { gravity = Gravity.CENTER; minHeight = kit.dp(38); contentDescription = it } }
		fun mark(index: Int) = parts.forEachIndexed { i, part ->
			part.background = if (i == index) kit.fill(GmcpLook.RAISED, 11, GmcpLook.VIOLET) else null
			part.setTextColor(if (i == index) GmcpLook.INK else GmcpLook.SOFT)
			part.isSelected = i == index
		}
		parts.forEachIndexed { i, part ->
			kit.press(part) { mark(i); onPick(i) }
			row.addView(part, LinearLayout.LayoutParams(0, WRAP, 1f))
		}
		mark(0)
		return row
	}

	private fun newGame() {
		var portrait = false
		var better = false
		sheet.page {
			title("New game", R.drawable.gmcp_plus)
			val name = EditText(activity).apply {
				hint = "Name of the game"
				setTextColor(GmcpLook.INK)
				setHintTextColor(GmcpLook.FAINT)
				typeface = GmcpLook.font(activity, 1)
				textSize = 16f
				background = kit.fill(GmcpLook.CARD, 14, GmcpLook.LINE)
				setPadding(kit.dp(14), kit.dp(12), kit.dp(14), kit.dp(12))
				inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_WORDS
				imeOptions = android.view.inputmethod.EditorInfo.IME_ACTION_DONE or android.view.inputmethod.EditorInfo.IME_FLAG_NO_EXTRACT_UI
				filters = arrayOf(InputFilter.LengthFilter(60))
			}
			add(name, 16)
			add(choice(listOf("Sideways", "Upright")) { portrait = it == 1 })
			add(choice(listOf("Runs on every phone", "Better light")) { better = it == 1 })
			val problem = say("", 8, GmcpLook.BAD).apply { visibility = View.GONE }
			actions(
				kit.button("Cancel") { sheet.close() },
				kit.button("Create", GmcpKit.Kind.MAIN) {
					try {
						val made = GmcpApp.projects.create(name.text.toString(), if (better) "mobile" else "gl_compatibility", portrait)
						sheet.close()
						host.openProject(made)
					} catch (e: IllegalArgumentException) {
						problem.text = e.message?.replace("Use open_project or another name.", "Choose another name.")
						problem.visibility = View.VISIBLE
					}
				},
				top = 16,
			)
		}
	}

	// ------------------------------------------------------------ backups

	fun showBackups(dir: File, name: String) {
		val all = GmcpApp.backups.list(dir)
		sheet.page {
			title("Backups of $name", R.drawable.gmcp_backup)
			say("Gmcp copies the project by itself while you work and when you leave. The copies are zip files in Documents, Gmcp Backups, and stay even if the app is removed.")
			for (copy in all.take(12)) {
				val row = kit.row().apply {
					background = kit.fill(GmcpLook.CARD, 14, GmcpLook.LINE)
					setPadding(kit.dp(14), kit.dp(8), kit.dp(8), kit.dp(8))
				}
				val words = kit.column()
				words.addView(kit.text(DateUtils.formatDateTime(activity, copy.time, DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_SHOW_TIME or DateUtils.FORMAT_ABBREV_MONTH), 14.5f, GmcpLook.INK, 1))
				words.addView(kit.text(listOf(android.text.format.Formatter.formatShortFileSize(activity, copy.file.length()), copy.note).filter { it.isNotEmpty() }.joinToString(", "), 12f, GmcpLook.FAINT), kit.line(top = 2))
				row.addView(words, kit.line(0, weight = 1f))
				row.addView(kit.button("Restore", GmcpKit.Kind.QUIET, height = 40) { restore(dir, name, copy) }, LinearLayout.LayoutParams(WRAP, WRAP))
				add(row, 8)
			}
			if (all.isEmpty()) say("There is no copy yet.", 14, GmcpLook.INK)
			actions(
				kit.button("Close") { sheet.close() },
				kit.button("Copy now", GmcpKit.Kind.MAIN) {
					sheet.close()
					GmcpApp.save {
						GmcpApp.slowWorker.execute {
							val made = GmcpApp.backups.make(dir)
							main.post { sheet.tell(if (made != null) "Copied" else "Nothing new to copy", if (made != null) "The copy is in Documents, Gmcp Backups, ${dir.name}." else "The newest copy already has everything, or the phone storage is full.", R.drawable.gmcp_check) }
						}
					}
				},
			)
		}
	}

	private fun restore(dir: File, name: String, copy: GmcpBackups.Copy) = sheet.ask(
		"Restore this copy?", "It becomes a new project next to $name. The project as it is now stays untouched.", "Restore", icon = R.drawable.gmcp_backup
	) {
		GmcpApp.slowWorker.execute {
			val made = runCatching { GmcpApp.backups.restore(dir, copy) }.getOrNull()?.let { GmcpApp.projects.read(it) }
			main.post { if (made != null) host.openProject(made) else sheet.tell("That did not work", "The copy could not be unpacked. Is there enough free storage?", R.drawable.gmcp_info) }
		}
	}

	// ------------------------------------------------------------ working in the background

	private fun background() = kit.column().apply {
		background = kit.fill(GmcpLook.CARD, 18, GmcpLook.LINE)
		setPadding(kit.dp(16), kit.dp(14), kit.dp(14), kit.dp(14))
		val on = GmcpApp.store.background
		val row = kit.row()
		row.addView(kit.glyph(R.drawable.gmcp_moon, GmcpLook.LILAC), LinearLayout.LayoutParams(kit.dp(24), kit.dp(24)))
		val words = kit.column()
		words.addView(kit.text("Work in the background", 15.5f, GmcpLook.INK, 1))
		words.addView(kit.text("Claude goes on when you close the app or lock the phone", 13f, GmcpLook.SOFT), kit.line(top = 3))
		row.addView(words, kit.line(0, weight = 1f, left = 14, right = 12))
		val toggle = kit.toggle(on)
		row.addView(toggle, LinearLayout.LayoutParams(kit.dp(48), kit.dp(28)))
		row.contentDescription = "Work in the background"
		kit.press(row) {
			toggle.on = !toggle.on
			host.chooseBackground(toggle.on)
			build()
		}
		addView(row, kit.line())
		if (on && !host.alwaysAllowed()) {
			addView(kit.text("Android may stop it after a while to save battery.", 13f, GmcpLook.GOLD), kit.line(top = 12))
			addView(kit.button("Allow without limits", height = 42) { host.allowAlways() }, kit.line(top = 8))
		}
	}
}
