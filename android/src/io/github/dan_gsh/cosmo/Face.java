package io.github.dan_gsh.cosmo;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;
import org.json.JSONObject;

/**
 * The clock while the window isn't there: a notification with the time left, which also keeps Android from ending Cosmo in the middle of a block, and an
 * alarm for the moment the time is up. What it shows comes from the program (`face` in server/timer.mjs), and so does all that follows from it.
 */
public class Face extends Service {
  private static final int CLOCK = 1, RUNG = 2;
  private static final String RUNNING = "running", END = "end", QUIET = "quiet";
  private static boolean on;

  static void channels(Context c) {
    NotificationManager m = c.getSystemService(NotificationManager.class);
    NotificationChannel clock = new NotificationChannel(RUNNING, "The running clock", NotificationManager.IMPORTANCE_LOW), end = new NotificationChannel(END, "The end of a block or a break", NotificationManager.IMPORTANCE_HIGH), quiet = new NotificationChannel(QUIET, "The same, without the chime", NotificationManager.IMPORTANCE_HIGH);
    clock.setShowBadge(false); quiet.setSound(null, null); for (NotificationChannel x : new NotificationChannel[] { end, quiet }) x.enableVibration(true);
    end.setSound(Uri.parse("android.resource://" + c.getPackageName() + "/" + R.raw.bell), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
    for (NotificationChannel x : new NotificationChannel[] { clock, end, quiet }) m.createNotificationChannel(x);
  }

  /** What the clock shows has changed. Null: none runs. */
  static void show(Cosmo app, JSONObject face) {
    alarm(app, face);
    Intent self = new Intent(app, Face.class);
    if (face == null && !on) return;
    // Also to end it: Android punishes a service that is stopped before it could show itself.
    try { app.startForegroundService(self); on = face != null; } catch (IllegalStateException e) { Log.w(Program.TAG, "The clock can't be shown now: " + e.getMessage()); } // Android allows it only while the window is there, or was a moment ago
  }

  /** Somebody opened Cosmo: they know by now. */
  static void heard(Context c) { c.getSystemService(NotificationManager.class).cancel(RUNG); }

  private static void alarm(Cosmo app, JSONObject face) {
    AlarmManager alarms = app.getSystemService(AlarmManager.class);
    Intent i = new Intent(app, Hand.class).setAction("ring");
    long ends = face == null || face.isNull("ends") ? 0 : face.optLong("ends");
    if (ends > System.currentTimeMillis()) {
      boolean focus = "focus".equals(face.optString("phase"));
      i.putExtra("text", focus ? (face.optBoolean("goesOn") ? "Your block is done. The clock runs on until you stop it." : "Your block is done. Time for a break.") : "The break is over.").putExtra("chime", face.optBoolean("chime"));
      PendingIntent p = PendingIntent.getBroadcast(app, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
      if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, ends, p); else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, ends, p);
    } else alarms.cancel(PendingIntent.getBroadcast(app, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
  }

  private static PendingIntent window(Context c) { return PendingIntent.getActivity(c, 0, new Intent(c, Main.class), PendingIntent.FLAG_IMMUTABLE); }

  private static Notification.Action button(Context c, String text, String action, long id) {
    Intent i = new Intent(c, Hand.class).setAction("press-" + action).putExtra("action", action).putExtra("id", id);
    return new Notification.Action.Builder(null, text, PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build();
  }

  private Notification draw(JSONObject f) {
    Notification.Builder b = new Notification.Builder(this, RUNNING).setSmallIcon(R.drawable.small).setContentIntent(window(this)).setOngoing(true).setOnlyAlertOnce(true).setCategory(Notification.CATEGORY_STOPWATCH).setVisibility(Notification.VISIBILITY_PUBLIC).setColor(Color.rgb(47, 90, 158));
    if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
    if (f == null) return b.setContentTitle("Cosmo").build();
    boolean focus = "focus".equals(f.optString("phase")), paused = f.optBoolean("paused");
    String about = f.optString("about"), what = !focus ? "Break" : paused ? "Paused" : "Focus";
    long id = f.optLong("id"), ends = f.optLong("ends"), now = System.currentTimeMillis();
    b.setContentTitle(focus && !about.isEmpty() ? what + " · " + about : what);
    if (paused) b.setShowWhen(false).setContentText(Math.max(0, Math.round(f.optLong("left") / 60_000.0)) + " min left");
    else b.setShowWhen(true).setWhen(ends).setUsesChronometer(true).setChronometerCountDown(ends > now).setContentText(ends > now ? (focus ? "Until your break" : "Until the break is over") : focus ? "The time is up. Go on as long as you like." : "The break is over.");
    if (focus) { if (paused) b.addAction(button(this, "Go on", "resume", id)); else if (!f.optBoolean("video")) b.addAction(button(this, "Pause", "pause", id)); b.addAction(button(this, "Take the break", "finish", id)); }
    else b.addAction(button(this, "Start the next block", "start", id));
    return b.build();
  }

  @Override public int onStartCommand(Intent i, int flags, int n) {
    JSONObject f = Cosmo.of(this).program.face; Notification shown = draw(f);
    if (Build.VERSION.SDK_INT >= 34) startForeground(CLOCK, shown, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); else startForeground(CLOCK, shown);
    if (f == null) { stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(); }
    return START_NOT_STICKY; // the clock itself is in the data file, and goes on when Cosmo is opened again
  }
  @Override public IBinder onBind(Intent i) { return null; }

  /** The alarm, and the buttons of the notification. */
  public static class Hand extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
      Cosmo app = Cosmo.of(c);
      if (i.hasExtra("action")) { app.program.clock(i.getStringExtra("action"), i.getLongExtra("id", 0)); return; }
      app.program.clock(null, 0);
      if (!app.visible) app.getSystemService(NotificationManager.class).notify(RUNG, new Notification.Builder(app, i.getBooleanExtra("chime", true) ? END : QUIET).setSmallIcon(R.drawable.small).setContentTitle("Cosmo").setContentText(i.getStringExtra("text")).setContentIntent(window(app)).setAutoCancel(true).setCategory(Notification.CATEGORY_ALARM).setTimeoutAfter(30 * 60_000).build());
      // The phone may be asleep but for this: a moment for the program to write the block down.
      PendingResult more = goAsync(); new Handler(Looper.getMainLooper()).postDelayed(more::finish, 4000);
    }
  }
}
