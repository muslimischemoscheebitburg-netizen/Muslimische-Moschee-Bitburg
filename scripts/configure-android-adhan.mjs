// Runs automatically in GitHub Actions after `npx cap add android`
// - Copies all 7 Adhan MP3s + Fajr Adhan + 45 male pre-reminder voice MP3s into res/raw/
// - Creates a valid monochrome notification small icon drawable (res/drawable/ic_stat_mosque.xml)
// - Copies launcher icon from public/pwa-512x512.png
// - Adds exact alarm / notification / battery / foreground service permissions + receiver + service to AndroidManifest.xml
// - Writes AdhanPlaybackService.java (real MediaPlayer ForegroundService with USAGE_ALARM + Stop button + lock-screen wake)
// - Writes AdhanAlarmReceiver.java (direct AlarmManager broadcast -> starts AdhanPlaybackService)
// - Patches MainActivity.java with:
//   * USAGE_ALARM NotificationChannels + silent visual channel for ForegroundService
//   * Native BitburgerNative JavascriptInterface (bridgeVersion 3):
//     - Direct AlarmManager.setAlarmClock scheduling/cancelling
//     - stopAlarmSound() to kill playing ForegroundService Adhan immediately
//     - Real Android permission, battery & alarm-volume diagnostics + 1-tap Settings shortcuts
//     - REAL PDF downloads (MediaStore.Downloads, online & offline)
//     - Native MediaPlayer playback from res/raw/ (100% offline preview inside APK)
//   * Android DownloadManager fallback DownloadListener & offline WebView cache fallback
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidRes = path.join(root, 'android', 'app', 'src', 'main', 'res');
const rawDir = path.join(androidRes, 'raw');
const drawableDir = path.join(androidRes, 'drawable');
fs.mkdirSync(rawDir, { recursive: true });
fs.mkdirSync(drawableDir, { recursive: true });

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

// 1c. Create a valid monochrome white vector smallIcon for Android 8-15 notifications
const smallIconXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="M12,2c0.6,0 1,0.4 1,1v1.1c2.8,0.5 5,2.9 5,5.9v2h1c0.6,0 1,0.4 1,1v7c0,0.6 -0.4,1 -1,1h-4v-4c0,-1.7 -1.3,-3 -3,-3s-3,1.3 -3,3v4H5c-0.6,0 -1,-0.4 -1,-1v-7c0,-0.6 0.4,-1 1,-1h1v-2c0,-3 2.2,-5.4 5,-5.9V3c0,-0.6 0.4,-1 1,-1z" />
</vector>
`;
fs.writeFileSync(path.join(drawableDir, 'ic_stat_mosque.xml'), smallIconXml, 'utf8');
console.log('Created res/drawable/ic_stat_mosque.xml');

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

// 3. Patch AndroidManifest.xml with exact alarm, notification, battery, foreground service permissions & components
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
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
];
const missingTags = requiredPermissions
  .filter((perm) => !manifest.includes(perm))
  .map((perm) => `    <uses-permission android:name="${perm}" />`);
if (missingTags.length > 0) {
  manifest = manifest.replace('</manifest>', `${missingTags.join('\n')}\n</manifest>`);
  console.log(`Added ${missingTags.length} Android permissions to AndroidManifest.xml`);
}

let appComponents = '';
if (!manifest.includes('AdhanAlarmReceiver')) {
  appComponents += `        <receiver
            android:name=".AdhanAlarmReceiver"
            android:enabled="true"
            android:exported="false" />
`;
}
if (!manifest.includes('AdhanPlaybackService')) {
  appComponents += `        <service
            android:name=".AdhanPlaybackService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="mediaPlayback" />
`;
}
if (appComponents.length > 0) {
  manifest = manifest.replace('</application>', `${appComponents}    </application>`);
  console.log('Registered AdhanAlarmReceiver and AdhanPlaybackService in AndroidManifest.xml');
}
fs.writeFileSync(manifestPath, manifest, 'utf8');

// 4. Write AdhanPlaybackService.java (real MediaPlayer ForegroundService with USAGE_ALARM + Stop button)
const mainJavaDir = path.join(root, 'android', 'app', 'src', 'main', 'java', 'de', 'bitburgermoschee', 'app');
fs.mkdirSync(mainJavaDir, { recursive: true });

const serviceJavaContent = `package de.bitburgermoschee.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.database.ContentObserver;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;

public class AdhanPlaybackService extends Service {
    public static final String ACTION_START = "de.bitburgermoschee.app.ACTION_START_ADHAN";
    public static final String ACTION_STOP = "de.bitburgermoschee.app.ACTION_STOP_ADHAN";
    public static final String CHANNEL_VISUAL_ID = "adhan_alarm_visual_v2";
    public static final int DEFAULT_NOTIF_ID = 9999;
    private static final long HARDWARE_STOP_GRACE_MS = 1200L;

    private MediaPlayer mediaPlayer;
    private PowerManager.WakeLock wakeLock;
    private BroadcastReceiver screenButtonReceiver;
    private ContentObserver volumeObserver;
    private long playbackStartedAtMs = 0L;
    private int initialAlarmVol = -1;
    private int initialRingVol = -1;
    private int initialMusicVol = -1;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) {
            stopAndFinish();
            return START_NOT_STICKY;
        }

        int notifId = intent.getIntExtra(AdhanAlarmReceiver.EXTRA_ID, DEFAULT_NOTIF_ID);
        String title = intent.getStringExtra(AdhanAlarmReceiver.EXTRA_TITLE);
        String body = intent.getStringExtra(AdhanAlarmReceiver.EXTRA_BODY);
        String rawName = intent.getStringExtra(AdhanAlarmReceiver.EXTRA_RAW_NAME);
        if (title == null || title.isEmpty()) title = "Bitburger Moschee";
        if (body == null || body.isEmpty()) body = "Zeit für das Gebet.";

        if (isPhoneCallActive()) {
            AdhanAlarmReceiver.showSilentNotification(this, notifId, title, body);
            stopAndFinish();
            return START_NOT_STICKY;
        }

        ensureVisualChannel();
        Notification notification = buildAlarmNotification(notifId, title, body);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(notifId, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(notifId, notification);
            }
        } catch (Exception e) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(notifId, notification);
        }

        playbackStartedAtMs = System.currentTimeMillis();
        registerHardwareStopListeners();
        acquireWakeLock();
        vibrateBriefly();
        startAlarmAudio(rawName);

        return START_NOT_STICKY;
    }

    private void ensureVisualChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (nm.getNotificationChannel(CHANNEL_VISUAL_ID) != null) return;

        NotificationChannel ch = new NotificationChannel(
                CHANNEL_VISUAL_ID,
                "Gebets-Alarm (Adhan & Stimme)",
                NotificationManager.IMPORTANCE_HIGH
        );
        ch.setDescription("Aktiver Gebets-Alarm mit direkter Lautsprecher-Wiedergabe und Stopp-Taste");
        ch.setSound(null, null); // Audio plays directly via MediaPlayer (USAGE_ALARM) for full-length reliability
        ch.enableVibration(true);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ch);
    }

    private Notification buildAlarmNotification(int notifId, String title, String body) {
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(this, notifId, openIntent, piFlags);

        Intent stopIntent = new Intent(this, AdhanPlaybackService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPendingIntent = PendingIntent.getService(this, notifId + 10000, stopIntent, piFlags);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_VISUAL_ID)
                : new Notification.Builder(this);

        builder.setSmallIcon(R.drawable.ic_stat_mosque)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setOngoing(false)
                .setAutoCancel(true)
                .setContentIntent(contentIntent)
                .setDeleteIntent(stopPendingIntent)
                .addAction(new Notification.Action.Builder(0, "Stopp / Aus", stopPendingIntent).build());

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            builder.setColor(0xFF0D5C46)
                    .setCategory(Notification.CATEGORY_ALARM)
                    .setVisibility(Notification.VISIBILITY_PUBLIC);
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            builder.setPriority(Notification.PRIORITY_MAX);
        }

        return builder.build();
    }

    private void acquireWakeLock() {
        releaseWakeLock();
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "BitburgerMoschee:AdhanPlayWake");
                wakeLock.acquire(5 * 60 * 1000L);
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {
        }
        wakeLock = null;
    }

    private void vibrateBriefly() {
        try {
            Vibrator vib = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (vib == null || !vib.hasVibrator()) return;
            long[] pattern = {0, 400, 200, 400};
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .build();
                vib.vibrate(VibrationEffect.createWaveform(pattern, -1), attrs);
            } else {
                vib.vibrate(pattern, -1);
            }
        } catch (Exception ignored) {
        }
    }

    private void startAlarmAudio(String rawName) {
        stopPlayerOnly();
        String cleanRaw = (rawName != null && rawName.matches("^[a-z0-9_]+$")) ? rawName : "adhan";
        int resId = getResources().getIdentifier(cleanRaw, "raw", getPackageName());
        if (resId == 0) {
            resId = getResources().getIdentifier("adhan", "raw", getPackageName());
        }
        if (resId == 0) {
            stopAndFinish();
            return;
        }

        try {
            Uri uri = Uri.parse("android.resource://" + getPackageName() + "/" + resId);
            MediaPlayer mp = new MediaPlayer();
            mp.setAudioAttributes(
                    new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                            .build()
            );
            mp.setDataSource(this, uri);
            mp.setLooping(false);
            mp.setOnCompletionListener(player -> stopAndFinish());
            mp.setOnErrorListener((player, what, extra) -> {
                stopAndFinish();
                return true;
            });
            mp.prepare();
            mp.start();
            mediaPlayer = mp;
        } catch (Exception e) {
            stopAndFinish();
        }
    }

    private void stopPlayerOnly() {
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) mediaPlayer.stop();
            } catch (Exception ignored) {
            }
            try {
                mediaPlayer.release();
            } catch (Exception ignored) {
            }
            mediaPlayer = null;
        }
    }

    private boolean isPhoneCallActive() {
        try {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return false;
            int mode = am.getMode();
            return mode == AudioManager.MODE_IN_CALL
                    || mode == AudioManager.MODE_IN_COMMUNICATION
                    || mode == AudioManager.MODE_RINGTONE;
        } catch (Exception e) {
            return false;
        }
    }

    private void registerHardwareStopListeners() {
        unregisterHardwareStopListeners();

        // 1. Power button (screen off OR screen on) stops Adhan instantly without unlocking
        try {
            screenButtonReceiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    if (intent == null) return;
                    String action = intent.getAction();
                    if (Intent.ACTION_SCREEN_OFF.equals(action) || Intent.ACTION_SCREEN_ON.equals(action)) {
                        if (System.currentTimeMillis() - playbackStartedAtMs >= HARDWARE_STOP_GRACE_MS) {
                            stopAndFinish();
                        }
                    }
                }
            };
            IntentFilter filter = new IntentFilter();
            filter.addAction(Intent.ACTION_SCREEN_OFF);
            filter.addAction(Intent.ACTION_SCREEN_ON);
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(screenButtonReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(screenButtonReceiver, filter);
            }
        } catch (Exception ignored) {
            screenButtonReceiver = null;
        }

        // 2. Volume Up / Volume Down side buttons stop Adhan instantly (even with screen off)
        try {
            final AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                initialAlarmVol = am.getStreamVolume(AudioManager.STREAM_ALARM);
                initialRingVol = am.getStreamVolume(AudioManager.STREAM_RING);
                initialMusicVol = am.getStreamVolume(AudioManager.STREAM_MUSIC);
                volumeObserver = new ContentObserver(new Handler(Looper.getMainLooper())) {
                    @Override
                    public void onChange(boolean selfChange) {
                        if (System.currentTimeMillis() - playbackStartedAtMs < HARDWARE_STOP_GRACE_MS) {
                            return;
                        }
                        try {
                            int curAlarm = am.getStreamVolume(AudioManager.STREAM_ALARM);
                            int curRing = am.getStreamVolume(AudioManager.STREAM_RING);
                            int curMusic = am.getStreamVolume(AudioManager.STREAM_MUSIC);
                            if (curAlarm != initialAlarmVol || curRing != initialRingVol || curMusic != initialMusicVol) {
                                stopAndFinish();
                            }
                        } catch (Exception ignored) {
                        }
                    }
                };
                getContentResolver().registerContentObserver(Settings.System.CONTENT_URI, true, volumeObserver);
            }
        } catch (Exception ignored) {
            volumeObserver = null;
        }
    }

    private void unregisterHardwareStopListeners() {
        if (screenButtonReceiver != null) {
            try {
                unregisterReceiver(screenButtonReceiver);
            } catch (Exception ignored) {
            }
            screenButtonReceiver = null;
        }
        if (volumeObserver != null) {
            try {
                getContentResolver().unregisterContentObserver(volumeObserver);
            } catch (Exception ignored) {
            }
            volumeObserver = null;
        }
    }

    private void stopAndFinish() {
        unregisterHardwareStopListeners();
        stopPlayerOnly();
        releaseWakeLock();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Exception ignored) {
        }
        stopSelf();
    }

    @Override
    public void onDestroy() {
        unregisterHardwareStopListeners();
        stopPlayerOnly();
        releaseWakeLock();
        super.onDestroy();
    }
}
`;
fs.writeFileSync(path.join(mainJavaDir, 'AdhanPlaybackService.java'), serviceJavaContent, 'utf8');
console.log('Created AdhanPlaybackService.java (full-length USAGE_ALARM MediaPlayer ForegroundService)');

// 5. Write AdhanAlarmReceiver.java (direct native BroadcastReceiver -> launches AdhanPlaybackService)
const receiverJavaContent = `package de.bitburgermoschee.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;

public class AdhanAlarmReceiver extends BroadcastReceiver {
    public static final String EXTRA_ID = "bm_alarm_id";
    public static final String EXTRA_TITLE = "bm_alarm_title";
    public static final String EXTRA_BODY = "bm_alarm_body";
    public static final String EXTRA_CHANNEL_ID = "bm_alarm_channel_id";
    public static final String EXTRA_RAW_NAME = "bm_alarm_raw_name";

    @Override
    public void onReceive(Context context, Intent intent) {
        PowerManager.WakeLock wakeLock = null;
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "BitburgerMoschee:AdhanWake");
                wakeLock.acquire(10000L);
            }
        } catch (Exception ignored) {
        }

        try {
            int notifId = intent.getIntExtra(EXTRA_ID, 9999);
            String title = intent.getStringExtra(EXTRA_TITLE);
            String body = intent.getStringExtra(EXTRA_BODY);
            String channelId = intent.getStringExtra(EXTRA_CHANNEL_ID);
            String rawName = intent.getStringExtra(EXTRA_RAW_NAME);

            if (title == null || title.isEmpty()) title = "Bitburger Moschee";
            if (body == null || body.isEmpty()) body = "Zeit für das Gebet.";

            boolean isSilent = "adhan_silent".equals(channelId) || (rawName != null && rawName.isEmpty());
            if (isSilent) {
                showSilentNotification(context, notifId, title, body);
            } else {
                triggerAlarmService(context, notifId, title, body, rawName);
            }
        } finally {
            try {
                if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
            } catch (Exception ignored) {
            }
        }
    }

    public static void triggerAlarmService(
            Context context,
            int notifId,
            String title,
            String body,
            String rawName
    ) {
        Intent serviceIntent = new Intent(context, AdhanPlaybackService.class);
        serviceIntent.setAction(AdhanPlaybackService.ACTION_START);
        serviceIntent.putExtra(EXTRA_ID, notifId);
        serviceIntent.putExtra(EXTRA_TITLE, title);
        serviceIntent.putExtra(EXTRA_BODY, body);
        serviceIntent.putExtra(EXTRA_RAW_NAME, (rawName != null && !rawName.isEmpty()) ? rawName : "adhan");

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent);
            } else {
                context.startService(serviceIntent);
            }
        } catch (Exception e) {
            // Fallback: still show visible notification if OS blocked foreground service start
            showSilentNotification(context, notifId, title, body);
        }
    }

    public static void stopAlarmService(Context context) {
        try {
            Intent stopIntent = new Intent(context, AdhanPlaybackService.class);
            stopIntent.setAction(AdhanPlaybackService.ACTION_STOP);
            context.startService(stopIntent);
        } catch (Exception ignored) {
            try {
                context.stopService(new Intent(context, AdhanPlaybackService.class));
            } catch (Exception ignored2) {
            }
        }
    }

    public static void showSilentNotification(
            Context context,
            int notifId,
            String title,
            String body
    ) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        String channelId = "adhan_silent";
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (nm.getNotificationChannel(channelId) == null) {
                NotificationChannel ch = new NotificationChannel(
                        channelId,
                        "Stille Gebets-Erinnerung",
                        NotificationManager.IMPORTANCE_DEFAULT
                );
                ch.setSound(null, null);
                ch.enableVibration(false);
                nm.createNotificationChannel(ch);
            }
        }

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = PendingIntent.getActivity(context, notifId, openIntent, piFlags);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, channelId)
                : new Notification.Builder(context);

        builder.setSmallIcon(R.drawable.ic_stat_mosque)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(contentIntent);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            builder.setColor(0xFF0D5C46)
                    .setCategory(Notification.CATEGORY_REMINDER)
                    .setVisibility(Notification.VISIBILITY_PUBLIC);
        }

        nm.notify(notifId, builder.build());
    }
}
`;
fs.writeFileSync(path.join(mainJavaDir, 'AdhanAlarmReceiver.java'), receiverJavaContent, 'utf8');
console.log('Created AdhanAlarmReceiver.java (launches AdhanPlaybackService for loud USAGE_ALARM Adhan)');

// 6. Patch MainActivity.java with Adhan channels, AlarmManager bridge, alarm-volume diagnostics, PDF bridge, and offline MediaPlayer
const mainJavaPath = path.join(mainJavaDir, 'MainActivity.java');
const mainJavaContent = `package de.bitburgermoschee.app;

import android.app.AlarmManager;
import android.app.DownloadManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationChannelGroup;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int BRIDGE_VERSION = 3;
    private static final int REQ_POST_NOTIFICATIONS = 1001;
    private static final String APP_URL = "https://moschee-bitburg.pages.dev";
    private static final String OFFLINE_URL = "file:///android_asset/public/offline-android.html";
    private MediaPlayer activePlayer;
    private boolean showingOfflinePage = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createAdhanChannels();
        configureNativeBridgeAndDownloads();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (showingOfflinePage && isNetworkAvailable() && this.bridge != null && this.bridge.getWebView() != null) {
            showingOfflinePage = false;
            this.bridge.getWebView().loadUrl(APP_URL);
        }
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

    private boolean areAppNotificationsEnabled() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                return nm.areNotificationsEnabled();
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean isExactAlarmAllowed() {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
            AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            return am != null && am.canScheduleExactAlarms();
        } catch (Exception e) {
            return false;
        }
    }

    private boolean isBatteryOptimizationIgnored() {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
        } catch (Exception e) {
            return true;
        }
    }

    private int[] getAlarmVolumeInfo() {
        try {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return new int[]{-1, -1};
            return new int[]{
                    am.getStreamVolume(AudioManager.STREAM_ALARM),
                    am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
            };
        } catch (Exception e) {
            return new int[]{-1, -1};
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

        final Bridge customBridge = this.bridge;
        webView.post(() -> customBridge.getWebView().setWebViewClient(new BridgeWebViewClient(customBridge) {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (url != null && url.startsWith(APP_URL)) {
                    showingOfflinePage = false;
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && request != null && request.isForMainFrame()) {
                    String failingUrl = request.getUrl() != null ? request.getUrl().toString() : "";
                    if (!failingUrl.startsWith("file://")) {
                        showingOfflinePage = true;
                        view.loadUrl(OFFLINE_URL);
                        return;
                    }
                }
                super.onReceivedError(view, request, error);
            }

            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                if (failingUrl != null && !failingUrl.startsWith("file://")) {
                    showingOfflinePage = true;
                    view.loadUrl(OFFLINE_URL);
                    return;
                }
                super.onReceivedError(view, errorCode, description, failingUrl);
            }
        }));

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

    private void cancelAlarmById(int id) {
        try {
            AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent intent = new Intent(MainActivity.this, AdhanAlarmReceiver.class);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pi = PendingIntent.getBroadcast(MainActivity.this, id, intent, flags);
            am.cancel(pi);
            pi.cancel();
        } catch (Exception ignored) {
        }
    }

    private class BitburgerNativeBridge {
        private final WebView webView;

        BitburgerNativeBridge(WebView webView) {
            this.webView = webView;
        }

        @JavascriptInterface
        public int getBridgeVersion() {
            return BRIDGE_VERSION;
        }

        @JavascriptInterface
        public String getDiagnosticsJson() {
            try {
                int[] vol = getAlarmVolumeInfo();
                JSONObject obj = new JSONObject();
                obj.put("bridgeVersion", BRIDGE_VERSION);
                obj.put("sdkInt", Build.VERSION.SDK_INT);
                obj.put("notificationsEnabled", areAppNotificationsEnabled());
                obj.put("exactAlarmAllowed", isExactAlarmAllowed());
                obj.put("batteryUnrestricted", isBatteryOptimizationIgnored());
                obj.put("alarmVolume", vol[0]);
                obj.put("alarmMaxVolume", vol[1]);
                return obj.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public boolean requestNotificationPermission() {
            try {
                if (Build.VERSION.SDK_INT >= 33) {
                    runOnUiThread(() -> {
                        try {
                            MainActivity.this.requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_POST_NOTIFICATIONS);
                        } catch (Exception ignored) {
                        }
                    });
                }
                return areAppNotificationsEnabled();
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean openNotificationSettings() {
            try {
                Intent intent = new Intent();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    intent.setAction(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    intent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                } else {
                    intent.setAction(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                }
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean openExactAlarmSettings() {
            try {
                Intent intent;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                } else {
                    intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                }
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
                return true;
            } catch (Exception e) {
                return openNotificationSettings();
            }
        }

        @JavascriptInterface
        public boolean openBatterySettings() {
            try {
                Intent intent;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                } else {
                    intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                }
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
                return true;
            } catch (Exception e) {
                try {
                    Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(fallback);
                    return true;
                } catch (Exception ignored) {
                    return false;
                }
            }
        }

        @JavascriptInterface
        public boolean openSoundSettings() {
            try {
                Intent intent = new Intent(Settings.ACTION_SOUND_SETTINGS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean scheduleAlarm(int id, double triggerAtMillisDouble, String title, String body, String channelId, String rawName) {
            try {
                long triggerAtMillis = (long) triggerAtMillisDouble;
                if (triggerAtMillis <= System.currentTimeMillis() + 1000L) return false;

                AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
                if (am == null) return false;

                Intent intent = new Intent(MainActivity.this, AdhanAlarmReceiver.class);
                intent.putExtra(AdhanAlarmReceiver.EXTRA_ID, id);
                intent.putExtra(AdhanAlarmReceiver.EXTRA_TITLE, title != null ? title : "Bitburger Moschee");
                intent.putExtra(AdhanAlarmReceiver.EXTRA_BODY, body != null ? body : "Zeit für das Gebet.");
                intent.putExtra(AdhanAlarmReceiver.EXTRA_CHANNEL_ID, channelId != null ? channelId : "adhan_standard");
                intent.putExtra(AdhanAlarmReceiver.EXTRA_RAW_NAME, rawName != null ? rawName : "adhan");

                int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    flags |= PendingIntent.FLAG_IMMUTABLE;
                }
                PendingIntent pi = PendingIntent.getBroadcast(MainActivity.this, id, intent, flags);

                boolean scheduledExact = false;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && isExactAlarmAllowed()) {
                    try {
                        Intent showIntent = new Intent(MainActivity.this, MainActivity.class);
                        PendingIntent showPi = PendingIntent.getActivity(MainActivity.this, id, showIntent, flags);
                        AlarmManager.AlarmClockInfo info = new AlarmManager.AlarmClockInfo(triggerAtMillis, showPi);
                        am.setAlarmClock(info, pi);
                        scheduledExact = true;
                    } catch (SecurityException ignored) {
                        scheduledExact = false;
                    }
                }

                if (!scheduledExact) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && isExactAlarmAllowed()) {
                        try {
                            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
                            scheduledExact = true;
                        } catch (SecurityException ignored) {
                            scheduledExact = false;
                        }
                    }
                }

                if (!scheduledExact) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
                    } else {
                        am.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
                    }
                }
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void cancelAlarm(int id) {
            cancelAlarmById(id);
        }

        @JavascriptInterface
        public void cancelAlarmRange(int startId, int endId) {
            for (int id = startId; id <= endId; id++) {
                cancelAlarmById(id);
            }
        }

        @JavascriptInterface
        public void stopAlarmSound() {
            stopRawPlayer();
            AdhanAlarmReceiver.stopAlarmService(MainActivity.this);
        }

        @JavascriptInterface
        public boolean showTestNotificationNow(String title, String body, String channelId, String rawName) {
            try {
                boolean isSilent = "adhan_silent".equals(channelId) || (rawName != null && rawName.isEmpty());
                if (isSilent) {
                    AdhanAlarmReceiver.showSilentNotification(
                            MainActivity.this,
                            9998,
                            title != null ? title : "Test · Bitburger Moschee",
                            body != null ? body : "Sofort-Test funktioniert."
                    );
                } else {
                    AdhanAlarmReceiver.triggerAlarmService(
                            MainActivity.this,
                            9998,
                            title != null ? title : "Test · Bitburger Moschee",
                            body != null ? body : "Sofort-Test funktioniert.",
                            rawName != null ? rawName : "adhan"
                    );
                }
                return true;
            } catch (Exception e) {
                return false;
            }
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

        // Visual-only high-importance channel used by AdhanPlaybackService (audio plays via MediaPlayer USAGE_ALARM)
        NotificationChannel visualAlarm = new NotificationChannel(
                AdhanPlaybackService.CHANNEL_VISUAL_ID,
                "Gebets-Alarm (Adhan & Stimme)",
                NotificationManager.IMPORTANCE_HIGH
        );
        visualAlarm.setDescription("Aktiver Gebets-Alarm mit direkter Lautsprecher-Wiedergabe und Stopp-Taste");
        visualAlarm.setSound(null, null);
        visualAlarm.enableVibration(true);
        visualAlarm.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(visualAlarm);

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
fs.writeFileSync(mainJavaPath, mainJavaContent, 'utf8');
console.log('Patched MainActivity.java (bridgeVersion 3) with AdhanPlaybackService, alarm-volume diagnostics, and full audio controls');
