import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Coins, BadgeCheck, ShoppingCart, Loader2, ArrowRight, History, TrendingUp, TrendingDown, Gift } from 'lucide-react';
import { useStudioTranslation } from '@/lib/useStudioTranslation';
import { getPlatformLanguage } from '@/lib/translationDictionary';

const MEMBERSHIP_LABELS = {
  publisher: 'Publisher',
  influencer: 'Influencer',
  brand: 'Brand',
  base: 'Base',
};

const statusConfig = {
  pending: { label: 'Pending Review', color: 'text-[color:var(--studio-accent)]', bg: 'bg-teal-400/20', border: 'border-teal-400/40' },
  approved: { label: 'Active', color: 'text-green-400', bg: 'bg-green-400/20', border: 'border-green-400/40' },
  rejected: { label: 'Rejected', color: 'text-red-400', bg: 'bg-red-400/20', border: 'border-red-400/40' },
};

export default function TokensMembershipSection({ userEmail, variant = 'full', desktopStacked = false }) {
  const t = useStudioTranslation();
  const language = getPlatformLanguage();
  const [purchasingId, setPurchasingId] = useState(null);

  const { data: balanceData, isLoading: balanceLoading } = useQuery({
    queryKey: ['userBalance', userEmail],
    queryFn: async () => {
      const res = await base44.functions.invoke('getUserBalance', {});
      return res.data;
    },
    enabled: !!userEmail,
  });

  const { data: membership, isLoading: membershipLoading } = useQuery({
    queryKey: ['userMembership', userEmail],
    queryFn: async () => {
      const results = await base44.entities.Membership.filter({ user_email: userEmail });
      return results[0] || null;
    },
    enabled: !!userEmail,
  });

  const { data: transactions = [] } = useQuery({
    queryKey: ['tokenTransactions', userEmail],
    queryFn: async () => {
      const results = await base44.entities.TokenTransaction.filter({ user_email: userEmail });
      return results.sort((a, b) => {
        const da = new Date(a.created_at || a.created_date || 0);
        const db = new Date(b.created_at || b.created_date || 0);
        return db - da;
      }).slice(0, 50);
    },
    enabled: !!userEmail && variant !== 'summary',
  });

  const handlePurchase = async (pkg) => {
    setPurchasingId(pkg.id);
    try {
      const res = await base44.functions.invoke('purchaseTokens', { package_id: pkg.id });
      if (res.data?.url) window.location.href = res.data.url;
    } catch {
    } finally {
      setPurchasingId(null);
    }
  };

  if (balanceLoading || membershipLoading) return null;

  const balance = balanceData?.balance ?? 0;
  const packages = balanceData?.packages ?? [];
  const membershipType = membership?.membership_type;
  const membershipStatus = membership?.status || 'pending';
  const statusInfo = statusConfig[membershipStatus] || statusConfig.pending;

  const summaryGridClass = desktopStacked
    ? 'grid grid-cols-2 gap-3 lg:grid-cols-2 lg:items-stretch'
    : 'grid grid-cols-2 gap-3 lg:grid-cols-[180px_220px_1fr] lg:items-stretch';

  const summaryLinkClass = desktopStacked
    ? 'col-span-2 w-full flex items-center justify-between px-5 py-3 bg-white text-black rounded-2xl font-bold text-sm uppercase tracking-wide hover:bg-white/90 transition-colors lg:rounded-lg lg:py-2 lg:px-3 lg:text-xs lg:tracking-normal lg:justify-center lg:gap-2'
    : 'col-span-2 w-full flex items-center justify-between px-5 py-3 bg-white text-black rounded-2xl font-bold text-sm uppercase tracking-wide hover:bg-white/90 transition-colors lg:col-span-1 lg:w-auto lg:justify-self-start lg:justify-center lg:rounded-lg lg:py-1.5 lg:px-3 lg:text-xs lg:tracking-normal';

  const summary = (
    <>
      <div className="flex items-center gap-3 lg:gap-2">
        <div className="w-10 h-10 bg-[var(--studio-accent)] rounded-xl flex items-center justify-center lg:w-8 lg:h-8 lg:rounded-lg">
          <Coins size={20} className="text-black lg:w-4 lg:h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-white text-xl font-bold uppercase tracking-wider lg:text-base">{t("profile.membershipHeading", "Tokens & Membership")}</p>
          <p className="text-white/50 text-xs font-medium">{t("profile.private", "Private — only you can see this")}</p>
        </div>
      </div>

      <div className={summaryGridClass}>
        <div className="bg-white/5 rounded-2xl p-5 border border-white/10 flex flex-col items-center justify-center lg:rounded-lg lg:p-3 lg:flex-row lg:justify-start lg:gap-3 min-w-0">
          <Coins size={22} className="text-[color:var(--studio-accent)] mb-2 lg:mb-0 lg:w-4 lg:h-4 flex-shrink-0" />
          <div className="lg:flex lg:items-baseline lg:gap-2 min-w-0">
            <p className="text-[color:var(--studio-accent)] text-3xl font-bold lg:text-xl">{balance}</p>
            <p className="text-white/50 text-xs font-bold uppercase tracking-wide mt-1 lg:mt-0">{t("profile.tokens", "Tokens")}</p>
          </div>
        </div>

        <div className="bg-white/5 rounded-2xl p-5 border border-white/10 flex flex-col items-center justify-center lg:rounded-lg lg:p-3 lg:flex-row lg:justify-start lg:gap-3 min-w-0">
          <BadgeCheck size={22} className="text-blue-400 mb-2 lg:mb-0 lg:w-4 lg:h-4 flex-shrink-0" />
          <div className="lg:flex lg:items-center lg:gap-2 min-w-0 lg:flex-wrap">
            <p className="text-white text-lg font-bold text-center lg:text-sm lg:text-left">{membershipType ? t('profile.membershipType.' + membershipType, MEMBERSHIP_LABELS[membershipType] || membershipType) : t('profile.none', 'None')}</p>
            <span className={`text-xs px-2 py-0.5 rounded-md border font-bold uppercase mt-1 lg:mt-0 whitespace-nowrap ${statusInfo.bg} ${statusInfo.border}`} style={{ color: '#1a1a1a' }}>
              {t('profile.status.' + membershipStatus, statusInfo.label)}
            </span>
          </div>
        </div>

        <Link to="/Membership" className={summaryLinkClass}>
          <span className="flex items-center gap-2 lg:gap-1.5">
            <BadgeCheck size={16} className="lg:w-3 lg:h-3" />
            {membership ? t('profile.changeMembership', 'Change Membership') : t('profile.applyMembership', 'Apply for Membership')}
          </span>
          <ArrowRight size={16} className="lg:w-3 lg:h-3 lg:ml-1" />
        </Link>
      </div>
    </>
  );

  const details = (
    <>
      {packages.length > 0 && (
        <div className="space-y-3 lg:space-y-2">
          <div className="flex items-center gap-2">
            <ShoppingCart size={16} className="text-white/60" />
            <p className="text-white/60 text-xs font-bold uppercase tracking-wider">{t("profile.buyTokens", "Buy Tokens")}</p>
          </div>
          <div className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-2 lg:space-y-0">
            {packages.map((pkg) => {
              const totalTokens = pkg.token_amount + Math.round(pkg.token_amount * (pkg.bonus_percentage || 0) / 100);
              const isPurchasing = purchasingId === pkg.id;
              return (
                <div key={pkg.id} className="flex items-center gap-3 px-4 py-3 bg-white/5 rounded-2xl border border-white/10 lg:rounded-lg lg:py-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-white text-sm font-bold">{pkg.name}</p>
                      {pkg.bonus_percentage > 0 && <span className="text-xs px-1.5 py-0.5 bg-teal-400/20 text-[color:var(--studio-accent)] rounded-md font-bold">+{pkg.bonus_percentage}%</span>}
                    </div>
                    <p className="text-white/50 text-xs mt-0.5">{totalTokens} {t('profile.tokensLower', 'tokens')}</p>
                  </div>
                  <p className="text-green-400 text-sm font-bold flex-shrink-0">${pkg.price}</p>
                  <button onClick={() => handlePurchase(pkg)} disabled={isPurchasing} className="px-4 py-2 bg-[var(--studio-accent)] text-black text-xs font-bold rounded-xl hover:bg-[var(--studio-accent-hover)] disabled:opacity-50 transition-colors flex items-center gap-1.5 flex-shrink-0 lg:rounded-lg">
                    {isPurchasing ? <Loader2 size={12} className="animate-spin" /> : <Coins size={12} />} {t("profile.buy", "Buy")}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {transactions.length > 0 && (
        <div className="space-y-3 lg:space-y-2">
          <div className="flex items-center gap-2">
            <History size={16} className="text-white/60" />
            <p className="text-white/60 text-xs font-bold uppercase tracking-wider">{t("profile.creditHistory", "Credit History")}</p>
          </div>
          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1 lg:max-h-44 lg:grid lg:grid-cols-2 lg:gap-1.5 lg:space-y-0">
            {transactions.map((tx, idx) => {
              const isPositive = tx.token_amount >= 0;
              const typeLabels = { purchase: 'Token Purchase', usage: 'Token Usage', refund: 'Refund', membership_grant: 'Membership Grant' };
              const typeLabel = typeLabels[tx.transaction_type] || tx.transaction_type;
              const txDate = tx.created_at || tx.created_date;
              const Icon = isPositive ? (tx.transaction_type === 'refund' ? Gift : TrendingUp) : TrendingDown;

              return (
                <div key={tx.id || idx} className="flex items-center gap-3 px-3 py-2.5 bg-white/5 rounded-xl border border-white/5 lg:rounded-lg lg:py-2">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${isPositive ? 'bg-green-400/15' : 'bg-red-400/15'}`}>
                    <Icon size={14} className={isPositive ? 'text-green-400' : 'text-red-400'} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-sm font-semibold truncate">{t('profile.transaction.' + tx.transaction_type, typeLabel)}</p>
                    {tx.related_entity && <p className="text-white/40 text-xs truncate">{tx.related_entity}</p>}
                    {txDate && <p className="text-white/30 text-xs">{new Date(txDate).toLocaleDateString(language === 'fr' ? 'fr-CA' : 'en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · {new Date(txDate).toLocaleTimeString(language === 'fr' ? 'fr-CA' : 'en-US', { hour: 'numeric', minute: '2-digit' })}</p>}
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className={`text-sm font-bold font-mono ${isPositive ? 'text-green-400' : 'text-red-400'}`}>{isPositive ? '+' : ''}{tx.token_amount}</p>
                    {tx.balance_after !== undefined && tx.balance_after !== null && <p className="text-white/30 text-xs">{t('profile.balance', 'Bal:')} {tx.balance_after}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {packages.length === 0 && transactions.length === 0 && <p className="text-white/40 text-sm text-center py-2">{t('profile.noHistory', 'No token packages or credit history available yet')}</p>}
    </>
  );

  if (variant === 'summary') {
    return <div className="bg-black border border-white/10 rounded-3xl p-6 space-y-5 shadow-2xl lg:rounded-xl lg:p-4 lg:space-y-3">{summary}</div>;
  }

  if (variant === 'details') {
    return <div className="bg-black border border-white/10 rounded-3xl p-6 space-y-5 shadow-2xl lg:rounded-xl lg:p-4 lg:space-y-3">{details}</div>;
  }

  return (
    <div className="bg-black border border-white/10 rounded-3xl p-6 space-y-5 shadow-2xl lg:rounded-xl lg:p-4 lg:space-y-3">
      {summary}
      {details}
    </div>
  );
}
