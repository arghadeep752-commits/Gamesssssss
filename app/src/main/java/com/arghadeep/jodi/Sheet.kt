package com.arghadeep.jodi

import android.content.Context
import android.graphics.Color
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import kotlin.math.min

/** Dialogs and menus of Jodi. They lie over the whole window, above both chats. */
internal class Sheet(private val kit: Kit, private val over: FrameLayout) {
	private var shown: View? = null
	private var onClosed: (() -> Unit)? = null

	val open get() = shown != null

	fun close(): Boolean {
		val view = shown ?: return false
		Log.d("Sheet", "close")
		shown = null
		(kit.context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(over.windowToken, 0)
		// It must not catch a touch any more while it fades.
		view.isClickable = false
		if (kit.moves) {
			view.animate().alpha(0f).setDuration(120).start()
			over.postDelayed({ over.removeView(view) }, 130)
		} else {
			over.removeView(view)
		}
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
		over.findFocus()?.clearFocus()
		(kit.context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(over.windowToken, 0)
		val scrim = FrameLayout(kit.context).apply {
			setBackgroundColor(dim)
			isClickable = true
			if (closable) setOnClickListener { close() }
		}
		val card = ScrollView(kit.context).apply {
			background = kit.fill(Look.PANEL, 22, Look.LINE)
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
		if (kit.moves) {
			scrim.alpha = 0f
			scrim.animate().alpha(1f).setDuration(140).start()
			kit.appear(card, 10)
		}
		Log.d("Sheet", "open")
	}

	// ------------------------------------------------------------ dialog

	inner class Page {
		val column = kit.column().apply { setPadding(kit.dp(22), kit.dp(20), kit.dp(22), kit.dp(20)) }

		fun title(value: String, icon: Int = 0) {
			val row = kit.row()
			if (icon != 0) {
				val badge = FrameLayout(kit.context).apply {
					background = kit.gradient(12, Look.MINT, 0xFF1B7F6C.toInt())
					addView(kit.glyph(icon), FrameLayout.LayoutParams(kit.dp(22), kit.dp(22), Gravity.CENTER))
				}
				row.addView(badge, LinearLayout.LayoutParams(kit.dp(40), kit.dp(40)).apply { marginEnd = kit.dp(12) })
			}
			row.addView(kit.text(value, 19f, Look.INK, 2), kit.line(0, weight = 1f))
			column.addView(row, kit.line())
		}

		fun say(value: CharSequence, top: Int = 10, color: Int = Look.SOFT) = kit.text(value, 14.5f, color).also { column.addView(it, kit.line(top = top)) }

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
		actions(kit.button("OK", Kit.Kind.MAIN) { close() })
	}

	fun ask(title: String, message: String, yes: String, no: String = "Cancel", icon: Int = 0, run: () -> Unit) = page {
		title(title, icon)
		say(message)
		actions(
			kit.button(no) { close() },
			kit.button(yes, Kit.Kind.MAIN) { close(); run() },
		)
	}

	// ------------------------------------------------------------ menu

	class Item(val icon: Int, val label: String, val switch: Boolean? = null, val run: () -> Unit)

	private fun rows(items: List<Item>) = kit.column().apply {
		for (item in items) {
			val row = kit.row().apply {
				minimumHeight = kit.dp(46)
				setPadding(kit.dp(12), kit.dp(5), kit.dp(12), kit.dp(5))
				background = kit.touch(kit.fill(Color.TRANSPARENT, 12), 12)
				contentDescription = item.label
			}
			row.addView(kit.glyph(item.icon, Look.SKY), LinearLayout.LayoutParams(kit.dp(21), kit.dp(21)).apply { marginEnd = kit.dp(12) })
			row.addView(kit.text(item.label, 15f, Look.INK, 1), kit.line(0, weight = 1f))
			val toggle = item.switch?.let { kit.toggle(it) }
			if (toggle != null) row.addView(toggle, LinearLayout.LayoutParams(kit.dp(48), kit.dp(28)).apply { marginStart = kit.dp(8) })
			kit.press(row) {
				if (toggle != null) toggle.on = !toggle.on else close()
				item.run()
			}
			addView(row, kit.line())
		}
	}

	/**
	 * A menu below the bar, in two columns when the window is low. [edge] is the distance of its
	 * right side from the right side of the window.
	 */
	fun menu(first: List<Item>, second: List<Item>, edge: Int) {
		val low = over.height < kit.dp(560)
		val box = (if (low) kit.row() else kit.column()).apply {
			gravity = Gravity.TOP
			setPadding(kit.dp(8), kit.dp(8), kit.dp(8), kit.dp(8))
		}
		box.addView(rows(first), if (low) kit.line(0, weight = 1.12f) else kit.line())
		val gap = View(kit.context).apply { setBackgroundColor(Look.LINE) }
		box.addView(gap, if (low) kit.line(1, 206, left = 6, right = 6, top = 12) else kit.line(height = 1, top = 6, bottom = 6, left = 12, right = 12))
		box.addView(rows(second), if (low) kit.line(0, weight = 1f) else kit.line())
		if (low) {
			// Starts at the left side of the window, over the bar's own side.
			show(box, 580, Gravity.TOP or Gravity.START, 0x66050309, true, 0, 50)
		} else {
			show(box, 300, Gravity.TOP or Gravity.END, 0x66050309, true, edge, 50)
		}
	}
}
