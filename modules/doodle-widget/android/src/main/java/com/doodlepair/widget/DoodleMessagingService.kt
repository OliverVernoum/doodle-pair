package com.doodlepair.widget

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.os.Build
import androidx.core.app.NotificationCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

// shortcut: a changed push address is only sent on the next app launch; add onNewToken if pushes go missing
class DoodleMessagingService : FirebaseMessagingService() {
  /** Already on a background thread, with time for one short request. */
  override fun onMessageReceived(message: RemoteMessage) {
    val isNew = Store(this).refresh()
    DoodleWidget.draw(this)
    if (isNew) notifyQuietly()
  }

  /** Android slows down urgent pushes that never show anything. */
  private fun notifyQuietly() {
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) {
      manager.createNotificationChannel(
        NotificationChannel("drawings", getString(R.string.doodle_widget_name), NotificationManager.IMPORTANCE_LOW)
      )
    }
    val open = packageManager.getLaunchIntentForPackage(packageName)
      ?.let { PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE) }
    manager.notify(
      1,
      NotificationCompat.Builder(this, "drawings")
        .setSmallIcon(android.R.drawable.ic_menu_edit)
        .setContentTitle(getString(R.string.doodle_new_drawing))
        .setContentIntent(open)
        .setAutoCancel(true)
        .build()
    )
  }
}
