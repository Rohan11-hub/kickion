import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthShell from '../components/AuthShell';
import { Button, ErrorNote } from '../components/ui';
import { useAuth } from '../state/AuthContext';
import { ApiError } from '../lib/api';

export default function Signup() {
  const { signup, user } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) {
    navigate('/play', { replace: true });
    return null;
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanName = username.trim();
    if (cleanName.length < 3) return setError('Username must be at least 3 characters.');
    if (!/^[a-zA-Z0-9_]+$/.test(cleanName)) return setError('Use letters, numbers and underscores only.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.');
    if (password.length < 8) return setError('Password must be at least 8 characters.');

    setBusy(true);
    setError('');
    try {
      await signup(cleanName, email.trim(), password);
      navigate('/play', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create your account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Free to play"
      title="Create your account"
      subtitle="You get The Rookie for free. Score points, then sign the big names."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-bold text-turf-300 hover:text-turf-200">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="username" className="label mb-1.5 block">Username</label>
          <input
            id="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            className="w-full rounded border-2 border-ink-500 bg-ink-950/70 px-3 py-2.5 text-sm text-white focus:border-turf-500 focus:outline-none"
            placeholder="striker99"
            maxLength={18}
            required
          />
        </div>
        <div>
          <label htmlFor="email" className="label mb-1.5 block">Email</label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            className="w-full rounded border-2 border-ink-500 bg-ink-950/70 px-3 py-2.5 text-sm text-white focus:border-turf-500 focus:outline-none"
            placeholder="you@example.com"
            required
          />
        </div>
        <div>
          <label htmlFor="password" className="label mb-1.5 block">Password</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            className="w-full rounded border-2 border-ink-500 bg-ink-950/70 px-3 py-2.5 text-sm text-white focus:border-turf-500 focus:outline-none"
            placeholder="At least 8 characters"
            required
          />
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? 'Creating account…' : 'Create free account'}
        </Button>
        <p className="text-center text-[10px] uppercase tracking-[0.14em] text-zinc-600">
          Starter player included · No payment
        </p>
      </form>
    </AuthShell>
  );
}
