package app.papertrading;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;

/** About once an hour, looks whether NSE has published the day's option figures. Does nothing when they are already in. */
public class NewsService extends JobService {
    private static final int JOB = 1;
    private static NewsService running;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private JobParameters job;
    private int tries;

    private static SharedPreferences kept(Context c) { return c.getSharedPreferences("news", MODE_PRIVATE); }

    /** Remembers the last day held, and starts or ends the hourly look. */
    static void want(Context c, boolean on, String day) {
        if (!day.equals(kept(c).getString("day", ""))) kept(c).edit().putString("day", day).apply();
        JobScheduler jobs = c.getSystemService(JobScheduler.class);
        if (!on) jobs.cancel(JOB);
        else if (jobs.getPendingJob(JOB) == null) {
            jobs.schedule(new JobInfo.Builder(JOB, new ComponentName(c, NewsService.class))
                .setPeriodic(3600000).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
        }
    }

    /** The last weekday whose file should be out: NSE publishes from about 7:20 pm. The same as newestDay in pcr.js. */
    private static String newest() {
        TimeZone india = TimeZone.getTimeZone("Asia/Kolkata");
        Calendar c = Calendar.getInstance(india);
        c.add(Calendar.MINUTE, -(19 * 60 + 20));
        while (c.get(Calendar.DAY_OF_WEEK) == Calendar.SATURDAY || c.get(Calendar.DAY_OF_WEEK) == Calendar.SUNDAY) c.add(Calendar.DATE, -1);
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(india);
        return f.format(c.getTime());
    }

    // The page may still be loading, so it is asked again until it answers.
    private final Runnable ask = new Runnable() {
        @Override public void run() {
            if (tries++ > 45) { done(); return; }
            Engine.get(NewsService.this).news();
            handler.postDelayed(this, 2000);
        }
    };

    static void done() {
        if (running == null) return;
        running.handler.removeCallbacks(running.ask);
        running.jobFinished(running.job, false);
        running = null;
    }

    @Override public boolean onStartJob(JobParameters p) {
        if (kept(this).getString("day", "").compareTo(newest()) >= 0) return false;
        running = this;
        job = p;
        tries = 0;
        handler.post(ask);
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) {
        handler.removeCallbacks(ask);
        running = null;
        return true;
    }
}
