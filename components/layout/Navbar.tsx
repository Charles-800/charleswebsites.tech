'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, X, Phone, MessageCircle, Globe, ShieldCheck, CalendarCheck, FolderKanban } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useLanguage } from '@/lib/i18n/LanguageContext';
import { SITE_CONFIG, buildWhatsAppUrl } from '@/lib/config/site';

const PRIMARY_ROUTES = ['/', '/about', '/services', '/portfolio', '/pricing', '/blog', '/contact'];

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, setLocale, t } = useLanguage();
  const [openPathname, setOpenPathname] = useState<string | null>(null);
  const [navTarget, setNavTarget] = useState<{ from: string; to: string } | null>(null);
  const mobileOpen = openPathname === pathname;
  const isNavigating = navTarget !== null && navTarget.from === pathname && navTarget.to !== pathname;

  const setMobileOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === 'function' ? next(mobileOpen) : next;
    setOpenPathname(resolved ? pathname : null);
  };

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    const timer = window.setTimeout(() => {
      PRIMARY_ROUTES.forEach((route) => {
        router.prefetch(route);
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [router]);

  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);

  const navItems = [
    { href: '/', label: t.nav.home },
    { href: '/about', label: t.nav.about },
    { href: '/services', label: t.nav.services },
    { href: '/portfolio', label: t.nav.portfolio },
    { href: '/pricing', label: t.nav.pricing },
    { href: '/blog', label: t.nav.blog },
    { href: '/contact', label: t.nav.contact },
  ];

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b border-[#E8E8EC] bg-white">
      {isNavigating && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-[#E5092F] via-[#7137D8] to-[#8B5CF6]"
        />
      )}
      <div className="mx-auto flex h-[76px] sm:h-[84px] lg:h-[88px] max-w-[1280px] items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Logo & Wordmark */}
        <Link
          href="/"
          prefetch={true}
          onClick={() => {
            setMobileOpen(false);
            setNavTarget({ from: pathname, to: '/' });
          }}
          className="group flex min-w-0 items-center gap-2 sm:gap-3 text-[#151515] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7137D8] rounded-xl active:scale-[0.98] transition-transform duration-150"
        >
          <Image
            src="/assets/aistudio/CHARLES_WEBSITES_91d4851c.png"
            alt="Charles Websites — Web Design & AI Agency Logo"
            width={72}
            height={72}
            priority
            referrerPolicy="no-referrer"
            className="h-12 w-12 sm:h-14 sm:w-14 xl:h-16 xl:w-16 shrink-0 rounded-xl bg-[#0C152B] object-cover shadow-sm ring-1 ring-[#151515]/15 transition-all duration-300 ease-out group-hover:scale-105 group-hover:ring-[#7137D8]/50 group-hover:shadow-md"
          />
          <span className="truncate font-[family-name:var(--font-jakarta)] text-[13px] font-extrabold tracking-tight text-[#151515] transition-colors duration-200 group-hover:text-[#7137D8] sm:text-base xl:text-lg">
            CHARLES <span className="text-[#E5092F]">WEBSITES</span>
          </span>
        </Link>

        {/* Zone 2: Desktop Navigation Links */}
        <nav
          aria-label="Primary Navigation"
          className="hidden lg:flex items-center gap-3 xl:gap-5"
        >
          {navItems.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onMouseEnter={() => router.prefetch(item.href)}
                onFocus={() => router.prefetch(item.href)}
                onTouchStart={() => router.prefetch(item.href)}
                onClick={() => setNavTarget({ from: pathname, to: item.href })}
                className={`relative whitespace-nowrap shrink-0 py-1 text-[13px] xl:text-sm font-medium transition-colors duration-200 active:scale-[0.97] ${
                  active
                    ? 'text-[#7137D8] font-semibold'
                    : 'nav-link-underline text-[#151515] hover:text-[#7137D8]'
                }`}
              >
                {item.label}
                {active && (
                  <motion.span
                    layoutId="navbar-active-indicator"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-0.5 h-[2px] rounded-full bg-[#7137D8]"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Zone 3: Desktop Language Switcher + Admin Portal + CTAs */}
        <div className="hidden lg:flex items-center gap-2 shrink-0">
          <div
            className="flex items-center rounded-lg border border-[#E8E8EC] bg-[#F7F7F9] p-0.5"
            role="group"
            aria-label={t.nav.languageLabel}
          >
            <button
              type="button"
              onClick={() => setLocale('en')}
              className={`px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                locale === 'en'
                  ? 'bg-white text-[#151515] shadow-xs'
                  : 'text-[#686868] hover:text-[#7137D8]'
              }`}
              aria-pressed={locale === 'en'}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLocale('sw')}
              className={`px-2 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                locale === 'sw'
                  ? 'bg-white text-[#151515] shadow-xs'
                  : 'text-[#686868] hover:text-[#7137D8]'
              }`}
              aria-pressed={locale === 'sw'}
            >
              SW
            </button>
          </div>

          <Link
            href="/client-portal"
            rel="nofollow"
            prefetch={true}
            onClick={() => {
              setMobileOpen(false);
              setNavTarget({ from: pathname, to: '/client-portal' });
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 xl:px-3 py-2 text-[11px] xl:text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
              pathname.startsWith('/client-portal')
                ? 'border-[#7137D8] bg-[#7137D8] text-white shadow-sm'
                : 'border-[#7137D8]/30 bg-white text-[#7137D8] hover:border-[#7137D8] hover:bg-[#7137D8]/10'
            }`}
          >
            <FolderKanban className="h-3.5 w-3.5 shrink-0" />
            <span>{locale === 'sw' ? 'Tovuti ya Mteja' : 'Client Portal'}</span>
          </Link>

          <Link
            href="/admin"
            rel="nofollow"
            prefetch={true}
            onClick={() => {
              setMobileOpen(false);
              setNavTarget({ from: pathname, to: '/admin' });
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 xl:px-3 py-2 text-[11px] xl:text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
              pathname.startsWith('/admin')
                ? 'border-[#7137D8] bg-[#7137D8] text-white shadow-sm'
                : 'border-[#151515]/20 bg-[#151515] text-white hover:border-[#7137D8] hover:bg-[#7137D8]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden 2xl:inline">{t.nav.adminPortal}</span>
            <span className="2xl:hidden">Admin</span>
          </Link>

          <Link
            href="/book-appointment"
            prefetch={true}
            onClick={() => {
              setMobileOpen(false);
              setNavTarget({ from: pathname, to: '/book-appointment' });
            }}
            className="inline-flex items-center justify-center rounded-lg border border-[#7137D8]/30 bg-[#7137D8]/10 px-3 xl:px-3.5 py-2 text-[11px] xl:text-xs font-bold text-[#7137D8] hover:bg-[#7137D8] hover:text-white transition-all whitespace-nowrap shrink-0"
          >
            {t.nav.bookAppointment}
          </Link>

          <Link
            href="/contact"
            prefetch={true}
            onMouseEnter={() => router.prefetch('/contact')}
            onClick={() => {
              setMobileOpen(false);
              setNavTarget({ from: pathname, to: '/contact' });
            }}
            className="btn-primary-cta inline-flex items-center justify-center rounded-lg px-3.5 xl:px-4 py-2 text-[11px] xl:text-xs font-bold tracking-wide whitespace-nowrap shrink-0"
          >
            {t.nav.contactMe}
          </Link>
        </div>

        {/* Mobile Controls (Always visible below lg) */}
        <div className="flex lg:hidden items-center gap-1.5 sm:gap-2 shrink-0">
          <Link
            href="/client-portal"
            rel="nofollow"
            prefetch={true}
            onClick={() => {
              setMobileOpen(false);
              setNavTarget({ from: pathname, to: '/client-portal' });
            }}
            className="inline-flex h-10 items-center gap-1 rounded-lg border border-[#7137D8]/30 bg-white px-2.5 text-[11px] font-bold text-[#7137D8] hover:bg-[#7137D8] hover:text-white active:scale-95 transition-all whitespace-nowrap"
            aria-label={locale === 'sw' ? 'Tovuti ya Mteja' : 'Client Portal'}
          >
            <FolderKanban className="h-3.5 w-3.5 shrink-0" />
            <span>{locale === 'sw' ? 'Mteja' : 'Clients'}</span>
          </Link>
          <Link
            href="/admin"
            rel="nofollow"
            prefetch={true}
            onClick={() => {
              setMobileOpen(false);
              setNavTarget({ from: pathname, to: '/admin' });
            }}
            className="inline-flex h-10 items-center gap-1 rounded-lg border border-[#151515]/20 bg-[#151515] px-2.5 text-[11px] font-bold text-white hover:bg-[#7137D8] active:scale-95 transition-all whitespace-nowrap"
            aria-label={t.nav.adminPortal}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#C4A5FF]" />
            <span>Admin</span>
          </Link>
          <button
            type="button"
            onClick={() => setLocale(locale === 'en' ? 'sw' : 'en')}
            className="inline-flex h-10 items-center gap-1 rounded-lg border border-[#E8E8EC] bg-[#F7F7F9] px-2.5 text-xs font-bold text-[#151515] hover:text-[#7137D8] active:scale-95 transition-transform duration-75 cursor-pointer"
            aria-label={t.nav.languageLabel}
          >
            <Globe className="h-3.5 w-3.5 shrink-0" />
            <span>{locale === 'en' ? 'SW' : 'EN'}</span>
          </button>

          <Link
            href="/contact"
            prefetch={true}
            onClick={() => {
              setMobileOpen(false);
              setNavTarget({ from: pathname, to: '/contact' });
            }}
            className="btn-primary-cta hidden sm:inline-flex h-10 items-center justify-center rounded-lg px-4 text-xs font-bold tracking-wide whitespace-nowrap shrink-0"
          >
            {t.nav.contactMe}
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#111111] px-3 text-xs font-bold text-white transition-all duration-75 hover:bg-[#7137D8] active:scale-95 cursor-pointer"
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation-drawer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileOpen ? (
              <>
                <X className="h-4 w-4 shrink-0" />
                <span>{locale === 'sw' ? 'Funga' : 'Close'}</span>
              </>
            ) : (
              <>
                <Menu className="h-4 w-4 shrink-0" />
                <span>{locale === 'sw' ? 'Menyu' : 'Menu'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Full-Viewport Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            id="mobile-navigation-drawer"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="lg:hidden fixed inset-x-0 top-[76px] sm:top-[84px] bottom-0 z-50 overflow-y-auto border-t border-[#E8E8EC] bg-white px-4 pb-10 pt-4"
          >
            <nav aria-label="Mobile Navigation" className="flex flex-col space-y-1">
            {navItems.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  onTouchStart={() => router.prefetch(item.href)}
                  onClick={() => {
                    setMobileOpen(false);
                    setNavTarget({ from: pathname, to: item.href });
                  }}
                  className={`flex min-h-[48px] items-center rounded-xl px-4 py-3 text-base font-semibold transition-colors duration-75 active:scale-[0.99] ${
                    active
                      ? 'bg-[#F7F7F9] text-[#7137D8] border border-[#7137D8]/25'
                      : 'text-[#151515] hover:bg-[#F7F7F9] hover:text-[#7137D8]'
                  }`}
                >
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Language Toggle Row */}
          <div className="mt-5 flex items-center justify-between rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] p-3">
            <span className="text-xs font-bold uppercase tracking-wider text-[#686868]">
              {t.nav.languageLabel}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLocale('en')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  locale === 'en'
                    ? 'bg-[#111111] text-white'
                    : 'bg-white text-[#151515] border border-[#E8E8EC]'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLocale('sw')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  locale === 'sw'
                    ? 'bg-[#111111] text-white'
                    : 'bg-white text-[#151515] border border-[#E8E8EC]'
                }`}
              >
                Kiswahili
              </button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[#E8E8EC] pt-5 sm:grid-cols-2">
            <Link
              href="/client-portal"
              rel="nofollow"
              prefetch={true}
              onClick={() => {
                setMobileOpen(false);
                setNavTarget({ from: pathname, to: '/client-portal' });
              }}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#7137D8] bg-[#7137D8] px-5 py-3 text-sm font-extrabold text-white hover:bg-[#5E28C2] transition-all"
            >
              <FolderKanban className="h-4 w-4" />
              <span>{locale === 'sw' ? 'Tovuti ya Mteja' : 'Client Portal'}</span>
            </Link>
            <Link
              href="/admin"
              rel="nofollow"
              prefetch={true}
              onClick={() => {
                setMobileOpen(false);
                setNavTarget({ from: pathname, to: '/admin' });
              }}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#111111] px-5 py-3 text-sm font-extrabold text-white hover:bg-[#7137D8] transition-all"
            >
              <ShieldCheck className="h-4 w-4 text-[#C4A5FF]" />
              <span>{t.nav.adminPortal}</span>
            </Link>
            <Link
              href="/book-appointment"
              prefetch={true}
              onClick={() => {
                setMobileOpen(false);
                setNavTarget({ from: pathname, to: '/book-appointment' });
              }}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#7137D8]/40 bg-[#7137D8]/10 px-5 py-3 text-sm font-extrabold text-[#7137D8] hover:bg-[#7137D8] hover:text-white transition-all"
            >
              <CalendarCheck className="h-4 w-4" />
              <span>{t.nav.bookAppointment}</span>
            </Link>
            <Link
              href="/appointment-status"
              rel="nofollow"
              prefetch={true}
              onClick={() => {
                setMobileOpen(false);
                setNavTarget({ from: pathname, to: '/appointment-status' });
              }}
              className="flex min-h-[48px] items-center justify-center rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] px-5 py-3 text-sm font-bold text-[#151515] hover:border-[#7137D8] hover:text-[#7137D8] transition-all"
            >
              Appointment Status
            </Link>
            <Link
              href="/contact"
              prefetch={true}
              onClick={() => {
                setMobileOpen(false);
                setNavTarget({ from: pathname, to: '/contact' });
              }}
              className="btn-primary-cta flex min-h-[48px] items-center justify-center rounded-xl px-5 py-3 text-sm font-extrabold tracking-wide"
            >
              {t.nav.contactMe}
            </Link>
            <a
              href={buildWhatsAppUrl(t.contact.whatsappPrefill)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileOpen(false)}
              className="btn-secondary-outline flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold"
            >
              <MessageCircle className="h-4 w-4 text-[#E5092F]" />
              <span>{t.nav.whatsappUs}</span>
            </a>
            <a
              href={SITE_CONFIG.phoneHref}
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] px-4 py-3 text-sm font-bold text-[#151515] hover:text-[#7137D8] sm:col-span-2"
            >
              <Phone className="h-4 w-4 text-[#7137D8]" />
              <span>{t.nav.callUs}</span>
            </a>
          </div>
          </motion.div>
        )}
      </AnimatePresence>

    </header>
  );
}
