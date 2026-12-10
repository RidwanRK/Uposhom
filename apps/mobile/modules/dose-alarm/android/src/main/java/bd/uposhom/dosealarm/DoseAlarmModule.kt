package bd.uposhom.dosealarm

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The few things an alarm needs that Notifee cannot do: a channel that plays the phone's alarm sound
 * on the alarm volume, showing the app over the lock screen only while an alarm is on screen, and the
 * Android 14 full-screen permission.
 */
class DoseAlarmModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext)

  private val notificationManager: NotificationManager
    get() = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  override fun definition() = ModuleDefinition {
    Name("DoseAlarm")

    // A channel's sound cannot be changed once it exists; calling again only renames it.
    Function("createAlarmChannel") { id: String, name: String ->
      val channel = NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH)
      val sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
        ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
      val attributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ALARM)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
      channel.setSound(sound, attributes)
      channel.enableVibration(true)
      channel.vibrationPattern = longArrayOf(0, 800, 600, 800, 600)
      notificationManager.createNotificationChannel(channel)
    }

    Function("setShowOverLockScreen") { show: Boolean ->
      val activity = appContext.currentActivity
      activity?.runOnUiThread { LockScreen.set(activity, show) }
      Unit
    }

    Function("canUseFullScreenIntent") {
      Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE ||
        notificationManager.canUseFullScreenIntent()
    }

    Function("openFullScreenIntentSettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        val intent = Intent(
          Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
          Uri.parse("package:${context.packageName}"),
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
      }
    }
  }
}
