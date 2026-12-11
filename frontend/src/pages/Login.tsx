import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { Logo } from '@/components/Logo';
import { customerAPI } from '@/lib/api';
import { setCustomerSession, updateCustomerProfile, useCustomer } from '@/lib/customerAuth';
import { cn } from '@/lib/utils';

type Step = 'phone' | 'code' | 'name';

/** Phone + one-time code sign-in. No passwords; bookings made with the same number appear afterwards. */
export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as any)?.from || '/my-bookings';
  const customer = useCustomer();

  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [devMode, setDevMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const verifying = useRef(false);

  useEffect(() => {
    if (customer && step === 'phone') navigate(from, { replace: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const sendCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    if (phone.length !== 10) {
      setError('Enter your 10-digit mobile number.');
      return;
    }
    setBusy(true);
    try {
      const res = await customerAPI.requestOtp(phone);
      setDevMode(res.devMode);
      setStep('code');
      setCode('');
      setResendIn(30);
    } catch (err: any) {
      setError(err.message || "We couldn't send a code. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const verify = async (value: string) => {
    if (value.length !== 6 || verifying.current) return;
    verifying.current = true;
    setError(null);
    setBusy(true);
    try {
      const res = await customerAPI.verifyOtp(phone, value);
      setCustomerSession(res.token, res.customer);
      if (!res.customer.name) {
        setStep('name');
      } else {
        navigate(from, { replace: true });
      }
    } catch (err: any) {
      setError(err.message || "That code didn't work.");
      setCode('');
    } finally {
      setBusy(false);
      verifying.current = false;
    }
  };

  const saveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      navigate(from, { replace: true });
      return;
    }
    setBusy(true);
    try {
      const res = await customerAPI.updateName(name.trim());
      updateCustomerProfile(res.customer);
    } catch {
      /* name is optional; carry on */
    } finally {
      setBusy(false);
      navigate(from, { replace: true });
    }
  };

  return (
    <div className="min-h-screen gradient-mesh">
      <div className="mx-auto flex min-h-screen max-w-md flex-col px-5 pb-10 pt-4 lg:min-h-[calc(100vh-4rem)] lg:justify-center lg:pt-0">
        <div className="flex items-center justify-between lg:hidden">
          <Button
            variant="ghost"
            size="icon"
            className="-ml-2"
            aria-label="Back"
            onClick={() => (step === 'code' ? setStep('phone') : navigate(-1))}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <Logo size="sm" />
          <span className="w-10" />
        </div>

        <motion.div
          key={step}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="mt-10 lg:mt-0 lg:rounded-3xl lg:border lg:border-border lg:bg-card lg:p-8 lg:shadow-soft"
        >
          {step === 'phone' && (
            <form onSubmit={sendCode} noValidate>
              <h1 className="font-display text-[1.75rem] font-bold leading-tight tracking-[-0.03em] text-foreground">
                Sign in with your phone
              </h1>
              <p className="mt-2 text-muted-foreground">
                See every booking made with your number, on any device. No password needed.
              </p>

              <div className="mt-8 space-y-2">
                <Label htmlFor="login-phone">Mobile number</Label>
                <div
                  className={cn(
                    'flex h-12 items-center overflow-hidden rounded-xl border bg-card focus-within:ring-2 focus-within:ring-ring',
                    error ? 'border-destructive' : 'border-input',
                  )}
                >
                  <span className="tabular flex h-full items-center border-r border-input px-3.5 text-sm text-muted-foreground">+91</span>
                  <input
                    id="login-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    autoFocus
                    placeholder="10-digit number"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    aria-invalid={!!error}
                    aria-describedby={error ? 'login-error' : undefined}
                    className="tabular h-full flex-1 bg-transparent px-3.5 text-base text-foreground outline-none placeholder:text-muted-foreground"
                  />
                </div>
              </div>

              {error && <p id="login-error" role="alert" className="mt-3 text-sm text-destructive">{error}</p>}

              <Button type="submit" size="lg" className="mt-6 h-12 w-full" disabled={busy}>
                {busy ? 'Sending…' : 'Send code'}
              </Button>
              <Button type="button" variant="ghost" className="mt-2 w-full text-muted-foreground" onClick={() => navigate(-1)}>
                Continue as guest
              </Button>
            </form>
          )}

          {step === 'code' && (
            <div>
              <h1 className="font-display text-[1.75rem] font-bold leading-tight tracking-[-0.03em] text-foreground">
                Enter your code
              </h1>
              <p className="mt-2 text-muted-foreground">
                We sent a 6-digit code to <span className="tabular font-medium text-foreground">+91 {phone}</span>.{' '}
                <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={() => setStep('phone')}>
                  Change
                </button>
              </p>

              {devMode && (
                <p className="mt-4 flex items-start gap-2 rounded-xl border border-primary/25 bg-primary/5 p-3 text-sm text-foreground">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  Test mode: no SMS is sent. Use code 123456.
                </p>
              )}

              <div className="mt-8 flex justify-center">
                <InputOTP
                  maxLength={6}
                  value={code}
                  onChange={(v) => {
                    setCode(v);
                    if (v.length === 6) verify(v);
                  }}
                  autoFocus
                  inputMode="numeric"
                  aria-label="6-digit code"
                  disabled={busy}
                >
                  <InputOTPGroup className="gap-2">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <InputOTPSlot key={i} index={i} className="h-12 w-11 rounded-lg border bg-card text-lg font-semibold first:rounded-lg last:rounded-lg" />
                    ))}
                  </InputOTPGroup>
                </InputOTP>
              </div>

              {error && <p role="alert" className="mt-4 text-center text-sm text-destructive">{error}</p>}

              <Button size="lg" className="mt-8 h-12 w-full" disabled={busy || code.length !== 6} onClick={() => verify(code)}>
                {busy ? 'Checking…' : 'Sign in'}
              </Button>
              <p className="tabular mt-4 text-center text-sm text-muted-foreground">
                {resendIn > 0 ? (
                  `Resend code in ${resendIn}s`
                ) : (
                  <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={() => sendCode()}>
                    Resend code
                  </button>
                )}
              </p>
            </div>
          )}

          {step === 'name' && (
            <form onSubmit={saveName}>
              <h1 className="font-display text-[1.75rem] font-bold leading-tight tracking-[-0.03em] text-foreground">
                You're in
              </h1>
              <p className="mt-2 text-muted-foreground">What should we call you? We'll fill it in for your bookings.</p>
              <div className="mt-8 space-y-2">
                <Label htmlFor="login-name">Name</Label>
                <Input
                  id="login-name"
                  autoComplete="name"
                  autoFocus
                  placeholder="Your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-12 bg-card"
                />
              </div>
              <Button type="submit" size="lg" className="mt-6 h-12 w-full" disabled={busy}>
                {name.trim() ? 'Save and continue' : 'Skip for now'}
              </Button>
            </form>
          )}
        </motion.div>
      </div>
    </div>
  );
}
