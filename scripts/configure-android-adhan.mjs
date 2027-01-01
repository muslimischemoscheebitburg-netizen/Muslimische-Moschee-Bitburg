// Runs automatically in GitHub Actions after `npx cap add android`
// - Copies all 7 Adhan MP3s + Fajr Adhan + 45 male pre-reminder voice MP3s into res/raw/
// - Copies launcher icon from public/pwa-512x512.png
// - Adds exact alarm / notification permissions to AndroidManifest.xml
// - Patches MainActivity.java with:
//   * USAGE_ALARM NotificationChannels for all Adhans & spoken reminders
//   * Native BitburgerNative JavascriptInterface for REAL PDF downloads (MediaStore.Downloads, online & offline)
//   * Native MediaPlayer playback from res/raw/ (100% offline Adhan & spoken reminder preview inside APK)
//   * Android DownloadManager fallback DownloadListener & offline WebView cache fallback
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidRes = path.join(root, 'android', 'app', 'src', 'main', 'res');
const rawDir = path.join(androidRes, 'raw');
fs.mkdirSync(rawDir, { recursive: true });

// 1. Bundle all authentic Adhan MP3s as Android raw notification sounds
//    (resource names must be lowercase [a-z0-9_])
const audioMap = [
  ['public/audio/adhan.mp3', 'adhan.mp3'],
  ['public/audio/adhan-fajr.mp3', 'adhan_fajr.mp3'],
  ['public/audio/adhan_makkah.mp3', 'adhan_makkah.mp3'],
  ['public/audio/adhan_madinah.mp3', 'adhan_madinah.mp3'],
  ['public/audio/adhan_alaqsa.mp3', 'adhan_alaqsa.mp3'],
  ['public/audio/adhan_damascus.mp3', 'adhan_damascus.mp3'],
  ['public/audio/adhan_egypt.mp3', 'adhan_egypt.mp3'],
  ['public/audio/adhan_turkey.mp3', 'adhan_turkey.mp3'],
];
for (const [srcRel, destName] of audioMap) {
  const src = path.join(root, srcRel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing audio asset: ${srcRel}`);
  }
  fs.copyFileSync(src, path.join(rawDir, destName));
  console.log(`Copied ${srcRel} -> res/raw/${destName}`);
}

// 1b. Bundle all 45 trilingual male spoken pre-reminder voice clips (DE / EN / AR, 5 prayers x 5/10/15 min)
const preSrcDir = path.join(root, 'public', 'audio', 'pre');
if (fs.existsSync(preSrcDir)) {
  const preFiles = fs.readdirSync(preSrcDir).filter((f) => /^pre_(de|en|ar)_(fajr|dhuhr|asr|maghrib|isha)_(5|10|15)\.mp3$/.test(f));
  for (const file of preFiles) {
    fs.copyFileSync(path.join(preSrcDir, file), path.join(rawDir, file));
  }
  console.log(`Copied ${preFiles.length} spoken pre-reminder voice MP3s -> res/raw/`);
}

// 2. Replace default Android launcher icon PNGs with our mosque icon
const iconSrc = path.join(root, 'public', 'pwa-512x512.png');
if (fs.existsSync(iconSrc)) {
  const densities = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];
  for (const d of densities) {
    const dir = path.join(androidRes, d);
    fs.mkdirSync(dir, { recursive: true });
    for (const file of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      fs.copyFileSync(iconSrc, path.join(dir, file));
    }
  }
  console.log('Updated Android launcher icons from public/pwa-512x512.png');
}

// 3. Patch AndroidManifest.xml with exact alarm & notification permissions
const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');
const requiredPermissions = [
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.USE_EXACT_ALARM',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.VIBRATE',
  'android.permission.WAKE_LOCK',
  'android.permission.ACCESS_NETWORK_STATE',
];
const missingTags = requiredPermissions
  .filter((perm) => !manifest.includes(perm))
  .map((perm) => `    <uses-permission android:name="${perm}" />`);
if (missingTags.length > 0) {
  manifest = manifest.replace('</manifest>', `${missingTags.join('\n')}\n</manifest>`);
  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log(`Added ${missingTags.length} Android permissions to AndroidManifest.xml`);
}

// 4. Patch MainActivity.java with Adhan channels, native PDF download bridge, and offline raw audio player
const mainJavaDir = path.join(root, 'android', 'app', 'src', 'main', 'java', 'de', 'bitburgermoschee', 'app');
const mainJavaPath = path.join(mainJavaDir, 'MainActivity.java');
const mainJavaContent = `package de.bitburgermoschee.app;

import android.app.DownloadManager;
import android.app.NotificationChannel;
import android.app.NotificationChannelGroup;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class MainActivity extends BridgeActivity {
    private MediaPlayer activePlayer;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createAdhanChannels();
        configureNativeBridgeAndDownloads();
    }

    @Override
    public void onDestroy() {
        stopRawPlayer();
        super.onDestroy();
    }

    private boolean isNetworkAvailable() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return false;
            Network net = cm.getActiveNetwork();
            if (net == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(net);
            return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception e) {
            return false;
        }
    }

    private void configureNativeBridgeAndDownloads() {
        if (this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;

        WebSettings settings = webView.getSettings();
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setCacheMode(isNetworkAvailable() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);

        webView.addJavascriptInterface(new BitburgerNativeBridge(webView), "BitburgerNative");

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
                try {
                    if (url == null || (!url.startsWith("http://") && !url.startsWith("https://"))) {
                        return;
                    }
                    String fileName = URLUtil.guessFileName(url, contentDisposition, mimeType);
                    DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                    if (mimeType != null && !mimeType.isEmpty()) {
                        req.setMimeType(mimeType);
                    }
                    req.addRequestHeader("User-Agent", userAgent);
                    req.setTitle(fileName);
                    req.setDescription("Bitburger Moschee Download");
                    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
                    DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                    if (dm != null) {
                        dm.enqueue(req);
                        runOnUiThread(() -> Toast.makeText(MainActivity.this, "Download gestartet: " + fileName, Toast.LENGTH_SHORT).show());
                    }
                } catch (Exception e) {
                    runOnUiThread(() -> Toast.makeText(MainActivity.this, "Download fehlgeschlagen", Toast.LENGTH_SHORT).show());
                }
            }
        });
    }

    private String sanitizeFileName(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "Bitburger_Moschee.pdf";
        String name = raw.replaceAll("[\\\\\\\\/:*?\\\"<>|]+", "_").trim();
        while (name.contains("..")) name = name.replace("..", ".");
        return name.isEmpty() ? "Bitburger_Moschee.pdf" : name;
    }

    private boolean writeBytesToDownloads(byte[] data, String mimeType, String fileName) {
        String safeName = sanitizeFileName(fileName);
        String safeMime = (mimeType == null || mimeType.trim().isEmpty()) ? "application/pdf" : mimeType.trim();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                Uri itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (itemUri == null) return false;

                try (OutputStream out = resolver.openOutputStream(itemUri)) {
                    if (out == null) return false;
                    out.write(data);
                    out.flush();
                }

                ContentValues done = new ContentValues();
                done.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(itemUri, done, null, null);
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists()) dir.mkdirs();
                File outFile = new File(dir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(data);
                    fos.flush();
                }
            }
            runOnUiThread(() -> Toast.makeText(MainActivity.this, "Gespeichert in Downloads: " + safeName, Toast.LENGTH_LONG).show());
            return true;
        } catch (Exception e) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, "Speichern fehlgeschlagen: " + safeName, Toast.LENGTH_SHORT).show());
            return false;
        }
    }

    private void stopRawPlayer() {
        if (activePlayer != null) {
            try {
                if (activePlayer.isPlaying()) activePlayer.stop();
            } catch (Exception ignored) {
            }
            try {
                activePlayer.release();
            } catch (Exception ignored) {
            }
            activePlayer = null;
        }
    }

    private class BitburgerNativeBridge {
        private final WebView webView;

        BitburgerNativeBridge(WebView webView) {
            this.webView = webView;
        }

        @JavascriptInterface
        public boolean saveBase64ToDownloads(String base64Data, String mimeType, String fileName) {
            try {
                if (base64Data == null || base64Data.isEmpty()) return false;
                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                return writeBytesToDownloads(bytes, mimeType, fileName);
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean saveBundledAssetToDownloads(String assetPath, String fileName) {
            try {
                if (assetPath == null || assetPath.contains("..")) return false;
                String cleanPath = assetPath.startsWith("/") ? assetPath.substring(1) : assetPath;
                String fullPath = "public/" + cleanPath;
                try (InputStream in = getAssets().open(fullPath);
                     ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[8192];
                    int len;
                    while ((len = in.read(buffer)) != -1) {
                        bos.write(buffer, 0, len);
                    }
                    String mime = cleanPath.toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream";
                    return writeBytesToDownloads(bos.toByteArray(), mime, fileName);
                }
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean playRawAudio(String rawName) {
            if (rawName == null || !rawName.matches("^[a-z0-9_]+$")) return false;
            int resId = getResources().getIdentifier(rawName, "raw", getPackageName());
            if (resId == 0) return false;
            runOnUiThread(() -> {
                try {
                    stopRawPlayer();
                    Uri uri = Uri.parse("android.resource://" + getPackageName() + "/" + resId);
                    MediaPlayer mp = new MediaPlayer();
                    mp.setAudioAttributes(
                            new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_MEDIA)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                    .build()
                    );
                    mp.setDataSource(MainActivity.this, uri);
                    mp.setOnCompletionListener(player -> {
                        stopRawPlayer();
                        webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('bm-native-audio-ended'));", null);
                    });
                    mp.setOnErrorListener((player, what, extra) -> {
                        stopRawPlayer();
                        webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('bm-native-audio-ended'));", null);
                        return true;
                    });
                    mp.prepare();
                    mp.start();
                    activePlayer = mp;
                } catch (Exception e) {
                    stopRawPlayer();
                    webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('bm-native-audio-ended'));", null);
                }
            });
            return true;
        }

        @JavascriptInterface
        public void stopRawAudio() {
            runOnUiThread(MainActivity.this::stopRawPlayer);
        }

        @JavascriptInterface
        public boolean isOffline() {
            return !isNetworkAvailable();
        }
    }

    private void createSoundChannel(
            NotificationManager nm,
            String id,
            String name,
            String description,
            int rawResId,
            AudioAttributes alarmAudio
    ) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel ch = new NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription(description);
        ch.enableVibration(true);
        ch.setSound(Uri.parse("android.resource://" + getPackageName() + "/" + rawResId), alarmAudio);
        nm.createNotificationChannel(ch);
    }

    private void createPreReminderVoiceChannels(NotificationManager nm, AudioAttributes alarmAudio) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        String groupId = "pre_reminders_voice";
        nm.createNotificationChannelGroup(new NotificationChannelGroup(groupId, "Vorab-Sprachansagen (DE/EN/AR)"));
        String[] langs = {"de", "en", "ar"};
        String[] prayers = {"fajr", "dhuhr", "asr", "maghrib", "isha"};
        int[] mins = {5, 10, 15};
        for (String lang : langs) {
            for (String prayer : prayers) {
                for (int m : mins) {
                    String key = "pre_" + lang + "_" + prayer + "_" + m;
                    int rawResId = getResources().getIdentifier(key, "raw", getPackageName());
                    if (rawResId == 0) continue;
                    String label = prayer.substring(0, 1).toUpperCase() + prayer.substring(1) + " · " + m + " min (" + lang.toUpperCase() + ")";
                    NotificationChannel ch = new NotificationChannel(key, label, NotificationManager.IMPORTANCE_HIGH);
                    ch.setGroup(groupId);
                    ch.setDescription("Gesprochene Vorab-Erinnerung");
                    ch.enableVibration(true);
                    ch.setSound(Uri.parse("android.resource://" + getPackageName() + "/" + rawResId), alarmAudio);
                    nm.createNotificationChannel(ch);
                }
            }
        }
    }

    private void createAdhanChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;

        AudioAttributes alarmAudio = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();

        createSoundChannel(nm, "adhan_standard", "Adhan (Saad Al-Ghamdi)", "Gebetsruf zur genauen Gebetszeit", R.raw.adhan, alarmAudio);
        createSoundChannel(nm, "adhan_fajr", "Fajr Adhan (Al-Afasy)", "Fajr-Gebetsruf am Morgen", R.raw.adhan_fajr, alarmAudio);
        createSoundChannel(nm, "adhan_makkah", "Adhan (Mekka)", "Masjid al-Haram, Mekka", R.raw.adhan_makkah, alarmAudio);
        createSoundChannel(nm, "adhan_madinah", "Adhan (Medina)", "Masjid an-Nabawi, Medina", R.raw.adhan_madinah, alarmAudio);
        createSoundChannel(nm, "adhan_alaqsa", "Adhan (Al-Aqsa)", "Al-Aqsa-Moschee, Jerusalem", R.raw.adhan_alaqsa, alarmAudio);
        createSoundChannel(nm, "adhan_damascus", "Adhan (Omayyaden-Moschee)", "Damaskus, Syrien (Al-Minshawi)", R.raw.adhan_damascus, alarmAudio);
        createSoundChannel(nm, "adhan_egypt", "Adhan (Ägypten)", "Klassischer Stil, Kairo", R.raw.adhan_egypt, alarmAudio);
        createSoundChannel(nm, "adhan_turkey", "Adhan (Türkei)", "Osmanischer Stil, Istanbul", R.raw.adhan_turkey, alarmAudio);

        createPreReminderVoiceChannels(nm, alarmAudio);

        // Pre-reminder chime
        NotificationChannel pre = new NotificationChannel(
                "adhan_pre",
                "Gebets-Vorab-Erinnerung",
                NotificationManager.IMPORTANCE_HIGH
        );
        pre.setDescription("Erinnerung 5–15 Minuten vor dem Gebet");
        pre.enableVibration(true);
        nm.createNotificationChannel(pre);

        // Silent text notification
        NotificationChannel silent = new NotificationChannel(
                "adhan_silent",
                "Stille Gebets-Erinnerung",
                NotificationManager.IMPORTANCE_DEFAULT
        );
        silent.setSound(null, null);
        silent.enableVibration(false);
        nm.createNotificationChannel(silent);
    }
}
`;
fs.mkdirSync(mainJavaDir, { recursive: true });
fs.writeFileSync(mainJavaPath, mainJavaContent, 'utf8');
console.log('Patched MainActivity.java with Adhan channels, offline MediaPlayer, and native MediaStore PDF download bridge');
