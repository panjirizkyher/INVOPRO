/**
 * Points math — centi-point integer arithmetic (1.00 point == 100).
 * Centralised so backend, DB and API never disagree.
 */

export const CENTI = 100;

/** Whole-number rounding consistent everywhere. */
export function roundCenti(n) {
  return Math.round(Number(n));
}

/**
 * points_earned (centi) =
 *   (base_points + (quantity × points_per_unit))      // per unit
 *   × priority_multiplier (centi / 100)
 *   × (1 + sla_adjustment_percent / 100)
 * then clamped to [min_points, max_points] when set.
 */
export function computeCentiPoints({
  basePoints = 0,
  quantity = 0,
  pointsPerUnit = 0,
  priorityMultiplier = 100, // centi, 100 = x1.00
  slaAdjustmentPercent = 0,
  minPoints = null,
  maxPoints = null,
}) {
  const unitPart = basePoints + quantity * pointsPerUnit;
  const afterPrio = (unitPart * priorityMultiplier) / 100;
  const afterSla = afterPrio * (1 + slaAdjustmentPercent / 100);
  let result = roundCenti(afterSla);

  if (minPoints !== null && minPoints !== undefined && result < minPoints) result = minPoints;
  if (maxPoints !== null && maxPoints !== undefined && result > maxPoints) result = maxPoints;
  return result;
}

/** Convert stored centi-points to a display decimal string, e.g. 150 -> "1.50". */
export function toDisplayPoints(centi) {
  return (Number(centi) / CENTI).toFixed(2);
}

/** Parse a decimal point input (from API/RPC) to centi int. e.g. "1.5" -> 150. */
export function fromDisplayPoints(display) {
  return roundCenti(Number(display) * CENTI);
}

export default {
  CENTI, roundCenti, computeCentiPoints, toDisplayPoints, fromDisplayPoints,
};
