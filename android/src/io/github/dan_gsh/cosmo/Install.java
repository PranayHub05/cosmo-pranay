package io.github.dan_gsh.cosmo;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.util.Log;
import android.widget.Toast;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** Hands a newer version to Android, which asks whether it may be installed and takes only what is signed with the same key. */
public class Install extends BroadcastReceiver {
  static void begin(Context c, File apk) {
    new Thread(() -> {
      try {
        PackageInstaller to = c.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(c.getPackageName()); p.setSize(apk.length());
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED); // once Cosmo has installed itself, Android needn't ask again
        int id = to.createSession(p);
        try (PackageInstaller.Session s = to.openSession(id)) {
          try (InputStream in = new FileInputStream(apk); OutputStream out = s.openWrite("cosmo", 0, apk.length())) { byte[] part = new byte[1 << 16]; for (int n; (n = in.read(part)) > 0; ) out.write(part, 0, n); s.fsync(out); }
          s.commit(PendingIntent.getBroadcast(c, id, new Intent(c, Install.class), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
        }
      } catch (IOException | RuntimeException e) { Log.w(Program.TAG, "It could not be installed", e); }
    }, "install").start();
  }

  @Override public void onReceive(Context c, Intent i) {
    int how = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
    if (how == PackageInstaller.STATUS_PENDING_USER_ACTION) { Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT); if (ask != null) c.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
    else if (how != PackageInstaller.STATUS_SUCCESS && how != PackageInstaller.STATUS_FAILURE_ABORTED) { Log.w(Program.TAG, "Not installed: " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)); Toast.makeText(c, "Android could not install the new version.", Toast.LENGTH_LONG).show(); }
  }
}
