import { VOICES, type Pattern, type VoiceId } from "./engine";

export const BANKS = ["A", "B", "C", "D"] as const;
export type Bank = (typeof BANKS)[number];

const steps = (list: number[]) => list.map(String);

function pattern(parts: Partial<Record<VoiceId, number[]>>, bass: number[]): Pattern {
  return {
    steps: Object.fromEntries(VOICES.map((v) => [v.id, steps(parts[v.id] ?? [])])) as Record<VoiceId, string[]>,
    bass,
  };
}

export function defaultPatterns(): Record<Bank, Pattern> {
  return {
    A: pattern(
      {
        kick: [1, 4, 7, 11],
        snare: [5, 13],
        clap: [13],
        closedHat: [1, 3, 5, 7, 9, 11, 13],
        openHat: [15],
        cowbell: [8],
      },
      [1, 0, 0, 1, 0, 0, 4, 0, 0, 0, 8, 0, 6, 0, 13, 0]
    ),
    B: pattern(
      {
        kick: [1, 5, 9, 13],
        clap: [5, 13],
        closedHat: [2, 4, 6, 8, 10, 12, 14, 16],
        openHat: [3, 7, 11, 15],
        highTom: [16],
      },
      [0, 0, 1, 0, 0, 0, 13, 0, 0, 0, 1, 0, 0, 0, 8, 0]
    ),
    C: pattern(
      {
        kick: [1, 3, 11],
        snare: [5, 13, 16],
        closedHat: [1, 3, 5, 7, 9, 11, 13, 15],
        lowTom: [14],
        highTom: [15],
      },
      [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 4, 0, 0, 0, 0, 0]
    ),
    D: pattern({}, Array.from({ length: 16 }, () => 0)),
  };
}
