"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, LoaderCircle, XCircle } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { apiFetch, apiJson } from "@/lib/api";

export function VerifyEmail({ token }: { token: string }) {
  const [status, setStatus] = useState<"loading" | "success" | "error">(token ? "loading" : "error");
  const [message, setMessage] = useState(token ? "Confirming your address…" : "The verification link is missing a token.");

  useEffect(() => {
    if (!token) return;
    let active = true;
    apiFetch<{ message: string }>("/auth/verify-email", apiJson("POST", { token }))
      .then((result) => { if (active) { setMessage(result.message); setStatus("success"); } })
      .catch((cause: unknown) => { if (active) { setMessage(cause instanceof Error ? cause.message : "This verification link could not be used."); setStatus("error"); } });
    return () => { active = false; };
  }, [token]);

  return (
    <main className="flex min-h-screen flex-col bg-black">
      <SiteHeader />
      <section className="grid flex-1 place-items-center px-5 py-32">
        <div className="w-full max-w-lg border border-line bg-panel p-8 text-center sm:p-12">
          {status === "loading" ? <LoaderCircle size={25} className="mx-auto animate-spin text-gold" /> : status === "success" ? <CheckCircle2 size={26} className="mx-auto text-gold" /> : <XCircle size={26} className="mx-auto text-red-300" />}
          <span className="eyebrow mt-6 block">Akanksha Studio client access</span>
          <h1 className="display-title mt-4 text-4xl">{status === "success" ? "You’re all set." : status === "error" ? "A small hiccup." : "One moment."}</h1>
          <p role={status === "error" ? "alert" : "status"} className="mt-4 text-sm leading-7 text-neutral-500">{message}</p>
          {status === "success" && <Link href="/portal" className="gold-button mt-7">Continue to your portal <ArrowRight size={14} /></Link>}
          {status === "error" && <Link href="/portal" className="outline-button mt-7">Return to client login <ArrowRight size={14} /></Link>}
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}