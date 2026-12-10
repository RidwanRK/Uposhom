package bd.uposhom.dosealarm

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import java.lang.ref.WeakReference

/** Same value as ALARM_MARKER in src/notifications/reminders.ts. */
private const val ALARM_MARKER = "dose-alarm"

internal object LockScreen {
  fun set(activity: Activity, show: Boolean) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      activity.setShowWhenLocked(show)
      activity.setTurnScreenOn(show)
    } else {
      @Suppress("DEPRECATION")
      val flags = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
        WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      if (show) activity.window.addFlags(flags) else activity.window.clearFlags(flags)
    }
  }
}

/**
 * When an alarm's full-screen intent starts the app on a locked phone, the window has to be allowed
 * over the lock screen before JavaScript has loaded. The alarm screen turns it off again.
 */
class DoseAlarmPackage : Package {
  override fun createReactActivityLifecycleListeners(
    activityContext: Context,
  ): List<ReactActivityLifecycleListener> = listOf(
    object : ReactActivityLifecycleListener {
      private var current = WeakReference<Activity>(null)

      override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
        current = WeakReference(activity)
        show(activity, activity.intent)
      }

      override fun onNewIntent(intent: Intent): Boolean {
        current.get()?.let { show(it, intent) }
        return false
      }

      private fun show(activity: Activity, intent: Intent?) {
        // Notifee puts the full-screen action's mainComponent on the launch intent.
        if (intent?.getStringExtra("mainComponent") == ALARM_MARKER) LockScreen.set(activity, true)
      }
    },
  )
}
