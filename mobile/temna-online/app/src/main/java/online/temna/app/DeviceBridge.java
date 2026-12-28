package online.temna.app;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

final class DeviceBridge {
    private static final Set<String> ORIGINS = new HashSet<>(Arrays.asList(
            "https://tgosystem.com",
            "https://www.tgosystem.com",
            "http://localhost:8080",
            "http://127.0.0.1:8080"
    ));

    private DeviceBridge() {}

    static void attach(WebView webView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(
                webView,
                "TemnaDevice",
                ORIGINS,
                (view, message, sourceOrigin, isMainFrame, replyProxy) -> {
                    JSONObject reply = new JSONObject();
                    try {
                        if (!isMainFrame) {
                            reply.put("ok", false);
                            reply.put("error", "FRAME");
                            replyProxy.postMessage(reply.toString());
                            return;
                        }
                        String origin = sourceOrigin == null ? "" : sourceOrigin.toString();
                        if (!allowedOrigin(origin)) {
                            reply.put("ok", false);
                            reply.put("error", "ORIGIN");
                            replyProxy.postMessage(reply.toString());
                            return;
                        }
                        String raw = message.getData();
                        JSONObject req = new JSONObject(raw == null ? "{}" : raw);
                        String id = req.optString("id");
                        String cmd = req.optString("cmd");
                        reply.put("id", id);
                        if ("ensureKey".equals(cmd) || "getPublicKey".equals(cmd)) {
                            DeviceKeystore.ensureKey();
                            reply.put("ok", true);
                            reply.put("publicKey", DeviceKeystore.publicKeySpkiB64());
                            reply.put("keyId", DeviceKeystore.keyId());
                        } else if ("signPayload".equals(cmd)) {
                            JSONObject payload = req.optJSONObject("payload");
                            String text = payload == null ? "" : payload.optString("payload");
                            if (text.isEmpty()) {
                                reply.put("ok", false);
                                reply.put("error", "NO_PAYLOAD");
                            } else {
                                reply.put("ok", true);
                                reply.put("signature", DeviceKeystore.signPayload(text));
                            }
                        } else if ("getDeviceMeta".equals(cmd)) {
                            reply.put("ok", true);
                            reply.put("deviceModel", DeviceKeystore.deviceModel());
                            reply.put("androidVersion", DeviceKeystore.androidVersion());
                        } else if ("getLocation".equals(cmd)) {
                            requestFreshLocation(view.getContext(), reply, replyProxy::postMessage);
                            return;
                        } else {
                            reply.put("ok", false);
                            reply.put("error", "UNKNOWN");
                        }
                    } catch (Exception error) {
                        try {
                            reply.put("ok", false);
                            reply.put("error", error.getMessage());
                        } catch (Exception ignored) {
                        }
                    }
                    replyProxy.postMessage(reply.toString());
                }
        );
    }

    private static final float GOOD_ACCURACY_M = 80f;
    private static final float ACCEPT_GPS_ACCURACY_M = 350f;
    private static final float ACCEPT_NETWORK_ACCURACY_M = 120f;
    private static final long GOOD_FIX_MAX_AGE_MS = 60_000;
    private static volatile Location lastGood;
    private static LocationListener warmListener;

    static void warmLocation(Context ctx) {
        if (!hasLocationPermission(ctx)) return;
        LocationManager manager = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
        if (manager == null) return;
        if (warmListener == null) {
            warmListener = new LocationListener() {
                @Override public void onLocationChanged(Location location) {
                    rememberIfGood(location);
                }
                @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
                @Override public void onProviderEnabled(String provider) {}
                @Override public void onProviderDisabled(String provider) {}
            };
        }
        try {
            if (manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                manager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 4_000, 3, warmListener, Looper.getMainLooper());
            }
        } catch (SecurityException ignored) {
        }
    }

    static void pauseWarmLocation(Context ctx) {
        LocationManager manager = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
        if (manager == null || warmListener == null) return;
        try {
            manager.removeUpdates(warmListener);
        } catch (Exception ignored) {
        }
    }

    private static boolean isNetwork(Location location) {
        return location != null && LocationManager.NETWORK_PROVIDER.equals(location.getProvider());
    }

    private static void rememberIfGood(Location location) {
        if (location == null) return;
        float acc = location.getAccuracy();
        if (isNetwork(location)) {
            if (acc <= ACCEPT_NETWORK_ACCURACY_M) lastGood = location;
            return;
        }
        if (acc <= ACCEPT_GPS_ACCURACY_M) lastGood = location;
    }

    private static Location usableCached() {
        Location cached = lastGood;
        if (cached == null) return null;
        long age = System.currentTimeMillis() - cached.getTime();
        if (age < 0 || age > GOOD_FIX_MAX_AGE_MS) return null;
        if (isNetwork(cached) && cached.getAccuracy() > ACCEPT_NETWORK_ACCURACY_M) return null;
        if (!isNetwork(cached) && cached.getAccuracy() > ACCEPT_GPS_ACCURACY_M) return null;
        return cached;
    }

    private static boolean hasLocationPermission(Context ctx) {
        return ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || ctx.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private static void putLocation(JSONObject reply, Location location) throws Exception {
        reply.put("ok", true);
        reply.put("lat", location.getLatitude());
        reply.put("lng", location.getLongitude());
        reply.put("accuracy", location.getAccuracy());
        reply.put("timeMs", location.getTime());
    }

    private static void requestFreshLocation(
            Context ctx,
            JSONObject reply,
            java.util.function.Consumer<String> send
    ) {
        try {
            if (!hasLocationPermission(ctx)) {
                reply.put("ok", false);
                reply.put("error", "LOCATION_PERM");
                send.accept(reply.toString());
                return;
            }
            LocationManager manager = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
            if (manager == null) {
                reply.put("ok", false);
                reply.put("error", "NO_GPS");
                send.accept(reply.toString());
                return;
            }
            Location cached = usableCached();
            if (cached != null && cached.getAccuracy() <= GOOD_ACCURACY_M) {
                putLocation(reply, cached);
                send.accept(reply.toString());
                return;
            }
            Handler handler = new Handler(Looper.getMainLooper());
            final boolean[] done = { false };
            final Location[] bestGps = { cached != null && !isNetwork(cached) ? cached : null };
            final Location[] bestNet = { null };
            LocationListener listener = new LocationListener() {
                @Override public void onLocationChanged(Location location) {
                    if (done[0] || location == null) return;
                    rememberIfGood(location);
                    if (isNetwork(location)) {
                        if (bestNet[0] == null || location.getAccuracy() < bestNet[0].getAccuracy()) {
                            bestNet[0] = location;
                        }
                    } else if (bestGps[0] == null || location.getAccuracy() <= bestGps[0].getAccuracy()) {
                        bestGps[0] = location;
                    }
                    boolean goodGps = !isNetwork(location) && location.getAccuracy() <= GOOD_ACCURACY_M;
                    boolean goodWifi = isNetwork(location) && location.getAccuracy() <= ACCEPT_NETWORK_ACCURACY_M;
                    if (goodGps || goodWifi) {
                        done[0] = true;
                        try {
                            manager.removeUpdates(this);
                            putLocation(reply, location);
                            send.accept(reply.toString());
                        } catch (Exception ignored) {
                        }
                    }
                }
                @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
                @Override public void onProviderEnabled(String provider) {}
                @Override public void onProviderDisabled(String provider) {}
            };
            try {
                if (manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                    manager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 0, 0, listener, Looper.getMainLooper());
                }
                if (manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                    manager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 0, 0, listener, Looper.getMainLooper());
                }
            } catch (SecurityException error) {
                reply.put("ok", false);
                reply.put("error", "LOCATION_PERM");
                send.accept(reply.toString());
                return;
            }
            handler.postDelayed(() -> {
                if (done[0]) return;
                done[0] = true;
                try {
                    manager.removeUpdates(listener);
                } catch (Exception ignored) {
                }
                try {
                    Location chosen = null;
                    if (bestGps[0] != null && bestGps[0].getAccuracy() <= ACCEPT_GPS_ACCURACY_M) {
                        chosen = bestGps[0];
                    } else if (bestNet[0] != null && bestNet[0].getAccuracy() <= ACCEPT_NETWORK_ACCURACY_M) {
                        chosen = bestNet[0];
                    } else {
                        chosen = usableCached();
                    }
                    if (chosen != null) {
                        putLocation(reply, chosen);
                    } else {
                        reply.put("ok", false);
                        reply.put("error", "ACCURACY");
                        Location worst = bestGps[0] != null ? bestGps[0] : bestNet[0];
                        if (worst != null) reply.put("accuracy", worst.getAccuracy());
                    }
                    send.accept(reply.toString());
                } catch (Exception ignored) {
                }
            }, 28_000);
        } catch (Exception error) {
            try {
                reply.put("ok", false);
                reply.put("error", error.getMessage());
                send.accept(reply.toString());
            } catch (Exception ignored) {
            }
        }
    }

    private static boolean allowedOrigin(String origin) {
        try {
            Uri uri = Uri.parse(origin);
            String host = uri.getHost();
            String scheme = uri.getScheme();
            if (host == null || scheme == null) return false;
            if ("https".equals(scheme) && (host.equals("tgosystem.com") || host.equals("www.tgosystem.com"))) return true;
            if (("http".equals(scheme) || "https".equals(scheme)) && (host.equals("localhost") || host.equals("127.0.0.1"))) return true;
            return ORIGINS.contains(origin.replaceAll("/$", ""));
        } catch (Exception error) {
            return false;
        }
    }
}
