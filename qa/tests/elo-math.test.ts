
import { describe, it, expect } from 'vitest';

import {
  expectedScore,
  eloDelta,
  weightedScore,
  performanceMultiplier,
  updateBaseline,
} from '../../services/elo-service/src/services/elo-math';

// 1. Expected Score
describe('expectedScore', () => {
  it('ижил рейтингтэй тоглогчдын оноо 0.5 байна', () => {
    expect(expectedScore(1000, 1000)).toBe(0.5);
  });

  it('өндөр рейтингтэй тоглогчийн магадлал өндөр байна', () => {
    expect(expectedScore(1200, 1000)).toBeGreaterThan(0.5);
  });

  it('хоёр тоглогчийн онооны нийлбэр 1 байна', () => {
    const a = expectedScore(1200, 1000);
    const b = expectedScore(1000, 1200);
    expect(a + b).toBeCloseTo(1);
  });
});

// 2. Elo Delta
describe('eloDelta', () => {
  it('ялсан тоглогч рейтинг нэмнэ', () => {
    expect(eloDelta(20, 1, 0.5)).toBe(10);
  });

  it('ялагдсан тоглогч рейтингээ алдана', () => {
    expect(eloDelta(20, 0, 0.5)).toBe(-10);
  });
});

// 3. Weighted Score
describe('weightedScore', () => {
  it('KDA үзүүлэлтийг зөв тооцно', () => {
    expect(weightedScore(10, 2, 5)).toBe(7.5);
  });

  it('үхэл 0 байсан ч хуваах алдаа гарахгүй', () => {
    expect(weightedScore(10, 0, 5)).toBe(15);
  });
});

// 4. Performance Multiplier
describe('performanceMultiplier', () => {
  it('дундаж үзүүлэлттэй тоглогчийн үржүүлэгч 1 байна', () => {
    expect(performanceMultiplier(10, 10, false)).toBe(1);
  });

  it('MVP тоглогч нэмэлт бонус авна', () => {
    expect(performanceMultiplier(10, 10, true)).toBe(1.1);
  });

  it('үржүүлэгч 0.6-аас бага болохгүй', () => {
    expect(performanceMultiplier(0, 10, false)).toBe(0.6);
  });

  it('үржүүлэгч 1.4-өөс их болохгүй', () => {
    expect(performanceMultiplier(100, 10, false)).toBe(1.4);
  });
});

// 5. Update Baseline
describe('updateBaseline', () => {
  it('шинэ үзүүлэлтээр дундаж утгыг шинэчилнэ', () => {
    expect(updateBaseline(1000, 3, 1200)).toEqual({
      avg: 1050,
      sampleSize: 4,
    });
  });

  it('эхний өгөгдлийг зөв бүртгэнэ', () => {
    expect(updateBaseline(0, 0, 8)).toEqual({
      avg: 8,
      sampleSize: 1,
    });
  });
});
