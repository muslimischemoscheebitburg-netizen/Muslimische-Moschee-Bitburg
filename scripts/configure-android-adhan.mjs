// Runs automatically in GitHub Actions after `npx cap add android`
// - Copies Saad Al-Ghamdi (adhan.mp3) & Fajr Adhan (adhan_fajr.mp3) into res/raw/
// - Copies launcher icon from public/pwa-512x512.png
// - Adds exact alarm / notification permissions to AndroidManifest.xml
// - Creates high-importance NotificationChannels with USAGE_ALARM audio in MainActivity.java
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

// 1b. Bundle all 45 trilingual spoken pre-reminder voice clips (DE / EN / AR, 5 prayers x 5/10/15 min)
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
];
const missingTags = requiredPermissions
  .filter((perm) => !manifest.includes(perm))
  .map((perm) => `    <uses-permission android:name="${perm}" />`);
if (missingTags.length > 0) {
  manifest = manifest.replace('</manifest>', `${missingTags.join('\n')}\n</manifest>`);
  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log(`Added ${missingTags.length} Android permissions to AndroidManifest.xml`);
}

// 4. Patch MainActivity.java to register native Adhan NotificationChannels (Android 8+)
const mainJavaDir = path.join(root, 'android', 'app', 'src', 'main', 'java', 'de', 'bitburgermoschee', 'app');
const mainJavaPath = path.join(mainJavaDir, 'MainActivity.java');
const mainJavaContent = `package de.bitburgermoschee.app;

import android.app.NotificationChannel;
import android.app.NotificationChannelGroup;
import android.app.NotificationManager;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createAdhanChannels();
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
console.log('Patched MainActivity.java with all Adhan & spoken pre-reminder NotificationChannels');

