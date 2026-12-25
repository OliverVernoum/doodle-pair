package com.doodlepair.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.text.format.DateUtils
import android.view.View
import android.widget.RemoteViews
import kotlin.concurrent.thread

private const val REFRESH = "com.doodlepair.widget.REFRESH"

class DoodleWidget : AppWidgetProvider() {
  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action == REFRESH) refresh(context)
  }

  /** Runs when the widget is added and then every 30 minutes. */
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = refresh(context)

  private fun refresh(context: Context) {
    draw(context)
    val pending = goAsync()
    thread {
      try {
        Store(context).refresh()
        draw(context)
      } finally {
        pending.finish()
      }
    }
  }

  companion object {
    fun draw(context: Context) {
      val store = Store(context)
      val views = RemoteViews(context.packageName, R.layout.doodle_widget)
      // RGB_565 halves the bitmap, which keeps it under the widget memory limit on small phones
      val options = BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.RGB_565 }
      val image = if (store.state == "drawing") BitmapFactory.decodeFile(store.file.path, options) else null

      views.setImageViewBitmap(R.id.doodle_image, image)
      views.setViewVisibility(R.id.doodle_image, if (image == null) View.GONE else View.VISIBLE)
      views.setViewVisibility(R.id.doodle_text, if (image == null) View.VISIBLE else View.GONE)
      views.setTextViewText(
        R.id.doodle_text,
        context.getString(if (store.state == "unpaired") R.string.doodle_pair_to_start else R.string.doodle_no_drawing)
      )
      val sent = store.sentAt * 1000
      val style = DateUtils.FORMAT_SHOW_TIME or
        (if (DateUtils.isToday(sent)) 0 else DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_ABBREV_MONTH)
      views.setTextViewText(R.id.doodle_time, if (image == null) "" else DateUtils.formatDateTime(context, sent, style))

      context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
        views.setOnClickPendingIntent(
          R.id.doodle_root, PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE)
        )
      }
      val refresh = Intent(context, DoodleWidget::class.java).setAction(REFRESH)
      views.setOnClickPendingIntent(
        R.id.doodle_refresh, PendingIntent.getBroadcast(context, 0, refresh, PendingIntent.FLAG_IMMUTABLE)
      )
      AppWidgetManager.getInstance(context).updateAppWidget(ComponentName(context, DoodleWidget::class.java), views)
    }
  }
}
