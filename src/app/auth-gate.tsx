"use client";

import { useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { Eye, EyeOff } from "lucide-react";

type AuthMode = "login" | "register" | "verify" | "recover" | "reset";

export function PasswordField({ id = "auth-password", label, value, onChange, minLength, autoComplete }: {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  minLength: number;
  autoComplete: string;
}) {
  const [visible, setVisible] = useState(false);
  const action = `${visible ? "Hide" : "Show"} ${label.toLowerCase()}`;
  return <>
    <label htmlFor={id}>{label}</label>
    <div className="password-field">
      <input id={id} type={visible ? "text" : "password"} minLength={minLength} autoComplete={autoComplete} required value={value} onChange={(event) => onChange(event.target.value)} />
      <button type="button" aria-label={action} aria-pressed={visible} title={action} onClick={() => setVisible((current) => !current)}>
        {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
      </button>
    </div>
  </>;
}

export default function AuthGate({ onAuthenticated, initialMode = "login" }: { onAuthenticated: () => void; initialMode?: AuthMode }) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: mode, email, password, token }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Authentication failed.");
      if (mode === "register") {
        setMode("verify");
        setMessage("Check your email for the 8-digit verification code.");
      } else if (mode === "verify" || mode === "login" || mode === "reset") {
        onAuthenticated();
      } else {
        setMessage("If the address is registered, a recovery email has been sent.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  const title: Record<AuthMode, string> = {
    login: "Welcome back",
    register: "Create your account",
    verify: "Verify your email",
    recover: "Reset your password",
    reset: "Choose a new password",
  };

  return (
    <main className="access-screen">
      <motion.section className="access-card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <div className="logo large" aria-hidden="true"><span /></div>
        <h1>Lumen AI</h1>
        <p>Illuminate your curiosity.</p>
        <h2>{title[mode]}</h2>
        <form onSubmit={submit}>
          {mode !== "reset" && <>
            <label htmlFor="auth-email">Email address</label>
            <input id="auth-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </>}
          {(mode === "login" || mode === "register" || mode === "reset") && <>
            <PasswordField key={mode} label={mode === "reset" ? "New password" : "Password"} value={password} onChange={setPassword} minLength={mode === "login" ? 1 : 12} autoComplete={mode === "login" ? "current-password" : "new-password"} />
            {mode !== "login" && <small className="auth-hint">Use at least 12 characters.</small>}
          </>}
          {mode === "verify" && <>
            <label htmlFor="auth-token">8-digit email verification code</label>
            <input id="auth-token" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" minLength={8} maxLength={8} required value={token} onChange={(event) => setToken(event.target.value.replace(/\D/g, "").slice(0, 8))} />
          </>}
          <button className="done-button" type="submit" disabled={busy}>
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : mode === "register" ? "Create account" : mode === "verify" ? "Verify email" : mode === "recover" ? "Send recovery email" : "Update password"}
          </button>
        </form>
        {message && <p role="status" aria-live="polite">{message}</p>}
        <div className="auth-links">
          {mode === "login" && <>
            <button type="button" onClick={() => { setMessage(""); setMode("register"); }}>Create an account</button>
            <button type="button" onClick={() => { setMessage(""); setMode("recover"); }}>Forgot password?</button>
          </>}
          {(mode === "register" || mode === "verify" || mode === "recover" || mode === "reset") && <button type="button" onClick={() => { setMessage(""); setMode("login"); }}>Back to sign in</button>}
        </div>
      </motion.section>
    </main>
  );
}
