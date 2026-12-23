"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { onSnapshot } from "firebase/firestore";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useFirestore, useUser } from "@/firebase";
import { useI18n } from "@/lib/i18n";
import {
  formatAppUsageFeeAlert,
  lisbonDateString,
  lisbonPeriod,
  visibleAppUsageFees,
} from "@/lib/app-usage-fee";
import {
  appUsageFeeCollection,
  appUsageFeeFromDoc,
  dismissAppUsageFeesForToday,
  ensureAppUsageFeeCharges,
  markAppUsageFeePaid,
  type StoredAppUsageFee,
} from "@/lib/app-usage-fee-store";

type LocalPatch = Partial<Pick<StoredAppUsageFee, "status" | "dismissedOn" | "paidAt">>;

/**
 * Coach-only popup for the monthly €6 app fee. Mounted from the coach shell,
 * so member pages never show it.
 */
export function AppUsageFeeAlert() {
  const db = useFirestore();
  const { user } = useUser();
  const { t, locale } = useI18n();
  const [now, setNow] = useState(() => new Date());
  const [fees, setFees] = useState<StoredAppUsageFee[]>([]);
  const [patches, setPatches] = useState<Record<string, LocalPatch>>({});
  const [busyPeriod, setBusyPeriod] = useState<string | null>(null);
  const ensuredKey = useRef("");

  const trainerUid = user?.uid;

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!db || !trainerUid) return;
    const key = `${trainerUid}:${lisbonPeriod(now)}`;
    if (ensuredKey.current === key) return;
    ensuredKey.current = key;
    void ensureAppUsageFeeCharges(db, trainerUid, now).catch((error) => {
      console.error("Could not ensure app usage fee", error);
      if (ensuredKey.current === key) ensuredKey.current = "";
    });
  }, [db, trainerUid, now]);

  useEffect(() => {
    if (!db || !trainerUid) {
      setFees([]);
      return;
    }
    return onSnapshot(
      appUsageFeeCollection(db, trainerUid),
      (snap) => {
        setFees(snap.docs.map((item) => appUsageFeeFromDoc(item.id, item.data())));
      },
      (error) => {
        console.error("Could not listen to app usage fees", error);
      }
    );
  }, [db, trainerUid]);

  const today = lisbonDateString(now);
  const merged = useMemo(
    () =>
      fees.map((fee) => {
        const patch = patches[fee.period];
        return patch ? { ...fee, ...patch } : fee;
      }),
    [fees, patches]
  );
  const visible = visibleAppUsageFees(merged, today);
  const alertLocale = locale === "en" ? "en" : "pt";

  const patchFee = (period: string, patch: LocalPatch) => {
    setPatches((current) => ({ ...current, [period]: { ...current[period], ...patch } }));
  };

  const handlePaid = async (period: string) => {
    if (!db || !trainerUid) return;
    patchFee(period, { status: "paid", paidAt: new Date().toISOString(), dismissedOn: null });
    setBusyPeriod(period);
    try {
      await markAppUsageFeePaid(db, trainerUid, period);
    } catch (error) {
      console.error("Could not mark app usage fee paid", error);
      setPatches((current) => {
        const next = { ...current };
        delete next[period];
        return next;
      });
    } finally {
      setBusyPeriod(null);
    }
  };

  const handleDismiss = async () => {
    if (!db || !trainerUid || visible.length === 0) return;
    const periods = visible.map((fee) => fee.period);
    for (const period of periods) patchFee(period, { dismissedOn: today });
    try {
      await dismissAppUsageFeesForToday(db, trainerUid, periods, today);
    } catch (error) {
      console.error("Could not dismiss app usage fee", error);
      setPatches((current) => {
        const next = { ...current };
        for (const period of periods) delete next[period];
        return next;
      });
    }
  };

  return (
    <Dialog open={visible.length > 0} onOpenChange={(open) => { if (!open) void handleDismiss(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("appUsageFeeTitle")}</DialogTitle>
          <DialogDescription>{t("appUsageFeePayeeHint")}</DialogDescription>
        </DialogHeader>
        <ul className="space-y-2.5">
          {visible.map((fee) => (
            <li
              key={fee.period}
              className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5"
            >
              <p className="text-sm font-medium leading-snug tabular-nums">
                {formatAppUsageFeeAlert(fee.period, alertLocale)}
              </p>
              <Button
                type="button"
                size="sm"
                className="shrink-0 min-h-9"
                disabled={busyPeriod === fee.period}
                onClick={() => void handlePaid(fee.period)}
              >
                {busyPeriod === fee.period ? <Loader2 className="h-4 w-4 animate-spin" /> : t("appUsageFeeMarkPaid")}
              </Button>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button type="button" variant="outline" className="min-h-10" onClick={() => void handleDismiss()}>
            {t("appUsageFeeDismiss")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
