"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Mail, Lock, Loader2, CheckCircle2, RefreshCw, Eye, EyeOff, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { useAuth, useUser, useFirestore } from "@/firebase";
import { initiateEmailSignIn, initiateEmailSignUp } from "@/firebase/non-blocking-login";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { sendEmailVerification, sendPasswordResetEmail, signOut } from "firebase/auth";
import { useToast } from "@/hooks/use-toast";
import { useI18n } from "@/lib/i18n";

function AuthTopControls() {
  const { locale, setLocale } = useI18n();
  return (
    <div className="fixed right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-30 flex items-center gap-1.5 sm:right-5 sm:top-5">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" className="h-9 w-9 rounded-lg bg-card/80 backdrop-blur-sm">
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
      <ThemeToggle variant="outline" className="h-9 w-9 rounded-lg bg-card/80 backdrop-blur-sm" />
    </div>
  );
}

function BrandLockup() {
  return (
    <Link
      href="/"
      className="group mb-6 flex items-center gap-3 rounded-xl px-2 py-1 transition-opacity hover:opacity-90"
    >
      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-black ring-2 ring-primary/25 shadow-md p-0.5 transition-transform duration-150 group-hover:scale-[1.03] motion-reduce:group-hover:scale-100">
        <Image
          src="/sergio-oliveira-logo.png"
          alt="Sergio Oliveira PT"
          width={48}
          height={48}
          priority
          className="h-full w-full object-contain"
        />
      </div>
      <div className="text-left">
        <span className="block font-headline text-xl sm:text-2xl font-bold tracking-tight leading-none">
          Sergio Oliveira PT
        </span>
      </div>
    </Link>
  );
}

function LoginContent() {
  const router = useRouter();
  const auth = useAuth();
  const db = useFirestore();
  const { user, isUserLoading } = useUser();
  const { toast } = useToast();
  const { t } = useI18n();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingRole, setIsCheckingRole] = useState(false);
  const [verificationPending, setVerificationPending] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState("");
  const [isResending, setIsResending] = useState(false);
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  useEffect(() => {
    async function handleRedirect() {
      if (user && !isUserLoading && db) {
        setIsCheckingRole(true);
        try {
          const ptDoc = await getDoc(doc(db, "personalTrainers", user.uid));
          if (ptDoc.exists()) {
            router.push("/dashboard");
          } else {
            router.push("/student/dashboard");
          }
        } catch (error) {
          router.push("/student/dashboard");
        } finally {
          setIsCheckingRole(false);
        }
      }
    }
    handleRedirect();
  }, [user, isUserLoading, router, db]);

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth) return;
    setIsSubmitting(true);
    try {
      await initiateEmailSignIn(auth, email, password);
    } catch (error: any) {
      setIsSubmitting(false);
      toast({
        variant: "destructive",
        title: t("loginFailed"),
        description: t("invalidCredentials"),
      });
    }
  };

  const handleEmailSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth || !db) return;
    setIsSubmitting(true);
    try {
      const userCredential = await initiateEmailSignUp(auth, email, password);
      const uid = userCredential.user.uid;
      const studentData = {
        userId: uid,
        firstName: email.split('@')[0],
        lastName: "",
        email: email,
        joinedAt: new Date().toISOString(),
        activityStatus: "active",
      };
      await setDoc(doc(db, "students", uid), studentData);
      await sendEmailVerification(userCredential.user);
      await signOut(auth);
      setVerificationEmail(email);
      setVerificationPending(true);
      setIsSubmitting(false);
    } catch (error: any) {
      setIsSubmitting(false);
      toast({
        variant: "destructive",
        title: t("registrationFailed"),
        description: error.message || t("couldNotCreateAccount"),
      });
    }
  };

  if (isUserLoading || isCheckingRole) {
    return (
      <div className="min-h-svh flex items-center justify-center bg-background p-6">
        <div className="flex flex-col items-center gap-3 animate-page-enter">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <p className="text-sm font-medium text-muted-foreground">{t("authenticating")}</p>
        </div>
      </div>
    );
  }

  const handleResendVerification = async () => {
    if (!auth) return;
    setIsResending(true);
    try {
      const cred = await initiateEmailSignIn(auth, verificationEmail, password);
      await sendEmailVerification(cred.user);
      await signOut(auth);
      toast({
        title: t("verificationEmailSent"),
        description: t("verificationEmailDesc"),
      });
    } catch {
      toast({
        variant: "destructive",
        title: t("couldNotResend"),
        description: t("couldNotResendDesc"),
      });
    } finally {
      setIsResending(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!auth) return;
    if (!email.trim()) {
      toast({
        variant: "destructive",
        title: t("emailRequired"),
        description: t("enterEmailToResetPassword"),
      });
      return;
    }

    setIsResettingPassword(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      toast({
        title: t("passwordResetSent"),
        description: t("passwordResetSentDesc"),
      });
    } catch {
      toast({
        variant: "destructive",
        title: t("passwordResetFailed"),
        description: t("passwordResetFailedDesc"),
      });
    } finally {
      setIsResettingPassword(false);
    }
  };

  if (verificationPending) {
    return (
      <div className="relative isolate min-h-svh flex flex-col items-center justify-center overflow-x-hidden px-4 py-12 bg-background">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-24 -z-10 mx-auto h-72 max-w-xl rounded-full bg-primary/12 blur-3xl"
        />
        <AuthTopControls />
        <BrandLockup />
        <Card className="w-full max-w-md overflow-hidden rounded-2xl border-border/80 shadow-xl animate-page-enter">
          <div className="h-1.5 w-full bg-gradient-to-r from-primary via-emerald-500 to-primary/70" />
          <CardHeader className="text-center space-y-3 pt-6">
            <div className="mx-auto rounded-2xl bg-primary/10 p-3.5 w-fit ring-1 ring-primary/20">
              <CheckCircle2 className="h-9 w-9 text-primary" />
            </div>
            <CardTitle className="text-2xl font-bold font-headline">{t("checkYourEmail")}</CardTitle>
            <CardDescription className="text-sm text-muted-foreground leading-relaxed">
              {t("verificationLinkSent")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pb-6">
            <div className="rounded-xl border border-border/70 bg-muted/40 px-4 py-3 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("emailDestination")}
              </p>
              <p className="mt-1 text-sm font-semibold break-all">{verificationEmail}</p>
            </div>
            <Button
              variant="outline"
              className="h-11 w-full gap-2"
              onClick={handleResendVerification}
              disabled={isResending}
            >
              {isResending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {t("resendVerificationEmail")}
            </Button>
            <Button
              variant="ghost"
              className="h-11 w-full"
              onClick={() => {
                setVerificationPending(false);
                setPassword("");
              }}
            >
              {t("backToSignIn")}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="relative isolate min-h-svh flex flex-col items-center justify-center overflow-x-hidden px-4 py-12 bg-background">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-24 -z-10 mx-auto h-72 max-w-xl rounded-full bg-primary/12 blur-3xl dark:bg-primary/15"
      />
      <AuthTopControls />
      <BrandLockup />

      <Card className="w-full max-w-md overflow-hidden rounded-2xl border-border/80 shadow-xl animate-page-enter">
        <div className="h-1.5 w-full bg-gradient-to-r from-primary via-emerald-500 to-primary/70" />
        <CardHeader className="space-y-1.5 text-center pt-6 pb-4">
          <CardTitle className="text-2xl font-bold font-headline">{t("welcomeBack")}</CardTitle>
          <CardDescription>{t("signInDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="pb-6">
          <Tabs defaultValue="login" className="w-full">
            <TabsList className="grid w-full grid-cols-2 mb-5 h-11">
              <TabsTrigger value="login" className="min-h-9">{t("signIn")}</TabsTrigger>
              <TabsTrigger value="signup" className="min-h-9">{t("signUp")}</TabsTrigger>
            </TabsList>

            <TabsContent value="login" className="mt-0">
              <form onSubmit={handleEmailSignIn} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="email">{t("email")}</Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      placeholder="name@example.com"
                      className="h-11 pl-10"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="password">{t("password")}</Label>
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0 text-xs font-medium text-primary"
                      onClick={handleForgotPassword}
                      disabled={isResettingPassword}
                    >
                      {isResettingPassword && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                      {t("forgotPassword")}
                    </Button>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      className="h-11 pl-10 pr-11"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <Button
                  className="h-11 w-full text-sm font-semibold shadow-sm shadow-primary/15 mt-2"
                  type="submit"
                  disabled={isSubmitting}
                >
                  {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {t("signIn")}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="signup" className="mt-0">
              <form onSubmit={handleEmailSignUp} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="signup-email">{t("email")}</Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="signup-email"
                      type="email"
                      autoComplete="email"
                      placeholder="name@example.com"
                      className="h-11 pl-10"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-password">{t("password")}</Label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="signup-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      className="h-11 pl-10 pr-11"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button
                  className="h-11 w-full text-sm font-semibold shadow-sm shadow-primary/15 mt-2"
                  type="submit"
                  disabled={isSubmitting}
                >
                  {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {t("createAccount")}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-svh flex items-center justify-center bg-background">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
