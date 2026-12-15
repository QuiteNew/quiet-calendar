package app.quietcalendar.server;

import android.content.Intent;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;

/** Lets the web app turn the phone's sync server on and off and see its addresses. */
@CapacitorPlugin(name = "PhoneServer")
public class PhoneServerPlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        String token = call.getString("token", "");
        if (token == null || token.length() < 16) {
            call.reject("The token needs at least 16 characters.");
            return;
        }
        PhoneServerService.prefs(getContext()).edit()
                .putString(PhoneServerService.TOKEN_KEY, token)
                .apply();
        getContext().startForegroundService(new Intent(getContext(), PhoneServerService.class));
        call.resolve(status());
    }

    @PluginMethod
    public void stop(PluginCall call) {
        PhoneServerService.prefs(getContext()).edit().remove(PhoneServerService.TOKEN_KEY).apply();
        getContext().stopService(new Intent(getContext(), PhoneServerService.class));
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(status());
    }

    private JSObject status() {
        JSObject result = new JSObject();
        result.put("running", PhoneServerService.isRunning());
        result.put("port", PhoneServerService.PORT);
        result.put("error", PhoneServerService.lastError());
        JSArray addresses = new JSArray();
        try {
            for (NetworkInterface net : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!net.isUp() || net.isLoopback()) continue;
                for (InetAddress address : Collections.list(net.getInetAddresses())) {
                    if (address instanceof Inet4Address && address.isSiteLocalAddress()) {
                        addresses.put(address.getHostAddress());
                    }
                }
            }
        } catch (Exception ignored) {
        }
        result.put("addresses", addresses);
        return result;
    }
}
