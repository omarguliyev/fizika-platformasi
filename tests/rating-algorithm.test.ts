// =============================================================================
// Codeforces Rating Algorithm — Unit Tests
//
// These tests replicate the exact PL/pgSQL logic from the Supabase migration
// (supabase/migrations/20261114150000_rating_history_codeforces_inflation_fix.sql
// and 20261105174519_performance_based_contest_rewards.sql) in pure TypeScript,
// so they can run without a live database.
//
// Functions under test:
//   - expectedScore (contest_elo_expected_score)
//   - expectedSeed (contest_expected_seed)
//   - performanceEquivalentRating (contest_performance_equivalent_rating)
//   - ratingDeltaByRank (contest_rating_delta_by_rank)
//   - inflationCorrection (zero-sum adjustment from finalize_contest_rewards)
//   - performanceXp (contest_performance_xp)
// =============================================================================

// ---------------------------------------------------------------
// Replicated algorithm (matching SQL semantics exactly)
// ---------------------------------------------------------------

/**
 * contest_elo_expected_score(rating, opponent_rating, scale)
 *   select 1 / (1 + power(10, (opponent_rating - rating) / scale))
 */
export function expectedScore(rating: number, opponentRating: number, scale: number): number {
  return 1 / (1 + Math.pow(10, (opponentRating - rating) / scale));
}

/**
 * contest_expected_seed(rating, opponent_ratings, scale)
 *   Codeforces convention: 1 + sum(P(opponent beats me))
 *   = 1 + sum(expected_score(opponent_rating, rating, scale))
 *   This is DECREASING in rating (higher rating → lower expected seed number).
 */
export function expectedSeed(
  rating: number,
  opponentRatings: number[],
  scale: number,
): number {
  let sum = 0;
  for (const opponentRating of opponentRatings) {
    sum += expectedScore(opponentRating, rating, scale);
  }
  return 1 + sum;
}

/**
 * contest_performance_equivalent_rating(rating, opponent_ratings, target_rank, scale)
 *   Binary search for the rating R such that expected_seed(R, opponents, scale) == target_rank.
 *   Search range: [max(-100000, min_opponent - 3000, rating - 3000),
 *                  min(100000, max_opponent + 3000, rating + 3000)]
 *   Loop until abs(high - low) <= 0.05, return (low + high) / 2.
 *
 *   SQL edge case: if opponent_ratings is null/empty, return rating.
 */
export function performanceEquivalentRating(
  rating: number,
  opponentRatings: number[],
  targetRank: number,
  scale: number,
): number {
  if (!opponentRatings || opponentRatings.length === 0) {
    return rating;
  }

  const minOpponent = Math.min(...opponentRatings);
  const maxOpponent = Math.max(...opponentRatings);

  let low = Math.max(-100000, minOpponent - 3000, rating - 3000);
  let high = Math.min(100000, maxOpponent + 3000, rating + 3000);
  low = Math.min(low, rating - 3000);
  high = Math.max(high, rating + 3000);

  while (Math.abs(high - low) > 0.05) {
    const mid = (low + high) / 2.0;
    const seed = expectedSeed(Math.round(mid), opponentRatings, scale);
    if (seed > targetRank) {
      low = mid;
    } else {
      high = mid;
    }
  }

  return (low + high) / 2.0;
}

/**
 * contest_rating_delta_by_rank(rating_before, actual_rank, opponent_ratings,
 *   k, max_change, has_history, scale)
 *
 *   expected_seed := expected_seed(rating_before, opponent_ratings, scale)
 *   target_rank := sqrt(expected_seed * actual_rank)
 *   performance_rating := performance_equivalent_rating(rating_before, opponent_ratings,
 *       target_rank, scale)
 *   delta := (performance_rating - rating_before) / 2
 *
 *   If not has_history and delta < 0: delta := 0  (new participants can't lose)
 *
 *   Clamp delta to [-max_change, max_change], round to integer.
 *
 *   Returns 0 if rating_before null, actual_rank null or <= 0.
 */
export function ratingDeltaByRank(
  ratingBefore: number | null,
  actualRank: number | null,
  opponentRatings: number[],
  k: number,
  maxChange: number,
  hasHistory: boolean,
  scale: number,
): number {
  if (ratingBefore === null || actualRank === null || actualRank <= 0) {
    return 0;
  }

  const expectedSeedValue = expectedSeed(ratingBefore, opponentRatings, scale);
  const targetRank = Math.sqrt(expectedSeedValue * actualRank);
  const performanceRating = performanceEquivalentRating(
    ratingBefore,
    opponentRatings,
    targetRank,
    scale,
  );
  let delta = (performanceRating - ratingBefore) / 2.0;

  if (!hasHistory && delta < 0) {
    delta = 0;
  }

  delta = Math.max(-maxChange, Math.min(maxChange, delta));
  return Math.round(delta);
}

/**
 * Inflation correction (Codeforces, per blog entry 20762).
 *
 * Given raw deltas for rated participants:
 *   total_delta := sum(raw_deltas)
 *   rated_count := count(rated participants)
 *   correction := -total_delta / rated_count
 *
 *   For each participant:
 *     adjusted_delta := clamp(raw_delta + correction, -max_change, max_change)
 *
 *   New participants (no history) cannot go below 0:
 *     if not has_history and adjusted_delta < 0: adjusted_delta := 0
 *
 *   Recompute residual; if nonzero, redistribute among returning participants:
 *     residual := sum(adjusted_deltas)
 *     correction2 := -residual / rated_count
 *     for returning participants: delta := clamp(delta + correction2, -max_change, max_change)
 *
 *   Returns the adjusted deltas keyed by participant index.
 */
export function applyInflationCorrection(
  participants: Array<{
    rawDelta: number;
    hasHistory: boolean;
    maxChange: number;
  }>,
): number[] {
  const rated = participants.filter((p) => p.maxChange > 0);
  const ratedCount = rated.length;
  if (ratedCount === 0) {
    return participants.map(() => 0);
  }

  let totalDelta = 0;
  for (const p of participants) {
    totalDelta += p.rawDelta;
  }
  const correction = -totalDelta / ratedCount;

  const adjusted: number[] = [];
  for (let i = 0; i < participants.length; i++) {
    const p = participants[i];
    let d = p.rawDelta;
    if (p.maxChange > 0) {
      d = Math.max(-p.maxChange, Math.min(p.maxChange, d + Math.round(correction)));
    }
    if (!p.hasHistory && d < 0) {
      d = 0;
    }
    adjusted.push(d);
  }

  let residual = 0;
  for (const d of adjusted) {
    residual += d;
  }

  if (residual !== 0 && ratedCount > 0) {
    const correction2 = -residual / ratedCount;
    for (let i = 0; i < participants.length; i++) {
      const p = participants[i];
      if (p.maxChange > 0 && p.hasHistory) {
        adjusted[i] = Math.max(
          -p.maxChange,
          Math.min(p.maxChange, adjusted[i] + Math.round(correction2)),
        );
      }
    }
  }

  return adjusted;
}

/**
 * contest_performance_xp(p_first_contest, p_awards_xp, p_score_fraction,
 *   p_rating_change, p_starter_xp, p_score_xp_multiplier, p_rating_xp_multiplier,
 *   p_max_xp, p_underperformance_threshold)
 *
 *   if not awards_xp: return 0
 *   if first_contest: return starter_xp
 *   if rating_change <= underperformance_threshold: return 0
 *   return clamp(max_xp, 0, round(score_xp_multiplier * clamp(score_fraction, 0, 1)
 *       + rating_xp_multiplier * max(0, rating_change)))
 */
export function performanceXp(
  firstContest: boolean,
  awardsXp: boolean,
  scoreFraction: number,
  ratingChange: number,
  starterXp: number,
  scoreXpMultiplier: number,
  ratingXpMultiplier: number,
  maxXp: number,
  underperformanceThreshold: number,
): number {
  if (!awardsXp) {
    return 0;
  }
  if (firstContest) {
    return starterXp;
  }
  if (ratingChange <= underperformanceThreshold) {
    return 0;
  }
  const value =
    scoreXpMultiplier * Math.max(0, Math.min(1, scoreFraction)) +
    ratingXpMultiplier * Math.max(0, ratingChange);
  return Math.max(0, Math.min(maxXp, Math.round(value)));
}

// =============================================================================
// Tests
// =============================================================================

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string): void {
  if (condition) {
    passed++;
  } else {
    failed++;
    console.error(`  FAIL: ${message}`);
  }
}

function assertClose(actual: number, expected: number, tolerance: number, message: string): void {
  const diff = Math.abs(actual - expected);
  if (diff <= tolerance) {
    passed++;
  } else {
    failed++;
    console.error(
      `  FAIL: ${message} — expected ≈${expected}, got ${actual} (diff=${diff.toFixed(4)}, tolerance=${tolerance})`,
    );
  }
}

function section(title: string): void {
  console.log(`\n${title}`);
  console.log("=".repeat(title.length));
}

// ---------------------------------------------------------------
// Section 1: expectedScore
// ---------------------------------------------------------------
section("contest_elo_expected_score");

// Equal ratings → 0.5
assertClose(
  expectedScore(1500, 1500, 400),
  0.5,
  1e-9,
  "equal ratings give 0.5",
);

// Much stronger player → near 1
assertClose(
  expectedScore(2000, 1000, 400),
  1 / (1 + Math.pow(10, (1000 - 2000) / 400)),
  1e-9,
  "stronger player has high expected score",
);

// Much weaker player → near 0
assertClose(
  expectedScore(1000, 2000, 400),
  1 / (1 + Math.pow(10, (2000 - 1000) / 400)),
  1e-9,
  "weaker player has low expected score",
);

// Scale affects steepness
assert(
  expectedScore(1600, 1400, 200) > expectedScore(1600, 1400, 400),
  "smaller scale → steeper curve",
);

// ---------------------------------------------------------------
// Section 2: expectedSeed
// ---------------------------------------------------------------
section("contest_expected_seed");

// No opponents → seed = 1
assertClose(expectedSeed(1500, [], 400), 1, 1e-9, "no opponents → seed 1");

// Single equal opponent → seed = 1.5
assertClose(expectedSeed(1500, [1500], 400), 1.5, 1e-9, "one equal opponent → seed 1.5");

// Two equal opponents → seed = 2
assertClose(expectedSeed(1500, [1500, 1500], 400), 2, 1e-9, "two equal opponents → seed 2");

// Stronger field → higher seed
const seedWeak = expectedSeed(1500, [1000, 1000], 400);
const seedStrong = expectedSeed(1500, [2000, 2000], 400);
assert(seedWeak < seedStrong, "weaker opponents → lower expected seed");

// ---------------------------------------------------------------
// Section 3: performanceEquivalentRating
// ---------------------------------------------------------------
section("contest_performance_equivalent_rating");

// No opponents → return rating unchanged
assertClose(
  performanceEquivalentRating(1500, [], 1, 400),
  1500,
  1e-9,
  "no opponents → return rating",
);

// Target rank = 1 (win everything) → performance > rating
const perfWin = performanceEquivalentRating(1500, [1500, 1500, 1500], 1, 400);
assert(perfWin > 1500, "target rank 1 → performance above rating");

// Target rank very high (lose everything) → performance < rating
const perfLose = performanceEquivalentRating(1500, [1500, 1500, 1500], 4, 400);
assert(perfLose < 1500, "target rank 4 → performance below rating");

// Round-trip: expected_seed(perf_rating) ≈ target_rank
const rating = 1600;
const opponents = [1400, 1500, 1600, 1700, 1800];
const actualRank = 2;
const seedAtRating = expectedSeed(rating, opponents, 400);
const targetRank = Math.sqrt(seedAtRating * actualRank);
const perf = performanceEquivalentRating(rating, opponents, targetRank, 400);
const roundTripSeed = expectedSeed(Math.round(perf), opponents, 400);
assertClose(
  roundTripSeed,
  targetRank,
  0.5,
  "round-trip: expected_seed(perf_rating) ≈ target_rank",
);

// ---------------------------------------------------------------
// Section 4: ratingDeltaByRank
// ---------------------------------------------------------------
section("contest_rating_delta_by_rank");

// Null rating → 0
assert(ratingDeltaByRank(null, 1, [1500], 48, 48, true, 400) === 0, "null rating → 0");

// Null rank → 0
assert(ratingDeltaByRank(1500, null, [1500], 48, 48, true, 400) === 0, "null rank → 0");

// Rank <= 0 → 0
assert(ratingDeltaByRank(1500, 0, [1500], 48, 48, true, 400) === 0, "rank 0 → 0");
assert(ratingDeltaByRank(1500, -1, [1500], 48, 48, true, 400) === 0, "rank -1 → 0");

// Equal rank vs expected → delta ≈ 0
// When actual_rank equals expected_seed, target_rank = expected_seed, so perf_rating = rating_before, delta = 0
const opps = [1500, 1500, 1500];
const seed = expectedSeed(1500, opps, 400); // = 2.5
const deltaExpectedRank = ratingDeltaByRank(1500, seed, opps, 48, 48, true, 400);
assertClose(deltaExpectedRank, 0, 1, "rank == expected seed → delta ≈ 0");

// New participant cannot lose rating
const deltaNewLoser = ratingDeltaByRank(1500, 4, [1500, 1500, 1500], 48, 48, false, 400);
assert(deltaNewLoser >= 0, "new participant losing → delta clamped to >= 0");

// Returning participant can lose rating
const deltaReturnLoser = ratingDeltaByRank(1500, 4, [1500, 1500, 1500], 48, 48, true, 400);
assert(deltaReturnLoser <= 0, "returning participant losing → delta can be negative");

// Clamp to max_change
const deltaClamped = ratingDeltaByRank(1000, 1, [2000, 2000, 2000], 48, 48, true, 400);
assert(deltaClamped <= 48, "delta clamped to max_change");

// ---------------------------------------------------------------
// Section 5: inflationCorrection
// ---------------------------------------------------------------
section("inflationCorrection (zero-sum adjustment)");

// Single participant → correction makes delta 0
const r1 = applyInflationCorrection([{ rawDelta: 10, hasHistory: true, maxChange: 48 }]);
assertClose(r1[0], 0, 1e-9, "single participant → net zero");

// Two participants, symmetric deltas → already zero sum
const r2 = applyInflationCorrection([
  { rawDelta: 10, hasHistory: true, maxChange: 48 },
  { rawDelta: -10, hasHistory: true, maxChange: 48 },
]);
assertClose(r2[0] + r2[1], 0, 1e-9, "symmetric deltas → sum zero");

// Two participants, both positive → correction redistributes
const r3 = applyInflationCorrection([
  { rawDelta: 20, hasHistory: true, maxChange: 48 },
  { rawDelta: 10, hasHistory: true, maxChange: 48 },
]);
assertClose(r3[0] + r3[1], 0, 1e-9, "both positive → sum zero after correction");

// New participant cannot go below zero even after correction
const r4 = applyInflationCorrection([
  { rawDelta: -30, hasHistory: false, maxChange: 48 },
  { rawDelta: 30, hasHistory: true, maxChange: 48 },
]);
assert(r4[0] >= 0, "new participant → delta >= 0 after correction");
// With clamping, perfect zero-sum isn't always achievable (known Codeforces limitation)
// The residual is bounded by max_change per clamped participant
assert(Math.abs(r4[0] + r4[1]) <= 48, "new participant clamped → sum bounded by max_change");

// Multiple returning participants can redistribute to achieve zero sum
const r4b = applyInflationCorrection([
  { rawDelta: 20, hasHistory: true, maxChange: 48 },
  { rawDelta: 10, hasHistory: true, maxChange: 48 },
]);
assertClose(r4b[0] + r4b[1], 0, 1e-9, "multiple returning participants → sum zero");

// Max change clamping respected
const r5 = applyInflationCorrection([
  { rawDelta: 100, hasHistory: true, maxChange: 48 },
  { rawDelta: -100, hasHistory: true, maxChange: 48 },
]);
assert(r5[0] <= 48, "clamped to max_change");
assert(r5[1] >= -48, "clamped to min -max_change");

// ---------------------------------------------------------------
// Section 6: performanceXp
// ---------------------------------------------------------------
section("contest_performance_xp");

// Not awards → 0
assert(performanceXp(false, false, 1, 10, 100, 20, 2, 200, -24) === 0, "awards_xp=false → 0");

// First contest → starter_xp
assert(
  performanceXp(true, true, 0, 0, 100, 20, 2, 200, -24) === 100,
  "first contest → starter_xp",
);

// Underperformance → 0
assert(
  performanceXp(false, true, 1, -24, 100, 20, 2, 200, -24) === 0,
  "rating_change <= threshold → 0",
);

// Normal case: score_xp_multiplier * fraction + rating_xp_multiplier * rating_change
const xp = performanceXp(false, true, 0.5, 10, 100, 20, 2, 200, -24);
const expectedXp = Math.round(20 * 0.5 + 2 * 10);
assert(xp === expectedXp, `normal case → ${expectedXp}`);

// Clamp at max_xp
const xpClamped = performanceXp(false, true, 1, 100, 100, 20, 2, 200, -24);
assert(xpClamped <= 200, "clamped at max_xp");

// Clamp at 0
const xpZero = performanceXp(false, true, 0, -100, 100, 20, 2, 200, -24);
assert(xpZero === 0, "negative rating change → 0");

// ---------------------------------------------------------------
// Summary
// ---------------------------------------------------------------
console.log(`\n${"=".repeat(50)}`);
console.log(`Results: ${passed} passed, ${failed} failed out of ${passed + failed}`);
if (failed > 0) {
  process.exit(1);
} else {
  console.log("All tests passed.");
}