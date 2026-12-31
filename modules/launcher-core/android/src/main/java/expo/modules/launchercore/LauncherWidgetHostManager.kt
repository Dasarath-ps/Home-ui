package expo.modules.launchercore

import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProviderInfo
import android.content.Context
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.ViewGroup
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import kotlin.math.abs

private const val APPWIDGET_HOST_ID = 4102

class LauncherAppWidgetHostView(context: Context) : AppWidgetHostView(context) {
  private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
  private var downX = 0f
  private var downY = 0f

  override fun onInterceptTouchEvent(ev: MotionEvent?): Boolean {
    when (ev?.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = ev.x
        downY = ev.y
        parent?.requestDisallowInterceptTouchEvent(true)
      }
      MotionEvent.ACTION_MOVE -> {
        val dx = abs(ev.x - downX)
        val dy = abs(ev.y - downY)
        if (dx > touchSlop && dx > dy * 1.4f) {
          // Let horizontal WidgetStack pager intercept horizontal swipes
          parent?.requestDisallowInterceptTouchEvent(false)
        } else {
          parent?.requestDisallowInterceptTouchEvent(true)
        }
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        parent?.requestDisallowInterceptTouchEvent(false)
      }
    }
    return false
  }
}

class LauncherAppWidgetHost(
  context: Context,
  hostId: Int
) : AppWidgetHost(context, hostId) {
  override fun onCreateView(
    context: Context,
    appWidgetId: Int,
    appWidget: AppWidgetProviderInfo?
  ): AppWidgetHostView {
    return LauncherAppWidgetHostView(context)
  }
}

object LauncherWidgetHostHolder {
  @Volatile
  private var host: LauncherAppWidgetHost? = null

  @Volatile
  private var isListening = false

  fun getOrCreateHost(context: Context): LauncherAppWidgetHost {
    return host ?: synchronized(this) {
      host ?: LauncherAppWidgetHost(context.applicationContext, APPWIDGET_HOST_ID).also {
        host = it
      }
    }
  }

  fun startListening(context: Context) {
    val widgetHost = getOrCreateHost(context)
    if (!isListening) {
      try {
        widgetHost.startListening()
        isListening = true
      } catch (_: Exception) {
        isListening = false
      }
    }
  }

  fun stopListening() {
    if (isListening) {
      try {
        host?.stopListening()
      } catch (_: Exception) {
        // Ignore teardown exceptions
      } finally {
        isListening = false
      }
    }
  }
}

class LauncherWidgetView(
  context: Context,
  appContext: AppContext
) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout: Boolean = true

  private var currentWidgetId: Int = AppWidgetManager.INVALID_APPWIDGET_ID
  private var hostView: AppWidgetHostView? = null

  fun setAppWidgetId(appWidgetId: Int) {
    if (currentWidgetId == appWidgetId && hostView != null) {
      return
    }
    currentWidgetId = appWidgetId
    attachWidgetView()
  }

  private fun attachWidgetView() {
    removeAllViews()
    hostView = null

    if (currentWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID || currentWidgetId <= 0) {
      return
    }

    val manager = AppWidgetManager.getInstance(context)
    val info = manager.getAppWidgetInfo(currentWidgetId) ?: return
    val host = LauncherWidgetHostHolder.getOrCreateHost(context)

    val view = try {
      host.createView(context, currentWidgetId, info)
    } catch (_: Exception) {
      return
    }

    view.setAppWidget(currentWidgetId, info)
    view.layoutParams = LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT,
      ViewGroup.LayoutParams.MATCH_PARENT
    )
    addView(view)
    hostView = view
    updateWidgetSizeIfMeasured()
    post { measureAndLayout() }
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    updateWidgetSizeIfMeasured()
  }

  @Suppress("DEPRECATION")
  private fun updateWidgetSizeIfMeasured() {
    val view = hostView ?: return
    if (width <= 0 || height <= 0) return
    val density = resources.displayMetrics.density
    val widthDp = (width / density).toInt().coerceAtLeast(1)
    val heightDp = (height / density).toInt().coerceAtLeast(1)
    try {
      view.updateAppWidgetSize(null, widthDp, heightDp, widthDp, heightDp)
    } catch (_: Exception) {
      // Ignore if widget provider rejects resize
    }
  }
}
