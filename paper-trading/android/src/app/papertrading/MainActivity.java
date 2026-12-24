package app.papertrading;

import android.Manifest;
import android.app.Activity;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.widget.FrameLayout;

public class MainActivity extends Activity {
    private FrameLayout frame;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        frame = new FrameLayout(this);
        setContentView(frame);
        if (Build.VERSION.SDK_INT >= 35) keepClearOfBars();
        Engine.get(this).show(this, frame);
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 1);
    }

    // From Android 15 the app is drawn behind the status bar, navigation bar and keyboard.
    private void keepClearOfBars() {
        frame.setBackgroundColor(getColor(R.color.brand));
        frame.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets w) {
                Insets i = w.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            }
        });
    }

    @Override protected void onStart() {
        super.onStart();
        Engine.get(this).show(this, frame);
        WatchService.startIfNeeded(this);
    }

    // Android 16 does this by itself and no longer calls this method.
    @Override public void onBackPressed() { moveTaskToBack(true); }

    @Override protected void onDestroy() {
        Engine.get(this).hide(this);
        super.onDestroy();
    }
}
