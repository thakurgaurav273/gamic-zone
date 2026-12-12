import { useCallback, useEffect, useState } from "react";
import { Copy, Check, Mail, RotateCw, X, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { authAPI, type PendingInvite, type TeamMember } from "@/lib/api";
import { playerLink, staffVenue } from "@/lib/venue";
import { Notice } from "@/components/auth/AuthShell";
import { EmptyState, ErrorState, LoadingRows, PageHeader } from "@/components/admin/kit";

type Role = TeamMember["role"];
const ROLES: { value: Role; label: string; help: string }[] = [
  { value: "admin", label: "Admin", help: "Everything, including team, money and settings" },
  { value: "staff", label: "Staff", help: "Counter: sessions, queue, orders, payments" },
  { value: "chef", label: "Kitchen", help: "Food orders and kitchen stock" },
];
const roleLabel = (r: string) => ROLES.find((x) => x.value === r)?.label ?? r;

const days = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));

export default function Team() {
  const { toast } = useToast();
  const { confirm, ConfirmationDialog } = useConfirmation();
  const venue = staffVenue();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("staff");
  const [sending, setSending] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await authAPI.team();
      setMembers(data.members);
      setInvites(data.invites);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Couldn't load your team.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const fail = (err: unknown, fallback: string) =>
    toast({ title: fallback, description: err instanceof Error ? err.message : undefined, variant: "destructive" });

  const sendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError(null);
    setSending(true);
    try {
      await authAPI.invite(email.trim(), role);
      toast({ title: "Invite sent", description: `${email.trim()} will get an email with a link to join.` });
      setEmail("");
      load();
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : "Couldn't send the invite.");
    } finally {
      setSending(false);
    }
  };

  const changeRole = async (m: TeamMember, next: Role) => {
    if (next === m.role) return;
    try {
      await authAPI.setRole(m.userId, next);
      toast({ title: "Role changed", description: `${m.name} is now ${roleLabel(next)}.` });
      load();
    } catch (err) {
      fail(err, "Couldn't change the role");
    }
  };

  const remove = (m: TeamMember) =>
    confirm({
      title: `Remove ${m.name}?`,
      description: `They won't be able to sign in to ${venue?.name ?? "this venue"} any more. Their past sessions and orders stay.`,
      confirmText: "Remove",
      variant: "destructive",
      onConfirm: async () => {
        try {
          await authAPI.removeMember(m.userId);
          toast({ title: "Removed", description: `${m.name} no longer has access.` });
          load();
        } catch (err) {
          fail(err, "Couldn't remove them");
        }
      },
    });

  const resend = async (inv: PendingInvite) => {
    try {
      await authAPI.resendInvite(inv.id);
      toast({ title: "Invite sent again", description: inv.email });
      load();
    } catch (err) {
      fail(err, "Couldn't resend the invite");
    }
  };

  const revoke = async (inv: PendingInvite) => {
    try {
      await authAPI.revokeInvite(inv.id);
      toast({ title: "Invite cancelled", description: `The link sent to ${inv.email} no longer works.` });
      load();
    } catch (err) {
      fail(err, "Couldn't cancel the invite");
    }
  };

  const link = venue ? playerLink(venue.slug) : null;
  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Copy this link", description: link });
    }
  };

  return (
    <div className="max-w-3xl space-y-10 [&>header]:mb-0">
      <ConfirmationDialog />
      <PageHeader title="Team" description={`Who can sign in to ${venue?.name ?? "your venue"}, and what they can do.`} />

      {link && (
        <section aria-labelledby="player-link" className="rounded-lg border border-border bg-card p-5">
          <h2 id="player-link" className="font-semibold">
            Player booking link
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Players open this to book and pay at {venue?.name}. Print it as a QR code on each table and at the counter.
          </p>
          <div className="mt-3 flex gap-2">
            <Input readOnly value={link} className="font-mono text-sm" onFocus={(e) => e.currentTarget.select()} />
            <Button variant="outline" onClick={copyLink} className="shrink-0">
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </section>
      )}

      <section aria-labelledby="invite">
        <h2 id="invite" className="font-semibold">
          Invite someone
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">They'll get an email with a link to set their own password.</p>
        <form onSubmit={sendInvite} className="mt-4 grid gap-3 sm:grid-cols-[1fr_170px_auto]" noValidate>
          <label className="sr-only" htmlFor="invite-email">
            Email
          </label>
          <Input
            id="invite-email"
            type="email"
            inputMode="email"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoCapitalize="none"
            spellCheck={false}
          />
          <Select value={role} onValueChange={(v) => setRole(v as Role)}>
            <SelectTrigger aria-label="Role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROLES.map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="submit" disabled={sending || !email.trim()}>
            <Mail />
            {sending ? "Sending…" : "Send invite"}
          </Button>
        </form>
        <p className="mt-2 text-xs text-muted-foreground">{ROLES.find((r) => r.value === role)?.help}.</p>
        {inviteError && (
          <div className="mt-3">
            <Notice tone="error">{inviteError}</Notice>
          </div>
        )}
      </section>

      {loadError && <ErrorState compact message={loadError} onRetry={load} />}

      {invites.length > 0 && (
        <section aria-labelledby="pending">
          <h2 id="pending" className="font-semibold">
            Waiting to join
          </h2>
          <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
            {invites.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium [overflow-wrap:anywhere]">{inv.email}</p>
                  <p className="text-sm text-muted-foreground">
                    {roleLabel(inv.role)}, link expires in {days(inv.expiresAt)} {days(inv.expiresAt) === 1 ? "day" : "days"}
                  </p>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => resend(inv)}>
                    <RotateCw />
                    Resend
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => revoke(inv)}>
                    <X />
                    Cancel
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="members">
        <h2 id="members" className="font-semibold">
          Members
        </h2>
        {loading ? (
          <LoadingRows rows={3} columns={3} className="mt-3 rounded-lg border border-border" />
        ) : members.length <= 1 ? (
          <>
            <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
              {members.map((m) => (
                <li key={m.userId} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium [overflow-wrap:anywhere]">{m.name}{m.isYou && <span className="ml-2 text-sm font-normal text-muted-foreground">(you)</span>}</p>
                    <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{m.email ?? `Signs in as ${m.username}`}</p>
                  </div>
                  <span className="text-sm text-muted-foreground">{roleLabel(m.role)}</span>
                </li>
              ))}
            </ul>
            <EmptyState compact icon={UserPlus} title="It's just you so far" body="Invite your counter staff and kitchen above. Each person gets their own sign-in, so you can see who did what." />
          </>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
            {members.map((m) => (
              <li key={m.userId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium [overflow-wrap:anywhere]">
                    {m.name}
                    {m.isYou && <span className="ml-2 text-sm font-normal text-muted-foreground">(you)</span>}
                  </p>
                  <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{m.email ?? `Signs in as ${m.username}`}</p>
                </div>
                {m.isYou ? (
                  <span className="text-sm text-muted-foreground">{roleLabel(m.role)}</span>
                ) : (
                  <div className="flex items-center gap-1">
                    <Select value={m.role} onValueChange={(v) => changeRole(m, v as Role)}>
                      <SelectTrigger className="h-9 w-[120px]" aria-label={`Role for ${m.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLES.map((r) => (
                          <SelectItem key={r.value} value={r.value}>
                            {r.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button variant="ghost" size="sm" onClick={() => remove(m)}>
                      Remove
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
