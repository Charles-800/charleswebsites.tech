'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  Code2,
  MessageCircle,
  Monitor,
  Palette,
  Quote,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  TrendingUp,
  Zap,
  Headphones,
} from 'lucide-react';
import { BlogArticle } from '@/lib/data/blog';
import { CertificationItem } from '@/lib/data/certifications';
import { useLanguage } from '@/lib/i18n/LanguageContext';
import { buildWhatsAppUrl } from '@/lib/config/site';
import HeroVisual from '@/components/home/HeroVisual';
import SalesChatbotWidget, { OpenSalesChatDetail } from '@/components/home/SalesChatbotWidget';
import PortfolioSection from '@/components/sections/PortfolioSection';
import PricingSection from '@/components/sections/PricingSection';
import SkillsSection from '@/components/sections/SkillsSection';
import CertificationsSection from '@/components/sections/CertificationsSection';
import ResilientImage from '@/components/ui/ResilientImage';
import FaqAccordionList from '@/components/seo/FaqAccordionList';
import { RevealBlock, RevealItem, RevealStagger } from '@/components/ui/MotionPrimitives';

interface HomeClientProps {
  recentArticles: BlogArticle[];
  initialCertifications: CertificationItem[];
}

export default function HomeClient({
  recentArticles,
  initialCertifications,
}: HomeClientProps) {
  const { locale, t } = useLanguage();

  const serviceIcons = [
    <Monitor key="web" className="h-6 w-6" />,
    <Bot key="ai" className="h-6 w-6" />,
    <Palette key="brand" className="h-6 w-6" />,
    <TrendingUp key="seo" className="h-6 w-6" />,
    <Smartphone key="mobile" className="h-6 w-6" />,
    <Terminal key="software" className="h-6 w-6" />,
  ];

  const whyIcons = [
    <Sparkles key="w1" className="h-5 w-5" />,
    <Smartphone key="w2" className="h-5 w-5" />,
    <Bot key="w3" className="h-5 w-5" />,
    <Search key="w4" className="h-5 w-5" />,
    <Zap key="w5" className="h-5 w-5" />,
    <Headphones key="w6" className="h-5 w-5" />,
  ];

  const trustIcons = [
    <Code2 key="t1" className="h-5 w-5 text-[#E5092F]" />,
    <Bot key="t2" className="h-5 w-5 text-[#7137D8]" />,
    <ShieldCheck key="t3" className="h-5 w-5 text-[#E5092F]" />,
    <Zap key="t4" className="h-5 w-5 text-[#7137D8]" />,
  ];

  const serviceRoutes = [
    '/web-design-kenya',
    '/ai-solutions',
    '/graphic-design',
    '/seo-services',
    '/services#mobile-app-development',
    '/software-development',
  ];

  const industryLinks = [
    {
      title: locale === 'sw' ? 'Hospitali na Kliniki' : 'Hospitals & Clinics',
      description:
        locale === 'sw'
          ? 'Tovuti zinazomlenga mgonjwa na kuweka miadi mtandaoni.'
          : 'Patient-focused medical directories & appointment inquiries.',
      href: '/solutions/healthcare-websites',
    },
    {
      title: locale === 'sw' ? 'Makampuni ya Sheria' : 'Law Firms & Advocates',
      description:
        locale === 'sw'
          ? 'Tovuti za heshima zenye nyanja za sheria na ushauri wa siri.'
          : 'Authoritative practice areas & confidential consultation intake.',
      href: '/solutions/law-firm-websites',
    },
    {
      title: locale === 'sw' ? 'Hoteli na Utalii' : 'Hotels & Hospitality',
      description:
        locale === 'sw'
          ? 'Maonyesho ya vyumba na maombi ya moja kwa moja ya nafasi.'
          : 'Room showcases & direct reservation inquiry flows.',
      href: '/solutions/hotel-hospitality-websites',
    },
    {
      title: locale === 'sw' ? 'Mali Isiyohamishika' : 'Real Estate Agencies',
      description:
        locale === 'sw'
          ? 'Orodha ya nyumba na viwanja pamoja na maombi ya kutembelea.'
          : 'Searchable property catalogs & WhatsApp viewing leads.',
      href: '/solutions/real-estate-websites',
    },
    {
      title: locale === 'sw' ? 'Makampuni na B2B' : 'Corporate & B2B Firms',
      description:
        locale === 'sw'
          ? 'Uaminifu wa kibiashara, miradi iliyokamilika, na mawasiliano.'
          : 'Enterprise capability hubs built for credibility & tenders.',
      href: '/solutions/corporate-websites',
    },
    {
      title: locale === 'sw' ? 'Shule na Vyuo' : 'Schools & Colleges',
      description:
        locale === 'sw'
          ? 'Taarifa za udahili, masomo, na fomu za wazazi.'
          : 'Clear admissions portals, academics & parent inquiry forms.',
      href: '/solutions/education-school-websites',
    },
  ];

  const heroWhatsappUrl = buildWhatsAppUrl(t.finalCta.whatsappPrefill);

  const openSalesChat = (prompt?: string, autoSend = false) => {
    window.dispatchEvent(
      new CustomEvent<OpenSalesChatDetail>('cw:open-sales-chat', {
        detail: { prompt, autoSend },
      })
    );
  };

  const quickAssistantTopics =
    locale === 'sw'
      ? [
          {
            label: 'Linganisha Starter na Business',
            prompt: 'Linganisha vifurushi vya Starter na Business',
          },
          {
            label: 'Gharama ya M-Pesa & Duka?',
            prompt: 'Gharama ya duka la mtandaoni na M-Pesa?',
          },
          {
            label: 'Jinsi ya kuweka miadi',
            prompt: 'Ninawekaje miadi ya ushauri?',
          },
        ]
      : [
          {
            label: 'Compare Starter vs Business',
            prompt: 'Compare Starter and Business packages',
          },
          {
            label: 'M-Pesa e-commerce cost?',
            prompt: 'E-commerce and M-Pesa website pricing',
          },
          {
            label: 'How do I book a call?',
            prompt: 'How do I book a consultation?',
          },
        ];

  return (
    <div>
      {/* SECTION 1: HERO */}
      <section className="relative overflow-hidden bg-[#0A0A0E] pt-12 pb-20 sm:pt-16 sm:pb-28 lg:pt-24 lg:pb-32 text-white">
        {/* Background Code Image with High Visibility */}
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
          <Image
            src="/assets/aistudio/pexels-peaky-31343630_547d45d1.jpg"
            alt="Coding and Software Engineering Background"
            fill
            priority
            quality={75}
            sizes="100vw"
            className="object-cover object-center opacity-65 scale-105"
          />
          {/* Balanced overlay to keep code visible while ensuring text readability */}
          <div className="absolute inset-0 bg-gradient-to-r from-black/82 via-black/68 to-black/55 backdrop-blur-[0.5px]" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/50" />
          {/* Subtle neon glow accents matching brand colors */}
          <div className="absolute -top-24 -left-24 h-96 w-96 rounded-full bg-[#7137D8]/20 blur-3xl" />
          <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-[#E5092F]/15 blur-3xl" />
        </div>

        <div className="relative z-10 mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-10">
            {/* Left Column — Frosted glass card wrapper for maximum text readability over visible code */}
            <motion.div
              initial={{ opacity: 1, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 space-y-6 rounded-3xl border border-white/15 bg-black/50 p-6 sm:p-8 backdrop-blur-md shadow-2xl"
            >
              <p className="inline-flex items-center gap-2 rounded-full bg-[#7137D8]/25 border border-[#7137D8]/40 px-3.5 py-1.5 text-xs font-bold tracking-widest text-[#C4A5FF] backdrop-blur-md">
                <Sparkles className="h-3.5 w-3.5 text-[#C4A5FF]" />
                {t.hero.kicker}
              </p>

              <h1 className="font-[family-name:var(--font-jakarta)] text-[34px] leading-[1.12] font-extrabold tracking-tight text-white sm:text-5xl lg:text-[52px]">
                {t.hero.headlinePre}
                <span className="text-[#FF3355] drop-shadow-[0_2px_12px_rgba(229,9,47,0.5)]">{t.hero.headlineAccentRed}</span>
                {t.hero.headlineMid}
                <span className="text-[#C4A5FF] drop-shadow-[0_2px_12px_rgba(113,55,216,0.5)]">{t.hero.headlineAccentPurple}</span>
                {t.hero.headlinePost}
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-zinc-300 sm:text-lg">
                {t.hero.supportingText}
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <Link
                  href="/book-appointment"
                  className="btn-primary-cta inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-xs font-extrabold tracking-wider whitespace-nowrap shadow-xl shadow-[#E5092F]/30"
                >
                  <span>{t.hero.primaryCta}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>

                <Link
                  href="/portfolio"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3.5 text-xs font-bold tracking-wider text-white backdrop-blur-md transition-all hover:bg-white/20 hover:border-[#7137D8] whitespace-nowrap shadow-lg"
                >
                  <span>{t.hero.secondaryCta}</span>
                </Link>

                <a
                  href={heroWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link-interactive group inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/20 bg-black/50 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-md hover:bg-white/15 hover:text-[#C4A5FF] whitespace-nowrap"
                >
                  <MessageCircle className="h-4 w-4 text-[#FF3355] transition-transform duration-200 group-hover:scale-110" />
                  <span>{t.hero.whatsappCta}</span>
                </a>
              </div>

              <div className="pt-4 border-t border-white/20">
                <p className="text-sm font-medium text-zinc-300">{t.hero.trustStatement}</p>
              </div>
            </motion.div>

            {/* Right Column */}
            <motion.div
              initial={{ opacity: 0.92, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.48, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6"
            >
              <HeroVisual />
            </motion.div>
          </div>
        </div>
      </section>

      {/* SECTION 2: TRUST AND INTRODUCTION */}
      <section className="bg-[#F7F7F9] py-20 sm:py-24 border-y border-[#E8E8EC]">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <RevealBlock className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <p className="text-xs font-bold tracking-widest text-[#E5092F]">
                {t.hero.tagline}
              </p>
              <h2 className="mt-3 font-[family-name:var(--font-jakarta)] text-3xl font-extrabold tracking-tight text-[#151515] sm:text-4xl">
                {t.trust.headline}
              </h2>
            </div>
            <div className="lg:col-span-5">
              <p className="text-base leading-relaxed text-[#686868]">{t.trust.description}</p>
            </div>
          </RevealBlock>

          <RevealStagger className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {t.trust.pillars.map((pillar, idx) => (
              <RevealItem key={pillar.title} className="h-full">
                <div className="group card-interactive h-full rounded-2xl border border-[#E8E8EC] bg-white p-6">
                  <div className="card-icon-float flex h-11 w-11 items-center justify-center rounded-xl bg-[#F7F7F9]">
                    {trustIcons[idx]}
                  </div>
                  <h3 className="card-title-scale mt-5 inline-block font-[family-name:var(--font-jakarta)] text-lg font-bold text-[#151515]">
                    {pillar.title}
                  </h3>
                  <p className="card-desc-enhance mt-2 text-sm leading-relaxed text-[#686868]">
                    {pillar.summary}
                  </p>
                </div>
              </RevealItem>
            ))}
          </RevealStagger>
        </div>
      </section>

      {/* SECTION 3: SERVICES */}
      <section id="services" className="bg-white py-20 sm:py-24">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <RevealBlock className="max-w-2xl">
            <h2 className="font-[family-name:var(--font-jakarta)] text-3xl font-extrabold tracking-tight text-[#151515] sm:text-4xl lg:text-[42px]">
              {t.services.headline}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#686868] sm:text-lg">
              {t.services.subheading}
            </p>
          </RevealBlock>

          <RevealStagger className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-2">
            {t.services.cards.map((card, idx) => (
              <RevealItem key={card.id} className="h-full">
                <div className="group card-interactive flex h-full flex-col justify-between rounded-2xl border border-[#E8E8EC] bg-white p-7 sm:p-8">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="card-icon-float flex h-12 w-12 items-center justify-center rounded-xl bg-[#F7F7F9] text-[#E5092F] group-hover:bg-[#7137D8] group-hover:text-white">
                        {serviceIcons[idx]}
                      </div>
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#686868] transition-colors group-hover:text-[#7137D8]">
                        {card.number}.
                      </span>
                    </div>

                    <h3 className="card-title-scale mt-6 inline-block font-[family-name:var(--font-jakarta)] text-xl font-extrabold tracking-tight text-[#151515]">
                      {card.title}
                    </h3>
                    <p className="card-desc-enhance mt-3 max-w-2xl text-sm leading-relaxed text-[#686868] sm:text-base">
                      {card.description}
                    </p>

                    <ul className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {card.features.map((feat) => (
                        <li key={feat} className="flex items-center gap-2 text-sm text-[#151515]">
                          <Check className="h-4 w-4 shrink-0 text-[#7137D8] transition-transform duration-200 group-hover:scale-110" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-8 pt-5 border-t border-[#E8E8EC] flex flex-wrap items-center justify-between gap-3">
                    <Link
                      href={serviceRoutes[idx] ?? `/services#${card.id}`}
                      className="link-interactive inline-flex items-center gap-1.5 text-sm font-bold text-[#E5092F] hover:text-[#7137D8]"
                    >
                      <span>{t.services.learnMore}</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    {idx === 0 && (
                      <Link
                        href="/ecommerce-website-development"
                        className="link-interactive text-xs font-semibold text-[#7137D8] hover:text-[#E5092F]"
                      >
                        {locale === 'sw'
                          ? 'Duka Mtandaoni & M-Pesa →'
                          : 'E-Commerce & M-Pesa Stores →'}
                      </Link>
                    )}
                  </div>
                </div>
              </RevealItem>
            ))}
          </RevealStagger>
        </div>
      </section>

      {/* SECTION 4: WHY CHOOSE US */}
      <section className="bg-[#111111] py-20 sm:py-24 text-white">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <RevealBlock className="max-w-2xl">
            <h2 className="font-[family-name:var(--font-jakarta)] text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              {t.whyUs.headline}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#A1A1AA] sm:text-lg">
              {t.whyUs.subheading}
            </p>
          </RevealBlock>

          <RevealStagger className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {t.whyUs.items.map((item, idx) => (
              <RevealItem key={item.title} className="h-full">
                <div className="group card-interactive-dark h-full rounded-2xl border border-white/10 bg-white/[0.03] p-6 sm:p-7">
                  <div className="card-icon-float flex h-10 w-10 items-center justify-center rounded-lg bg-[#E5092F]/15 text-[#E5092F] group-hover:bg-[#7137D8]/25 group-hover:text-[#A78BFA]">
                    {whyIcons[idx]}
                  </div>
                  <h3 className="card-title-scale mt-5 inline-block font-[family-name:var(--font-jakarta)] text-lg font-bold text-white">
                    {item.title}
                  </h3>
                  <p className="card-desc-enhance mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                    {item.description}
                  </p>
                </div>
              </RevealItem>
            ))}
          </RevealStagger>
        </div>
      </section>

      {/* SECTION 5: SKILLS & TECHNOLOGIES */}
      <SkillsSection variant="gray" />

      {/* SECTION 6: CERTIFICATIONS & PROFESSIONAL CREDENTIALS */}
      <CertificationsSection initialCertifications={initialCertifications} />

      {/* SECTION 7: FEATURED PORTFOLIO */}
      <PortfolioSection showFilters={false} showViewAllButton={true} />

      {/* SECTION 6: PRICING */}
      <PricingSection />

      {/* SECTION 6B: INTERACTIVE AI SALES ASSISTANT BANNER */}
      <section className="border-b border-[#E8E8EC] bg-white py-12 sm:py-14">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <RevealBlock className="flex flex-col justify-between gap-6 rounded-2xl border border-[#E8E8EC] bg-[#111111] p-6 text-white shadow-xl sm:p-8 lg:flex-row lg:items-center">
            <div className="max-w-2xl space-y-2.5">
              <p className="inline-flex items-center gap-2 text-xs font-extrabold tracking-widest text-[#C4A5FF]">
                <Bot className="h-4 w-4 text-[#C4A5FF]" />
                <span>
                  {locale === 'sw'
                    ? 'MSAIDIZI WA MAUZO WA AI — MAJIBU PAPO HAPO'
                    : 'INTERACTIVE AGENCY SALES ASSISTANT'}
                </span>
              </p>
              <h2 className="font-[family-name:var(--font-jakarta)] text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {locale === 'sw'
                  ? 'Huna uhakika ni kifurushi kipi kinakufaa? Uliza msaidizi wetu wa AI.'
                  : 'Unsure which package or service fits your business? Ask our Sales AI.'}
              </h2>
              <p className="text-sm leading-relaxed text-[#A1A1AA] sm:text-base">
                {locale === 'sw'
                  ? 'Pata ufafanuzi wa haraka kuhusu bei za KES, muda wa utekelezaji, malipo ya M-Pesa, au kuweka miadi ya ushauri mtandaoni.'
                  : 'Get instant answers on KES package inclusions, timelines, M-Pesa & AI integrations, or how to book a consultation.'}
              </p>
            </div>

            <div className="flex flex-col items-start gap-3 lg:items-end shrink-0">
              <div className="flex flex-wrap gap-2">
                {quickAssistantTopics.map((topic) => (
                  <button
                    key={topic.label}
                    type="button"
                    onClick={() => openSalesChat(topic.prompt, true)}
                    className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-200 transition-all hover:border-[#7137D8] hover:bg-[#7137D8]/20 hover:text-white whitespace-nowrap shrink-0"
                  >
                    {topic.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => openSalesChat()}
                className="btn-primary-cta inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold tracking-wider whitespace-nowrap shrink-0"
              >
                <Sparkles className="h-4 w-4" />
                <span>
                  {locale === 'sw' ? 'Fungua Msaidizi wa AI' : 'Chat with Sales AI'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </RevealBlock>
        </div>
      </section>

      {/* SECTION 7: OUR WORKING PROCESS */}
      <section className="bg-white py-20 sm:py-24">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <RevealBlock className="max-w-2xl">
            <h2 className="font-[family-name:var(--font-jakarta)] text-3xl font-extrabold tracking-tight text-[#151515] sm:text-4xl lg:text-[42px]">
              {t.process.headline}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#686868] sm:text-lg">
              {t.process.subheading}
            </p>
          </RevealBlock>

          <RevealStagger className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {t.process.steps.map((step) => (
              <RevealItem key={step.number} className="h-full">
                <div className="group card-interactive relative flex h-full flex-col justify-between rounded-2xl border border-[#E8E8EC] bg-[#F7F7F9] p-7 hover:bg-white">
                  <div>
                    <span className="card-icon-float inline-block font-mono text-2xl font-extrabold tabular-nums text-[#E5092F] group-hover:text-[#7137D8]">
                      {step.number}
                    </span>
                    <h3 className="card-title-scale mt-4 inline-block font-[family-name:var(--font-jakarta)] text-lg font-extrabold tracking-tight text-[#151515]">
                      {step.title}
                    </h3>
                    <p className="card-desc-enhance mt-2.5 text-sm leading-relaxed text-[#686868]">
                      {step.description}
                    </p>
                  </div>
                </div>
              </RevealItem>
            ))}
          </RevealStagger>
        </div>
      </section>

      {/* SECTION 8: TESTIMONIALS */}
      <section className="bg-[#F7F7F9] py-20 sm:py-24 border-y border-[#E8E8EC]">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <RevealBlock className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <h2 className="font-[family-name:var(--font-jakarta)] text-3xl font-extrabold tracking-tight text-[#151515] sm:text-4xl">
                {t.testimonials.headline}
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[#686868]">
                {t.testimonials.subheading}
              </p>
            </div>
            <Link
              href="/contact"
              className="btn-primary-cta inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-xs font-bold tracking-wider whitespace-nowrap self-start md:self-auto"
            >
              <span>{t.testimonials.shareFeedbackCta}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </RevealBlock>

          <RevealStagger className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-6">
            {t.testimonials.slots.map((slot, idx) => (
              <RevealItem
                key={slot.companyPlaceholder}
                className={`h-full ${
                  idx < 3
                    ? 'lg:col-span-2'
                    : idx === 4
                      ? 'md:col-span-2 lg:col-span-3'
                      : 'lg:col-span-3'
                }`}
              >
                <article className="group card-interactive flex h-full flex-col justify-between rounded-2xl border border-[#E8E8EC] bg-white p-7">
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-[#7137D8]">
                        {slot.slotLabel}
                      </span>
                      <Quote className="card-icon-float h-4 w-4 shrink-0 text-[#E5092F]" />
                    </div>
                    <p className="card-desc-enhance mt-4 text-sm leading-relaxed text-[#151515] sm:text-[15px]">
                      &ldquo;{slot.quotePlaceholder}&rdquo;
                    </p>
                  </div>
                  <div className="mt-6 border-t border-[#E8E8EC] pt-4">
                    <p className="card-title-scale inline-block text-sm font-bold text-[#151515]">
                      {slot.companyPlaceholder}
                    </p>
                    <p className="mt-0.5 text-xs text-[#686868]">{slot.authorPlaceholder}</p>
                  </div>
                </article>
              </RevealItem>
            ))}
          </RevealStagger>
        </div>
      </section>

      {/* SECTION 9: BLOG PREVIEW */}
      <section className="bg-white py-20 sm:py-24">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <RevealBlock className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <h2 className="font-[family-name:var(--font-jakarta)] text-3xl font-extrabold tracking-tight text-[#151515] sm:text-4xl">
                {t.blog.previewHeadline}
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[#686868]">
                {t.blog.previewSubheading}
              </p>
            </div>
            <Link
              href="/blog"
              className="btn-secondary-outline inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-xs font-bold tracking-wider whitespace-nowrap self-start md:self-auto"
            >
              <span>{t.blog.viewAllArticles}</span>
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          </RevealBlock>

          <RevealStagger className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3">
            {recentArticles.slice(0, 3).map((article) => {
              const localized = locale === 'sw' ? article.sw : article.en;
              return (
                <RevealItem key={article.slug} className="h-full">
                  <article className="group card-interactive flex h-full flex-col overflow-hidden rounded-2xl border border-[#E8E8EC] bg-white">
                    <Link
                      href={`/blog/${article.slug}`}
                      className="relative aspect-[16/9] w-full overflow-hidden bg-[#F7F7F9]"
                    >
                      <ResilientImage
                        src={article.featuredImage}
                        alt={localized.imageAlt}
                        fallbackLabel={localized.title}
                        className="img-zoom-target object-cover"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                      />
                    </Link>
                    <div className="flex flex-1 flex-col p-6">
                      <div className="flex items-center gap-2 text-xs text-[#686868]">
                        <span className="font-semibold text-[#7137D8]">{article.category}</span>
                        <span aria-hidden="true">·</span>
                        <time dateTime={article.publishedAt}>{article.publishedAt}</time>
                      </div>
                      <h3 className="mt-3 font-[family-name:var(--font-jakarta)] text-lg font-bold leading-snug text-[#151515]">
                        <Link
                          href={`/blog/${article.slug}`}
                          className="card-title-scale inline-block hover:text-[#7137D8]"
                        >
                          {localized.title}
                        </Link>
                      </h3>
                      <p className="card-desc-enhance mt-2.5 flex-1 text-sm leading-relaxed text-[#686868]">
                        {localized.excerpt}
                      </p>
                      <div className="mt-6 pt-4 border-t border-[#E8E8EC]">
                        <Link
                          href={`/blog/${article.slug}`}
                          className="link-interactive inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-[#E5092F] hover:text-[#7137D8]"
                        >
                          <span>{t.blog.readMore}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  </article>
                </RevealItem>
              );
            })}
          </RevealStagger>
        </div>
      </section>

      {/* SECTION 9B: INDUSTRY-SPECIFIC WEB SOLUTIONS */}
      <section id="industries" className="border-t border-[#E8E8EC] bg-[#F7F7F9] py-16 sm:py-20">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <RevealBlock className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-bold tracking-widest text-[#7137D8]">
                {locale === 'sw' ? 'SULUHU KWA SEKTA MBALIMBALI' : 'INDUSTRY SOLUTIONS IN KENYA'}
              </p>
              <h2 className="mt-2 font-[family-name:var(--font-jakarta)] text-3xl font-extrabold tracking-tight text-[#151515]">
                {locale === 'sw'
                  ? 'Tovuti Zilizoundwa Kwa Mahitaji ya Sekta Yako'
                  : 'Tailored Websites Built for Your Industry'}
              </h2>
            </div>
            <Link
              href="/ecommerce-website-development"
              className="link-interactive inline-flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#E5092F] hover:text-[#7137D8]"
            >
              <span>
                {locale === 'sw'
                  ? 'E-COMMERCE & M-PESA WEBSITES'
                  : 'E-COMMERCE & M-PESA WEBSITES'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </RevealBlock>

          <RevealStagger className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {industryLinks.map((item) => (
              <RevealItem key={item.href} className="h-full">
                <Link
                  href={item.href}
                  className="group card-interactive flex h-full flex-col justify-between rounded-2xl border border-[#E8E8EC] bg-white p-6"
                >
                  <div>
                    <h3 className="card-title-scale inline-block font-[family-name:var(--font-jakarta)] text-lg font-bold text-[#151515]">
                      {item.title}
                    </h3>
                    <p className="card-desc-enhance mt-2 text-sm leading-relaxed text-[#686868]">
                      {item.description}
                    </p>
                  </div>
                  <span className="link-interactive mt-4 inline-flex items-center gap-1 text-xs font-bold text-[#E5092F] group-hover:text-[#7137D8]">
                    <span>{locale === 'sw' ? 'Soma zaidi' : 'Explore solution'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </Link>
              </RevealItem>
            ))}
          </RevealStagger>
        </div>
      </section>

      {/* SECTION 9C: KEY FAQs (SSR ACCESSIBLE) */}
      <section className="border-t border-[#E8E8EC] bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-[960px] px-4 sm:px-6 lg:px-8">
          <RevealBlock className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-[family-name:var(--font-jakarta)] text-3xl font-extrabold tracking-tight text-[#151515]">
                {t.servicesPage.faqHeadline}
              </h2>
              <p className="mt-2 text-base text-[#686868]">{t.servicesPage.faqSubheading}</p>
            </div>
            <Link
              href="/services#faq"
              className="link-interactive inline-flex items-center gap-1.5 text-xs font-bold text-[#7137D8] hover:text-[#E5092F] whitespace-nowrap"
            >
              <span>{locale === 'sw' ? 'Maswali Yote' : 'View all 15 FAQs'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </RevealBlock>

          <RevealBlock delay={0.08} className="mt-8">
            <FaqAccordionList items={t.servicesPage.faqs.slice(0, 6)} defaultOpenIndex={0} />
          </RevealBlock>
        </div>
      </section>

      {/* SECTION 9.5: KENYA SERVICE LOCATIONS */}
      <section aria-label="Kenya Service Locations" className="border-t border-[#E8E8EC] bg-[#F7F7F9] py-12">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-widest text-[#7137D8]">
                {locale === 'sw' ? 'HUDUMA KOTE KENYA' : 'SERVING BUSINESSES ACROSS KENYA'}
              </p>
              <h2 className="font-[family-name:var(--font-jakarta)] text-xl font-extrabold tracking-tight text-[#151515] sm:text-2xl">
                {locale === 'sw'
                  ? 'Ubunifu wa Tovuti katika Miji Mikuu'
                  : 'Local Web Design & AI Support by City'}
              </h2>
            </div>
            <nav aria-label="Kenya city web design pages" className="flex flex-wrap gap-2.5">
              {[
                { label: 'Mombasa', href: '/web-design-mombasa' },
                { label: 'Nairobi', href: '/web-design-nairobi' },
                { label: 'Kisumu', href: '/web-design-kisumu' },
                { label: 'Nakuru', href: '/web-design-nakuru' },
                { label: 'Nanyuki', href: '/web-design-nanyuki' },
              ].map((city) => (
                <Link
                  key={city.href}
                  href={city.href}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E8EC] bg-white px-4 py-2.5 text-sm font-bold text-[#151515] transition-all hover:border-[#7137D8] hover:text-[#7137D8]"
                >
                  <span>{locale === 'sw' ? `Tovuti ${city.label}` : city.label}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#E5092F]" />
                </Link>
              ))}
            </nav>
          </div>
        </div>
      </section>

      {/* SECTION 10: FINAL CALL TO ACTION */}
      <section className="relative overflow-hidden bg-[#111111] py-20 sm:py-24 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1/2 h-64 w-96 -translate-x-1/2 rounded-full bg-[#7137D8]/15 blur-3xl"
        />
        <RevealBlock className="relative mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center space-y-6">
            <h2 className="font-[family-name:var(--font-jakarta)] text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
              {t.finalCta.headline}
            </h2>
            <p className="mx-auto max-w-2xl text-base leading-relaxed text-[#A1A1AA] sm:text-lg">
              {t.finalCta.supportingText}
            </p>
            <div className="pt-4 flex flex-col items-center justify-center gap-4 sm:flex-row">
              <Link
                href="/book-appointment"
                className="btn-primary-cta inline-flex min-h-[50px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-7 py-3.5 text-xs font-extrabold tracking-wider whitespace-nowrap"
              >
                <span>{t.finalCta.primaryBtn}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href={heroWhatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary-outline-dark inline-flex min-h-[50px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-7 py-3.5 text-xs font-extrabold tracking-wider whitespace-nowrap"
              >
                <MessageCircle className="h-4 w-4 text-[#E5092F]" />
                <span>{t.finalCta.whatsappBtn}</span>
              </a>
            </div>
          </div>
        </RevealBlock>
      </section>
      <SalesChatbotWidget />
    </div>
  );
}
