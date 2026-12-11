import { goalById, goalByTier, type GoalId } from '../../shared/catalog';

const SIZES = {
  sm: 'px-2 py-1 text-[10px]',
  md: 'px-3 py-1.5 text-xs',
  lg: 'px-4 py-2 text-sm',
} as const;

export default function GoalBadge({
  goalId,
  tier,
  size = 'md',
  showPoints = true,
}: {
  goalId?: GoalId;
  tier?: number;
  size?: keyof typeof SIZES;
  showPoints?: boolean;
}) {
  const goal = goalId ? goalById(goalId) : goalByTier(tier ?? 1);
  if (!goal) return null;
  return (
    <span
      className={`inline-flex items-center gap-2 rounded border font-bold uppercase tracking-wider ${SIZES[size]}`}
      style={{
        color: goal.color,
        borderColor: `${goal.color}55`,
        backgroundColor: `${goal.color}14`,
      }}
    >
      <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: goal.color }} aria-hidden="true" />
      {goal.name}
      {showPoints && <span className="tabular-nums opacity-80">{goal.points.toLocaleString()}</span>}
    </span>
  );
}
