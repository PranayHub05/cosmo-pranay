package io.github.dan_gsh.cosmo;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.provider.OpenableColumns;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** The window: it shows what the program serves, to this phone only, as a browser would. */
public class Main extends Activity {
  private static final int IMPORT = 1, PICK = 2, SAVE = 3;
  /** The page is drawn by Android System WebView, which updates like an app. Older than this it doesn't know the colours. */
  private static final int WEBVIEW = 123;
  private static final String PAGE = "https://github.com/dan-gsh/cosmo/releases/latest";
  private Program program;
  private FrameLayout root;
  private WebView page;
  private ProgressBar wait;
  private View full;
  private WebChromeClient.CustomViewCallback fullOver;
  private ValueCallback<Uri[]> chosen;
  /** What the program asked for and still waits for: files to read, or a place for one. */
  private static JSONObject asked;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    program = Cosmo.of(this).program;
    root = new FrameLayout(this); page = new WebView(this); wait = new ProgressBar(this);
    root.addView(page, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    root.addView(wait, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
    // Beside the bars of the phone, the camera and the keyboard, and never below them.
    root.setOnApplyWindowInsetsListener((v, all) -> {
      Insets i = full != null ? Insets.NONE : all.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
      v.setPadding(i.left, i.top, i.right, i.bottom); return WindowInsets.CONSUMED;
    });
    setContentView(root); getWindow().setDecorFitsSystemWindows(false); getWindow().setStatusBarColor(Color.TRANSPARENT); getWindow().setNavigationBarColor(Color.TRANSPARENT);
    SharedPreferences look = getPreferences(MODE_PRIVATE); paint(look.getInt("paper", Color.WHITE), look.getBoolean("dark", false));
    setUp();
    if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::back);
    program.tell(this::heard);
    int age = age(); if (age > 0 && age < WEBVIEW) { old(); return; }
    if (program.trouble != null) heard(program.trouble); else if (program.url != null) open(); else program.run(null);
    awake();
  }
  @Override protected void onStart() { super.onStart(); Cosmo.of(this).visible = true; Face.heard(this); }
  @Override protected void onStop() { Cosmo.of(this).visible = false; super.onStop(); }
  @Override protected void onDestroy() { program.tell(null); root.removeAllViews(); page.destroy(); super.onDestroy(); }

  private void setUp() {
    WebView.setWebContentsDebuggingEnabled(getResources().getBoolean(R.bool.trial));
    WebSettings s = page.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false); s.setSupportMultipleWindows(true);
    s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setUserAgentString(s.getUserAgentString() + " CosmoPhone");
    page.setBackgroundColor(Color.TRANSPARENT);
    page.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        if (!r.isForMainFrame() || own(r.getUrl())) return false;
        outside(r.getUrl()); return true;
      }
      @Override public void onPageFinished(WebView v, String url) { wait.setVisibility(View.GONE); }
      /** Android ended the page to have its memory back. Nothing is lost with it. */
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
    });
    page.setWebChromeClient(new WebChromeClient() {
      /** Every new window is a link. Its address only comes when it opens, so a hidden one takes it. */
      @Override public boolean onCreateWindow(WebView v, boolean dialog, boolean tapped, Message result) {
        if (!tapped) return false;
        WebView link = new WebView(Main.this);
        link.setWebViewClient(new WebViewClient() { @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { if (own(r.getUrl())) page.loadUrl(r.getUrl().toString()); else outside(r.getUrl()); w.post(w::destroy); return true; } });
        ((WebView.WebViewTransport) result.obj).setWebView(link); result.sendToTarget(); return true;
      }
      @Override public void onShowCustomView(View v, CustomViewCallback over) { full = v; fullOver = over; page.setVisibility(View.INVISIBLE); root.addView(v, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)); bars(false); }
      @Override public void onHideCustomView() { if (full == null) return; root.removeView(full); full = null; page.setVisibility(View.VISIBLE); bars(true); }
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams what) {
        if (chosen != null) chosen.onReceiveValue(null);
        chosen = done; if (!ask(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*"), IMPORT)) { chosen = null; return false; } // Android has no name for the kind of file a copy is
        return true;
      }
    });
  }

  private boolean ask(Intent i, int what) { try { startActivityForResult(i.addCategory(Intent.CATEGORY_OPENABLE), what); return true; } catch (ActivityNotFoundException e) { return false; } }

  private void bars(boolean on) {
    WindowInsetsController c = getWindow().getInsetsController();
    c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); if (on) c.show(WindowInsets.Type.systemBars()); else c.hide(WindowInsets.Type.systemBars());
    root.requestApplyInsets();
  }
  /** Around the page it looks like the page. */
  private void paint(int paper, boolean dark) {
    root.setBackgroundColor(paper); int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
    getWindow().getInsetsController().setSystemBarsAppearance(dark ? 0 : light, light);
  }

  private boolean own(Uri u) { return program.url != null && program.url.equals(u.getScheme() + "://" + u.getAuthority() + "/"); }
  private void outside(Uri u) {
    if (!Arrays.asList("https", "http", "mailto", "obsidian", "notion", "onenote").contains(u.getScheme())) return;
    try { startActivity(new Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (ActivityNotFoundException e) { /* nothing on this phone opens it */ }
  }

  private void open() { String url = program.url; CookieManager.getInstance().setCookie(url, "cosmo=" + program.key + "; path=/; HttpOnly; SameSite=Strict", ok -> { if (!url.equals(page.getUrl()) && !String.valueOf(page.getUrl()).startsWith(url)) page.loadUrl(url); }); }

  private void heard(JSONObject m) {
    if (isDestroyed()) return;
    if (m.has("ready")) open();
    else if (m.has("missing")) missing(m);
    else if (m.has("failed")) failed(m.optString("failed"));
    else if (m.has("link")) outside(Uri.parse(m.optString("link")));
    else if (m.has("clock")) { awake(); if (Build.VERSION.SDK_INT >= 33 && program.face != null && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED && !getPreferences(MODE_PRIVATE).getBoolean("asked", false)) { getPreferences(MODE_PRIVATE).edit().putBoolean("asked", true).apply(); requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 0); } }
    else if (m.has("paper")) { JSONObject p = m.optJSONObject("paper"); int c = Color.parseColor(p.optString("colour", "#ffffff")); boolean d = p.optBoolean("dark"); getPreferences(MODE_PRIVATE).edit().putInt("paper", c).putBoolean("dark", d).apply(); paint(c, d); }
    else if (m.has("install")) Install.begin(this, new File(m.optString("install")));
    else if (m.has("pick")) { asked = m; if (!ask(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true), PICK)) program.answer(m, null); }
    else if (m.has("save")) { asked = m; String name = m.optJSONObject("save").optString("name"); if (!ask(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(name.endsWith(".png") ? "image/png" : "application/json").putExtra(Intent.EXTRA_TITLE, name), SAVE)) program.answer(m, false); }
  }

  /** The screen stays on during a block, if you have it so. */
  private void awake() { int on = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON; if (program.face != null && program.face.optBoolean("awake")) getWindow().addFlags(on); else getWindow().clearFlags(on); }

  private void missing(JSONObject m) {
    JSONObject copy = m.optJSONObject("lost");
    new AlertDialog.Builder(this).setCancelable(false).setTitle("Your study data is missing").setMessage(m.optString("missing") + "\n\nThe newest copy is from " + copy.optString("day") + ". Cosmo can go on from that copy.")
      .setPositiveButton("Go on from the copy", (d, w) -> again("copy")).setNegativeButton("Begin with nothing", (d, w) -> again("new")).setNeutralButton("Close", (d, w) -> finish()).show();
  }
  /** The program is still there, and only waits to hear how to begin. */
  private void again(String without) { program.trouble = null; try { program.restart(without); } catch (org.json.JSONException e) { throw new IllegalStateException(e); } }

  private void failed(String why) {
    wait.setVisibility(View.GONE);
    new AlertDialog.Builder(this).setCancelable(false).setTitle("Cosmo can’t go on").setMessage(why + "\n\nYour data is as it was. “Copy the details” lets you send what went wrong.")
      .setPositiveButton("Try again", (d, w) -> { wait.setVisibility(View.VISIBLE); program.run(null); })
      .setNegativeButton("Copy the details", (d, w) -> { getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Cosmo", program.details())); failed(why); })
      .setNeutralButton("Newest version", (d, w) -> { outside(Uri.parse(PAGE)); failed(why); }).show();
  }

  private static int age() { try { return Integer.parseInt(WebView.getCurrentWebViewPackage().versionName.split("\\.")[0]); } catch (RuntimeException e) { return 0; } }
  private void old() {
    wait.setVisibility(View.GONE);
    new AlertDialog.Builder(this).setCancelable(false).setTitle("Android System WebView is too old").setMessage("Cosmo needs a newer one to show its pages. Update it in the Play Store, then open Cosmo again.")
      .setPositiveButton("Update it", (d, w) -> { outside(Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.webview")); finish(); }).setNegativeButton("Close", (d, w) -> finish()).show();
  }

  @Override public void onBackPressed() { back(); }
  /** First out of a dialog, then back a page, and from Today out of Cosmo. */
  private void back() {
    if (full != null) { fullOver.onCustomViewHidden(); return; }
    page.evaluateJavascript("window.cosmoBack ? cosmoBack() : 'back'", how -> { if ("\"out\"".equals(how) || ("\"back\"".equals(how) && !page.canGoBack())) moveTaskToBack(true); else if ("\"back\"".equals(how)) page.goBack(); });
  }

  @Override protected void onActivityResult(int what, int how, Intent data) {
    boolean ok = how == RESULT_OK && data != null;
    if (what == IMPORT) { if (chosen != null) chosen.onReceiveValue(ok && data.getData() != null ? new Uri[] { data.getData() } : null); chosen = null; return; }
    JSONObject m = asked; asked = null;
    if (m == null) return;
    if (!ok) { program.answer(m, what == SAVE ? false : null); return; }
    new Thread(() -> { try { if (what == SAVE) put(new File(m.optJSONObject("save").optString("path")), data.getData()); program.answer(m, what == SAVE ? (Object) true : take(data)); } catch (IOException | RuntimeException e) { Log.w(Program.TAG, "A file could not be moved", e); program.answer(m, what == SAVE ? false : null); } }, "files").start();
  }

  private void put(File from, Uri to) throws IOException { try (InputStream in = new FileInputStream(from); OutputStream out = getContentResolver().openOutputStream(to, "wt")) { copy(in, out); } }
  /** The program reads files, not what Android calls documents: they are copied beside it first. */
  private JSONArray take(Intent data) throws IOException {
    List<Uri> all = new ArrayList<>();
    if (data.getClipData() != null) for (int i = 0; i < data.getClipData().getItemCount(); i++) all.add(data.getClipData().getItemAt(i).getUri()); else all.add(data.getData());
    File dir = new File(getCacheDir(), "picked"); Program.delete(dir); dir.mkdirs();
    JSONArray out = new JSONArray();
    for (int i = 0; i < all.size(); i++) { File f = new File(dir, i + "-" + nameOf(all.get(i)).replaceAll("[^\\w.-]", "_")); try (InputStream in = getContentResolver().openInputStream(all.get(i)); OutputStream to = new FileOutputStream(f)) { copy(in, to); } out.put(f.getPath()); }
    return out;
  }
  private String nameOf(Uri u) { try (Cursor c = getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) { return c != null && c.moveToFirst() && c.getString(0) != null ? c.getString(0) : "file"; } }
  private static void copy(InputStream in, OutputStream out) throws IOException { byte[] part = new byte[1 << 16]; for (int n; (n = in.read(part)) > 0; ) out.write(part, 0, n); }
}
