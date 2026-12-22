"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AuthGate } from "@/components/AuthGate";
import { Nav } from "@/components/Nav";
import { api, authHeaders } from "@/lib/api";
import { readOverlayCache, writeOverlayCache } from "@/lib/overlay-cache";
import { userCacheKey } from "@/lib/session";

type SoundPreset = "none" | "chime" | "pop" | "bell" | "success";

type OverlaySettings = {
  streamerKey: string;
  position: "Center" | "Top" | "Bottom";
  durationSeconds: number;
  alertImageUrl?: string;
  customSoundUrl?: string;
  ttsEnabled: boolean;
  ttsVoice: "female" | "male";
  soundPreset: SoundPreset;
  streamlabsAlertBoxEnabled: boolean;
  streamlabsConnected: boolean;
  streamlabsUsername?: string;
  widgetHtml: string;
  widgetCss: string;
  widgetJs: string;
  goalTitle: string;
  goalTargetAmount: number;
  goalStartDate: string;
  goalEndDate: string;
  goalResetAt: string;
  goalHtml: string;
  goalCss: string;
  goalJs: string;
};

type TestAlert = {
  donorName: string;
  amount: number;
  message: string;
};

type SaveStatus = {
  type: "success" | "error";
  title: string;
  message: string;
};

const MAX_ALERT_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_ALERT_SOUND_BYTES = 3 * 1024 * 1024;

const THAI_DIGITS = [
  "\u0e28\u0e39\u0e19\u0e22\u0e4c",
  "\u0e2b\u0e19\u0e36\u0e48\u0e07",
  "\u0e2a\u0e2d\u0e07",
  "\u0e2a\u0e32\u0e21",
  "\u0e2a\u0e35\u0e48",
  "\u0e2b\u0e49\u0e32",
  "\u0e2b\u0e01",
  "\u0e40\u0e08\u0e47\u0e14",
  "\u0e41\u0e1b\u0e14",
  "\u0e40\u0e01\u0e49\u0e32",
];
const THAI_UNITS = ["", "\u0e2a\u0e34\u0e1a", "\u0e23\u0e49\u0e2d\u0e22", "\u0e1e\u0e31\u0e19", "\u0e2b\u0e21\u0e37\u0e48\u0e19", "\u0e41\u0e2a\u0e19"];
const THAI_MILLION = "\u0e25\u0e49\u0e32\u0e19";
const THAI_YI = "\u0e22\u0e35\u0e48";
const THAI_ET = "\u0e40\u0e2d\u0e47\u0e14";
const THAI_BAHT = "\u0e1a\u0e32\u0e17";
const THAI_ANONYMOUS = "\u0e1a\u0e38\u0e04\u0e04\u0e25\u0e19\u0e34\u0e23\u0e19\u0e32\u0e21";
const THAI_DONATE = "\u0e42\u0e14\u0e40\u0e19\u0e17";
const THAI_SAVE_OK = "\u0e1a\u0e31\u0e19\u0e17\u0e36\u0e01 Overlay \u0e41\u0e25\u0e49\u0e27";
const THAI_RESET_OK = "\u0e2a\u0e23\u0e49\u0e32\u0e07 Overlay URL \u0e43\u0e2b\u0e21\u0e48\u0e41\u0e25\u0e49\u0e27";
const THAI_RESET_ERROR = "\u0e23\u0e35\u0e40\u0e0b\u0e47\u0e15 Overlay URL \u0e44\u0e21\u0e48\u0e2a\u0e33\u0e40\u0e23\u0e47\u0e08 \u0e01\u0e23\u0e38\u0e13\u0e32\u0e25\u0e2d\u0e07 Login \u0e43\u0e2b\u0e21\u0e48\u0e2b\u0e23\u0e37\u0e2d\u0e15\u0e23\u0e27\u0e08 backend";
const THAI_SU_SU = "\u0e2a\u0e39\u0e49\u0e46\u0e19\u0e30\u0e04\u0e23\u0e31\u0e1a";
const THAI_FUN = "\u0e27\u0e31\u0e19\u0e19\u0e35\u0e49\u0e2a\u0e19\u0e38\u0e01\u0e21\u0e32\u0e01\u0e04\u0e23\u0e31\u0e1a";

const soundOptions: Array<{ value: SoundPreset; label: string }> = [
  { value: "none", label: "\u0e44\u0e21\u0e48\u0e21\u0e35\u0e40\u0e2a\u0e35\u0e22\u0e07" },
  { value: "chime", label: "Chime" },
  { value: "pop", label: "Pop" },
  { value: "bell", label: "Bell" },
  { value: "success", label: "Success" },
];

const defaultWidgetHtml = `<div class="tiphouse-alert">
  {{imageHtml}}
  <div class="tiphouse-name">{{donorName}}</div>
  <div class="tiphouse-amount">\u0e42\u0e14\u0e40\u0e19\u0e17 {{amountBaht}}</div>
  <div class="tiphouse-message">{{message}}</div>
</div>`;

const defaultWidgetCss = `.tiphouse-alert {
  display: grid;
  place-items: center;
  gap: 12px;
  text-align: center;
  color: #ffffff;
  font-family: Arial, sans-serif;
  text-shadow: 0 0 18px rgba(56, 226, 194, .85);
}
.tiphouse-name {
  font-size: 44px;
  font-weight: 900;
}
.tiphouse-image {
  width: 120px;
  height: 120px;
  object-fit: contain;
  margin-bottom: 6px;
}
.tiphouse-amount {
  font-size: 34px;
  font-weight: 800;
  color: #7ef7cf;
}
.tiphouse-message {
  font-size: 28px;
  font-weight: 700;
}`;

const defaultWidgetJs = `const alertBox = root.querySelector(".tiphouse-alert");
if (alertBox) {
  alertBox.animate([
    { opacity: 0, transform: "translateY(24px) scale(.96)" },
    { opacity: 1, transform: "translateY(0) scale(1)" }
  ], { duration: 450, easing: "ease-out", fill: "both" });
}`;

const defaultGoalHtml = `<div class="tiphouse-goal">
  <div class="goal-title">{{goalTitle}}</div>
  <div class="goal-track">
    <div class="goal-fill" style="width: {{progressPercent}}%"></div>
    <div class="goal-label">{{currentAmountBaht}} ({{progressPercent}}%)</div>
  </div>
  <div class="goal-range">
    <span>฿0</span>
    <span>{{targetAmountBaht}}</span>
  </div>
</div>`;

const defaultGoalCss = `.tiphouse-goal {
  width: min(960px, 92vw);
  color: #ffffff;
  font-family: Arial, sans-serif;
  text-align: center;
  text-shadow: 0 0 14px rgba(0, 0, 0, .55);
}
.goal-title {
  font-size: 28px;
  font-weight: 900;
  margin-bottom: 14px;
}
.goal-track {
  position: relative;
  overflow: hidden;
  height: 48px;
  border: 2px solid rgba(255,255,255,.35);
  border-radius: 8px;
  background: linear-gradient(#cfcfcf, #797979);
  box-shadow: inset 0 0 16px rgba(0,0,0,.55);
}
.goal-fill {
  height: 100%;
  background: linear-gradient(90deg, #32d56f, #20b8f1);
}
.goal-label {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 24px;
  font-weight: 900;
}
.goal-range {
  display: flex;
  justify-content: space-between;
  font-size: 24px;
  font-weight: 900;
}`;

const defaultGoalJs = `const bar = root.querySelector(".goal-fill");
if (bar) {
  bar.animate([
    { width: "0%" },
    { width: "{{progressPercent}}%" }
  ], { duration: 700, easing: "ease-out", fill: "both" });
}`;

function dateInputValue(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function todayDateInputValue() {
  return dateInputValue(new Date());
}

function defaultGoalEndDate() {
  const date = new Date();
  date.setFullYear(date.getFullYear() + 1);
  return dateInputValue(date);
}

const defaultSettings: OverlaySettings = {
  streamerKey: "",
  position: "Center",
  durationSeconds: 7,
  alertImageUrl: "",
  customSoundUrl: "",
  ttsEnabled: true,
  ttsVoice: "female",
  soundPreset: "chime",
  streamlabsAlertBoxEnabled: false,
  streamlabsConnected: false,
  widgetHtml: defaultWidgetHtml,
  widgetCss: defaultWidgetCss,
  widgetJs: defaultWidgetJs,
  goalTitle: "Donate Goal",
  goalTargetAmount: 10000,
  goalStartDate: todayDateInputValue(),
  goalEndDate: defaultGoalEndDate(),
  goalResetAt: "",
  goalHtml: defaultGoalHtml,
  goalCss: defaultGoalCss,
  goalJs: defaultGoalJs,
};

const testAlerts: TestAlert[] = [
  { donorName: "Mint", amount: 50, message: THAI_SU_SU },
  { donorName: "Alex", amount: 120, message: "Keep going, your stream is awesome!" },
  { donorName: "Anonymous", amount: 300, message: THAI_FUN },
  { donorName: "Nina", amount: 99, message: "Love your content!" },
];

function randomTestAlert() {
  return testAlerts[Math.floor(Math.random() * testAlerts.length)];
}

function thaiNumber(value: number): string {
  const number = Math.floor(Math.abs(value));
  if (number === 0) return THAI_DIGITS[0];
  if (number >= 1000000) {
    const million = Math.floor(number / 1000000);
    const rest = number % 1000000;
    return `${thaiNumber(million)}${THAI_MILLION}${rest ? thaiNumber(rest) : ""}`;
  }
  const chars = String(number).split("").map(Number);
  return chars.map((digit, index) => {
    if (digit === 0) return "";
    const place = chars.length - index - 1;
    if (place === 1 && digit === 1) return THAI_UNITS[place];
    if (place === 1 && digit === 2) return `${THAI_YI}${THAI_UNITS[place]}`;
    if (place === 0 && digit === 1 && chars.length > 1) return THAI_ET;
    return `${THAI_DIGITS[digit]}${THAI_UNITS[place]}`;
  }).join("");
}

function normalizeOverlay(data: any, fallback: OverlaySettings = defaultSettings): OverlaySettings {
  return {
    ...fallback,
    streamerKey: data?.streamerKey ?? fallback.streamerKey,
    position: data?.animation?.position ?? fallback.position,
    durationSeconds: data?.animation?.durationSeconds ?? data?.animation?.duration ?? fallback.durationSeconds,
    alertImageUrl: data?.theme?.alertImageUrl ?? data?.alertImageUrl ?? fallback.alertImageUrl,
    customSoundUrl: data?.soundUrl ?? data?.theme?.customSoundUrl ?? data?.customSoundUrl ?? fallback.customSoundUrl,
    ttsEnabled: data?.ttsEnabled ?? fallback.ttsEnabled,
    ttsVoice: data?.theme?.ttsVoice ?? fallback.ttsVoice,
    soundPreset: data?.theme?.soundPreset ?? fallback.soundPreset,
    streamlabsAlertBoxEnabled: data?.theme?.streamlabs?.alertBoxEnabled ?? fallback.streamlabsAlertBoxEnabled,
    streamlabsConnected: data?.theme?.streamlabs?.connected ?? fallback.streamlabsConnected,
    streamlabsUsername: data?.theme?.streamlabs?.username ?? fallback.streamlabsUsername,
    widgetHtml: data?.theme?.widgetHtml ?? data?.widgetHtml ?? fallback.widgetHtml,
    widgetCss: data?.theme?.widgetCss ?? data?.widgetCss ?? fallback.widgetCss,
    widgetJs: data?.theme?.widgetJs ?? data?.widgetJs ?? fallback.widgetJs,
    goalTitle: data?.theme?.donateGoal?.title ?? data?.goalTitle ?? fallback.goalTitle,
    goalTargetAmount: data?.theme?.donateGoal?.targetAmount ?? data?.goalTargetAmount ?? fallback.goalTargetAmount,
    goalStartDate: data?.theme?.donateGoal?.startDate ?? data?.goalStartDate ?? fallback.goalStartDate,
    goalEndDate: data?.theme?.donateGoal?.endDate ?? data?.goalEndDate ?? fallback.goalEndDate,
    goalResetAt: data?.theme?.donateGoal?.resetAt ?? data?.goalResetAt ?? fallback.goalResetAt,
    goalHtml: data?.theme?.donateGoal?.html ?? data?.goalHtml ?? fallback.goalHtml,
    goalCss: data?.theme?.donateGoal?.css ?? data?.goalCss ?? fallback.goalCss,
    goalJs: data?.theme?.donateGoal?.js ?? data?.goalJs ?? fallback.goalJs,
  };
}

function fillTemplate(value: string, alert: TestAlert) {
  const donorName = alert.donorName === "Anonymous" ? THAI_ANONYMOUS : alert.donorName;
  const replacements: Record<string, string> = {
    donorName,
    amount: String(alert.amount),
    amountBaht: `${thaiNumber(alert.amount)}${THAI_BAHT}`,
    message: alert.message,
    imageUrl: "",
    imageHtml: "",
  };
  return Object.entries(replacements).reduce((result, [key, replacement]) => result.replaceAll(`{{${key}}}`, replacement), value);
}

function overlayPayload(settings: OverlaySettings, options: { includeMedia?: boolean } = {}) {
  const mediaFields = options.includeMedia
    ? {
        alertImageUrl: settings.alertImageUrl,
        customSoundUrl: settings.customSoundUrl,
      }
    : {};
  return {
    ...(options.includeMedia ? { soundUrl: settings.customSoundUrl || "" } : {}),
    streamerKey: settings.streamerKey,
    ttsEnabled: settings.ttsEnabled,
    theme: {
      ttsVoice: settings.ttsVoice,
      soundPreset: settings.soundPreset,
      ...mediaFields,
      streamlabs: {
        connected: settings.streamlabsConnected,
        alertBoxEnabled: settings.streamlabsAlertBoxEnabled,
        username: settings.streamlabsUsername,
      },
      widgetHtml: settings.widgetHtml,
      widgetCss: settings.widgetCss,
      widgetJs: settings.widgetJs,
      donateGoal: {
        title: settings.goalTitle,
        targetAmount: settings.goalTargetAmount,
        startDate: settings.goalStartDate,
        endDate: settings.goalEndDate,
        resetAt: settings.goalResetAt || undefined,
        html: settings.goalHtml,
        css: settings.goalCss,
        js: settings.goalJs,
      },
    },
    animation: { position: settings.position, durationSeconds: settings.durationSeconds },
  };
}

function fillGoalTemplate(value: string, settings: OverlaySettings, currentAmount = 100) {
  const targetAmount = Math.max(1, Number(settings.goalTargetAmount || 1));
  const progressPercent = Math.min(100, Math.round((currentAmount / targetAmount) * 100));
  const replacements: Record<string, string> = {
    goalTitle: settings.goalTitle,
    currentAmount: String(currentAmount),
    currentAmountBaht: `฿${currentAmount.toLocaleString("th-TH")}`,
    targetAmount: String(targetAmount),
    targetAmountBaht: `฿${targetAmount.toLocaleString("th-TH")}`,
    progressPercent: String(progressPercent),
    overAmount: String(Math.max(0, currentAmount - targetAmount)),
  };
  return Object.entries(replacements).reduce((result, [key, replacement]) => result.replaceAll(`{{${key}}}`, replacement), value);
}

function previewDoc(settings: OverlaySettings, alert: TestAlert) {
  const imageHtml = settings.alertImageUrl ? `<img class="tiphouse-image" src="${settings.alertImageUrl}" alt="" />` : "";
  const replacements = settings.widgetHtml.replaceAll("{{imageUrl}}", settings.alertImageUrl ?? "").replaceAll("{{imageHtml}}", imageHtml);
  return `<!doctype html><html><head><style>html,body{margin:0;background:#000;min-height:100%;display:grid;place-items:center}${fillTemplate(settings.widgetCss, alert)}</style></head><body>${fillTemplate(replacements, alert)}<script>${fillTemplate(settings.widgetJs, alert)}</script></body></html>`;
}

function goalPreviewDoc(settings: OverlaySettings) {
  const currentAmount = Math.max(100, Math.round(settings.goalTargetAmount * 0.42));
  return `<!doctype html><html><head><style>html,body{margin:0;background:#2e2e2e;min-height:100%;display:grid;place-items:center}${fillGoalTemplate(settings.goalCss, settings, currentAmount)}</style></head><body>${fillGoalTemplate(settings.goalHtml, settings, currentAmount)}<script>${fillGoalTemplate(settings.goalJs, settings, currentAmount)}</script></body></html>`;
}

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function OverlaySettingsPage() {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [saveStatus, setSaveStatus] = useState<SaveStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<OverlaySettings>(defaultSettings);
  const [alertImageDirty, setAlertImageDirty] = useState(false);
  const [soundDirty, setSoundDirty] = useState(false);
  const [previewAlert, setPreviewAlert] = useState<TestAlert>(randomTestAlert);
  const overlayUrl = `${process.env.NEXT_PUBLIC_FRONTEND_URL ?? "https://yourdomain.com"}/overlay/${settings.streamerKey || "loading"}`;
  const previewUrl = `/overlay/${settings.streamerKey}?preview=1&donor=${encodeURIComponent(previewAlert.donorName)}&amount=${previewAlert.amount}&message=${encodeURIComponent(previewAlert.message)}`;
  const goalOverlayUrl = `${process.env.NEXT_PUBLIC_FRONTEND_URL ?? "https://yourdomain.com"}/overlay/${settings.streamerKey || "loading"}?widget=goal`;
  const previewSrcDoc = useMemo(() => previewDoc(settings, previewAlert), [settings, previewAlert]);
  const goalPreviewSrcDoc = useMemo(() => goalPreviewDoc(settings), [settings]);
  const [activeTab, setActiveTab] = useState<"alert" | "goal">("alert");

  useEffect(() => {
    if (window.location.search.includes("streamlabs=connected")) {
      setNotice("เชื่อมต่อ Streamlabs สำเร็จ");
      window.history.replaceState({}, "", window.location.pathname);
    }

    const cached = readOverlayCache<Record<string, unknown>>(userCacheKey("overlay_settings"));
    if (cached) setSettings(normalizeOverlay(cached));

    api.get("/settings/overlay", { headers: authHeaders() }).then((res) => {
      const next = normalizeOverlay(res.data);
      setSettings(next);
      writeOverlayCache(userCacheKey("overlay_settings"), next);
      writeOverlayCache(`tiphouse_overlay_settings:${next.streamerKey}`, next);
    }).catch(() => undefined);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaveStatus(null);
    setSaving(true);
    try {
      const { data } = await api.patch("/settings/overlay", overlayPayload(settings, { includeMedia: alertImageDirty || soundDirty }), { headers: authHeaders() });
      const next = normalizeOverlay(data, settings);
      setSettings(next);
      setAlertImageDirty(false);
      setSoundDirty(false);
      writeOverlayCache(userCacheKey("overlay_settings"), next);
      writeOverlayCache(`tiphouse_overlay_settings:${next.streamerKey}`, next);
      setNotice(THAI_SAVE_OK);
      setSaveStatus({
        type: "success",
        title: "บันทึกสำเร็จ",
        message: "ระบบบันทึกการตั้งค่า Overlay ลงฐานข้อมูลเรียบร้อยแล้ว",
      });
    } catch (cause) {
      const message = (cause as { response?: { data?: { message?: string | string[] } }; message?: string })?.response?.data?.message;
      const detail = Array.isArray(message) ? message.join(", ") : message ?? (cause as Error)?.message ?? "กรุณาตรวจสอบข้อมูลหรือ backend";
      setError(detail);
      setSaveStatus({ type: "error", title: "บันทึกไม่สำเร็จ", message: detail });
    } finally {
      setSaving(false);
    }
  }

  async function saveDonateGoalSettings(nextSettings: OverlaySettings, successMessage: string) {
    setError("");
    setNotice("");
    setSaveStatus(null);
    setSaving(true);
    try {
      const { data } = await api.patch("/settings/overlay", overlayPayload(nextSettings, { includeMedia: false }), { headers: authHeaders() });
      const next = normalizeOverlay(data, nextSettings);
      setSettings(next);
      writeOverlayCache(userCacheKey("overlay_settings"), next);
      writeOverlayCache(`tiphouse_overlay_settings:${next.streamerKey}`, next);
      setNotice(successMessage);
      setSaveStatus({
        type: "success",
        title: "บันทึกสำเร็จ",
        message: successMessage,
      });
    } catch (cause) {
      const message = (cause as { response?: { data?: { message?: string | string[] } }; message?: string })?.response?.data?.message;
      const detail = Array.isArray(message) ? message.join(", ") : message ?? (cause as Error)?.message ?? "กรุณาตรวจสอบข้อมูลหรือ backend";
      setError(detail);
      setSaveStatus({ type: "error", title: "บันทึกไม่สำเร็จ", message: detail });
    } finally {
      setSaving(false);
    }
  }

  async function resetDonateGoal() {
    await saveDonateGoalSettings(
      { ...settings, goalResetAt: new Date().toISOString() },
      "Reset Goal แล้ว ยอดในหลอดจะเริ่มนับจาก 0 โดยยังเก็บ Setting เดิมไว้",
    );
  }

  async function endDonateGoal() {
    await saveDonateGoalSettings(
      {
        ...settings,
        goalTitle: defaultSettings.goalTitle,
        goalTargetAmount: defaultSettings.goalTargetAmount,
        goalStartDate: todayDateInputValue(),
        goalEndDate: defaultGoalEndDate(),
        goalResetAt: "",
        goalHtml: defaultGoalHtml,
        goalCss: defaultGoalCss,
        goalJs: defaultGoalJs,
      },
      "End Goal แล้ว ระบบล้างค่า Donate Goal กลับเป็นค่าเริ่มต้น",
    );
  }

  async function resetOverlayUrl() {
    setError("");
    setNotice("");
    try {
      const { data } = await api.post("/settings/overlay/reset-url", {}, { headers: authHeaders() });
      const next = normalizeOverlay(data, settings);
      if (!next.streamerKey || next.streamerKey === settings.streamerKey) {
        throw new Error("Overlay token did not change");
      }
      setSettings(next);
      localStorage.removeItem(`tiphouse_overlay_settings:${settings.streamerKey}`);
      writeOverlayCache(userCacheKey("overlay_settings"), next);
      writeOverlayCache(`tiphouse_overlay_settings:${next.streamerKey}`, next);
      setNotice(THAI_RESET_OK);
    } catch {
      setError(THAI_RESET_ERROR);
    }
  }

  async function testOverlay() {
    if (!settings.streamerKey) {
      setError("ยังไม่มี Overlay URL กรุณารอโหลดข้อมูลหรือกด Reset Overlay URL");
      return;
    }
    const nextAlert = randomTestAlert();
    setPreviewAlert(nextAlert);
    writeOverlayCache(`tiphouse_overlay_settings:${settings.streamerKey}`, settings);
    try {
      const { data } = await api.post("/settings/overlay/test", {
        ...overlayPayload(settings, { includeMedia: alertImageDirty || soundDirty }),
        testDonorName: nextAlert.donorName,
        testAmount: String(nextAlert.amount),
        testMessage: nextAlert.message,
      }, { headers: authHeaders() });
      if (!data?.ok) throw new Error(data?.reason ?? "Alert delivery failed");
      if (data.provider === "streamlabs") {
        setNotice("ส่ง Alert ทดสอบไปยัง Streamlabs แล้ว");
      } else if (data.fallbackReason) {
        setNotice("ส่งทดสอบ Overlay ของ BunniesCH Tip แล้ว");
      } else {
        setNotice("ส่งทดสอบ Overlay ของ BunniesCH Tip แล้ว");
      }
    } catch (cause) {
      const message = (cause as { response?: { data?: { message?: string | string[] } }; message?: string })?.response?.data?.message;
      setError(Array.isArray(message)
        ? message.join(", ")
        : message ?? (cause as Error)?.message ?? "ส่งทดสอบ Overlay ไม่สำเร็จ");
    }
  }

  async function onAlertImageSelected(file?: File) {
    if (!file) return;
    if (file.size > MAX_ALERT_IMAGE_BYTES) {
      setSaveStatus({ type: "error", title: "ไฟล์รูปใหญ่เกินไป", message: "กรุณาใช้ไฟล์รูปขนาดไม่เกิน 2MB" });
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      setSettings((current) => ({ ...current, alertImageUrl: dataUrl }));
      setAlertImageDirty(true);
    } catch {
      setSaveStatus({ type: "error", title: "อ่านไฟล์รูปไม่สำเร็จ", message: "กรุณาเลือกไฟล์รูปใหม่อีกครั้ง" });
    }
  }

  async function onSoundSelected(file?: File) {
    if (!file) return;
    if (file.size > MAX_ALERT_SOUND_BYTES) {
      setSaveStatus({ type: "error", title: "ไฟล์เสียงใหญ่เกินไป", message: "กรุณาใช้ไฟล์เสียงขนาดไม่เกิน 3MB" });
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      setSettings((current) => ({ ...current, customSoundUrl: dataUrl, soundPreset: "none" }));
      setSoundDirty(true);
    } catch {
      setSaveStatus({ type: "error", title: "อ่านไฟล์เสียงไม่สำเร็จ", message: "กรุณาเลือกไฟล์เสียงใหม่อีกครั้ง" });
    }
  }

  return (
    <AuthGate>
      <Nav />
      {saveStatus && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 px-4">
          <section className="card w-full max-w-md p-6 text-center">
            <span className={`badge ${saveStatus.type === "success" ? "text-mint" : "text-coral"}`}>
              {saveStatus.type === "success" ? "SUCCESS" : "ERROR"}
            </span>
            <h2 className="mt-3 text-3xl font-black">{saveStatus.title}</h2>
            <p className="mt-2 text-white/65">{saveStatus.message}</p>
            <button className="btn mt-5" type="button" onClick={() => setSaveStatus(null)}>ปิด</button>
          </section>
        </div>
      )}
      <main className="mx-auto w-[min(1100px,calc(100%-2rem))] py-10">
        <p className="font-bold text-mint">Browser Source</p>
        <h1 className="mt-3 text-5xl font-black">ตั้งค่า Overlay</h1>
        <div className="mt-8 flex flex-wrap gap-2">
          <button className={`btn ${activeTab === "alert" ? "btn-primary" : ""}`} type="button" onClick={() => setActiveTab("alert")}>ตั้งค่า Overlay</button>
          <button className={`btn ${activeTab === "goal" ? "btn-primary" : ""}`} type="button" onClick={() => setActiveTab("goal")}>ตั้งค่า Donate Goal</button>
        </div>
        <section className="mt-5 grid gap-5 lg:grid-cols-[1fr_.8fr]">
          <form onSubmit={submit} className={`card gap-4 p-5 ${activeTab === "alert" ? "grid" : "hidden"}`}>
            <label>Overlay URL<input className="input mt-2" readOnly value={overlayUrl} /></label>
            <button className="btn" type="button" onClick={resetOverlayUrl}>Reset Overlay URL</button>
            <p className="text-sm text-white/55">URL นี้สุ่มเฉพาะ Account ของคุณและระบบตรวจไม่ให้ซ้ำกับ User คนอื่น</p>
            <label>ตำแหน่ง<select className="input mt-2" name="position" value={settings.position} onChange={(event) => setSettings({ ...settings, position: event.target.value as OverlaySettings["position"] })}><option>Center</option><option>Top</option><option>Bottom</option></select></label>
            <label>ระยะเวลาแสดงผล Overlay (วินาที)<input className="input mt-2" name="durationSeconds" type="number" min="3" max="30" value={settings.durationSeconds} onChange={(event) => setSettings({ ...settings, durationSeconds: Number(event.target.value) })} required /></label>
            <label>รูปภาพ Alert Overlay<input className="input mt-2" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event) => onAlertImageSelected(event.target.files?.[0])} /></label>
            <p className="text-sm text-white/55">แนะนำรูปโปร่งใส 512x512 px หรือ GIF สี่เหลี่ยม เพื่อแสดงเหนือชื่อผู้โดเนท</p>
            {settings.alertImageUrl && <button className="btn" type="button" onClick={() => { setSettings({ ...settings, alertImageUrl: "" }); setAlertImageDirty(true); }}>ลบรูป Alert</button>}
            <label>เสียงแจ้งเตือน<select className="input mt-2" name="soundPreset" value={settings.soundPreset} onChange={(event) => setSettings({ ...settings, soundPreset: event.target.value as SoundPreset })}>{soundOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
            <label>แนบไฟล์เสียง Alert<input className="input mt-2" type="file" accept="audio/mpeg,audio/wav,audio/ogg,audio/mp3" onChange={(event) => onSoundSelected(event.target.files?.[0])} /></label>
            <p className="text-sm text-white/55">{settings.customSoundUrl ? "ใช้ไฟล์เสียงที่แนบไว้ ระบบจะเล่นก่อน TTS" : "ถ้าไม่แนบไฟล์ ระบบจะใช้เสียงจาก Dropdown"}</p>
            {settings.customSoundUrl && <button className="btn" type="button" onClick={() => { setSettings({ ...settings, customSoundUrl: "" }); setSoundDirty(true); }}>ลบไฟล์เสียง</button>}
            <label>เสียง TTS<select className="input mt-2" name="ttsVoice" value={settings.ttsVoice} onChange={(event) => setSettings({ ...settings, ttsVoice: event.target.value as OverlaySettings["ttsVoice"] })}><option value="female">ผู้หญิง</option><option value="male">ผู้ชาย</option></select></label>
            <label className="flex gap-2 text-white/70"><input name="ttsEnabled" type="checkbox" checked={settings.ttsEnabled} onChange={(event) => setSettings({ ...settings, ttsEnabled: event.target.checked })} /> เปิด TTS</label>
            <label className="flex gap-2 text-white/70"><input name="streamlabsAlertBoxEnabled" type="checkbox" checked={settings.streamlabsAlertBoxEnabled} onChange={(event) => setSettings({ ...settings, streamlabsAlertBoxEnabled: event.target.checked })} /> ใช้ Alert ของ Streamlabs</label>
            <label>HTML<textarea className="input mt-2 min-h-40 font-mono text-sm" name="widgetHtml" value={settings.widgetHtml} onChange={(event) => setSettings({ ...settings, widgetHtml: event.target.value })} /></label>
            <label>CSS<textarea className="input mt-2 min-h-52 font-mono text-sm" name="widgetCss" value={settings.widgetCss} onChange={(event) => setSettings({ ...settings, widgetCss: event.target.value })} /></label>
            <label>JS<textarea className="input mt-2 min-h-36 font-mono text-sm" name="widgetJs" value={settings.widgetJs} onChange={(event) => setSettings({ ...settings, widgetJs: event.target.value })} /></label>
            {notice && <p className="text-mint">{notice}</p>}
            {error && <p className="text-coral">{error}</p>}
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? "กำลังบันทึก..." : "บันทึก Overlay"}</button>
            <button className="btn" type="button" onClick={testOverlay}>ทดสอบ Overlay</button>
            <Link className="btn" href={previewUrl} target="_blank">เปิด Overlay</Link>
          </form>
          <div className={`card place-items-center p-5 ${activeTab === "alert" ? "grid" : "hidden"}`}>
            <iframe className="min-h-80 w-full rounded-lg border border-white/10 bg-transparent" sandbox="allow-scripts" srcDoc={previewSrcDoc} title="Overlay preview" />
          </div>
          <form onSubmit={submit} className={`card gap-4 p-5 ${activeTab === "goal" ? "grid" : "hidden"}`}>
            <label>Donate Goal URL<input className="input mt-2" readOnly value={goalOverlayUrl} /></label>
            <label>ชื่อ Goal<input className="input mt-2" value={settings.goalTitle} onChange={(event) => setSettings({ ...settings, goalTitle: event.target.value })} /></label>
            <div className="grid gap-4 md:grid-cols-2">
              <label>วันที่เริ่ม<input className="input mt-2" type="date" value={settings.goalStartDate} onChange={(event) => setSettings({ ...settings, goalStartDate: event.target.value })} /></label>
              <label>วันที่สิ้นสุด<input className="input mt-2" type="date" value={settings.goalEndDate} onChange={(event) => setSettings({ ...settings, goalEndDate: event.target.value })} /></label>
            </div>
            <label>เป้าหมาย<input className="input mt-2" type="number" min="1" value={settings.goalTargetAmount} onChange={(event) => setSettings({ ...settings, goalTargetAmount: Number(event.target.value) })} /></label>
            <p className="text-sm text-white/55">เมื่อยอดโดเนทเกินเป้า หลอดจะแสดงเต็ม 100% แต่ตัวเลขยอดโดเนทจะแสดงยอดจริงเสมอ</p>
            <label>HTML<textarea className="input mt-2 min-h-40 font-mono text-sm" value={settings.goalHtml} onChange={(event) => setSettings({ ...settings, goalHtml: event.target.value })} /></label>
            <label>CSS<textarea className="input mt-2 min-h-52 font-mono text-sm" value={settings.goalCss} onChange={(event) => setSettings({ ...settings, goalCss: event.target.value })} /></label>
            <label>JS<textarea className="input mt-2 min-h-36 font-mono text-sm" value={settings.goalJs} onChange={(event) => setSettings({ ...settings, goalJs: event.target.value })} /></label>
            {notice && <p className="text-mint">{notice}</p>}
            {error && <p className="text-coral">{error}</p>}
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? "กำลังบันทึก..." : "บันทึก Donate Goal"}</button>
            <div className="grid gap-3 md:grid-cols-2">
              <button className="btn" type="button" disabled={saving} onClick={resetDonateGoal}>Reset Goal</button>
              <button className="btn border-coral/60 bg-coral/15 text-coral" type="button" disabled={saving} onClick={endDonateGoal}>End Goal</button>
            </div>
          </form>
          <div className={`card place-items-center p-5 ${activeTab === "goal" ? "grid" : "hidden"}`}>
            <iframe className="min-h-80 w-full rounded-lg border border-white/10 bg-transparent" sandbox="allow-scripts" srcDoc={goalPreviewSrcDoc} title="Donate goal preview" />
          </div>
        </section>
      </main>
    </AuthGate>
  );
}
