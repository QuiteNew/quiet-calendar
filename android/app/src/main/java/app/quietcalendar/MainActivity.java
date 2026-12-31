package app.quietcalendar;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import app.quietcalendar.server.PhoneServerPlugin;
import com.getcapacitor.BridgeActivity;
import java.util.Arrays;
import java.util.List;

public class MainActivity extends BridgeActivity {

    private static final int LOCAL_NETWORK_REQUEST = 1;
    /** Where LocalNotifications says which button was pressed. */
    private static final String PRESSED = "LocalNotificationUserAction";
    /** The ones that need no page to be seen; see src/notifications/nativeScheduler.ts. */
    private static final List<String> BUTTONS = Arrays.asList("note", "snooze");

    /** Whether the app is out of sight, so a press doesn't put away one in use. */
    private boolean away = true;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Shows the launch screen from the theme, then switches to the app's.
        SplashScreen.installSplashScreen(this);
        // Opened from the recent apps or built anew, Android gives the intent
        // the app was first started with once more. What was pressed for that one
        // must not be done again.
        boolean again =
                savedInstanceState != null
                        || (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY)
                                != 0;
        if (again) setIntent(new Intent(Intent.ACTION_MAIN));
        registerPlugin(PhoneServerPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // The WebView is white until the page draws, a flash in dark mode.
        // See-through, it shows the window's light or dark colour instead.
        getBridge().getWebView().setBackgroundColor(Color.TRANSPARENT);
        // From Android 17 (API 37), connections to the local network hang
        // unless the user allows them. A sync server at home needs this.
        if (Build.VERSION.SDK_INT >= 37
                && checkSelfPermission(Manifest.permission.ACCESS_LOCAL_NETWORK)
                        != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(
                    new String[] {Manifest.permission.ACCESS_LOCAL_NETWORK},
                    LOCAL_NETWORK_REQUEST);
        }
    }

    /**
     * Also called for the intent the app is started with. The buttons on a
     * notification can only start the app. The page does what they say, and the
     * app goes back to where it was, behind whatever was being done.
     */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String pressed = intent.getStringExtra(PRESSED);
        if (away && pressed != null && BUTTONS.contains(pressed)) moveTaskToBack(true);
    }

    @Override
    public void onResume() {
        super.onResume();
        away = false;
        TimeZoneReceiver.done(this);
    }

    @Override
    public void onStop() {
        super.onStop();
        away = true;
    }
}
