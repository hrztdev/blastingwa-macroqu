package id.my.blastingwa.app;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

public class BlastBus {
    public interface Listener {
        void onStateChanged();
    }

    public static volatile boolean serviceRunning = false;
    public static volatile boolean accessibilityConnected = false;

    private static volatile boolean jobWaiting = false;
    private static volatile String targetPackage = "com.whatsapp";
    private static volatile BlastConfig activeConfig = null;
    private static volatile CountDownLatch latch = null;
    private static volatile String jobResult = "failed";
    private static volatile String jobNote = "";

    public static final CopyOnWriteArrayList<String> logs = new CopyOnWriteArrayList<>();
    private static Listener listener = null;

    public static void setListener(Listener l) {
        listener = l;
    }

    public static void notifyUI() {
        Listener l = listener;
        if (l != null) l.onStateChanged();
    }

    public static void log(String msg) {
        String ts = new SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(new Date());
        logs.add(0, "[" + ts + "] " + msg);
        while (logs.size() > 60) {
            logs.remove(logs.size() - 1);
        }
        notifyUI();
    }

    public static void beginJob(String pkg, BlastConfig cfg) {
        targetPackage = pkg;
        activeConfig = cfg;
        jobResult = "failed";
        jobNote = "";
        latch = new CountDownLatch(1);
        jobWaiting = true;
    }

    public static boolean isJobWaitingFor(String pkg) {
        return jobWaiting && pkg != null && pkg.equals(targetPackage);
    }

    public static BlastConfig getActiveConfig() {
        return activeConfig;
    }

    public static void finishJob(String status, String note) {
        if (!jobWaiting) return;
        jobWaiting = false;
        jobResult = status;
        jobNote = note == null ? "" : note;
        CountDownLatch l = latch;
        if (l != null) l.countDown();
    }

    public static String[] awaitJob(long timeoutMs) {
        CountDownLatch l = latch;
        if (l != null) {
            try {
                boolean completed = l.await(timeoutMs, TimeUnit.MILLISECONDS);
                if (!completed) {
                    jobWaiting = false;
                    return new String[]{"failed", "Timeout menunggu respon WhatsApp"};
                }
            } catch (InterruptedException e) {
                jobWaiting = false;
                return new String[]{"failed", "Dibatalkan"};
            }
        }
        return new String[]{jobResult, jobNote};
    }

    public static void cancelPendingJob() {
        finishJob("failed", "Dihentikan operator");
    }
}
