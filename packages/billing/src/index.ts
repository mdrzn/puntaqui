export const PLAN_CODES = ['gratis', 'smart', 'pro', 'agency'] as const;

export type PlanCode = (typeof PLAN_CODES)[number];

export interface PlanEntitlements {
  code: PlanCode;
  name: string;
  redirectHostType: 'free_shared' | 'premium_shared';
  maxManagedLinks: number;
  maxDestinationsPerLink: number;
  schedules: boolean;
  manualOverrides: boolean;
  customQrDesign: boolean;
  qrLogo: boolean;
  analyticsMaxDays: 30 | 90;
  analyticsBreakdowns: boolean;
}

// Legacy codes remain readable in existing rows but no longer grant different features.
const FREE_ACCESS: PlanEntitlements = {
  code: 'gratis',
  name: 'PuntaQui',
  redirectHostType: 'premium_shared',
  maxManagedLinks: 250,
  maxDestinationsPerLink: 20,
  schedules: true,
  manualOverrides: true,
  customQrDesign: true,
  qrLogo: true,
  analyticsMaxDays: 90,
  analyticsBreakdowns: true,
};

export function isPlanCode(value: string): value is PlanCode {
  return PLAN_CODES.includes(value as PlanCode);
}

export function entitlementsFor(value: string): PlanEntitlements {
  void value;
  return { ...FREE_ACCESS };
}
