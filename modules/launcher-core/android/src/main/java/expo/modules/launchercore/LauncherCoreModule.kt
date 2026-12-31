package expo.modules.launchercore

import android.Manifest
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Activity
import android.app.WallpaperColors
import android.app.WallpaperManager
import android.app.role.RoleManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.pm.LauncherActivityInfo
import android.content.pm.LauncherApps
import android.content.pm.PackageManager
import android.content.pm.ShortcutInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.location.Location
import android.location.LocationManager
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.os.UserHandle
import android.os.UserManager
import android.provider.AlarmClock
import android.provider.CalendarContract
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Log
import android.util.LruCache
import android.view.accessibility.AccessibilityManager
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.Calendar
import java.util.TimeZone
import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

private const val EVENT_APPS_CHANGED = "onAppsChanged"
private const val EVENT_NOTIFICATIONS_CHANGED = "onNotificationsChanged"
private const val EVENT_MEDIA_CHANGED = "onMediaChanged"
private const val EVENT_WALLPAPER_COLORS_CHANGED = "onWallpaperColorsChanged"
private const val REQUEST_CODE_ROLE_HOME = 4109
private const val REQUEST_CODE_PICK_WIDGET = 4110
private const val REQUEST_CODE_BIND_WIDGET = 4111
private const val REQUEST_CODE_CONFIGURE_WIDGET = 4112
private const val REQUEST_CODE_PICK_WALLPAPER = 4113
private const val ICON_SIZE_PX = 96
private const val CUSTOM_WALLPAPER_PREFIX = "custom_wallpaper_"
private const val WALLPAPER_LOG_TAG = "LauncherWallpaper"

class LauncherCoreModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val launcherApps: LauncherApps
    get() = context.getSystemService(Context.LAUNCHER_APPS_SERVICE) as LauncherApps

  private val userManager: UserManager
    get() = context.getSystemService(Context.USER_SERVICE) as UserManager

  private val iconCacheDir: File by lazy {
    File(context.cacheDir, "launcher_icons").apply {
      if (!exists()) mkdirs()
    }
  }

  private data class CachedLaunchTarget(
    val componentName: ComponentName,
    val userHandle: UserHandle
  )

  private val mainHandler = Handler(Looper.getMainLooper())
  private val launchTargetCache = ConcurrentHashMap<String, CachedLaunchTarget>()

  private val iconMemoryCache = LruCache<String, Pair<String, String>>(512)
  private val iconFileLocks = ConcurrentHashMap<String, Any>()
  private val iconExecutor = Executors.newFixedThreadPool(
    Runtime.getRuntime().availableProcessors().coerceIn(2, 4)
  )

  private var isCallbackRegistered = false
  private var isWallpaperListenerRegistered = false
  private var wallpaperColorsListener: Any? = null
  private var pendingRolePromise: Promise? = null
  private var pendingWidgetPromise: Promise? = null
  private var pendingWidgetId: Int = AppWidgetManager.INVALID_APPWIDGET_ID
  private var pendingWallpaperPromise: Promise? = null
  private var pendingWallpaperMaxWidth: Int = 1440

  private val bridgeListener = object : LauncherBridgeListener {
    override fun onNotificationsUpdated(notifications: List<Map<String, Any?>>) {
      try {
        sendEvent(EVENT_NOTIFICATIONS_CHANGED, mapOf("notifications" to notifications))
      } catch (_: Exception) {
        // Ignore if JS runtime is not attached
      }
    }

    override fun onMediaUpdated(media: Map<String, Any?>?) {
      try {
        sendEvent(EVENT_MEDIA_CHANGED, mapOf("media" to media))
      } catch (_: Exception) {
        // Ignore if JS runtime is not attached
      }
    }
  }

  private val launcherCallback = object : LauncherApps.Callback() {
    override fun onPackageRemoved(packageName: String, user: UserHandle) {
      evictPackageIcons(packageName, user)
      emitAppsChanged("removed", listOf(packageName), user)
    }

    override fun onPackageAdded(packageName: String, user: UserHandle) {
      evictPackageIcons(packageName, user)
      emitAppsChanged("added", listOf(packageName), user)
    }

    override fun onPackageChanged(packageName: String, user: UserHandle) {
      evictPackageIcons(packageName, user)
      emitAppsChanged("changed", listOf(packageName), user)
    }

    override fun onPackagesAvailable(
      packageNames: Array<out String>,
      user: UserHandle,
      replacing: Boolean
    ) {
      packageNames.forEach { evictPackageIcons(it, user) }
      emitAppsChanged("available", packageNames.toList(), user)
    }

    override fun onPackagesUnavailable(
      packageNames: Array<out String>,
      user: UserHandle,
      replacing: Boolean
    ) {
      emitAppsChanged("unavailable", packageNames.toList(), user)
    }
  }

  override fun definition() = ModuleDefinition {
    Name("LauncherCore")

    Events(
      EVENT_APPS_CHANGED,
      EVENT_NOTIFICATIONS_CHANGED,
      EVENT_MEDIA_CHANGED,
      EVENT_WALLPAPER_COLORS_CHANGED
    )

    View(LauncherWidgetView::class) {
      Prop("appWidgetId") { view: LauncherWidgetView, appWidgetId: Int ->
        view.setAppWidgetId(appWidgetId)
      }
    }

    OnCreate {
      LauncherBridgeRegistry.addListener(bridgeListener)
      ensureTransparentWindow()
      LauncherWidgetHostHolder.startListening(context)
    }

    OnActivityEntersForeground {
      ensureTransparentWindow()
      LauncherWidgetHostHolder.startListening(context)
    }

    OnActivityEntersBackground {
      LauncherWidgetHostHolder.stopListening()
    }

    OnStartObserving(EVENT_APPS_CHANGED) {
      registerLauncherCallback()
    }

    OnStopObserving(EVENT_APPS_CHANGED) {
      unregisterLauncherCallback()
    }

    OnStartObserving(EVENT_NOTIFICATIONS_CHANGED) {
      LauncherBridgeRegistry.getNotificationListener()?.refreshNotifications()
    }

    OnStartObserving(EVENT_WALLPAPER_COLORS_CHANGED) {
      registerWallpaperColorsListener()
    }

    OnStopObserving(EVENT_WALLPAPER_COLORS_CHANGED) {
      unregisterWallpaperColorsListener()
    }

    OnDestroy {
      LauncherBridgeRegistry.removeListener(bridgeListener)
      LauncherWidgetHostHolder.stopListening()
      unregisterLauncherCallback()
      unregisterWallpaperColorsListener()
      pendingRolePromise = null
      pendingWidgetPromise = null
      pendingWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID
      pendingWallpaperPromise = null
      iconExecutor.shutdownNow()
    }

    OnActivityResult { _, payload ->
      when (payload.requestCode) {
        REQUEST_CODE_ROLE_HOME -> {
          val promise = pendingRolePromise
          pendingRolePromise = null
          promise?.resolve(checkIsDefaultLauncher())
        }
        REQUEST_CODE_PICK_WIDGET -> handlePickWidgetResult(payload.resultCode, payload.data)
        REQUEST_CODE_BIND_WIDGET -> handleBindWidgetResult(payload.resultCode, payload.data)
        REQUEST_CODE_CONFIGURE_WIDGET -> handleConfigureWidgetResult(payload.resultCode, payload.data)
        REQUEST_CODE_PICK_WALLPAPER -> handlePickWallpaperResult(payload.resultCode, payload.data)
      }
    }

    // --- Phase 1 & Tier 2/3 Icons: Apps, Icon Packs & Home Role ---

    AsyncFunction("getInstalledApps") { iconPackPackage: String? ->
      fetchInstalledApps(iconPackPackage?.takeIf { it.isNotBlank() })
    }

    AsyncFunction("getInstalledIconPacks") {
      IconPackManager.getInstalledIconPacks(context, iconCacheDir)
    }

    Function("launchAppSync") { packageName: String, activityName: String, userHandle: Double ->
      try {
        startMainActivityFast(packageName, activityName, userHandle.toLong())
      } catch (e: Exception) {
        throw CodedException("ERR_LAUNCH_APP", "Failed to launch $packageName/$activityName: ${e.message}", e)
      }
    }

    AsyncFunction("launchApp") { packageName: String, activityName: String, userHandle: Double ->
      try {
        startMainActivityFast(packageName, activityName, userHandle.toLong())
      } catch (e: Exception) {
        throw CodedException("ERR_LAUNCH_APP", "Failed to launch $packageName/$activityName: ${e.message}", e)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("openAppInfo") { packageName: String, activityName: String, userHandle: Double ->
      val targetUser = resolveUserHandle(userHandle.toLong())
      val component = ComponentName(packageName, activityName)
      try {
        launcherApps.startAppDetailsActivity(component, targetUser, null, null)
      } catch (e: Exception) {
        throw CodedException("ERR_OPEN_APP_INFO", "Failed to open app info for $packageName: ${e.message}", e)
      }
    }.runOnQueue(Queues.MAIN)

    Function("isDefaultLauncher") {
      checkIsDefaultLauncher()
    }

    AsyncFunction("requestDefaultLauncher") { promise: Promise ->
      if (checkIsDefaultLauncher()) {
        promise.resolve(true)
        return@AsyncFunction
      }

      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject(CodedException("ERR_NO_ACTIVITY", "Current activity is unavailable", null))
        return@AsyncFunction
      }

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val roleManager = context.getSystemService(RoleManager::class.java)
        if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_HOME)) {
          val intent = roleManager.createRequestRoleIntent(RoleManager.ROLE_HOME)
          pendingRolePromise?.resolve(false)
          pendingRolePromise = promise
          try {
            activity.startActivityForResult(intent, REQUEST_CODE_ROLE_HOME)
          } catch (e: Exception) {
            pendingRolePromise = null
            openHomeSettingsFallback(activity, promise)
          }
          return@AsyncFunction
        }
      }

      openHomeSettingsFallback(activity, promise)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("openDefaultLauncherSettings") {
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      val intent = Intent(Settings.ACTION_HOME_SETTINGS)
      activity.startActivity(intent)
    }.runOnQueue(Queues.MAIN)

    // --- Phase 2: Notifications, Media & Biometric-Safe Lock ---

    AsyncFunction("getGroupedNotifications") {
      LauncherBridgeRegistry.getNotificationListener()?.refreshNotifications()
      LauncherBridgeRegistry.getLatestNotifications()
    }

    AsyncFunction("replyToNotification") { key: String, replyText: String ->
      val listener = LauncherBridgeRegistry.getNotificationListener() ?: return@AsyncFunction false
      listener.replyToNotification(key, replyText)
    }

    AsyncFunction("dismissNotification") { key: String ->
      LauncherBridgeRegistry.getNotificationListener()?.dismissNotificationByKey(key)
    }

    AsyncFunction("dismissPackageNotifications") { packageName: String ->
      LauncherBridgeRegistry.getNotificationListener()?.dismissNotificationsByPackage(packageName)
    }

    AsyncFunction("getActiveMedia") {
      LauncherBridgeRegistry.getLatestMedia()
    }

    AsyncFunction("mediaPlayPause") {
      LauncherBridgeRegistry.getNotificationListener()?.mediaPlayPause() ?: false
    }

    AsyncFunction("mediaNext") {
      LauncherBridgeRegistry.getNotificationListener()?.mediaNext() ?: false
    }

    AsyncFunction("mediaPrevious") {
      LauncherBridgeRegistry.getNotificationListener()?.mediaPrevious() ?: false
    }

    AsyncFunction("lockScreen") {
      val service = LauncherBridgeRegistry.getAccessibilityService() ?: return@AsyncFunction false
      service.lockScreen()
    }

    Function("getServicePermissionsStatus") {
      mapOf(
        "notificationAccessEnabled" to isNotificationListenerEnabled(),
        "accessibilityEnabled" to isAccessibilityLockEnabled()
      )
    }

    AsyncFunction("openNotificationListenerSettings") {
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      activity.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("openAccessibilitySettings") {
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      activity.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("openClockApp") {
      launchClockApp()
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("openCalendarApp") {
      launchCalendarApp()
    }.runOnQueue(Queues.MAIN)

    // --- Phase 3: Calendar Agenda, Optional Coarse Location, App Shortcuts & AppWidgetHost ---

    Function("hasCalendarPermission") {
      ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.READ_CALENDAR
      ) == PackageManager.PERMISSION_GRANTED
    }

    AsyncFunction("getTodayEvents") {
      fetchUpcomingCalendarEvents(24)
    }

    AsyncFunction("getUpcomingEvents") { hoursAhead: Int ->
      fetchUpcomingCalendarEvents(hoursAhead.coerceIn(1, 168))
    }

    AsyncFunction("getCoarseLocation") {
      fetchCoarseLocation()
    }

    AsyncFunction("getAppShortcuts") { packageName: String, userHandle: Double ->
      fetchAppShortcuts(packageName, userHandle.toLong())
    }

    AsyncFunction("launchShortcut") { packageName: String, shortcutId: String, userHandle: Double ->
      launchAppShortcut(packageName, shortcutId, userHandle.toLong())
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("getInstalledWidgetProviders") {
      fetchInstalledWidgetProviders()
    }

    AsyncFunction("pickAndBindWidget") {
      providerPackage: String?,
      providerClass: String?,
      userHandle: Double?,
      promise: Promise ->
      startPickAndBindWidget(providerPackage, providerClass, userHandle, promise)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("removeWidget") { appWidgetId: Int ->
      deleteBoundWidget(appWidgetId)
    }

    // --- Phase 4: Wallpaper Contrast (API 31+) ---

    AsyncFunction("getWallpaperColors") {
      readWallpaperColorsPayload()
    }

    // --- Custom Image Wallpaper Picker & Persistent Downscaled Storage ---

    AsyncFunction("pickBackgroundImage") { maxWidthPx: Int?, promise: Promise ->
      startPickWallpaper(maxWidthPx ?: 1440, promise)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("clearBackgroundImage") {
      deleteCustomWallpaperFiles(keepFileName = null)
      true
    }

    Function("fileExists") { uri: String ->
      if (!uri.startsWith("file://")) return@Function false
      val file = File(uri.removePrefix("file://"))
      file.exists() && file.length() > 0L
    }
  }

  private fun deleteCustomWallpaperFiles(keepFileName: String?) {
    try {
      context.filesDir.listFiles()?.forEach { file ->
        if (file.name.startsWith(CUSTOM_WALLPAPER_PREFIX) && file.name != keepFileName) {
          file.delete()
        }
      }
    } catch (_: Exception) {
      // Ignore cleanup errors
    }
  }

  private fun startPickWallpaper(maxWidthPx: Int, promise: Promise) {
    val activity = appContext.currentActivity
    if (activity == null) {
      Log.e(WALLPAPER_LOG_TAG, "startPickWallpaper failed: currentActivity is null")
      promise.reject(CodedException("ERR_NO_ACTIVITY", "Current activity is unavailable", null))
      return
    }
    pendingWallpaperPromise?.resolve(null)
    pendingWallpaperPromise = promise
    pendingWallpaperMaxWidth = maxWidthPx.coerceIn(720, 2160)

    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "image/*"
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }

    Log.i(WALLPAPER_LOG_TAG, "Opening ACTION_OPEN_DOCUMENT picker maxWidthPx=$pendingWallpaperMaxWidth")
    try {
      activity.startActivityForResult(intent, REQUEST_CODE_PICK_WALLPAPER)
    } catch (e: Exception) {
      Log.e(WALLPAPER_LOG_TAG, "Unable to open file picker", e)
      pendingWallpaperPromise = null
      promise.reject(CodedException("ERR_PICK_WALLPAPER", "Unable to open file picker: ${e.message}", e))
    }
  }

  private fun handlePickWallpaperResult(resultCode: Int, data: Intent?) {
    val promise = pendingWallpaperPromise
    pendingWallpaperPromise = null
    if (promise == null) {
      Log.w(WALLPAPER_LOG_TAG, "handlePickWallpaperResult called with no pending promise resultCode=$resultCode")
      return
    }

    val sourceUri = data?.data ?: data?.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri
    Log.i(WALLPAPER_LOG_TAG, "handlePickWallpaperResult resultCode=$resultCode uri=$sourceUri")
    if (resultCode != Activity.RESULT_OK || sourceUri == null) {
      promise.resolve(null)
      return
    }

    val targetMaxWidth = pendingWallpaperMaxWidth
    iconExecutor.execute {
      try {
        val result = decodeDownscaleAndSaveWallpaper(sourceUri, targetMaxWidth)
        Log.i(WALLPAPER_LOG_TAG, "Saved wallpaper uri=${result["uri"]} file=${result["fileName"]} size=${result["width"]}x${result["height"]}")
        promise.resolve(result)
      } catch (e: Exception) {
        Log.e(WALLPAPER_LOG_TAG, "Failed to process selected wallpaper uri=$sourceUri", e)
        promise.reject(
          CodedException(
            "ERR_INVALID_IMAGE",
            e.message ?: "Selected file is unsupported or corrupted.",
            e
          )
        )
      }
    }
  }

  private fun queryDisplayName(uri: Uri): String? {
    return try {
      context.contentResolver.query(
        uri,
        arrayOf(OpenableColumns.DISPLAY_NAME),
        null,
        null,
        null
      )?.use { cursor ->
        if (cursor.moveToFirst()) {
          val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          if (idx >= 0) cursor.getString(idx) else null
        } else {
          null
        }
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun decodeDownscaleAndSaveWallpaper(
    sourceUri: Uri,
    maxWidthPx: Int
  ): Map<String, Any?> {
    val resolver = context.contentResolver
    val displayName = queryDisplayName(sourceUri) ?: sourceUri.lastPathSegment
    val tempFile = File.createTempFile("wallpaper_src_", ".tmp", context.cacheDir)

    try {
      // Copy stream once into local cache so bounds, EXIF, and pixel decode never rely on multi-open content providers
      val inputStream = resolver.openInputStream(sourceUri)
        ?: throw IllegalStateException("Unable to open selected image stream.")
      inputStream.use { input ->
        FileOutputStream(tempFile).use { output ->
          val copied = input.copyTo(output)
          output.flush()
          if (copied <= 0L) {
            throw IllegalStateException("Selected image file is empty.")
          }
        }
      }

      // Pass 1: inspect dimensions without allocating full pixel buffer (decodeFile returns null for inJustDecodeBounds)
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeFile(tempFile.absolutePath, bounds)
      if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
        throw IllegalArgumentException("Unsupported or corrupted image file (${displayName ?: "unknown"}).")
      }

      // Read EXIF orientation so portrait photos remain upright
      val rotationDegrees = try {
        val exif = ExifInterface(tempFile.absolutePath)
        when (
          exif.getAttributeInt(
            ExifInterface.TAG_ORIENTATION,
            ExifInterface.ORIENTATION_NORMAL
          )
        ) {
          ExifInterface.ORIENTATION_ROTATE_90 -> 90f
          ExifInterface.ORIENTATION_ROTATE_180 -> 180f
          ExifInterface.ORIENTATION_ROTATE_270 -> 270f
          else -> 0f
        }
      } catch (_: Exception) {
        0f
      }

      val maxHeightPx = (maxWidthPx * 2.4f).toInt()
      val orientedW = if (rotationDegrees == 90f || rotationDegrees == 270f) bounds.outHeight else bounds.outWidth
      val orientedH = if (rotationDegrees == 90f || rotationDegrees == 270f) bounds.outWidth else bounds.outHeight

      var sampleSize = 1
      while (
        (orientedW / (sampleSize * 2)) >= maxWidthPx &&
        (orientedH / (sampleSize * 2)) >= maxHeightPx
      ) {
        sampleSize *= 2
      }

      val decodeOpts = BitmapFactory.Options().apply {
        inSampleSize = sampleSize
        inPreferredConfig = Bitmap.Config.ARGB_8888
      }
      var bitmap = BitmapFactory.decodeFile(tempFile.absolutePath, decodeOpts)
        ?: throw IllegalStateException("Unable to decode selected image (${displayName ?: "unknown"}).")

      try {
        if (rotationDegrees != 0f) {
          val matrix = Matrix().apply { postRotate(rotationDegrees) }
          val rotated = Bitmap.createBitmap(
            bitmap,
            0,
            0,
            bitmap.width,
            bitmap.height,
            matrix,
            true
          )
          if (rotated != bitmap) {
            bitmap.recycle()
            bitmap = rotated
          }
        }

        if (bitmap.width > maxWidthPx || bitmap.height > maxHeightPx) {
          val scale = minOf(
            maxWidthPx.toFloat() / bitmap.width.toFloat(),
            maxHeightPx.toFloat() / bitmap.height.toFloat()
          )
          if (scale < 0.99f) {
            val scaledW = (bitmap.width * scale).toInt().coerceAtLeast(1)
            val scaledH = (bitmap.height * scale).toInt().coerceAtLeast(1)
            val scaled = Bitmap.createScaledBitmap(bitmap, scaledW, scaledH, true)
            if (scaled != bitmap) {
              bitmap.recycle()
              bitmap = scaled
            }
          }
        }

        val destFileName = "${CUSTOM_WALLPAPER_PREFIX}${System.currentTimeMillis()}.jpg"
        val destFile = File(context.filesDir, destFileName)
        FileOutputStream(destFile).use { out ->
          val ok = bitmap.compress(Bitmap.CompressFormat.JPEG, 90, out)
          if (!ok) {
            throw IllegalStateException("Failed to save wallpaper image.")
          }
          out.flush()
        }

        if (!destFile.exists() || destFile.length() <= 0L) {
          throw IllegalStateException("Saved wallpaper file is empty.")
        }

        deleteCustomWallpaperFiles(keepFileName = destFileName)

        return mapOf(
          "uri" to "file://${destFile.absolutePath}",
          "fileName" to displayName,
          "width" to bitmap.width,
          "height" to bitmap.height
        )
      } finally {
        bitmap.recycle()
      }
    } finally {
      tempFile.delete()
    }
  }

  private fun readWallpaperColorsPayload(): Map<String, Any?> {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O_MR1) {
      return mapOf(
        "supportsDarkText" to false,
        "primaryColorHex" to null
      )
    }
    return try {
      val wm = WallpaperManager.getInstance(context)
      val colors = wm.getWallpaperColors(WallpaperManager.FLAG_SYSTEM)
      buildWallpaperColorsMap(colors)
    } catch (_: Exception) {
      mapOf(
        "supportsDarkText" to false,
        "primaryColorHex" to null
      )
    }
  }

  private fun buildWallpaperColorsMap(colors: WallpaperColors?): Map<String, Any?> {
    if (colors == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O_MR1) {
      return mapOf(
        "supportsDarkText" to false,
        "primaryColorHex" to null
      )
    }
    val supportsDarkText = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      (colors.colorHints and WallpaperColors.HINT_SUPPORTS_DARK_TEXT) != 0
    } else {
      false
    }
    val primaryHex = try {
      String.format("#%06X", 0xFFFFFF and colors.primaryColor.toArgb())
    } catch (_: Exception) {
      null
    }
    return mapOf(
      "supportsDarkText" to supportsDarkText,
      "primaryColorHex" to primaryHex
    )
  }

  private fun registerWallpaperColorsListener() {
    if (isWallpaperListenerRegistered || Build.VERSION.SDK_INT < Build.VERSION_CODES.O_MR1) {
      return
    }
    try {
      val wm = WallpaperManager.getInstance(context)
      val listener = WallpaperManager.OnColorsChangedListener { colors, which ->
        if ((which and WallpaperManager.FLAG_SYSTEM) != 0) {
          try {
            sendEvent(EVENT_WALLPAPER_COLORS_CHANGED, buildWallpaperColorsMap(colors))
          } catch (_: Exception) {
            // Ignore if JS runtime not ready
          }
        }
      }
      wm.addOnColorsChangedListener(listener, Handler(Looper.getMainLooper()))
      wallpaperColorsListener = listener
      isWallpaperListenerRegistered = true
    } catch (_: Exception) {
      isWallpaperListenerRegistered = false
    }
  }

  private fun unregisterWallpaperColorsListener() {
    if (!isWallpaperListenerRegistered || Build.VERSION.SDK_INT < Build.VERSION_CODES.O_MR1) {
      return
    }
    try {
      val listener = wallpaperColorsListener as? WallpaperManager.OnColorsChangedListener
      if (listener != null) {
        WallpaperManager.getInstance(context).removeOnColorsChangedListener(listener)
      }
    } catch (_: Exception) {
      // Ignore
    } finally {
      wallpaperColorsListener = null
      isWallpaperListenerRegistered = false
    }
  }

  private fun fetchUpcomingCalendarEvents(hoursAhead: Int): List<Map<String, Any?>> {
    if (
      ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CALENDAR) !=
      PackageManager.PERMISSION_GRANTED
    ) {
      return emptyList()
    }

    val nowMs = System.currentTimeMillis()
    val localTodayCal = Calendar.getInstance().apply {
      timeInMillis = nowMs
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    val localStartOfToday = localTodayCal.timeInMillis
    val localEndOfTodayExclusive = (localTodayCal.clone() as Calendar).apply {
      add(Calendar.DAY_OF_YEAR, 1)
    }.timeInMillis

    // Android stores ALL_DAY events at UTC midnight, so compare against today's UTC date window
    val utcTodayCal = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
      clear()
      set(
        localTodayCal.get(Calendar.YEAR),
        localTodayCal.get(Calendar.MONTH),
        localTodayCal.get(Calendar.DAY_OF_MONTH),
        0,
        0,
        0
      )
      set(Calendar.MILLISECOND, 0)
    }
    val utcStartOfToday = utcTodayCal.timeInMillis
    val utcEndOfTodayExclusive = (utcTodayCal.clone() as Calendar).apply {
      add(Calendar.DAY_OF_YEAR, 1)
    }.timeInMillis

    val queryStartMs = minOf(localStartOfToday, utcStartOfToday) - 12L * 3600_000L
    val queryEndMs = maxOf(localEndOfTodayExclusive, utcEndOfTodayExclusive) + 12L * 3600_000L

    val uriBuilder = CalendarContract.Instances.CONTENT_URI.buildUpon()
    ContentUris.appendId(uriBuilder, queryStartMs)
    ContentUris.appendId(uriBuilder, queryEndMs)

    val projection = arrayOf(
      CalendarContract.Instances.EVENT_ID,
      CalendarContract.Instances.TITLE,
      CalendarContract.Instances.BEGIN,
      CalendarContract.Instances.END,
      CalendarContract.Instances.ALL_DAY,
      CalendarContract.Instances.EVENT_LOCATION
    )
    val selection = "${CalendarContract.Calendars.VISIBLE} = 1 AND ${CalendarContract.Events.DELETED} != 1"
    val sortOrder = "${CalendarContract.Instances.BEGIN} ASC"

    val results = ArrayList<Map<String, Any?>>()
    val seenKeys = HashSet<String>()
    try {
      context.contentResolver.query(
        uriBuilder.build(),
        projection,
        selection,
        null,
        sortOrder
      )?.use { cursor ->
        val idxEventId = cursor.getColumnIndex(CalendarContract.Instances.EVENT_ID)
        val idxTitle = cursor.getColumnIndex(CalendarContract.Instances.TITLE)
        val idxBegin = cursor.getColumnIndex(CalendarContract.Instances.BEGIN)
        val idxEnd = cursor.getColumnIndex(CalendarContract.Instances.END)
        val idxAllDay = cursor.getColumnIndex(CalendarContract.Instances.ALL_DAY)
        val idxLocation = cursor.getColumnIndex(CalendarContract.Instances.EVENT_LOCATION)

        while (cursor.moveToNext()) {
          val eventId = if (idxEventId >= 0) cursor.getLong(idxEventId) else 0L
          val title = (if (idxTitle >= 0) cursor.getString(idxTitle) else null)
            ?.trim()
            ?.ifEmpty { "(No title)" } ?: "(No title)"
          val rawBegin = if (idxBegin >= 0) cursor.getLong(idxBegin) else 0L
          val rawEnd = if (idxEnd >= 0) cursor.getLong(idxEnd) else 0L
          val isAllDay = idxAllDay >= 0 && cursor.getInt(idxAllDay) == 1
          val location = if (idxLocation >= 0) cursor.getString(idxLocation)?.trim().orEmpty() else ""

          val adjustedBegin: Long
          val adjustedEnd: Long
          if (isAllDay) {
            val overlapsTodayUtc = if (rawEnd <= rawBegin) {
              rawBegin >= utcStartOfToday && rawBegin < utcEndOfTodayExclusive
            } else {
              rawEnd > utcStartOfToday && rawBegin < utcEndOfTodayExclusive
            }
            if (!overlapsTodayUtc) continue

            adjustedBegin = maxOf(utcMidnightToLocalMidnight(rawBegin), localStartOfToday)
            adjustedEnd = maxOf(
              adjustedBegin,
              minOf(utcMidnightToLocalMidnight(rawEnd), localEndOfTodayExclusive)
            )
          } else {
            // Strictly today (00:00:00.000..23:59:59.999 local) and not already ended
            if (rawBegin >= localEndOfTodayExclusive || rawEnd <= localStartOfToday) continue
            if (rawEnd <= nowMs) continue
            adjustedBegin = rawBegin
            adjustedEnd = rawEnd
          }

          val dedupeKey = "$isAllDay|$adjustedBegin|${title.lowercase()}"
          if (!seenKeys.add(dedupeKey)) continue

          results.add(
            mapOf(
              "id" to "${eventId}_$adjustedBegin",
              "eventId" to eventId.toDouble(),
              "title" to title,
              "begin" to adjustedBegin.toDouble(),
              "end" to adjustedEnd.toDouble(),
              "allDay" to isAllDay,
              "location" to location
            )
          )
        }
      }
    } catch (_: Exception) {
      return emptyList()
    }

    results.sortWith(
      compareBy<Map<String, Any?>> { (it["allDay"] as? Boolean) == true }
        .thenBy { (it["begin"] as? Double) ?: 0.0 }
    )
    return results
  }

  private fun utcMidnightToLocalMidnight(utcMillis: Long): Long {
    val utcCal = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
      timeInMillis = utcMillis
    }
    val localCal = Calendar.getInstance().apply {
      set(
        utcCal.get(Calendar.YEAR),
        utcCal.get(Calendar.MONTH),
        utcCal.get(Calendar.DAY_OF_MONTH),
        0,
        0,
        0
      )
      set(Calendar.MILLISECOND, 0)
    }
    return localCal.timeInMillis
  }

  private fun fetchCoarseLocation(): Map<String, Double>? {
    val hasCoarse = ContextCompat.checkSelfPermission(
      context,
      Manifest.permission.ACCESS_COARSE_LOCATION
    ) == PackageManager.PERMISSION_GRANTED
    val hasFine = ContextCompat.checkSelfPermission(
      context,
      Manifest.permission.ACCESS_FINE_LOCATION
    ) == PackageManager.PERMISSION_GRANTED

    if (!hasCoarse && !hasFine) return null

    return try {
      val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        ?: return null
      val providers = listOf(
        LocationManager.NETWORK_PROVIDER,
        LocationManager.PASSIVE_PROVIDER,
        LocationManager.GPS_PROVIDER
      )
      var bestLocation: Location? = null
      for (provider in providers) {
        if (!lm.isProviderEnabled(provider)) continue
        val loc = lm.getLastKnownLocation(provider) ?: continue
        if (bestLocation == null || loc.time > bestLocation.time) {
          bestLocation = loc
        }
      }
      bestLocation?.let {
        mapOf(
          "latitude" to it.latitude,
          "longitude" to it.longitude
        )
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun fetchAppShortcuts(
    packageName: String,
    userSerial: Long
  ): List<Map<String, Any?>> {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) {
      return emptyList()
    }
    val targetUser = resolveUserHandle(userSerial)
    return try {
      if (!launcherApps.hasShortcutHostPermission()) {
        return emptyList()
      }
      val query = LauncherApps.ShortcutQuery()
        .setPackage(packageName)
        .setQueryFlags(
          LauncherApps.ShortcutQuery.FLAG_MATCH_MANIFEST or
            LauncherApps.ShortcutQuery.FLAG_MATCH_DYNAMIC
        )
      val shortcuts: List<ShortcutInfo> = launcherApps.getShortcuts(query, targetUser)
        ?: return emptyList()

      val sorted = shortcuts
        .filter { it.isEnabled }
        .sortedWith(
          compareBy<ShortcutInfo> { it.isDynamic }
            .thenBy { it.rank }
        )

      sorted.map { sc ->
        val iconUri = try {
          val drawable = launcherApps.getShortcutIconDrawable(sc, 0)
          if (drawable != null) {
            val file = File(
              iconCacheDir,
              "sc_${sha256("${sc.`package`}|${sc.id}|$userSerial")}.png"
            )
            if (file.exists() && file.length() > 0L) {
              "file://${file.absolutePath}"
            } else {
              val bmp = renderDrawableToBitmap(drawable, ICON_SIZE_PX)
              val uri = if (bmp != null) {
                try {
                  writeBitmapPng(bmp, file)
                } finally {
                  bmp.recycle()
                }
              } else {
                null
              }
              uri
            }
          } else {
            null
          }
        } catch (_: Exception) {
          null
        }

        val shortLabel = sc.shortLabel?.toString()?.trim().orEmpty()
        val longLabel = sc.longLabel?.toString()?.trim().orEmpty()
        mapOf(
          "id" to sc.id,
          "packageName" to sc.`package`,
          "shortLabel" to shortLabel.ifEmpty { longLabel.ifEmpty { sc.id } },
          "longLabel" to longLabel.ifEmpty { shortLabel },
          "isDynamic" to sc.isDynamic,
          "rank" to sc.rank,
          "userHandle" to userSerial.toDouble(),
          "iconUri" to iconUri
        )
      }
    } catch (_: SecurityException) {
      emptyList()
    } catch (_: Exception) {
      emptyList()
    }
  }

  private fun launchAppShortcut(
    packageName: String,
    shortcutId: String,
    userSerial: Long
  ) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) {
      throw CodedException("ERR_UNSUPPORTED", "Shortcuts require Android 7.1+", null)
    }
    val targetUser = resolveUserHandle(userSerial)
    try {
      launcherApps.startShortcut(packageName, shortcutId, null, null, targetUser)
    } catch (e: Exception) {
      throw CodedException(
        "ERR_LAUNCH_SHORTCUT",
        "Failed to launch shortcut $shortcutId: ${e.message}",
        e
      )
    }
  }

  private fun fetchInstalledWidgetProviders(): List<Map<String, Any?>> {
    val manager = AppWidgetManager.getInstance(context)
    val pm = context.packageManager
    val providers = try {
      manager.installedProviders
    } catch (_: Exception) {
      return emptyList()
    }

    return providers.mapNotNull { info ->
      val component = info.provider ?: return@mapNotNull null
      val label = try {
        info.loadLabel(pm)?.toString()?.trim()?.ifEmpty { component.className }
          ?: component.className
      } catch (_: Exception) {
        component.className
      }
      val appLabel = try {
        val appInfo = pm.getApplicationInfo(component.packageName, 0)
        pm.getApplicationLabel(appInfo).toString().trim()
      } catch (_: Exception) {
        component.packageName
      }

      val previewUri = try {
        val drawable = info.loadPreviewImage(context, 0) ?: info.loadIcon(context, 0)
        if (drawable != null) {
          val file = File(
            iconCacheDir,
            "wp_${sha256("${component.packageName}|${component.className}")}.png"
          )
          if (file.exists() && file.length() > 0L) {
            "file://${file.absolutePath}"
          } else {
            val bmp = renderDrawableToBitmap(drawable, ICON_SIZE_PX)
            if (bmp != null) {
              try {
                writeBitmapPng(bmp, file)
              } finally {
                bmp.recycle()
              }
            } else {
              null
            }
          }
        } else {
          null
        }
      } catch (_: Exception) {
        null
      }

      val profileSerial = userManager.getSerialNumberForUser(info.profile).toDouble()
      mapOf(
        "providerPackage" to component.packageName,
        "providerClass" to component.className,
        "label" to label,
        "appLabel" to appLabel,
        "minWidth" to info.minWidth,
        "minHeight" to info.minHeight,
        "userHandle" to profileSerial,
        "previewUri" to previewUri
      )
    }.sortedWith(
      compareBy<Map<String, Any?>> { (it["appLabel"] as? String)?.lowercase() ?: "" }
        .thenBy { (it["label"] as? String)?.lowercase() ?: "" }
    )
  }

  private fun startPickAndBindWidget(
    providerPackage: String?,
    providerClass: String?,
    userHandle: Double?,
    promise: Promise
  ) {
    val activity = appContext.currentActivity
    if (activity == null) {
      promise.reject(CodedException("ERR_NO_ACTIVITY", "Current activity is unavailable", null))
      return
    }

    // Cancel any previous pending widget flow cleanly
    if (pendingWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
      deleteBoundWidget(pendingWidgetId)
      pendingWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID
    }
    pendingWidgetPromise?.resolve(null)
    pendingWidgetPromise = promise

    val host = LauncherWidgetHostHolder.getOrCreateHost(context)
    val allocatedId = host.allocateAppWidgetId()
    pendingWidgetId = allocatedId

    if (providerPackage.isNullOrBlank() || providerClass.isNullOrBlank()) {
      val pickIntent = Intent(AppWidgetManager.ACTION_APPWIDGET_PICK).apply {
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, allocatedId)
      }
      try {
        activity.startActivityForResult(pickIntent, REQUEST_CODE_PICK_WIDGET)
      } catch (_: Exception) {
        deleteBoundWidget(allocatedId)
        pendingWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID
        pendingWidgetPromise = null
        promise.resolve(null)
      }
      return
    }

    val provider = ComponentName(providerPackage, providerClass)
    val profile = userHandle?.let { resolveUserHandle(it.toLong()) } ?: Process.myUserHandle()
    val manager = AppWidgetManager.getInstance(context)

    val bound = try {
      manager.bindAppWidgetIdIfAllowed(allocatedId, profile, provider, null)
    } catch (_: Exception) {
      false
    }

    if (bound) {
      proceedToWidgetConfigureOrFinish(activity, allocatedId)
    } else {
      val bindIntent = Intent(AppWidgetManager.ACTION_APPWIDGET_BIND).apply {
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, allocatedId)
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_PROVIDER, provider)
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_PROVIDER_PROFILE, profile)
      }
      try {
        activity.startActivityForResult(bindIntent, REQUEST_CODE_BIND_WIDGET)
      } catch (_: Exception) {
        deleteBoundWidget(allocatedId)
        pendingWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID
        pendingWidgetPromise = null
        promise.resolve(null)
      }
    }
  }

  private fun handlePickWidgetResult(resultCode: Int, data: Intent?) {
    val activity = appContext.currentActivity
    val widgetId = data?.getIntExtra(
      AppWidgetManager.EXTRA_APPWIDGET_ID,
      pendingWidgetId
    ) ?: pendingWidgetId

    if (resultCode != Activity.RESULT_OK || widgetId == AppWidgetManager.INVALID_APPWIDGET_ID || activity == null) {
      if (widgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
        deleteBoundWidget(widgetId)
      }
      pendingWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID
      pendingWidgetPromise?.resolve(null)
      pendingWidgetPromise = null
      return
    }
    proceedToWidgetConfigureOrFinish(activity, widgetId)
  }

  private fun handleBindWidgetResult(resultCode: Int, data: Intent?) {
    val activity = appContext.currentActivity
    val widgetId = data?.getIntExtra(
      AppWidgetManager.EXTRA_APPWIDGET_ID,
      pendingWidgetId
    ) ?: pendingWidgetId

    if (resultCode != Activity.RESULT_OK || widgetId == AppWidgetManager.INVALID_APPWIDGET_ID || activity == null) {
      if (widgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
        deleteBoundWidget(widgetId)
      }
      pendingWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID
      pendingWidgetPromise?.resolve(null)
      pendingWidgetPromise = null
      return
    }
    proceedToWidgetConfigureOrFinish(activity, widgetId)
  }

  private fun proceedToWidgetConfigureOrFinish(activity: Activity, appWidgetId: Int) {
    val manager = AppWidgetManager.getInstance(context)
    val info = manager.getAppWidgetInfo(appWidgetId)
    if (info == null) {
      deleteBoundWidget(appWidgetId)
      pendingWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID
      pendingWidgetPromise?.resolve(null)
      pendingWidgetPromise = null
      return
    }

    if (info.configure != null) {
      try {
        val host = LauncherWidgetHostHolder.getOrCreateHost(context)
        host.startAppWidgetConfigureActivityForResult(
          activity,
          appWidgetId,
          0,
          REQUEST_CODE_CONFIGURE_WIDGET,
          null
        )
        return
      } catch (_: Exception) {
        deleteBoundWidget(appWidgetId)
        pendingWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID
        pendingWidgetPromise?.resolve(null)
        pendingWidgetPromise = null
        return
      }
    }

    resolveBoundWidgetSuccess(appWidgetId)
  }

  private fun handleConfigureWidgetResult(resultCode: Int, data: Intent?) {
    val widgetId = data?.getIntExtra(
      AppWidgetManager.EXTRA_APPWIDGET_ID,
      pendingWidgetId
    ) ?: pendingWidgetId

    if (resultCode != Activity.RESULT_OK || widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
      if (widgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
        deleteBoundWidget(widgetId)
      }
      pendingWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID
      pendingWidgetPromise?.resolve(null)
      pendingWidgetPromise = null
      return
    }

    resolveBoundWidgetSuccess(widgetId)
  }

  private fun resolveBoundWidgetSuccess(appWidgetId: Int) {
    val manager = AppWidgetManager.getInstance(context)
    val info = manager.getAppWidgetInfo(appWidgetId)
    val promise = pendingWidgetPromise
    pendingWidgetPromise = null
    pendingWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID

    if (info == null) {
      deleteBoundWidget(appWidgetId)
      promise?.resolve(null)
      return
    }

    val pm = context.packageManager
    val label = try {
      info.loadLabel(pm)?.toString()?.trim()?.ifEmpty { info.provider.className }
        ?: info.provider.className
    } catch (_: Exception) {
      info.provider.className
    }

    promise?.resolve(
      mapOf(
        "appWidgetId" to appWidgetId,
        "label" to label,
        "provider" to info.provider.flattenToString(),
        "minWidth" to info.minWidth,
        "minHeight" to info.minHeight
      )
    )
  }

  private fun deleteBoundWidget(appWidgetId: Int) {
    if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return
    try {
      LauncherWidgetHostHolder.getOrCreateHost(context).deleteAppWidgetId(appWidgetId)
    } catch (_: Exception) {
      // Ignore if widget ID was already removed
    }
  }

  private fun ensureTransparentWindow() {
    try {
      context.getSharedPreferences("expo_ui_preferences", Context.MODE_PRIVATE)
        .edit()
        .remove("expoRootBackgroundColor")
        .apply()
      val activity = appContext.currentActivity ?: return
      activity.runOnUiThread {
        try {
          activity.window?.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
          activity.window?.decorView?.setBackgroundColor(Color.TRANSPARENT)
        } catch (_: Exception) {
          // Ignore if window is tearing down
        }
      }
    } catch (_: Exception) {
      // Ignore if context is unavailable
    }
  }

  private fun launchClockApp(): Boolean {
    val activity = appContext.currentActivity
    val launchContext: Context = activity ?: context

    val alarmIntent = Intent(AlarmClock.ACTION_SHOW_ALARMS).apply {
      if (activity == null) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    try {
      launchContext.startActivity(alarmIntent)
      return true
    } catch (_: Exception) {
      // Fallback to common Clock packages
    }

    val clockPackages = listOf(
      "com.google.android.deskclock",
      "com.android.deskclock",
      "com.sec.android.app.clockpackage"
    )
    for (pkg in clockPackages) {
      try {
        val intent = context.packageManager.getLaunchIntentForPackage(pkg)
        if (intent != null) {
          if (activity == null) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          launchContext.startActivity(intent)
          return true
        }
      } catch (_: Exception) {
        // Try next candidate
      }
    }

    return launchFirstMatchingApp(listOf("deskclock", "clock"))
  }

  private fun launchCalendarApp(): Boolean {
    val activity = appContext.currentActivity
    val launchContext: Context = activity ?: context

    val timeUri = Uri.parse("content://com.android.calendar/time/${System.currentTimeMillis()}")
    val viewIntent = Intent(Intent.ACTION_VIEW, timeUri).apply {
      if (activity == null) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    try {
      launchContext.startActivity(viewIntent)
      return true
    } catch (_: Exception) {
      // Fallback to APP_CALENDAR category
    }

    try {
      val categoryIntent = Intent.makeMainSelectorActivity(
        Intent.ACTION_MAIN,
        Intent.CATEGORY_APP_CALENDAR
      ).apply {
        if (activity == null) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      launchContext.startActivity(categoryIntent)
      return true
    } catch (_: Exception) {
      // Fallback to matching installed calendar app
    }

    return launchFirstMatchingApp(listOf("calendar"))
  }

  private fun launchFirstMatchingApp(keywords: List<String>): Boolean {
    return try {
      val myUser = Process.myUserHandle()
      val list = launcherApps.getActivityList(null, myUser)
      val match = list.firstOrNull { info ->
        val pkg = info.componentName.packageName.lowercase()
        val label = info.label?.toString()?.lowercase().orEmpty()
        keywords.any { kw -> pkg.contains(kw) || label == kw }
      } ?: return false
      launcherApps.startMainActivity(match.componentName, myUser, null, null)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun isNotificationListenerEnabled(): Boolean {
    if (LauncherBridgeRegistry.getNotificationListener() != null) {
      return true
    }
    return try {
      val enabledListeners = Settings.Secure.getString(
        context.contentResolver,
        "enabled_notification_listeners"
      ) ?: return false
      val component = ComponentName(context, LauncherNotificationListener::class.java)
      enabledListeners.contains(component.flattenToString()) ||
        enabledListeners.contains(component.flattenToShortString())
    } catch (_: Exception) {
      false
    }
  }

  private fun isAccessibilityLockEnabled(): Boolean {
    if (LauncherBridgeRegistry.getAccessibilityService() != null) {
      return true
    }
    return try {
      val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
        ?: return false
      val expectedName = LauncherLockAccessibilityService::class.java.name
      am.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
        .any {
          val info = it.resolveInfo?.serviceInfo
          info?.packageName == context.packageName && info.name == expectedName
        }
    } catch (_: Exception) {
      false
    }
  }

  private fun openHomeSettingsFallback(activity: Activity, promise: Promise) {
    try {
      val intent = Intent(Settings.ACTION_HOME_SETTINGS)
      activity.startActivity(intent)
      promise.resolve(false)
    } catch (e: Exception) {
      promise.reject(CodedException("ERR_ROLE_HOME", "Unable to open default launcher settings", e))
    }
  }

  private fun registerLauncherCallback() {
    if (isCallbackRegistered) return
    try {
      launcherApps.registerCallback(launcherCallback, Handler(Looper.getMainLooper()))
      isCallbackRegistered = true
    } catch (_: Exception) {
      isCallbackRegistered = false
    }
  }

  private fun unregisterLauncherCallback() {
    if (!isCallbackRegistered) return
    try {
      launcherApps.unregisterCallback(launcherCallback)
    } catch (_: Exception) {
      // Ignore if context already torn down
    } finally {
      isCallbackRegistered = false
    }
  }

  private fun emitAppsChanged(type: String, packageNames: List<String>, user: UserHandle) {
    val serial = userManager.getSerialNumberForUser(user).toDouble()
    try {
      sendEvent(
        EVENT_APPS_CHANGED,
        mapOf(
          "type" to type,
          "packageNames" to packageNames,
          "userSerial" to serial
        )
      )
    } catch (_: Exception) {
      // Module may not be attached to JS runtime yet
    }
  }

  private fun evictPackageIcons(packageName: String, user: UserHandle) {
    val serial = userManager.getSerialNumberForUser(user)
    val prefix = "${packageName}|"
    val suffix = "|${serial}|"
    val snapshot = iconMemoryCache.snapshot()
    snapshot.keys.forEach { key ->
      if (key.startsWith(prefix) && key.contains(suffix)) {
        iconMemoryCache.remove(key)
      }
    }
  }

  private fun fetchInstalledApps(iconPackPackage: String?): List<Map<String, Any?>> {
    val ownPackage = context.packageName
    val myUser = Process.myUserHandle()
    val tasks = mutableListOf<Callable<Map<String, Any?>>>()

    val profiles = try {
      launcherApps.profiles
    } catch (_: Exception) {
      listOf(myUser)
    }

    for (userHandle in profiles) {
      val userSerial = userManager.getSerialNumberForUser(userHandle)
      val profileType = resolveProfileType(userHandle, myUser)
      val isQuietMode = try {
        userManager.isQuietModeEnabled(userHandle)
      } catch (_: Exception) {
        false
      }

      val activities: List<LauncherActivityInfo> = try {
        launcherApps.getActivityList(null, userHandle)
      } catch (_: Exception) {
        emptyList()
      }

      for (info in activities) {
        val pkgName = info.componentName.packageName
        if (pkgName == ownPackage) continue

        tasks.add(
          Callable {
            val activityName = info.componentName.className
            val launchKey = "$pkgName/$activityName/$userSerial"
            launchTargetCache[launchKey] = CachedLaunchTarget(info.componentName, userHandle)
            val label = info.label?.toString()?.trim()?.ifEmpty { pkgName } ?: pkgName
            val versionTag = getPackageVersionTag(pkgName)
            val cacheKey = "$pkgName|$activityName|$userSerial|$versionTag"
            val (colorUri, monoUri) = getOrCreateIconUris(info, cacheKey)
            val packUri = if (iconPackPackage != null) {
              IconPackManager.resolvePackIconUri(
                context = context,
                packPackageName = iconPackPackage,
                packageName = pkgName,
                activityName = activityName,
                versionTag = versionTag,
                cacheDir = iconCacheDir,
                fallbackDrawableProvider = {
                  try {
                    info.getBadgedIcon(0)
                  } catch (_: Exception) {
                    try {
                      info.getIcon(0)
                    } catch (_: Exception) {
                      null
                    }
                  }
                }
              )
            } else {
              null
            }

            mapOf(
              "id" to "$pkgName/$activityName/$userSerial",
              "packageName" to pkgName,
              "activityName" to activityName,
              "label" to label,
              "iconUri" to colorUri,
              "monochromeIconUri" to monoUri,
              "packIconUri" to packUri,
              "userHandle" to userSerial.toDouble(),
              "profileType" to profileType,
              "isQuietMode" to isQuietMode
            )
          }
        )
      }
    }

    if (tasks.isEmpty()) return emptyList()

    val futures = iconExecutor.invokeAll(tasks)
    val results = ArrayList<Map<String, Any?>>(futures.size)
    for (future in futures) {
      try {
        results.add(future.get())
      } catch (_: Exception) {
        // Skip broken package entry without failing the whole list
      }
    }

    results.sortWith(
      compareBy<Map<String, Any?>> { (it["label"] as? String)?.lowercase() ?: "" }
        .thenBy { (it["packageName"] as? String) ?: "" }
    )
    return results
  }

  private fun resolveProfileType(userHandle: UserHandle, myUser: UserHandle): String {
    if (userHandle == myUser) return "personal"
    if (Build.VERSION.SDK_INT >= 35) {
      try {
        val userInfo = launcherApps.getLauncherUserInfo(userHandle)
        if (userInfo?.userType == UserManager.USER_TYPE_PROFILE_PRIVATE) {
          return "private"
        }
      } catch (_: Exception) {
        // Fallback when hidden profile info is unavailable
      }
    }
    return "work"
  }

  private fun resolveUserHandle(userSerial: Long): UserHandle {
    return userManager.getUserForSerialNumber(userSerial) ?: Process.myUserHandle()
  }

  private fun startMainActivityFast(
    packageName: String,
    activityName: String,
    userSerial: Long
  ) {
    val entryUptimeMs = SystemClock.uptimeMillis()
    Log.i("LauncherPerf", "launchApp entry pkg=$packageName uptimeMs=$entryUptimeMs")

    val cacheKey = "$packageName/$activityName/$userSerial"
    val cachedTarget = launchTargetCache[cacheKey]
    val component = cachedTarget?.componentName ?: ComponentName(packageName, activityName)
    val targetUser = cachedTarget?.userHandle ?: resolveUserHandle(userSerial)
    if (cachedTarget == null) {
      launchTargetCache[cacheKey] = CachedLaunchTarget(component, targetUser)
    }

    val launchBlock = Runnable {
      try {
        launcherApps.startMainActivity(component, targetUser, null, null)
        val exitUptimeMs = SystemClock.uptimeMillis()
        Log.i(
          "LauncherPerf",
          "launchApp exit pkg=$packageName elapsedMs=${exitUptimeMs - entryUptimeMs} uptimeMs=$exitUptimeMs"
        )
      } catch (e: Exception) {
        val fallbackIntent = context.packageManager.getLaunchIntentForPackage(packageName)?.apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        }
        if (fallbackIntent != null) {
          context.startActivity(fallbackIntent)
          val exitUptimeMs = SystemClock.uptimeMillis()
          Log.i(
            "LauncherPerf",
            "launchApp fallback exit pkg=$packageName elapsedMs=${exitUptimeMs - entryUptimeMs} uptimeMs=$exitUptimeMs"
          )
        } else {
          val exitUptimeMs = SystemClock.uptimeMillis()
          Log.e(
            "LauncherPerf",
            "launchApp failed pkg=$packageName elapsedMs=${exitUptimeMs - entryUptimeMs} err=${e.message}"
          )
          throw e
        }
      }
    }

    if (Looper.myLooper() == Looper.getMainLooper()) {
      launchBlock.run()
    } else {
      val errorRef = AtomicReference<Exception?>(null)
      val latch = CountDownLatch(1)
      mainHandler.post {
        try {
          launchBlock.run()
        } catch (e: Exception) {
          errorRef.set(e)
        } finally {
          latch.countDown()
        }
      }
      latch.await(500, TimeUnit.MILLISECONDS)
      errorRef.get()?.let { throw it }
    }
  }

  private fun checkIsDefaultLauncher(): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val roleManager = context.getSystemService(RoleManager::class.java)
      if (roleManager != null && roleManager.isRoleAvailable(RoleManager.ROLE_HOME)) {
        return roleManager.isRoleHeld(RoleManager.ROLE_HOME)
      }
    }
    val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
    val resolveInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.packageManager.resolveActivity(
        intent,
        PackageManager.ResolveInfoFlags.of(PackageManager.MATCH_DEFAULT_ONLY.toLong())
      )
    } else {
      @Suppress("DEPRECATION")
      context.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
    }
    return resolveInfo?.activityInfo?.packageName == context.packageName
  }

  private fun getPackageVersionTag(packageName: String): String {
    return try {
      val pkgInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        context.packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        context.packageManager.getPackageInfo(packageName, 0)
      }
      val versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        pkgInfo.longVersionCode
      } else {
        @Suppress("DEPRECATION")
        pkgInfo.versionCode.toLong()
      }
      "${versionCode}_${pkgInfo.lastUpdateTime}"
    } catch (_: Exception) {
      "0"
    }
  }

  private fun getOrCreateIconUris(
    info: LauncherActivityInfo,
    cacheKey: String
  ): Pair<String?, String?> {
    val cached = iconMemoryCache.get(cacheKey)
    if (cached != null) {
      val colorExists = File(cached.first.removePrefix("file://")).exists()
      val monoExists = File(cached.second.removePrefix("file://")).exists()
      if (colorExists && monoExists) {
        return cached
      }
      iconMemoryCache.remove(cacheKey)
    }

    val hash = sha256(cacheKey)
    val colorFile = File(iconCacheDir, "c96_$hash.png")
    val monoFile = File(iconCacheDir, "m96_$hash.png")
    val lock = iconFileLocks.computeIfAbsent(hash) { Any() }

    synchronized(lock) {
      if (
        colorFile.exists() && colorFile.length() > 0L &&
        monoFile.exists() && monoFile.length() > 0L
      ) {
        val pair = "file://${colorFile.absolutePath}" to "file://${monoFile.absolutePath}"
        iconMemoryCache.put(cacheKey, pair)
        return pair
      }

      val drawable: Drawable = try {
        info.getBadgedIcon(0)
      } catch (_: Exception) {
        try {
          info.getIcon(0)
        } catch (_: Exception) {
          return null to null
        }
      }

      val colorBitmap = renderDrawableToBitmap(drawable, ICON_SIZE_PX) ?: return null to null
      val monoBitmap = createMonochromeBitmap(colorBitmap)

      return try {
        val colorUri = writeBitmapPng(colorBitmap, colorFile)
        val monoUri = if (monoBitmap != null) {
          writeBitmapPng(monoBitmap, monoFile) ?: colorUri
        } else {
          colorUri
        }
        if (colorUri != null && monoUri != null) {
          iconMemoryCache.put(cacheKey, colorUri to monoUri)
        }
        colorUri to monoUri
      } finally {
        colorBitmap.recycle()
        monoBitmap?.recycle()
      }
    }
  }

  private fun renderDrawableToBitmap(drawable: Drawable, sizePx: Int): Bitmap? {
    return try {
      val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap)
      val target = drawable.mutate()
      target.setBounds(0, 0, sizePx, sizePx)
      target.draw(canvas)
      bitmap
    } catch (_: Exception) {
      null
    }
  }

  private fun createMonochromeBitmap(source: Bitmap): Bitmap? {
    return try {
      val mono = Bitmap.createBitmap(source.width, source.height, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(mono)
      val matrix = ColorMatrix().apply { setSaturation(0f) }
      val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        colorFilter = ColorMatrixColorFilter(matrix)
      }
      canvas.drawBitmap(source, 0f, 0f, paint)
      mono
    } catch (_: Exception) {
      null
    }
  }

  private fun writeBitmapPng(bitmap: Bitmap, destFile: File): String? {
    val tempFile = File(iconCacheDir, "${destFile.name}.tmp")
    return try {
      FileOutputStream(tempFile).use { out ->
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
      }
      if (destFile.exists()) {
        destFile.delete()
      }
      if (!tempFile.renameTo(destFile)) {
        tempFile.copyTo(destFile, overwrite = true)
        tempFile.delete()
      }
      "file://${destFile.absolutePath}"
    } catch (_: Exception) {
      tempFile.delete()
      null
    }
  }

  private fun sha256(input: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray())
    return digest.joinToString("") { "%02x".format(it) }.take(32)
  }
}
