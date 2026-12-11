import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Crown, Sparkles, Trophy } from 'lucide-react';
import { ActiveGame, AppSettings, HandRecord } from '../../types/poker';
import { formatChips } from '../../utils/format';

interface WinnerCelebrationOverlayProps {
  game: ActiveGame;
  settings: AppSettings;
}

interface AggregatedWinner {
  playerId: string;
  playerName: string;
  avatarColor: string;
  totalWon: number;
  potNames: string[];
}

const BURST_PARTICLES = Array.from({ length: 18 }, (_, idx) => {
  const angle = (idx / 18) * Math.PI * 2;
  const distance = 96 + (idx % 3) * 34;
  return {
    id: idx,
    tx: Math.cos(angle) * distance,
    ty: Math.sin(angle) * distance * 0.72,
    size: idx % 3 === 0 ? 7 : idx % 2 === 0 ? 5 : 4,
    delay: (idx % 4) * 0.04,
  };
});

export const WinnerCelebrationOverlay: React.FC<WinnerCelebrationOverlayProps> = ({
  game,
  settings,
}) => {
  const isCelestial = settings.theme === 'celestial';
  const prevCompletedCountRef = useRef<number>(game.completedHands.length);
  const prevGameIdRef = useRef<string>(game.id);
  const [celebratingHand, setCelebratingHand] = useState<HandRecord | null>(null);

  useEffect(() => {
    if (prevGameIdRef.current !== game.id) {
      prevGameIdRef.current = game.id;
      prevCompletedCountRef.current = game.completedHands.length;
      setCelebratingHand(null);
      return;
    }

    const nextCount = game.completedHands.length;
    if (nextCount > prevCompletedCountRef.current && game.phase === 'hand-complete') {
      const latestHand = game.completedHands[nextCount - 1];
      if (latestHand && latestHand.payouts.some((p) => p.amount > 0)) {
        setCelebratingHand(latestHand);
      }
    } else if (game.phase !== 'hand-complete') {
      setCelebratingHand(null);
    }
    prevCompletedCountRef.current = nextCount;
  }, [game.id, game.completedHands, game.phase]);

  useEffect(() => {
    if (!celebratingHand) return;
    const timer = window.setTimeout(() => {
      setCelebratingHand(null);
    }, 3400);
    return () => window.clearTimeout(timer);
  }, [celebratingHand]);

  const winners = useMemo<AggregatedWinner[]>(() => {
    if (!celebratingHand) return [];
    const byPlayer = new Map<string, AggregatedWinner>();
    for (const payout of celebratingHand.payouts) {
      if (payout.amount <= 0) continue;
      const seated = game.players.find((p) => p.profileId === payout.playerId);
      const existing = byPlayer.get(payout.playerId);
      if (existing) {
        existing.totalWon += payout.amount;
        if (!existing.potNames.includes(payout.potName)) {
          existing.potNames.push(payout.potName);
        }
      } else {
        byPlayer.set(payout.playerId, {
          playerId: payout.playerId,
          playerName: payout.playerName,
          avatarColor: seated?.avatarColor ?? (isCelestial ? '#E2E8F0' : '#D4AF37'),
          totalWon: payout.amount,
          potNames: [payout.potName],
        });
      }
    }
    return Array.from(byPlayer.values()).sort((a, b) => b.totalWon - a.totalWon);
  }, [celebratingHand, game.players, isCelestial]);

  const isSplitPot = winners.length > 1;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-4 overflow-hidden"
    >
      <AnimatePresence>
        {celebratingHand && winners.length > 0 && (
          <motion.div
            key={`winner-banner-${celebratingHand.handNumber}-${celebratingHand.endedAt}`}
            initial={settings.animationsEnabled ? { opacity: 0, scale: 0.78, y: 18 } : { opacity: 0 }}
            animate={settings.animationsEnabled ? { opacity: 1, scale: 1, y: 0 } : { opacity: 1 }}
            exit={settings.animationsEnabled ? { opacity: 0, scale: 0.92, y: -12 } : { opacity: 0 }}
            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            className="relative flex items-center justify-center w-full max-w-[340px] sm:max-w-md"
          >
            {/* Expanding radial shockwave rings */}
            {settings.animationsEnabled && (
              <>
                <motion.div
                  initial={{ scale: 0.55, opacity: 0.75 }}
                  animate={{ scale: 1.55, opacity: 0 }}
                  transition={{ duration: 1.2, ease: 'easeOut' }}
                  className={`absolute w-52 h-52 sm:w-64 sm:h-64 rounded-full border-2 ${
                    isCelestial ? 'border-sky-200/60' : 'border-[#D4AF37]/65'
                  }`}
                />
                <motion.div
                  initial={{ scale: 0.45, opacity: 0.6 }}
                  animate={{ scale: 1.85, opacity: 0 }}
                  transition={{ duration: 1.55, delay: 0.12, ease: 'easeOut' }}
                  className={`absolute w-52 h-52 sm:w-64 sm:h-64 rounded-full border ${
                    isCelestial ? 'border-violet-200/50' : 'border-emerald-400/45'
                  }`}
                />
              </>
            )}

            {/* Shimmer burst particles */}
            {settings.animationsEnabled &&
              BURST_PARTICLES.map((p) => (
                <motion.span
                  key={p.id}
                  initial={{ x: 0, y: 0, scale: 0.3, opacity: 0.95 }}
                  animate={{ x: p.tx, y: p.ty, scale: [0.4, 1.15, 0], opacity: [0.95, 1, 0] }}
                  transition={{ duration: 1.15, delay: p.delay, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute rounded-full"
                  style={{
                    width: `${p.size}px`,
                    height: `${p.size}px`,
                    background: isCelestial
                      ? p.id % 3 === 0
                        ? '#FFFFFF'
                        : p.id % 3 === 1
                        ? '#BAE6FD'
                        : '#DDD6FE'
                      : p.id % 2 === 0
                      ? '#F5DE8C'
                      : '#34D399',
                    boxShadow: isCelestial
                      ? '0 0 10px rgba(226, 232, 240, 0.9)'
                      : '0 0 10px rgba(212, 175, 55, 0.85)',
                  }}
                />
              ))}

            {/* Winner Celebration Card */}
            <div
              className={`relative w-full rounded-2xl border px-4 py-4 sm:px-6 sm:py-5 backdrop-blur-xl shadow-2xl overflow-hidden ${
                isCelestial
                  ? 'celestial-prism-border border-slate-200/45 bg-[#080B13]/92 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.9),0_0_40px_-10px_rgba(186,230,253,0.35)]'
                  : 'border-[#D4AF37]/65 bg-gradient-to-b from-[#0F241A]/95 to-[#070B09]/95 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.88),0_0_38px_-10px_rgba(212,175,55,0.42)]'
              }`}
            >
              {/* Top specular sweep */}
              {settings.animationsEnabled && (
                <motion.div
                  initial={{ x: '-110%' }}
                  animate={{ x: '130%' }}
                  transition={{ duration: 1.25, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
                  aria-hidden="true"
                  className="absolute inset-y-0 w-1/2 -skew-x-12 pointer-events-none"
                  style={{
                    background: isCelestial
                      ? 'linear-gradient(90deg, transparent, rgba(255,255,255,0.16), rgba(186,230,253,0.16), transparent)'
                      : 'linear-gradient(90deg, transparent, rgba(240,213,123,0.16), transparent)',
                  }}
                />
              )}

              <div className="relative z-10 flex flex-col items-center text-center gap-3">
                {/* Animated Trophy Medallion */}
                <motion.div
                  initial={settings.animationsEnabled ? { scale: 0.5, rotate: -14 } : false}
                  animate={settings.animationsEnabled ? { scale: [0.5, 1.14, 1], rotate: 0 } : {}}
                  transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                  className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center shadow-lg ${
                    isCelestial
                      ? 'bg-gradient-to-br from-white via-[#DCE4F0] to-[#94A3B8] text-[#05070B] ring-2 ring-white/50'
                      : 'bg-gradient-to-br from-[#F5DE8C] via-[#D4AF37] to-[#9E7818] text-[#0B0D0E] ring-2 ring-[#F5DE8C]/45'
                  }`}
                >
                  {isSplitPot ? (
                    <Crown className="w-6 h-6 sm:w-7 sm:h-7" />
                  ) : (
                    <Trophy className="w-6 h-6 sm:w-7 sm:h-7" />
                  )}
                  <Sparkles
                    className={`w-3.5 h-3.5 absolute -top-1.5 -right-1.5 ${
                      isCelestial ? 'text-sky-200' : 'text-[#F5DE8C]'
                    }`}
                  />
                </motion.div>

                <div className="space-y-0.5">
                  <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.22em] text-[var(--gold-bright)]">
                    {isSplitPot
                      ? `Hand #${celebratingHand.handNumber} · Split Pot Winners`
                      : `Hand #${celebratingHand.handNumber} · Pot Winner`}
                  </p>
                  <p className="font-mono-tabular text-xs text-slate-300">
                    Total Pot: {formatChips(celebratingHand.totalPot)} chips
                  </p>
                </div>

                {/* Winners list */}
                <div className="w-full space-y-2">
                  {winners.map((w, idx) => (
                    <motion.div
                      key={w.playerId}
                      initial={settings.animationsEnabled ? { opacity: 0, y: 8 } : false}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, delay: 0.1 + idx * 0.08 }}
                      className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 ${
                        isCelestial
                          ? 'border-slate-200/20 bg-white/[0.05]'
                          : 'border-[#D4AF37]/30 bg-black/40'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 text-left">
                        <span
                          className="w-3 h-3 rounded-full shrink-0 ring-1 ring-white/30"
                          style={{ backgroundColor: w.avatarColor }}
                        />
                        <div className="min-w-0">
                          <p className="font-display text-sm sm:text-base font-bold text-white truncate">
                            {w.playerName}
                          </p>
                          <p className="text-[10px] text-slate-300 truncate">
                            {w.potNames.join(' · ')}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`font-mono-tabular text-sm sm:text-base font-bold shrink-0 px-2 py-0.5 rounded-lg ${
                          isCelestial
                            ? 'bg-sky-200/15 text-sky-100 border border-sky-200/30'
                            : 'bg-[#D4AF37]/15 text-[#F5DE8C] border border-[#D4AF37]/35'
                        }`}
                      >
                        +{formatChips(w.totalWon)}
                      </span>
                    </motion.div>
                  ))}
                </div>
              </div>

              {/* Smooth auto-dismiss progress bar */}
              <motion.div
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: 3.4, ease: 'linear' }}
                style={{ transformOrigin: 'left center' }}
                className={`absolute bottom-0 left-0 right-0 h-0.5 ${
                  isCelestial
                    ? 'bg-gradient-to-r from-white via-sky-200 to-violet-200'
                    : 'bg-gradient-to-r from-[#F5DE8C] via-[#D4AF37] to-emerald-400'
                }`}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
