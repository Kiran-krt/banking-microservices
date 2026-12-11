import { describe, expect, it } from 'vitest';
import { pageWindow } from './pagination';
import { buildGrowthSeries } from './growth';
import { formatDate, fullName, initials } from './format';
import { makeCustomer } from '../test/server';

describe('pageWindow', () => {
  it('shows every page when there are few', () => {
    expect(pageWindow(0, 5)).toEqual([0, 1, 2, 3, 4]);
  });

  it('adds gaps for many pages', () => {
    expect(pageWindow(5, 20)).toEqual([0, -1, 4, 5, 6, -1, 19]);
    expect(pageWindow(0, 20)).toEqual([0, 1, -1, 19]);
  });
});

describe('buildGrowthSeries', () => {
  it('counts new customers per month and a running total from real createdAt values', () => {
    const now = new Date(2026, 11, 15);
    const customers = [
      makeCustomer({ id: 1, createdAt: new Date(2025, 0, 1).toISOString() }), // before window -> baseline
      makeCustomer({ id: 2, createdAt: new Date(2026, 9, 5).toISOString() }), // Oct
      makeCustomer({ id: 3, createdAt: new Date(2026, 11, 1).toISOString() }), // Dec
      makeCustomer({ id: 4, createdAt: new Date(2026, 11, 10).toISOString() }), // Dec
    ];
    const series = buildGrowthSeries(customers, 6, now);
    expect(series).toHaveLength(6);
    expect(series.map((p) => p.newCustomers)).toEqual([0, 0, 0, 1, 0, 2]);
    expect(series.map((p) => p.totalCustomers)).toEqual([1, 1, 1, 2, 2, 4]);
  });
});

describe('format helpers', () => {
  it('formats a calendar date without time-zone shift', () => {
    expect(formatDate('1995-05-20')).toContain('1995');
    expect(formatDate('1995-05-20')).toContain('20');
    expect(formatDate(null)).toBe('-');
  });

  it('builds names and initials', () => {
    const c = { firstName: 'kiran', lastName: 'thorat' };
    expect(fullName(c)).toBe('kiran thorat');
    expect(initials(c)).toBe('KT');
  });
});
