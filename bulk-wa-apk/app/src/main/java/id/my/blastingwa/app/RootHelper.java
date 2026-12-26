package id.my.blastingwa.app;

import java.io.BufferedReader;
import java.io.DataOutputStream;
import java.io.InputStreamReader;

public class RootHelper {
    private static Boolean cachedRoot = null;

    public static synchronized boolean isRooted() {
        if (cachedRoot != null) return cachedRoot;
        try {
            Process p = Runtime.getRuntime().exec(new String[]{"su", "-c", "id"});
            BufferedReader br = new BufferedReader(new InputStreamReader(p.getInputStream()));
            String line = br.readLine();
            int exit = p.waitFor();
            cachedRoot = (exit == 0 && line != null && line.contains("uid=0"));
        } catch (Exception e) {
            cachedRoot = false;
        }
        return cachedRoot;
    }

    public static boolean runSu(String cmd) {
        try {
            Process p = Runtime.getRuntime().exec("su");
            DataOutputStream os = new DataOutputStream(p.getOutputStream());
            os.writeBytes(cmd + "\n");
            os.writeBytes("exit\n");
            os.flush();
            return p.waitFor() == 0;
        } catch (Exception e) {
            return false;
        }
    }

    public static void toggleAirplaneMode(long pauseMs) {
        runSu("cmd connectivity airplane-mode enable");
        try { Thread.sleep(pauseMs); } catch (InterruptedException ignored) {}
        runSu("cmd connectivity airplane-mode disable");
    }

    public static boolean clearAppData(String pkg) {
        return runSu("pm clear " + pkg);
    }
}
