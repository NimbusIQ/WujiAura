import { retrieveRelevantPoints, expandToCoupledPoints } from './tcmVectorCore';

export const wellnessCoreConfig = {
  model: 'gemini-4-hydrogen',
  modelFlash: 'gemini-4-hydrogen',
  modelDeep: 'gemini-4-argon',
};

export interface HealthInsightResponse {
  summary: string;
  fiveElementsAnalysis?: any;
  dietaryRecommendations?: string[];
  lifestyleAdjustments?: string[];
  herbalFormula?: string[];
  acupressurePoints?: Array<{ id: string; name: string; reason: string }>;
  visualPrompts?: {
    imagePrompt?: string;
    videoPrompt?: string;
  };
  commitmentTargets?: Array<{ id: string; title: string; description: string; emoji: string }>;
  seasonalGuidance?: string;
  qiPointsAwarded?: number;
  sources?: Array<{ uri: string; title: string }>;
  searchQueries?: string[];
  syndrome?: any;
  status?: string;
  regimen?: any;
}

class WellnessCoreService {
  async generateHealthInsights(
    userData: any,
    mode: 'YU' | 'WUJI' = 'YU'
  ): Promise<HealthInsightResponse> {
    const symptoms = `${userData.symptoms || ''} ${JSON.stringify(userData.facialAnalysis || {})}`;
    const relevantPoints = await retrieveRelevantPoints(symptoms, mode === 'WUJI' ? 8 : 4);
    const expandedPoints = expandToCoupledPoints(relevantPoints);

    const pointContext = expandedPoints
      .map(
        (p) =>
          `Point ${p.point.id} (${p.point.name}): Functions: ${p.point.functions.join(', ')}; Indications: ${p.point.indications.join(', ')}`
      )
      .join('\n');

    const res = await fetch('/api/gemini/health-insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userData, mode, pointContext }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Health insights endpoint returned HTTP ${res.status}`);
    }
    return data as HealthInsightResponse;
  }

  async generateDailyGuidance(userProgress: any) {
    const res = await fetch('/api/gemini/daily-guidance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userProgress }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Daily guidance endpoint returned HTTP ${res.status}`);
    }
    return data;
  }
}

export default new WellnessCoreService();
