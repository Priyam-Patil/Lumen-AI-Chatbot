"use client";

import { useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import { PasswordField } from "../auth-gate";

export default function ResetPasswordForm({ valid }: { valid: boolean }) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < 12) { setMessage("Use a password with at least 12 characters."); return; }
    if (password !== confirmation) { setMessage("Passwords do not match."); return; }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset", password, confirmPassword: confirmation }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not reset your password.");
      setPassword("");
      setConfirmation("");
      setSuccess(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not reset your password.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="access-screen">
    <motion.section className="access-card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <div className="logo large" aria-hidden="true"><span /></div>
      <h1>Lumen AI</h1>
      <p>Illuminate your curiosity.</p>
      <h2>{success ? "Password updated" : valid ? "Choose a new password" : "Recovery link expired"}</h2>
      {success ? <p role="status">Your password has been updated. Sign in with your new password.</p>
        : valid ? <form onSubmit={submit}>
          <PasswordField id="new-password" label="New password" value={password} onChange={setPassword} minLength={12} autoComplete="new-password" />
          <PasswordField id="confirm-password" label="Confirm new password" value={confirmation} onChange={setConfirmation} minLength={12} autoComplete="new-password" />
          <small className="auth-hint">Use at least 12 characters.</small>
          <button className="done-button" type="submit" disabled={busy}>{busy ? "Updating…" : "Update password"}</button>
        </form> : <p role="alert">This recovery link is invalid or expired. Request a new link from the sign in page.</p>}
      {message && <p role="alert">{message}</p>}
      <div className="auth-links"><Link href="/">Back to sign in</Link></div>
    </motion.section>
  </main>;
}
