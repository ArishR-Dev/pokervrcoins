import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Crown,
  Globe,
  Hash,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  Settings2,
  Share2,
  ShieldAlert,
  Unlock,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AppSettings,
  BettingFormat,
  ChipDenomination,
  OnlineInvitePreview,
  OnlinePlayerCredentials,
  OnlineRoomPublicView,
} from '../../types/poker';
import { buildInviteUrl, OnlineActionPayload, SocketConnectionStatus } from '../../services/onlineClient';
import { formatChips, PLAYER_AVATAR_COLORS } from '../../utils/format';
import { ToastPayload, ToastType } from '../ui/ConfirmDialog';
import { PokerChip } from '../ui/PokerChip';
import { MobileBottomSheet } from './MobileBottomSheet';

interface MobileOnlineLobbyViewProps {
  settings: AppSettings;
  room: OnlineRoomPublicView | null;
  credentials: OnlinePlayerCredentials | null;
  socketStatus: SocketConnectionStatus;
  savedRooms: OnlinePlayerCredentials[];
  subMode: 'hub' | 'create' | 'join';
  setSubMode: (mode: 'hub' | 'create' | 'join') => void;
  joinMethodTab: 'code' | 'link';
  setJoinMethodTab: (tab: 'code' | 'link') => void;
  // Create form
  roomName: string;
  setRoomName: (v: string) => void;
  hostName: string;
  setHostName: (v: string) => void;
  hostColor: string;
  setHostColor: (v: string) => void;
  maxPlayers: number;
  setMaxPlayers: (v: number) => void;
  startingStack: number;
  setStartingStack: (v: number) => void;
  smallBlind: number;
  setSmallBlind: (v: number) => void;
  bigBlind: number;
  setBigBlind: (v: number) => void;
  ante: number;
  setAnte: (v: number) => void;
  bettingFormat: BettingFormat;
  setBettingFormat: (v: BettingFormat) => void;
  bankMultiplier: number;
  setBankMultiplier: (v: number) => void;
  denominations: ChipDenomination[];
  creating: boolean;
  createError: string;
  onCreateSubmit: (e: React.FormEvent) => void;
  // Join state
  roomCodeInput: string;
  setRoomCodeInput: (v: string) => void;
  codeError: string;
  setCodeError: (v: string) => void;
  verifyingCode: boolean;
  verifiedRoomCode: string | null;
  inviteInput: string;
  setInviteInput: (v: string) => void;
  activeInvite: { roomId: string; inviteToken: string } | null;
  invitePreview: OnlineInvitePreview | null;
  previewLoading: boolean;
  previewError: string;
  setPreviewError: (v: string) => void;
  joinName: string;
  setJoinName: (v: string) => void;
  joinColor: string;
  setJoinColor: (v: string) => void;
  joining: boolean;
  onVerifyRoomCode: (e: React.FormEvent) => void;
  onInspectManualInvite: (e: React.FormEvent) => void;
  onJoinSubmit: (e: React.FormEvent) => void;
  onResetJoinState: () => void;
  onReconnectSaved: (cred: OnlinePlayerCredentials) => Promise<void>;
  onSendAction: (payload: OnlineActionPayload) => Promise<void>;
  onLeaveLocalView: () => void;
  onEndRoom: () => void;
  onGoToTable: () => void;
  onBackDashboard: () => void;
  onNotify: (input: string | ToastPayload, type?: ToastType) => void;
}

const STACK_PRESETS = [1000, 2500, 5000, 10000];

export const MobileOnlineLobbyView: React.FC<MobileOnlineLobbyViewProps> = ({
  settings,
  room,
  credentials,
  socketStatus,
  savedRooms,
  subMode,
  setSubMode,
  joinMethodTab,
  setJoinMethodTab,
  roomName,
  setRoomName,
  hostName,
  setHostName,
  hostColor,
  setHostColor,
  maxPlayers,
  setMaxPlayers,
  startingStack,
  setStartingStack,
  smallBlind,
  setSmallBlind,
  bigBlind,
  setBigBlind,
  ante,
  setAnte,
  bettingFormat,
  setBettingFormat,
  bankMultiplier,
  setBankMultiplier,
  denominations,
  creating,
  createError,
  onCreateSubmit,
  roomCodeInput,
  setRoomCodeInput,
  codeError,
  setCodeError,
  verifyingCode,
  verifiedRoomCode,
  inviteInput,
  setInviteInput,
  activeInvite,
  invitePreview,
  previewLoading,
  previewError,
  setPreviewError,
  joinName,
  setJoinName,
  joinColor,
  setJoinColor,
  joining,
  onVerifyRoomCode,
  onInspectManualInvite,
  onJoinSubmit,
  onResetJoinState,
  onReconnectSaved,
  onSendAction,
  onLeaveLocalView,
  onEndRoom,
  onGoToTable,
  onBackDashboard,
  onNotify,
}) => {
  const [inviteSheetOpen, setInviteSheetOpen] = useState(false);
  const [rulesSheetOpen, setRulesSheetOpen] = useState(false);
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  // 1. ACTIVE LOBBY / WAITING ROOM
  if (room && credentials) {
    const isHost = room.hostPlayerId === credentials.playerId;
    const myPresence = room.presences.find((p) => p.playerId === credentials.playerId);
    const inviteUrl = room.inviteToken ? buildInviteUrl(room.roomId, room.inviteToken) : '';
    const availableSeats = Math.max(0, room.maxPlayers - room.presences.length);

    const handleCopyRoomCode = async () => {
      if (!room.roomCode) return;
      try {
        await navigator.clipboard.writeText(room.roomCode);
        setCopiedRoomCode(true);
        setTimeout(() => setCopiedRoomCode(false), 2000);
        onNotify({
          type: 'success',
          title: 'Room code copied',
          description: `Friends can enter ${room.roomCode} in Join with Code.`,
        });
      } catch {
        onNotify({
          type: 'warning',
          title: 'Copy room code manually',
          description: room.roomCode,
        });
      }
    };

    const handleCopyInvite = async () => {
      if (!inviteUrl) return;
      try {
        await navigator.clipboard.writeText(inviteUrl);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
        onNotify({
          type: 'success',
          title: 'Invite link copied',
          description: 'Share this private link with friends to join your table.',
        });
      } catch {
        onNotify({
          type: 'warning',
          title: 'Copy manually',
          description: inviteUrl,
        });
      }
    };

    const handleShareInvite = async () => {
      if (!inviteUrl) return;
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: `Join ${room.roomName} on CHIPORA`,
            text: `Join my private CHIPORA poker table${
              room.roomCode && !room.roomCodeRevoked ? ` (Code: ${room.roomCode})` : ''
            } — ${formatChips(room.config.bettingConfig.smallBlind)}/${formatChips(
              room.config.bettingConfig.bigBlind
            )} blinds.`,
            url: inviteUrl,
          });
          return;
        } catch {
          // fallback to copy
        }
      }
      await handleCopyInvite();
    };

    return (
      <div className="space-y-4">
        {/* Compact Room Header */}
        <section className="rounded-2xl border border-[#D4AF37]/30 poker-felt-surface p-4 space-y-3 shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em]">
                <span className="text-[#E6C665] inline-flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5" />
                  <span>Online Lobby</span>
                </span>
                <span aria-hidden="true" className="text-white/35">·</span>
                <span
                  className={`inline-flex items-center gap-1 ${
                    socketStatus === 'connected'
                      ? 'text-emerald-400'
                      : socketStatus === 'reconnecting'
                      ? 'text-amber-400'
                      : 'text-red-400'
                  }`}
                >
                  {socketStatus === 'connected' ? (
                    <Wifi className="w-3 h-3" />
                  ) : (
                    <WifiOff className="w-3 h-3" />
                  )}
                  <span className="capitalize">{socketStatus}</span>
                </span>
              </div>
              <h1 className="font-display text-xl font-bold text-[#F5F2EB] mt-1 truncate">
                {room.roomName}
              </h1>
              <p className="text-xs text-[#E2DFD7]/80 font-mono-tabular mt-0.5">
                Host {room.hostName} · {room.presences.length}/{room.maxPlayers} seated ·{' '}
                {availableSeats} open
              </p>
            </div>

            <button
              type="button"
              onClick={() => setRulesSheetOpen(true)}
              aria-label="View table rules"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-white/15 bg-black/30 text-[#E6C665] cursor-pointer shrink-0"
            >
              <Settings2 className="w-4 h-4" />
            </button>
          </div>

          {/* Primary Waiting Room Action */}
          {(room.status === 'playing' || room.status === 'paused') && (
            <button
              type="button"
              onClick={onGoToTable}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 text-sm font-bold text-[#0B0D0E] active:scale-[0.98] transition-transform cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Enter Live Table</span>
            </button>
          )}
        </section>

        {/* Host Room Code & Invite Card */}
        {isHost && (
          <section className="rounded-2xl border border-[#D4AF37]/35 bg-[var(--bg-surface)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Hash className="w-4 h-4 text-[#D4AF37]" />
                <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Room Code &amp; Invites
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInviteSheetOpen(true)}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--gold-accent)] cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Controls</span>
              </button>
            </div>

            {room.roomCodeRevoked ? (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-300">
                Room code joining is locked. Open Controls to re-enable or generate a new code.
              </div>
            ) : (
              <div
                data-testid="host-room-code-display"
                className="rounded-xl border border-[#D4AF37]/30 bg-[var(--bg-canvas)] px-4 py-3 flex items-center justify-between gap-3"
              >
                <div>
                  <span className="block text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
                    Room Code
                  </span>
                  <strong className="font-mono-tabular text-2xl font-bold tracking-[0.22em] text-[#E6C665] select-all">
                    {room.roomCode || '------'}
                  </strong>
                </div>
                <button
                  type="button"
                  data-testid="host-copy-code-btn"
                  onClick={handleCopyRoomCode}
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 text-xs font-bold text-[#0B0D0E] cursor-pointer shrink-0"
                >
                  {copiedRoomCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedRoomCode ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}

            {!room.inviteRevoked && inviteUrl && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4AF37]/45 bg-[#D4AF37]/12 px-3 text-xs font-bold text-[#E6C665] cursor-pointer"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Copied Link' : 'Copy Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleShareInvite}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Share Invite</span>
                </button>
              </div>
            )}
          </section>
        )}

        {/* Seated Players List */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#D4AF37]" />
                <span>
                  Seated ({room.presences.length}/{room.maxPlayers})
                </span>
              </h2>
              <p className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                Stack {formatChips(room.config.startingStack)} · Blinds{' '}
                {formatChips(room.config.bettingConfig.smallBlind)}/
                {formatChips(room.config.bettingConfig.bigBlind)}
              </p>
            </div>

            {!isHost && myPresence && room.status === 'lobby' && (
              <button
                type="button"
                onClick={() =>
                  onSendAction({ kind: 'set-ready', ready: !myPresence.ready }).catch((err) =>
                    onNotify({ type: 'error', title: 'Update failed', description: err.message })
                  )
                }
                className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold cursor-pointer ${
                  myPresence.ready
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#D4AF37] text-[#0B0D0E]'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                <span>{myPresence.ready ? 'Ready' : 'Mark Ready'}</span>
              </button>
            )}
          </div>

          <div className="space-y-2">
            {room.presences.map((p) => {
              const isMe = p.playerId === credentials.playerId;
              return (
                <div
                  key={p.playerId}
                  className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5 ${
                    isMe
                      ? 'border-[#D4AF37]/60 bg-[#D4AF37]/10'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                      style={{ backgroundColor: p.avatarColor }}
                    >
                      {p.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {p.name}
                        {isMe ? ' (You)' : ''}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                        Seat {p.seatIndex + 1} ·{' '}
                        <span className={p.connected ? 'text-emerald-400' : 'text-amber-400'}>
                          {p.connected ? 'Connected' : 'Offline'}
                        </span>
                        {p.isHost ? ' · Host' : p.ready ? ' · Ready' : ' · Waiting'}
                      </p>
                    </div>
                  </div>

                  {isHost && !isMe && (
                    <button
                      type="button"
                      onClick={() =>
                        onSendAction({
                          kind: 'host-remove-seat',
                          targetPlayerId: p.playerId,
                        }).catch((err) =>
                          onNotify({ type: 'error', title: 'Action failed', description: err.message })
                        )
                      }
                      aria-label={`Remove ${p.name}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-red-400 cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Lobby Footer Actions */}
        {isHost && room.status === 'lobby' && (
          <div className="space-y-2">
            <button
              type="button"
              disabled={room.presences.length < 2}
              data-testid="online-start-game-btn"
              onClick={() =>
                onSendAction({ kind: 'host-start-game' }).catch((err) =>
                  onNotify({ type: 'error', title: 'Cannot start table', description: err.message })
                )
              }
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#D4AF37] px-5 text-sm font-bold text-[#0B0D0E] disabled:opacity-45 cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>
                {room.presences.length < 2
                  ? 'Waiting for 2+ Players'
                  : `Start Online Table (${room.presences.length} Players)`}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onLeaveLocalView}
                className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
              >
                Dashboard
              </button>
              <button
                type="button"
                onClick={onEndRoom}
                className="min-h-[44px] rounded-xl border border-red-500/35 bg-red-500/10 text-xs font-semibold text-red-400 cursor-pointer"
              >
                Close Room
              </button>
            </div>
          </div>
        )}

        {!isHost && room.status === 'lobby' && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Waiting for <strong>{room.hostName}</strong> to start the table. Your device switches to
              the live poker table automatically once started.
            </p>
            <button
              type="button"
              onClick={onLeaveLocalView}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
            >
              Back to Dashboard
            </button>
          </div>
        )}

        {/* Host Invite Controls Bottom Sheet */}
        {isHost && (
          <MobileBottomSheet
            open={inviteSheetOpen}
            onClose={() => setInviteSheetOpen(false)}
            title="Invite & Code Controls"
            subtitle={room.roomName}
          >
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--text-primary)]">Room Code Controls</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="host-regenerate-code-btn"
                    onClick={() => onSendAction({ kind: 'host-regenerate-code' })}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>New Code</span>
                  </button>
                  <button
                    type="button"
                    data-testid="host-revoke-code-btn"
                    onClick={() =>
                      onSendAction({
                        kind: 'host-revoke-code',
                        revoked: !room.roomCodeRevoked,
                      })
                    }
                    className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                      room.roomCodeRevoked
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                    }`}
                  >
                    {room.roomCodeRevoked ? (
                      <Unlock className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    <span>{room.roomCodeRevoked ? 'Re-enable Code' : 'Revoke Code'}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                <p className="text-xs font-semibold text-[var(--text-primary)]">Private Invite Link</p>
                {!room.inviteRevoked && inviteUrl && (
                  <input
                    type="text"
                    readOnly
                    data-testid="online-invite-url"
                    value={inviteUrl}
                    onClick={(e) => e.currentTarget.select()}
                    className="w-full min-h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono-tabular text-xs text-[var(--text-primary)] select-all"
                  />
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onSendAction({ kind: 'host-regenerate-invite' })}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>New Link</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSendAction({ kind: 'host-revoke-invite', revoked: !room.inviteRevoked })
                    }
                    className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                      room.inviteRevoked
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                    }`}
                  >
                    <span>{room.inviteRevoked ? 'Re-enable Links' : 'Lock Invites'}</span>
                  </button>
                </div>
              </div>

              {credentials.hostRecoveryCode && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="flex items-center gap-1.5 text-[var(--text-muted)]">
                      <KeyRound className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Host Recovery Code</span>
                    </span>
                    <strong className="font-mono-tabular text-sm text-[var(--text-primary)] block mt-0.5">
                      {credentials.hostRecoveryCode}
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(credentials.hostRecoveryCode ?? '');
                        setCopiedRecovery(true);
                        setTimeout(() => setCopiedRecovery(false), 1800);
                      } catch {
                        // ignore
                      }
                    }}
                    className="min-h-[38px] rounded-lg border border-[#D4AF37]/40 px-3 text-xs font-semibold text-[var(--gold-accent)] cursor-pointer shrink-0"
                  >
                    {copiedRecovery ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
            </div>
          </MobileBottomSheet>
        )}

        {/* Table Rules Bottom Sheet */}
        <MobileBottomSheet
          open={rulesSheetOpen}
          onClose={() => setRulesSheetOpen(false)}
          title="Table Rules"
          subtitle={room.roomName}
        >
          <div className="space-y-4">
            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Format</dt>
                <dd className="font-semibold capitalize text-[var(--text-primary)]">
                  {room.config.bettingConfig.format.replace('-', ' ')}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Blinds</dt>
                <dd className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                  {formatChips(room.config.bettingConfig.smallBlind)} /{' '}
                  {formatChips(room.config.bettingConfig.bigBlind)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Ante</dt>
                <dd className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                  {formatChips(room.config.bettingConfig.ante)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Starting Stack</dt>
                <dd className="font-mono-tabular font-semibold text-[var(--gold-accent)]">
                  {formatChips(room.config.startingStack)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--text-secondary)] shrink-0">Rounds</dt>
                <dd className="text-right text-[var(--text-primary)]">
                  {room.config.bettingConfig.rounds.join(' → ')}
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-subtle)]">
              {room.config.denominations.map((c) => (
                <PokerChip
                  key={c.id}
                  value={c.value}
                  color={c.color}
                  accentColor={c.accentColor}
                  appearance={settings.chipAppearance}
                  size={30}
                />
              ))}
            </div>
          </div>
        </MobileBottomSheet>
      </div>
    );
  }

  // 2. JOIN PREVIEW VIEW
  if (subMode === 'join' && (activeInvite || verifiedRoomCode)) {
    const targetRoomId = activeInvite?.roomId || invitePreview?.roomId || '';
    const existingSaved = savedRooms.find((s) => s.roomId === targetRoomId);

    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onResetJoinState}
          className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Online Hub</span>
        </button>

        <section className="rounded-2xl border border-[#D4AF37]/35 bg-[var(--bg-surface)] p-4 space-y-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
              {verifiedRoomCode ? `Room Code ${verifiedRoomCode}` : 'Private Online Table Invite'}
            </p>
            <h1 className="mt-1 font-display text-xl font-bold text-[var(--text-primary)]">
              {previewLoading
                ? 'Checking Room Invite...'
                : invitePreview
                ? invitePreview.roomName
                : 'Unable to Open Invite'}
            </h1>
          </div>

          {previewError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 flex items-start gap-2.5 text-xs text-red-300">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{previewError}</span>
            </div>
          )}

          {invitePreview && (
            <>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-[var(--text-muted)] block">Host</span>
                  <strong className="text-[var(--text-primary)]">{invitePreview.hostName}</strong>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] block">Seats</span>
                  <strong className="font-mono-tabular text-[var(--text-primary)]">
                    {invitePreview.seatedCount} / {invitePreview.maxPlayers}
                  </strong>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] block">Blinds</span>
                  <strong className="font-mono-tabular text-[var(--text-primary)]">
                    {formatChips(invitePreview.smallBlind)} / {formatChips(invitePreview.bigBlind)}
                  </strong>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] block">Starting Stack</span>
                  <strong className="font-mono-tabular text-[var(--gold-accent)]">
                    {formatChips(invitePreview.startingStack)}
                  </strong>
                </div>
              </div>

              {existingSaved && invitePreview.status !== 'closed' && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 space-y-2.5">
                  <p className="text-xs font-semibold text-emerald-300">
                    Existing seat found for {existingSaved.playerName}
                  </p>
                  <button
                    type="button"
                    onClick={() => onReconnectSaved(existingSaved)}
                    className="w-full min-h-[44px] rounded-xl bg-emerald-600 text-xs font-bold text-white cursor-pointer"
                  >
                    Reconnect as {existingSaved.playerName}
                  </button>
                </div>
              )}

              {!invitePreview.canJoin ? (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-300">
                  {invitePreview.joinBlockedReason || 'Cannot join this table right now.'}
                </div>
              ) : (
                <form onSubmit={onJoinSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                      Your Display Name
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={28}
                      value={joinName}
                      onChange={(e) => setJoinName(e.target.value)}
                      placeholder="Enter your name..."
                      className="w-full min-h-[46px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
                      Seat Color
                    </label>
                    <div className="flex flex-wrap gap-2.5">
                      {PLAYER_AVATAR_COLORS.map((color) => (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setJoinColor(color)}
                          className={`w-9 h-9 rounded-full border-2 cursor-pointer ${
                            joinColor === color ? 'border-[#D4AF37] scale-110' : 'border-transparent'
                          }`}
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={joining || !joinName.trim()}
                    className="w-full min-h-[48px] rounded-2xl bg-[#D4AF37] text-sm font-bold text-[#0B0D0E] disabled:opacity-45 cursor-pointer"
                  >
                    {joining ? 'Joining Table...' : 'Join Online Table'}
                  </button>
                </form>
              )}
            </>
          )}
        </section>
      </div>
    );
  }

  // 3. CREATE ONLINE ROOM FORM
  if (subMode === 'create') {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setSubMode('hub')}
          className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Online Hub</span>
        </button>

        <form
          onSubmit={onCreateSubmit}
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-5"
        >
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
              Host Online Setup
            </p>
            <h1 className="mt-1 font-display text-xl font-bold text-[var(--text-primary)]">
              Create Private Online Table
            </h1>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Room Name
              </label>
              <input
                type="text"
                required
                maxLength={40}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                className="w-full min-h-[46px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Your Host Display Name
              </label>
              <input
                type="text"
                required
                maxLength={28}
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                className="w-full min-h-[46px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Table Capacity (2–8 Players)
            </label>
            <div className="grid grid-cols-7 gap-1.5">
              {[2, 3, 4, 5, 6, 7, 8].map((cap) => (
                <button
                  key={cap}
                  type="button"
                  onClick={() => setMaxPlayers(cap)}
                  className={`min-h-[44px] rounded-xl border font-mono-tabular text-xs font-bold cursor-pointer ${
                    maxPlayers === cap
                      ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0B0D0E]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                  }`}
                >
                  {cap}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
              Host Avatar Color
            </label>
            <div className="flex flex-wrap gap-2.5">
              {PLAYER_AVATAR_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setHostColor(color)}
                  className={`w-9 h-9 rounded-full border-2 cursor-pointer ${
                    hostColor === color ? 'border-[#D4AF37] scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Starting Chips Per Player
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {STACK_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setStartingStack(preset)}
                  className={`min-h-[42px] rounded-xl border font-mono-tabular text-xs font-bold cursor-pointer ${
                    startingStack === preset
                      ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0B0D0E]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                  }`}
                >
                  {formatChips(preset)}
                </button>
              ))}
            </div>
            <input
              type="number"
              min={10}
              value={startingStack}
              onChange={(e) => setStartingStack(Math.max(10, Number(e.target.value)))}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 font-mono-tabular text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Small Blind</label>
              <input
                type="number"
                min={0}
                value={smallBlind}
                onChange={(e) => setSmallBlind(Math.max(0, Number(e.target.value)))}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono-tabular text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Big Blind</label>
              <input
                type="number"
                min={0}
                value={bigBlind}
                onChange={(e) => setBigBlind(Math.max(0, Number(e.target.value)))}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono-tabular text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Ante</label>
              <input
                type="number"
                min={0}
                value={ante}
                onChange={(e) => setAnte(Math.max(0, Number(e.target.value)))}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono-tabular text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Betting Rules</label>
              <select
                value={bettingFormat}
                onChange={(e) => setBettingFormat(e.target.value as BettingFormat)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs"
              >
                <option value="no-limit">No-Limit</option>
                <option value="pot-limit">Pot-Limit</option>
                <option value="fixed-limit">Fixed-Limit</option>
                <option value="custom">Custom</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs text-[var(--text-secondary)]">
              Chip Bank Reserve Multiplier
            </label>
            <select
              value={bankMultiplier}
              onChange={(e) => setBankMultiplier(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs"
            >
              <option value={1}>1× Player Total</option>
              <option value={2}>2× Player Total</option>
              <option value={4}>4× Player Total</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1">
            {denominations.map((c) => (
              <PokerChip
                key={c.id}
                value={c.value}
                color={c.color}
                accentColor={c.accentColor}
                appearance={settings.chipAppearance}
                size={28}
              />
            ))}
          </div>

          {createError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
              {createError}
            </div>
          )}

          <button
            type="submit"
            disabled={creating}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#D4AF37] px-5 text-sm font-bold text-[#0B0D0E] disabled:opacity-50 cursor-pointer"
          >
            <Globe className="w-4 h-4" />
            <span>{creating ? 'Creating Room...' : 'Create Online Room'}</span>
          </button>
        </form>
      </div>
    );
  }

  // 4. ONLINE HUB (Create or Join)
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
            Remote Multiplayer
          </p>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            Online Table
          </h1>
        </div>
        <button
          type="button"
          onClick={onBackDashboard}
          className="min-h-[40px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
        >
          Dashboard
        </button>
      </div>

      {/* Host Create Felt Card */}
      <section className="rounded-3xl border border-[#D4AF37]/30 poker-felt-surface p-4 space-y-3 shadow-xl">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#E6C665]">
          <Crown className="w-3.5 h-3.5" />
          <span>Host a Private Table</span>
        </div>
        <h2 className="font-display text-lg font-bold text-[#F5F2EB]">
          Create Online Poker Room
        </h2>
        <p className="text-xs leading-relaxed text-[#E2DFD7]/80">
          Host 2–8 players across separate phones with live WebSocket chips, blinds, and pots.
        </p>
        <button
          type="button"
          data-testid="open-create-online-btn"
          onClick={() => setSubMode('create')}
          className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#D4AF37] px-5 text-sm font-bold text-[#0B0D0E] active:scale-[0.98] transition-transform cursor-pointer"
        >
          <Globe className="w-4 h-4" />
          <span>Create Online Table</span>
        </button>
      </section>

      {/* Join with Code or Invite Link Card */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
            {joinMethodTab === 'code' ? (
              <Hash className="w-4 h-4 text-[#D4AF37]" />
            ) : (
              <Link2 className="w-4 h-4 text-[#D4AF37]" />
            )}
            <span>Join Friends</span>
          </span>

          <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-xs">
            <button
              type="button"
              data-testid="tab-join-by-code"
              onClick={() => {
                setJoinMethodTab('code');
                setPreviewError('');
              }}
              className={`min-h-[34px] px-3 rounded-lg font-semibold cursor-pointer ${
                joinMethodTab === 'code'
                  ? 'bg-[#D4AF37] text-[#0B0D0E]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Code
            </button>
            <button
              type="button"
              data-testid="tab-join-by-link"
              onClick={() => {
                setJoinMethodTab('link');
                setCodeError('');
              }}
              className={`min-h-[34px] px-3 rounded-lg font-semibold cursor-pointer ${
                joinMethodTab === 'link'
                  ? 'bg-[#D4AF37] text-[#0B0D0E]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Link
            </button>
          </div>
        </div>

        {joinMethodTab === 'code' ? (
          <form onSubmit={onVerifyRoomCode} className="space-y-2.5">
            <input
              type="text"
              inputMode="text"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={6}
              data-testid="join-room-code-input"
              value={roomCodeInput}
              onChange={(e) => {
                const formatted = e.target.value
                  .replace(/[^A-Za-z0-9]/g, '')
                  .toUpperCase()
                  .slice(0, 6);
                setRoomCodeInput(formatted);
                if (codeError) setCodeError('');
              }}
              placeholder="AB7K92"
              className="w-full min-h-[50px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-center font-mono-tabular text-xl font-bold tracking-[0.28em] uppercase text-[var(--text-primary)] placeholder:tracking-[0.2em] placeholder:text-[var(--text-muted)]/50 focus:outline-none focus:border-[#D4AF37]"
            />
            {codeError && (
              <p
                data-testid="join-room-code-error"
                className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300"
              >
                {codeError}
              </p>
            )}
            <button
              type="submit"
              data-testid="join-room-code-btn"
              disabled={verifyingCode || roomCodeInput.length < 6}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 text-xs font-bold text-[#D4AF37] disabled:opacity-45 cursor-pointer"
            >
              {verifyingCode ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying Room...</span>
                </>
              ) : (
                <span>Join Room</span>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={onInspectManualInvite} className="space-y-2.5">
            <input
              type="text"
              value={inviteInput}
              onChange={(e) => {
                setInviteInput(e.target.value);
                if (previewError) setPreviewError('');
              }}
              placeholder="https://.../j/K7M9P2-x8Qp2L or K7M9P2-x8Qp2L"
              className="w-full min-h-[46px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#D4AF37]"
            />
            {previewError && <p className="text-xs text-red-400">{previewError}</p>}
            <button
              type="submit"
              disabled={!inviteInput.trim()}
              className="w-full min-h-[46px] rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 text-xs font-bold text-[#D4AF37] disabled:opacity-45 cursor-pointer"
            >
              Inspect Invite &amp; Join
            </button>
          </form>
        )}
      </section>

      {/* Saved Online Rooms on This Device */}
      {savedRooms.length > 0 && (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2.5">
          <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
            Saved Online Sessions
          </h2>
          <div className="divide-y divide-[var(--border-subtle)]">
            {savedRooms.slice(0, 5).map((item) => (
              <button
                key={item.roomId}
                type="button"
                onClick={() => onReconnectSaved(item)}
                className="w-full min-h-[56px] py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                    {item.roomName}
                  </p>
                  <p className="text-xs text-[var(--text-muted)] font-mono-tabular truncate">
                    {item.roomId} · {item.playerName}
                    {item.isHost ? ' (Host)' : ''}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-xl border border-[#D4AF37]/45 bg-[#D4AF37]/12 px-3 py-1.5 text-xs font-semibold text-[#D4AF37] shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Reconnect</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
