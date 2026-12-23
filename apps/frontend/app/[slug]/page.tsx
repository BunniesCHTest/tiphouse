"use client";

import { type CSSProperties, FormEvent, use, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import axios from "axios";
import "./bunniesch-tip.css";

type PageData = {
  slug: string;
  displayName: string;
  bannerUrl?: string | null;
  avatarUrl?: string | null;
  donationAccountName?: string | null;
  minAmount: number;
  goalAmount: number;
  theme?: {
    donationBackgroundUrl?: string;
    mobileBackgroundUrl?: string;
    mobileBackgroundColor?: string;
    description?: string;
  } | null;
};

type QrState = {
  qrDataUrl: string;
  qrDisplayName: string;
  transactionRef: string;
  paymentProvider: "STRIPE";
  amount: number;
  createdAt: string;
  expiresAt: string;
};

type DonorRank = {
  donorName: string;
  amount: number;
  count: number;
  anonymous: boolean;
};

type DonateStep = "form" | "summary" | "qr" | "verifying" | "success" | "failed";
type RankPeriod = "week" | "month" | "all";

const THAI_ANONYMOUS = "บุคคลนิรนาม";
const rankMedals = ["🥇", "🥈", "🥉"];
const quickAmounts = [20, 50, 100, 300];
const previewExpiredQr = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='256' height='256' viewBox='0 0 256 256'%3E%3Crect width='256' height='256' fill='white'/%3E%3Crect x='24' y='24' width='56' height='56' fill='black'/%3E%3Crect x='36' y='36' width='32' height='32' fill='white'/%3E%3Crect x='176' y='24' width='56' height='56' fill='black'/%3E%3Crect x='188' y='36' width='32' height='32' fill='white'/%3E%3Crect x='24' y='176' width='56' height='56' fill='black'/%3E%3Crect x='36' y='188' width='32' height='32' fill='white'/%3E%3Cpath d='M104 28h16v16h-16zm32 0h16v32h-16zm-32 40h48v16h-48zm72 36h32v16h-32zm-72 24h16v48h-16zm32 0h56v16h-56zm72 24h24v40h-24zm-72 32h56v16h-56zm-32 24h16v24h-16zm32 8h72v16h-72z' fill='black'/%3E%3C/svg%3E";
const MIN_DONATION_AMOUNT = 20;
const MAX_DONOR_NAME_LENGTH = 20;
const DEFAULT_DONOR_NAME = "กระต่ายที่ผ่านทางมา";
const DONOR_EMAIL_STORAGE_KEY = "tiphouse_donor_email";
const DEFAULT_DONATION_BACKGROUND = "#e7f2fa";
const CAFE_BACKGROUND = "/assets/bunnys-cafe.webp";
const PAGE_LOAD_MAX_ATTEMPTS = 4;
const PAGE_LOAD_RETRY_DELAY_MS = 5000;
const DEFAULT_CREATOR_DESCRIPTION = "ยินดีต้อนรับสู่ Bunny’s Cafe ♡ ขอบคุณที่มาหากระต่ายและเป็นกำลังใจให้กันนะ";
const extraBannedWords = ["ไอ้โง่", "ไอ้ควาย", "ไอ้เหี้ย", "ไอ้ดำ", "ไอ้เตี้ย", "อีโง่", "อีควาย", "อีเหี้ย", "โง่", "ควาย", "เหี้ย", "สัส", "สัตว์"];
const rudePrefixPattern = /(ไอ้|อี)(โง่|ควาย|เหี้ย|สัตว์|สัส|ดำ|เตี้ย|บ้า|เวร|ห่า|ร่าน|ตอแหล)/i;
const bannedWords = ["เหี้ย", "ควย", "สัส", "ไอ้สัตว์", "fuck", "shit", "bitch", "asshole"];

const defaultPage: PageData = {
  slug: "bunniesch",
  displayName: "BunniesCH",
  bannerUrl: null,
  donationAccountName: "BunniesCH Tip",
  minAmount: 20,
  goalAmount: 5000,
  theme: {},
};

function cookieValue(name: string) {
  if (typeof document === "undefined") return "";
  return document.cookie.split("; ").find((row) => row.startsWith(`${name}=`))?.split("=")[1] ?? "";
}

function hasBlockedWord(value: string) {
  const normalized = value.toLowerCase().replace(/\s+/g, "");
  if (rudePrefixPattern.test(normalized)) return true;
  return [...bannedWords, ...extraBannedWords].some((word) => normalized.includes(word.toLowerCase().replace(/\s+/g, "")));
}

type DonationLandingStyle = CSSProperties & {
  "--bct-mobile-bg-color"?: string;
  "--bct-mobile-bg-image"?: string;
};

function fixedCreatorDescription(value?: string) {
  const source = value?.trim() || DEFAULT_CREATOR_DESCRIPTION;
  return source.replace(/<br\s*\/?>/gi, " ").replace(/\s+/g, " ").trim();
}

function donationLandingStyle(page: PageData): DonationLandingStyle {
  const isBunny = page.slug === "bunniesch" && page.theme?.mobileBackgroundColor?.toUpperCase() === "#7D9CEDE6";
  const desktopBackground = isBunny ? CAFE_BACKGROUND : (page.theme?.donationBackgroundUrl || CAFE_BACKGROUND);
  const mobileBackground = isBunny ? CAFE_BACKGROUND : (page.theme?.mobileBackgroundUrl || CAFE_BACKGROUND);
  const mobileBackgroundColor = isBunny ? DEFAULT_DONATION_BACKGROUND : (page.theme?.mobileBackgroundColor || DEFAULT_DONATION_BACKGROUND);
  return {
    backgroundColor: mobileBackgroundColor,
    backgroundImage: desktopBackground
      ? `linear-gradient(90deg, rgba(18, 42, 62, 0.28), rgba(232, 243, 249, 0.65)), url(${desktopBackground})`
      : "none",
    "--bct-mobile-bg-color": mobileBackgroundColor,
    "--bct-mobile-bg-image": mobileBackground ? `url(${mobileBackground})` : "none",
  };
}

function t(thai: string, _english?: string) {
  return thai;
}

export default function DonatePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug: routeSlug } = use(params);
  const slug = routeSlug === "bunniesch-tip" ? "bunniesch" : routeSlug;
  const searchParams = useSearchParams();
  const [page, setPage] = useState<PageData | null>(null);
  const [loadingMessage, setLoadingMessage] = useState("กำลังโหลดหน้าโดเนท...");
  const [pageLoadKey, setPageLoadKey] = useState(0);
  const [qr, setQr] = useState<QrState | null>(null);
  const [refCopy, setRefCopy] = useState<{ reference: string; copied: boolean } | null>(null);
  const [error, setError] = useState("");
  const [paymentStatusMessage, setPaymentStatusMessage] = useState("");
  const [remainingSeconds, setRemainingSeconds] = useState(600);
  const [expiredModal, setExpiredModal] = useState(false);
  const [isCreatingQr, setIsCreatingQr] = useState(false);
  const [step, setStep] = useState<DonateStep>("form");
  const [formState, setFormState] = useState({ donorName: DEFAULT_DONOR_NAME, donorEmail: "", message: "", amount: "", anonymous: false });
  const [donorRank, setDonorRank] = useState<DonorRank[]>([]);
  const [rankPeriod, setRankPeriod] = useState<RankPeriod>("all");

  useEffect(() => {
    const storedDonorName = decodeURIComponent(cookieValue("tiphouse_donor_name"));
    const storedDonorEmail = localStorage.getItem(DONOR_EMAIL_STORAGE_KEY) ?? "";
    if (storedDonorName) setFormState((current) => current.anonymous ? current : { ...current, donorName: storedDonorName });
    if (storedDonorEmail) setFormState((current) => current.donorEmail ? current : { ...current, donorEmail: storedDonorEmail });

    let active = true;
    let retryTimer: number | undefined;

    const waitBeforeRetry = () => new Promise<void>((resolve) => {
      retryTimer = window.setTimeout(resolve, PAGE_LOAD_RETRY_DELAY_MS);
    });

    const loadPage = async () => {
      setPage(null);
      setError("");
      setLoadingMessage("กำลังโหลดหน้าโดเนท...");

      for (let attempt = 1; attempt <= PAGE_LOAD_MAX_ATTEMPTS; attempt += 1) {
        try {
          const res = await api.get(`/page/${slug}`);
          if (!active) return;
          setPage(res.data);
          setError("");
          return;
        } catch (requestError) {
          if (!active) return;

          if (axios.isAxiosError(requestError) && requestError.response?.status === 404) {
            setError("ไม่พบหน้าโดเนทนี้");
            return;
          }

          if (["127.0.0.1", "localhost"].includes(window.location.hostname)) {
            setPage({ ...defaultPage, slug });
            return;
          }

          if (attempt < PAGE_LOAD_MAX_ATTEMPTS) {
            setLoadingMessage("กำลังโหลด กรุณารอซักครู่");
            await waitBeforeRetry();
            if (!active) return;
          }
        }
      }

      if (active) setError("ยังเชื่อมต่อระบบไม่ได้ กรุณาลองใหม่อีกครั้ง");
    };

    void loadPage();
    return () => {
      active = false;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
    };
  }, [pageLoadKey, slug]);

  useEffect(() => {
    api.get(`/donations/rank/${slug}?period=${rankPeriod}`).then((res) => setDonorRank(res.data ?? [])).catch(() => setDonorRank([]));
  }, [rankPeriod, slug]);

  useEffect(() => {
    if (!formState.anonymous) return;
    setFormState((current) => current.donorName ? { ...current, donorName: "" } : current);
  }, [formState.anonymous]);

  useEffect(() => {
    if (!["127.0.0.1", "localhost"].includes(window.location.hostname)) return;
    if (searchParams.get("preview") === "verifying") setStep("verifying");
    if (searchParams.get("preview") === "expired") {
      const now = new Date();
      setFormState((current) => ({
        ...current,
        donorName: current.donorName || "Test Bun",
        donorEmail: current.donorEmail || "name@example.com",
        message: current.message || "Preview expired QR",
        amount: current.amount || "100",
      }));
      setQr({
        qrDataUrl: previewExpiredQr,
        qrDisplayName: "BunniesCH Tip Donate",
        transactionRef: "THCEXPIREDPREVIEW",
        paymentProvider: "STRIPE",
        amount: 100,
        createdAt: new Date(now.getTime() - 11 * 60 * 1000).toISOString(),
        expiresAt: new Date(now.getTime() - 1000).toISOString(),
      });
      setRemainingSeconds(0);
      setStep("qr");
      setExpiredModal(true);
    }
  }, [searchParams]);

  useEffect(() => {
    if (step !== "qr" || !qr) return;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((new Date(qr.expiresAt).getTime() - Date.now()) / 1000));
      setRemainingSeconds(seconds);
      if (seconds === 0) setExpiredModal(true);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [qr, step]);

  useEffect(() => {
    if (step !== "qr" || !qr) return;
    let active = true;
    let completing = false;
    const checkStatus = async () => {
      if (completing) return;
      try {
        const { data } = await api.get(`/donations/status/${encodeURIComponent(qr.transactionRef)}`);
        if (!active) return;
        if (data.status === "PAID") {
          completing = true;
          setStep("verifying");
          window.setTimeout(() => {
            setStep("success");
          }, 700);
          return;
        }
        if (data.status === "FAILED") {
          setPaymentStatusMessage(t(
            "การชำระเงินไม่สำเร็จ กรุณายกเลิกรายการและลองใหม่",
            "Payment failed. Cancel this payment and try again.",
          ));
          setStep("failed");
        }
        if (data.status === "EXPIRED") setExpiredModal(true);
      } catch {
        // A temporary polling failure must not cancel an active payment.
      }
    };
    void checkStatus();
    const timer = window.setInterval(checkStatus, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [qr, step, t]);

  const amountNumber = Number(formState.amount || 0);
  const effectiveMinAmount = Math.max(MIN_DONATION_AMOUNT, page?.minAmount ?? MIN_DONATION_AMOUNT);
  const amountTooLow = Boolean(page && formState.amount && amountNumber < effectiveMinAmount);
  const amountTooHigh = Boolean(formState.amount && amountNumber > 20000);
  const anonymousLabel = THAI_ANONYMOUS;
  const amountPlaceholder = "ใส่จำนวนเงิน";
  const displayDonorName = formState.anonymous ? anonymousLabel : formState.donorName.trim();
  const blockedName = !formState.anonymous && hasBlockedWord(formState.donorName);
  const blockedMessage = hasBlockedWord(formState.message);
  const messageTooLong = formState.message.length > 250;
  const hasValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formState.donorEmail.trim());
  const canDonate = useMemo(() => {
    const hasDonorName = formState.anonymous || formState.donorName.trim();
    return Boolean(page && hasDonorName && hasValidEmail && !blockedName && !blockedMessage && !messageTooLong && formState.message.trim() && formState.amount && Number.isFinite(amountNumber) && amountNumber >= effectiveMinAmount && amountNumber <= 20000);
  }, [amountNumber, blockedMessage, blockedName, effectiveMinAmount, formState, hasValidEmail, messageTooLong, page]);

  function continueToSummary(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!page || !canDonate) return;
    if (!formState.anonymous) {
      document.cookie = `tiphouse_donor_name=${encodeURIComponent(formState.donorName.trim())};path=/;max-age=31536000;samesite=lax`;
    }
    if (formState.donorEmail.trim()) localStorage.setItem(DONOR_EMAIL_STORAGE_KEY, formState.donorEmail.trim().toLowerCase());
    setError("");
    setStep("summary");
  }

  async function createQr() {
    if (!page || !canDonate || isCreatingQr) return;
    const anonymous = formState.anonymous;
    const donorName = anonymous ? "Anonymous" : formState.donorName.trim();
    try {
      setError("");
      setPaymentStatusMessage("");
      setIsCreatingQr(true);
      const { data } = await api.post("/donate", {
        pageSlug: page.slug,
        donorName: donorName.slice(0, MAX_DONOR_NAME_LENGTH),
        donorEmail: formState.donorEmail.trim().toLowerCase(),
        message: formState.message.trim(),
        amount: amountNumber,
        anonymous,
        provider: "STRIPE",
      });
      if (Number(data.amount) !== amountNumber || !data.transactionRef) {
        throw new Error("Donation transaction does not match the requested amount");
      }
      const paymentProvider = String(data.paymentProvider ?? data.provider ?? "STRIPE").toUpperCase();
      if (paymentProvider !== "STRIPE") {
        throw new Error("ระบบชำระเงินยังไม่ได้ตั้งค่า Stripe กรุณาอย่าชำระเงินและแจ้ง Creator");
      }
      const qrDataUrl =
        data.qrDataUrl ??
        data.qrCodeDataUrl ??
        data.promptPayQrDataUrl ??
        data.payment?.qrDataUrl ??
        data.payment?.qrCodeDataUrl ??
        data.nextAction?.promptpayDisplayQrCode?.imageUrlPng ??
        data.next_action?.promptpay_display_qr_code?.image_url_png;
      if (!qrDataUrl) {
        throw new Error("ไม่สามารถสร้าง QR ชำระเงินได้ กรุณาลองใหม่อีกครั้ง");
      }
      setQr({
        qrDataUrl,
        qrDisplayName: data.qrDisplayName ?? page.donationAccountName ?? "BunniesCH Tip",
        transactionRef: data.transactionRef,
        paymentProvider: "STRIPE",
        amount: Number(data.amount),
        createdAt: data.createdAt,
        expiresAt: data.expiresAt,
      });
      setRemainingSeconds(Math.max(0, Math.ceil((new Date(data.expiresAt).getTime() - Date.now()) / 1000)));
      setError("");
      setPaymentStatusMessage("");
      setStep("qr");
    } catch (cause) {
      const message = (cause as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
      setError(Array.isArray(message) ? message.join(", ") : message ?? "ไม่สามารถสร้าง QR ชำระเงินได้ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIsCreatingQr(false);
    }
  }

  async function copyTransactionReference(reference: string) {
    try {
      await navigator.clipboard.writeText(reference);
      setRefCopy({ reference, copied: true });
    } catch {
      setRefCopy({ reference, copied: false });
    }
  }

  function resetFlow() {
    setRefCopy(null);
    setQr(null);
    setExpiredModal(false);
    setPaymentStatusMessage("");
    setError("");
    setStep("form");
  }

  function toggleAnonymous() {
    setFormState((current) => ({
      ...current,
      anonymous: !current.anonymous,
      donorName: !current.anonymous ? "" : current.donorName,
    }));
  }

  const countdown = `${String(Math.floor(remainingSeconds / 60)).padStart(2, "0")}:${String(remainingSeconds % 60).padStart(2, "0")}`;

  function downloadQr() {
    if (!qr) return;
    const link = document.createElement("a");
    link.href = qr.qrDataUrl;
    link.download = `bunniesch-tip-${qr.transactionRef}.png`;
    link.click();
  }

  if (!page && error) {
    return (
      <main className="grid min-h-screen place-items-center bg-ink p-6 text-center">
        <div className="grid justify-items-center gap-4">
          <p className="text-coral">{error}</p>
          <button className="btn-primary" type="button" onClick={() => setPageLoadKey((current) => current + 1)}>
            ลองใหม่
          </button>
        </div>
      </main>
    );
  }

  if (!page) {
    const line = "motion-safe:animate-pulse rounded-lg bg-[#dce8ef]";
    const field = "motion-safe:animate-pulse rounded-xl border border-[#c0d5e4] bg-[#edf5f9]";
    return (
      <main className="bct-landing" style={donationLandingStyle(defaultPage)} aria-busy="true">
        <section className="bct-hero">
          <aside className="bct-creator-copy">
            <p>Bunny’s Cafe</p>
            <h1>BunniesCH Tip</h1>
            <p role="status" aria-live="polite">{loadingMessage}</p>
          </aside>

          <div className="bct-form-card" aria-hidden="true">
            <div className="grid gap-2">
              <div className={`${line} h-4 w-20`} />
              <div className={`${field} h-12`} />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {quickAmounts.map((amount) => <div key={amount} className={`${field} h-11`} />)}
            </div>
            <div className="grid gap-2">
              <div className={`${line} h-4 w-24`} />
              <div className={`${field} h-12`} />
              <div className={`${field} h-11 w-44 max-w-full`} />
            </div>
            <div className="grid gap-2">
              <div className={`${line} h-4 w-16`} />
              <div className={`${field} h-12`} />
            </div>
            <div className="grid gap-2">
              <div className={`${line} h-4 w-20`} />
              <div className={`${field} h-24`} />
            </div>
            <div className="h-12 motion-safe:animate-pulse rounded-xl bg-[#9bbbd0]" />
          </div>

          <aside className="bct-rank-card" aria-hidden="true">
            <h2 className="bct-rank-heading">Top Donator Rank</h2>
            <div className="grid justify-items-center gap-2">
              <div className="size-14 motion-safe:animate-pulse rounded-full bg-[#eedfc3]" />
              <div className={`${line} h-6 w-36 max-w-full`} />
              <div className="h-7 w-full motion-safe:animate-pulse rounded-lg bg-[#f3e5ca]" />
            </div>
            <div className="bct-rank-list mt-4">
              {Array.from({ length: 9 }, (_, index) => (
                <div className="bct-rank-row" key={index}>
                  <div className="size-7 motion-safe:animate-pulse rounded-full bg-[#dce8ef]" />
                  <div className={`${line} h-4 w-3/4`} />
                </div>
              ))}
            </div>
            <div className="bct-rank-actions">
              <div>
                {(["week", "month", "all"] as const).map((period) => (
                  <div key={period} className={`${field} h-11`} />
                ))}
              </div>
            </div>
          </aside>
        </section>
      </main>
    );
  }

  if (step === "form") {
    const rankRows = donorRank.slice(0, 10);
    const secondaryRankRows = rankRows.slice(1, 10);
    const emptyRankRows = Math.max(0, 9 - secondaryRankRows.length);
    const creatorDescription = (page.slug === "bunniesch" && page.theme?.mobileBackgroundColor?.toUpperCase() === "#7D9CEDE6") ? DEFAULT_CREATOR_DESCRIPTION : fixedCreatorDescription(page.theme?.description);
    const landingStyle = donationLandingStyle(page);
    return (
      <main
        className="bct-landing"
        style={landingStyle}
      >
        <section className="bct-hero">
          <aside className="bct-creator-copy">
            <p>Bunny’s Cafe</p>
            <h1>BunniesCH Tip</h1>
            <p>{creatorDescription}</p>
          </aside>

          <form onSubmit={continueToSummary} className="bct-form-card grid gap-4">
            <label className="grid gap-2">
              <span className="bct-label">AMOUNT</span>
              <div className={`bct-field-row ${amountTooLow || amountTooHigh ? "is-invalid" : ""}`}>
                <input
                  className="bct-field"
                  name="amount"
                  type="number"
                  min={effectiveMinAmount}
                  max={20000}
                  value={formState.amount}
                  onChange={(event) => setFormState({ ...formState, amount: event.target.value })}
                  placeholder={amountPlaceholder}
                  required
                />

              </div>
              {(amountTooLow || amountTooHigh) && (
                <span className="text-sm font-black text-coral">
                  {amountTooLow ? `${t("ยอดโดเนทต้องไม่น้อยกว่า", "Minimum donation is")} ฿${effectiveMinAmount}` : t("ยอดโดเนทสูงสุด 20,000 บาท", "Maximum donation is 20,000 THB")}
                </span>
              )}
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {quickAmounts.map((amount) => (
                <button
                  key={amount}
                  className={`bct-pill ${amountNumber === amount ? "is-active" : ""}`}
                  type="button"
                  onClick={() => setFormState({ ...formState, amount: String(amount) })}
                >
                  {amount.toLocaleString("en-US")} THB
                </button>
              ))}
            </div>

            <label className="grid gap-2">
              <span className="bct-label">YOUR NAME</span>
              <div className="bct-field-row">
                <input
                  className="bct-field"
                  name="donorName"
                  value={formState.anonymous ? anonymousLabel : formState.donorName}
                  maxLength={MAX_DONOR_NAME_LENGTH}
                  onChange={(event) => setFormState({ ...formState, donorName: event.target.value.slice(0, MAX_DONOR_NAME_LENGTH) })}
                  disabled={formState.anonymous}
                  required={!formState.anonymous}
                />
                <span className="bct-count">{formState.anonymous ? 0 : formState.donorName.length}/{MAX_DONOR_NAME_LENGTH}</span>
              </div>
              {blockedName && <p className="text-sm font-black text-coral">{t("ชื่อผู้โดเนทมีคำที่ระบบไม่อนุญาต", "Donor name contains blocked words")}</p>}
              <button className={`bct-anonymous ${formState.anonymous ? "is-active" : ""}`} type="button" aria-pressed={formState.anonymous} onClick={toggleAnonymous}>
                {t("แสดงเป็น Anonymous", "Show as Anonymous")}
              </button>
            </label>

            <label className="bct-payer-email grid gap-2">
              <span className="bct-label">E-mail</span>
              <input
                className="bct-field-single"
                name="donorEmail"
                type="email"
                maxLength={254}
                value={formState.donorEmail}
                onChange={(event) => setFormState({ ...formState, donorEmail: event.target.value.slice(0, 254) })}
                placeholder="name@example.com"
                autoComplete="email"
                required
              />
              {formState.donorEmail && !hasValidEmail && <p className="text-sm font-black text-coral">{t("รูปแบบอีเมลไม่ถูกต้อง", "Invalid email format")}</p>}
            </label>

            <label className="grid gap-2">
              <span className="bct-label">Message</span>
              <div className="bct-message-wrap">
                <textarea
                  className="bct-message"
                  name="message"
                  maxLength={250}
                  value={formState.message}
                  onChange={(event) => setFormState({ ...formState, message: event.target.value.slice(0, 250) })}
                  required
                />
                <span className="bct-count absolute right-5 top-5">{formState.message.length}/250</span>
              </div>
              {blockedMessage && <p className="text-sm font-black text-coral">{t("ข้อความมีคำที่ระบบไม่อนุญาต", "Message contains blocked words")}</p>}
            </label>
            <button className="bct-continue disabled:cursor-not-allowed disabled:opacity-50" type="submit" disabled={!canDonate} aria-label={t("ดำเนินการต่อ", "Continue")}>
              <span>ส่งกำลังใจให้บันนี่ ♡</span>
            </button>
          </form>

          <aside className="bct-rank-card">
            <h2 className="bct-rank-heading">Top Donator Rank</h2>
            {rankRows[0] ? (
              <div className="text-center">
                <div className="mx-auto grid size-20 place-items-center rounded-full bg-[#c98b1f] text-5xl font-black text-white shadow-lg">1</div>
                <h3 className="bct-rank-top-name mt-3 text-2xl font-black text-[#c98b1f]">{rankRows[0].anonymous ? anonymousLabel : rankRows[0].donorName}</h3>
                <div className="bct-top-strip mt-4">TOP TIPPER</div>
              </div>
            ) : (
              <div className="text-center">
                <div className="mx-auto grid size-20 place-items-center rounded-full bg-[#c98b1f] text-5xl font-black text-white shadow-lg">1</div>
                <h3 className="mt-3 text-2xl font-black text-[#c98b1f]">No Tips</h3>
                <div className="bct-top-strip mt-4">TOP TIPPER</div>
              </div>
            )}
            <div className="bct-rank-list mt-4 grid gap-2">
              {secondaryRankRows.map((item, index) => (
                <div className="bct-rank-row" key={`${item.donorName}-${index}`}>
                  <span className={`bct-rank-number rank-${index + 2}`}>{index + 2}</span>
                  <span className="bct-rank-name">{item.anonymous ? anonymousLabel : item.donorName}</span>
                </div>
              ))}
              {Array.from({ length: emptyRankRows }, (_, index) => (
                <div className="bct-rank-row" key={`empty-${index}`}>
                  <span className="bct-rank-number">{secondaryRankRows.length + index + 2}</span>
                  <span>-</span>
                </div>
              ))}
            </div>
            <div className="bct-rank-actions">
              
              <div className="flex justify-center gap-2">
              {(["week", "month", "all"] as RankPeriod[]).map((period) => (
                <button key={period} className={`bct-rank-filter ${rankPeriod === period ? "is-active" : ""}`} type="button" onClick={() => setRankPeriod(period)}>
                  {period === "week" ? "Week" : period === "month" ? "Month" : "All"}
                </button>
              ))}
              </div>
              
            </div>
          </aside>
        </section>
      </main>
    );
  }

  {
    const sharedRankRows = donorRank.slice(0, 10);
    const sharedTop = sharedRankRows[0];
    const sharedSecondaryRows = sharedRankRows.slice(1, 10);
    const sharedEmptyRows = Math.max(0, 9 - sharedSecondaryRows.length);
    const creatorDescription = (page.slug === "bunniesch" && page.theme?.mobileBackgroundColor?.toUpperCase() === "#7D9CEDE6") ? DEFAULT_CREATOR_DESCRIPTION : fixedCreatorDescription(page.theme?.description);
    const summaryAmount = amountNumber || qr?.amount || 0;
    const formattedSummaryAmount = summaryAmount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const landingStyle = donationLandingStyle(page);

    const sharedCreatorAside = (
      <aside className="bct-creator-copy">
        <p>Bunny’s Cafe</p>
        <h1>BunniesCH Tip</h1>
        <p>{creatorDescription}</p>
      </aside>
    );

    const sharedRankCard = (
      <aside className="bct-rank-card">
        <h2 className="bct-rank-heading">Top Donator Rank</h2>
        <div className="text-center">
          <div className="mx-auto grid size-20 place-items-center rounded-full bg-[#c98b1f] text-5xl font-black text-white shadow-lg">
            1
          </div>
          <h3 className="bct-rank-top-name mt-3 text-2xl font-black text-[#c98b1f]">{sharedTop ? (sharedTop.anonymous ? anonymousLabel : sharedTop.donorName) : "No Tips"}</h3>
          <div className="bct-top-strip mt-4">TOP TIPPER</div>
        </div>
        <div className="bct-rank-list mt-4 grid gap-2">
          {sharedSecondaryRows.map((row, index) => (
            <div key={`${row.donorName}-${index}`} className="bct-rank-row">
              <span className={`bct-rank-number rank-${index + 2}`}>{index + 2}</span>
              <span className="bct-rank-name">{(row.anonymous ? anonymousLabel : row.donorName).slice(0, 20)}</span>
            </div>
          ))}
          {Array.from({ length: sharedEmptyRows }).map((_, index) => (
            <div key={`empty-${index}`} className="bct-rank-row">
              <span className="bct-rank-number">{sharedSecondaryRows.length + index + 2}</span>
              <span>-</span>
            </div>
          ))}
        </div>
        <div className="bct-rank-actions">
          
          <div className="flex justify-center gap-2">
            {(["week", "month", "all"] as RankPeriod[]).map((period) => (
              <button key={period} className={`bct-rank-filter ${rankPeriod === period ? "is-active" : ""}`} type="button" onClick={() => setRankPeriod(period)}>
                {period === "week" ? "Week" : period === "month" ? "Month" : "All"}
              </button>
            ))}
          </div>
          
        </div>
      </aside>
    );

    const transactionReference = qr?.transactionRef;
    const referenceBlock = transactionReference ? (
      <div className="bct-transaction-reference">
        <span>เลขอ้างอิงรายการ</span>
        <strong className="select-all" dir="ltr">{transactionReference}</strong>
        <button className="bct-reference-copy" type="button" onClick={() => void copyTransactionReference(transactionReference)}>
          {refCopy?.reference === transactionReference && refCopy.copied ? "คัดลอกแล้ว ✓" : "คัดลอกเลขอ้างอิง"}
        </button>
        <p className="bct-state-note" aria-live="polite">
          {refCopy?.reference === transactionReference && !refCopy.copied
            ? "ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาเลือกและคัดลอกเลขอ้างอิง"
            : "เก็บเลขอ้างอิงนี้ไว้สำหรับติดต่อเจ้าหน้าที่หากพบปัญหา"}
        </p>
      </div>
    ) : null;

    const centerContent = (() => {
      if (step === "summary") {
        return (
          <section className="bct-form-card bct-review-card">
            <div className="text-center">
              <h2 className="bct-review-title">{t("ตรวจสอบรายการ", "Review Donation")}</h2>
              <p className="bct-review-subtitle">{t("ตรวจสอบรายการก่อนโดเนททุกครั้ง", "Review every detail before continuing.")}</p>
            </div>
            <div className="bct-review-list">
              <div className="bct-review-row"><span>Name</span><strong>{displayDonorName}</strong></div>
              <div className="bct-review-row"><span>E-mail</span><strong>{formState.donorEmail || "-"}</strong></div>
              <div className="bct-review-row is-message"><span>{t("ข้อความ", "Message")}</span><strong>{formState.message || "-"}</strong></div>
              <div className="bct-review-row"><span>{t("ยอดโดเนท", "Amount")}</span><strong>฿{summaryAmount.toLocaleString("en-US")}</strong></div>
            </div>
            {error ? <p className="bct-flow-error">{error}</p> : null}
            <button className="bct-state-primary" type="button" onClick={createQr} disabled={isCreatingQr} aria-busy={isCreatingQr}>
              {t("ยืนยัน", "Confirm")}
            </button>
            <button className="bct-state-back" type="button" onClick={() => { setError(""); setStep("form"); }}>{t("ย้อนกลับ", "Back")}</button>
          </section>
        );
      }

      if (step === "qr") {
        return (
          <section className="bct-form-card bct-qr-card">
            <div className="text-center">
              <p className="bct-qr-label">{t("กรุณาชำระภายใน", "Please pay within")}</p>
              <p className="bct-qr-countdown">{countdown}</p>
            </div>
            {qr?.qrDataUrl ? <img className="bct-qr-image" src={qr.qrDataUrl} alt="PromptPay QR" /> : <div className="bct-qr-image grid place-items-center text-sm">QR</div>}
            {referenceBlock}
            <p className="bct-qr-amount">{formattedSummaryAmount} THB</p>
            <button className="bct-state-primary" type="button" onClick={downloadQr}>{t("บันทึก QR ชำระเงิน", "Save payment QR")}</button>
            <button className="bct-state-back" type="button" onClick={resetFlow}>{t("ย้อนกลับ", "Back")}</button>
          </section>
        );
      }

      if (step === "verifying") {
        return (
          <section className="bct-form-card bct-state-card">
            <h2 className="bct-state-title">{t("กำลังตรวจสอบ", "Checking")}</h2>
            <img className="bct-state-character" src="/assets/bunny-payment-checking-cafe.webp" alt="" />
            <p className="bct-state-copy">{t("กำลังตรวจสอบการชำระเงิน", "Checking your payment")}</p>
            <p className="bct-state-copy is-muted">{t("กรุณารอสักครู่...", "Please wait...")}</p>
            <div className="bct-state-dots" aria-hidden="true"><span /><span /><span /><span /><span /></div>
            <p className="bct-state-note">{t("ห้ามปิดหน้านี้จนกว่าจะเสร็จสิ้น", "Please keep this page open until it finishes.")}</p>
            {referenceBlock}
          </section>
        );
      }

      if (step === "success") {
        return (
          <section className="bct-form-card bct-state-card bct-success-card">
            <h2 className="bct-state-title">{t("สำเร็จ", "Success")}</h2>
            <img className="bct-state-character" src="/assets/bunny-payment-success-cafe.webp" alt="" />
            <p className="bct-state-copy">{t("ขอบคุณสำหรับการสนับสนุน!", "Thank you for your support!")}</p>
            <div className="bct-review-list is-compact">
              <div className="bct-review-row"><span>{t("จำนวนเงิน", "Amount")}</span><strong>{formattedSummaryAmount} THB</strong></div>
              <div className="bct-review-row"><span>{t("จากคุณ", "From")}</span><strong>{displayDonorName}</strong></div>
            </div>
            {referenceBlock}
            <button className="bct-state-primary" type="button" onClick={resetFlow}>{t("กลับหน้าหลัก", "Back Home")}</button>
          </section>
        );
      }

      return (
        <section className="bct-form-card bct-state-card bct-failed-card">
          <h2 className="bct-state-title">{t("ชำระเงินไม่สำเร็จ", "Payment Failed")}</h2>
          <img className="bct-state-character is-failed" src="/assets/bunny-payment-failed-cafe.webp" alt="" />
          <p className="bct-state-copy">{t("การชำระเงินของคุณ อาจประสบปัญหาบางอย่าง", "Your payment may have run into a problem.")}</p>
          <p className="bct-state-copy is-muted">{t("กรุณาทำรายการใหม่หรือติดต่อเจ้าหน้าที่", "Please try again or contact support.")}</p>
          {referenceBlock}
          <button className="bct-state-primary" type="button" onClick={resetFlow}>{t("กลับหน้าหลัก", "Back Home")}</button>
          <a className="bct-state-primary is-blue" href="https://www.twitch.tv/bunniesch" target="_blank" rel="noopener noreferrer">{t("ติดต่อเจ้าหน้าที่", "Contact Support")}</a>
        </section>
      );
    })();

    return (
      <main className="bct-landing" style={landingStyle}>
        <section className="bct-hero">
          {sharedCreatorAside}
          {centerContent}
          {sharedRankCard}
        </section>
        {expiredModal && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4">
            <div className="max-w-sm rounded-[2rem] border border-white/15 bg-white p-6 text-center text-ink shadow-2xl">
              <p className="text-2xl font-black">{t("QR Code หมดอายุ", "QR Code Expired")}</p>
              <p className="mt-2 text-sm text-ink/70">{t("กรุณาสร้างรายการโดเนทใหม่อีกครั้ง", "Please create a new donation request.")}</p>
              <button className="bct-state-primary mt-5" type="button" onClick={() => { setExpiredModal(false); resetFlow(); }}>{t("ปิด", "Close")}</button>
            </div>
          </div>
        )}
      </main>
    );
  }

}
