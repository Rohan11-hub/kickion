import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AuthShell from '../components/AuthShell';
import { Button, ErrorNote } from '../components/ui';
import { useAuth } from '../state/AuthContext';
import { ApiError } from '../lib/api';

export default function Login() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') ?? '/';
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) {
    navigate(next, { replace: true });
    return null;
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!identifier.trim() || !password) {
      setError('Enter your username or email and your password.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await login(identifier.trim(), password);
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not log in.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Log in"
      subtitle="Your balance, squad and game history are waiting."
      footer={
        <>
          New to KICKION?{' '}
          <Link to="/signup" className="font-bold text-turf-300 hover:text-turf-200">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="identifier" className="label mb-1.5 block">Username or email</label>
          <input
            id="identifier"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            autoComplete="username"
            className="w-full rounded border-2 border-ink-500 bg-ink-950/70 px-3 py-2.5 text-sm text-white focus:border-turf-500 focus:outline-none"
            placeholder="striker99"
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
            autoComplete="current-password"
            className="w-full rounded border-2 border-ink-500 bg-ink-950/70 px-3 py-2.5 text-sm text-white focus:border-turf-500 focus:outline-none"
            placeholder="••••••••"
            required
          />
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
    </AuthShell>
  );
}
