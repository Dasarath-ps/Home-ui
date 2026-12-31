package expo.modules.launchercore

import java.lang.ref.WeakReference
import java.util.concurrent.CopyOnWriteArraySet

interface LauncherBridgeListener {
  fun onNotificationsUpdated(notifications: List<Map<String, Any?>>)
  fun onMediaUpdated(media: Map<String, Any?>?)
}

object LauncherBridgeRegistry {
  @Volatile
  private var notificationListenerRef: WeakReference<LauncherNotificationListener>? = null

  @Volatile
  private var accessibilityServiceRef: WeakReference<LauncherLockAccessibilityService>? = null

  @Volatile
  private var latestNotifications: List<Map<String, Any?>> = emptyList()

  @Volatile
  private var latestMedia: Map<String, Any?>? = null

  private val listeners = CopyOnWriteArraySet<LauncherBridgeListener>()

  fun addListener(listener: LauncherBridgeListener) {
    listeners.add(listener)
  }

  fun removeListener(listener: LauncherBridgeListener) {
    listeners.remove(listener)
  }

  fun setNotificationListener(service: LauncherNotificationListener) {
    notificationListenerRef = WeakReference(service)
  }

  fun clearNotificationListener(service: LauncherNotificationListener) {
    if (notificationListenerRef?.get() === service) {
      notificationListenerRef = null
    }
    updateNotifications(emptyList())
    updateMedia(null)
  }

  fun getNotificationListener(): LauncherNotificationListener? {
    return notificationListenerRef?.get()
  }

  fun setAccessibilityService(service: LauncherLockAccessibilityService) {
    accessibilityServiceRef = WeakReference(service)
  }

  fun clearAccessibilityService(service: LauncherLockAccessibilityService) {
    if (accessibilityServiceRef?.get() === service) {
      accessibilityServiceRef = null
    }
  }

  fun getAccessibilityService(): LauncherLockAccessibilityService? {
    return accessibilityServiceRef?.get()
  }

  fun updateNotifications(notifications: List<Map<String, Any?>>) {
    latestNotifications = notifications
    listeners.forEach { it.onNotificationsUpdated(notifications) }
  }

  fun getLatestNotifications(): List<Map<String, Any?>> = latestNotifications

  fun updateMedia(media: Map<String, Any?>?) {
    latestMedia = media
    listeners.forEach { it.onMediaUpdated(media) }
  }

  fun getLatestMedia(): Map<String, Any?>? = latestMedia
}
