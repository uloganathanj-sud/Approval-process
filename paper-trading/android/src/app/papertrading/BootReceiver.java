package app.papertrading;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Carries on watching when the market opens, the phone restarts or the app is updated. */
public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (WatchService.WAKE.equals(a)) WatchService.wake(c);
        else if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) WatchService.startIfNeeded(c);
    }
}
