package org.godotengine.editor.gmcp

import org.godotengine.godot.Godot
import org.godotengine.godot.plugin.GodotPlugin
import org.godotengine.godot.plugin.SignalInfo
import org.godotengine.godot.plugin.UsedByGodot

/** The singleton "GmcpBridge" that addons/gmcp/plugin.gd talks to inside the editor. */
internal class GmcpBridge(godot: Godot, private val gmcp: Gmcp) : GodotPlugin(godot) {
	private val command = SignalInfo("command", String::class.java, String::class.java, String::class.java)

	override fun getPluginName() = "GmcpBridge"

	override fun getPluginSignals(): Set<SignalInfo> = setOf(command)

	fun send(id: String, tool: String, args: String) = emitSignal(command, id, tool, args)

	@UsedByGodot
	fun respond(id: String, json: String) = gmcp.onEditorAnswer(id, json)

	@UsedByGodot
	fun editorReady(project: String) = gmcp.onEditorReady(project)

	@UsedByGodot
	fun bringGameToFront() = gmcp.bringGameToFront()
}
