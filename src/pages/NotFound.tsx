import { LinkButton } from '../components/ui';

export default function NotFound() {
  return (
    <div className="shell flex min-h-[60vh] flex-col items-center justify-center py-16 text-center">
      <p className="label">Error 404</p>
      <h1 className="mt-2 text-5xl font-extrabold">Off the pitch</h1>
      <p className="mt-3 max-w-sm text-sm text-zinc-400">
        That page is not here. The ball went out of play.
      </p>
      <div className="mt-6 flex gap-3">
        <LinkButton to="/">Home</LinkButton>
        <LinkButton to="/play" variant="secondary">Play</LinkButton>
      </div>
    </div>
  );
}
