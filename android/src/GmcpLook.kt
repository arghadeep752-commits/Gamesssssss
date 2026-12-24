package org.godotengine.editor.gmcp

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.graphics.drawable.RippleDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.animation.DecelerateInterpolator
import android.view.animation.LinearInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat
import org.godotengine.editor.R
import kotlin.math.roundToInt

internal const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
internal const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT

/** Colors, letters and building blocks of Gmcp. The colors come from the logo: night, violet, orange and gold. */
internal object GmcpLook {
	const val NIGHT = 0xFF09060F.toInt()
	const val PANEL = 0xFF110B1B.toInt()
	const val CARD = 0xFF1B1329.toInt()
	const val RAISED = 0xFF281C3C.toInt()
	const val LINE = 0xFF36274F.toInt()
	const val INK = 0xFFF7F3FF.toInt()
	const val SOFT = 0xFFB9AED0.toInt()
	const val FAINT = 0xFF8E82A8.toInt()
	const val VIOLET = 0xFF8B3DFF.toInt()
	const val LILAC = 0xFFCDB0FF.toInt()
	const val ORANGE = 0xFFFF7A1A.toInt()
	const val GOLD = 0xFFFFC53D.toInt()
	const val GOOD = 0xFF5BE3A0.toInt()
	const val BAD = 0xFFFF7470.toInt()

	private var fonts: Array<Typeface>? = null

	/** 0 normal, 1 medium, 2 strong */
	fun font(context: Context, weight: Int): Typeface = (fonts ?: arrayOf(R.font.gmcp_regular, R.font.gmcp_medium, R.font.gmcp_semibold).map {
		runCatching { ResourcesCompat.getFont(context, it) }.getOrNull() ?: Typeface.DEFAULT
	}.toTypedArray().also { fonts = it })[weight]
}

/** Makes the views of Gmcp, all in the same style. */
internal class GmcpKit(val context: Context) {
	private val density = context.resources.displayMetrics.density

	fun dp(value: Int) = (value * density).roundToInt()
	fun dpf(value: Float) = value * density

	// ------------------------------------------------------------ surfaces

	fun fill(color: Int, radius: Int, line: Int = 0) = GradientDrawable().apply {
		setColor(color)
		cornerRadius = dpf(radius.toFloat())
		if (line != 0) setStroke(dp(1), line)
	}

	fun gradient(radius: Int, vararg colors: Int) = GradientDrawable(GradientDrawable.Orientation.TL_BR, colors).apply {
		cornerRadius = dpf(radius.toFloat())
	}

	/** Reacts to touch with a soft light. */
	fun touch(base: Drawable, radius: Int, light: Int = 0x33FFFFFF): Drawable =
		RippleDrawable(ColorStateList.valueOf(light), base, fill(Color.WHITE, radius))

	/** A card with a thin edge that goes from violet to orange. */
	fun framed(radius: Int, inside: Int = GmcpLook.CARD): Drawable = LayerDrawable(
		arrayOf(gradient(radius, GmcpLook.VIOLET, 0xFFB04BD8.toInt(), GmcpLook.ORANGE), fill(inside, radius - 1))
	).apply { setLayerInset(1, dp(1) + 1, dp(1) + 1, dp(1) + 1, dp(1) + 1) }

	/** The light of the logo behind the content: violet from one corner, a little orange from the other. */
	fun night(): Drawable = LayerDrawable(
		arrayOf(
			fill(GmcpLook.NIGHT, 0),
			GradientDrawable().apply {
				gradientType = GradientDrawable.RADIAL_GRADIENT
				setGradientCenter(1.02f, -0.05f)
				gradientRadius = dpf(380f)
				colors = intArrayOf(0x5A6A1FE0, 0x1E4A14A8, 0x00000000)
			},
			GradientDrawable().apply {
				gradientType = GradientDrawable.RADIAL_GRADIENT
				setGradientCenter(-0.05f, 1.08f)
				gradientRadius = dpf(300f)
				colors = intArrayOf(0x33FF7A1A, 0x10FF5A00, 0x00000000)
			},
		)
	)

	fun round(view: View, radius: Int) {
		view.outlineProvider = object : ViewOutlineProvider() {
			override fun getOutline(view: View, outline: Outline) = outline.setRoundRect(0, 0, view.width, view.height, dpf(radius.toFloat()))
		}
		view.clipToOutline = true
	}

	// ------------------------------------------------------------ text

	fun text(value: CharSequence, sp: Float, color: Int = GmcpLook.INK, weight: Int = 0, lines: Int = 0) = TextView(context).apply {
		text = value
		setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
		setTextColor(color)
		typeface = GmcpLook.font(context, weight)
		includeFontPadding = false
		setLineSpacing(0f, 1.22f)
		if (lines > 0) {
			maxLines = lines
			ellipsize = TextUtils.TruncateAt.END
		}
	}

	// ------------------------------------------------------------ boxes

	fun column(pad: Int = 0) = LinearLayout(context).apply {
		orientation = LinearLayout.VERTICAL
		setPadding(dp(pad), dp(pad), dp(pad), dp(pad))
	}

	fun row() = LinearLayout(context).apply {
		orientation = LinearLayout.HORIZONTAL
		gravity = Gravity.CENTER_VERTICAL
		isBaselineAligned = false
	}

	fun line(width: Int = MATCH, height: Int = WRAP, weight: Float = 0f, top: Int = 0, left: Int = 0, right: Int = 0, bottom: Int = 0) =
		LinearLayout.LayoutParams(if (width > 0) dp(width) else width, if (height > 0) dp(height) else height, weight).apply {
			setMargins(dp(left), dp(top), dp(right), dp(bottom))
		}

	// ------------------------------------------------------------ things to tap

	enum class Kind { MAIN, PLAIN, QUIET }

	@SuppressLint("ClickableViewAccessibility")
	fun press(view: View, run: (View) -> Unit) {
		view.isClickable = true
		view.setOnClickListener { run(it) }
		view.setOnTouchListener { v, event ->
			when (event.actionMasked) {
				MotionEvent.ACTION_DOWN -> v.animate().scaleX(0.97f).scaleY(0.97f).setDuration(90).start()
				MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> v.animate().scaleX(1f).scaleY(1f).setDuration(160).start()
			}
			false
		}
	}

	fun button(label: String, kind: Kind = Kind.PLAIN, icon: Int = 0, height: Int = 48, run: (View) -> Unit): View {
		val radius = 14
		val ink = when (kind) {
			Kind.MAIN -> 0xFF1C0D00.toInt()
			Kind.PLAIN -> GmcpLook.INK
			Kind.QUIET -> GmcpLook.LILAC
		}
		return row().apply {
			gravity = Gravity.CENTER
			minimumHeight = dp(height)
			setPadding(dp(16), dp(8), dp(16), dp(8))
			background = touch(
				when (kind) {
					Kind.MAIN -> gradient(radius, GmcpLook.GOLD, 0xFFFF9A24.toInt(), GmcpLook.ORANGE)
					Kind.PLAIN -> fill(GmcpLook.RAISED, radius, GmcpLook.LINE)
					Kind.QUIET -> fill(Color.TRANSPARENT, radius)
				}, radius, if (kind == Kind.MAIN) 0x40FFFFFF else 0x26FFFFFF
			)
			if (icon != 0) addView(glyph(icon, ink), LinearLayout.LayoutParams(dp(20), dp(20)).apply { marginEnd = dp(8) })
			addView(text(label, 15f, ink, 2, 2).apply { gravity = Gravity.CENTER }, LinearLayout.LayoutParams(WRAP, WRAP))
			contentDescription = label
			press(this, run)
		}
	}

	fun glyph(icon: Int, color: Int = GmcpLook.INK) = ImageView(context).apply {
		setImageResource(icon)
		setColorFilter(color)
		scaleType = ImageView.ScaleType.FIT_CENTER
	}

	fun iconButton(icon: Int, label: String, size: Int = 42, run: (View) -> Unit) = ImageView(context).apply {
		setImageResource(icon)
		setColorFilter(GmcpLook.SOFT)
		scaleType = ImageView.ScaleType.CENTER
		contentDescription = label
		isFocusable = false
		background = RippleDrawable(ColorStateList.valueOf(0x40FFFFFF), null, fill(Color.WHITE, size / 2))
		layoutParams = LinearLayout.LayoutParams(dp(size), dp(size))
		press(this, run)
	}

	/** A switch in the style of the app. */
	fun toggle(on: Boolean): Toggle = Toggle(this, on)

	class Toggle(kit: GmcpKit, on: Boolean) : FrameLayout(kit.context) {
		private val knob = View(context).apply { background = kit.fill(Color.WHITE, 10) }
		private val off = kit.fill(GmcpLook.RAISED, 14, GmcpLook.LINE)
		private val lit = kit.gradient(14, GmcpLook.GOLD, GmcpLook.ORANGE)
		private val way = kit.dp(20)

		var on: Boolean = on
			set(value) {
				field = value
				background = if (value) lit else off
				knob.animate().translationX(if (value) way.toFloat() else 0f).setDuration(160).start()
			}

		init {
			background = if (on) lit else off
			addView(knob, LayoutParams(kit.dp(20), kit.dp(20), Gravity.CENTER_VERTICAL).apply { marginStart = kit.dp(4) })
			knob.translationX = if (on) way.toFloat() else 0f
			minimumWidth = kit.dp(48)
			minimumHeight = kit.dp(28)
			isClickable = false
		}
	}

	/** A tile with the first letters of a game, always in the same colors for the same name. */
	fun tile(name: String, size: Int): View {
		val pairs = arrayOf(
			intArrayOf(0xFF8B3DFF.toInt(), 0xFF4A14A8.toInt()), intArrayOf(0xFFFF9A24.toInt(), 0xFFE0480A.toInt()),
			intArrayOf(0xFFE0499B.toInt(), 0xFF7A1FC4.toInt()), intArrayOf(0xFF3C7BFF.toInt(), 0xFF4B22C9.toInt()),
			intArrayOf(0xFF23B58E.toInt(), 0xFF125F8A.toInt()), intArrayOf(0xFFFFB52E.toInt(), 0xFFC25A0C.toInt()),
		)
		val words = name.split(' ', '-', '_').filter { it.isNotBlank() }
		val letters = (if (words.size > 1) "${words[0].first()}${words[1].first()}" else name.trim().take(2)).uppercase()
		return text(letters, size * 0.36f, Color.WHITE, 2, 1).apply {
			gravity = Gravity.CENTER
			background = gradient((size * 0.28f).roundToInt(), *pairs[(name.hashCode() and 0x7fffffff) % pairs.size])
			importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
		}
	}

	fun logo(radius: Int) = ImageView(context).apply {
		setImageResource(R.drawable.gmcp_logo)
		scaleType = ImageView.ScaleType.CENTER_CROP
		round(this, radius)
	}

	/** False when the user has switched animations off. Then everything has to be in its final place at once. */
	val moves: Boolean get() = android.os.Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled()

	fun appear(view: View, from: Int = 14) {
		if (!moves) return
		view.alpha = 0f
		view.translationY = dp(from).toFloat()
		view.animate().alpha(1f).translationY(0f).setDuration(220).setInterpolator(DecelerateInterpolator()).start()
	}
}

/** A thin line of light that runs along the bar while Claude works or something loads. */
internal class GmcpGlow(context: Context) : View(context) {
	private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
	private var shift = 0f
	private var motor: ValueAnimator? = null

	var running = false
		set(value) {
			if (field == value) return
			field = value
			visibility = if (value) VISIBLE else INVISIBLE
			if (value && isAttachedToWindow) go() else halt()
		}

	init {
		visibility = INVISIBLE
	}

	private fun go() {
		motor?.cancel()
		motor = ValueAnimator.ofFloat(0f, 1f).apply {
			duration = 1500
			repeatCount = ValueAnimator.INFINITE
			interpolator = LinearInterpolator()
			addUpdateListener {
				shift = it.animatedValue as Float
				invalidate()
			}
			start()
		}
	}

	private fun halt() {
		motor?.cancel()
		motor = null
	}

	override fun onAttachedToWindow() {
		super.onAttachedToWindow()
		if (running) go()
	}

	override fun onDetachedFromWindow() {
		halt()
		super.onDetachedFromWindow()
	}

	override fun onDraw(canvas: Canvas) {
		val w = width.toFloat()
		if (w <= 0f) return
		val start = -w * 0.6f + shift * w * 1.6f
		paint.shader = LinearGradient(
			start, 0f, start + w * 0.6f, 0f,
			intArrayOf(0x008B3DFF, GmcpLook.VIOLET, GmcpLook.ORANGE, GmcpLook.GOLD, 0x00FFC53D), null, Shader.TileMode.CLAMP
		)
		canvas.drawRect(0f, 0f, w, height.toFloat(), paint)
	}
}
