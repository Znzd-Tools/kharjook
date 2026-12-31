export type SettleKind = 'check' | 'installment' | 'subscription';

const ROUTE: Record<SettleKind, { url: string; idKey: string }> = {
  check: { url: '/api/checks/settle', idKey: 'checkId' },
  installment: { url: '/api/loans/installments/settle', idKey: 'installmentId' },
  subscription: { url: '/api/subscriptions/settle', idKey: 'subscriptionId' },
};

export interface SettleInput {
  walletId?: string | null;
  /** Installments only: amount in the loan's currency; default the rest. */
  amount?: number;
  /** Day it was really paid (Jalali); default today. */
  paidDate?: string;
}

/** Pay one due item. Every screen pays through this one door. */
export async function postSettle(
  kind: SettleKind,
  id: string,
  { walletId, amount, paidDate }: SettleInput
): Promise<{ transactionId: string } | { error: string }> {
  const { url, idKey } = ROUTE[kind];
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ [idKey]: id, walletId: walletId ?? undefined, amount, paidDate }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string; transactionId?: string };
    if (!res.ok || !json.transactionId) return { error: json.error ?? 'پرداخت ثبت نشد' };
    return { transactionId: json.transactionId };
  } catch {
    return { error: 'پرداخت ثبت نشد. اینترنت را بررسی کن.' };
  }
}
