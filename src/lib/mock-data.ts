import type { AnalysisResult, DemoSample } from '@/types/api';

export const DEMO_SAMPLES: readonly DemoSample[] = [
  {
    id: 'demo-field-triage',
    label: 'Clinic Triage Note',
    category: 'Healthcare Ops',
    input:
      'Patient arrived at mobile clinic with mild dehydration after outdoor shift. BP 118/76, temp 37.4C. Needs oral rehydration schedule and follow-up check in 4 hours.',
    response: {
      id: 'res-demo-field-triage',
      summary:
        'Stable mild dehydration case cleared for oral rehydration protocol with a 4-hour vitals recheck.',
      actionItems: [
        'Administer 500 mL oral rehydration solution over 60 minutes.',
        'Recheck blood pressure and temperature at T+4 hours.',
        'Escalate to urgent care if dizziness or fever >= 38.5C develops.',
      ],
      confidence: 0.96,
      latencyMs: 312,
      source: 'stage-demo-fallback',
      model: 'edge-triage-v1',
      createdAt: '2026-12-08T10:00:00.000Z',
    },
  },
  {
    id: 'demo-campus-dispatch',
    label: 'Campus Maintenance',
    category: 'Facility Ops',
    input:
      'Lab B-204 HVAC unit making metallic rattling sound and room temp rose to 27C. Server rack inside closet needs cooling check before 5 PM.',
    response: {
      id: 'res-demo-campus-dispatch',
      summary:
        'Priority HVAC inspection required in Lab B-204 to protect server rack thermal limits before 17:00.',
      actionItems: [
        'Dispatch facilities technician to Lab B-204 air handler.',
        'Verify server closet intake temperature stays below 25C.',
        'Deploy portable spot cooler if compressor repair exceeds 90 minutes.',
      ],
      confidence: 0.94,
      latencyMs: 284,
      source: 'stage-demo-fallback',
      model: 'edge-triage-v1',
      createdAt: '2026-12-08T10:05:00.000Z',
    },
  },
  {
    id: 'demo-delivery-exception',
    label: 'Cold-Chain Alert',
    category: 'Logistics',
    input:
      'Courier Van #14 reported cooler seal wear on Route 7. Sensor holding at 4.8C with 35 minutes left to final pharmacy drop-off.',
    response: {
      id: 'res-demo-delivery-exception',
      summary:
        'Cargo remains inside safe 2C-8C cold-chain threshold; complete final drop within 35 minutes and tag van for seal replacement.',
      actionItems: [
        'Keep cargo compartment closed until arrival at Pharmacy #3.',
        'Log arrival sensor reading (target <= 5.0C) on handoff.',
        'Schedule Van #14 door gasket replacement prior to next dispatch.',
      ],
      confidence: 0.97,
      latencyMs: 268,
      source: 'stage-demo-fallback',
      model: 'edge-triage-v1',
      createdAt: '2026-12-08T10:10:00.000Z',
    },
  },
];

export function findDemoFallback(input: string, sampleId?: string): AnalysisResult {
  const normalizedInput = input.trim().toLowerCase();
  const matchedSample =
    DEMO_SAMPLES.find((sample) => sample.id === sampleId) ??
    DEMO_SAMPLES.find(
      (sample) => sample.input.trim().toLowerCase() === normalizedInput
    ) ??
    DEMO_SAMPLES[0];

  return {
    ...matchedSample.response,
    source: 'stage-demo-fallback',
    createdAt: new Date().toISOString(),
  };
}
