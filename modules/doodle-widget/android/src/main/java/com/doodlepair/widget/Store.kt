package com.doodlepair.widget

import android.content.Context
import android.util.Base64
import android.util.Log
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject

/** The settings the app shares with the widget, and the last drawing the widget fetched. */
class Store(context: Context) {
  private val prefs = context.getSharedPreferences("doodle_widget", Context.MODE_PRIVATE)
  val file = File(context.filesDir, "latest.png")
  val state: String get() = prefs.getString("state", null) ?: "unpaired"
  val sentAt: Long get() = prefs.getLong("sentAt", 0)

  fun connect(url: String, apiKey: String, widgetKey: String) {
    prefs.edit().putString("url", url).putString("apiKey", apiKey).putString("widgetKey", widgetKey).commit()
  }

  /** Asks the server for the latest drawing. On any failure the last one stays. Returns true if it is new. */
  fun refresh(): Boolean = synchronized(lock) {
    val url = prefs.getString("url", null) ?: return false
    try {
      val body = JSONObject().put("widget_key", prefs.getString("widgetKey", null))
      val have = prefs.getLong("version", -1)
      if (file.exists()) body.put("have", have)

      val http = URL("$url/rest/v1/rpc/latest_drawing").openConnection() as HttpURLConnection
      http.connectTimeout = 4000 // a broadcast gets about 10 seconds in total
      http.readTimeout = 4000
      http.doOutput = true
      http.setRequestProperty("apikey", prefs.getString("apiKey", null))
      http.setRequestProperty("Content-Type", "application/json")
      http.outputStream.use { it.write(body.toString().toByteArray()) }
      val reply = JSONObject(http.inputStream.bufferedReader().use { it.readText() })

      val state = reply.getString("state")
      if (reply.has("png")) {
        val fresh = File(file.path + ".new") // swap in one step, so the widget never reads half a file
        fresh.writeBytes(Base64.decode(reply.getString("png"), Base64.DEFAULT))
        check(fresh.renameTo(file))
      } else if (state != "drawing") {
        file.delete()
      }
      val version = reply.optLong("version", -1)
      prefs.edit().putString("state", state).putLong("version", version).putLong("sentAt", reply.optLong("sent_at")).commit()
      state == "drawing" && version != have
    } catch (error: Exception) {
      Log.w("DoodleWidget", "refresh failed", error)
      false
    }
  }

  private companion object { val lock = Any() }
}
