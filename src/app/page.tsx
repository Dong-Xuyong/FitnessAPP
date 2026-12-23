"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ShieldCheck, UserCircle, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n";

export default function Home() {
  const { t, locale, setLocale } = useI18n();

  return (
    <div className="min-h-svh flex flex-col bg-background overflow-x-hidden">
      <header className="sticky top-0 z-50 border-b border-border/70 bg-background/85 backdrop-blur-md supports-[backdrop-filter]:bg-background/70 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg py-1 transition-opacity hover:opacity-90 min-w-0"
          >
            <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-black ring-1 ring-border/80 shadow-sm p-0.5">
              <Image
                src="/sergio-oliveira-logo.png"
                alt="Sergio Oliveira PT"
                width={36}
                height={36}
                priority
                className="h-full w-full object-contain"
              />
            </div>
            <span className="font-headline text-base sm:text-lg font-bold tracking-tight truncate">
              Sergio Oliveira PT
            </span>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground">
                  <Globe className="h-4 w-4" />
                  <span className="sr-only">Language</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onClick={() => setLocale("pt")}
                  className={locale === "pt" ? "font-semibold" : ""}
                >
                  Português
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setLocale("en")}
                  className={locale === "en" ? "font-semibold" : ""}
                >
                  English
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <ThemeToggle variant="ghost" className="h-9 w-9 text-muted-foreground" />
            <Button size="sm" className="h-9 px-3.5 sm:px-4 font-medium" asChild>
              <Link href="/login">{t("signIn")}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 animate-page-enter">
        <section className="relative isolate overflow-hidden px-4 py-16 sm:px-6 sm:py-24 lg:py-28">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 -top-24 -z-10 mx-auto h-[360px] max-w-3xl rounded-full bg-primary/12 blur-3xl dark:bg-primary/15"
          />
          <div className="mx-auto max-w-3xl text-center space-y-6">
            <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/8 px-3.5 py-1.5 text-xs font-semibold text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />
              Sergio Oliveira PT
            </div>

            <h1 className="font-headline text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl lg:text-6xl leading-[1.08] text-balance">
              {t("elevateYour")}
              <span className="text-primary">{t("coaching")}</span>
              {t("business")}
            </h1>

            <p className="mx-auto max-w-xl text-base sm:text-lg text-muted-foreground leading-relaxed text-balance">
              {t("landingDescription")}
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Button
                size="lg"
                className="group h-12 w-full sm:w-auto px-7 text-base font-semibold shadow-md shadow-primary/15"
                asChild
              >
                <Link href="/login">
                  {t("getStarted")}
                  <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                </Link>
              </Button>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-4 pb-16 sm:px-6 sm:pb-24">
          <div className="grid gap-4 sm:gap-6 md:grid-cols-2">
            <Card className="group border-border/80 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-md motion-reduce:hover:translate-y-0">
              <CardHeader className="space-y-3 p-5 sm:p-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/15 transition-colors group-hover:bg-primary/15">
                  <UserCircle className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                  <CardTitle className="font-headline text-xl">{t("studentManagement")}</CardTitle>
                  <CardDescription className="text-sm sm:text-base leading-relaxed">
                    {t("studentManagementDesc")}
                  </CardDescription>
                </div>
              </CardHeader>
            </Card>

            <Card className="group border-border/80 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-md motion-reduce:hover:translate-y-0">
              <CardHeader className="space-y-3 p-5 sm:p-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/15 transition-colors group-hover:bg-primary/15">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                  <CardTitle className="font-headline text-xl">{t("progressTracking")}</CardTitle>
                  <CardDescription className="text-sm sm:text-base leading-relaxed">
                    {t("progressTrackingDesc")}
                  </CardDescription>
                </div>
              </CardHeader>
            </Card>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/70 py-6 px-4 sm:px-6 text-center text-muted-foreground text-xs sm:text-sm pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <p>{t("footerText")}</p>
      </footer>
    </div>
  );
}
