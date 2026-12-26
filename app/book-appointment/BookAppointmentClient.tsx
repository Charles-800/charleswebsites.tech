'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import {
  Calendar as CalendarIcon,
  Clock,
  Video,
  MapPin,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  MessageCircle,
  Sparkles,
  User,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Globe,
  Palette,
  Bot,
  Terminal,
  Smartphone,
  TrendingUp,
  ShoppingCart,
  Briefcase,
  SearchCheck,
} from 'lucide-react';
import { useLanguage } from '@/lib/i18n/LanguageContext';

interface ServiceOption {
  id: string;
  name: string;
  nameSw: string;
  description: string;
  descriptionSw: string;
  durationMinutes: number;
  defaultMeetingType: 'online' | 'physical' | 'both';
}

interface MonthDateEntry {
  date: string;
  available: boolean;
  availableSlotCount: number;
  reason?: string;
  overrideLabel?: string;
}

interface MonthAvailability {
  month: string;
  timezone: string;
  workingDays: number[];
  onlineBookingEnabled?: boolean;
  onlineBookingDisabledMessage?: string;
  dates: MonthDateEntry[];
}

interface TimeSlotOption {
  startTime: string;
  endTime: string;
  available: boolean;
  reason?: string;
}

interface ConfirmedBookingSummary {
  id: string;
  referenceNumber: string;
  serviceId: string;
  serviceName?: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  meetingType: 'online' | 'physical';
  meetingLocation?: string;
  status: string;
}

interface BookAppointmentClientProps {
  initialServices: ServiceOption[];
  physicalLocation: string;
  whatsappNumber: string;
  initialMonthAvailability: MonthAvailability;
  todayNairobi: string;
}

const WEEKDAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function getServiceIcon(id: string) {
  switch (id) {
    case 'website-dev':
      return <Globe className="h-5 w-5" />;
    case 'graphic-design':
      return <Palette className="h-5 w-5" />;
    case 'ai-automation':
      return <Bot className="h-5 w-5" />;
    case 'custom-software':
      return <Terminal className="h-5 w-5" />;
    case 'mobile-apps':
      return <Smartphone className="h-5 w-5" />;
    case 'digital-marketing':
      return <TrendingUp className="h-5 w-5" />;
    case 'ecommerce':
      return <ShoppingCart className="h-5 w-5" />;
    default:
      return <Briefcase className="h-5 w-5" />;
  }
}

function getMeetingTypeBadge(type: ServiceOption['defaultMeetingType'], locale: string) {
  if (type === 'online') return locale === 'sw' ? 'Mtandaoni Tu' : 'Online Consultation';
  if (type === 'physical') return locale === 'sw' ? 'Ana kwa Ana' : 'Physical Meeting';
  return locale === 'sw' ? 'Mtandaoni / Ana kwa Ana' : 'Online or In-Person';
}

function shiftMonth(yearMonth: string, delta: number): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  const ny = d.getUTCFullYear();
  const nm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${ny}-${nm}`;
}

export default function BookAppointmentClient({
  initialServices,
  physicalLocation,
  whatsappNumber,
  initialMonthAvailability,
  todayNairobi,
}: BookAppointmentClientProps) {
  const { locale } = useLanguage();
  const [step, setStep] = useState<number>(1);
  const [services] = useState<ServiceOption[]>(initialServices);
  const [selectedService, setSelectedService] = useState<ServiceOption | null>(
    initialServices[0] || null
  );
  const [meetingType, setMeetingType] = useState<'online' | 'physical'>('online');

  const [displayMonth, setDisplayMonth] = useState<string>(initialMonthAvailability.month);
  const [monthData, setMonthData] = useState<MonthAvailability>(initialMonthAvailability);
  const [loadingCalendar, setLoadingCalendar] = useState<boolean>(false);

  const [selectedDate, setSelectedDate] = useState<string>('');
  const [availableSlots, setAvailableSlots] = useState<TimeSlotOption[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);

  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    company: '',
    budgetRange: '',
    projectDescription: '',
    additionalNotes: '',
    consent: false,
    companyWebsite: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmedAppointment, setConfirmedAppointment] =
    useState<ConfirmedBookingSummary | null>(null);

  const loadMonthAvailability = async (yearMonth: string, serviceId?: string) => {
    setLoadingCalendar(true);
    try {
      const res = await fetch(
        `/api/appointments/availability?month=${encodeURIComponent(
          yearMonth
        )}&serviceId=${encodeURIComponent(serviceId || '')}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (data.ok && Array.isArray(data.dates)) {
        const nextDates = data.dates as MonthDateEntry[];
        setMonthData({
          month: data.month,
          timezone: data.timezone || 'Africa/Nairobi',
          workingDays: data.workingDays || [],
          onlineBookingEnabled: data.onlineBookingEnabled !== false,
          onlineBookingDisabledMessage: data.onlineBookingDisabledMessage,
          dates: nextDates,
        });
        if (selectedDate) {
          const match = nextDates.find((d) => d.date === selectedDate);
          if (match && !match.available) {
            setSelectedDate('');
            setSelectedSlot('');
          }
        }
      }
    } catch {
      // keep previous month data safely
    } finally {
      setLoadingCalendar(false);
    }
  };

  const loadSlots = async (date: string, service: ServiceOption | null) => {
    if (!date || !service) return;
    setLoadingSlots(true);
    setError('');
    try {
      const res = await fetch(
        `/api/appointments/availability?date=${encodeURIComponent(
          date
        )}&serviceId=${encodeURIComponent(service.id)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      const nextSlots = (data.slots || []) as TimeSlotOption[];
      setAvailableSlots(nextSlots);
      if (data.onlineBookingEnabled === false) {
        setMonthData((prev) => ({
          ...prev,
          onlineBookingEnabled: false,
          onlineBookingDisabledMessage: data.reason || prev.onlineBookingDisabledMessage,
        }));
      }
      if (selectedSlot && !nextSlots.some((s) => s.startTime === selectedSlot && s.available)) {
        setSelectedSlot('');
      }
    } catch {
      setAvailableSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  };

  const handleSelectService = (srv: ServiceOption) => {
    setSelectedService(srv);
    if (srv.defaultMeetingType === 'online') setMeetingType('online');
    else if (srv.defaultMeetingType === 'physical') setMeetingType('physical');
    setSelectedSlot('');
    if (step >= 3) {
      void loadMonthAvailability(displayMonth, srv.id);
    }
  };

  const handleMonthChange = (delta: number) => {
    const nextMonth = shiftMonth(displayMonth, delta);
    const minMonth = todayNairobi.slice(0, 7);
    if (nextMonth < minMonth) return;
    setDisplayMonth(nextMonth);
    void loadMonthAvailability(nextMonth, selectedService?.id);
  };

  const calendarCells = useMemo(() => {
    const [y, m] = displayMonth.split('-').map(Number);
    const firstWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const blanks = Array.from({ length: firstWeekday }, (_, i) => ({
      key: `blank-${i}`,
      entry: null as MonthDateEntry | null,
    }));
    const days = monthData.dates.map((entry) => ({
      key: entry.date,
      entry,
    }));
    return [...blanks, ...days];
  }, [displayMonth, monthData.dates]);

  const monthLabel = useMemo(() => {
    const [y, m] = displayMonth.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }, [displayMonth]);

  const handleNext = async () => {
    setError('');
    if (step === 1 && !selectedService) {
      setError(locale === 'sw' ? 'Tafadhali chagua huduma.' : 'Please select a service.');
      return;
    }
    if (step === 2) {
      await loadMonthAvailability(displayMonth, selectedService?.id);
    }
    if (step === 3) {
      if (!selectedDate) {
        setError(
          locale === 'sw'
            ? 'Tafadhali chagua tarehe inayopatikana.'
            : 'Please select an available appointment date.'
        );
        return;
      }
      await loadSlots(selectedDate, selectedService);
    }
    if (step === 4 && !selectedSlot) {
      setError(
        locale === 'sw'
          ? 'Tafadhali chagua muda wa mkutano.'
          : 'Please select an appointment time slot.'
      );
      return;
    }
    if (step === 5) {
      if (
        formData.fullName.trim().length < 2 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim()) ||
        formData.phone.replace(/\D/g, '').length < 9
      ) {
        setError(
          locale === 'sw'
            ? 'Tafadhali jaza jina kamili, barua pepe sahihi, na nambari ya simu.'
            : 'Please provide a valid full name, email address, and phone number.'
        );
        return;
      }
      if (!formData.projectDescription.trim()) {
        setError(
          locale === 'sw'
            ? 'Tafadhali andika maelezo mafupi ya mradi wako.'
            : 'Please enter a brief project description.'
        );
        return;
      }
      if (!formData.consent) {
        setError(
          locale === 'sw'
            ? 'Tafadhali kubali sera ya faragha ili kuendelea.'
            : 'Please accept the privacy notice and consent checkbox to proceed.'
        );
        return;
      }

      setSubmitting(true);
      try {
        const res = await fetch('/api/appointments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: formData.fullName,
            email: formData.email,
            phone: formData.phone,
            company: formData.company,
            serviceId: selectedService?.id,
            appointmentDate: selectedDate,
            startTime: selectedSlot,
            meetingType,
            budgetRange: formData.budgetRange || undefined,
            projectDescription: formData.projectDescription,
            additionalNotes: formData.additionalNotes || undefined,
            consent: formData.consent,
            companyWebsite: formData.companyWebsite,
          }),
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          setConfirmedAppointment(data.appointment);
          setStep(6);
        } else {
          setError(data.error || 'Unable to submit booking. Please check your time slot.');
          if (res.status === 409) {
            await loadSlots(selectedDate, selectedService);
          }
        }
      } catch {
        setError('Network error while submitting your booking. Please try again.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setStep((prev) => prev + 1);
  };

  const handleBack = () => {
    setError('');
    if (step > 1) setStep((prev) => prev - 1);
  };

  const cleanWaDigits = whatsappNumber.replace(/\D/g, '') || '254184648538';
  const whatsappMessage = confirmedAppointment
    ? `Hello Charles Websites, I have booked a consultation. Reference: ${confirmedAppointment.referenceNumber}, Service: ${selectedService?.name}, Date: ${confirmedAppointment.appointmentDate} at ${confirmedAppointment.startTime} EAT.`
    : 'Hello Charles Websites, I would like to inquire about booking a consultation.';
  const whatsappHref = `https://wa.me/${cleanWaDigits}?text=${encodeURIComponent(whatsappMessage)}`;

  return (
    <div className="relative min-h-screen bg-[#0A0A0E] text-white pt-16 pb-20 sm:pt-20">
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute top-0 left-1/4 h-[460px] w-[460px] rounded-full bg-[#7137D8]/15 blur-[120px]" />
        <div className="absolute top-1/3 right-1/4 h-[460px] w-[460px] rounded-full bg-[#E5092F]/10 blur-[120px]" />
      </div>

      <div className="relative z-10 mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="text-center space-y-3 mb-10">
          <p className="inline-flex items-center gap-2 rounded-lg bg-[#7137D8]/20 border border-[#7137D8]/40 px-3.5 py-1.5 text-xs font-bold tracking-widest text-[#C4A5FF]">
            <Sparkles className="h-3.5 w-3.5" />
            {locale === 'sw' ? 'USHAURI WA BURE WA KIDIJITALI' : 'FREE DIGITAL CONSULTATION'}
          </p>
          <h1 className="font-[family-name:var(--font-jakarta)] text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
            {locale === 'sw' ? 'WEKA USHAURI WA BURE' : 'BOOK A FREE CONSULTATION'}
          </h1>
          <p className="mx-auto max-w-2xl text-sm sm:text-base text-zinc-300 leading-relaxed">
            {locale === 'sw'
              ? 'Tujadili mradi wako wa kidijitali. Panga ushauri na Charles Websites ili ugundue jinsi tunavyoweza kubadilisha biashara yako kupitia teknolojia.'
              : "Let's discuss your next digital project. Schedule a consultation with Charles Websites and discover how we can help transform your business through technology."}
          </p>
          <div className="pt-1">
            <Link
              href="/appointment-status"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300 hover:text-[#C4A5FF] underline underline-offset-4"
            >
              <SearchCheck className="h-3.5 w-3.5" />
              <span>
                {locale === 'sw'
                  ? 'Tayari umeweka miadi? Angalia hali hapa'
                  : 'Already booked? Check your appointment status'}
              </span>
            </Link>
          </div>
        </div>

        <div className="rounded-3xl border border-white/15 bg-black/65 p-5 sm:p-10 backdrop-blur-xl shadow-2xl">
          {monthData.onlineBookingEnabled === false && step < 6 && (
            <div className="mb-8 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/20 text-amber-300">
                <AlertCircle className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-extrabold text-white">
                  {locale === 'sw'
                    ? 'Miadi ya Mtandaoni Imesitishwa kwa Muda'
                    : 'Online Booking Is Temporarily Paused'}
                </h2>
                <p className="text-xs sm:text-sm text-amber-100/85 max-w-lg mx-auto">
                  {monthData.onlineBookingDisabledMessage ||
                    'Online consultations are temporarily paused. Please contact us on WhatsApp or check back soon.'}
                </p>
              </div>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-500 transition-colors"
              >
                <MessageCircle className="h-4 w-4" />
                <span>{locale === 'sw' ? 'Wasiliana Nasi WhatsApp' : 'Contact Us on WhatsApp'}</span>
              </a>
            </div>
          )}

          {step < 6 && monthData.onlineBookingEnabled !== false && (
            <div className="mb-8 border-b border-white/10 pb-6">
              <div className="flex items-center justify-between text-xs font-bold text-zinc-400 mb-2.5">
                <span className="font-mono tabular-nums">
                  {locale === 'sw' ? 'Hatua' : 'Step'} {step} / 5
                </span>
                <span className="text-[#C4A5FF]">
                  {step === 1 && (locale === 'sw' ? '1. Chagua Huduma' : '1. Select Service')}
                  {step === 2 && (locale === 'sw' ? '2. Aina ya Mkutano' : '2. Meeting Type')}
                  {step === 3 && (locale === 'sw' ? '3. Chagua Tarehe' : '3. Select Date')}
                  {step === 4 && (locale === 'sw' ? '4. Chagua Muda' : '4. Select Time')}
                  {step === 5 && (locale === 'sw' ? '5. Taarifa za Mteja' : '5. Client Details')}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((s) => (
                  <div
                    key={s}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      s <= step ? 'bg-gradient-to-r from-[#E5092F] to-[#7137D8]' : 'bg-white/10'
                    }`}
                  />
                ))}
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-6 flex items-center gap-3 rounded-xl border border-[#E5092F]/40 bg-[#E5092F]/15 p-4 text-xs font-semibold text-[#FF6B81]"
            >
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <AnimatePresence mode="wait">
            {monthData.onlineBookingEnabled !== false && step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="space-y-6"
              >
                <h2 className="text-xl font-extrabold font-[family-name:var(--font-jakarta)]">
                  {locale === 'sw'
                    ? 'Chagua Huduma Unayotaka Kujadili'
                    : 'Select the Service You Wish to Discuss'}
                </h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {services.map((srv) => {
                    const isSelected = selectedService?.id === srv.id;
                    return (
                      <button
                        type="button"
                        key={srv.id}
                        onClick={() => handleSelectService(srv)}
                        className={`group text-left cursor-pointer rounded-2xl border p-5 transition-all duration-200 ${
                          isSelected
                            ? 'border-[#7137D8] bg-[#7137D8]/20 shadow-lg shadow-[#7137D8]/20 ring-2 ring-[#7137D8]'
                            : 'border-white/10 bg-white/5 hover:border-white/30 hover:bg-white/10'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-[#C4A5FF]">
                            {getServiceIcon(srv.id)}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] font-semibold">
                            <span className="rounded-md bg-white/10 px-2 py-1 text-zinc-200 font-mono tabular-nums">
                              {srv.durationMinutes} min
                            </span>
                            <span className="rounded-md bg-[#7137D8]/25 px-2 py-1 text-[#C4A5FF]">
                              {getMeetingTypeBadge(srv.defaultMeetingType, locale)}
                            </span>
                          </div>
                        </div>
                        <h3 className="mt-4 font-[family-name:var(--font-jakarta)] text-base font-bold text-white group-hover:text-[#C4A5FF] transition-colors">
                          {locale === 'sw' ? srv.nameSw : srv.name}
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                          {locale === 'sw' ? srv.descriptionSw : srv.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {monthData.onlineBookingEnabled !== false && step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="space-y-6"
              >
                <h2 className="text-xl font-extrabold font-[family-name:var(--font-jakarta)]">
                  {locale === 'sw' ? 'Chagua Aina ya Mkutano' : 'Select Meeting Type'}
                </h2>
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setMeetingType('online')}
                    className={`text-left cursor-pointer rounded-2xl border p-6 transition-all ${
                      meetingType === 'online'
                        ? 'border-[#7137D8] bg-[#7137D8]/20 shadow-lg ring-2 ring-[#7137D8]'
                        : 'border-white/10 bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-[#C4A5FF] mb-4">
                      <Video className="h-6 w-6" />
                    </div>
                    <h3 className="text-lg font-bold">
                      {locale === 'sw' ? 'Ushauri wa Mtandaoni' : 'Online Consultation'}
                    </h3>
                    <p className="mt-2 text-xs text-zinc-300 leading-relaxed">
                      Google Meet video consultation. A meeting link is automatically attached when supported and emailed to you upon administrator approval.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMeetingType('physical')}
                    className={`text-left cursor-pointer rounded-2xl border p-6 transition-all ${
                      meetingType === 'physical'
                        ? 'border-[#7137D8] bg-[#7137D8]/20 shadow-lg ring-2 ring-[#7137D8]'
                        : 'border-white/10 bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-[#E5092F] mb-4">
                      <MapPin className="h-6 w-6" />
                    </div>
                    <h3 className="text-lg font-bold">
                      {locale === 'sw' ? 'Mkutano wa Ana kwa Ana' : 'Physical Meeting'}
                    </h3>
                    <p className="mt-2 text-xs text-zinc-300 leading-relaxed">
                      In-person consultation at: <strong className="text-white">{physicalLocation}</strong>.
                    </p>
                  </button>
                </div>
              </motion.div>
            )}

            {monthData.onlineBookingEnabled !== false && step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="space-y-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-extrabold font-[family-name:var(--font-jakarta)]">
                      {locale === 'sw' ? 'Chagua Tarehe ya Mkutano' : 'Select Consultation Date'}
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1">
                      Timezone: <span className="text-white font-semibold">Africa/Nairobi (EAT)</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={displayMonth <= todayNairobi.slice(0, 7) || loadingCalendar}
                      onClick={() => handleMonthChange(-1)}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 disabled:opacity-35 cursor-pointer"
                      aria-label="Previous month"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="min-w-[140px] text-center text-sm font-bold text-white">
                      {monthLabel}
                    </span>
                    <button
                      type="button"
                      disabled={loadingCalendar}
                      onClick={() => handleMonthChange(1)}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 disabled:opacity-35 cursor-pointer"
                      aria-label="Next month"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/15 bg-white/5 p-4 sm:p-6">
                  <div className="grid grid-cols-7 gap-2 mb-3 text-center text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    {WEEKDAY_HEADERS.map((d) => (
                      <div key={d}>{d}</div>
                    ))}
                  </div>

                  {loadingCalendar ? (
                    <div className="py-12 text-center text-xs text-zinc-400">
                      Checking Nairobi schedule availability...
                    </div>
                  ) : (
                    <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                      {calendarCells.map((cell) => {
                        if (!cell.entry) {
                          return <div key={cell.key} className="h-12 sm:h-14" />;
                        }
                        const entry = cell.entry;
                        const dayNum = Number(entry.date.split('-')[2]);
                        const isSelected = selectedDate === entry.date;
                        const isToday = entry.date === todayNairobi;

                        return (
                          <button
                            key={entry.date}
                            type="button"
                            disabled={!entry.available}
                            title={entry.reason || `${entry.availableSlotCount} slots open`}
                            onClick={() => {
                              setSelectedDate(entry.date);
                              setSelectedSlot('');
                            }}
                            className={`relative flex h-12 sm:h-14 flex-col items-center justify-center rounded-xl border text-xs font-bold transition-all ${
                              !entry.available
                                ? 'cursor-not-allowed border-white/5 bg-white/[0.02] text-zinc-600 line-through'
                                : isSelected
                                ? 'cursor-pointer border-[#7137D8] bg-[#7137D8] text-white shadow-lg ring-2 ring-[#7137D8]'
                                : 'cursor-pointer border-white/15 bg-black/40 text-white hover:border-[#7137D8] hover:bg-[#7137D8]/20'
                            }`}
                          >
                            <span className="font-mono tabular-nums">{dayNum}</span>
                            {entry.available && (
                              <span
                                className={`text-[9px] font-medium ${
                                  isSelected ? 'text-white/90' : 'text-emerald-400'
                                }`}
                              >
                                {entry.availableSlotCount} open
                              </span>
                            )}
                            {isToday && (
                              <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[#E5092F]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-[11px] text-zinc-400">
                    <div className="flex flex-wrap items-center gap-4">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" /> Available
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-sm bg-zinc-700" /> Unavailable / Blocked
                      </span>
                    </div>
                    {selectedDate && (
                      <span className="font-semibold text-[#C4A5FF]">
                        Selected:{' '}
                        {new Date(`${selectedDate}T12:00:00+03:00`).toLocaleDateString('en-US', {
                          weekday: 'long',
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                          timeZone: 'Africa/Nairobi',
                        })}
                      </span>
                    )}
                  </div>
                </div>
              </motion.div>
            )}

            {monthData.onlineBookingEnabled !== false && step === 4 && (
              <motion.div
                key="step4"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="space-y-6"
              >
                <div>
                  <h2 className="text-xl font-extrabold font-[family-name:var(--font-jakarta)]">
                    {locale === 'sw' ? 'Chagua Muda wa Mkutano' : 'Select Available Time Slot'}
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Showing <span className="text-white font-semibold">{selectedDate}</span> ·{' '}
                    <span className="font-mono tabular-nums">{selectedService?.durationMinutes} mins</span>{' '}
                    consultation (Africa/Nairobi EAT)
                  </p>
                </div>

                {loadingSlots ? (
                  <div className="py-12 text-center text-zinc-400 text-sm">
                    Checking real-time slot availability...
                  </div>
                ) : availableSlots.filter((s) => s.available).length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-8 text-center text-zinc-400 text-sm space-y-2">
                    <p>No open time slots remain for {selectedDate}.</p>
                    <p className="text-xs text-zinc-500">
                      Please go back and pick another available date.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {availableSlots
                      .filter((s) => s.available)
                      .map((slot) => {
                        const isSelected = selectedSlot === slot.startTime;
                        return (
                          <button
                            key={slot.startTime}
                            type="button"
                            onClick={() => setSelectedSlot(slot.startTime)}
                            className={`rounded-xl border px-3 py-3.5 text-xs font-bold font-mono tabular-nums transition-all cursor-pointer ${
                              isSelected
                                ? 'border-[#7137D8] bg-[#7137D8] text-white shadow-lg ring-2 ring-[#7137D8]'
                                : 'border-white/15 bg-white/5 text-white hover:border-[#7137D8] hover:bg-white/10'
                            }`}
                          >
                            {slot.startTime} – {slot.endTime}
                          </button>
                        );
                      })}
                  </div>
                )}
              </motion.div>
            )}

            {monthData.onlineBookingEnabled !== false && step === 5 && (
              <motion.div
                key="step5"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="space-y-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-xs">
                  <div>
                    <span className="text-zinc-400">Selected Service: </span>
                    <span className="font-bold text-white">{selectedService?.name}</span>
                  </div>
                  <div>
                    <span className="text-zinc-400">Schedule: </span>
                    <span className="font-mono font-bold text-[#C4A5FF]">
                      {selectedDate} · {selectedSlot} EAT ({meetingType.toUpperCase()})
                    </span>
                  </div>
                </div>

                <h2 className="text-xl font-extrabold font-[family-name:var(--font-jakarta)]">
                  {locale === 'sw' ? 'Taarifa zako za Mawasiliano' : 'Your Contact & Project Details'}
                </h2>

                {/* Honeypot */}
                <div className="sr-only" aria-hidden="true">
                  <input
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={formData.companyWebsite}
                    onChange={(e) => setFormData({ ...formData, companyWebsite: e.target.value })}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Grace Wanjiku"
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                      className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-sm text-white focus:border-[#7137D8] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="you@company.co.ke"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-sm text-white focus:border-[#7137D8] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                      Phone Number *
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="07XX XXX XXX or +254..."
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-sm text-white focus:border-[#7137D8] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                      Company or Organization (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="Your Business Ltd"
                      value={formData.company}
                      onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                      className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-sm text-white focus:border-[#7137D8] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                    Project Budget Range (Optional)
                  </label>
                  <select
                    value={formData.budgetRange}
                    onChange={(e) => setFormData({ ...formData, budgetRange: e.target.value })}
                    className="w-full rounded-xl border border-white/20 bg-black px-4 py-3 text-sm text-white focus:border-[#7137D8] focus:outline-none"
                  >
                    <option value="">Select budget range (optional)</option>
                    <option value="KES 39,890 (Starter Package)">KES 39,890 (Starter Package)</option>
                    <option value="KES 52,660 (Business Package)">KES 52,660 (Business Package)</option>
                    <option value="KES 60,000 – KES 120,000">KES 60,000 – KES 120,000</option>
                    <option value="KES 120,000+">KES 120,000+</option>
                    <option value="Custom Quote">Custom Quote</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                    Project Description *
                  </label>
                  <textarea
                    rows={3}
                    required
                    placeholder="Tell us about your business, goals, and key requirements..."
                    value={formData.projectDescription}
                    onChange={(e) =>
                      setFormData({ ...formData, projectDescription: e.target.value })
                    }
                    className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-sm text-white focus:border-[#7137D8] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                    Additional Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Any preferred agenda items, existing website URL, or preparation notes..."
                    value={formData.additionalNotes}
                    onChange={(e) =>
                      setFormData({ ...formData, additionalNotes: e.target.value })
                    }
                    className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3 text-sm text-white focus:border-[#7137D8] focus:outline-none"
                  />
                </div>

                <div className="flex items-start gap-3 pt-1">
                  <input
                    type="checkbox"
                    id="consent-box"
                    checked={formData.consent}
                    onChange={(e) => setFormData({ ...formData, consent: e.target.checked })}
                    className="mt-1 h-4 w-4 rounded border-white/20 bg-black text-[#7137D8] focus:ring-[#7137D8]"
                  />
                  <label htmlFor="consent-box" className="text-xs text-zinc-400 leading-relaxed">
                    I agree to the{' '}
                    <Link href="/privacy-policy" className="text-[#C4A5FF] underline">
                      Privacy Notice
                    </Link>{' '}
                    and consent to Charles Websites processing my contact and consultation details to schedule this appointment.
                  </label>
                </div>
              </motion.div>
            )}

            {step === 6 && confirmedAppointment && (
              <motion.div
                key="step6"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className="space-y-6 text-center py-4"
              >
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400">
                  <CheckCircle2 className="h-8 w-8" />
                </div>

                <h2 className="text-2xl font-extrabold font-[family-name:var(--font-jakarta)]">
                  Consultation Request Received
                </h2>

                <p className="text-sm text-zinc-200 max-w-lg mx-auto leading-relaxed">
                  Thank you for choosing Charles Websites. Your consultation request has been received. You will receive an email confirmation once your appointment is approved.
                </p>

                <div className="max-w-md mx-auto rounded-2xl border border-white/15 bg-white/5 p-6 text-left space-y-3">
                  <div className="flex justify-between gap-2 border-b border-white/10 pb-2.5">
                    <span className="text-xs text-zinc-400">Appointment Reference</span>
                    <span className="text-xs font-mono font-bold text-[#C4A5FF]">
                      {confirmedAppointment.referenceNumber}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-white/10 pb-2.5">
                    <span className="text-xs text-zinc-400">Client Name</span>
                    <span className="text-xs font-bold text-white">{formData.fullName}</span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-white/10 pb-2.5">
                    <span className="text-xs text-zinc-400">Service</span>
                    <span className="text-xs font-bold text-white text-right">
                      {confirmedAppointment.serviceName || selectedService?.name}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-white/10 pb-2.5">
                    <span className="text-xs text-zinc-400">Appointment Date</span>
                    <span className="text-xs font-mono font-bold text-white">
                      {confirmedAppointment.appointmentDate}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-white/10 pb-2.5">
                    <span className="text-xs text-zinc-400">Appointment Time</span>
                    <span className="text-xs font-mono font-bold text-white">
                      {confirmedAppointment.startTime} – {confirmedAppointment.endTime} EAT
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-white/10 pb-2.5">
                    <span className="text-xs text-zinc-400">Meeting Type</span>
                    <span className="text-xs font-bold text-white uppercase">
                      {confirmedAppointment.meetingType}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-xs text-zinc-400">Booking Status</span>
                    <span className="rounded-md bg-amber-500/20 border border-amber-500/40 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                      {confirmedAppointment.status}
                    </span>
                  </div>
                </div>

                <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-xs font-extrabold text-white hover:bg-emerald-500 transition-colors shadow-lg"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Contact Us on WhatsApp</span>
                  </a>

                  <Link
                    href={`/appointment-status?ref=${encodeURIComponent(
                      confirmedAppointment.referenceNumber
                    )}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#7137D8] px-5 py-3 text-xs font-bold text-white hover:bg-[#5E28C2] transition-colors"
                  >
                    <SearchCheck className="h-4 w-4" />
                    <span>Check Appointment Status</span>
                  </Link>

                  <Link
                    href="/"
                    className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-xs font-bold text-white hover:bg-white/20 transition-colors"
                  >
                    <span>Return Home</span>
                  </Link>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {step < 6 && monthData.onlineBookingEnabled !== false && (
            <div className="mt-8 flex items-center justify-between border-t border-white/10 pt-6">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-5 py-2.5 text-xs font-bold text-white hover:bg-white/15 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>{locale === 'sw' ? 'Nyuma' : 'Back'}</span>
                </button>
              ) : (
                <div className="flex items-center gap-2 text-xs text-zinc-400">
                  <ShieldCheck className="h-4 w-4 text-[#7137D8]" />
                  <span>Africa/Nairobi (EAT)</span>
                </div>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={handleNext}
                className="btn-primary-cta inline-flex items-center gap-2 rounded-xl px-6 py-3 text-xs font-extrabold tracking-wider text-white disabled:opacity-50 cursor-pointer"
              >
                <span>
                  {submitting
                    ? locale === 'sw'
                      ? 'Inatuma...'
                      : 'Submitting...'
                    : step === 5
                    ? locale === 'sw'
                      ? 'Weka Miadi Sasa'
                      : 'Confirm Booking Request'
                    : locale === 'sw'
                    ? 'Endelea'
                    : 'Continue'}
                </span>
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
