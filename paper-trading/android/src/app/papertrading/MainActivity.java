package app.papertrading;

import android.Manifest;
import android.app.Activity;
import android.os.Build;
import android.os.Bundle;
import android.widget.FrameLayout;

public class MainActivity extends Activity {
    private FrameLayout frame;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        frame = new FrameLayout(this);
        setContentView(frame);
        Engine.get(this).show(this, frame);
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 1);
    }

    @Override protected void onStart() {
        super.onStart();
        Engine.get(this).show(this, frame);
        WatchService.startIfNeeded(this);
    }

    @Override public void onBackPressed() { moveTaskToBack(true); }

    @Override protected void onDestroy() {
        Engine.get(this).hide(this);
        super.onDestroy();
    }
}
