"use client";

import { Badge } from "@/components/ui/badge";
import { Banknote, Percent, ShoppingBag } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { formatBillingPeriodLabel } from "@/lib/billing-period-label";
import { paymentHasShopBreakdown } from "@/lib/shop-billing";
import type { StudentPaymentRecord } from "@/hooks/use-student-billing-data";
import { paymentMethodLabel } from "@/components/student-billing/payment-method-label";
import {
  LoyaltyMembershipFigures,
  membershipDiscountApplied,
} from "@/components/student-billing/LoyaltyMembershipFigures";

type Props = {
  payments: StudentPaymentRecord[];
  defaultMethod?: string;
  listMonthlyRate?: number;
  loyaltyDiscountPercent?: number;
  loyaltyDiscountActive?: boolean;
};

export function StudentPaymentHistoryList({
  payments,
  defaultMethod,
  listMonthlyRate = 0,
  loyaltyDiscountPercent = 0,
  loyaltyDiscountActive = false,
}: Props) {
  const { t, locale } = useI18n();

  if (payments.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        <Banknote className="h-8 w-8 mx-auto mb-2 opacity-20" />
        <p className="text-sm">{t("noPaymentRecords")}</p>
      </div>
    );
  }

  return (
    <ul className="space-y-3">
      {payments.map((p) => {
        const periodLabel = formatBillingPeriodLabel(
          String(p.period ?? ""),
          locale === "pt" ? "pt-PT" : undefined
        );
        const amount = Number.isFinite(p.amount) ? p.amount! : 0;
        const showBreakdown = paymentHasShopBreakdown(p);
        const membershipCharged = Number(p.baseAmount ?? 0);
        const shop = Number(p.shopAmount ?? 0);
        const socio = Number(p.socioAmount ?? 0);
        const discountOnMembership = membershipDiscountApplied(
          listMonthlyRate,
          membershipCharged,
          loyaltyDiscountPercent,
          loyaltyDiscountActive
        );
        const bareAmountIsMembership = !showBreakdown && shop <= 0 && socio <= 0;
        const discountOnTotal =
          bareAmountIsMembership &&
          membershipDiscountApplied(
            listMonthlyRate,
            amount,
            loyaltyDiscountPercent,
            loyaltyDiscountActive
          );
        const paidAtRaw = p.paidAt;
        const paidAtLabel =
          paidAtRaw && Number.isFinite(Date.parse(paidAtRaw))
            ? new Date(paidAtRaw).toLocaleDateString(locale === "pt" ? "pt-PT" : undefined)
            : "—";

        return (
          <li
            key={p.id}
            className="rounded-xl border border-border/70 bg-muted/20 p-3.5 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold capitalize">{periodLabel}</p>
              <div className="flex items-center gap-2">
                <Badge
                  variant="outline"
                  className="bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-400"
                >
                  {t("paid")}
                </Badge>
                <span className="text-sm font-bold tabular-nums">
                  {discountOnTotal ? (
                    <LoyaltyMembershipFigures
                      listAmount={listMonthlyRate}
                      chargedAmount={amount}
                      percent={loyaltyDiscountPercent}
                      eligible={loyaltyDiscountActive}
                    />
                  ) : (
                    <>€{amount.toFixed(2)}</>
                  )}
                </span>
              </div>
            </div>
            <ul className="text-xs space-y-1.5 text-muted-foreground">
              {showBreakdown ? (
                <>
                  <li className="flex items-center gap-2">
                    <Percent className="h-3.5 w-3.5 shrink-0" />
                    {t("shopBillingMembership")}:{" "}
                    <LoyaltyMembershipFigures
                      listAmount={listMonthlyRate}
                      chargedAmount={membershipCharged}
                      percent={loyaltyDiscountPercent}
                      eligible={loyaltyDiscountActive}
                    />
                  </li>
                  {socio > 0 ? (
                    <li className="flex items-center gap-2">
                      <Banknote className="h-3.5 w-3.5 shrink-0" />
                      {t("socioFeeShort")}: €{socio.toFixed(2)}
                    </li>
                  ) : null}
                  <li className="flex items-center gap-2">
                    <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
                    {discountOnMembership && shop > 0
                      ? t("shopBillingShopFullPrice")
                      : t("shopBillingShop")}
                    : €
                    {shop.toFixed(2)}
                  </li>
                </>
              ) : null}
              <li>
                {t("method")}: {paymentMethodLabel(p.method ?? defaultMethod, t)}
              </li>
              <li>
                {t("datePaid")}: {paidAtLabel}
              </li>
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
