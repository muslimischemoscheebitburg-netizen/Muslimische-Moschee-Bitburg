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

// 1. Bundle authentic Adhan MP3s as Android raw notification sounds
const audioMap = [
  ['public/audio/adhan.mp3', 'adhan.mp3'],
  ['public/audio/adhan-fajr.mp3', 'adhan_fajr.mp3'],
];
for (const [srcRel, destName] of audioMap) {
  const src = path.join(root, srcRel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing audio asset: ${srcRel}`);
  }
  fs.copyFileSync(src, path.join(rawDir, destName));
  console.log(`Copied ${srcRel} -> res/raw/${destName}`);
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

    private void createAdhanChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;

        AudioAttributes alarmAudio = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();

        // Standard Adhan (Saad Al-Ghamdi)
        NotificationChannel standard = new NotificationChannel(
                "adhan_standard",
                "Adhan (Saad Al-Ghamdi)",
                NotificationManager.IMPORTANCE_HIGH
        );
        standard.setDescription("Gebetsruf zur genauen Gebetszeit");
        standard.enableVibration(true);
        standard.setSound(
                Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.adhan),
                alarmAudio
        );
        nm.createNotificationChannel(standard);

        // Fajr Adhan (Mishary Rashid al-Afasy)
        NotificationChannel fajr = new NotificationChannel(
                "adhan_fajr",
                "Fajr Adhan",
                NotificationManager.IMPORTANCE_HIGH
        );
        fajr.setDescription("Fajr-Gebetsruf am Morgen");
        fajr.enableVibration(true);
        fajr.setSound(
                Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.adhan_fajr),
                alarmAudio
        );
        nm.createNotificationChannel(fajr);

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
console.log('Patched MainActivity.java with native Adhan NotificationChannels');
