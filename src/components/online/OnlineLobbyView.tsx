import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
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
  OnlineCardMode,
  OnlineCreateRoomPayload,
  OnlineInvitePreview,
  OnlinePlayerCredentials,
  OnlineRoomPublicView,
} from '../../types/poker';
import {
  apiGetInvitePreview,
  apiVerifyRoomCode,
  buildInviteUrl,
  OnlineActionPayload,
  parseInviteInput,
  SocketConnectionStatus,
} from '../../services/onlineClient';
import { formatChips, generateId, PLAYER_AVATAR_COLORS } from '../../utils/format';
import { ToastPayload, ToastType } from '../ui/ConfirmDialog';
import { NumberStepperInput } from '../ui/NumberStepperInput';
import { PokerChip } from '../ui/PokerChip';
import { SelectDropdown } from '../ui/SelectDropdown';
import { useViewportOrientation } from '../../hooks/useViewportOrientation';
import { MobileOnlineLobbyView } from '../mobile/MobileOnlineLobbyView';


interface OnlineLobbyViewProps {
  settings: AppSettings;
  room: OnlineRoomPublicView | null;
  credentials: OnlinePlayerCredentials | null;
  socketStatus: SocketConnectionStatus;
  savedRooms: OnlinePlayerCredentials[];
  pendingInvite: { roomId: string; inviteToken: string } | null;
  onClearPendingInvite: () => void;
  onCreateRoom: (payload: OnlineCreateRoomPayload) => Promise<void>;
  onJoinRoom: (params: {
    roomId: string;
    inviteToken: string;
    playerName: string;
    avatarColor: string;
    clientAttemptId?: string;
  }) => Promise<void>;
  onJoinByCode: (params: {
    roomCode: string;
    playerName: string;
    avatarColor: string;
    clientAttemptId?: string;
  }) => Promise<void>;
  onReconnectSaved: (cred: OnlinePlayerCredentials) => Promise<void>;
  onRemoveSavedRoom?: (roomId: string) => void | Promise<void>;
  onSendAction: (payload: OnlineActionPayload) => Promise<void>;
  onLeaveLocalView: () => void;
  onEndRoom: () => void;
  onGoToTable: () => void;
  onBackDashboard: () => void;
  onNotify: (input: string | ToastPayload, type?: ToastType) => void;
  prefilledRoomCode?: string | null;
  onConsumePrefilledRoomCode?: () => void;
}

const STACK_PRESETS = [1000, 2500, 5000, 10000];

export const OnlineLobbyView: React.FC<OnlineLobbyViewProps> = ({
  settings,
  room,
  credentials,
  socketStatus,
  savedRooms,
  pendingInvite,
  onClearPendingInvite,
  onCreateRoom,
  onJoinRoom,
  onJoinByCode,
  onReconnectSaved,
  onRemoveSavedRoom,
  onSendAction,
  onLeaveLocalView,
  onEndRoom,
  onGoToTable,
  onBackDashboard,
  onNotify,
  prefilledRoomCode,
  onConsumePrefilledRoomCode,
}) => {
  const viewport = useViewportOrientation();
  const [subMode, setSubMode] = useState<'hub' | 'create' | 'join'>(
    pendingInvite ? 'join' : 'hub'
  );
  const [joinMethodTab, setJoinMethodTab] = useState<'code' | 'link'>('code');

  // Create form state
  const [roomName, setRoomName] = useState("Friday Night Hold'em");
  const [hostName, setHostName] = useState('');
  const [hostColor, setHostColor] = useState(PLAYER_AVATAR_COLORS[0]);
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [startingStack, setStartingStack] = useState(settings.defaultStartingStack);
  const [smallBlind, setSmallBlind] = useState(settings.defaultSmallBlind);
  const [bigBlind, setBigBlind] = useState(settings.defaultBigBlind);
  const [ante, setAnte] = useState(settings.defaultAnte);
  const [bettingFormat, setBettingFormat] = useState<BettingFormat>(
    settings.defaultBettingConfig.format
  );
  const [bankMultiplier, setBankMultiplier] = useState(1);
  const [cardMode, setCardMode] = useState<OnlineCardMode>('cards');
  const [denominations] = useState<ChipDenomination[]>(() =>
    structuredClone(settings.defaultDenominations)
  );
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Join form state (invite link or 6-char room code)
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [codeError, setCodeError] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [verifiedRoomCode, setVerifiedRoomCode] = useState<string | null>(null);

  const [inviteInput, setInviteInput] = useState('');
  const [activeInvite, setActiveInvite] = useState<{
    roomId: string;
    inviteToken: string;
  } | null>(pendingInvite);
  const [invitePreview, setInvitePreview] = useState<OnlineInvitePreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [joinName, setJoinName] = useState('');
  const [joinColor, setJoinColor] = useState(PLAYER_AVATAR_COLORS[2]);
  const [joining, setJoining] = useState(false);
  const [joinAttemptId, setJoinAttemptId] = useState(() => generateId('join'));

  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (pendingInvite) {
      setVerifiedRoomCode(null);
      setActiveInvite(pendingInvite);
      setSubMode('join');
    }
  }, [pendingInvite]);

  useEffect(() => {
    if (!activeInvite || room) return;
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError('');
    apiGetInvitePreview(activeInvite.roomId, activeInvite.inviteToken)
      .then(({ preview }) => {
        if (cancelled) return;
        setInvitePreview(preview);
        setPreviewLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setInvitePreview(null);
        setPreviewError(err instanceof Error ? err.message : 'Invalid invite link.');
        setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeInvite, room]);

  const handleInspectManualInvite = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInviteInput(inviteInput);
    if (!parsed) {
      setPreviewError('Paste a CHIPORA invite link or code (e.g. K7M9P2-x8Qp2L).');
      return;
    }
    setVerifiedRoomCode(null);
    setJoinAttemptId(generateId('join'));
    setActiveInvite(parsed);
    setSubMode('join');
  };

  const handleVerifyRoomCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = roomCodeInput.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
    if (cleaned.length !== 6) {
      setCodeError('Enter the complete 6-character room code (e.g. AB7K92).');
      return;
    }
    if (/[OI01L]/.test(cleaned)) {
      setCodeError('Invalid room code. Codes do not use O/0, I/1, or L.');
      return;
    }
    setCodeError('');
    setVerifyingCode(true);
    try {
      const { preview } = await apiVerifyRoomCode(cleaned);
      setActiveInvite(null);
      setVerifiedRoomCode(cleaned);
      setInvitePreview(preview);
      setPreviewError('');
      setJoinAttemptId(generateId('join'));
      setSubMode('join');
    } catch (err) {
      setCodeError(
        err instanceof Error ? err.message : 'Unable to verify room code. Check your connection.'
      );
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedHostName = hostName.trim();
    if (!trimmedHostName) {
      setCreateError('Please enter your name before creating a table.');
      return;
    }
    setCreateError('');
    setCreating(true);
    try {
      await onCreateRoom({
        hostName: trimmedHostName,
        hostAvatarColor: hostColor,
        roomName,
        maxPlayers,
        startingStack,
        bankReserveMultiplier: bankMultiplier,
        denominations,
        cardMode,
        bettingConfig: {
          ...settings.defaultBettingConfig,
          format: bettingFormat,
          smallBlind,
          bigBlind: Math.max(smallBlind, bigBlind),
          ante,
          fixedBetSmall: Math.max(1, bigBlind || 20),
          fixedBetBig: Math.max(2, (bigBlind || 20) * 2),
          minRaiseIncrement: Math.max(1, bigBlind || 20),
        },
      });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create online room.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInvite && !verifiedRoomCode) return;
    setPreviewError('');
    setJoining(true);
    try {
      if (verifiedRoomCode) {
        await onJoinByCode({
          roomCode: verifiedRoomCode,
          playerName: joinName,
          avatarColor: joinColor,
          clientAttemptId: joinAttemptId,
        });
      } else if (activeInvite) {
        await onJoinRoom({
          roomId: activeInvite.roomId,
          inviteToken: activeInvite.inviteToken,
          playerName: joinName,
          avatarColor: joinColor,
          clientAttemptId: joinAttemptId,
        });
      }
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Could not join room.');
    } finally {
      setJoining(false);
    }
  };

  const resetJoinState = () => {
    onClearPendingInvite();
    setActiveInvite(null);
    setVerifiedRoomCode(null);
    setInvitePreview(null);
    setPreviewError('');
    setSubMode('hub');
  };

  useEffect(() => {
    if (!prefilledRoomCode || room) return;
    const cleaned = prefilledRoomCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
    onConsumePrefilledRoomCode?.();
    if (!cleaned) return;
    setJoinMethodTab('code');
    setRoomCodeInput(cleaned);
    setSubMode('hub');
    if (cleaned.length === 6 && !/[OI01L]/.test(cleaned)) {
      setCodeError('');
      setVerifyingCode(true);
      apiVerifyRoomCode(cleaned)
        .then(({ preview }) => {
          setActiveInvite(null);
          setVerifiedRoomCode(cleaned);
          setInvitePreview(preview);
          setPreviewError('');
          setJoinAttemptId(generateId('join'));
          setSubMode('join');
        })
        .catch((err) => {
          setCodeError(
            err instanceof Error ? err.message : 'Unable to verify room code. Check your connection.'
          );
        })
        .finally(() => {
          setVerifyingCode(false);
        });
    }
  }, [prefilledRoomCode, room, onConsumePrefilledRoomCode]);

  if (viewport.isMobile) {
    return (
      <MobileOnlineLobbyView
        settings={settings}
        room={room}
        credentials={credentials}
        socketStatus={socketStatus}
        savedRooms={savedRooms}
        subMode={subMode}
        setSubMode={setSubMode}
        joinMethodTab={joinMethodTab}
        setJoinMethodTab={setJoinMethodTab}
        roomName={roomName}
        setRoomName={setRoomName}
        hostName={hostName}
        setHostName={setHostName}
        hostColor={hostColor}
        setHostColor={setHostColor}
        maxPlayers={maxPlayers}
        setMaxPlayers={setMaxPlayers}
        startingStack={startingStack}
        setStartingStack={setStartingStack}
        smallBlind={smallBlind}
        setSmallBlind={setSmallBlind}
        bigBlind={bigBlind}
        setBigBlind={setBigBlind}
        ante={ante}
        setAnte={setAnte}
        bettingFormat={bettingFormat}
        setBettingFormat={setBettingFormat}
        bankMultiplier={bankMultiplier}
        setBankMultiplier={setBankMultiplier}
        cardMode={cardMode}
        setCardMode={setCardMode}
        denominations={denominations}
        creating={creating}
        createError={createError}
        onCreateSubmit={handleCreateSubmit}
        roomCodeInput={roomCodeInput}
        setRoomCodeInput={setRoomCodeInput}
        codeError={codeError}
        setCodeError={setCodeError}
        verifyingCode={verifyingCode}
        verifiedRoomCode={verifiedRoomCode}
        inviteInput={inviteInput}
        setInviteInput={setInviteInput}
        activeInvite={activeInvite}
        invitePreview={invitePreview}
        previewLoading={previewLoading}
        previewError={previewError}
        setPreviewError={setPreviewError}
        joinName={joinName}
        setJoinName={setJoinName}
        joinColor={joinColor}
        setJoinColor={setJoinColor}
        joining={joining}
        onVerifyRoomCode={handleVerifyRoomCode}
        onInspectManualInvite={handleInspectManualInvite}
        onJoinSubmit={handleJoinSubmit}
        onResetJoinState={resetJoinState}
        onReconnectSaved={onReconnectSaved}
        onRemoveSavedRoom={onRemoveSavedRoom}
        onSendAction={onSendAction}
        onLeaveLocalView={onLeaveLocalView}
        onEndRoom={onEndRoom}
        onGoToTable={onGoToTable}
        onBackDashboard={onBackDashboard}
        onNotify={onNotify}
      />
    );
  }

  // ACTIVE LOBBY / WAITING ROOM VIEW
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
            text: `Join my private CHIPORA poker table${room.roomCode && !room.roomCodeRevoked ? ` (Code: ${room.roomCode})` : ''} — ${formatChips(room.config.bettingConfig.smallBlind)}/${formatChips(room.config.bettingConfig.bigBlind)} blinds.`,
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
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
                <Globe className="w-3 h-3" />
                <span>ONLINE LOBBY</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 text-xs font-medium ${
                  socketStatus === 'connected'
                    ? 'text-emerald-400'
                    : socketStatus === 'reconnecting'
                    ? 'text-amber-400'
                    : 'text-red-400'
                }`}
              >
                {socketStatus === 'connected' ? (
                  <Wifi className="w-3.5 h-3.5" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5" />
                )}
                <span className="capitalize">{socketStatus}</span>
              </span>
            </div>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
              {room.roomName}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] font-mono-tabular flex flex-wrap items-center gap-1">
              <span className="inline-flex items-center gap-1">
                <span>{room.hostName}</span>
                <Crown className="w-3 h-3 text-[var(--gold-accent)]" aria-label="Room host" />
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {room.presences.length}/{room.maxPlayers} players ·{' '}
                {availableSeats} {availableSeats === 1 ? 'seat' : 'seats'} open
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {room.status === 'playing' || room.status === 'paused' ? (
              <button
                type="button"
                onClick={onGoToTable}
                className="luxury-gold-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Enter Live Table</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onLeaveLocalView}
              className="rounded-lg border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Back to Dashboard
            </button>
          </div>
        </div>

        {/* Invite & Room Code Sharing Card (Host sees Room Code + Private Invite Link controls) */}
        {isHost && (
          <div className="rounded-2xl border border-[var(--gold-accent)]/35 bg-[var(--bg-surface)] celestial-prism-border p-5 space-y-5">
            {/* 6-Character Room Code */}
            <div className="space-y-3 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Hash className="w-4 h-4 text-[var(--gold-accent)]" />
                    <span>Room Code</span>
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Share this 6-character code so players can join from the Online Table screen.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="host-regenerate-code-btn"
                    onClick={() => onSendAction({ kind: 'host-regenerate-code' })}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--gold-accent)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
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
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                      room.roomCodeRevoked
                        ? 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10'
                        : 'border-amber-500/40 text-amber-400 bg-amber-500/10'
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

              {room.roomCodeRevoked ? (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
                  Room code joining is currently revoked by the host. Click &ldquo;Re-enable Code&rdquo; or generate a New Code to allow room-code entry.
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <div
                    data-testid="host-room-code-display"
                    className="flex-1 rounded-xl border border-[var(--gold-accent)]/30 bg-[var(--bg-canvas)] px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <span className="text-[11px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
                      Active Code
                    </span>
                    <strong className="font-mono-tabular text-xl sm:text-2xl font-bold tracking-[0.26em] text-[var(--gold-accent)] select-all">
                      {room.roomCode || '------'}
                    </strong>
                  </div>
                  <button
                    type="button"
                    data-testid="host-copy-code-btn"
                    onClick={handleCopyRoomCode}
                    className="luxury-gold-btn inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-bold cursor-pointer shrink-0"
                  >
                    {copiedRoomCode ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedRoomCode ? 'Copied Code' : 'Copy Code'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Private Invite Link */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-[var(--gold-accent)]" />
                    <span>Private Invite Link</span>
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Or send this direct link so friends open straight into the table.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSendAction({ kind: 'host-regenerate-invite' })}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--gold-accent)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>New Link</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSendAction({ kind: 'host-revoke-invite', revoked: !room.inviteRevoked })
                    }
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                      room.inviteRevoked
                        ? 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10'
                        : 'border-amber-500/40 text-amber-400 bg-amber-500/10'
                    }`}
                  >
                    <span>{room.inviteRevoked ? 'Re-enable Invites' : 'Lock Invites'}</span>
                  </button>
                </div>
              </div>

              {room.inviteRevoked ? (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
                  Invite links are currently locked by the host. Click &ldquo;Re-enable Invites&rdquo; or
                  generate a New Link to invite via URL.
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    readOnly
                    data-testid="online-invite-url"
                    value={inviteUrl}
                    onClick={(e) => e.currentTarget.select()}
                    className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-xs text-[var(--text-primary)] select-all"
                  />
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--gold-accent)]/50 bg-[var(--gold-accent)]/15 px-4 py-2 text-xs font-bold text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/25 cursor-pointer shrink-0"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleShareInvite}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--gold-accent)] cursor-pointer shrink-0"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[var(--gold-accent)]" />
                    <span>Share Invite Link</span>
                  </button>
                </div>
              )}
            </div>

            {credentials.hostRecoveryCode && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                  <KeyRound className="w-4 h-4 text-[var(--gold-accent)] shrink-0" />
                  <span>
                    Host Recovery Code:{' '}
                    <strong className="font-mono-tabular text-[var(--text-primary)]">
                      {credentials.hostRecoveryCode}
                    </strong>{' '}
                    <span className="text-[var(--text-muted)]">
                      (share only with a trusted backup host)
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(credentials.hostRecoveryCode ?? '');
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 1800);
                    } catch {
                      // ignore
                    }
                  }}
                  className="text-xs font-medium text-[var(--gold-accent)] hover:underline cursor-pointer"
                >
                  {copiedCode ? 'Copied' : 'Copy Code'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Table Configuration & Seated Players */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-2xl luxury-card celestial-prism-border p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[var(--gold-accent)]" />
                  <span>
                    Seated Players ({room.presences.length} / {room.maxPlayers})
                  </span>
                </h2>
                <p className="text-[11px] font-mono-tabular text-[var(--text-muted)] mt-0.5">
                  Available Seats: {availableSeats} of {room.maxPlayers}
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
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    myPresence.ready
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'luxury-gold-btn'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{myPresence.ready ? 'Ready' : 'Mark Ready'}</span>
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {room.presences.map((p) => {
                const isMe = p.playerId === credentials.playerId;
                return (
                  <div
                    key={p.playerId}
                    className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 ${
                      isMe
                        ? 'border-[var(--gold-accent)]/60 bg-[var(--gold-accent)]/8'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                        style={{ backgroundColor: p.avatarColor }}
                      >
                        {p.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                            {p.name}
                          </span>
                          {p.isHost && (
                            <Crown
                              className="w-3.5 h-3.5 text-[var(--gold-accent)] shrink-0"
                              aria-label="Room host"
                            />
                          )}
                          {isMe && (
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--gold-accent)]">
                              (You)
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                          Seat {p.seatIndex + 1} · Starting stack{' '}
                          {formatChips(room.config.startingStack)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-medium ${
                          p.connected ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {p.connected ? 'Connected' : 'Offline'}
                      </span>
                      {room.status === 'lobby' && (
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                            p.ready || p.isHost
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-400'
                              : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          {p.isHost || p.ready ? 'Ready' : 'Waiting'}
                        </span>
                      )}
                      {isHost && p.playerId !== credentials.playerId && (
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
                          title="Remove player"
                          className="p-1 rounded text-[var(--text-muted)] hover:text-red-400 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {isHost && room.status === 'lobby' && (
              <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={onEndRoom}
                  className="rounded-lg border border-red-500/35 px-3.5 py-2 text-xs font-medium text-red-400 hover:bg-red-500/10 cursor-pointer"
                >
                  Close Room
                </button>
                <button
                  type="button"
                  disabled={room.presences.length < 2}
                  data-testid="online-start-game-btn"
                  onClick={() =>
                    onSendAction({ kind: 'host-start-game' }).catch((err) =>
                      onNotify({ type: 'error', title: 'Cannot start table', description: err.message })
                    )
                  }
                  className="luxury-gold-btn inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-bold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>
                    {room.presences.length < 2
                      ? 'Waiting for 2+ Players'
                      : `Start Online Table (${room.presences.length} Players)`}
                  </span>
                </button>
              </div>
            )}

            {!isHost && room.status === 'lobby' && (
              <p className="pt-2 text-xs text-[var(--text-secondary)]">
                Waiting for <strong>{room.hostName}</strong> to start the table. Your screen will
                switch to the live poker table automatically once started.
              </p>
            )}
          </div>

          <div className="lg:col-span-5 rounded-2xl luxury-card celestial-prism-border p-5 space-y-4 text-sm">
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              Table Rules
            </h2>
            <dl className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-secondary)]">Table Mode</dt>
                <dd className="font-semibold text-[var(--gold-accent)]">
                  {(room.config.cardMode ?? 'coins-only') === 'cards'
                    ? "With Cards (Hold'em)"
                    : 'Only Virtual Coins'}
                </dd>
              </div>
              {isHost && room.status === 'lobby' && (
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    data-testid="lobby-mode-cards-btn"
                    onClick={() =>
                      onSendAction({ kind: 'host-set-card-mode', cardMode: 'cards' }).catch(
                        (err) =>
                          onNotify({
                            type: 'error',
                            title: 'Mode update failed',
                            description: err.message,
                          })
                      )
                    }
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                      (room.config.cardMode ?? 'coins-only') === 'cards'
                        ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)] text-[var(--accent-ink)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    With Cards
                  </button>
                  <button
                    type="button"
                    data-testid="lobby-mode-coins-btn"
                    onClick={() =>
                      onSendAction({ kind: 'host-set-card-mode', cardMode: 'coins-only' }).catch(
                        (err) =>
                          onNotify({
                            type: 'error',
                            title: 'Mode update failed',
                            description: err.message,
                          })
                      )
                    }
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                      (room.config.cardMode ?? 'coins-only') === 'coins-only'
                        ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)] text-[var(--accent-ink)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Only Virtual Coins
                  </button>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Betting Rules</dt>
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
                <dt className="text-[var(--text-secondary)] shrink-0">Betting Rounds</dt>
                <dd className="text-right text-[var(--text-primary)]">
                  {room.config.bettingConfig.rounds.join(' → ')}
                </dd>
              </div>
            </dl>
            <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap gap-2">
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
            <div className="rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 text-[11px] text-[var(--text-secondary)]">
              {(room.config.cardMode ?? 'coins-only') === 'cards'
                ? 'CHIPORA deals private hole cards to each player device, reveals Flop, Turn, and River cards in real time, and highlights winning hands at Showdown.'
                : 'Deal physical cards live (or via video call). CHIPORA synchronizes chips, drag-and-drop betting, side pots, and payouts across every player’s device.'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // JOIN PREVIEW VIEW (Invite link OR verified 6-character Room Code)
  if (subMode === 'join' && (activeInvite || verifiedRoomCode)) {
    const targetRoomId = activeInvite?.roomId || invitePreview?.roomId || '';
    const existingSaved = savedRooms.find((s) => s.roomId === targetRoomId);

    return (
      <div className="max-w-xl mx-auto space-y-6">
        <button
          type="button"
          onClick={() => {
            onClearPendingInvite();
            setActiveInvite(null);
            setVerifiedRoomCode(null);
            setInvitePreview(null);
            setPreviewError('');
            setSubMode('hub');
          }}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Online Table Hub</span>
        </button>

        <div className="rounded-2xl border border-[var(--gold-accent)]/35 bg-[var(--bg-surface)] celestial-prism-border p-6 space-y-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--gold-accent)]">
              {verifiedRoomCode ? `Room Code ${verifiedRoomCode}` : 'Private Online Table Invite'}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-[var(--text-primary)]">
              {previewLoading
                ? 'Checking Room Invite...'
                : invitePreview
                ? invitePreview.roomName
                : 'Unable to Open Invite'}
            </h1>
          </div>

          {previewError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 flex items-start gap-2.5 text-xs text-red-300">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{previewError}</span>
            </div>
          )}

          {invitePreview && (
            <>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-[var(--text-muted)] block">Host</span>
                  <strong className="text-[var(--text-primary)]">{invitePreview.hostName}</strong>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] block">Seats</span>
                  <strong className="font-mono-tabular text-[var(--text-primary)]">
                    {invitePreview.seatedCount} / {invitePreview.maxPlayers} players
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
                <div className="col-span-2 pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between">
                  <span className="text-[var(--text-muted)]">Table Mode</span>
                  <strong className="text-[var(--gold-accent)]">
                    {(invitePreview.cardMode ?? 'coins-only') === 'cards'
                      ? "With Cards (Texas Hold'em)"
                      : 'Only Virtual Coins'}
                  </strong>
                </div>
                {invitePreview.seatedNames.length > 0 && (
                  <div className="col-span-2 pt-2 border-t border-[var(--border-subtle)]">
                    <span className="text-[var(--text-muted)] block mb-1">Currently Seated</span>
                    <span className="text-[var(--text-primary)]">
                      {invitePreview.seatedNames.join(' · ')}
                    </span>
                  </div>
                )}
              </div>

              {existingSaved && invitePreview.status !== 'closed' && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs">
                    <p className="font-semibold text-emerald-300">
                      Existing seat found for {existingSaved.playerName}
                    </p>
                    <p className="text-emerald-200/80">
                      Reconnect to your previous seat and chip stack instead of joining twice.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onReconnectSaved(existingSaved)}
                    className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer"
                  >
                    Reconnect as {existingSaved.playerName}
                  </button>
                </div>
              )}

              {!invitePreview.canJoin ? (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-300">
                  {invitePreview.joinBlockedReason || 'Cannot join this table right now.'}
                </div>
              ) : (
                <form onSubmit={handleJoinSubmit} className="space-y-4">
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
                      placeholder="Enter your name for the table..."
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--gold-accent)]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                      Seat Color
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {PLAYER_AVATAR_COLORS.map((color) => (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setJoinColor(color)}
                          className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                            joinColor === color ? 'border-[var(--gold-accent)] scale-110' : 'border-transparent'
                          }`}
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={joining || !joinName.trim()}
                    className="luxury-gold-btn w-full rounded-lg px-5 py-3 text-sm font-bold disabled:opacity-45 cursor-pointer"
                  >
                    {joining ? 'Joining Table...' : 'Join Online Table'}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // CREATE ONLINE ROOM FORM
  if (subMode === 'create') {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <button
          type="button"
          onClick={() => setSubMode('hub')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Online Table Hub</span>
        </button>

        <form
          onSubmit={handleCreateSubmit}
          className="rounded-2xl luxury-card celestial-prism-border p-6 space-y-6"
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--gold-accent)]">
              Remote Multiplayer · Host Setup
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-[var(--text-primary)]">
              Create Private Online Table
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Generate a private room ID and invite link for 2 to 8 players across separate devices.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Room Name
              </label>
              <input
                type="text"
                required
                maxLength={40}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--gold-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Your Name
              </label>
              <input
                type="text"
                required
                maxLength={28}
                placeholder="Enter your name"
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--gold-accent)]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Online Table Mode
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                data-testid="create-mode-cards-btn"
                onClick={() => setCardMode('cards')}
                className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                  cardMode === 'cards'
                    ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)]/12'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--gold-accent)]/45'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--text-primary)]">
                    With Cards (Texas Hold&apos;em)
                  </span>
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      cardMode === 'cards'
                        ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)]'
                        : 'border-[var(--border-subtle)]'
                    }`}
                  >
                    {cardMode === 'cards' && <Check className="w-2.5 h-2.5 text-[var(--accent-ink)]" />}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  Deals private hole cards and Flop, Turn &amp; River cards across every player&apos;s screen.
                </p>
              </button>

              <button
                type="button"
                data-testid="create-mode-coins-btn"
                onClick={() => setCardMode('coins-only')}
                className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                  cardMode === 'coins-only'
                    ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)]/12'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--gold-accent)]/45'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--text-primary)]">
                    Only Virtual Coins
                  </span>
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      cardMode === 'coins-only'
                        ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)]'
                        : 'border-[var(--border-subtle)]'
                    }`}
                  >
                    {cardMode === 'coins-only' && <Check className="w-2.5 h-2.5 text-[var(--accent-ink)]" />}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  Use physical cards at your table or video call — CHIPORA manages chips, blinds &amp; pots.
                </p>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Table Capacity (2–8 Players)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[2, 3, 4, 5, 6, 7, 8].map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    onClick={() => setMaxPlayers(cap)}
                    className={`px-3 py-1.5 rounded-lg border font-mono-tabular text-xs font-bold cursor-pointer ${
                      maxPlayers === cap
                        ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)] text-[var(--accent-ink)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                    }`}
                  >
                    {cap}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Your Avatar Color
              </label>
              <div className="flex flex-wrap gap-2 pt-1">
                {PLAYER_AVATAR_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setHostColor(color)}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                      hostColor === color ? 'border-[var(--gold-accent)] scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Starting Chips Per Player
            </label>
            <div className="flex flex-wrap gap-2 items-center">
              {STACK_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setStartingStack(preset)}
                  className={`rounded-lg border px-3.5 py-2 font-mono-tabular text-xs font-bold cursor-pointer ${
                    startingStack === preset
                      ? 'border-[var(--gold-accent)] bg-[var(--gold-accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                  }`}
                >
                  {formatChips(preset)}
                </button>
              ))}
              <NumberStepperInput
                min={10}
                step={100}
                ariaLabel="Starting Chips Per Player"
                value={startingStack}
                onChange={(val) => setStartingStack(Math.max(10, val))}
                className="w-36"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Small Blind</label>
              <NumberStepperInput
                min={0}
                step={5}
                ariaLabel="Small Blind"
                value={smallBlind}
                onChange={(val) => setSmallBlind(Math.max(0, val))}
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Big Blind</label>
              <NumberStepperInput
                min={0}
                step={10}
                ariaLabel="Big Blind"
                value={bigBlind}
                onChange={(val) => setBigBlind(Math.max(0, val))}
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Ante</label>
              <NumberStepperInput
                min={0}
                step={5}
                ariaLabel="Ante"
                value={ante}
                onChange={(val) => setAnte(Math.max(0, val))}
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Betting Rules</label>
              <SelectDropdown<BettingFormat>
                ariaLabel="Betting Rules"
                value={bettingFormat}
                onChange={setBettingFormat}
                options={[
                  { value: 'no-limit', label: 'No-Limit' },
                  { value: 'pot-limit', label: 'Pot-Limit' },
                  { value: 'fixed-limit', label: 'Fixed-Limit' },
                  { value: 'custom', label: 'Custom' },
                ]}
                size="sm"
                triggerClassName="min-h-[38px] rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs">
            <span className="text-[var(--text-secondary)]">
              Chip Bank Reserve Multiplier (for Make Change &amp; Rebuys)
            </span>
            <SelectDropdown<number>
              ariaLabel="Chip Bank Reserve Multiplier"
              value={bankMultiplier}
              onChange={setBankMultiplier}
              options={[
                { value: 1, label: '1× Player Total' },
                { value: 2, label: '2× Player Total' },
                { value: 4, label: '4× Player Total' },
              ]}
              size="sm"
              align="right"
              className="min-w-[168px]"
              triggerClassName="bg-[var(--bg-surface)] rounded-lg"
            />
          </div>

          {createError && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
              {createError}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => setSubMode('hub')}
              className="rounded-lg border border-[var(--border-subtle)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="luxury-gold-btn inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-bold disabled:opacity-50 cursor-pointer"
            >
              <Globe className="w-4 h-4" />
              <span>{creating ? 'Creating Room...' : 'Create Online Room'}</span>
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ONLINE TABLE HUB (Create or Join)
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--gold-accent)]">
            CHIPORA · Phase 2
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
            Online Multiplayer Table
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Host a synchronized private poker room for 2–8 remote friends, or join an invite link.
            Local single-device tables remain completely separate.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackDashboard}
          className="rounded-lg border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          Back to Dashboard
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-[var(--gold-accent)]/35 poker-felt-surface celestial-prism-border p-6 flex flex-col justify-between gap-5 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.85)]">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--gold-bright)]">
              <Crown className="w-3.5 h-3.5" />
              <span>Host a Room</span>
            </span>
            <h2 className="font-display text-xl font-bold text-[#F6F3EC]">
              Create Private Online Game
            </h2>
            <p className="text-xs leading-relaxed text-[#E2DFD7]/82">
              Set blinds, starting stacks, chip denominations, and invite up to 7 friends using a
              private shareable link.
            </p>
          </div>
          <button
            type="button"
            data-testid="open-create-online-btn"
            onClick={() => setSubMode('create')}
            className="luxury-gold-btn w-full inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold cursor-pointer"
          >
            <Globe className="w-4 h-4" />
            <span>Create Online Table</span>
          </button>
        </div>

        <div className="luxury-card celestial-prism-border rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--gold-accent)]">
                {joinMethodTab === 'code' ? (
                  <Hash className="w-3.5 h-3.5" />
                ) : (
                  <Link2 className="w-3.5 h-3.5" />
                )}
                <span>Join Friends</span>
              </span>
              <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-[11px]">
                <button
                  type="button"
                  data-testid="tab-join-by-code"
                  onClick={() => {
                    setJoinMethodTab('code');
                    setPreviewError('');
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                    joinMethodTab === 'code'
                      ? 'bg-[var(--gold-accent)] text-[var(--accent-ink)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Room Code
                </button>
                <button
                  type="button"
                  data-testid="tab-join-by-link"
                  onClick={() => {
                    setJoinMethodTab('link');
                    setCodeError('');
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                    joinMethodTab === 'link'
                      ? 'bg-[var(--gold-accent)] text-[var(--accent-ink)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Invite Link
                </button>
              </div>
            </div>

            {joinMethodTab === 'code' ? (
              <>
                <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                  Join with Code
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Enter the 6-character room code shared by your host (for example{' '}
                  <code className="font-mono-tabular text-[var(--gold-accent)]">AB7K92</code>).
                </p>
              </>
            ) : (
              <>
                <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                  Join via Invite Link
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Paste the invite link or short link code (
                  <code className="font-mono-tabular">XXXXXX-YYYYYY</code>) shared by your host.
                </p>
              </>
            )}
          </div>

          {joinMethodTab === 'code' ? (
            <form onSubmit={handleVerifyRoomCode} className="space-y-2.5">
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
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 text-center font-mono-tabular text-lg font-bold tracking-[0.28em] uppercase text-[var(--text-primary)] placeholder:tracking-[0.2em] placeholder:text-[var(--text-muted)]/50 focus:outline-none focus:border-[var(--gold-accent)]"
              />
              {codeError && (
                <p
                  data-testid="join-room-code-error"
                  className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300"
                >
                  {codeError}
                </p>
              )}
              <button
                type="submit"
                data-testid="join-room-code-btn"
                disabled={verifyingCode || roomCodeInput.length < 6}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--gold-accent)]/50 bg-[var(--gold-accent)]/15 px-4 py-2.5 text-xs font-bold text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/25 disabled:opacity-45 cursor-pointer"
              >
                {verifyingCode ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Verifying Room...</span>
                  </>
                ) : (
                  <span>Join Room</span>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleInspectManualInvite} className="space-y-2.5">
              <input
                type="text"
                value={inviteInput}
                onChange={(e) => {
                  setInviteInput(e.target.value);
                  if (previewError) setPreviewError('');
                }}
                placeholder="https://.../j/K7M9P2-x8Qp2L or K7M9P2-x8Qp2L"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--gold-accent)]"
              />
              {previewError && <p className="text-xs text-red-400">{previewError}</p>}
              <button
                type="submit"
                disabled={!inviteInput.trim()}
                className="w-full rounded-lg border border-[var(--gold-accent)]/50 bg-[var(--gold-accent)]/15 px-4 py-2.5 text-xs font-bold text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/25 disabled:opacity-45 cursor-pointer"
              >
                Inspect Invite &amp; Join
              </button>
            </form>
          )}
        </div>
      </div>

      {savedRooms.length > 0 && (
        <div className="rounded-2xl luxury-card celestial-prism-border p-5 space-y-3">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              Saved Online Sessions
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Rejoin an active table on this device if you refreshed or lost connection.
            </p>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {savedRooms.slice(0, 5).map((item) => (
              <div
                key={item.roomId}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
              >
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">{item.roomName}</p>
                  <p className="text-xs text-[var(--text-muted)] font-mono-tabular flex items-center gap-1 flex-wrap">
                    <span>{item.roomId} · Seated as {item.playerName}</span>
                    {item.isHost && (
                      <Crown className="w-3 h-3 text-[var(--gold-accent)] shrink-0" aria-label="Room host" />
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onReconnectSaved(item)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--gold-accent)]/45 bg-[var(--gold-accent)]/12 px-3 py-1.5 text-xs font-semibold text-[var(--gold-accent)] hover:bg-[var(--gold-accent)]/22 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Reconnect</span>
                  </button>
                  {onRemoveSavedRoom && (
                    <button
                      type="button"
                      onClick={() => onRemoveSavedRoom(item.roomId)}
                      aria-label={`Remove saved session ${item.roomName}`}
                      title="Remove saved session"
                      className="inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-muted)] hover:text-red-400 hover:border-red-400/40 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
