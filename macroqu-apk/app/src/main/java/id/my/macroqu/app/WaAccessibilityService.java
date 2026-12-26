package id.my.macroqu.app;

import android.accessibilityservice.AccessibilityService;
import android.os.Handler;
import android.os.Looper;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.List;
import java.util.Locale;

public class WaAccessibilityService extends AccessibilityService {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private volatile boolean processingAction = false;

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        BlastBus.accessibilityConnected = true;
        BlastBus.notifyUI();
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        BlastBus.accessibilityConnected = false;
        BlastBus.notifyUI();
    }

    @Override
    public void onInterrupt() {
        BlastBus.accessibilityConnected = false;
        BlastBus.notifyUI();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || event.getPackageName() == null) return;
        String pkg = event.getPackageName().toString();
        if (!BlastBus.isJobWaitingFor(pkg) || processingAction) return;

        BlastConfig cfg = BlastBus.getActiveConfig();
        if (cfg == null) return;

        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return;

        // 1. Account issues -> stop loop immediately
        String issue = findTextMatch(root, cfg.accountIssueTexts);
        if (issue != null) {
            processingAction = true;
            BlastBus.finishJob("account_issue", issue);
            processingAction = false;
            return;
        }

        // 2. Non-WA popup -> click Batal/OK & report non_wa
        String nonWa = findTextMatch(root, cfg.nonWaTexts);
        if (nonWa != null) {
            processingAction = true;
            clickOkButton(root, cfg);
            handler.postDelayed(() -> {
                performGlobalAction(GLOBAL_ACTION_BACK);
                BlastBus.finishJob("non_wa", nonWa);
                processingAction = false;
            }, 600);
            return;
        }

        // 3. Disappearing messages popup -> click "Oke" then continue to Send
        String tempMsg = findTextMatch(root, cfg.tempMsgTexts);
        if (tempMsg != null) {
            AccessibilityNodeInfo okeBtn = findClickableByText(root, cfg.tempMsgBtnTexts);
            if (okeBtn != null && clickNodeOrParent(okeBtn)) {
                processingAction = true;
                BlastBus.log("Auto-klik Oke (pesan sementara).");
                handler.postDelayed(() -> processingAction = false, 600);
                return;
            }
        }

        // 4. Trust prompt -> click "Lanjutkan obrolan" then continue to Send
        String trustMsg = findTextMatch(root, cfg.trustPromptTexts);
        if (trustMsg != null) {
            AccessibilityNodeInfo contBtn = findClickableByText(root, cfg.trustBtnTexts);
            if (contBtn != null && clickNodeOrParent(contBtn)) {
                processingAction = true;
                BlastBus.log("Auto-klik Lanjutkan obrolan.");
                handler.postDelayed(() -> processingAction = false, 600);
                return;
            }
        }

        // 5. Find Send button and click
        AccessibilityNodeInfo sendBtn = findSendButton(root, cfg);
        if (sendBtn != null) {
            processingAction = true;
            boolean clicked = clickNodeOrParent(sendBtn);
            if (clicked) {
                handler.postDelayed(() -> {
                    performGlobalAction(GLOBAL_ACTION_BACK);
                    BlastBus.finishJob("sent", "");
                    processingAction = false;
                }, Math.max(800, cfg.postSendWaitMs));
            } else {
                processingAction = false;
            }
        }
    }

    private String findTextMatch(AccessibilityNodeInfo node, List<String> needles) {
        if (node == null || needles == null || needles.isEmpty()) return null;
        CharSequence t = node.getText();
        CharSequence d = node.getContentDescription();
        String txt = t != null ? t.toString().toLowerCase(Locale.ROOT) : "";
        String desc = d != null ? d.toString().toLowerCase(Locale.ROOT) : "";
        for (String n : needles) {
            if ((!txt.isEmpty() && txt.contains(n)) || (!desc.isEmpty() && desc.contains(n))) {
                return n;
            }
        }
        int count = node.getChildCount();
        for (int i = 0; i < count; i++) {
            String found = findTextMatch(node.getChild(i), needles);
            if (found != null) return found;
        }
        return null;
    }

    private void clickOkButton(AccessibilityNodeInfo root, BlastConfig cfg) {
        AccessibilityNodeInfo okNode = findClickableByText(root, cfg.okTexts);
        if (okNode != null && clickNodeOrParent(okNode)) return;
        for (String resId : cfg.okResIds) {
            List<AccessibilityNodeInfo> list = root.findAccessibilityNodeInfosByViewId(resId);
            if (list != null && !list.isEmpty()) {
                if (clickNodeOrParent(list.get(0))) return;
            }
        }
    }

    private AccessibilityNodeInfo findSendButton(AccessibilityNodeInfo root, BlastConfig cfg) {
        for (String resId : cfg.sendResIds) {
            List<AccessibilityNodeInfo> list = root.findAccessibilityNodeInfosByViewId(resId);
            if (list != null) {
                for (AccessibilityNodeInfo n : list) {
                    if (n != null && n.isVisibleToUser()) return n;
                }
            }
        }
        return findClickableByText(root, cfg.sendTexts);
    }

    private AccessibilityNodeInfo findClickableByText(AccessibilityNodeInfo node, List<String> targets) {
        if (node == null || targets == null) return null;
        if (node.isVisibleToUser()) {
            CharSequence t = node.getText();
            CharSequence d = node.getContentDescription();
            String txt = t != null ? t.toString().trim().toLowerCase(Locale.ROOT) : "";
            String desc = d != null ? d.toString().trim().toLowerCase(Locale.ROOT) : "";
            for (String target : targets) {
                if (txt.equals(target) || desc.equals(target)) {
                    if (node.isClickable()) return node;
                    AccessibilityNodeInfo p = node.getParent();
                    if (p != null && p.isClickable()) return p;
                }
            }
        }
        int count = node.getChildCount();
        for (int i = 0; i < count; i++) {
            AccessibilityNodeInfo found = findClickableByText(node.getChild(i), targets);
            if (found != null) return found;
        }
        return null;
    }

    private boolean clickNodeOrParent(AccessibilityNodeInfo node) {
        AccessibilityNodeInfo cur = node;
        int depth = 0;
        while (cur != null && depth < 4) {
            if (cur.isClickable()) {
                return cur.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            }
            cur = cur.getParent();
            depth++;
        }
        return false;
    }
}
