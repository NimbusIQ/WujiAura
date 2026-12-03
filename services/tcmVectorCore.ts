import { TCM_POINTS, TCMPoint, MERIDIAN_COUPLES } from './tcmData';

export interface RetrievalResult {
  point: TCMPoint;
  score: number;
}

function stringifyPoint(point: TCMPoint): string {
  return `Point ${point.id} (${point.name}) on the ${point.meridian} meridian (${point.element} element). Commonly used for ${point.indications.join(', ')}. Functions include: ${point.functions.join(', ')}.`;
}

function cosineSimilarity(v1: number[], v2: number[]): number {
  if (!v1.length || !v2.length || v1.length !== v2.length) return 0;
  let dotProduct = 0;
  let mA = 0;
  let mB = 0;
  for (let i = 0; i < v1.length; i++) {
    dotProduct += v1[i] * v2[i];
    mA += v1[i] * v1[i];
    mB += v2[i] * v2[i];
  }
  const denom = Math.sqrt(mA) * Math.sqrt(mB);
  return denom === 0 ? 0 : dotProduct / denom;
}

let cachedPointEmbeddings: { id: string; vector: number[] }[] | null = null;

async function fetchEmbeddings(texts: string[]): Promise<number[][]> {
  const res = await fetch('/api/gemini/embed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ texts }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(payload.vectors)) {
    throw new Error(payload?.error || 'Embedding endpoint unavailable');
  }
  return payload.vectors;
}

export async function initializePointVectors(): Promise<void> {
  if (cachedPointEmbeddings) return;

  const texts = TCM_POINTS.map((p) => stringifyPoint(p));
  const vectors = await fetchEmbeddings(texts);
  cachedPointEmbeddings = TCM_POINTS.map((point, idx) => ({
    id: point.id,
    vector: vectors[idx] || [],
  }));
}

function lexicalScore(point: TCMPoint, symptoms: string): number {
  const tokens = symptoms.toLowerCase().split(/\W+/).filter((t) => t.length > 2);
  const haystack = stringifyPoint(point).toLowerCase();
  let hits = 0;
  for (const tok of tokens) {
    if (haystack.includes(tok)) hits += 1;
  }
  return hits / Math.max(tokens.length, 1);
}

export async function retrieveRelevantPoints(
  symptoms: string,
  limit: number = 3
): Promise<RetrievalResult[]> {
  try {
    await initializePointVectors();
    const [sympVector] = await fetchEmbeddings([symptoms]);

    const results: RetrievalResult[] = (cachedPointEmbeddings || []).map((item) => {
      const point = TCM_POINTS.find((p) => p.id === item.id)!;
      const baseScore = cosineSimilarity(sympVector, item.vector);

      let boost = 0;
      const lowerSymptoms = symptoms.toLowerCase();
      if (lowerSymptoms.includes(point.meridian.toLowerCase())) boost += 0.05;
      if (lowerSymptoms.includes(point.element.toLowerCase())) boost += 0.05;

      return { point, score: baseScore + boost };
    });

    return results.sort((a, b) => b.score - a.score).slice(0, limit);
  } catch (err) {
    console.warn('Vector embedding retrieval unavailable, using lexical fallback:', err);
    return TCM_POINTS.map((point) => ({
      point,
      score: lexicalScore(point, symptoms),
    }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }
}

export function expandToCoupledPoints(results: RetrievalResult[]): RetrievalResult[] {
  const expanded = [...results];

  results.forEach((res) => {
    const couple = MERIDIAN_COUPLES[res.point.meridian];
    if (couple) {
      const partner = TCM_POINTS.find(
        (p) => p.meridian === couple && p.category.includes('Yuan-Source')
      );
      if (partner && !expanded.find((e) => e.point.id === partner.id)) {
        expanded.push({ point: partner, score: res.score * 0.8 });
      }
    }
  });

  return expanded.sort((a, b) => b.score - a.score);
}
