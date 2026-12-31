package app.papertrading;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.MutableContextWrapper;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.AtomicFile;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipInputStream;
import org.json.JSONObject;

/** The one web view that holds the app. The screen borrows it; the watch service keeps it running without a screen. */
final class Engine {
    private static final String SOURCE = "https://query1.finance.yahoo.com/";
    private static final String OPTIONS = "https://nsearchives.nseindia.com/content/fo/BhavCopy_NSE_FO_";
    private static final String TRADERS = "https://nsearchives.nseindia.com/content/nsccl/fao_participant_oi_";
    private static final String ALERTS = "alerts";
    private static Engine engine;

    static Engine get(Context c) {
        if (engine == null) engine = new Engine(c.getApplicationContext());
        return engine;
    }

    private final Context app;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService net = Executors.newFixedThreadPool(6);
    private final AtomicFile file;
    private MutableContextWrapper context;
    private WebView web;
    private Activity screen;
    private int nextNote = 100;

    private Engine(Context app) {
        this.app = app;
        file = new AtomicFile(new File(app.getFilesDir(), "account.json"));
        NotificationManager nm = app.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(ALERTS, "Sales and alerts", NotificationManager.IMPORTANCE_HIGH));
        create();
    }

    private void create() {
        context = new MutableContextWrapper(app);
        web = new WebView(context);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebChromeClient(new Dialogs());
        web.setWebViewClient(new WebViewClient() {
            // The bridge must only ever serve the app's own page.
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                ViewGroup parent = (ViewGroup) v.getParent();
                if (parent != null) parent.removeView(v);
                v.destroy();
                create();
                if (screen != null && parent != null) show(screen, (FrameLayout) parent);
                return true;
            }
        });
        web.loadUrl("file:///android_asset/index.html");
    }

    void show(Activity activity, FrameLayout frame) {
        screen = activity;
        context.setBaseContext(activity);
        if (web.getParent() == frame) return;
        if (web.getParent() != null) ((ViewGroup) web.getParent()).removeView(web);
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
    }

    void hide(Activity activity) {
        if (screen != activity) return;
        if (web.getParent() != null) ((ViewGroup) web.getParent()).removeView(web);
        context.setBaseContext(app);
        screen = null;
    }

    /** Goes back one screen inside the app, or leaves it when already on the first. */
    void back(final Activity activity) {
        web.evaluateJavascript("!!(window.paperBack && window.paperBack())", new ValueCallback<String>() {
            @Override public void onReceiveValue(String went) { if (!"true".equals(went)) activity.moveTaskToBack(true); }
        });
    }

    void news() { web.evaluateJavascript("window.paperNews && window.paperNews()", null); }

    void tick() { web.evaluateJavascript("window.paperTick && window.paperTick()", null); }

    private String fetch(String address) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
        try {
            c.setConnectTimeout(10000);
            c.setReadTimeout(15000);
            c.setRequestProperty("User-Agent", "Mozilla/5.0");
            int code = c.getResponseCode();
            if (code != 200) return code + "|";
            InputStream in = c.getInputStream();
            if (address.startsWith(OPTIONS)) return "200|" + indexOptions(in);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            for (int n; (n = in.read(buffer)) > 0;) out.write(buffer, 0, n);
            return "200|" + out.toString("UTF-8");
        } finally {
            c.disconnect();
        }
    }

    /** Unpacks NSE's file of the day, keeping the headings and the index options: a sixth of its 6 MB. */
    private static String indexOptions(InputStream in) throws IOException {
        ZipInputStream zip = new ZipInputStream(in);
        if (zip.getNextEntry() == null) throw new IOException("NSE sent an unreadable file");
        BufferedReader lines = new BufferedReader(new InputStreamReader(zip, "UTF-8"));
        StringBuilder out = new StringBuilder(String.valueOf(lines.readLine()));
        for (String l; (l = lines.readLine()) != null;) if (l.contains(",IDO,")) out.append('\n').append(l);
        return out.toString();
    }

    /** What the page may ask of the phone. These run on a web view thread. */
    private final class Bridge {
        @JavascriptInterface public void get(final int id, final String address) {
            net.execute(new Runnable() {
                @Override public void run() {
                    String answer;
                    try {
                        answer = address.startsWith(SOURCE) || address.startsWith(OPTIONS) || address.startsWith(TRADERS) ? fetch(address) : "0|Address not allowed";
                    } catch (Exception e) {
                        answer = "0|" + (e.getMessage() == null ? e.toString() : e.getMessage());
                    }
                    final String js = "window.paperNet(" + id + "," + JSONObject.quote(answer) + ")";
                    main.post(new Runnable() { @Override public void run() { web.evaluateJavascript(js, null); } });
                }
            });
        }

        @JavascriptInterface public String load() {
            synchronized (file) {
                try {
                    return new String(file.readFully(), "UTF-8");
                } catch (java.io.FileNotFoundException e) {
                    return "";
                } catch (IOException e) {
                    throw new RuntimeException(e);
                }
            }
        }

        @JavascriptInterface public boolean save(String text) {
            synchronized (file) {
                FileOutputStream out = null;
                try {
                    out = file.startWrite();
                    out.write(text.getBytes("UTF-8"));
                    file.finishWrite(out);
                    return true;
                } catch (IOException e) {
                    if (out != null) file.failWrite(out);
                    return false;
                }
            }
        }

        @JavascriptInterface public void notify(String text) {
            PendingIntent open = PendingIntent.getActivity(app, 0, new Intent(app, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
            Notification n = new Notification.Builder(app, ALERTS).setSmallIcon(R.drawable.notify).setContentTitle("Paper Trading")
                .setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text)).setContentIntent(open).setAutoCancel(true).build();
            app.getSystemService(NotificationManager.class).notify(nextNote++, n);
        }

        /** Whether to look for the day's option figures in the evening, and the last day already held. */
        @JavascriptInterface public void news(boolean on, String day) { NewsService.want(app, on, day); }

        @JavascriptInterface public void newsDone() {
            main.post(new Runnable() { @Override public void run() { NewsService.done(); } });
        }

        /** Says whether there is an order, stop, alert or auto trade to follow with the screen off. */
        @JavascriptInterface public void watch(final boolean on, final boolean late) {
            main.post(new Runnable() {
                @Override public void run() {
                    boolean before = WatchService.wanted(app);
                    WatchService.want(app, on, late);
                    if (on && !before && screen != null) askBattery();
                }
            });
        }
    }

    // Without this exemption Android cuts the network of an idle phone, and stops would not be seen.
    private void askBattery() {
        if (app.getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(app.getPackageName())) return;
        try {
            screen.startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + app.getPackageName())));
        } catch (android.content.ActivityNotFoundException e) {
            // Some phones have no such screen; the app still works while it is open.
        }
    }

    private final class Dialogs extends WebChromeClient {
        private boolean ask(String text, final EditText input, final JsResult result) {
            if (screen == null || screen.isFinishing()) { result.cancel(); return true; }
            AlertDialog.Builder b = new AlertDialog.Builder(screen).setMessage(text);
            if (input != null) b.setView(input);
            b.setPositiveButton("OK", new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface d, int w) {
                    if (input != null) ((JsPromptResult) result).confirm(input.getText().toString()); else result.confirm();
                }
            });
            b.setNegativeButton("Cancel", new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface d, int w) { result.cancel(); }
            });
            b.setOnCancelListener(new DialogInterface.OnCancelListener() {
                @Override public void onCancel(DialogInterface d) { result.cancel(); }
            });
            b.show();
            return true;
        }
        @Override public boolean onJsConfirm(WebView v, String url, String text, JsResult r) { return ask(text, null, r); }
        @Override public boolean onJsPrompt(WebView v, String url, String text, String value, JsPromptResult r) {
            if (screen == null) { r.cancel(); return true; }
            EditText input = new EditText(screen);
            input.setText(value);
            return ask(text, input, r);
        }
    }
}
