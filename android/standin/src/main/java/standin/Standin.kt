package standin

import android.app.Activity
import android.content.ClipData
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Intent
import android.database.MatrixCursor
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import java.io.File

class Editor : Activity() {
    private var taps = 0

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val column = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(40, 120, 40, 40) }
        fun add(view: View, height: Int = WRAP_CONTENT) = column.addView(view, LinearLayout.LayoutParams(MATCH_PARENT, height))
        add(TextView(this).apply { text = "Stand-in editor"; textSize = 22f })
        val count = TextView(this).apply { text = "Layers: 0" }
        add(count)
        add(Button(this).apply {
            text = "Add layer"
            setOnClickListener { count.text = "Layers: ${++taps}"; column.setBackgroundColor(Color.HSVToColor(floatArrayOf(taps * 47f % 360, 0.5f, 0.35f))) }
            setOnLongClickListener { count.text = "Held"; true }
        })
        add(EditText(this).apply { hint = "Layer name" })
        val value = TextView(this).apply { text = "Value: 0" }
        add(value)
        add(SeekBar(this).apply {
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(bar: SeekBar, progress: Int, user: Boolean) { value.text = "Value: $progress" }
                override fun onStartTrackingTouch(bar: SeekBar) = Unit
                override fun onStopTrackingTouch(bar: SeekBar) = Unit
            })
        })
        val zoom = TextView(this).apply { text = "Zoom: 1.0" }
        add(zoom)
        add(object : View(this) {
            var by = 1f
            val fingers = ScaleGestureDetector(context, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
                override fun onScale(d: ScaleGestureDetector): Boolean { by *= d.scaleFactor; zoom.text = "Zoom: %.1f".format(java.util.Locale.ROOT, by); return true }
            })
            override fun onTouchEvent(event: MotionEvent): Boolean { parent.requestDisallowInterceptTouchEvent(true); fingers.onTouchEvent(event); return true }
        }.apply { setBackgroundColor(Color.DKGRAY); contentDescription = "Preview" }, 500)
        add(Button(this).apply { text = "Share XML"; setOnClickListener { share() } })
        for (i in 1..30) add(TextView(this).apply { text = "Row $i"; setPadding(0, 30, 0, 30) })
        setContentView(ScrollView(this).apply { addView(column) })
    }

    private fun share() {
        File(filesDir, "My project.xml").writeText("<?xml version='1.0' encoding='UTF-8' ?>\n<scene title=\"From the editor\" width=\"1080\" height=\"1920\" totalTime=\"1000\" fps=\"30\"></scene>")
        val uri = Uri.parse("content://standin.files/My project.xml")
        startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/xml").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).apply { clipData = ClipData.newRawUri("", uri) }, "Share"))
    }
}

class Import : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val text = runCatching { contentResolver.openInputStream(intent.data!!)!!.bufferedReader().readText() }.getOrElse { "failed: $it" }
        val title = Regex("title=\"([^\"]*)\"").find(text)?.groupValues?.get(1)
        setContentView(TextView(this).apply { setPadding(40, 200, 40, 40); textSize = 20f; this.text = "Imported: $title, ${Regex("<(shape|text|audio) ").findAll(text).count()} layers" })
    }
}

class Files : ContentProvider() {
    override fun onCreate() = true
    private fun file(uri: Uri) = File(context!!.filesDir, uri.lastPathSegment!!)
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor = ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.MODE_READ_ONLY)
    override fun query(uri: Uri, p: Array<out String>?, s: String?, a: Array<out String>?, o: String?) = MatrixCursor(arrayOf("_display_name", "_size")).apply { addRow(arrayOf<Any>(file(uri).name, file(uri).length())) }
    override fun getType(uri: Uri) = "text/xml"
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, s: String?, a: Array<out String>?) = 0
    override fun update(uri: Uri, v: ContentValues?, s: String?, a: Array<out String>?) = 0
}
