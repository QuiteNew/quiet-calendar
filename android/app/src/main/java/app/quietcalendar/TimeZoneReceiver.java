package app.quietcalendar;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/**
 * Hears from Android that the phone's time zone changed. The reminders handed
 * to Android ring at fixed moments, so ones that are to keep their time on the
 * clock have to be scheduled again, which the app does when it is opened. This
 * asks for that. Android tells the zone itself; no location is involved.
 */
public class TimeZoneReceiver extends BroadcastReceiver {

    private static final String CHANNEL = "time-zone";
    private static final int NOTIFICATION = 2;
    /** Where the app's settings are copied to; see src/nativeCopy.ts. */
    private static final String SETTINGS = "CapacitorStorage";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_TIMEZONE_CHANGED.equals(intent.getAction())) return;
        SharedPreferences settings = context.getSharedPreferences(SETTINGS, Context.MODE_PRIVATE);
        // The app was never opened, or times are to move with the zone.
        if (!settings.contains("quiet-calendar:home-zone")) return;
        if ("move".equals(settings.getString("quiet-calendar:time-zone", "keep"))) return;

        Intent open = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (open == null) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(
                new NotificationChannel(
                        CHANNEL, "Time zone changes", NotificationManager.IMPORTANCE_DEFAULT));
        manager.notify(
                NOTIFICATION,
                new Notification.Builder(context, CHANNEL)
                        .setSmallIcon(R.drawable.ic_notification)
                        .setContentTitle("The time zone changed")
                        .setContentText("Open Quiet Calendar so your reminders keep their times.")
                        .setContentIntent(
                                PendingIntent.getActivity(
                                        context, 0, open, PendingIntent.FLAG_IMMUTABLE))
                        .setAutoCancel(true)
                        .build());
    }

    /** Takes the notification away once the app is open. */
    static void done(Context context) {
        context.getSystemService(NotificationManager.class).cancel(NOTIFICATION);
    }
}
