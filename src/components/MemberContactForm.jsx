import { useStudioTranslation } from '@/lib/useStudioTranslation';
import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { motion } from 'framer-motion';

export default function MemberContactForm({ memberEmail, memberName, aiMemberId = null, privateContact = null }) {
  const t = useStudioTranslation();
  const [localForm, setLocalForm] = useState({
    name: '',
    email: '',
    subject: '',
    message: '',
  });
  const formData = privateContact?.fields || localForm;
  const setFormData = privateContact?.onChange || setLocalForm;
  const [submitted, setSubmitted] = useState(false);

  const sendMutation = useMutation({
    mutationFn: async (data) => {
      if (privateContact) return privateContact.send(data);
      if (aiMemberId) {
        return base44.entities.AIMemberMessage.create({
          ai_member_id: aiMemberId,
          direction: 'incoming',
          sender_name: data.name.trim(),
          sender_email: data.email.trim().toLowerCase(),
          subject: data.subject.trim(),
          content: data.message.trim(),
          status: 'unread',
          sent_by: 'visitor',
        });
      }

      return base44.integrations.Core.SendEmail({
        to: memberEmail,
        subject: `New message from ${data.name}: ${data.subject}`,
        body: `
          <h2>New Message from ${data.name}</h2>
          <p><strong>From:</strong> ${data.email}</p>
          <p><strong>Subject:</strong> ${data.subject}</p>
          <hr />
          <p>${data.message.replace(/\n/g, '<br>')}</p>
        `,
      });
    },
    onSuccess: () => {
      setSubmitted(true);
      setFormData({ name: '', email: '', subject: '', message: '' });
      setTimeout(() => setSubmitted(false), 3000);
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (privateContact) {
      if (formData.message.trim() && !sendMutation.isPending) sendMutation.mutate(formData);
      return;
    }
    if (formData.name && formData.email && formData.subject && formData.message) {
      sendMutation.mutate(formData);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className={'bg-white border-2 border-black rounded-lg '+(privateContact ? 'p-4 text-sm' : 'p-6')}
    >
      <h3 className="text-black text-2xl font-semibold mb-1">{t("profile.public.GetInTouch", { fr: "Prendre contact", en: "Get in Touch" })}</h3>
      <p className="text-black text-sm mb-6">{t("profile.public.SendAMessageTo", { fr: "Envoyer un message à", en: "Send a message to" })} {memberName}</p>

      {submitted ? (
        <div className="bg-green-100 border border-green-600 text-green-800 p-4 rounded text-center">
          {t("profile.public.MessageSentSuccessfully", { fr: "✓ Message envoyé !", en: "✓ Message sent successfully!" })}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {privateContact && <p className="text-xs leading-relaxed text-neutral-700">{t('mim.contact.private',{fr:'Message privé. Si vous indiquez un nom ou un courriel, l’auteur les recevra aussi.',en:'Private message. Any name or email you enter will also be shared with the author.'})}</p>}
          <div className="grid grid-cols-2 gap-4">
            <input
              type="text"
              placeholder={t("profile.public.YourName", { fr: "Votre nom", en: "Your Name" })}
              value={formData.name}
              onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
              className="min-w-0 col-span-1 bg-teal-50 border-2 border-black/20 rounded p-3 text-black placeholder:text-black focus:outline-none focus:border-black"
              maxLength={privateContact ? 150 : undefined} required={!privateContact}
            />
            <input
              type="email"
              placeholder={t("profile.public.YourEmail", { fr: "Votre courriel", en: "Your Email" })}
              value={formData.email}
              onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
              className="min-w-0 col-span-1 bg-teal-50 border-2 border-black/20 rounded p-3 text-black placeholder:text-black focus:outline-none focus:border-black"
              maxLength={privateContact ? 150 : undefined} required={!privateContact}
            />
          </div>

          <input
            type="text"
            placeholder={t("profile.public.Subject", { fr: "Objet", en: "Subject" })}
            value={formData.subject}
            onChange={(e) => setFormData(prev => ({ ...prev, subject: e.target.value }))}
            className="w-full bg-teal-50 border-2 border-black/20 rounded p-3 text-black placeholder:text-black focus:outline-none focus:border-black"
            maxLength={privateContact ? 150 : undefined} required={!privateContact}
          />

          <textarea
            placeholder={t("profile.public.YourMessage", { fr: "Votre message…", en: "Your message..." })}
            value={formData.message}
            onChange={(e) => setFormData(prev => ({ ...prev, message: e.target.value }))}
            maxLength={privateContact ? 3500 : undefined}
            rows={privateContact ? 4 : 5}
            className="w-full bg-teal-50 border-2 border-black/20 rounded p-3 text-black placeholder:text-black focus:outline-none focus:border-black resize-none"
            required
          />

          {sendMutation.isError && (
            <p className="text-red-700 text-sm">
              {sendMutation.error?.message || t("profile.public.MessageCouldNotBeSent", { fr: "Impossible d’envoyer le message.", en: "Message could not be sent." })}
            </p>
          )}

          <button
            type="submit"
            disabled={sendMutation.isPending}
            className="w-full bg-red-600 hover:bg-red-700 text-white font-semibold py-3 rounded flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <Send size={18} />
            {sendMutation.isPending ? t("profile.public.Sending", { fr: "Envoi en cours…", en: "Sending..." }) : t("profile.public.SendMessage", { fr: "Envoyer le message", en: "Send Message" })}
          </button>
        </form>
      )}
    </motion.div>
  );
}