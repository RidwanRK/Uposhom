package bd.uposhom.readaloud

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Locale

private const val GOOGLE_TTS = "com.google.android.tts"
private const val DEFAULT = "default"

/** Why a language cannot be read: as sent to JS (src/utils/readAloudNative.ts). */
private const val OK = "ok"
private const val MISSING_DATA = "missingData"
private const val UNSUPPORTED = "unsupported"
private const val FAILED = "failed"

/**
 * Text-to-speech that can read Bangla on phones whose default engine cannot.
 *
 * expo-speech only ever uses the phone's default engine. On Samsung phones that is Samsung's own,
 * which has no Bangla: expo-speech then falls back to the phone's language, and an English voice reads
 * Bangla text as silence. This module tries the default engine first and, when it has no voice for the
 * language, Google's text-to-speech (installed on nearly every Android phone), which has Bangla.
 *
 * All state lives on the main thread: TextToSpeech calls back there, and every function posts to it.
 */
class ReadAloudModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext)

  private val main = Handler(Looper.getMainLooper())

  /** One connection per engine, made on first use: DEFAULT is the phone's chosen engine. */
  private val engines = mutableMapOf<String, Engine>()

  /** Bumped by every speak and stop, so a speak still waiting for an engine is dropped by a stop. */
  private var generation = 0

  private inner class Engine(pkg: String?) {
    /** null while connecting, then whether the engine started. */
    var ready: Boolean? = null
      private set
    private val waiting = mutableListOf<(Boolean) -> Unit>()

    val tts: TextToSpeech = if (pkg == null) {
      TextToSpeech(context) { status -> main.post { onInit(status) } }
    } else {
      TextToSpeech(context, { status -> main.post { onInit(status) } }, pkg)
    }

    private fun onInit(status: Int) {
      if (ready != null) return
      val ok = status == TextToSpeech.SUCCESS
      ready = ok
      if (ok) tts.setOnUtteranceProgressListener(progress)
      val callbacks = waiting.toList()
      waiting.clear()
      callbacks.forEach { it(ok) }
    }

    fun whenReady(cb: (Boolean) -> Unit) {
      val r = ready
      if (r == null) waiting.add(cb) else cb(r)
    }
  }

  private val progress = object : UtteranceProgressListener() {
    override fun onStart(utteranceId: String?) = Unit

    override fun onDone(utteranceId: String?) {
      sendEvent("onDone", mapOf("id" to utteranceId))
    }

    @Deprecated("Deprecated in Java")
    override fun onError(utteranceId: String?) {
      sendEvent("onError", mapOf("id" to utteranceId, "reason" to FAILED))
    }

    override fun onError(utteranceId: String?, errorCode: Int) {
      sendEvent("onError", mapOf("id" to utteranceId, "reason" to FAILED))
    }

    override fun onStop(utteranceId: String?, interrupted: Boolean) {
      sendEvent("onStopped", mapOf("id" to utteranceId))
    }
  }

  override fun definition() = ModuleDefinition {
    Name("ReadAloud")

    Events("onDone", "onError", "onStopped")

    /** Reads `text` in `lang` ("bn", "en"); the outcome comes as onDone / onError / onStopped with `id`. */
    AsyncFunction("speak") { id: String, text: String, lang: String, rate: Double ->
      main.post {
        generation += 1
        val mine = generation
        stopAll()
        resolve(lang) { engine, status ->
          if (mine != generation) return@resolve // stopped, or something newer is being read
          if (engine == null) {
            sendEvent("onError", mapOf("id" to id, "reason" to status))
            return@resolve
          }
          engine.tts.setSpeechRate(rate.toFloat())
          val r = engine.tts.speak(text, TextToSpeech.QUEUE_FLUSH, Bundle(), id)
          if (r != TextToSpeech.SUCCESS) sendEvent("onError", mapOf("id" to id, "reason" to FAILED))
        }
      }
      Unit
    }

    AsyncFunction("stop") {
      main.post {
        generation += 1
        stopAll()
      }
      Unit
    }

    /** "ok", "missingData" (an engine knows the language but its voice is not downloaded) or "unsupported". */
    AsyncFunction("status") { lang: String, promise: Promise ->
      main.post { resolve(lang) { _, status -> promise.resolve(status) } }
      Unit
    }

    /** Opens the screen that downloads voices: Google's when it is installed. False when there is none. */
    Function("installVoiceData") {
      val starter = appContext.currentActivity
      val launch = { intent: Intent ->
        try {
          if (starter != null) starter.startActivity(intent)
          else context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
          true
        } catch (_: ActivityNotFoundException) {
          false
        } catch (_: SecurityException) {
          false
        }
      }
      launch(Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA).setPackage(GOOGLE_TTS)) ||
        launch(Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA)) ||
        launch(Intent("com.android.settings.TTS_SETTINGS"))
    }

    OnDestroy {
      main.post {
        generation += 1
        engines.values.forEach {
          try {
            it.tts.shutdown()
          } catch (_: Exception) {
            // already gone
          }
        }
        engines.clear()
      }
    }
  }

  private fun engine(key: String): Engine =
    engines.getOrPut(key) { Engine(if (key == DEFAULT) null else key) }

  private fun stopAll() {
    engines.values.forEach {
      if (it.ready == true) {
        try {
          it.tts.stop()
        } catch (_: Exception) {
          // not speaking
        }
      }
    }
  }

  /**
   * Finds an engine that can read `lang` and sets it to that language, then calls `done` with it and
   * "ok"; or with null and why not.
   */
  private fun resolve(lang: String, done: (Engine?, String) -> Unit) {
    val def = engine(DEFAULT)
    def.whenReady { defOk ->
      if (defOk && prepare(def.tts, lang)) {
        done(def, OK)
        return@whenReady
      }
      val missing = defOk && missingData(def.tts, lang)
      val defaultIsGoogle = defOk && def.tts.defaultEngine == GOOGLE_TTS
      if (defaultIsGoogle || !googleInstalled(def)) {
        done(null, if (missing) MISSING_DATA else UNSUPPORTED)
        return@whenReady
      }
      val google = engine(GOOGLE_TTS)
      google.whenReady { gOk ->
        when {
          gOk && prepare(google.tts, lang) -> done(google, OK)
          missing || (gOk && missingData(google.tts, lang)) -> done(null, MISSING_DATA)
          else -> done(null, UNSUPPORTED)
        }
      }
    }
  }

  private fun googleInstalled(def: Engine): Boolean {
    if (def.ready == true) {
      try {
        return def.tts.engines.any { it.name == GOOGLE_TTS }
      } catch (_: Exception) {
        // fall through to the package manager
      }
    }
    return try {
      context.packageManager.getPackageInfo(GOOGLE_TTS, 0)
      true
    } catch (_: Exception) {
      false
    }
  }

  private fun locales(lang: String): List<Locale> = when (lang) {
    "bn" -> listOf(Locale("bn", "BD"), Locale("bn", "IN"), Locale("bn"))
    "en" -> listOf(Locale.US, Locale.UK, Locale("en", "IN"), Locale.ENGLISH)
    else -> listOf(Locale(lang))
  }

  private fun availability(tts: TextToSpeech, locale: Locale): Int = try {
    tts.isLanguageAvailable(locale)
  } catch (_: Exception) {
    TextToSpeech.LANG_NOT_SUPPORTED
  }

  /** Sets `tts` up to read `lang`. False when it has no voice for it that works now. */
  private fun prepare(tts: TextToSpeech, lang: String): Boolean {
    for (locale in locales(lang)) {
      if (availability(tts, locale) >= TextToSpeech.LANG_AVAILABLE) {
        val r = try {
          tts.setLanguage(locale)
        } catch (_: Exception) {
          TextToSpeech.LANG_NOT_SUPPORTED
        }
        if (r >= TextToSpeech.LANG_AVAILABLE) return true
      }
    }
    // No downloaded voice data: the engine may still have a voice that works, such as Google's
    // network voices, which stream from the internet.
    val wanted = Locale(lang).language
    val voice = try {
      tts.voices
    } catch (_: Exception) {
      null
    }
      ?.filter {
        it.locale.language == wanted &&
          !it.features.orEmpty().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)
      }
      ?.minByOrNull { if (it.isNetworkConnectionRequired) 1 else 0 }
      ?: return false
    return try {
      tts.setVoice(voice) == TextToSpeech.SUCCESS
    } catch (_: Exception) {
      false
    }
  }

  private fun missingData(tts: TextToSpeech, lang: String): Boolean =
    locales(lang).any { availability(tts, it) == TextToSpeech.LANG_MISSING_DATA }
}
