import { useStudioTranslation } from '@/lib/useStudioTranslation';
import React from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Image, MessageSquare, User } from 'lucide-react';

export default function BecomeSponsorBanner({ memberEmail, profileId, dossierId, onRestricted, compact = false }) {
  const recipient = profileId ? 'profile='+encodeURIComponent(profileId)+'&dossier='+encodeURIComponent(dossierId || '') : 'email='+encodeURIComponent(memberEmail || '');
  const t = useStudioTranslation();
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className={'w-full bg-[var(--studio-accent)] '+(compact ? 'rounded-xl p-3 [&_h3]:text-sm [&_p]:text-xs [&_a]:p-3 [&_a]:overflow-hidden' : 'px-4 py-8')}
    >
      <div className="max-w-5xl mx-auto">
        {!compact && <h2 className="text-black font-extrabold text-2xl uppercase tracking-wide mb-1">
          {t("profile.public.BecomeASponsor", { fr: "Devenir commanditaire", en: "Become a Sponsor" })}
        </h2>}
        <p className="text-black text-sm font-medium mb-6">
          {t("profile.public.ChooseHowYouDLikeToReachOurCommunity", { fr: "Choisissez comment rejoindre notre communauté.", en: "Choose how you'd like to reach our community." })}
        </p>

        <div className="flex flex-col gap-4">
          {/* Profile Banner card with mockup */}
          <Link
            onClick={onRestricted ? event=>{event.preventDefault();onRestricted();} : undefined}
            target={profileId ? '_blank' : undefined} rel="noopener noreferrer"
            to={`/SponsorRequest?${recipient}&type=banner`}
            className="bg-white rounded-2xl p-4 hover:bg-black/5 transition-colors shadow-lg"
          >
            <div className="flex items-center gap-4 mb-4">
              <div className="w-12 h-12 bg-neutral-900 rounded-xl flex items-center justify-center flex-shrink-0">
                <Image size={24} className="text-white" strokeWidth={2} />
              </div>
              <div>
                <h3 className="text-black font-bold text-base">{t("profile.public.ProfileBanner", { fr: "Bannière de profil", en: "Profile Banner" })}</h3>
                <p className="text-black/70 text-sm">{t("profile.public.PlaceYourBannerImageOnAMemberSProfilePageForAChosenDuration", { fr: "Affichez votre bannière sur le profil d’un membre pendant la durée de votre choix.", en: "Place your banner image on a member's profile page for a chosen duration." })}</p>
              </div>
            </div>

            {/* Placeholder mockup: profile with banner */}
            <div className="rounded-xl overflow-hidden border border-black/10 bg-neutral-50">
              {/* Banner zone */}
              <div className="h-20 bg-gradient-to-r from-neutral-300 to-neutral-200 flex items-center justify-center relative">
                <span className="text-neutral-500 text-xs font-bold uppercase tracking-widest">{t("profile.public.YourBannerHere", { fr: "Votre bannière ici", en: "Your Banner Here" })}</span>
              </div>
              {/* Profile row */}
              <div className="flex items-center gap-3 p-3 bg-white">
                <div className="w-10 h-10 rounded-full bg-neutral-200 flex items-center justify-center flex-shrink-0">
                  <User size={20} className="text-neutral-400" />
                </div>
                <div className="flex-1">
                  <div className="h-2.5 w-24 bg-neutral-200 rounded-full" />
                  <div className="h-2 w-16 bg-neutral-100 rounded-full mt-1.5" />
                </div>
              </div>
            </div>
          </Link>

          {/* Promo Message card with mockup */}
          <Link
            onClick={onRestricted ? event=>{event.preventDefault();onRestricted();} : undefined}
            target={profileId ? '_blank' : undefined} rel="noopener noreferrer"
            to={`/SponsorRequest?${recipient}&type=promo`}
            className="bg-white rounded-2xl p-4 hover:bg-black/5 transition-colors shadow-lg"
          >
            <div className="flex items-center gap-4 mb-4">
              <div className="w-12 h-12 bg-neutral-900 rounded-xl flex items-center justify-center flex-shrink-0">
                <MessageSquare size={24} className="text-white" strokeWidth={2} />
              </div>
              <div>
                <h3 className="text-black font-bold text-base">{t("profile.public.PromoMessage", { fr: "Message promotionnel", en: "Promo Message" })}</h3>
                <p className="text-black/70 text-sm">{t("profile.public.SendAScheduledPromotionalMessageDirectlyInOneOfOurChatRooms", { fr: "Planifiez la diffusion d’un message promotionnel dans un de nos salons de discussion.", en: "Send a scheduled promotional message directly in one of our chat rooms." })}</p>
              </div>
            </div>

            {/* Placeholder mockup: chat room with promo message */}
            <div className="rounded-xl overflow-hidden border border-black/10 bg-neutral-50 p-3">
              {/* Chat header */}
              <div className="flex items-center gap-2 pb-2 border-b border-black/10 mb-3">
                <div className="w-6 h-6 rounded-full bg-neutral-300" />
                <div className="h-2 w-20 bg-neutral-200 rounded-full" />
              </div>
              {/* Regular message */}
              <div className="flex gap-2 mb-2">
                <div className="w-6 h-6 rounded-full bg-neutral-200 flex-shrink-0" />
                <div className="max-w-[70%]">
                  <div className="h-2 w-12 bg-neutral-200 rounded-full mb-1" />
                  <div className="bg-neutral-100 rounded-xl rounded-tl-sm px-3 py-2">
                    <div className="h-2 w-32 bg-neutral-200 rounded-full" />
                  </div>
                </div>
              </div>
              {/* Promo message highlighted */}
              <div className="flex gap-2">
                <div className="w-6 h-6 rounded-full bg-teal-300 flex items-center justify-center flex-shrink-0">
                  <MessageSquare size={12} className="text-black" />
                </div>
                <div className="max-w-[75%]">
                  <div className="h-2 w-16 bg-teal-300 rounded-full mb-1" />
                  <div className="bg-teal-100 border border-[var(--studio-accent)] rounded-xl rounded-tl-sm px-3 py-2">
                    <span className="text-[10px] font-bold text-teal-700 uppercase tracking-wider">Promo</span>
                    <div className="h-2 w-40 bg-neutral-300 rounded-full mt-1" />
                  </div>
                </div>
              </div>
            </div>
          </Link>
        </div>
      </div>
    </motion.div>
  );
}