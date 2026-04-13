// MinHash + LSH for lexical near-duplicate detection
// Uses character-level 5-grams for short text sensitivity

const SHINGLE_SIZE = 5;
const NUM_HASHES = 128;
const LSH_BANDS = 16;
const ROWS_PER_BAND = NUM_HASHES / LSH_BANDS; // 8

// FNV-1a 32-bit hash — fast, good distribution
function fnv1a(str: string, seed: number): number {
  let hash = (2166136261 ^ seed) >>> 0;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

function extractShingles(text: string): Set<string> {
  const normalized = text.toLowerCase().replace(/\s+/g, " ").trim();
  const shingles = new Set<string>();
  for (let i = 0; i <= normalized.length - SHINGLE_SIZE; i++) {
    shingles.add(normalized.slice(i, i + SHINGLE_SIZE));
  }
  return shingles;
}

export function buildSignature(text: string): number[] {
  const shingles = extractShingles(text);
  if (shingles.size === 0) return new Array(NUM_HASHES).fill(0);

  const sig = new Array(NUM_HASHES).fill(Infinity);

  for (const shingle of shingles) {
    for (let i = 0; i < NUM_HASHES; i++) {
      const h = fnv1a(shingle, i);
      if (h < sig[i]!) sig[i] = h;
    }
  }

  return sig;
}

export function jaccardEstimate(sigA: number[], sigB: number[]): number {
  let matches = 0;
  for (let i = 0; i < sigA.length; i++) {
    if (sigA[i] === sigB[i]) matches++;
  }
  return matches / sigA.length;
}

function hashBand(band: number[]): string {
  return band.join(",");
}

export function lshBucketKeys(sig: number[]): string[] {
  const keys: string[] = [];
  for (let b = 0; b < LSH_BANDS; b++) {
    const band = sig.slice(b * ROWS_PER_BAND, (b + 1) * ROWS_PER_BAND);
    keys.push(`${b}:${hashBand(band)}`);
  }
  return keys;
}

// In-memory LSH index: bucket key → set of submission IDs
export class LshIndex {
  private buckets = new Map<string, Set<string>>();
  private submissionSigs = new Map<string, number[]>();

  add(submissionId: string, sig: number[]): void {
    this.submissionSigs.set(submissionId, sig);
    for (const key of lshBucketKeys(sig)) {
      if (!this.buckets.has(key)) this.buckets.set(key, new Set());
      this.buckets.get(key)!.add(submissionId);
    }
  }

  // Returns candidate IDs that share at least one LSH band
  getCandidates(sig: number[]): Set<string> {
    const candidates = new Set<string>();
    for (const key of lshBucketKeys(sig)) {
      const bucket = this.buckets.get(key);
      if (bucket) {
        for (const id of bucket) candidates.add(id);
      }
    }
    return candidates;
  }

  getSignature(submissionId: string): number[] | undefined {
    return this.submissionSigs.get(submissionId);
  }

  get size(): number {
    return this.submissionSigs.size;
  }
}
