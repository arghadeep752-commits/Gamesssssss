package app.verdland.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/** Verdland's line icons, drawn on a 24 by 24 grid. */
object Icons {
    private fun icon(line: String, solid: String = "") = lazy {
        ImageVector.Builder("icon", 24.dp, 24.dp, 24f, 24f).apply {
            if (line.isNotEmpty()) addPath(
                addPathNodes(line), stroke = SolidColor(Color.Black), strokeLineWidth = 1.9f,
                strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
            )
            if (solid.isNotEmpty()) addPath(addPathNodes(solid), fill = SolidColor(Color.Black))
        }.build()
    }

    private fun dot(x: Number, y: Number, r: Double = 1.3) = "M${x.toDouble() - r} ${y}a$r $r 0 1 0 ${2 * r} 0a$r $r 0 1 0 ${-2 * r} 0z"

    val Power by icon("M12 3.5v8M7.2 6.6a7.5 7.5 0 1 0 9.6 0")
    val Play by icon("", "M8 5.6c0-1.1 1.2-1.8 2.2-1.2l9 6.4c.8.6.8 1.8 0 2.4l-9 6.4C9.200 20.200 8 19.500 8 18.400z")
    val Pause by icon("M9 5.500v13M15 5.500v13")
    val Settings by icon("M4 7h9M19 7h1M4 17h1M11 17h9M13 7a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M5 17a3 3 0 1 0 6 0a3 3 0 1 0 -6 0")
    val Back by icon("M14.500 5.500L8 12l6.500 6.500")
    val Next by icon("M9.500 5.500L16 12l-6.500 6.500")
    val Close by icon("M6 6l12 12M18 6L6 18")
    val Check by icon("M5 12.500l4.700 4.700L19 7.500")
    val Info by icon("M3.500 12a8.500 8.500 0 1 0 17 0a8.500 8.500 0 1 0 -17 0M12 11v5", dot(12, 7.8, 1.15))
    val Warning by icon("M12 4.200L2.900 19.500h18.200zM12 10v4", dot(12, 16.8, 1.05))
    val Download by icon("M12 4v11M7.500 10.800L12 15.300l4.500-4.500M4.500 19.500h15")
    val Folder by icon("M3.500 7.500a2 2 0 0 1 2-2h3.700l2.300 2.500h7a2 2 0 0 1 2 2v7.500a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z")
    val File by icon("M7 3.500h6.500L18.500 8.500V18.500a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2zM13.500 3.500v5h5")
    val Disc by icon("M3.500 12a8.500 8.500 0 1 0 17 0a8.500 8.500 0 1 0 -17 0M9.800 12a2.200 2.200 0 1 0 4.400 0a2.200 2.200 0 1 0 -4.400 0")
    val Storage by icon("M4 6.500C4 4.800 7.600 3.500 12 3.500s8 1.300 8 3-3.600 3-8 3-8-1.300-8-3zM4 6.500v11c0 1.700 3.600 3 8 3s8-1.300 8-3v-11M4 12c0 1.700 3.600 3 8 3s8-1.300 8-3")
    val Chip by icon("M7 9a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2zM10 3.500V7M14 3.500V7M10 17v3.500M14 17v3.500M3.500 10H7M3.500 14H7M17 10h3.500M17 14h3.500")
    val Screen by icon("M3.500 6a1.800 1.800 0 0 1 1.800-1.800h13.400A1.800 1.800 0 0 1 20.500 6v8.700a1.800 1.800 0 0 1-1.800 1.800H5.300a1.800 1.800 0 0 1-1.800-1.800zM9 20h6M12 16.500V20")
    val Sound by icon("M4 9.800v4.400h3.200L12 18.500v-13L7.200 9.800zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11")
    val SoundOff by icon("M4 9.800v4.400h3.200L12 18.500v-13L7.200 9.800zM16 9.800l4.400 4.400M20.400 9.800L16 14.200")
    val Globe by icon("M3.500 12a8.500 8.500 0 1 0 17 0a8.500 8.500 0 1 0 -17 0M3.500 12h17M12 3.500c2.600 2.400 3.700 5.300 3.700 8.500s-1.100 6.100-3.700 8.500c-2.600-2.400-3.700-5.300-3.700-8.500S9.400 5.900 12 3.500z")
    val Trash by icon("M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.8 12a1.500 1.500 0 0 0 1.500 1.500h6.400a1.500 1.500 0 0 0 1.500-1.500l.8-12M10.300 11v5.500M13.700 11v5.500")
    val Person by icon("M8 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M4.500 20c.8-3.700 3.800-5.500 7.500-5.500s6.700 1.800 7.500 5.500")
    val Keyboard by icon("M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 14.600h6", dot(7, 10.3, 1.0) + dot(10.4, 10.3, 1.0) + dot(13.7, 10.3, 1.0) + dot(17, 10.3, 1.0))
    val Touch by icon("M9 12.500V6.200a1.700 1.700 0 0 1 3.400 0v5l5 .9a2.200 2.200 0 0 1 1.800 2.400l-.5 3.500a3 3 0 0 1-3 2.500h-3.600a3 3 0 0 1-2.400-1.200L5.600 14.700a1.500 1.500 0 0 1 2.200-2.100L9 13.600")
    val Pointer by icon("M5.500 4.500l13.500 5.600-5.700 2.200-2.300 5.700z")
    val Paste by icon("M9 5H7a2 2 0 0 0-2 2v11.500a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a1.500 1.500 0 0 1 1.500-1.500h3A1.500 1.500 0 0 1 15 5v1.500H9zM9 12h6M9 15.500h4")
    val Command by icon("M9 9h6v6H9zM9 9H6.500A2.500 2.500 0 1 1 9 6.500zM15 9V6.500A2.500 2.500 0 1 1 17.500 9zM15 15h2.500a2.500 2.500 0 1 1-2.500 2.500zM9 15v2.500A2.500 2.500 0 1 1 6.500 15z")
    val Home by icon("M4 11.200L12 4.500l8 6.700M6 9.800V19.500h12V9.800")
    val Leaf by icon("M5 19c0-9 5-14 14.500-14C19.500 14.500 14.500 19 5 19zM5 19c2.500-4 5-6.500 8.500-8.500")
    val Spark by icon("M12 3.500v4M12 16.500v4M3.500 12h4M16.500 12h4M6 6l2.800 2.800M15.200 15.200L18 18M18 6l-2.800 2.800M8.800 15.200L6 18")
    val Clock by icon("M3.500 12a8.500 8.500 0 1 0 17 0a8.500 8.500 0 1 0 -17 0M12 7.300V12l3.200 2")
}
