package id.my.macroqu.app;

import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public class BlastConfig {
    public int waLoadTimeoutMs = 15000;
    public int postSendWaitMs = 1400;
    public List<String> sendResIds = Arrays.asList("com.whatsapp:id/send", "com.whatsapp.w4b:id/send");
    public List<String> okResIds = Arrays.asList("android:id/button1", "android:id/button2", "com.whatsapp:id/ok_button", "com.whatsapp.w4b:id/ok_button");
    public List<String> sendTexts = new ArrayList<>();
    public List<String> okTexts = new ArrayList<>();
    public List<String> nonWaTexts = new ArrayList<>();
    public List<String> accountIssueTexts = new ArrayList<>();
    public List<String> tempMsgTexts = new ArrayList<>();
    public List<String> tempMsgBtnTexts = new ArrayList<>();
    public List<String> trustPromptTexts = new ArrayList<>();
    public List<String> trustBtnTexts = new ArrayList<>();

    public static BlastConfig build(String rawJson, String langMode) {
        BlastConfig cfg = new BlastConfig();

        List<String> idSend = Arrays.asList("kirim", "send");
        List<String> enSend = Arrays.asList("send", "kirim");
        List<String> idOk = Arrays.asList("ok", "oke", "batal", "tutup");
        List<String> enOk = Arrays.asList("ok", "cancel", "close");

        List<String> idNonWa = Arrays.asList(
            "tidak ada di whatsapp", "tidak terdaftar di whatsapp",
            "bukan pengguna whatsapp", "nomor telepon tidak valid",
            "tidak memiliki akun whatsapp", "tidak ditemukan di whatsapp"
        );
        List<String> enNonWa = Arrays.asList(
            "isn't on whatsapp", "is not on whatsapp",
            "not registered on whatsapp", "phone number shared via url is invalid",
            "does not have a whatsapp account"
        );

        List<String> idIssue = Arrays.asList(
            "akun sedang ditinjau", "akun sedang di tinjau",
            "akun ini tidak bisa menggunakan whatsapp",
            "akun anda dibatasi", "saat ini, anda tidak bisa memulai chat baru",
            "akun ini tidak diizinkan", "akun ini tidak lagi diizinkan",
            "diblokir", "verifikasi nomor", "masukkan nomor telepon anda", "sesi anda telah berakhir"
        );
        List<String> enIssue = Arrays.asList(
            "your account is under review", "account is under review",
            "this account cannot use whatsapp", "this account can no longer use whatsapp",
            "your account is restricted", "you can't start new chats",
            "this account is not allowed", "banned",
            "verify your phone number", "enter your phone number"
        );

        List<String> idTemp = Arrays.asList("pesan sementara dinyalakan di chat ini", "pesan sementara dinyalakan");
        List<String> enTemp = Arrays.asList("disappearing messages", "turned on disappearing messages");
        List<String> idTempBtn = Arrays.asList("oke", "ok", "mengerti");
        List<String> enTempBtn = Arrays.asList("ok", "got it");

        List<String> idTrust = Arrays.asList("apakah anda percaya orang ini", "apakah anda memercayai");
        List<String> enTrust = Arrays.asList("do you trust this person", "trust this contact");
        List<String> idTrustBtn = Arrays.asList("lanjutkan obrolan", "lanjutkan", "lanjut");
        List<String> enTrustBtn = Arrays.asList("continue to chat", "continue");

        try {
            if (rawJson != null && !rawJson.isEmpty()) {
                JSONObject obj = new JSONObject(rawJson);
                if (obj.has("wa_load_timeout_ms")) cfg.waLoadTimeoutMs = obj.optInt("wa_load_timeout_ms", 15000);
                if (obj.has("post_send_wait_ms")) cfg.postSendWaitMs = obj.optInt("post_send_wait_ms", 1400);
                if (obj.has("send_res_ids")) cfg.sendResIds = toList(obj.optJSONArray("send_res_ids"), cfg.sendResIds);
                if (obj.has("ok_res_ids")) cfg.okResIds = toList(obj.optJSONArray("ok_res_ids"), cfg.okResIds);
                JSONObject kw = obj.optJSONObject("keywords");
                if (kw != null) {
                    JSONObject idObj = kw.optJSONObject("id");
                    JSONObject enObj = kw.optJSONObject("en");
                    if (idObj != null) {
                        idSend = toList(idObj.optJSONArray("send_texts"), idSend);
                        idOk = toList(idObj.optJSONArray("ok_texts"), idOk);
                        idNonWa = toList(idObj.optJSONArray("non_wa_texts"), idNonWa);
                        idIssue = toList(idObj.optJSONArray("account_issue_texts"), idIssue);
                        idTemp = toList(idObj.optJSONArray("temp_msg_texts"), idTemp);
                        idTempBtn = toList(idObj.optJSONArray("temp_msg_btn_texts"), idTempBtn);
                        idTrust = toList(idObj.optJSONArray("trust_prompt_texts"), idTrust);
                        idTrustBtn = toList(idObj.optJSONArray("trust_btn_texts"), idTrustBtn);
                    }
                    if (enObj != null) {
                        enSend = toList(enObj.optJSONArray("send_texts"), enSend);
                        enOk = toList(enObj.optJSONArray("ok_texts"), enOk);
                        enNonWa = toList(enObj.optJSONArray("non_wa_texts"), enNonWa);
                        enIssue = toList(enObj.optJSONArray("account_issue_texts"), enIssue);
                        enTemp = toList(enObj.optJSONArray("temp_msg_texts"), enTemp);
                        enTempBtn = toList(enObj.optJSONArray("temp_msg_btn_texts"), enTempBtn);
                        enTrust = toList(enObj.optJSONArray("trust_prompt_texts"), enTrust);
                        enTrustBtn = toList(enObj.optJSONArray("trust_btn_texts"), enTrustBtn);
                    }
                }
            }
        } catch (Exception ignored) {}

        if ("id".equals(langMode)) {
            cfg.sendTexts.addAll(idSend);
            cfg.okTexts.addAll(idOk);
            cfg.nonWaTexts.addAll(idNonWa);
            cfg.accountIssueTexts.addAll(idIssue);
            cfg.tempMsgTexts.addAll(idTemp);
            cfg.tempMsgBtnTexts.addAll(idTempBtn);
            cfg.trustPromptTexts.addAll(idTrust);
            cfg.trustBtnTexts.addAll(idTrustBtn);
        } else if ("en".equals(langMode)) {
            cfg.sendTexts.addAll(enSend);
            cfg.okTexts.addAll(enOk);
            cfg.nonWaTexts.addAll(enNonWa);
            cfg.accountIssueTexts.addAll(enIssue);
            cfg.tempMsgTexts.addAll(enTemp);
            cfg.tempMsgBtnTexts.addAll(enTempBtn);
            cfg.trustPromptTexts.addAll(enTrust);
            cfg.trustBtnTexts.addAll(enTrustBtn);
        } else {
            cfg.sendTexts.addAll(idSend); cfg.sendTexts.addAll(enSend);
            cfg.okTexts.addAll(idOk); cfg.okTexts.addAll(enOk);
            cfg.nonWaTexts.addAll(idNonWa); cfg.nonWaTexts.addAll(enNonWa);
            cfg.accountIssueTexts.addAll(idIssue); cfg.accountIssueTexts.addAll(enIssue);
            cfg.tempMsgTexts.addAll(idTemp); cfg.tempMsgTexts.addAll(enTemp);
            cfg.tempMsgBtnTexts.addAll(idTempBtn); cfg.tempMsgBtnTexts.addAll(enTempBtn);
            cfg.trustPromptTexts.addAll(idTrust); cfg.trustPromptTexts.addAll(enTrust);
            cfg.trustBtnTexts.addAll(idTrustBtn); cfg.trustBtnTexts.addAll(enTrustBtn);
        }
        return cfg;
    }

    private static List<String> toList(JSONArray arr, List<String> fallback) {
        if (arr == null || arr.length() == 0) return fallback;
        List<String> out = new ArrayList<>();
        for (int i = 0; i < arr.length(); i++) {
            String s = arr.optString(i, "").trim().toLowerCase();
            if (!s.isEmpty()) out.add(s);
        }
        return out.isEmpty() ? fallback : out;
    }
}
