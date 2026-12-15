package app.quietcalendar;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import app.quietcalendar.server.PhoneServerPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final int LOCAL_NETWORK_REQUEST = 1;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PhoneServerPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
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
}
