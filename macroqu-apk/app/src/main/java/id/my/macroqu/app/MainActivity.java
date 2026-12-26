package id.my.macroqu.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.text.InputType;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends Activity implements BlastBus.Listener {

    private static final int VERSION_CODE = 3;
    private static final int FILE_CHOOSER_REQUEST = 1001;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;

    private ScrollView controlPane;
    private LinearLayout webPane;
    private Button tabControlBtn, tabWebBtn;

    private TextView txtRootBadge, txtAccessStatus, txtOverlayStatus, txtLogs;
    private RadioGroup rgWa, rgDelay;
    private RadioButton rbWaPersonal, rbWaBusiness;
    private RadioButton rbDelayCepat, rbDelayStandar, rbDelayStabil, rbDelayCustom;
    private LinearLayout boxStabil, boxCustom;
    private EditText etStabilSec, etCustomMin, etCustomMax;
    private Spinner spLang;
    private EditText etApiUrl, etDeviceId, etApiToken;
    private CheckBox cbRootAirplane;
    private LinearLayout rootSection;
    private Button btnStartStop;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#F1F5F9"));

        // Top Bar
        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setBackgroundColor(Color.parseColor("#1C2434"));
        topBar.setPadding(dp(14), dp(10), dp(14), dp(10));
        topBar.setGravity(Gravity.CENTER_VERTICAL);

        TextView title = new TextView(this);
        title.setText("MacroQu v1.0.2");
        title.setTextColor(Color.WHITE);
        title.setTextSize(15);
        title.setTypeface(null, Typeface.BOLD);
        LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        topBar.addView(title, tp);

        txtRootBadge = new TextView(this);
        txtRootBadge.setTextSize(11);
        txtRootBadge.setPadding(dp(8), dp(3), dp(8), dp(3));
        txtRootBadge.setTextColor(Color.WHITE);
        topBar.addView(txtRootBadge);
        root.addView(topBar);

        // Tab Switcher
        LinearLayout tabs = new LinearLayout(this);
        tabs.setOrientation(LinearLayout.HORIZONTAL);
        tabs.setBackgroundColor(Color.WHITE);

        tabControlBtn = new Button(this);
        tabControlBtn.setText("Kontrol MacroQu");
        tabControlBtn.setAllCaps(false);
        tabControlBtn.setOnClickListener(v -> showTab(0));

        tabWebBtn = new Button(this);
        tabWebBtn.setText("Web Console");
        tabWebBtn.setAllCaps(false);
        tabWebBtn.setOnClickListener(v -> showTab(1));

        LinearLayout.LayoutParams tabLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        tabs.addView(tabControlBtn, tabLp);
        tabs.addView(tabWebBtn, tabLp);
        root.addView(tabs);

        // Content Frame
        LinearLayout contentWrap = new LinearLayout(this);
        contentWrap.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams cwLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1);

        controlPane = buildControlPane();
        webPane = buildWebPane();

        contentWrap.addView(controlPane, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        contentWrap.addView(webPane, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(contentWrap, cwLp);

        setContentView(root);
        showTab(0);

        new Thread(() -> {
            boolean rooted = RootHelper.isRooted();
            handler.post(() -> {
                txtRootBadge.setText(rooted ? "ROOT AKTIF" : "NON-ROOT");
                txtRootBadge.setBackgroundColor(Color.parseColor(rooted ? "#10B981" : "#3C50E0"));
                rootSection.setVisibility(rooted ? View.VISIBLE : View.GONE);
            });
        }).start();

        BlastBus.setListener(this);
        checkApkUpdate();
        startTokenSyncLoop();
    }

    private ScrollView buildControlPane() {
        ScrollView sv = new ScrollView(this);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(12), dp(12), dp(12), dp(24));

        // Permissions Card
        LinearLayout permCard = makeCard();
        permCard.addView(makeHeading("Status Izin Android"));

        txtAccessStatus = new TextView(this);
        txtAccessStatus.setTextSize(12);
        permCard.addView(txtAccessStatus);

        Button btnAccess = makeSmallBtn("Buka Pengaturan MacroQu Asisten", "#1C2434");
        btnAccess.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
        permCard.addView(btnAccess);

        txtOverlayStatus = new TextView(this);
        txtOverlayStatus.setTextSize(12);
        txtOverlayStatus.setPadding(0, dp(8), 0, 0);
        permCard.addView(txtOverlayStatus);

        LinearLayout permRow = new LinearLayout(this);
        permRow.setOrientation(LinearLayout.HORIZONTAL);
        Button btnOverlay = makeSmallBtn("Izinkan Floating Stop", "#475569");
        btnOverlay.setOnClickListener(v -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName())));
            }
        });
        Button btnBattery = makeSmallBtn("Abaikan Baterai", "#475569");
        btnBattery.setOnClickListener(v -> requestIgnoreBattery());
        LinearLayout.LayoutParams bLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        bLp.setMargins(0, dp(4), dp(4), 0);
        permRow.addView(btnOverlay, bLp);
        permRow.addView(btnBattery, bLp);
        permCard.addView(permRow);
        box.addView(permCard);

        // Config Card
        LinearLayout cfgCard = makeCard();
        cfgCard.addView(makeHeading("Pengaturan MacroQu"));

        cfgCard.addView(makeLabel("1. Pilih Aplikasi WhatsApp"));
        rgWa = new RadioGroup(this);
        rgWa.setOrientation(RadioGroup.HORIZONTAL);
        rbWaPersonal = new RadioButton(this);
        rbWaPersonal.setText("WA Personal");
        rbWaBusiness = new RadioButton(this);
        rbWaBusiness.setText("WA Bisnis");
        rgWa.addView(rbWaPersonal);
        rgWa.addView(rbWaBusiness);
        if ("com.whatsapp.w4b".equals(Prefs.getWaPackage(this))) rbWaBusiness.setChecked(true);
        else rbWaPersonal.setChecked(true);
        cfgCard.addView(rgWa);

        cfgCard.addView(makeLabel("2. Atur Delay Kirim"));
        rgDelay = new RadioGroup(this);
        rbDelayCepat = new RadioButton(this); rbDelayCepat.setText("Cepat (3 detik)");
        rbDelayStandar = new RadioButton(this); rbDelayStandar.setText("Standar (3 - 7 detik acak)");
        rbDelayStabil = new RadioButton(this); rbDelayStabil.setText("Stabil di (tentukan detik)");
        rbDelayCustom = new RadioButton(this); rbDelayCustom.setText("Custom Speed (random min s.d. max)");
        rgDelay.addView(rbDelayCepat);
        rgDelay.addView(rbDelayStandar);
        rgDelay.addView(rbDelayStabil);
        rgDelay.addView(rbDelayCustom);
        cfgCard.addView(rgDelay);

        boxStabil = new LinearLayout(this);
        boxStabil.setOrientation(LinearLayout.HORIZONTAL);
        boxStabil.setGravity(Gravity.CENTER_VERTICAL);
        boxStabil.setPadding(dp(24), dp(2), 0, dp(4));
        TextView tvStab = new TextView(this);
        tvStab.setText("Stabil di: ");
        tvStab.setTextSize(12);
        etStabilSec = makeNumInput(String.valueOf(Prefs.getDelayFixedSec(this)));
        TextView tvStab2 = new TextView(this);
        tvStab2.setText(" detik");
        tvStab2.setTextSize(12);
        boxStabil.addView(tvStab);
        boxStabil.addView(etStabilSec, new LinearLayout.LayoutParams(dp(64), ViewGroup.LayoutParams.WRAP_CONTENT));
        boxStabil.addView(tvStab2);
        cfgCard.addView(boxStabil);

        boxCustom = new LinearLayout(this);
        boxCustom.setOrientation(LinearLayout.HORIZONTAL);
        boxCustom.setGravity(Gravity.CENTER_VERTICAL);
        boxCustom.setPadding(dp(24), dp(2), 0, dp(4));
        TextView tvC1 = new TextView(this);
        tvC1.setText("Random ");
        tvC1.setTextSize(12);
        etCustomMin = makeNumInput(String.valueOf(Prefs.getDelayCustomMin(this)));
        TextView tvC2 = new TextView(this);
        tvC2.setText(" s.d. ");
        tvC2.setTextSize(12);
        etCustomMax = makeNumInput(String.valueOf(Prefs.getDelayCustomMax(this)));
        TextView tvC3 = new TextView(this);
        tvC3.setText(" detik");
        tvC3.setTextSize(12);
        boxCustom.addView(tvC1);
        boxCustom.addView(etCustomMin, new LinearLayout.LayoutParams(dp(58), ViewGroup.LayoutParams.WRAP_CONTENT));
        boxCustom.addView(tvC2);
        boxCustom.addView(etCustomMax, new LinearLayout.LayoutParams(dp(58), ViewGroup.LayoutParams.WRAP_CONTENT));
        boxCustom.addView(tvC3);
        cfgCard.addView(boxCustom);

        String dpPreset = Prefs.getDelayPreset(this);
        if ("cepat".equals(dpPreset)) rbDelayCepat.setChecked(true);
        else if ("stabil".equals(dpPreset)) rbDelayStabil.setChecked(true);
        else if ("custom".equals(dpPreset)) rbDelayCustom.setChecked(true);
        else rbDelayStandar.setChecked(true);
        updateDelayInputVisibility();

        rgDelay.setOnCheckedChangeListener((g, id) -> updateDelayInputVisibility());

        cfgCard.addView(makeLabel("3. Bahasa Deteksi Layar WA"));
        spLang = new Spinner(this);
        ArrayAdapter<String> langAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item,
            new String[]{"Auto (Indonesia + Inggris)", "Indonesia", "Inggris"});
        spLang.setAdapter(langAdapter);
        String lm = Prefs.getLangMode(this);
        spLang.setSelection("id".equals(lm) ? 1 : "en".equals(lm) ? 2 : 0);
        cfgCard.addView(spLang);

        cfgCard.addView(makeLabel("4. API URL (Website)"));
        etApiUrl = makeInput(Prefs.getApiUrl(this), "https://blastingwa.my.id");
        cfgCard.addView(etApiUrl);

        cfgCard.addView(makeLabel("5. Device ID (Nama/Kode HP)"));
        etDeviceId = makeInput(Prefs.getDeviceId(this), "Contoh: HP-SUPRI");
        cfgCard.addView(etDeviceId);

        cfgCard.addView(makeLabel("6. API Token (Otomatis dari Web Login / Tempel Manual)"));
        etApiToken = makeInput(Prefs.getApiToken(this), "Login di Web Console atau tempel token...");
        cfgCard.addView(etApiToken);

        // Root-only extra options
        rootSection = new LinearLayout(this);
        rootSection.setOrientation(LinearLayout.VERTICAL);
        rootSection.setVisibility(View.GONE);
        rootSection.setPadding(0, dp(8), 0, 0);

        cbRootAirplane = new CheckBox(this);
        cbRootAirplane.setText("Root: Mode Pesawat otomatis tiap 15 pesan");
        cbRootAirplane.setChecked(Prefs.getRootAirplane(this));
        rootSection.addView(cbRootAirplane);

        Button btnClearWa = makeSmallBtn("Root: Clear Data WA Terpilih", "#B91C1C");
        btnClearWa.setOnClickListener(v -> {
            String pkg = rbWaBusiness.isChecked() ? "com.whatsapp.w4b" : "com.whatsapp";
            new Thread(() -> {
                boolean ok = RootHelper.clearAppData(pkg);
                handler.post(() -> Toast.makeText(this, ok ? "Data " + pkg + " dibersihkan" : "Gagal clear data", Toast.LENGTH_SHORT).show());
            }).start();
        });
        rootSection.addView(btnClearWa);
        cfgCard.addView(rootSection);

        box.addView(cfgCard);

        // Start/Stop Button
        btnStartStop = new Button(this);
        btnStartStop.setTextColor(Color.WHITE);
        btnStartStop.setTextSize(14);
        btnStartStop.setTypeface(null, Typeface.BOLD);
        btnStartStop.setPadding(dp(12), dp(12), dp(12), dp(12));
        btnStartStop.setOnClickListener(v -> onStartStopClick());
        LinearLayout.LayoutParams sLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sLp.setMargins(0, dp(4), 0, dp(10));
        box.addView(btnStartStop, sLp);

        // Live Logs Card
        LinearLayout logCard = makeCard();
        logCard.addView(makeHeading("Log Aktivitas Live"));
        txtLogs = new TextView(this);
        txtLogs.setTextSize(11);
        txtLogs.setTypeface(Typeface.MONOSPACE);
        txtLogs.setTextColor(Color.parseColor("#334155"));
        txtLogs.setText("Siap. Tekan START MACROQU untuk mulai.");
        logCard.addView(txtLogs);
        box.addView(logCard);

        sv.addView(box);
        return sv;
    }

    private void updateDelayInputVisibility() {
        boxStabil.setVisibility(rbDelayStabil.isChecked() ? View.VISIBLE : View.GONE);
        boxCustom.setVisibility(rbDelayCustom.isChecked() ? View.VISIBLE : View.GONE);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private LinearLayout buildWebPane() {
        LinearLayout wrap = new LinearLayout(this);
        wrap.setOrientation(LinearLayout.VERTICAL);

        webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
                if (host.endsWith("blastingwa.my.id")) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {}
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                syncTokenFromWebView();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView wv, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = cb;
                try {
                    startActivityForResult(params.createIntent(), FILE_CHOOSER_REQUEST);
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        webView.setDownloadListener((url, ua, cd, mime, len) -> {
            try {
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                req.setMimeType(mime);
                String cookie = CookieManager.getInstance().getCookie(url);
                if (cookie != null) req.addRequestHeader("Cookie", cookie);
                req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, URLUtil.guessFileName(url, cd, mime));
                DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                if (dm != null) dm.enqueue(req);
            } catch (Exception ignored) {}
        });

        webView.loadUrl(Prefs.getApiUrl(this));
        wrap.addView(webView, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        return wrap;
    }

    private void showTab(int idx) {
        controlPane.setVisibility(idx == 0 ? View.VISIBLE : View.GONE);
        webPane.setVisibility(idx == 1 ? View.VISIBLE : View.GONE);
        tabControlBtn.setBackgroundColor(Color.parseColor(idx == 0 ? "#3C50E0" : "#E2E8F0"));
        tabControlBtn.setTextColor(Color.parseColor(idx == 0 ? "#FFFFFF" : "#1C2434"));
        tabWebBtn.setBackgroundColor(Color.parseColor(idx == 1 ? "#3C50E0" : "#E2E8F0"));
        tabWebBtn.setTextColor(Color.parseColor(idx == 1 ? "#FFFFFF" : "#1C2434"));
        if (idx == 0) refreshStatusUI();
    }

    private int parseIntSafe(EditText et, int fallback) {
        try {
            return Math.max(1, Integer.parseInt(et.getText().toString().trim()));
        } catch (Exception e) {
            return fallback;
        }
    }

    private void saveFormPrefs() {
        Prefs.setWaPackage(this, rbWaBusiness.isChecked() ? "com.whatsapp.w4b" : "com.whatsapp");
        String dp = "standar";
        if (rbDelayCepat.isChecked()) dp = "cepat";
        else if (rbDelayStabil.isChecked()) dp = "stabil";
        else if (rbDelayCustom.isChecked()) dp = "custom";
        Prefs.setDelayPreset(this, dp);
        Prefs.setDelayFixedSec(this, parseIntSafe(etStabilSec, 5));
        int minS = parseIntSafe(etCustomMin, 5);
        int maxS = Math.max(minS, parseIntSafe(etCustomMax, 15));
        Prefs.setDelayCustomMin(this, minS);
        Prefs.setDelayCustomMax(this, maxS);

        int lpos = spLang.getSelectedItemPosition();
        Prefs.setLangMode(this, lpos == 1 ? "id" : lpos == 2 ? "en" : "auto");

        Prefs.setApiUrl(this, etApiUrl.getText().toString());
        Prefs.setDeviceId(this, etDeviceId.getText().toString());
        Prefs.setApiToken(this, etApiToken.getText().toString());
        Prefs.setRootAirplane(this, cbRootAirplane.isChecked());
    }

    private void onStartStopClick() {
        if (BlastBus.serviceRunning) {
            Intent stopIntent = new Intent(this, BlastForegroundService.class);
            stopIntent.setAction("STOP");
            startService(stopIntent);
            return;
        }
        saveFormPrefs();
        if (Prefs.getApiToken(this).isEmpty()) {
            Toast.makeText(this, "API Token kosong! Login dulu di tab Web Console.", Toast.LENGTH_LONG).show();
            showTab(1);
            return;
        }
        if (!isAccessibilityEnabled()) {
            Toast.makeText(this, "Aktifkan dulu izin Accessibility 'MacroQu Asisten'.", Toast.LENGTH_LONG).show();
            startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
            return;
        }
        Intent svc = new Intent(this, BlastForegroundService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(svc);
        } else {
            startService(svc);
        }
        moveTaskToBack(true);
    }

    private void syncTokenFromWebView() {
        if (webView == null) return;
        webView.evaluateJavascript("(function(){ return localStorage.getItem('bulk_api_token') || ''; })()", val -> {
            if (val != null) {
                String clean = val.replaceAll("^\"|\"$", "").trim();
                if (!clean.isEmpty() && !"null".equals(clean) && !clean.equals(Prefs.getApiToken(this))) {
                    Prefs.setApiToken(this, clean);
                    if (etApiToken != null) etApiToken.setText(clean);
                }
            }
        });
    }

    private void startTokenSyncLoop() {
        handler.postDelayed(new Runnable() {
            @Override
            public void run() {
                syncTokenFromWebView();
                refreshStatusUI();
                handler.postDelayed(this, 2500);
            }
        }, 2500);
    }

    private void checkApkUpdate() {
        String apiUrl = Prefs.getApiUrl(this);
        new Thread(() -> {
            try {
                HttpURLConnection conn = (HttpURLConnection) new URL(apiUrl + "/api/apk/version").openConnection();
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);
                BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream()));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
                br.close();
                JSONObject obj = new JSONObject(sb.toString());
                int remoteCode = obj.optInt("version_code", 1);
                String remoteName = obj.optString("version_name", "");
                String apkUrl = obj.optString("apk_url", apiUrl + "/MacroQu.apk?v=3");
                if (remoteCode > VERSION_CODE) {
                    handler.post(() -> new AlertDialog.Builder(this)
                        .setTitle("Update MacroQu Tersedia (" + remoteName + ")")
                        .setMessage(obj.optString("changelog", "Versi terbaru sudah tersedia."))
                        .setPositiveButton("Download Update", (d, w) -> startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(apkUrl))))
                        .setNegativeButton("Nanti", null)
                        .show());
                }
            } catch (Exception ignored) {}
        }).start();
    }

    private boolean isAccessibilityEnabled() {
        try {
            String enabled = Settings.Secure.getString(getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
            if (enabled == null) return false;
            return enabled.contains(getPackageName() + "/" + WaAccessibilityService.class.getName())
                || enabled.contains(getPackageName() + "/.WaAccessibilityService");
        } catch (Exception e) {
            return BlastBus.accessibilityConnected;
        }
    }

    private void requestIgnoreBattery() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()));
                startActivity(i);
            } else {
                Toast.makeText(this, "Optimasi baterai sudah diabaikan.", Toast.LENGTH_SHORT).show();
            }
        }
    }

    private void refreshStatusUI() {
        boolean acc = isAccessibilityEnabled();
        txtAccessStatus.setText("MacroQu Asisten (Accessibility): " + (acc ? "AKTIF" : "BELUM AKTIF"));
        txtAccessStatus.setTextColor(Color.parseColor(acc ? "#15803D" : "#B91C1C"));

        boolean ov = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this);
        txtOverlayStatus.setText("Tombol Stop Melayang: " + (ov ? "DIIZINKAN" : "BELUM DIIZINKAN"));
        txtOverlayStatus.setTextColor(Color.parseColor(ov ? "#15803D" : "#B45309"));

        if (BlastBus.serviceRunning) {
            btnStartStop.setText("STOP MACROQU");
            btnStartStop.setBackgroundColor(Color.parseColor("#DC2626"));
        } else {
            btnStartStop.setText("START MACROQU");
            btnStartStop.setBackgroundColor(Color.parseColor("#3C50E0"));
        }

        if (!BlastBus.logs.isEmpty()) {
            txtLogs.setText(TextUtils.join("\n", BlastBus.logs));
        }
    }

    @Override
    public void onStateChanged() {
        handler.post(this::refreshStatusUI);
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshStatusUI();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST && filePathCallback != null) {
            filePathCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            filePathCallback = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webPane.getVisibility() == View.VISIBLE && webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    private LinearLayout makeCard() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setBackgroundColor(Color.WHITE);
        l.setPadding(dp(12), dp(12), dp(12), dp(12));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, 0, dp(10));
        l.setLayoutParams(lp);
        return l;
    }

    private TextView makeHeading(String text) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextSize(13);
        tv.setTypeface(null, Typeface.BOLD);
        tv.setTextColor(Color.parseColor("#1C2434"));
        tv.setPadding(0, 0, 0, dp(6));
        return tv;
    }

    private TextView makeLabel(String text) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextSize(12);
        tv.setTypeface(null, Typeface.BOLD);
        tv.setTextColor(Color.parseColor("#334155"));
        tv.setPadding(0, dp(8), 0, dp(2));
        return tv;
    }

    private EditText makeInput(String value, String hint) {
        EditText et = new EditText(this);
        et.setText(value);
        et.setHint(hint);
        et.setTextSize(12);
        et.setSingleLine(true);
        et.setTextColor(Color.parseColor("#0F172A"));
        return et;
    }

    private EditText makeNumInput(String value) {
        EditText et = new EditText(this);
        et.setText(value);
        et.setTextSize(12);
        et.setSingleLine(true);
        et.setInputType(InputType.TYPE_CLASS_NUMBER);
        et.setGravity(Gravity.CENTER);
        et.setTextColor(Color.parseColor("#0F172A"));
        return et;
    }

    private Button makeSmallBtn(String text, String hexBg) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(11);
        b.setTextColor(Color.WHITE);
        b.setBackgroundColor(Color.parseColor(hexBg));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, dp(4), 0, 0);
        b.setLayoutParams(lp);
        return b;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
