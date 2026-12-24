package app.papertrading;

import android.Manifest;
import android.app.Activity;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Insets;
import android.graphics.Paint;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

public class MainActivity extends Activity {
    private FrameLayout frame;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        frame = new FrameLayout(this);
        setContentView(frame);
        if (Build.VERSION.SDK_INT >= 35) keepClearOfBars();
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, new OnBackInvokedCallback() {
                @Override public void onBackInvoked() { Engine.get(MainActivity.this).back(MainActivity.this); }
            });
        }
        Engine.get(this).show(this, frame);
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 1);
    }

    // From Android 15 the app is drawn behind the status bar, navigation bar and keyboard.
    private void keepClearOfBars() {
        // The page has one colour at the top and another for the menu at the bottom, so the edges behind the phone's bars match them.
        final int bottom = getColor(R.color.menu);
        final Paint top = new Paint();
        top.setColor(getColor(R.color.deck));
        frame.setWillNotDraw(false);
        frame.setBackground(new ColorDrawable(bottom) {
            @Override public void draw(Canvas c) { super.draw(c); c.drawRect(0, 0, c.getWidth(), frame.getPaddingTop(), top); }
        });
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        int light = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS | WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS;
        getWindow().getInsetsController().setSystemBarsAppearance(dark ? 0 : light, light);
        frame.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets w) {
                Insets i = w.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                v.invalidate();
                return WindowInsets.CONSUMED;
            }
        });
    }

    @Override protected void onStart() {
        super.onStart();
        Engine.get(this).show(this, frame);
        WatchService.startIfNeeded(this);
    }

    // Android 16 calls the listener above instead.
    @Override public void onBackPressed() { Engine.get(this).back(this); }

    @Override protected void onDestroy() {
        Engine.get(this).hide(this);
        super.onDestroy();
    }
}
