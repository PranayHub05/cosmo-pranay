package io.github.dan_gsh.cosmo;

import android.app.Application;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import java.util.TimeZone;
import org.json.JSONException;
import org.json.JSONObject;

/** The app as a whole. The program lives here and not in the window, which Android closes when it likes. */
public class Cosmo extends Application {
  Program program;
  /** Whether somebody is looking at the window. If so, the page rings by itself. */
  boolean visible;

  static Cosmo of(Context c) { return (Cosmo) c.getApplicationContext(); }

  @Override public void onCreate() {
    super.onCreate();
    program = new Program(this); Face.channels(this);
    // A day begins at the hour it is where you are.
    registerReceiver(new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { program.send(message("zone", TimeZone.getDefault().getID())); } }, new IntentFilter(Intent.ACTION_TIMEZONE_CHANGED));
  }

  static JSONObject message(String what, Object value) { try { return new JSONObject().put(what, value); } catch (JSONException e) { throw new IllegalStateException(e); } }
}
