import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { statSheet } from '../../scripts/statsheet';

const lf = (s: string): string => s.replace(/\r\n/g, '\n');

describe('unit stat sheet', () => {
  it('STAT-1: docs/UNITS.md matches the generator', () => {
    const committed = lf(readFileSync(new URL('../../docs/UNITS.md', import.meta.url), 'utf8'));
    expect(committed).toBe(lf(statSheet()));
  });
});
