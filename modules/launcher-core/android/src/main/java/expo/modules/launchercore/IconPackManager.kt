package expo.modules.launchercore

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ResolveInfo
import android.content.res.Resources
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.drawable.Drawable
import android.os.Build
import org.xmlpull.v1.XmlPullParser
import org.xmlpull.v1.XmlPullParserFactory
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.abs

object IconPackManager {
  private const val ICON_SIZE_PX = 96

  private data class IconPackRules(
    val appMap: Map<String, String>,
    val iconBacks: List<String>,
    val iconMasks: List<String>,
    val iconUpons: List<String>,
    val scaleFactor: Float
  ) {
    val hasCompositeRules: Boolean
      get() = iconBacks.isNotEmpty() ||
        iconMasks.isNotEmpty() ||
        iconUpons.isNotEmpty() ||
        scaleFactor != 1.0f
  }

  private val rulesCache = ConcurrentHashMap<String, IconPackRules>()
  private val fileLocks = ConcurrentHashMap<String, Any>()

  fun getInstalledIconPacks(
    context: Context,
    cacheDir: File
  ): List<Map<String, Any?>> {
    val pm = context.packageManager
    val actions = listOf("org.adw.launcher.THEMES", "com.novalauncher.THEME")
    val seenPackages = LinkedHashMap<String, ResolveInfo>()

    for (action in actions) {
      val intent = Intent(action)
      val resolved = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          pm.queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(0))
        } else {
          @Suppress("DEPRECATION")
          pm.queryIntentActivities(intent, 0)
        }
      } catch (_: Exception) {
        emptyList()
      }

      for (info in resolved) {
        val pkg = info.activityInfo?.packageName ?: continue
        if (pkg == context.packageName) continue
        if (!seenPackages.containsKey(pkg)) {
          seenPackages[pkg] = info
        }
      }
    }

    val packs = ArrayList<Map<String, Any?>>(seenPackages.size)
    for ((pkg, info) in seenPackages) {
      val label = try {
        info.loadLabel(pm)?.toString()?.trim()?.ifEmpty { pkg } ?: pkg
      } catch (_: Exception) {
        pkg
      }

      val iconUri = try {
        val drawable = info.loadIcon(pm)
        if (drawable != null) {
          renderAndCacheDrawable(
            drawable = drawable,
            destFile = File(cacheDir, "packmeta_${sha256(pkg)}.png")
          )
        } else {
          null
        }
      } catch (_: Exception) {
        null
      }

      packs.add(
        mapOf(
          "packageName" to pkg,
          "label" to label,
          "iconUri" to iconUri
        )
      )
    }

    packs.sortBy { (it["label"] as? String)?.lowercase() ?: "" }
    return packs
  }

  fun resolvePackIconUri(
    context: Context,
    packPackageName: String,
    packageName: String,
    activityName: String,
    versionTag: String,
    cacheDir: File,
    fallbackDrawableProvider: (() -> Drawable?)? = null
  ): String? {
    val rules = getOrLoadAppFilter(context, packPackageName)
    val packRes = try {
      context.packageManager.getResourcesForApplication(packPackageName)
    } catch (_: Exception) {
      return null
    }

    val componentKey = "$packageName/$activityName"
    val drawableName = rules.appMap[componentKey] ?: rules.appMap[packageName]

    if (drawableName != null) {
      val hashedName = "pack_${sha256("$packPackageName|$drawableName")}.png"
      val destFile = File(cacheDir, hashedName)
      if (destFile.exists() && destFile.length() > 0L) {
        return "file://${destFile.absolutePath}"
      }
      val drawable = loadPackDrawable(packRes, packPackageName, drawableName)
      if (drawable != null) {
        return renderAndCacheDrawable(drawable, destFile)
      }
    }

    // Unthemed app: composite with <iconback>, <iconmask>, <iconupon>, and <scale> if available
    if (!rules.hasCompositeRules || fallbackDrawableProvider == null) {
      return null
    }

    val compHash = sha256("$packPackageName|$componentKey|$versionTag|comp")
    val compFile = File(cacheDir, "packcomp_$compHash.png")
    if (compFile.exists() && compFile.length() > 0L) {
      return "file://${compFile.absolutePath}"
    }

    val rawDrawable = fallbackDrawableProvider() ?: return null
    return compositeAndCacheIcon(
      packRes = packRes,
      packPackageName = packPackageName,
      packageName = packageName,
      rules = rules,
      rawDrawable = rawDrawable,
      destFile = compFile
    )
  }

  private fun compositeAndCacheIcon(
    packRes: Resources,
    packPackageName: String,
    packageName: String,
    rules: IconPackRules,
    rawDrawable: Drawable,
    destFile: File
  ): String? {
    val lock = fileLocks.computeIfAbsent(destFile.name) { Any() }
    synchronized(lock) {
      if (destFile.exists() && destFile.length() > 0L) {
        return "file://${destFile.absolutePath}"
      }

      val rawBitmap = renderBitmap(rawDrawable, ICON_SIZE_PX) ?: return null
      val resultBitmap = Bitmap.createBitmap(ICON_SIZE_PX, ICON_SIZE_PX, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(resultBitmap)

      val seed = abs(packageName.hashCode())
      val backBitmap = pickPackBitmap(packRes, packPackageName, rules.iconBacks, seed)
      val maskBitmap = pickPackBitmap(packRes, packPackageName, rules.iconMasks, seed)
      val uponBitmap = pickPackBitmap(packRes, packPackageName, rules.iconUpons, seed)

      try {
        val layerSave = canvas.saveLayer(
          0f,
          0f,
          ICON_SIZE_PX.toFloat(),
          ICON_SIZE_PX.toFloat(),
          null
        )

        val scale = rules.scaleFactor.coerceIn(0.4f, 1.25f)
        val scaledSize = (ICON_SIZE_PX * scale).toInt().coerceAtLeast(1)
        val offset = (ICON_SIZE_PX - scaledSize) / 2
        val destRect = Rect(offset, offset, offset + scaledSize, offset + scaledSize)
        canvas.drawBitmap(rawBitmap, null, destRect, Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG))

        if (maskBitmap != null) {
          val maskPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
            xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_OUT)
          }
          canvas.drawBitmap(
            maskBitmap,
            null,
            Rect(0, 0, ICON_SIZE_PX, ICON_SIZE_PX),
            maskPaint
          )
        }

        if (backBitmap != null) {
          val backPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
            xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_OVER)
          }
          canvas.drawBitmap(
            backBitmap,
            null,
            Rect(0, 0, ICON_SIZE_PX, ICON_SIZE_PX),
            backPaint
          )
        }

        canvas.restoreToCount(layerSave)

        if (uponBitmap != null) {
          canvas.drawBitmap(
            uponBitmap,
            null,
            Rect(0, 0, ICON_SIZE_PX, ICON_SIZE_PX),
            Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
          )
        }

        return writePng(resultBitmap, destFile)
      } catch (_: Exception) {
        return null
      } finally {
        rawBitmap.recycle()
        backBitmap?.recycle()
        maskBitmap?.recycle()
        uponBitmap?.recycle()
        resultBitmap.recycle()
      }
    }
  }

  private fun pickPackBitmap(
    packRes: Resources,
    packPackageName: String,
    names: List<String>,
    seed: Int
  ): Bitmap? {
    if (names.isEmpty()) return null
    val name = names[seed % names.size]
    val drawable = loadPackDrawable(packRes, packPackageName, name) ?: return null
    return renderBitmap(drawable, ICON_SIZE_PX)
  }

  private fun loadPackDrawable(
    packRes: Resources,
    packPackageName: String,
    drawableName: String
  ): Drawable? {
    return try {
      val resId = packRes.getIdentifier(drawableName, "drawable", packPackageName)
      if (resId == 0) null else packRes.getDrawable(resId, null)
    } catch (_: Exception) {
      null
    }
  }

  private fun getOrLoadAppFilter(
    context: Context,
    packPackageName: String
  ): IconPackRules {
    rulesCache[packPackageName]?.let { return it }
    val parsed = parseAppFilter(context, packPackageName)
    rulesCache[packPackageName] = parsed
    return parsed
  }

  private fun parseAppFilter(
    context: Context,
    packPackageName: String
  ): IconPackRules {
    val appMap = HashMap<String, String>()
    val iconBacks = ArrayList<String>()
    val iconMasks = ArrayList<String>()
    val iconUpons = ArrayList<String>()
    var scaleFactor = 1.0f

    val packRes: Resources = try {
      context.packageManager.getResourcesForApplication(packPackageName)
    } catch (_: Exception) {
      return IconPackRules(appMap, iconBacks, iconMasks, iconUpons, scaleFactor)
    }

    val xmlResId = packRes.getIdentifier("appfilter", "xml", packPackageName)
    if (xmlResId != 0) {
      try {
        packRes.getXml(xmlResId).use { parser ->
          scaleFactor = collectAppFilterRules(
            parser,
            appMap,
            iconBacks,
            iconMasks,
            iconUpons,
            scaleFactor
          )
          if (appMap.isNotEmpty() || iconBacks.isNotEmpty() || iconMasks.isNotEmpty()) {
            return IconPackRules(appMap, iconBacks, iconMasks, iconUpons, scaleFactor)
          }
        }
      } catch (_: Exception) {
        // Fall through to assets/appfilter.xml
      }
    }

    try {
      packRes.assets.open("appfilter.xml").use { input ->
        val factory = XmlPullParserFactory.newInstance()
        val parser = factory.newPullParser()
        parser.setInput(input, "UTF-8")
        scaleFactor = collectAppFilterRules(
          parser,
          appMap,
          iconBacks,
          iconMasks,
          iconUpons,
          scaleFactor
        )
      }
    } catch (_: Exception) {
      // Pack does not expose appfilter.xml
    }

    return IconPackRules(appMap, iconBacks, iconMasks, iconUpons, scaleFactor)
  }

  private fun collectAppFilterRules(
    parser: XmlPullParser,
    appMap: MutableMap<String, String>,
    iconBacks: MutableList<String>,
    iconMasks: MutableList<String>,
    iconUpons: MutableList<String>,
    initialScale: Float
  ): Float {
    var scaleFactor = initialScale
    var eventType = parser.eventType
    while (eventType != XmlPullParser.END_DOCUMENT) {
      if (eventType == XmlPullParser.START_TAG) {
        when (parser.name) {
          "item" -> {
            val rawComponent = parser.getAttributeValue(null, "component")
            val drawableName = parser.getAttributeValue(null, "drawable")
            if (!rawComponent.isNullOrBlank() && !drawableName.isNullOrBlank()) {
              val normalized = normalizeComponent(rawComponent)
              if (normalized != null) {
                val trimmedDrawable = drawableName.trim()
                appMap[normalized] = trimmedDrawable
                val pkgOnly = normalized.substringBefore('/')
                if (pkgOnly.isNotEmpty() && !appMap.containsKey(pkgOnly)) {
                  appMap[pkgOnly] = trimmedDrawable
                }
              }
            }
          }
          "iconback" -> collectImageAttributes(parser, iconBacks)
          "iconmask" -> collectImageAttributes(parser, iconMasks)
          "iconupon" -> collectImageAttributes(parser, iconUpons)
          "scale" -> {
            val factor = parser.getAttributeValue(null, "factor")?.toFloatOrNull()
            if (factor != null && factor > 0f) {
              scaleFactor = factor
            }
          }
        }
      }
      eventType = parser.next()
    }
    return scaleFactor
  }

  private fun collectImageAttributes(parser: XmlPullParser, dest: MutableList<String>) {
    for (i in 0 until parser.attributeCount) {
      val value = parser.getAttributeValue(i)?.trim()
      if (!value.isNullOrEmpty() && !dest.contains(value)) {
        dest.add(value)
      }
    }
  }

  private fun normalizeComponent(raw: String): String? {
    val trimmed = raw.trim()
    val inner = if (trimmed.startsWith("ComponentInfo{") && trimmed.endsWith("}")) {
      trimmed.substring("ComponentInfo{".length, trimmed.length - 1)
    } else {
      trimmed
    }
    return inner.ifBlank { null }
  }

  private fun renderBitmap(drawable: Drawable, sizePx: Int): Bitmap? {
    return try {
      val bmp = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bmp)
      val target = drawable.mutate()
      target.setBounds(0, 0, sizePx, sizePx)
      target.draw(canvas)
      bmp
    } catch (_: Exception) {
      null
    }
  }

  private fun renderAndCacheDrawable(
    drawable: Drawable,
    destFile: File
  ): String? {
    val lock = fileLocks.computeIfAbsent(destFile.name) { Any() }
    synchronized(lock) {
      if (destFile.exists() && destFile.length() > 0L) {
        return "file://${destFile.absolutePath}"
      }
      val bitmap = renderBitmap(drawable, ICON_SIZE_PX) ?: return null
      return try {
        writePng(bitmap, destFile)
      } finally {
        bitmap.recycle()
      }
    }
  }

  private fun writePng(bitmap: Bitmap, destFile: File): String? {
    val tempFile = File(destFile.parentFile, "${destFile.name}.tmp")
    return try {
      FileOutputStream(tempFile).use { out ->
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
      }
      if (destFile.exists()) destFile.delete()
      if (!tempFile.renameTo(destFile)) {
        tempFile.copyTo(destFile, overwrite = true)
        tempFile.delete()
      }
      "file://${destFile.absolutePath}"
    } catch (_: Exception) {
      tempFile.delete()
      null
    }
  }

  private fun sha256(input: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray())
    return digest.joinToString("") { "%02x".format(it) }.take(28)
  }
}
