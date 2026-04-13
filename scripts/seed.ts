/**
 * Seed script using the Microsoft Research Paraphrase Corpus (MRPC)
 *
 * Dataset: 5800 labeled sentence pairs
 *   Quality=1 → paraphrase pair  (should score HIGH  → detected as plagiarism)
 *   Quality=0 → non-paraphrase   (should score LOW   → passes)
 *
 * Strategy:
 *   1. Submit the #1 sentence of each pair to build the corpus
 *   2. Submit the #2 sentence and observe the score
 *   3. Print a summary: paraphrase pairs should score higher than non-paraphrase pairs
 */

const API = "http://localhost:3000";
const DATASET_URL =
  "https://dl.fbaipublicfiles.com/senteval/senteval_data/msr_paraphrase_train.txt";

// How many pairs to test (keep small to limit OpenAI API calls)
const PARAPHRASE_PAIRS = 5;   // Quality=1
const NON_PARAPHRASE_PAIRS = 5; // Quality=0

interface Pair {
  quality: number; // 1 = paraphrase, 0 = not
  id1: string;
  id2: string;
  text1: string;
  text2: string;
}

async function fetchDataset(): Promise<Pair[]> {
  console.log("Fetching MRPC dataset...");
  const res = await fetch(DATASET_URL);
  const raw = await res.text();
  const lines = raw.trim().split("\n").slice(1); // skip header

  return lines.map((line) => {
    const [quality, id1, id2, text1, text2] = line.split("\t");
    return {
      quality: parseInt(quality!),
      id1: id1!,
      id2: id2!,
      text1: text1!,
      text2: text2!,
    };
  });
}

async function submit(externalId: string, content: string, metadata: Record<string, unknown>) {
  const res = await fetch(`${API}/submissions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ externalId, content, metadata }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Submit failed [${res.status}]: ${err}`);
  }
  return res.json() as Promise<{
    submissionId: string;
    result: string;
    score: number | null;
    minhashScore: number | null;
    embeddingScore: number | null;
    topMatch: { submissionId: string; externalId: string; score: number } | null;
    isFirst: boolean;
    checkedAgainst: number;
    processingMs: number;
  }>;
}

async function main() {
  const all = await fetchDataset();

  const paraphrasePairs = all.filter((p) => p.quality === 1).slice(0, PARAPHRASE_PAIRS);
  const nonParaphrasePairs = all.filter((p) => p.quality === 0).slice(0, NON_PARAPHRASE_PAIRS);
  const testPairs = [...paraphrasePairs, ...nonParaphrasePairs];

  console.log(`\nSelected ${PARAPHRASE_PAIRS} paraphrase pairs + ${NON_PARAPHRASE_PAIRS} non-paraphrase pairs\n`);

  // Step 1: Submit all #1 sentences as the corpus
  console.log("── Step 1: Building corpus (submitting sentence #1 of each pair) ──");
  for (const pair of testPairs) {
    const res = await submit(`mrpc-corpus-${pair.id1}`, pair.text1, {
      source: "mrpc",
      pairId: pair.id1,
      role: "corpus",
      quality: pair.quality,
    });
    console.log(`  [${res.isFirst ? "FIRST" : `score=${res.score}`}] ${pair.text1.slice(0, 60)}...`);
  }

  // Step 2: Submit all #2 sentences and check scores
  console.log("\n── Step 2: Checking sentence #2 against corpus ──\n");

  const results: Array<{
    quality: number;
    text2: string;
    score: number | null;
    minhashScore: number | null;
    embeddingScore: number | null;
    result: string;
    processingMs: number;
  }> = [];

  for (const pair of testPairs) {
    const res = await submit(`mrpc-check-${pair.id2}`, pair.text2, {
      source: "mrpc",
      pairId: pair.id2,
      role: "check",
      quality: pair.quality,
    });

    results.push({
      quality: pair.quality,
      text2: pair.text2,
      score: res.score,
      minhashScore: res.minhashScore,
      embeddingScore: res.embeddingScore,
      result: res.result,
      processingMs: res.processingMs,
    });

    const label = pair.quality === 1 ? "PARAPHRASE    " : "NON-PARAPHRASE";
    const expected = pair.quality === 1 ? "high score" : "low score";
    console.log(`  [${label}] score=${res.score ?? "null"} minhash=${res.minhashScore ?? "null"} embed=${res.embeddingScore ?? "null"} result=${res.result} (expected: ${expected})`);
    console.log(`    "${pair.text2.slice(0, 80)}..."`);
    console.log();
  }

  // Step 3: Summary
  const paraScores = results.filter((r) => r.quality === 1).map((r) => r.score ?? 0);
  const nonParaScores = results.filter((r) => r.quality === 0).map((r) => r.score ?? 0);

  const avg = (arr: number[]) => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;

  console.log("── Summary ──────────────────────────────────");
  console.log(`  Paraphrase pairs     avg score: ${avg(paraScores)} / 10,000`);
  console.log(`  Non-paraphrase pairs avg score: ${avg(nonParaScores)} / 10,000`);
  console.log(`  Correct if paraphrase avg > non-paraphrase avg`);
  console.log(`  Paraphrase avg ${avg(paraScores) > avg(nonParaScores) ? "✓ higher" : "✗ lower — check threshold"} than non-paraphrase avg`);
  console.log("─────────────────────────────────────────────\n");
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
