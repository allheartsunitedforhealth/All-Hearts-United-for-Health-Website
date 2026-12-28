import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Edit3,
  Globe2,
  Image as ImageIcon,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { FunFact, GeographicReachSummary, SiteMediaItem } from '../types';
import { SEED_SITE_MEDIA } from '../data/seedCatalog';
import { uploadFounderMediaFile } from '../services/cardioStore';
import { FOUNDER_NAME, SOCIAL_LINKS } from '../utils/cardioDomain';
import { BrandLogo } from './BrandLogo';

interface HeroSectionProps {
  dailyFact: FunFact | null;
  todayDate?: string;
  userTimeZone?: string;
  memberCount: number;
  totalHoursLogged: number;
  reachSummary: GeographicReachSummary;
  siteMedia: SiteMediaItem[];
  isAdmin: boolean;
  onSaveSiteMedia: (media: Omit<SiteMediaItem, 'updatedAt'>) => Promise<void>;
  onResetSiteMedia: (mediaId: string) => Promise<void>;
  onJoinToday: () => void;
  sectionNumber?: string;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  dailyFact,
  todayDate,
  userTimeZone = 'UTC',
  memberCount,
  totalHoursLogged,
  reachSummary,
  siteMedia,
  isAdmin,
  onSaveSiteMedia,
  onResetSiteMedia,
  onJoinToday,
  sectionNumber = '01',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [isVideoPaused, setIsVideoPaused] = useState(false);
  const heroVideoRef = useRef<HTMLVideoElement | null>(null);
  const [editingPhoto, setEditingPhoto] = useState(false);
  const [draftUrl, setDraftUrl] = useState('');
  const [draftAlt, setDraftAlt] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const defaultHero = SEED_SITE_MEDIA.find((m) => m.id === 'hero_photo')!;
  const currentHero = siteMedia.find((m) => m.id === 'hero_photo') || defaultHero;
  const isVideoHero =
    /\.(mp4|webm|mov)(\?.*)?$/i.test(currentHero.imageUrl) ||
    currentHero.imageUrl.startsWith('data:video/');

  const toggleHeroVideo = () => {
    const video = heroVideoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play();
      setIsVideoPaused(false);
    } else {
      video.pause();
      setIsVideoPaused(true);
    }
  };

  const openPhotoEditor = () => {
    setDraftUrl(currentHero.imageUrl);
    setDraftAlt(currentHero.altText);
    setPhotoError(null);
    setEditingPhoto(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setPhotoError(null);
    try {
      const url = await uploadFounderMediaFile(file, 'hero_photo');
      setDraftUrl(url);
      setImgFailed(false);
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Unable to upload replacement photo.'
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSavePhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftUrl.trim()) {
      setPhotoError('Please upload a photo or provide an image URL.');
      return;
    }
    setPhotoError(null);
    await onSaveSiteMedia({
      id: 'hero_photo',
      label: defaultHero.label,
      imageUrl: draftUrl.trim(),
      altText: draftAlt.trim() || defaultHero.altText,
    });
    setImgFailed(false);
    setEditingPhoto(false);
  };

  const handleResetPhoto = async () => {
    await onResetSiteMedia('hero_photo');
    setImgFailed(false);
    setEditingPhoto(false);
  };

  return (
    <section
      id="top"
      className="scroll-mt-20 pt-4 pb-10 sm:pt-6 sm:pb-14 border-b border-[#EBD8CE] bg-[#FFF9F6]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Fun Fact of the Day */}
        {dailyFact && (
          <div
            data-testid="daily-fun-fact"
            className="mb-6 sm:mb-8 border border-[#EBD8CE] bg-[#FDF8F5] px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-5 rounded-xl"
          >
            <div className="space-y-1 max-w-4xl">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5E514C]">
                <span className="font-semibold text-[#801824]">
                  Daily Heart Fact
                </span>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                <span>
                  {dailyFact.category} <span aria-hidden="true">·</span>{' '}
                  <span className="tabular-nums" data-testid="daily-fun-fact-date">
                    {todayDate || dailyFact.activeDate}
                  </span>{' '}
                  <span className="hidden sm:inline" aria-hidden="true">·</span>{' '}
                  <span className="hidden sm:inline" data-testid="daily-fun-fact-timezone">
                    Refreshes daily ({userTimeZone})
                  </span>
                </span>
              </div>
              <p className="font-serif text-sm sm:text-lg text-[#1D1716] leading-snug">
                {dailyFact.fact}
              </p>
              <p className="text-[11px] sm:text-xs text-[#5E514C]">
                Source: {dailyFact.sourceCitation}
                {dailyFact.suggestedByName &&
                  !dailyFact.sourceCitation
                    .toLowerCase()
                    .includes(dailyFact.suggestedByName.toLowerCase()) &&
                  !/suggested by/i.test(dailyFact.sourceCitation) && (
                    <>
                      {' '}
                      <span aria-hidden="true">·</span>{' '}
                      <span className="font-semibold text-[#801824]">
                        Suggested by {dailyFact.suggestedByName}
                      </span>
                    </>
                  )}
              </p>
            </div>
            <a
              href="#suggestions"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#801824] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              <span>Suggest a research fact</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        )}

        {/* Balanced 2-Column Editorial Hero */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between space-y-5">
            <div className="space-y-3.5">
              <div className="flex items-center gap-3">
                <BrandLogo className="w-11 h-11" />
                <div className="text-xs text-[#5E514C]">
                  <p className="font-mono text-xs font-medium uppercase tracking-widest text-[#801824] tabular-nums">
                    {sectionNumber}. AHU Health
                  </p>
                  <p className="mt-0.5">
                    Student-led cardiovascular nonprofit · Founded by <span className="font-semibold text-[#1D1716]">{FOUNDER_NAME}</span>
                  </p>
                </div>
              </div>

              <h1
                className="font-serif text-3xl sm:text-5xl lg:text-[3.05rem] font-semibold text-[#1D1716] leading-[1.1] sm:leading-[1.08] tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                Welcome to All Hearts United for Health
              </h1>
              <p className="font-serif italic text-lg sm:text-xl font-medium text-[#801824] leading-snug">
                From our hearts to yours — spreading warmth, care, and heart health together.
              </p>
              <p className="text-sm sm:text-base text-[#5E514C] leading-relaxed max-w-2xl">
                We connect volunteers, high school chapters, and local clinics to share CPR training, blood pressure literacy, and cardiovascular research—free to join for everyone.
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 sm:gap-4 pt-1">
                <a
                  href="#volunteer"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 sm:py-2.5 min-h-[44px] bg-[#801824] text-white text-sm font-semibold rounded-lg hover:bg-[#63111B] transition-colors whitespace-nowrap"
                >
                  <span>Become a Volunteer</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <a
                  href="#member-portal"
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 sm:py-2.5 min-h-[44px] bg-white border border-[#EBD8CE] text-[#1D1716] text-sm font-semibold rounded-lg hover:bg-[#FDF2EC] transition-colors whitespace-nowrap"
                >
                  <BookOpen className="w-4 h-4 text-[#801824]" aria-hidden="true" />
                  <span>Log Service Hours</span>
                </a>
              </div>
            </div>

            {/* Member Count, Zero-Baseline Hours, & Geographic Reach */}
            <div className="pt-5 border-t border-[#EBD8CE] space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-6 items-start">
                <div data-testid="member-count-block">
                  <p className="text-xs font-medium text-[#5E514C] mb-1">
                    Community members
                  </p>
                  <p className="font-serif text-3xl sm:text-4xl font-semibold text-[#1D1716] tabular-nums tracking-tight">
                    {memberCount.toLocaleString()}
                  </p>
                  <button
                    type="button"
                    onClick={onJoinToday}
                    className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-[#801824] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#801824] rounded"
                  >
                    <span>Join our community</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div data-testid="hours-logged-block">
                  <p className="text-xs font-medium text-[#5E514C] mb-1">
                    Service hours logged
                  </p>
                  <p className="font-serif text-3xl sm:text-4xl font-semibold text-[#1D1716] tabular-nums tracking-tight">
                    {totalHoursLogged.toLocaleString()}
                    <span className="font-sans text-base font-normal text-[#5E514C] ml-1.5">hrs</span>
                  </p>
                  {totalHoursLogged === 0 ? (
                    <a
                      href="#volunteer"
                      className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-[#801824] hover:underline underline-offset-4"
                    >
                      <span>Help us make an impact</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  ) : (
                    <p className="mt-1 text-xs text-[#5E514C]">
                      Screenings, AED mapping, cards, and research
                    </p>
                  )}
                </div>

                <div data-testid="geographic-reach-block" className="col-span-2 sm:col-span-1">
                  <p className="text-xs font-medium text-[#5E514C] mb-1 flex items-center gap-1.5">
                    <Globe2 className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                    <span>Geographic Reach</span>
                  </p>
                  <p className="font-serif text-3xl sm:text-4xl font-semibold text-[#1D1716] tabular-nums tracking-tight">
                    {reachSummary.countryCount}
                    <span className="font-sans text-base font-normal text-[#5E514C] mx-1">/</span>
                    {reachSummary.stateCount}
                  </p>
                  <p className="mt-1 text-xs text-[#5E514C]">
                    {reachSummary.countryCount}{' '}
                    {reachSummary.countryCount === 1 ? 'country' : 'countries'} ·{' '}
                    {reachSummary.stateCount}{' '}
                    {reachSummary.stateCount === 1 ? 'state' : 'states'} reached
                  </p>
                  <a
                    href="#reach-map"
                    className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-[#801824] hover:underline underline-offset-4"
                  >
                    <span>View reach map</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </a>
                </div>
              </div>

              <div className="pt-3 border-t border-[#EBD8CE]/70 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5E514C]">
                <span className="font-semibold text-[#1D1716]">Follow us:</span>
                <a
                  href={SOCIAL_LINKS.instagram.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#801824] font-medium hover:underline underline-offset-4"
                >
                  Instagram {SOCIAL_LINKS.instagram.handle}
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href={SOCIAL_LINKS.tiktok.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#801824] font-medium hover:underline underline-offset-4"
                >
                  TikTok {SOCIAL_LINKS.tiktok.handle}
                </a>
                <span aria-hidden="true">·</span>
                <span>{SOCIAL_LINKS.otherNote}</span>
              </div>
            </div>
          </div>

          <div className="order-first lg:order-last lg:col-span-5 flex flex-col gap-3">
            <figure className="relative flex-1 flex flex-col bg-white border border-[#EBD8CE] rounded-2xl overflow-hidden shadow-xs">
              {!imgFailed ? (
                isVideoHero ? (
                  <video
                    ref={heroVideoRef}
                    src={currentHero.imageUrl}
                    poster="/assets/aistudio/heartbeats_b73a276f.jpg"
                    autoPlay
                    loop
                    muted
                    playsInline
                    preload="auto"
                    aria-label={currentHero.altText}
                    onError={() => setImgFailed(true)}
                    className="w-full h-44 sm:h-64 lg:h-full object-cover object-center bg-white"
                  />
                ) : (
                  <img
                    src={currentHero.imageUrl}
                    alt={currentHero.altText}
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-44 sm:h-64 lg:h-full object-cover"
                  />
                )
              ) : (
                <div className="w-full h-44 sm:h-64 lg:h-full bg-[#FFF0E7] flex flex-col items-center justify-center p-8 text-center">
                  <BrandLogo className="w-24 h-24 mb-4" />
                  <p className="font-serif text-lg text-[#1D1716]">
                    All Hearts United for Health
                  </p>
                </div>
              )}

              {!imgFailed && isVideoHero && (
                <button
                  type="button"
                  onClick={toggleHeroVideo}
                  aria-label={
                    isVideoPaused ? 'Play beating heart video' : 'Pause beating heart video'
                  }
                  className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/95 border border-[#EBD8CE] text-xs font-semibold text-[#1D1716] rounded-lg shadow-sm hover:bg-[#FFF0E7]"
                >
                  {isVideoPaused ? (
                    <Play className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                  ) : (
                    <Pause className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                  )}
                  <span>{isVideoPaused ? 'Play Heart Video' : 'Pause'}</span>
                </button>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={openPhotoEditor}
                  className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/95 border border-[#EBD8CE] text-xs font-semibold text-[#1D1716] rounded-lg shadow-sm hover:bg-[#FFF0E7]"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                  <span>Edit Media</span>
                </button>
              )}
            </figure>

            {isAdmin && editingPhoto && (
              <form
                onSubmit={handleSavePhoto}
                className="bg-white border border-[#801824]/30 rounded-xl p-4 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-[#1D1716]">
                    Edit Hero Photo (Founder Only)
                  </p>
                  <button
                    type="button"
                    onClick={() => setEditingPhoto(false)}
                    className="text-[#5E514C] hover:text-[#1D1716]"
                  >
                    Close
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="hero-photo-upload"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg font-semibold cursor-pointer hover:bg-[#FDF2EC]"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                    <span>{uploadingPhoto ? 'Uploading...' : 'Upload Replacement Photo'}</span>
                  </label>
                  <input
                    id="hero-photo-upload"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handlePhotoUpload}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    onClick={handleResetPhoto}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#EBD8CE] rounded-lg text-[#5E514C] hover:text-[#1D1716]"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset Default</span>
                  </button>
                </div>
                <div>
                  <label htmlFor="hero-photo-url" className="block font-semibold mb-1">
                    Image URL
                  </label>
                  <input
                    id="hero-photo-url"
                    type="text"
                    value={draftUrl}
                    onChange={(e) => setDraftUrl(e.target.value)}
                    className="w-full px-3 py-1.5 bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="hero-photo-alt" className="block font-semibold mb-1">
                    Description / Alt Text
                  </label>
                  <input
                    id="hero-photo-alt"
                    type="text"
                    value={draftAlt}
                    onChange={(e) => setDraftAlt(e.target.value)}
                    className="w-full px-3 py-1.5 bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                  />
                </div>
                {photoError && <p className="text-[#801824]">{photoError}</p>}
                <button
                  type="submit"
                  disabled={uploadingPhoto}
                  className="px-4 py-1.5 bg-[#801824] text-white font-semibold rounded-lg"
                >
                  Save Hero Photo
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
