const MINHASH_WEIGHT = 0.4;
const EMBEDDING_WEIGHT = 0.6;

export function computeHybridScore(
  minhashJaccard: number,
  cosineSim: number
): number {
  const raw = minhashJaccard * MINHASH_WEIGHT + cosineSim * EMBEDDING_WEIGHT;
  return Math.round(raw * 10_000);
}

export function getVerdict(
  score: number,
  threshold: number
): "pass" | "review" | "fail" {
  if (score >= threshold) return "fail";
  if (score >= threshold * 0.75) return "review";
  return "pass";
}

