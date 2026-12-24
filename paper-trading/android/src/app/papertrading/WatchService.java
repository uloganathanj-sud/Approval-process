package app.papertrading;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import java.util.Calendar;
import java.util.TimeZone;

/** Runs the app's check every 20 seconds in market hours, and sleeps until the next opening otherwise. */
public class WatchService extends Service {
    private static final String CHANNEL = "watch";
    private static final long EVERY = 20000;
    static final String WAKE = "app.papertrading.WAKE";
    private static WatchService running;

    static boolean wanted(Context c) { return c.getSharedPreferences("watch", MODE_PRIVATE).getBoolean("on", false); }

    /** Whether a commodity is being followed; those trade into the night. */
    private static boolean late(Context c) { return c.getSharedPreferences("watch", MODE_PRIVATE).getBoolean("late", false); }

    static void want(Context c, boolean on, boolean late) {
        boolean longer = late && !late(c);
        if (on != wanted(c) || late != late(c)) c.getSharedPreferences("watch", MODE_PRIVATE).edit().putBoolean("on", on).putBoolean("late", late).apply();
        if (on && longer && running != null) running.handler.post(running.loop);
        if (on) startIfNeeded(c); else if (running != null) c.stopService(new Intent(c, WatchService.class));
    }

    static void startIfNeeded(Context c) {
        if (running != null || !wanted(c)) return;
        try {
            c.startForegroundService(new Intent(c, WatchService.class));
        } catch (IllegalStateException e) {
            // Android refuses this while the app is in the background; the next time it is opened starts it.
        }
    }

    /** The market is opening: carry on in the running service, or start it. */
    static void wake(Context c) {
        if (running != null) running.loop.run(); else startIfNeeded(c);
    }

    private final Handler handler = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock awake;
    private final Runnable loop = new Runnable() {
        @Override public void run() {
            handler.removeCallbacks(this);
            if (untilOpen() == 0) {
                // Renewed each time, so it lapses by itself if the loop ever stops.
                awake.acquire(3 * EVERY);
                Engine.get(WatchService.this).tick();
                handler.postDelayed(this, EVERY);
            } else {
                PendingIntent wake = PendingIntent.getBroadcast(WatchService.this, 0, new Intent(WatchService.this, BootReceiver.class).setAction(WAKE), PendingIntent.FLAG_IMMUTABLE);
                getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + untilOpen(), wake);
            }
        }
    };

    /** Milliseconds until the market next opens; 0 while it is open (09:15 to 15:32 IST, or 09:00 to 23:32 for commodities). */
    private long untilOpen() {
        boolean late = late(this);
        Calendar now = Calendar.getInstance(TimeZone.getTimeZone("Asia/Kolkata"));
        int minute = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
        if (weekday(now) && minute >= (late ? 540 : 555) && minute < (late ? 1412 : 932)) return 0;
        Calendar next = (Calendar) now.clone();
        next.set(Calendar.HOUR_OF_DAY, 9);
        next.set(Calendar.MINUTE, late ? 0 : 15);
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        while (!next.after(now) || !weekday(next)) next.add(Calendar.DATE, 1);
        return next.getTimeInMillis() - now.getTimeInMillis();
    }

    private static boolean weekday(Calendar c) {
        int d = c.get(Calendar.DAY_OF_WEEK);
        return d != Calendar.SATURDAY && d != Calendar.SUNDAY;
    }

    @Override public void onCreate() {
        super.onCreate();
        running = this;
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "papertrading:watch");
        awake.setReferenceCounted(false);
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL, "பின்னணியில் கவனிப்பு", NotificationManager.IMPORTANCE_LOW));
        foreground();
    }

    // Android closes an app whose service does not show its notice promptly, so this is done at both entry points.
    private void foreground() {
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        startForeground(1, new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.notify).setContentTitle("Paper Trading")
            .setContentText("மார்க்கெட் நேரத்தில் விலைகளைக் கவனிக்கிறது").setContentIntent(open).setOngoing(true).build());
    }

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        foreground();
        if (!wanted(this)) { stopSelf(); return START_NOT_STICKY; }
        Engine.get(this);
        handler.post(loop);
        return START_STICKY;
    }

    @Override public void onDestroy() {
        running = null;
        handler.removeCallbacks(loop);
        if (awake.isHeld()) awake.release();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
