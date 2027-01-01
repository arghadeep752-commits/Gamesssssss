package com.arghadeep.autopalax.server

import android.graphics.Rect
import android.view.accessibility.AccessibilityNodeInfo
import kotlin.math.roundToInt

/** Turns what is on a screen into short lines, with positions measured in the screenshot. */
internal object Reading {
    private const val MAX_LINES = 220
    private const val MAX_NODES = 2500

    fun describe(roots: List<AccessibilityNodeInfo>, scale: Float): String {
        if (roots.isEmpty()) return "Nothing readable here. Use take_screenshot."
        val out = StringBuilder()
        var nodes = 0
        for ((i, root) in roots.withIndex()) {
            val lines = LinkedHashSet<String>()
            fun visit(node: AccessibilityNodeInfo) {
                if (nodes++ > MAX_NODES || !node.isVisibleToUser) return
                line(node, scale)?.let { lines += it }
                for (c in 0 until node.childCount) visit(node.getChild(c) ?: continue)
            }
            visit(root)
            if (lines.isEmpty() && i > 0) continue
            out.append(if (i == 0) "On top: " else "\nBehind it: ").append(root.packageName ?: "unknown").append('\n')
            out.append(if (lines.isEmpty()) "Nothing readable. Use take_screenshot." else lines.take(MAX_LINES).joinToString("\n")).append('\n')
            if (lines.size > MAX_LINES) out.append("(${lines.size - MAX_LINES} more left out)\n")
        }
        return out.toString().trim()
    }

    private fun line(node: AccessibilityNodeInfo, scale: Float): String? {
        val box = Rect().also { node.getBoundsInScreen(it) }
        if (box.width() <= 0 || box.height() <= 0) return null
        val text = node.text?.toString()?.trim().orEmpty()
        val label = node.contentDescription?.toString()?.trim().orEmpty()
        val kind = node.className?.toString().orEmpty().substringAfterLast('.')
        val range = node.rangeInfo
        val pressable = node.isClickable || node.isCheckable || node.isLongClickable
        if (text.isEmpty() && label.isEmpty() && !pressable && !node.isEditable && !node.isScrollable && range == null) return null
        val words = listOf(text, label).filter { it.isNotEmpty() }.distinct().joinToString(" / ") { it.replace('\n', ' ').take(200) }
        val marks = buildList {
            if (node.isEditable) add(if (node.isPassword) "password field" else "text field" + if (node.isFocused) " with the cursor" else "")
            else if (node.isCheckable) add(if (node.isChecked) "switched on" else "switched off")
            else if (pressable) add("button")
            if (range != null) add("slider at ${range.current} from ${range.min} to ${range.max}")
            if (node.isScrollable) add("can scroll")
            if (node.isSelected) add("selected")
            if (!node.isEnabled) add("disabled")
        }
        val id = node.viewIdResourceName.orEmpty().substringAfterLast('/')
        val x = (box.centerX() / scale).roundToInt()
        val y = (box.centerY() / scale).roundToInt()
        return "($x, $y) " + (if (words.isEmpty()) "$kind $id".trim() else "\"$words\"") + if (marks.isEmpty()) "" else "  [${marks.joinToString(", ")}]"
    }
}
