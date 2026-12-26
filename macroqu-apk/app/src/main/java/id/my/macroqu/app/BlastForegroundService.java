package id.my.macroqu.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Random;

public class BlastForegroundService extends Service {
    private static final String CHANNEL_ID = "macroqu_channel";
    private static final int NOTIF_ID = 2026;

    private volatile boolean running = false;
    private Thread workerThread = null;
    private WindowManager windowManager = null;
    private Button stopOverlayBtn = null;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Random random = new Random();

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && "STOP".equals(intent.getAction())) {
            stopRunning();
            return START_NOT_STICKY;
        }
        if (running) return START_STICKY;

        startForeground(NOTIF_ID, buildNotification("Memulai MacroQu..."));
        running = true;
        BlastBus.serviceRunning = true;
        BlastBus.notifyUI();
        showFloatingStop();

        workerThread = new Thread(this::runLoop, "MacroQuWorker");
        workerThread.start();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        BlastBus.serviceRunning = false;
        BlastBus.cancelPendingJob();
        removeFloatingStop();
        BlastBus.notifyUI();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void stopRunning() {
        running = false;
        BlastBus.cancelPendingJob();
        BlastBus.log("MacroQu dihentikan.");
        stopForeground(true);
        stopSelf();
    }

    private void runLoop() {
        String apiUrl = Prefs.getApiUrl(this);
        String token = Prefs.getApiToken(this);
        String deviceId = Prefs.getDeviceId(this);
        String waPkg = Prefs.getWaPackage(this);
        String langMode = Prefs.getLangMode(this);
        boolean useRootAirplane = RootHelper.isRooted() && Prefs.getRootAirplane(this);

        if (token.isEmpty()) {
            BlastBus.log("API Token kosong. Login di Web Console atau isi token dulu.");
            stopRunning();
            return;
        }

        try {
            String cfgJson = httpGet(apiUrl + "/api/apk/config");
            if (cfgJson != null && !cfgJson.isEmpty()) {
                Prefs.setRemoteConfig(this, cfgJson);
            }
        } catch (Exception ignored) {}

        BlastConfig cfg = BlastConfig.build(Prefs.getRemoteConfig(this), langMode);
        BlastBus.log("MacroQu aktif | App: " + waPkg + " | Device: " + deviceId);

        int sentCount = 0;
        int emptyStreak = 0;

        while (running) {
            try {
                JSONObject reqBody = new JSONObject();
                reqBody.put("device_code", deviceId);
                reqBody.put("batch_size", 1);

                String respStr = httpPostJson(apiUrl + "/api/apk/batch-get", token, reqBody.toString());
                JSONObject resp = new JSONObject(respStr);

                if (!resp.optBoolean("ok", false)) {
                    BlastBus.log("Server: " + resp.optString("error", "Gagal ambil tugas"));
                    Thread.sleep(6000);
                    continue;
                }

                if (!resp.optBoolean("has_task", false)) {
                    emptyStreak++;
                    BlastBus.log("Antrean kosong / menunggu ruangan terbuka (" + emptyStreak + ")...");
                    updateNotification("Menunggu tugas... (Terkirim: " + sentCount + ")");
                    if (emptyStreak >= 5) {
                        BlastBus.log("Antrean habis. MacroQu berhenti otomatis.");
                        break;
                    }
                    Thread.sleep(6000);
                    continue;
                }

                emptyStreak = 0;
                JSONArray items = resp.optJSONArray("items");
                if (items == null || items.length() == 0) {
                    Thread.sleep(4000);
                    continue;
                }

                JSONObject item = items.getJSONObject(0);
                String taskId = String.valueOf(item.opt("id"));
                boolean isWatch = item.optBoolean("is_watch", false);
                String phone = item.optString("phone", "");
                String encodedMsg = item.optString("encoded_message", "");
                if (encodedMsg.isEmpty()) {
                    encodedMsg = Uri.encode(item.optString("message", ""));
                }

                BlastBus.log("Mengirim ke " + phone + (isWatch ? " [Pantau]" : "") + "...");
                updateNotification("Mengirim ke " + phone + " (Total: " + sentCount + ")");

                BlastBus.beginJob(waPkg, cfg);
                boolean launched = openWhatsAppChat(waPkg, phone, encodedMsg);
                String status;
                String note;
                if (!launched) {
                    BlastBus.cancelPendingJob();
                    status = "failed";
                    note = "Aplikasi " + waPkg + " tidak terpasang";
                } else {
                    String[] res = BlastBus.awaitJob(cfg.waLoadTimeoutMs);
                    status = res[0];
                    note = res[1];
                }

                if ("account_issue".equals(status)) {
                    BlastBus.log("STOP OTOMATIS (Akun WA Bermasalah): " + note);
                    reportItem(apiUrl, token, deviceId, taskId, isWatch, "failed", note);
                    mainHandler.post(() -> Toast.makeText(this, "MacroQu berhenti: " + note, Toast.LENGTH_LONG).show());
                    break;
                }

                reportItem(apiUrl, token, deviceId, taskId, isWatch, status, note);
                if ("sent".equals(status)) {
                    sentCount++;
                    BlastBus.log("Terkirim -> " + phone + " (Total sesi: " + sentCount + ")");
                } else {
                    BlastBus.log("Status " + status + " -> " + phone + (note.isEmpty() ? "" : " (" + note + ")"));
                }

                if (!running) break;

                if (useRootAirplane && sentCount > 0 && sentCount % 15 == 0) {
                    BlastBus.log("Root: Toggle Mode Pesawat 3 detik...");
                    RootHelper.toggleAirplaneMode(3000);
                }

                long delayMs = computeDelayMs();
                BlastBus.log("Jeda " + (delayMs / 1000) + " detik...");
                sleepInterruptible(delayMs);

            } catch (InterruptedException e) {
                break;
            } catch (Exception e) {
                BlastBus.log("Error: " + e.getMessage());
                try { Thread.sleep(4000); } catch (InterruptedException ignored) { break; }
            }
        }

        stopRunning();
    }

    private long computeDelayMs() {
        String preset = Prefs.getDelayPreset(this);
        if ("cepat".equals(preset)) return 3000L;
        if ("stabil".equals(preset)) return Prefs.getDelayFixedSec(this) * 1000L;
        if ("custom".equals(preset)) {
            int min = Prefs.getDelayCustomMin(this);
            int max = Math.max(min, Prefs.getDelayCustomMax(this));
            return (min + random.nextInt(max - min + 1)) * 1000L;
        }
        return (3 + random.nextInt(5)) * 1000L; // standar 3-7s
    }

    private void sleepInterruptible(long ms) throws InterruptedException {
        long end = System.currentTimeMillis() + ms;
        while (running && System.currentTimeMillis() < end) {
            Thread.sleep(Math.min(500, Math.max(50, end - System.currentTimeMillis())));
        }
    }

    private boolean openWhatsAppChat(String pkg, String phone, String encodedMsg) {
        try {
            String url = "https://api.whatsapp.com/send?phone=" + Uri.encode(phone) + "&text=" + encodedMsg;
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.setPackage(pkg);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(intent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void reportItem(String apiUrl, String token, String deviceId, String taskId, boolean isWatch, String status, String note) {
        try {
            JSONObject body = new JSONObject();
            body.put("device_code", deviceId);
            JSONArray arr = new JSONArray();
            JSONObject it = new JSONObject();
            it.put("id", taskId);
            it.put("is_watch", isWatch);
            it.put("status", status);
            if (note != null && !note.isEmpty()) it.put("error_note", note);
            arr.put(it);
            body.put("items", arr);
            httpPostJson(apiUrl + "/api/apk/batch-report", token, body.toString());
        } catch (Exception e) {
            BlastBus.log("Gagal lapor hasil: " + e.getMessage());
        }
    }

    private String httpGet(String urlStr) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(10000);
        return readStream(conn);
    }

    private String httpPostJson(String urlStr, String token, String json) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setRequestMethod("POST");
        conn.setRequestProperty("Content-Type", "application/json");
        conn.setRequestProperty("Authorization", "Bearer " + token);
        conn.setDoOutput(true);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(15000);
        try (OutputStream os = conn.getOutputStream()) {
            os.write(json.getBytes(StandardCharsets.UTF_8));
        }
        return readStream(conn);
    }

    private String readStream(HttpURLConnection conn) throws Exception {
        int code = conn.getResponseCode();
        BufferedReader br = new BufferedReader(new InputStreamReader(
            code >= 400 ? conn.getErrorStream() : conn.getInputStream(),
            StandardCharsets.UTF_8
        ));
        StringBuilder sb = new StringBuilder();
        String line;
        while ((line = br.readLine()) != null) sb.append(line);
        br.close();
        return sb.toString();
    }

    private void showFloatingStop() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) return;
        mainHandler.post(() -> {
            try {
                if (stopOverlayBtn != null) return;
                windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
                stopOverlayBtn = new Button(this);
                stopOverlayBtn.setText("STOP");
                stopOverlayBtn.setTextColor(Color.WHITE);
                stopOverlayBtn.setBackgroundColor(Color.parseColor("#DC2626"));
                stopOverlayBtn.setTextSize(12);
                stopOverlayBtn.setPadding(24, 10, 24, 10);
                stopOverlayBtn.setOnClickListener(v -> stopRunning());

                int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                    : WindowManager.LayoutParams.TYPE_PHONE;

                WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                    WindowManager.LayoutParams.WRAP_CONTENT,
                    WindowManager.LayoutParams.WRAP_CONTENT,
                    type,
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                    PixelFormat.TRANSLUCENT
                );
                params.gravity = Gravity.TOP | Gravity.END;
                params.x = 24;
                params.y = 140;
                windowManager.addView(stopOverlayBtn, params);
            } catch (Exception ignored) {}
        });
    }

    private void removeFloatingStop() {
        mainHandler.post(() -> {
            try {
                if (windowManager != null && stopOverlayBtn != null) {
                    windowManager.removeView(stopOverlayBtn);
                }
            } catch (Exception ignored) {}
            stopOverlayBtn = null;
        });
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "MacroQu", NotificationManager.IMPORTANCE_LOW);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private Notification buildNotification(String text) {
        Intent openIntent = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(this, 0, openIntent, PendingIntent.FLAG_IMMUTABLE);

        Intent stopIntent = new Intent(this, BlastForegroundService.class);
        stopIntent.setAction("STOP");
        PendingIntent stopPi = PendingIntent.getService(this, 1, stopIntent, PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        return b.setContentTitle("MacroQu Aktif")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentIntent(pi)
            .addAction(android.R.drawable.ic_media_pause, "STOP", stopPi)
            .setOngoing(true)
            .build();
    }

    private void updateNotification(String text) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(NOTIF_ID, buildNotification(text));
    }
}
