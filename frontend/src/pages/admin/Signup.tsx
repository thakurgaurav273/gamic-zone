import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, authAPI } from "@/lib/api";
import { AuthShell, Field, Notice, PasswordInput, useCooldown } from "@/components/auth/AuthShell";

const SITE_URL = import.meta.env.VITE_SITE_URL || "https://joyrack.rentrik.in";

export default function AdminSignup() {
  const [status, setStatus] = useState<"loading" | "open" | "closed">("loading");
  const [venueName, setVenueName] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; taken?: boolean } | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const cooldown = useCooldown(60);

  useEffect(() => {
    authAPI
      .signupStatus()
      .then((s) => setStatus(s.open ? "open" : "closed"))
      .catch(() => setStatus("closed"));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError({ message: "Use at least 8 characters for your password." });
      return;
    }
    setBusy(true);
    try {
      const res = await authAPI.signup({ venueName: venueName.trim(), name: name.trim(), email: email.trim(), password });
      setSentTo(res.email);
      cooldown.start();
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : "Couldn't create the account. Try again.",
        taken: err instanceof ApiError && err.code === "email_taken",
      });
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!sentTo) return;
    cooldown.start();
    try {
      await authAPI.resendVerification(sentTo);
      setResent(true);
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : "Couldn't send the email." });
    }
  };

  if (status === "loading") return <div className="min-h-screen bg-background" aria-busy="true" />;

  if (status === "closed") {
    return (
      <AuthShell
        title="Sign-ups are by invite for now"
        subtitle="We're onboarding venues one at a time. Tell us about yours and we'll set you up."
        footer={
          <>
            Already have an account?{" "}
            <Link to="/admin/login" className="font-medium text-foreground underline-offset-4 hover:underline">
              Sign in
            </Link>
          </>
        }
      >
        <Button asChild size="lg" className="w-full">
          <a href={`${SITE_URL}/contact`}>Talk to us</a>
        </Button>
      </AuthShell>
    );
  }

  if (sentTo) {
    return (
      <AuthShell
        title="Check your inbox"
        subtitle={
          <>
            We sent a link to <b className="text-foreground">{sentTo}</b>. Open it to confirm your email and get into{" "}
            {venueName.trim() || "your venue"}.
          </>
        }
        footer={
          <>
            Wrong address?{" "}
            <button
              type="button"
              className="font-medium text-foreground underline-offset-4 hover:underline"
              onClick={() => {
                setSentTo(null);
                setResent(false);
              }}
            >
              Use a different email
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {resent && <Notice tone="success">Sent again. It can take a minute, and sometimes lands in spam.</Notice>}
          {error && <Notice tone="error">{error.message}</Notice>}
          <Button variant="outline" size="lg" className="w-full" onClick={resend} disabled={cooldown.left > 0}>
            {cooldown.left > 0 ? `Resend the link in ${cooldown.left}s` : "Resend the link"}
          </Button>
          <p className="text-sm text-muted-foreground">The link works for 48 hours.</p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Put your venue on Joyrack"
      subtitle="Players book and pay from their phones, and you see every station live. Set up takes a few minutes."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/admin/login" className="font-medium text-foreground underline-offset-4 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-5" noValidate>
        {error && (
          <Notice tone="error">
            {error.message}
            {error.taken && (
              <>
                {" "}
                <Link to="/admin/forgot-password" className="font-medium underline underline-offset-4">
                  Reset password
                </Link>
              </>
            )}
          </Notice>
        )}

        <Field label="Venue name" htmlFor="venueName" hint="Players see this when they book.">
          <Input
            id="venueName"
            value={venueName}
            onChange={(e) => setVenueName(e.target.value)}
            autoComplete="organization"
            maxLength={80}
            autoFocus
            required
          />
        </Field>
        <Field label="Your name" htmlFor="name">
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} required />
        </Field>
        <Field label="Email" htmlFor="email" hint="You'll sign in with this. We'll send a link to confirm it.">
          <Input
            id="email"
            type="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 8 characters.">
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="new-password" />
        </Field>

        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={busy || !venueName.trim() || !name.trim() || !email.trim() || !password}
        >
          {busy ? "Creating your venue…" : "Create venue account"}
        </Button>
      </form>
    </AuthShell>
  );
}
