package org.godotengine.editor.gmcp

import android.content.Context
import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import kotlin.math.min

/** Dialogs and menus of Gmcp. They lie over the whole window, above Claude and Godot. */
internal class GmcpSheet(private val kit: GmcpKit, private val over: FrameLayout) {
	private var shown: View? = null
	private var onClosed: (() -> Unit)? = null

	val open get() = shown != null

	fun close(): Boolean {
		val view = shown ?: return false
		shown = null
		(kit.context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(over.windowToken, 0)
		view.animate().alpha(0f).setDuration(120).withEndAction { over.removeView(view) }.start()
		// Without animations the end action still comes, but only while the view is attached.
		over.postDelayed({ if (view.parent != null) over.removeView(view) }, 400)
		onClosed?.also { onClosed = null }?.invoke()
		return true
	}

	/** Keeps the sheet above the keyboard. */
	fun lift(px: Int) {
		val view = shown ?: return
		if (view.paddingBottom != px) view.setPadding(0, 0, 0, px)
	}

	private fun show(content: View, width: Int, gravity: Int, dim: Int, closable: Boolean, right: Int = 0, top: Int = 0) {
		shown?.let { over.removeView(it) }
		val scrim = FrameLayout(kit.context).apply {
			setBackgroundColor(dim)
			isClickable = true
			if (closable) setOnClickListener { close() }
		}
		val card = ScrollView(kit.context).apply {
			background = kit.fill(GmcpLook.PANEL, 22, GmcpLook.LINE)
			elevation = kit.dpf(18f)
			isClickable = true
			isVerticalScrollBarEnabled = false
			kit.round(this, 22)
			addView(content)
		}
		val wide = min(kit.dp(width), over.width - kit.dp(24)).coerceAtLeast(kit.dp(200))
		scrim.addView(card, FrameLayout.LayoutParams(wide, ViewGroup.LayoutParams.WRAP_CONTENT, gravity).apply {
			setMargins(kit.dp(12), kit.dp(if (top > 0) top else 12), if (right > 0) right else kit.dp(12), kit.dp(12))
		})
		over.addView(scrim, FrameLayout.LayoutParams(MATCH, MATCH))
		shown = scrim
		scrim.alpha = 0f
		scrim.animate().alpha(1f).setDuration(140).start()
		kit.appear(card, 10)
	}

	// ------------------------------------------------------------ dialog

	inner class Page {
		val column = kit.column().apply { setPadding(kit.dp(22), kit.dp(20), kit.dp(22), kit.dp(20)) }

		fun title(value: String, icon: Int = 0) {
			val row = kit.row()
			if (icon != 0) {
				val badge = FrameLayout(kit.context).apply {
					background = kit.gradient(12, GmcpLook.VIOLET, 0xFF5516B8.toInt())
					addView(kit.glyph(icon), FrameLayout.LayoutParams(kit.dp(22), kit.dp(22), Gravity.CENTER))
				}
				row.addView(badge, LinearLayout.LayoutParams(kit.dp(40), kit.dp(40)).apply { marginEnd = kit.dp(12) })
			}
			row.addView(kit.text(value, 19f, GmcpLook.INK, 2), kit.line(0, weight = 1f))
			column.addView(row, kit.line())
		}

		fun say(value: CharSequence, top: Int = 10, color: Int = GmcpLook.SOFT) = kit.text(value, 14.5f, color).also { column.addView(it, kit.line(top = top)) }

		fun add(view: View, top: Int = 12) = column.addView(view, kit.line(top = top))

		/** The main action comes last, on the right, or below on a narrow sheet. */
		fun actions(vararg buttons: View, top: Int = 20) {
			val row = kit.row()
			buttons.forEachIndexed { i, b -> row.addView(b, LinearLayout.LayoutParams(0, MATCH, 1f).apply { if (i > 0) marginStart = kit.dp(10) }) }
			column.addView(row, kit.line(top = top))
		}
	}

	fun page(width: Int = 440, closable: Boolean = true, closed: (() -> Unit)? = null, build: Page.() -> Unit) {
		val page = Page().apply(build)
		show(page.column, width, Gravity.CENTER, 0xB3050309.toInt(), closable)
		onClosed = closed
	}

	fun tell(title: String, message: String, icon: Int = 0) = page {
		title(title, icon)
		say(message)
		actions(kit.button("OK", GmcpKit.Kind.MAIN) { close() })
	}

	fun ask(title: String, message: String, yes: String, no: String = "Cancel", icon: Int = 0, run: () -> Unit) = page {
		title(title, icon)
		say(message)
		actions(
			kit.button(no) { close() },
			kit.button(yes, GmcpKit.Kind.MAIN) { close(); run() },
		)
	}

	// ------------------------------------------------------------ menu

	class Item(val icon: Int, val label: String, val note: String? = null, val switch: Boolean? = null, val run: () -> Unit)

	/** A menu below the bar. [edge] is the distance of its right side from the right side of the window. */
	fun menu(items: List<Item?>, edge: Int) {
		val column = kit.column().apply { setPadding(kit.dp(8), kit.dp(8), kit.dp(8), kit.dp(8)) }
		for (item in items) {
			if (item == null) {
				column.addView(View(kit.context).apply { setBackgroundColor(GmcpLook.LINE) }, kit.line(height = 1, top = 6, bottom = 6, left = 12, right = 12))
				continue
			}
			val row = kit.row().apply {
				minimumHeight = kit.dp(46)
				setPadding(kit.dp(12), kit.dp(6), kit.dp(12), kit.dp(6))
				background = kit.touch(kit.fill(Color.TRANSPARENT, 12), 12)
				contentDescription = item.label
			}
			row.addView(kit.glyph(item.icon, GmcpLook.LILAC), LinearLayout.LayoutParams(kit.dp(21), kit.dp(21)).apply { marginEnd = kit.dp(14) })
			val words = kit.column()
			words.addView(kit.text(item.label, 15f, GmcpLook.INK, 1))
			if (item.note != null) words.addView(kit.text(item.note, 12.5f, GmcpLook.FAINT), kit.line(top = 2))
			row.addView(words, kit.line(0, weight = 1f))
			val toggle = item.switch?.let { kit.toggle(it) }
			if (toggle != null) row.addView(toggle, LinearLayout.LayoutParams(kit.dp(48), kit.dp(28)))
			kit.press(row) {
				if (toggle != null) {
					toggle.on = !toggle.on
					item.run()
				} else {
					close()
					item.run()
				}
			}
			column.addView(row, kit.line())
		}
		show(column, 300, Gravity.TOP or Gravity.END, 0x66050309, true, edge, 50)
	}
}
