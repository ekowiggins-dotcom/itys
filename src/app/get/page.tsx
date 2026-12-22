import type { Metadata } from "next";
import { GoToAppStore } from "./GoToAppStore";
import { AD_APP_STORE_URL, appBannerMeta } from "@/lib/app-client";

const COPY = {
  en: {
    title: "Get Who’ll on the App Store",
    lede: "Opening the App Store…",
    badge: "Download on the App Store",
    free: "Free for up to 4 friends. Just bragging rights.",
  },
  tr: {
    title: "Who’ll’u App Store’dan indir",
    lede: "App Store açılıyor…",
    badge: "App Store’dan İndirin",
    free: "4 kişiye kadar ücretsiz. Sadece hava atmak.",
  },
} as const;

const pick = (lang: string | string[] | undefined) => (lang === "tr" ? "tr" : "en");

export async function generateMetadata({ searchParams }: PageProps<"/get">): Promise<Metadata> {
  const t = COPY[pick((await searchParams).lang)];
  return { title: `${t.title} · Who’ll`, other: appBannerMeta() };
}

/**
 * The ads' landing page. Meta's Traffic campaigns refuse an App Store URL (it is only for App Installs campaigns),
 * so the ads link here: a real page with the App Store badge, which sends people on to the listing right away.
 * English, or Turkish with ?lang=tr. No tracking scripts.
 */
export default async function Get({ searchParams }: PageProps<"/get">) {
  const locale = pick((await searchParams).lang);
  const t = COPY[locale];
  return (
    <div lang={locale} className="waitlist">
      <GoToAppStore href={AD_APP_STORE_URL} />
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative SVG */}
      <img src="/brand/stamp-lime.svg" alt="" className="waitlist-stamp" />
      <h1>{t.title}</h1>
      <p className="mk-lede">{t.lede}</p>
      <p>
        <a href={AD_APP_STORE_URL}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Apple's badge, as supplied */}
          <img src={`/brand/app-store-badge-${locale}.svg`} alt={t.badge} height={56} />
        </a>
      </p>
      <p>
        <strong>{t.free}</strong>
      </p>
    </div>
  );
}
