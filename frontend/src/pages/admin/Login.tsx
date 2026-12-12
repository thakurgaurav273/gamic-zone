import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, authAPI } from "@/lib/api";
import { AuthShell, Field, Notice, PasswordInput, homeFor, useCooldown } from "@/components/auth/AuthShell";

type Problem =
  | { kind: "error"; message: string }
  | { kind: "unverified"; email: string | null }
  | null;

export default function AdminLogin() {
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [problem, setProblem] = useState<Problem>(null);
  const [resent, setResent] = useState(false);
  const [signupOpen, setSignupOpen] = useState(false);
  const cooldown = useCooldown(60);

  const notice = (location.state as { notice?: string } | null)?.notice;

  useEffect(() => {
    let cancelled = false;
    authAPI.signupStatus().then((s) => !cancelled && setSignupOpen(s.open)).catch(() => {});
    if (!localStorage.getItem("authToken")) {
      setChecking(false);
      return;
    }
    authAPI
      .getProfile()
      .then((p) => !cancelled && navigate(homeFor(p.role), { replace: true }))
      .catch(() => {
        authAPI.logout();
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProblem(null);
    setResent(false);
    setBusy(true);
    try {
      const { user } = await authAPI.login(identifier.trim(), password);
      navigate(homeFor(user.role), { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === "email_unverified") {
        setProblem({ kind: "unverified", email: err.body.email ?? null });
      } else {
        setProblem({ kind: "error", message: err instanceof Error ? err.message : "Couldn't sign in. Try again." });
      }
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (problem?.kind !== "unverified" || !problem.email) return;
    cooldown.start();
    try {
      await authAPI.resendVerification(problem.email);
      setResent(true);
    } catch (err) {
      setProblem({ kind: "error", message: err instanceof Error ? err.message : "Couldn't send the email." });
    }
  };

  if (checking) {
    return <div className="min-h-screen bg-background" aria-busy="true" />;
  }

  return (
    <AuthShell
      title="Sign in to your venue"
      subtitle="For owners, staff and the kitchen."
      footer={
        signupOpen ? (
          <>
            Running a gaming café?{" "}
            <Link to="/admin/signup" className="font-medium text-foreground underline-offset-4 hover:underline">
              Create a venue account
            </Link>
          </>
        ) : undefined
      }
    >
      <form onSubmit={submit} className="space-y-5" noValidate>
        {notice && !problem && <Notice tone="success">{notice}</Notice>}
        {problem?.kind === "error" && <Notice tone="error">{problem.message}</Notice>}
        {problem?.kind === "unverified" && (
          <Notice tone="info">
            <p>
              Confirm your email first. We sent a link to <b>{problem.email ?? "your inbox"}</b>.
            </p>
            {problem.email && (
              <p className="mt-2">
                {resent ? "Sent again. Check spam if it isn't there in a minute. " : null}
                <button
                  type="button"
                  onClick={resend}
                  disabled={cooldown.left > 0}
                  className="font-medium text-primary underline-offset-4 hover:underline disabled:text-muted-foreground disabled:no-underline"
                >
                  {cooldown.left > 0 ? `Resend in ${cooldown.left}s` : "Resend the link"}
                </button>
              </p>
            )}
          </Notice>
        )}

        <Field label="Email or username" htmlFor="identifier">
          <Input
            id="identifier"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            required
          />
        </Field>

        <Field
          label="Password"
          htmlFor="password"
          action={
            <Link to="/admin/forgot-password" className="text-sm text-muted-foreground hover:text-foreground">
              Forgot password?
            </Link>
          }
        >
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" />
        </Field>

        <Button type="submit" size="lg" className="w-full" disabled={busy || !identifier || !password}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </AuthShell>
  );
}
