package app.quietcalendar.server;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;
import app.quietcalendar.R;

/**
 * Keeps the phone's sync server running while the app is in the background.
 * Android shows a quiet notification for as long as it runs.
 */
public class PhoneServerService extends Service {

    public static final int PORT = 8787;
    static final String PREFS = "phone-server";
    static final String TOKEN_KEY = "token";
    private static final String CHANNEL = "phone-server";

    private static volatile HttpServer server;
    private static volatile String serverToken;
    private static volatile String lastError;

    static boolean isRunning() {
        return server != null;
    }

    static String lastError() {
        return lastError;
    }

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String token = prefs(this).getString(TOKEN_KEY, null);
        startForeground(1, notification(), foregroundType());
        if (token == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        // A new token means a fresh start with it.
        if (server != null && !token.equals(serverToken)) {
            server.stop();
            server = null;
        }
        if (server == null) {
            try {
                server = new HttpServer(PORT, new SyncStore(this), getAssets(), token);
                serverToken = token;
                lastError = null;
            } catch (Exception e) {
                Log.e("PhoneServer", "Couldn't start the server", e);
                lastError = "Couldn't open port " + PORT + ".";
                stopSelf();
                return START_NOT_STICKY;
            }
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (server != null) {
            server.stop();
            server = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private static int foregroundType() {
        return Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0;
    }

    private Notification notification() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(
                new NotificationChannel(CHANNEL, "Sync server", NotificationManager.IMPORTANCE_LOW));
        return new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle("Quiet Calendar server is on")
                .setContentText("Your other devices can sync with this phone.")
                .setOngoing(true)
                .build();
    }
}
