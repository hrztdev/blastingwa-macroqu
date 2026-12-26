package id.my.macroqu.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;

public class Prefs {
    private static final String NAME = "macroqu_prefs";

    public static SharedPreferences get(Context ctx) {
        return ctx.getSharedPreferences(NAME, Context.MODE_PRIVATE);
    }

    public static String getApiUrl(Context ctx) {
        String val = get(ctx).getString("api_url", "https://blastingwa.my.id");
        if (val == null || val.trim().isEmpty()) return "https://blastingwa.my.id";
        return val.trim().replaceAll("/+$", "");
    }

    public static void setApiUrl(Context ctx, String url) {
        get(ctx).edit().putString("api_url", url == null ? "" : url.trim().replaceAll("/+$", "")).apply();
    }

    public static String getApiToken(Context ctx) {
        return get(ctx).getString("api_token", "");
    }

    public static void setApiToken(Context ctx, String token) {
        get(ctx).edit().putString("api_token", token == null ? "" : token.trim()).apply();
    }

    public static String getDeviceId(Context ctx) {
        String saved = get(ctx).getString("device_id", "");
        if (saved != null && !saved.trim().isEmpty()) return saved.trim();
        String model = (Build.MODEL == null ? "ANDROID" : Build.MODEL).replaceAll("[^A-Za-z0-9]", "");
        if (model.length() > 12) model = model.substring(0, 12);
        String def = "HP-" + model;
        setDeviceId(ctx, def);
        return def;
    }

    public static void setDeviceId(Context ctx, String id) {
        get(ctx).edit().putString("device_id", id == null ? "" : id.trim()).apply();
    }

    public static String getWaPackage(Context ctx) {
        return get(ctx).getString("wa_package", "com.whatsapp");
    }

    public static void setWaPackage(Context ctx, String pkg) {
        get(ctx).edit().putString("wa_package", pkg).apply();
    }

    public static String getDelayPreset(Context ctx) {
        return get(ctx).getString("delay_preset", "standar");
    }

    public static void setDelayPreset(Context ctx, String preset) {
        get(ctx).edit().putString("delay_preset", preset).apply();
    }

    public static int getDelayFixedSec(Context ctx) {
        return Math.max(1, get(ctx).getInt("delay_fixed_sec", 5));
    }

    public static void setDelayFixedSec(Context ctx, int sec) {
        get(ctx).edit().putInt("delay_fixed_sec", Math.max(1, sec)).apply();
    }

    public static int getDelayCustomMin(Context ctx) {
        return Math.max(1, get(ctx).getInt("delay_custom_min", 5));
    }

    public static void setDelayCustomMin(Context ctx, int sec) {
        get(ctx).edit().putInt("delay_custom_min", Math.max(1, sec)).apply();
    }

    public static int getDelayCustomMax(Context ctx) {
        return Math.max(1, get(ctx).getInt("delay_custom_max", 15));
    }

    public static void setDelayCustomMax(Context ctx, int sec) {
        get(ctx).edit().putInt("delay_custom_max", Math.max(1, sec)).apply();
    }

    public static String getLangMode(Context ctx) {
        return get(ctx).getString("lang_mode", "auto");
    }

    public static void setLangMode(Context ctx, String lang) {
        get(ctx).edit().putString("lang_mode", lang).apply();
    }

    public static boolean getRootAirplane(Context ctx) {
        return get(ctx).getBoolean("root_airplane", false);
    }

    public static void setRootAirplane(Context ctx, boolean enabled) {
        get(ctx).edit().putBoolean("root_airplane", enabled).apply();
    }

    public static String getRemoteConfig(Context ctx) {
        return get(ctx).getString("remote_config_json", "");
    }

    public static void setRemoteConfig(Context ctx, String json) {
        get(ctx).edit().putString("remote_config_json", json == null ? "" : json).apply();
    }
}
