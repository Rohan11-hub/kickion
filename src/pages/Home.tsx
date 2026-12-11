import { Link } from 'react-router-dom';
import { GOALS, MAX_GAME_SCORE, PLAYERS, QUESTIONS_PER_GAME, activePlayerDef } from '../../shared/catalog';
import StadiumScene from '../components/StadiumScene';
import KickUps from '../components/KickUps';
import { Chip, LinkButton, Panel, Points, SectionHeading } from '../components/ui';
import { useAuth } from '../state/AuthContext';

const STEPS = [
  {
    number: '01',
    title: 'Answer seven',
    body: 'Every game is exactly seven football questions, pulled at random from the KICKION bank.',
  },
  {
    number: '02',
    title: 'Rarer wins more',
    body: 'Each answer has a rarity. The rarer your pick, the better the goal it earns you.',
  },
  {
    number: '03',
    title: 'Spend your score',
    body: 'Your points are the currency. Buy players, pick your favourite, see them on the pitch.',
  },
];

export default function Home() {
  const { user, owned } = useAuth();
  const player = activePlayerDef(user?.activePlayer);
  const ownedIds = new Set(owned.map((item) => item.playerId));

  return (
    <div>
      {/* ---------------------------------- hero --------------------------------- */}
      <section className="relative overflow-hidden border-b border-ink-700">
        <div className="absolute inset-0">
          <StadiumScene />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/55 to-ink-950/25" />
        <div className="absolute inset-0 bg-gradient-to-r from-ink-950/85 via-ink-950/30 to-ink-950/70" />
        <div className="absolute inset-0 dotgrid opacity-[0.12]" />

        <div className="shell relative grid items-center gap-6 py-8 sm:py-12 lg:grid-cols-[1.02fr_0.98fr] lg:gap-4 lg:py-14">
          <div className="order-2 lg:order-1">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Chip color="turf">Football rarity arcade</Chip>
              <Chip color="muted">{QUESTIONS_PER_GAME} questions · {GOALS.length} goals</Chip>
            </div>

            <h1 className="text-[2.1rem] font-extrabold leading-[1.05] sm:text-5xl lg:text-[3.4rem]">
              Answer rare.
              <br />
              <span className="text-turf-400">Score goals.</span>
              <br />
              Build your squad.
            </h1>

            <p className="mt-4 max-w-md text-sm leading-relaxed text-zinc-300 sm:text-base">
              Seven football questions stand between you and the perfect game. A common answer is
              a tap-in. A rare one is a bicycle kick. Your score is your money — spend it on
              football players.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <LinkButton to={user ? '/play' : '/signup'} size="lg">
                {user ? 'Play now' : 'Start free'}
              </LinkButton>
              <LinkButton to="/shop" variant="secondary" size="lg">
                Shop
              </LinkButton>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-400">
              {user ? (
                <span className="inline-flex items-center gap-2">
                  Your balance
                  <Points amount={user.points} className="text-turf-300" />
                </span>
              ) : (
                <span>Free account. The Rookie is your starter.</span>
              )}
              <span className="inline-flex items-center gap-1.5">
                Max game
                <span className="font-bold text-gold-400">{MAX_GAME_SCORE.toLocaleString()}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                {PLAYERS.length} players to collect
              </span>
            </div>
          </div>

          <div className="order-1 lg:order-2">
            <div className="relative mx-auto w-full max-w-[420px]">
              <div className="pointer-events-none absolute inset-x-6 bottom-6 top-10 rounded-full bg-turf-500/10 blur-2xl" />
              <KickUps player={player} />
              <div className="relative mx-auto -mt-2 flex w-full max-w-[320px] items-center justify-between gap-3 rounded-lg border border-ink-600 bg-ink-900/90 px-3 py-2.5 backdrop-blur-sm">
                <div className="min-w-0">
                  <p className="label text-[9px]">Active player</p>
                  <p className="truncate text-sm font-bold text-white">{player.name}</p>
                  <p className="truncate text-[11px] text-zinc-400">{player.team}</p>
                </div>
                <Link
                  to="/shop"
                  className="shrink-0 rounded border border-turf-500/40 bg-turf-500/10 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-turf-300 hover:bg-turf-500/20"
                >
                  Change
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* goal ticker */}
        <div className="relative overflow-hidden border-t border-ink-700/70 bg-ink-950/80 py-2">
          <div className="flex w-[200%] animate-marquee gap-8 whitespace-nowrap will-change-transform">
            {[0, 1].map((copy) => (
              <div key={copy} className="flex shrink-0 items-center gap-8 pr-8">
                {GOALS.map((goal) => (
                  <span key={`${copy}-${goal.id}`} className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em]">
                    <span className="h-2 w-2" style={{ backgroundColor: goal.color }} />
                    <span className="text-zinc-400">{goal.name}</span>
                    <span style={{ color: goal.color }}>{goal.points}</span>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* -------------------------------- how it works --------------------------- */}
      <section className="shell py-12">
        <SectionHeading eyebrow="How KICKION works" title="Three steps to the bicycle kick" />
        <div className="grid gap-4 sm:grid-cols-3">
          {STEPS.map((step) => (
            <Panel key={step.number} className="relative overflow-hidden p-5">
              <span className="absolute right-3 top-2 text-4xl font-extrabold text-ink-700">{step.number}</span>
              <h3 className="relative text-base">{step.title}</h3>
              <p className="relative mt-2 text-sm leading-relaxed text-zinc-400">{step.body}</p>
            </Panel>
          ))}
        </div>
      </section>

      {/* --------------------------------- goal ladder -------------------------- */}
      <section className="shell pb-12">
        <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <Panel className="p-5 sm:p-6">
            <SectionHeading eyebrow="The ladder" title="Rarity → goal → points" />
            <ul className="divide-y divide-ink-700/70">
              {[...GOALS].reverse().map((goal) => (
                <li key={goal.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="flex items-center gap-3">
                    <span className="h-7 w-1.5 rounded-sm" style={{ backgroundColor: goal.color }} />
                    <span>
                      <span className="block text-sm font-semibold text-zinc-100">{goal.name}</span>
                      <span className="text-[11px] uppercase tracking-wider text-zinc-500">
                        {goal.rarityLabel} answer
                      </span>
                    </span>
                  </span>
                  <span className="font-bold tabular-nums" style={{ color: goal.color }}>
                    {goal.points.toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>

          <div className="flex flex-col gap-4">
            <Panel className="flex-1 p-5 sm:p-6">
              <SectionHeading eyebrow="Your squad" title={user ? `${owned.length} player${owned.length === 1 ? '' : 's'} owned` : 'Start with The Rookie'} />
              <p className="text-sm leading-relaxed text-zinc-400">
                {user
                  ? 'Pick any player you own and they take the pitch on the homepage and in every game. More players unlock as you score.'
                  : 'Every new account gets The Rookie for free. Score points, then bring in current stars, legends and icons.'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {PLAYERS.slice(0, 6).map((item) => (
                  <Link
                    key={item.id}
                    to="/shop"
                    className={`rounded border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                      item.id === player.id
                        ? 'border-turf-500/60 bg-turf-500/10 text-turf-300'
                        : ownedIds.has(item.id)
                          ? 'border-ink-500 bg-ink-800 text-zinc-300 hover:border-turf-600'
                          : 'border-ink-700 bg-ink-900 text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    {item.name}
                  </Link>
                ))}
              </div>
              <LinkButton to="/shop" variant="secondary" size="sm" className="mt-5">
                Open the shop
              </LinkButton>
            </Panel>

            <Panel className="bg-gradient-to-br from-turf-800/40 to-ink-900 p-5 sm:p-6">
              <h3 className="text-base">Ready for kick-off?</h3>
              <p className="mt-2 text-sm text-zinc-300">
                Seven questions. No clock. Answer with the rare name you trust.
              </p>
              <LinkButton to={user ? '/play' : '/signup'} size="md" className="mt-4">
                {user ? 'Play now' : 'Create account'}
              </LinkButton>
            </Panel>

            <Panel className="bg-gradient-to-br from-gold-400/10 to-ink-900 p-5 sm:p-6">
              <Chip color="gold">3-2-1</Chip>
              <h3 className="mt-2 text-base">Two clubs, one player</h3>
              <p className="mt-2 text-sm text-zinc-300">
                Name a footballer who played for both clubs. Twenty seconds a round, and the rarer
                the name, the better the goal.
              </p>
              <LinkButton to="/321" variant="gold" size="md" className="mt-4">
                Play 3-2-1
              </LinkButton>
            </Panel>
          </div>
        </div>
      </section>
    </div>
  );
}
