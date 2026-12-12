import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { authAPI, type StaffUser } from "@/lib/api";
import { Field, Notice, PasswordInput } from "@/components/auth/AuthShell";
import { LoadingRows, PageHeader } from "@/components/admin/kit";

export default function Account() {
  const { toast } = useToast();
  const [user, setUser] = useState<StaffUser | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ tone: "error" | "success" | "info"; text: string } | null>(null);

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [changing, setChanging] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  useEffect(() => {
    authAPI
      .getProfile()
      .then((p) => {
        setUser(p);
        setName(p.name);
        setEmail(p.email ?? "");
      })
      .catch(() => {});
  }, []);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setProfileMsg(null);
    setSaving(true);
    try {
      const body: { name?: string; email?: string } = {};
      if (name.trim() !== user.name) body.name = name.trim();
      if (email.trim().toLowerCase() !== (user.email ?? "")) body.email = email.trim();
      const res = await authAPI.updateProfile(body);
      setUser(res.user);
      setEmail(res.user.email ?? "");
      setProfileMsg(
        res.confirmationSentTo
          ? { tone: "info", text: `We sent a link to ${res.confirmationSentTo}. Your email changes when you open it.` }
          : { tone: "success", text: "Saved." }
      );
    } catch (err) {
      setProfileMsg({ tone: "error", text: err instanceof Error ? err.message : "Couldn't save." });
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (next.length < 8) return setPwError("Use at least 8 characters for the new password.");
    setChanging(true);
    try {
      await authAPI.changePassword(current, next);
      setCurrent("");
      setNext("");
      toast({ title: "Password changed", description: "Other devices have been signed out." });
    } catch (err) {
      setPwError(err instanceof Error ? err.message : "Couldn't change the password.");
    } finally {
      setChanging(false);
    }
  };

  if (!user) return <LoadingRows rows={4} columns={2} className="max-w-md rounded-lg border border-border" />;

  const dirty = name.trim() !== user.name || email.trim().toLowerCase() !== (user.email ?? "");

  return (
    <div className="max-w-md space-y-10 [&>header]:mb-0">
      <PageHeader
        title="Your account"
        description={<>You sign in as <b className="text-foreground">{user.email ?? user.username}</b>.</>}
      />

      <form onSubmit={saveProfile} className="space-y-5" noValidate>
        <h2 className="font-semibold">Details</h2>
        {!user.email && (
          <Notice tone="info">Add an email so you can reset your password if you forget it.</Notice>
        )}
        {user.pendingEmail && (
          <Notice tone="info">
            Waiting for you to confirm <b>{user.pendingEmail}</b>. Check that inbox for the link.
          </Notice>
        )}
        {profileMsg && <Notice tone={profileMsg.tone}>{profileMsg.text}</Notice>}
        <Field label="Name" htmlFor="name">
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </Field>
        <Field label="Email" htmlFor="email" hint="Used to sign in and for password resets.">
          <Input
            id="email"
            type="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            autoCapitalize="none"
          />
        </Field>
        <Button type="submit" disabled={saving || !dirty || !name.trim()}>
          {saving ? "Saving…" : "Save details"}
        </Button>
      </form>

      <form onSubmit={changePassword} className="space-y-5" noValidate>
        <h2 className="font-semibold">Password</h2>
        {pwError && <Notice tone="error">{pwError}</Notice>}
        <Field label="Current password" htmlFor="current">
          <PasswordInput id="current" value={current} onChange={setCurrent} autoComplete="current-password" />
        </Field>
        <Field label="New password" htmlFor="new" hint="At least 8 characters. Signs you out on other devices.">
          <PasswordInput id="new" value={next} onChange={setNext} autoComplete="new-password" />
        </Field>
        <Button type="submit" variant="outline" disabled={changing || !current || !next}>
          {changing ? "Changing…" : "Change password"}
        </Button>
      </form>
    </div>
  );
}
