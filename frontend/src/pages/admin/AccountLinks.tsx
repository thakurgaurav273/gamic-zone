/**
 * Screens reached from emailed links (confirm email, reset password, accept invite, confirm new email)
 * and the "forgot password" request.
 */
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authAPI } from "@/lib/api";
import { AuthShell, Field, Notice, PasswordInput, homeFor, useCooldown } from "@/components/auth/AuthShell";

const BackToSignIn = () => (
  <Link to="/admin/login" className="font-medium text-foreground underline-offset-4 hover:underline">
    Back to sign in
  </Link>
);

const ROLE_LABEL: Record<string, string> = { admin: "an admin", staff: "staff", chef: "kitchen staff" };

/** Runs `fn` once per token, even under React StrictMode's double effects (links work only once). */
function useOnce(token: string | null, fn: (token: string) => void) {
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!token || done.current === token) return;
    done.current = token;
    fn(token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
}

export function VerifyEmail() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token");
  const [error, setError] = useState<string | null>(token ? null : "This link is missing its code. Open it from the email again.");

  useOnce(token, (t) => {
    authAPI
      .verifyEmail(t)
      .then(({ user }) => navigate(homeFor(user.role), { replace: true, state: { welcome: true } }))
      .catch((err) => setError(err instanceof Error ? err.message : "This link didn't work."));
  });

  if (!error) {
    return (
      <AuthShell title="Confirming your email…">
        <p className="text-sm text-muted-foreground">One moment.</p>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="That link didn't work" footer={<BackToSignIn />}>
      <Notice tone="error">{error}</Notice>
      <p className="mt-4 text-sm text-muted-foreground">
        Sign in with your email and password, and we'll offer to send a fresh link.
      </p>
    </AuthShell>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cooldown = useCooldown(60);

  const submit = async (e?: { preventDefault(): void }) => {
    e?.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await authAPI.forgotPassword(email.trim());
      setSent(true);
      cooldown.start();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send the email. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <AuthShell
        title="Check your inbox"
        subtitle={
          <>
            If <b className="text-foreground">{email.trim()}</b> has a Joyrack account, a reset link is on its way. It works for 1 hour.
          </>
        }
        footer={<BackToSignIn />}
      >
        {error && <Notice tone="error">{error}</Notice>}
        <Button variant="outline" size="lg" className="w-full mt-1" onClick={() => submit()} disabled={cooldown.left > 0 || busy}>
          {cooldown.left > 0 ? `Send again in ${cooldown.left}s` : "Send again"}
        </Button>
        <p className="mt-4 text-sm text-muted-foreground">
          Signed in with a username and never added an email? Ask your venue admin to reset it for you.
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter the email on your account and we'll send you a link to choose a new password."
      footer={<BackToSignIn />}
    >
      <form onSubmit={submit} className="space-y-5" noValidate>
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Email" htmlFor="email">
          <Input
            id="email"
            type="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            autoCapitalize="none"
            autoFocus
            required
          />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={busy || !email.trim()}>
          {busy ? "Sending…" : "Send reset link"}
        </Button>
      </form>
    </AuthShell>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError("Use at least 8 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    try {
      const { user } = await authAPI.resetPassword(token ?? "", password);
      navigate(homeFor(user.role), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't change the password.");
    } finally {
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <AuthShell title="That link is incomplete" footer={<BackToSignIn />}>
        <Notice tone="error">Open the link from the email again, or ask for a new one.</Notice>
        <Button asChild variant="outline" size="lg" className="w-full mt-4">
          <Link to="/admin/forgot-password">Send a new link</Link>
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="You'll be signed in, and signed out on your other devices."
      footer={<BackToSignIn />}
    >
      <form onSubmit={submit} className="space-y-5" noValidate>
        {error && (
          <Notice tone="error">
            {error}{" "}
            {/expired|already used/i.test(error) && (
              <Link to="/admin/forgot-password" className="font-medium underline underline-offset-4">
                Send a new link
              </Link>
            )}
          </Notice>
        )}
        <Field label="New password" htmlFor="password" hint="At least 8 characters.">
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="new-password" autoFocus />
        </Field>
        <Field label="Type it again" htmlFor="confirm">
          <PasswordInput id="confirm" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={busy || !password || !confirm}>
          {busy ? "Saving…" : "Save and sign in"}
        </Button>
      </form>
    </AuthShell>
  );
}

export function AcceptInvite() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token");
  const [invite, setInvite] = useState<Awaited<ReturnType<typeof authAPI.getInvite>> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(token ? null : "This invite link is incomplete.");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    authAPI
      .getInvite(token)
      .then(setInvite)
      .catch((err) => setLoadError(err instanceof Error ? err.message : "This invite didn't work."));
  }, [token]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!invite?.hasAccount && password.length < 8) return setError("Use at least 8 characters for your password.");
    setBusy(true);
    try {
      const { user } = await authAPI.acceptInvite(token!, { name: name.trim(), password });
      navigate(homeFor(user.role), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't accept the invite.");
    } finally {
      setBusy(false);
    }
  };

  if (loadError) {
    return (
      <AuthShell title="This invite can't be used" footer={<BackToSignIn />}>
        <Notice tone="error">{loadError}</Notice>
      </AuthShell>
    );
  }
  if (!invite) return <div className="min-h-screen bg-background" aria-busy="true" />;

  return (
    <AuthShell
      title={`Join ${invite.venueName}`}
      subtitle={`You've been added as ${ROLE_LABEL[invite.role] ?? invite.role}.`}
      footer={<BackToSignIn />}
    >
      <form onSubmit={submit} className="space-y-5" noValidate>
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Email" htmlFor="email">
          <Input id="email" value={invite.email} readOnly className="text-muted-foreground" />
        </Field>
        {invite.hasAccount ? (
          <Field
            label="Your Joyrack password"
            htmlFor="password"
            hint="You already have an account with this email. Sign in to add this venue to it."
            action={
              <Link to="/admin/forgot-password" className="text-sm text-muted-foreground hover:text-foreground">
                Forgot it?
              </Link>
            }
          >
            <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" autoFocus />
          </Field>
        ) : (
          <>
            <Field label="Your name" htmlFor="name" hint="Shown to the rest of the team.">
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus required />
            </Field>
            <Field label="Choose a password" htmlFor="password" hint="At least 8 characters.">
              <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="new-password" />
            </Field>
          </>
        )}
        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={busy || !password || (!invite.hasAccount && !name.trim())}
        >
          {busy ? "Joining…" : `Join ${invite.venueName}`}
        </Button>
      </form>
    </AuthShell>
  );
}

export function ConfirmEmailChange() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const [state, setState] = useState<{ ok: true; email: string } | { ok: false; error: string } | null>(
    token ? null : { ok: false, error: "This link is incomplete. Open it from the email again." }
  );

  useOnce(token, (t) => {
    authAPI
      .confirmEmail(t)
      .then((r) => setState({ ok: true, email: r.email }))
      .catch((err) => setState({ ok: false, error: err instanceof Error ? err.message : "This link didn't work." }));
  });

  if (!state) {
    return (
      <AuthShell title="Confirming your new email…">
        <p className="text-sm text-muted-foreground">One moment.</p>
      </AuthShell>
    );
  }
  if (state.ok === false) {
    return (
      <AuthShell title="That link didn't work" footer={<BackToSignIn />}>
        <Notice tone="error">{state.error}</Notice>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Email updated" footer={<BackToSignIn />}>
      <Notice tone="success">
        You'll sign in and get password resets at <b>{state.email}</b> from now on.
      </Notice>
    </AuthShell>
  );
}
