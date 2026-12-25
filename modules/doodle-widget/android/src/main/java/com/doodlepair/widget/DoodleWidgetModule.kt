package com.doodlepair.widget

import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.concurrent.thread

class DoodleWidgetModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("DoodleWidget")

    Function("connect") { url: String, apiKey: String, widgetKey: String ->
      Store(context).connect(url, apiKey, widgetKey)
    }

    Function("refresh") {
      val context = context
      thread {
        Store(context).refresh()
        DoodleWidget.draw(context)
      }
      Unit
    }

    /** Null when the app was built without google-services.json. */
    AsyncFunction("pushToken") { promise: Promise ->
      if (FirebaseApp.getApps(context).isEmpty()) {
        promise.resolve(null)
      } else {
        FirebaseMessaging.getInstance().token.addOnCompleteListener {
          promise.resolve(if (it.isSuccessful) it.result else null)
        }
      }
    }
  }
}
