package expo.modules.launchercore

import android.app.Notification
import android.app.RemoteInput
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

class LauncherNotificationListener : NotificationListenerService() {
  @Volatile
  private var isListenerConnected = false

  private val mainHandler = Handler(Looper.getMainLooper())
  private val artExecutor = Executors.newSingleThreadExecutor()
  private val replyActions = ConcurrentHashMap<String, Notification.Action>()

  private var mediaSessionManager: MediaSessionManager? = null
  private var activeController: MediaController? = null

  private val mediaArtDir: File by lazy {
    File(cacheDir, "media_art").apply {
      if (!exists()) mkdirs()
    }
  }

  private val sessionsListener =
    MediaSessionManager.OnActiveSessionsChangedListener { controllers ->
      handleActiveSessions(controllers)
    }

  private val controllerCallback = object : MediaController.Callback() {
    override fun onPlaybackStateChanged(state: PlaybackState?) {
      publishMediaFromController(activeController)
    }

    override fun onMetadataChanged(metadata: MediaMetadata?) {
      publishMediaFromController(activeController)
    }

    override fun onSessionDestroyed() {
      refreshActiveSessions()
    }
  }

  override fun onListenerConnected() {
    super.onListenerConnected()
    isListenerConnected = true
    LauncherBridgeRegistry.setNotificationListener(this)
    setupMediaSessionTracking()
    refreshNotifications()
  }

  override fun onListenerDisconnected() {
    isListenerConnected = false
    teardownMediaSessionTracking()
    replyActions.clear()
    LauncherBridgeRegistry.clearNotificationListener(this)
    try {
      requestRebind(ComponentName(this, LauncherNotificationListener::class.java))
    } catch (_: Exception) {
      // Ignore if component unavailable during uninstall/shutdown
    }
    super.onListenerDisconnected()
  }

  override fun onDestroy() {
    isListenerConnected = false
    teardownMediaSessionTracking()
    replyActions.clear()
    LauncherBridgeRegistry.clearNotificationListener(this)
    artExecutor.shutdownNow()
    super.onDestroy()
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (!isListenerConnected) return
    refreshNotifications()
  }

  override fun onNotificationRemoved(sbn: StatusBarNotification?) {
    if (!isListenerConnected) return
    if (sbn != null) {
      replyActions.remove(sbn.key)
    }
    refreshNotifications()
  }

  fun refreshNotifications() {
    if (!isListenerConnected) return
    val active = try {
      activeNotifications ?: emptyArray()
    } catch (_: Exception) {
      emptyArray()
    }

    val validItems = ArrayList<ParsedNotification>()
    val activeKeys = HashSet<String>()
    val nonSummaryPackages = HashSet<String>()

    for (sbn in active) {
      if (sbn.packageName == packageName) continue
      val notification = sbn.notification ?: continue
      val isGroupSummary = (notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0
      if (!isGroupSummary) {
        nonSummaryPackages.add(sbn.packageName)
      }
    }

    for (sbn in active) {
      if (sbn.packageName == packageName) continue
      val notification = sbn.notification ?: continue
      val extras = notification.extras ?: Bundle.EMPTY
      val isGroupSummary = (notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0
      if (isGroupSummary && nonSummaryPackages.contains(sbn.packageName)) {
        continue
      }

      // Skip media-style notifications since they render in the dedicated Now-Playing card
      if (extras.containsKey(Notification.EXTRA_MEDIA_SESSION)) {
        continue
      }

      val parsed = parseNotification(sbn, notification, extras) ?: continue
      activeKeys.add(sbn.key)
      validItems.add(parsed)
    }

    // Prune stale reply actions
    replyActions.keys.retainAll(activeKeys)

    val byPackage = LinkedHashMap<String, MutableList<ParsedNotification>>()
    for (item in validItems) {
      byPackage.getOrPut(item.packageName) { ArrayList() }.add(item)
    }

    val grouped = ArrayList<Map<String, Any?>>(byPackage.size)
    for ((pkgName, list) in byPackage) {
      list.sortByDescending { it.postTime }
      val latest = list.first()
      grouped.add(
        mapOf(
          "packageName" to pkgName,
          "latestKey" to latest.key,
          "title" to latest.title,
          "text" to latest.text,
          "postTime" to latest.postTime.toDouble(),
          "count" to list.size,
          "keys" to list.map { it.key },
          "isClearable" to latest.isClearable,
          "hasReply" to latest.hasReply,
          "replyLabel" to latest.replyLabel
        )
      )
    }

    grouped.sortByDescending { (it["postTime"] as? Double) ?: 0.0 }
    LauncherBridgeRegistry.updateNotifications(grouped)
  }

  private fun parseNotification(
    sbn: StatusBarNotification,
    notification: Notification,
    extras: Bundle
  ): ParsedNotification? {
    val rawTitle = extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)
      ?: extras.getCharSequence(Notification.EXTRA_TITLE)
    var title = rawTitle?.toString()?.trim().orEmpty()
    var text = extractBestMessageText(notification, extras)

    if (title.isEmpty() && text.isEmpty()) {
      return null
    }
    if (title.isEmpty()) {
      title = sbn.packageName
    }

    var replyAction: Notification.Action? = null
    val actions = notification.actions
    if (actions != null) {
      for (action in actions) {
        val inputs = action.remoteInputs
        if (inputs != null && inputs.isNotEmpty() && action.actionIntent != null) {
          replyAction = action
          break
        }
      }
    }

    if (replyAction != null) {
      replyActions[sbn.key] = replyAction
    } else {
      replyActions.remove(sbn.key)
    }

    return ParsedNotification(
      key = sbn.key,
      packageName = sbn.packageName,
      title = title,
      text = text,
      postTime = sbn.postTime,
      isClearable = sbn.isClearable,
      hasReply = replyAction != null,
      replyLabel = replyAction?.title?.toString()?.trim()?.ifEmpty { "Reply" } ?: "Reply"
    )
  }

  private fun extractBestMessageText(notification: Notification, extras: Bundle): String {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      @Suppress("DEPRECATION")
      val messages = extras.getParcelableArray(Notification.EXTRA_MESSAGES)
      if (!messages.isNullOrEmpty()) {
        val lastBundle = messages.lastOrNull() as? Bundle
        if (lastBundle != null) {
          val msgText = lastBundle.getCharSequence("text")?.toString()?.trim().orEmpty()
          val sender = lastBundle.getCharSequence("sender")?.toString()?.trim().orEmpty()
          if (msgText.isNotEmpty()) {
            return if (sender.isNotEmpty()) "$sender: $msgText" else msgText
          }
        }
      }
    }

    val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim()
    if (!bigText.isNullOrEmpty()) return bigText

    val plainText = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim()
    if (!plainText.isNullOrEmpty()) return plainText

    val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()?.trim()
    if (!subText.isNullOrEmpty()) return subText

    return notification.tickerText?.toString()?.trim().orEmpty()
  }

  fun replyToNotification(key: String, replyText: String): Boolean {
    val action = replyActions[key] ?: return false
    val remoteInputs = action.remoteInputs ?: return false
    val pendingIntent = action.actionIntent ?: return false

    val intent = Intent()
    val resultsBundle = Bundle()
    for (remoteInput in remoteInputs) {
      resultsBundle.putCharSequence(remoteInput.resultKey, replyText)
    }
    RemoteInput.addResultsToIntent(remoteInputs, intent, resultsBundle)

    return try {
      pendingIntent.send(this, 0, intent)
      true
    } catch (_: Exception) {
      false
    }
  }

  fun dismissNotificationByKey(key: String) {
    try {
      cancelNotification(key)
    } catch (_: Exception) {
      // Ignore if notification already cleared
    }
  }

  fun dismissNotificationsByPackage(targetPackage: String) {
    val active = try {
      activeNotifications ?: emptyArray()
    } catch (_: Exception) {
      emptyArray()
    }
    for (sbn in active) {
      if (sbn.packageName == targetPackage && sbn.isClearable) {
        dismissNotificationByKey(sbn.key)
      }
    }
  }

  private fun setupMediaSessionTracking() {
    try {
      val manager = getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager
        ?: return
      mediaSessionManager = manager
      val component = ComponentName(this, LauncherNotificationListener::class.java)
      manager.addOnActiveSessionsChangedListener(sessionsListener, component, mainHandler)
      handleActiveSessions(manager.getActiveSessions(component))
    } catch (_: Exception) {
      LauncherBridgeRegistry.updateMedia(null)
    }
  }

  private fun teardownMediaSessionTracking() {
    try {
      activeController?.unregisterCallback(controllerCallback)
    } catch (_: Exception) {
      // Ignore
    }
    activeController = null

    try {
      mediaSessionManager?.removeOnActiveSessionsChangedListener(sessionsListener)
    } catch (_: Exception) {
      // Ignore
    }
    mediaSessionManager = null
  }

  private fun refreshActiveSessions() {
    val manager = mediaSessionManager ?: return
    try {
      val component = ComponentName(this, LauncherNotificationListener::class.java)
      handleActiveSessions(manager.getActiveSessions(component))
    } catch (_: Exception) {
      handleActiveSessions(emptyList())
    }
  }

  private fun handleActiveSessions(controllers: List<MediaController>?) {
    val list = controllers.orEmpty()
    val preferred = list.firstOrNull {
      it.playbackState?.state == PlaybackState.STATE_PLAYING
    } ?: list.firstOrNull {
      val state = it.playbackState?.state
      state == PlaybackState.STATE_PAUSED || state == PlaybackState.STATE_BUFFERING
    }

    if (activeController?.sessionToken != preferred?.sessionToken) {
      try {
        activeController?.unregisterCallback(controllerCallback)
      } catch (_: Exception) {
        // Ignore
      }
      activeController = preferred
      if (preferred != null) {
        try {
          preferred.registerCallback(controllerCallback, mainHandler)
        } catch (_: Exception) {
          // Ignore
        }
      }
    }

    publishMediaFromController(preferred)
  }

  private fun publishMediaFromController(controller: MediaController?) {
    if (controller == null) {
      LauncherBridgeRegistry.updateMedia(null)
      return
    }

    val stateCode = controller.playbackState?.state ?: PlaybackState.STATE_NONE
    val playbackState = when (stateCode) {
      PlaybackState.STATE_PLAYING -> "playing"
      PlaybackState.STATE_PAUSED -> "paused"
      PlaybackState.STATE_BUFFERING, PlaybackState.STATE_CONNECTING -> "buffering"
      else -> "stopped"
    }

    if (playbackState == "stopped") {
      LauncherBridgeRegistry.updateMedia(null)
      return
    }

    val metadata = controller.metadata
    val title = metadata?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
      ?: metadata?.getString(MediaMetadata.METADATA_KEY_TITLE)
      ?: ""
    val artist = metadata?.getString(MediaMetadata.METADATA_KEY_ARTIST)
      ?: metadata?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
      ?: metadata?.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE)
      ?: ""
    val album = metadata?.getString(MediaMetadata.METADATA_KEY_ALBUM) ?: ""

    if (title.isBlank() && artist.isBlank()) {
      LauncherBridgeRegistry.updateMedia(null)
      return
    }

    val pkgName = controller.packageName
    val artUriString = metadata?.getString(MediaMetadata.METADATA_KEY_ALBUM_ART_URI)
      ?: metadata?.getString(MediaMetadata.METADATA_KEY_ART_URI)
    val artBitmap = metadata?.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
      ?: metadata?.getBitmap(MediaMetadata.METADATA_KEY_ART)

    val cacheKey = sha256("$pkgName|$title|$artist|$album")
    val cachedArtFile = File(mediaArtDir, "$cacheKey.png")

    val resolvedArtUri = if (cachedArtFile.exists() && cachedArtFile.length() > 0L) {
      "file://${cachedArtFile.absolutePath}"
    } else {
      artUriString
    }

    val payload = mapOf(
      "packageName" to pkgName,
      "title" to title.ifBlank { "Playing audio" },
      "artist" to artist,
      "album" to album,
      "albumArtUri" to resolvedArtUri,
      "isPlaying" to (playbackState == "playing"),
      "playbackState" to playbackState
    )
    LauncherBridgeRegistry.updateMedia(payload)

    if (artBitmap != null && (!cachedArtFile.exists() || cachedArtFile.length() == 0L)) {
      val bitmapCopy = artBitmap.config?.let { artBitmap.copy(it, false) } ?: artBitmap
      val shouldRecycleCopy = bitmapCopy !== artBitmap
      artExecutor.execute {
        val uri = saveAlbumArtBitmap(bitmapCopy, cachedArtFile, shouldRecycleCopy)
        if (uri != null && activeController?.packageName == pkgName) {
          LauncherBridgeRegistry.updateMedia(
            payload.toMutableMap().apply { put("albumArtUri", uri) }
          )
        }
      }
    }
  }

  private fun saveAlbumArtBitmap(
    bitmap: Bitmap,
    destFile: File,
    recycleInput: Boolean
  ): String? {
    val maxDim = 256
    val scaled = if (bitmap.width > maxDim || bitmap.height > maxDim) {
      val ratio = minOf(maxDim.toFloat() / bitmap.width, maxDim.toFloat() / bitmap.height)
      val w = (bitmap.width * ratio).toInt().coerceAtLeast(1)
      val h = (bitmap.height * ratio).toInt().coerceAtLeast(1)
      Bitmap.createScaledBitmap(bitmap, w, h, true)
    } else {
      bitmap
    }

    val tempFile = File(mediaArtDir, "${destFile.name}.tmp")
    return try {
      FileOutputStream(tempFile).use { out ->
        scaled.compress(Bitmap.CompressFormat.PNG, 95, out)
      }
      if (!tempFile.renameTo(destFile)) {
        tempFile.copyTo(destFile, overwrite = true)
        tempFile.delete()
      }
      "file://${destFile.absolutePath}"
    } catch (_: Exception) {
      tempFile.delete()
      null
    } finally {
      if (scaled !== bitmap) scaled.recycle()
      if (recycleInput && !bitmap.isRecycled) bitmap.recycle()
    }
  }

  fun mediaPlayPause(): Boolean {
    val controller = activeController ?: return false
    val isPlaying = controller.playbackState?.state == PlaybackState.STATE_PLAYING
    return try {
      if (isPlaying) {
        controller.transportControls.pause()
      } else {
        controller.transportControls.play()
      }
      true
    } catch (_: Exception) {
      false
    }
  }

  fun mediaNext(): Boolean {
    val controller = activeController ?: return false
    return try {
      controller.transportControls.skipToNext()
      true
    } catch (_: Exception) {
      false
    }
  }

  fun mediaPrevious(): Boolean {
    val controller = activeController ?: return false
    return try {
      controller.transportControls.skipToPrevious()
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun sha256(input: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray())
    return digest.joinToString("") { "%02x".format(it) }.take(24)
  }

  private data class ParsedNotification(
    val key: String,
    val packageName: String,
    val title: String,
    val text: String,
    val postTime: Long,
    val isClearable: Boolean,
    val hasReply: Boolean,
    val replyLabel: String
  )
}
