package expo.modules.launchercore

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.os.Build
import android.view.accessibility.AccessibilityEvent

class LauncherLockAccessibilityService : AccessibilityService() {
  override fun onServiceConnected() {
    super.onServiceConnected()
    LauncherBridgeRegistry.setAccessibilityService(this)
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    // Intentionally empty: collects zero UI or user data.
  }

  override fun onInterrupt() {
    // No ongoing state to interrupt.
  }

  override fun onUnbind(intent: Intent?): Boolean {
    LauncherBridgeRegistry.clearAccessibilityService(this)
    return super.onUnbind(intent)
  }

  fun lockScreen(): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      return performGlobalAction(GLOBAL_ACTION_LOCK_SCREEN)
    }
    return false
  }
}
