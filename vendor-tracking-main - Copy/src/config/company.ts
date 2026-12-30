/**
 * Contact of the purchase team for the vendor app ("Contact the purchase team" had no number behind it).
 * Set EXPO_PUBLIC_PURCHASE_PHONE for the real app. Without it nothing is shown;
 */

export const managerEmail: string | undefined = process.env.EXPO_PUBLIC_MANAGER_EMAIL?.trim() || undefined;

export const purchasePhone: string | undefined =
  process.env.EXPO_PUBLIC_PURCHASE_PHONE?.trim() || undefined;
