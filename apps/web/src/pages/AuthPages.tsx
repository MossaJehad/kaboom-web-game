import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import type { AuthUserDTO } from "@skyhop/shared";
import { apiRequest, ApiClientError } from "../api/client.js";
import { Layout } from "../components/Layout.js";
import { useApp } from "../store/AppContext.js";

function readCooldownRemaining(storageKey: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return 0;
    const untilMs = Number(raw);
    if (!Number.isFinite(untilMs)) return 0;
    const remaining = Math.ceil((untilMs - Date.now()) / 1000);
    if (remaining <= 0) {
      window.localStorage.removeItem(storageKey);
      return 0;
    }
    return remaining;
  } catch {
    return 0;
  }
}

function writeCooldownSeconds(storageKey: string, seconds: number): void {
  if (typeof window === "undefined") return;
  try {
    if (seconds <= 0) {
      window.localStorage.removeItem(storageKey);
    } else {
      window.localStorage.setItem(storageKey, String(Date.now() + seconds * 1000));
    }
  } catch {
    // ignore storage errors
  }
}

function extractRetryAfterSeconds(err: ApiClientError): number | null {
  const details = err.details as { retryAfterSeconds?: unknown } | undefined;
  if (typeof details?.retryAfterSeconds === "number" && details.retryAfterSeconds > 0) {
    return Math.ceil(details.retryAfterSeconds);
  }
  const match = err.message.match(/wait\s+(\d+)\s*s/i);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

export function LoginPage() {
  const { setUserDirect, pushToast } = useApp();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUserDTO; csrfToken: string }>("/api/auth/login", {
        method: "POST",
        body: { identifier, password },
      });
      setUserDirect(res.user, res.csrfToken);
      pushToast(`Welcome back, ${res.user.username}!`, "success");
      navigate("/");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Unable to log in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-md mx-auto pixel-panel p-6 space-y-5">
        <div>
          <h1 className="font-arcade-title text-base text-[#f5b935]">PLAYER LOGIN</h1>
          <p className="text-xs text-[#b8c2dc] mt-1">Sign in with your username or email address.</p>
        </div>

        {error && (
          <div role="alert" className="p-3 bg-[#941f27] border-2 border-[#0a0d1a] text-xs text-white">
            {error}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="login-identifier" className="block text-xs text-[#b8c2dc]">
              Email or Username
            </label>
            <input
              id="login-identifier"
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="pixel-input text-xs"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="login-password" className="block text-xs text-[#b8c2dc]">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pixel-input text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            data-testid="login-submit-btn"
            className="pixel-btn pixel-btn-primary text-xs w-full py-2.5"
          >
            {loading ? "SIGNING IN..." : "SIGN IN"}
          </button>
        </form>

        <div className="flex items-center justify-between text-xs pt-2 border-t-2 border-[#0a0d1a]">
          <Link to="/forgot-password" className="text-[#38a3f1] hover:underline">
            Forgot password?
          </Link>
          <Link to="/register" className="text-[#f5b935] hover:underline">
            Create account
          </Link>
        </div>
      </div>
    </Layout>
  );
}

export function RegisterPage() {
  const { setUserDirect, guestState, pushToast } = useApp();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [migrateLocal, setMigrateLocal] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        user: AuthUserDTO;
        csrfToken: string;
        emailSent?: boolean;
        emailProviderConfigured?: boolean;
        resendCooldownSeconds?: number;
        emailError?: string;
        devVerificationToken?: string;
        devVerificationCode?: string;
      }>("/api/auth/register", {
        method: "POST",
        body: {
          email,
          username,
          password,
          guestMigration: migrateLocal
            ? {
                localClassicBest: guestState.bestScores.classic ?? 0,
                localGamesPlayed: guestState.gamesPlayed,
                settings: guestState.settings,
              }
            : undefined,
        },
      });
      setUserDirect(res.user, res.csrfToken);
      if (res.resendCooldownSeconds && res.resendCooldownSeconds > 0) {
        writeCooldownSeconds(`skyhop_verify_resend_until_${res.user.id}`, res.resendCooldownSeconds);
      }
      pushToast("Account created! +100 Welcome Coins awarded.", "success");
      const navState = {
        emailSent: res.emailSent,
        emailProviderConfigured: res.emailProviderConfigured,
        resendCooldownSeconds: res.resendCooldownSeconds,
        emailError: res.emailError,
        devCode: res.devVerificationCode,
      };
      if (res.devVerificationCode) {
        navigate("/verify-email", { state: navState });
      } else if (res.devVerificationToken) {
        navigate(`/verify-email?token=${encodeURIComponent(res.devVerificationToken)}`, {
          state: navState,
        });
      } else {
        navigate("/verify-email", { state: navState });
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-md mx-auto pixel-panel p-6 space-y-5">
        <div>
          <h1 className="font-arcade-title text-base text-[#f5b935]">CREATE PILOT ACCOUNT</h1>
          <p className="text-xs text-[#b8c2dc] mt-1">
            Start with 100 bonus coins, verified rankings, and cross-device cloud saves.
          </p>
        </div>

        {error && (
          <div role="alert" className="p-3 bg-[#941f27] border-2 border-[#0a0d1a] text-xs text-white">
            {error}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="reg-username" className="block text-xs text-[#b8c2dc]">
              Unique Username (3-20 chars)
            </label>
            <input
              id="reg-username"
              type="text"
              required
              minLength={3}
              maxLength={20}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="pixel-input text-xs"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="reg-email" className="block text-xs text-[#b8c2dc]">
              Email Address
            </label>
            <input
              id="reg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="pixel-input text-xs"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="reg-password" className="block text-xs text-[#b8c2dc]">
              Password (8+ chars, letters &amp; numbers)
            </label>
            <input
              id="reg-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pixel-input text-xs"
            />
          </div>

          {guestState.gamesPlayed > 0 && (
            <label className="flex items-start gap-2 text-xs pixel-panel-inset p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={migrateLocal}
                onChange={(e) => setMigrateLocal(e.target.checked)}
                className="mt-0.5"
              />
              <span className="text-[#b8c2dc]">
                Migrate my local settings and practice record ({guestState.bestScores.classic ?? 0}) safely.
                Unverified guest scores do not enter competitive leaderboards.
              </span>
            </label>
          )}

          <button
            type="submit"
            disabled={loading}
            data-testid="register-submit-btn"
            className="pixel-btn pixel-btn-green text-xs w-full py-2.5"
          >
            {loading ? "CREATING ACCOUNT..." : "CREATE ACCOUNT"}
          </button>
        </form>

        <div className="text-xs text-center pt-2 border-t-2 border-[#0a0d1a]">
          Already registered?{" "}
          <Link to="/login" className="text-[#f5b935] hover:underline">
            Sign In
          </Link>
        </div>
      </div>
    </Layout>
  );
}

interface VerifyRouteState {
  emailSent?: boolean;
  emailProviderConfigured?: boolean;
  resendCooldownSeconds?: number;
  emailError?: string;
  devCode?: string;
}

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const routeState = (location.state as VerifyRouteState | null) ?? null;
  const { user, refreshUser, pushToast } = useApp();

  const cooldownStorageKey = user ? `skyhop_verify_resend_until_${user.id}` : "skyhop_verify_resend_until";
  const paramToken = searchParams.get("token") ?? "";
  const [codeOrToken, setCodeOrToken] = useState(paramToken || routeState?.devCode || "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [status, setStatus] = useState<"idle" | "verifying" | "verified" | "error">(
    routeState?.emailError ? "error" : "idle"
  );
  const [message, setMessage] = useState(routeState?.emailError ?? "");
  const [providerUnconfigured, setProviderUnconfigured] = useState(
    routeState?.emailProviderConfigured === false
  );
  const [resendCooldown, setResendCooldown] = useState(() =>
    Math.max(routeState?.resendCooldownSeconds ?? 0, readCooldownRemaining(cooldownStorageKey))
  );
  const [resending, setResending] = useState(false);

  const isSixDigitCode = (val: string) => /^\d{6}$/.test(val.replace(/\s+/g, ""));

  const applyCooldown = (seconds: number) => {
    const clamped = Math.max(0, Math.ceil(seconds));
    setResendCooldown(clamped);
    writeCooldownSeconds(cooldownStorageKey, clamped);
  };

  const submitVerify = async (rawInput: string) => {
    const trimmed = rawInput.trim();
    if (!trimmed) return;
    setStatus("verifying");
    setMessage("");
    try {
      const payload = isSixDigitCode(trimmed)
        ? {
            code: trimmed.replace(/\s+/g, ""),
            ...(!user && email.trim() ? { email: email.trim() } : {}),
          }
        : { token: trimmed };

      await apiRequest("/api/auth/verify-email", { method: "POST", body: payload });
      setStatus("verified");
      setMessage("Email verified successfully! Your account is ready for full competitive play.");
      writeCooldownSeconds(cooldownStorageKey, 0);
      await refreshUser();
      pushToast("Email verified!", "success");
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof ApiClientError ? err.message : "Verification failed.");
    }
  };

  useEffect(() => {
    const nextToken = searchParams.get("token");
    if (nextToken) {
      setCodeOrToken(nextToken);
    }
  }, [searchParams]);

  // Sync authoritative resend cooldown & provider state from server on mount/reload
  useEffect(() => {
    if (!user || user.emailVerified) return;
    let cancelled = false;
    const stored = readCooldownRemaining(`skyhop_verify_resend_until_${user.id}`);
    if (stored > 0) {
      setResendCooldown((prev) => Math.max(prev, stored));
    }

    apiRequest<{
      emailVerified: boolean;
      emailProviderConfigured: boolean;
      resendCooldownSeconds: number;
    }>("/api/auth/verification-status")
      .then((res) => {
        if (cancelled) return;
        if (!res.emailProviderConfigured) {
          setProviderUnconfigured(true);
        }
        if (res.resendCooldownSeconds > 0) {
          setResendCooldown(res.resendCooldownSeconds);
          writeCooldownSeconds(`skyhop_verify_resend_until_${user.id}`, res.resendCooldownSeconds);
        }
      })
      .catch(() => {
        // non-fatal; local cooldown fallback still works
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  const isCoolingDown = resendCooldown > 0;
  useEffect(() => {
    if (!isCoolingDown) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => {
        const next = Math.max(0, prev - 1);
        if (next === 0) {
          writeCooldownSeconds(cooldownStorageKey, 0);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isCoolingDown, cooldownStorageKey]);

  const handleResend = async () => {
    if (resending || resendCooldown > 0) return;
    setResending(true);
    setStatus("idle");
    setMessage("");
    try {
      const res = await apiRequest<{
        emailSent?: boolean;
        emailProviderConfigured?: boolean;
        cooldownSeconds?: number;
        devVerificationCode?: string;
        devVerificationToken?: string;
      }>("/api/auth/resend-verification", {
        method: "POST",
      });
      if (res.devVerificationCode) {
        setCodeOrToken(res.devVerificationCode);
      } else if (res.devVerificationToken) {
        setCodeOrToken(res.devVerificationToken);
      }
      if (res.emailProviderConfigured === false) {
        setProviderUnconfigured(true);
        pushToast("Outbound email provider is not configured on the server yet.", "warning");
      } else {
        setProviderUnconfigured(false);
        applyCooldown(res.cooldownSeconds ?? 60);
        pushToast("New 6-digit verification code sent to your email!", "success");
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        const retrySec = extractRetryAfterSeconds(err);
        if (err.code === "RESEND_COOLDOWN" && retrySec) {
          applyCooldown(retrySec);
        }
        setStatus("error");
        setMessage(err.message);
        pushToast(err.message, "error");
      } else {
        const fallbackMsg = "Could not resend verification code.";
        setStatus("error");
        setMessage(fallbackMsg);
        pushToast(fallbackMsg, "error");
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-md mx-auto pixel-panel p-6 space-y-4">
        <h1 className="font-arcade-title text-base text-[#f5b935]">VERIFY EMAIL</h1>

        {user?.emailVerified || status === "verified" ? (
          <div className="space-y-4">
            <div
              data-testid="email-verified-banner"
              className="p-3 bg-[#1e7a3b] border-2 border-[#0a0d1a] text-xs text-white"
            >
              {message || "Your email address is verified!"}
            </div>
            <Link to="/play/classic" className="pixel-btn pixel-btn-green text-xs w-full">
              Start Playing
            </Link>
          </div>
        ) : (
          <>
            <p className="text-xs text-[#b8c2dc] leading-relaxed">
              Enter the <strong className="text-[#fef8e6]">6-digit verification code</strong> sent to{" "}
              <strong className="text-[#f5b935]">{user?.email || "your email address"}</strong> (expires in 15 minutes),
              or open the direct link in the email.
            </p>
            {providerUnconfigured && (
              <div
                role="alert"
                className="p-3 bg-[#92400e] border-2 border-[#0a0d1a] text-xs text-[#fef8e6]"
              >
                Outbound email delivery is not configured on this deployment yet. Configure{" "}
                <code className="font-bold">RESEND_API_KEY</code> (recommended) or{" "}
                <code className="font-bold">SMTP_HOST</code> in your server environment variables.
              </div>
            )}
            {status === "error" && (
              <div role="alert" className="p-3 bg-[#941f27] border-2 border-[#0a0d1a] text-xs text-white">
                {message}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitVerify(codeOrToken);
              }}
              className="space-y-3"
            >
              {!user && !paramToken && (
                <div className="space-y-1">
                  <label htmlFor="verify-email-input" className="block text-xs text-[#b8c2dc]">
                    Email Address
                  </label>
                  <input
                    id="verify-email-input"
                    type="email"
                    placeholder="pilot@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="pixel-input text-xs"
                  />
                </div>
              )}
              <div className="space-y-1">
                <label htmlFor="verify-code-input" className="block text-xs text-[#b8c2dc]">
                  {paramToken ? "Verification Token" : "6-Digit Verification Code"}
                </label>
                <input
                  id="verify-code-input"
                  type="text"
                  inputMode={paramToken ? "text" : "numeric"}
                  autoComplete="one-time-code"
                  placeholder={paramToken ? "Paste verification token..." : "123456"}
                  value={codeOrToken}
                  onChange={(e) => setCodeOrToken(e.target.value)}
                  required
                  className={
                    paramToken
                      ? "pixel-input text-xs"
                      : "pixel-input text-center font-mono text-lg tracking-[0.4em]"
                  }
                />
              </div>
              <button
                type="submit"
                disabled={status === "verifying"}
                data-testid="verify-email-submit-btn"
                className="pixel-btn pixel-btn-primary text-xs w-full py-2.5"
              >
                {status === "verifying" ? "VERIFYING..." : "VERIFY CODE"}
              </button>
            </form>
            {user && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  data-testid="resend-verification-btn"
                  disabled={resending || resendCooldown > 0}
                  onClick={() => void handleResend()}
                  className="pixel-btn pixel-btn-secondary text-xs w-full disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {resending
                    ? "SENDING CODE..."
                    : resendCooldown > 0
                      ? `WAIT ${resendCooldown}s TO RESEND CODE`
                      : "Resend 6-Digit Code"}
                </button>
                {resendCooldown > 0 && (
                  <p className="text-[11px] text-center text-[#b8c2dc]" aria-live="polite">
                    You can request a new verification code in <strong>{resendCooldown}s</strong>.
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}

export function ForgotPasswordPage() {
  const RESET_COOLDOWN_KEY = "skyhop_reset_resend_until";
  const [email, setEmail] = useState("");
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [devToken, setDevToken] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [providerUnconfigured, setProviderUnconfigured] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(() => readCooldownRemaining(RESET_COOLDOWN_KEY));

  const isResetCoolingDown = cooldown > 0;
  useEffect(() => {
    if (!isResetCoolingDown) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => {
        const next = Math.max(0, prev - 1);
        if (next === 0) writeCooldownSeconds(RESET_COOLDOWN_KEY, 0);
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isResetCoolingDown]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || cooldown > 0) return;
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        message: string;
        emailProviderConfigured?: boolean;
        devResetToken?: string;
        devResetCode?: string;
      }>("/api/auth/forgot-password", {
        method: "POST",
        body: { email },
      });
      setSentMessage(res.message);
      setProviderUnconfigured(res.emailProviderConfigured === false);
      setDevToken(res.devResetToken ?? null);
      setDevCode(res.devResetCode ?? null);
      if (res.emailProviderConfigured !== false) {
        setCooldown(60);
        writeCooldownSeconds(RESET_COOLDOWN_KEY, 60);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not send password reset code.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-md mx-auto pixel-panel p-6 space-y-4">
        <h1 className="font-arcade-title text-base text-[#f5b935]">FORGOT PASSWORD</h1>
        <p className="text-xs text-[#b8c2dc]">
          Enter your email address and we will send a single-use 6-digit reset code and direct reset link.
        </p>

        {error && (
          <div role="alert" className="p-3 bg-[#941f27] border-2 border-[#0a0d1a] text-xs text-white">
            {error}
          </div>
        )}

        {providerUnconfigured && (
          <div role="alert" className="p-3 bg-[#92400e] border-2 border-[#0a0d1a] text-xs text-[#fef8e6]">
            Outbound email delivery is not configured on this server yet (<code>RESEND_API_KEY</code> or{" "}
            <code>SMTP_HOST</code>).
          </div>
        )}

        {sentMessage && (
          <div className="p-3 bg-[#1e7a3b] border-2 border-[#0a0d1a] text-xs text-white space-y-2">
            <p>{sentMessage}</p>
            <Link
              to={`/reset-password?email=${encodeURIComponent(email)}`}
              className="block underline font-bold text-[#fef08a]"
            >
              Enter 6-Digit Reset Code &rarr;
            </Link>
            {devCode && (
              <p className="text-[11px] text-[#fef08a]">
                Dev Reset Code: <strong className="font-mono tracking-widest">{devCode}</strong>
              </p>
            )}
            {devToken && (
              <Link
                to={`/reset-password?token=${encodeURIComponent(devToken)}`}
                className="block underline font-bold text-[#fef08a]"
              >
                Open Dev Reset Link
              </Link>
            )}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-3">
          <input
            type="email"
            required
            placeholder="pilot@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="pixel-input text-xs"
          />
          <button
            type="submit"
            disabled={loading || cooldown > 0}
            className="pixel-btn pixel-btn-primary text-xs w-full disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? "SENDING..." : cooldown > 0 ? `WAIT ${cooldown}s TO RESEND` : "SEND RESET CODE"}
          </button>
        </form>
      </div>
    </Layout>
  );
}

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { pushToast } = useApp();
  const paramToken = searchParams.get("token") ?? "";
  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  const [codeOrToken, setCodeOrToken] = useState(paramToken);
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const isSixDigitCode = (val: string) => /^\d{6}$/.test(val.replace(/\s+/g, ""));

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const trimmed = codeOrToken.trim();
      const body = isSixDigitCode(trimmed)
        ? { email: email.trim(), code: trimmed.replace(/\s+/g, ""), newPassword }
        : { token: trimmed, newPassword };

      await apiRequest("/api/auth/reset-password", {
        method: "POST",
        body,
      });
      pushToast("Password reset successful! Please sign in.", "success");
      navigate("/login");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Reset failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-md mx-auto pixel-panel p-6 space-y-4">
        <h1 className="font-arcade-title text-base text-[#f5b935]">RESET PASSWORD</h1>
        {error && (
          <div role="alert" className="p-3 bg-[#941f27] border-2 border-[#0a0d1a] text-xs text-white">
            {error}
          </div>
        )}
        <form onSubmit={onSubmit} className="space-y-3">
          {!paramToken && (
            <input
              type="email"
              required
              placeholder="Account email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="pixel-input text-xs"
            />
          )}
          <input
            type="text"
            required
            inputMode={paramToken ? "text" : "numeric"}
            autoComplete="one-time-code"
            placeholder={paramToken ? "Reset token" : "6-digit reset code (e.g. 123456)"}
            value={codeOrToken}
            onChange={(e) => setCodeOrToken(e.target.value)}
            className={
              paramToken
                ? "pixel-input text-xs"
                : "pixel-input text-center font-mono text-base tracking-[0.35em]"
            }
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="New password (8+ chars, letters & numbers)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="pixel-input text-xs"
          />
          <button type="submit" disabled={loading} className="pixel-btn pixel-btn-green text-xs w-full">
            {loading ? "UPDATING..." : "UPDATE PASSWORD"}
          </button>
        </form>
      </div>
    </Layout>
  );
}
