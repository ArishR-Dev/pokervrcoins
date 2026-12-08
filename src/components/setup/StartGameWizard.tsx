import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Play,
  Plus,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  ActiveGame,
  AppSettings,
  BettingConfig,
  BettingFormat,
  ChipDenomination,
  CURRENT_GAME_SCHEMA_VERSION,
  PlayerProfile,
} from '../../types/poker';
import {
  buildBalancedStartingInventory,
  buildBankReserveInventory,
  computeInventoryTotal,
  createEmptyInventory,
} from '../../engine/chipInventory';
import { formatChips, generateId, PLAYER_AVATAR_COLORS } from '../../utils/format';
import { PokerChip } from '../ui/PokerChip';

interface StartGameWizardProps {
  players: PlayerProfile[];
  settings: AppSettings;
  onAddPlayerInline: (name: string, color: string) => PlayerProfile;
  onStartGame: (game: ActiveGame) => void;
  onCancel: () => void;
}

const STACK_PRESETS = [1000, 2500, 5000, 10000];

const STEP_TITLES = [
  'Select Players',
  'Chip Setup',
  'Betting Configuration',
  'Review & Launch',
];

export const StartGameWizard: React.FC<StartGameWizardProps> = ({
  players,
  settings,
  onAddPlayerInline,
  onStartGame,
  onCancel,
}) => {
  const [step, setStep] = useState(0);

  // Step 1: Players
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [inlineName, setInlineName] = useState('');
  const [inlineError, setInlineError] = useState('');

  // Step 2: Chips & Blinds
  const [startingStack, setStartingStack] = useState<number>(settings.defaultStartingStack);
  const [customStackMode, setCustomStackMode] = useState<boolean>(
    !STACK_PRESETS.includes(settings.defaultStartingStack)
  );
  const [bankReserveMultiplier, setBankReserveMultiplier] = useState<number>(1);
  const [denominations, setDenominations] = useState<ChipDenomination[]>(
    () => structuredClone(settings.defaultDenominations)
  );
  const [smallBlind, setSmallBlind] = useState<number>(settings.defaultSmallBlind);
  const [bigBlind, setBigBlind] = useState<number>(settings.defaultBigBlind);
  const [ante, setAnte] = useState<number>(settings.defaultAnte);

  const [newChipValue, setNewChipValue] = useState<string>('2500');
  const [newChipColor, setNewChipColor] = useState<string>('#0F766E');
  const [newChipLabel, setNewChipLabel] = useState<string>('Teal');

  // Step 3: Betting Config
  const [bettingFormat, setBettingFormat] = useState<BettingFormat>(
    settings.defaultBettingConfig.format
  );
  const [fixedBetSmall, setFixedBetSmall] = useState<number>(
    settings.defaultBettingConfig.fixedBetSmall
  );
  const [fixedBetBig, setFixedBetBig] = useState<number>(
    settings.defaultBettingConfig.fixedBetBig
  );
  const [minRaiseIncrement, setMinRaiseIncrement] = useState<number>(
    settings.defaultBettingConfig.bigBlind || 20
  );
  const [maxRaisesPerRound, setMaxRaisesPerRound] = useState<string>(
    settings.defaultBettingConfig.maxRaisesPerRound !== null
      ? String(settings.defaultBettingConfig.maxRaisesPerRound)
      : ''
  );
  const [rounds, setRounds] = useState<string[]>([...settings.defaultBettingConfig.rounds]);
  const [newRoundName, setNewRoundName] = useState('');

  const selectedPlayers = useMemo(
    () =>
      selectedIds
        .map((id) => players.find((p) => p.id === id))
        .filter((p): p is PlayerProfile => Boolean(p)),
    [selectedIds, players]
  );

  const playerChipTotal = selectedPlayers.length * Math.max(0, startingStack);
  const bankReserve = Math.round(playerChipTotal * bankReserveMultiplier);
  const totalSupply = playerChipTotal + bankReserve;

  const togglePlayer = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 8) return prev;
      return [...prev, id];
    });
  };

  const handleInlineAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inlineName.trim();
    if (!trimmed) {
      setInlineError('Enter a player name.');
      return;
    }
    if (players.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
      setInlineError('A player with this name already exists.');
      return;
    }
    const created = onAddPlayerInline(
      trimmed,
      PLAYER_AVATAR_COLORS[players.length % PLAYER_AVATAR_COLORS.length]
    );
    setInlineName('');
    setInlineError('');
    if (selectedIds.length < 8) {
      setSelectedIds((prev) => [...prev, created.id]);
    }
  };

  const handleAddDenomination = () => {
    const val = Math.round(Number(newChipValue));
    if (!val || val <= 0) return;
    if (denominations.some((d) => d.value === val)) return;
    setDenominations((prev) =>
      [
        ...prev,
        {
          id: generateId('chip'),
          value: val,
          color: newChipColor,
          accentColor: '#F5F2EB',
          label: newChipLabel.trim() || `${val} Chip`,
        },
      ].sort((a, b) => a.value - b.value)
    );
    setNewChipValue('');
  };

  const handleAddRound = () => {
    const trimmed = newRoundName.trim();
    if (!trimmed) return;
    setRounds((prev) => [...prev, trimmed]);
    setNewRoundName('');
  };

  const canProceedStep0 = selectedPlayers.length >= 2 && selectedPlayers.length <= 8;
  const canProceedStep1 =
    startingStack > 0 &&
    denominations.length > 0 &&
    smallBlind >= 0 &&
    bigBlind >= smallBlind &&
    ante >= 0;
  const canProceedStep2 = rounds.length >= 1;

  const handleLaunchGame = () => {
    if (!canProceedStep0 || !canProceedStep1 || !canProceedStep2) return;

    // Prevent duplicate names inside the game
    const seenNames = new Set<string>();
    for (const p of selectedPlayers) {
      const lower = p.name.trim().toLowerCase();
      if (seenNames.has(lower)) return;
      seenNames.add(lower);
    }

    const sortedDenoms = [...denominations].sort((a, b) => a.value - b.value);
    const parsedMaxRaises =
      maxRaisesPerRound.trim() === '' ? null : Math.max(1, Math.round(Number(maxRaisesPerRound)));

    const bettingConfig: BettingConfig = {
      format: bettingFormat,
      smallBlind: Math.max(0, Math.round(smallBlind)),
      bigBlind: Math.max(0, Math.round(bigBlind)),
      ante: Math.max(0, Math.round(ante)),
      fixedBetSmall: Math.max(1, Math.round(fixedBetSmall)),
      fixedBetBig: Math.max(1, Math.round(fixedBetBig)),
      minRaiseIncrement: Math.max(1, Math.round(minRaiseIncrement || bigBlind || 1)),
      maxRaisesPerRound: parsedMaxRaises,
      rounds: rounds.length > 0 ? rounds : ['Betting Round 1'],
    };

    const gameId = generateId('game');
    const now = Date.now();

    const tablePlayers = selectedPlayers.map((p, idx) => {
      const chipInventory = buildBalancedStartingInventory(startingStack, sortedDenoms);
      const actualStack = computeInventoryTotal(chipInventory, sortedDenoms);
      return {
        profileId: p.id,
        name: p.name,
        avatarColor: p.avatarColor,
        seatIndex: idx,
        startingStack: actualStack,
        balance: actualStack,
        chipInventory,
        currentRoundBet: 0,
        totalHandContribution: 0,
        status: 'active' as const,
        hasActedThisRound: false,
        postedBlind: false,
        postedAnte: false,
      };
    });

    const bankInventory = buildBankReserveInventory(bankReserve, sortedDenoms);
    const actualBankBalance = computeInventoryTotal(bankInventory, sortedDenoms);
    const actualPlayerTotal = tablePlayers.reduce((sum, tp) => sum + tp.balance, 0);
    const actualSupply = actualPlayerTotal + actualBankBalance;
    const potInventory = createEmptyInventory(sortedDenoms);

    const initialLedger = tablePlayers.map((tp) => ({
      id: generateId('tx'),
      timestamp: now,
      handNumber: 1,
      type: 'initial-buyin' as const,
      fromEntity: 'BANK',
      toEntity: tp.profileId,
      amount: tp.startingStack,
      note: `${tp.name} bought in for ${formatChips(tp.startingStack)} chips`,
      chipItems: sortedDenoms
        .filter((d) => (tp.chipInventory[d.id] ?? 0) > 0)
        .map((d) => ({
          denominationId: d.id,
          value: d.value,
          count: tp.chipInventory[d.id] ?? 0,
        })),
    }));

    const newGame: ActiveGame = {
      id: gameId,
      schemaVersion: CURRENT_GAME_SCHEMA_VERSION,
      startedAt: now,
      lastActivityAt: now,
      startingStack: tablePlayers[0]?.startingStack ?? startingStack,
      totalChipSupply: actualSupply,
      bankBalance: actualBankBalance,
      bankInventory,
      potInventory,
      denominations: sortedDenoms,
      bettingConfig,
      players: tablePlayers,
      handNumber: 1,
      handStartedAt: now,
      dealerSeatIndex: 0,
      currentRoundIndex: 0,
      activeSeatIndex: null,
      currentHighestBet: 0,
      lastRaiseIncrement: Math.max(1, bettingConfig.bigBlind || bettingConfig.minRaiseIncrement),
      lastFullRaiseBet: 0,
      raisesThisRound: 0,
      phase: 'setup-hand',
      handActions: [],
      completedHands: [],
      ledger: initialLedger,
      pendingExcessRefunds: [],
    };

    onStartGame(newGame);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
            Start New Game
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Configure seats, chip supply, blinds, and betting format for your live table.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="self-start rounded-lg border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          Back to Dashboard
        </button>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {STEP_TITLES.map((title, idx) => {
          const active = idx === step;
          const completed = idx < step;
          return (
            <button
              key={title}
              type="button"
              onClick={() => {
                if (idx === 0 || (idx === 1 && canProceedStep0) || (idx === 2 && canProceedStep0 && canProceedStep1) || (idx === 3 && canProceedStep0 && canProceedStep1 && canProceedStep2)) {
                  setStep(idx);
                }
              }}
              className={`rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                active
                  ? 'border-[#D4AF37] bg-[#D4AF37]/12 text-[var(--text-primary)]'
                  : completed
                  ? 'border-emerald-500/40 bg-emerald-500/8 text-[var(--text-secondary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
              }`}
            >
              <span className="block text-[11px] font-mono-tabular">
                0{idx + 1} {completed ? '· Done' : ''}
              </span>
              <span className="block text-xs font-semibold truncate">{title}</span>
            </button>
          );
        })}
      </div>

      {/* Step Content */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6 space-y-5 sm:space-y-6">
        {step === 0 && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Step 1: Select Players ({selectedPlayers.length} / 8)
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Choose 2 to 8 players in clockwise seating order.
                </p>
              </div>
              {selectedPlayers.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer self-start"
                >
                  Clear selection
                </button>
              )}
            </div>

            {/* Inline Quick-Add Player */}
            <form onSubmit={handleInlineAdd} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={inlineName}
                onChange={(e) => {
                  setInlineName(e.target.value);
                  if (inlineError) setInlineError('');
                }}
                maxLength={28}
                placeholder="Add new player right here..."
                className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#D4AF37]"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/15 px-4 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/25 cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" />
                <span>Add &amp; Select</span>
              </button>
            </form>
            {inlineError && <p className="text-xs text-red-400 -mt-3">{inlineError}</p>}

            {/* Selectable Player Cards */}
            {players.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {players.map((player) => {
                  const seatOrder = selectedIds.indexOf(player.id);
                  const isSelected = seatOrder !== -1;
                  const disabled = !isSelected && selectedIds.length >= 8;

                  return (
                    <button
                      key={player.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => togglePlayer(player.id)}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        isSelected
                          ? 'border-[#D4AF37] bg-[#D4AF37]/12'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[#D4AF37]/40'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                          style={{ backgroundColor: player.avatarColor }}
                        >
                          {player.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                            {player.name}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
                            {isSelected ? `Seat ${seatOrder + 1}` : `${player.gamesPlayed} games`}
                          </p>
                        </div>
                      </div>
                      <div
                        className={`w-6 h-6 rounded-md flex items-center justify-center border shrink-0 ${
                          isSelected
                            ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B0D0E]'
                            : 'border-[var(--border-subtle)] text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-[var(--text-secondary)]">
                Add at least 2 players above to seat your table.
              </p>
            )}

            {/* Selected Order Preview */}
            {selectedPlayers.length > 0 && (
              <div className="pt-4 border-t border-[var(--border-subtle)]">
                <p className="text-xs font-medium text-[var(--text-secondary)] mb-2">
                  Seating Order (Clockwise)
                </p>
                <div className="flex flex-wrap gap-2">
                  {selectedPlayers.map((p, idx) => (
                    <span
                      key={p.id}
                      className="text-xs font-medium text-[var(--text-primary)]"
                    >
                      <span className="font-mono-tabular text-[var(--gold-accent)]">
                        #{idx + 1}
                      </span>{' '}
                      {p.name}
                      {idx < selectedPlayers.length - 1 ? ' →' : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Step 2: Chip Setup &amp; Blinds
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Configure starting stack sizes, Vault Bank reserve, blinds, and chip denominations.
              </p>
            </div>

            {/* Starting Stack Presets */}
            <div className="space-y-3">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Starting Chips Per Player
              </label>
              <div className="flex flex-wrap gap-2">
                {STACK_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setCustomStackMode(false);
                      setStartingStack(preset);
                    }}
                    className={`rounded-lg border px-4 py-2 font-mono-tabular text-sm font-semibold transition-colors cursor-pointer ${
                      !customStackMode && startingStack === preset
                        ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0B0D0E]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[#D4AF37]/50'
                    }`}
                  >
                    {formatChips(preset)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setCustomStackMode(true)}
                  className={`rounded-lg border px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
                    customStackMode
                      ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[var(--gold-accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                  }`}
                >
                  Custom
                </button>
              </div>
              {customStackMode && (
                <input
                  type="number"
                  min={1}
                  value={startingStack}
                  onChange={(e) => setStartingStack(Math.max(1, Number(e.target.value)))}
                  className="w-48 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 font-mono-tabular text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#D4AF37]"
                />
              )}
            </div>

            {/* Blinds, Ante, Reserve */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Small Blind
                </label>
                <input
                  type="number"
                  min={0}
                  value={smallBlind}
                  onChange={(e) => setSmallBlind(Math.max(0, Number(e.target.value)))}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Big Blind
                </label>
                <input
                  type="number"
                  min={0}
                  value={bigBlind}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value));
                    setBigBlind(val);
                    setMinRaiseIncrement(Math.max(1, val));
                    setFixedBetSmall(Math.max(1, val));
                    setFixedBetBig(Math.max(1, val * 2));
                  }}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Ante (Optional)
                </label>
                <input
                  type="number"
                  min={0}
                  value={ante}
                  onChange={(e) => setAnte(Math.max(0, Number(e.target.value)))}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Vault Bank Reserve
                </label>
                <select
                  value={bankReserveMultiplier}
                  onChange={(e) => setBankReserveMultiplier(Number(e.target.value))}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value={0}>0x (No reserve)</option>
                  <option value={1}>1x Player Total</option>
                  <option value={2}>2x Player Total</option>
                  <option value={4}>4x Player Total</option>
                </select>
              </div>
            </div>

            {/* Automatic Supply Calculation */}
            <div className="rounded-lg border border-[#D4AF37]/25 bg-[#D4AF37]/8 p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
              <div>
                <span className="block text-xs text-[var(--text-secondary)]">Seated Player Chips</span>
                <span className="font-mono-tabular font-bold text-[var(--text-primary)]">
                  {formatChips(playerChipTotal)}
                </span>
              </div>
              <div>
                <span className="block text-xs text-[var(--text-secondary)]">Vault Bank Reserve</span>
                <span className="font-mono-tabular font-bold text-[var(--text-primary)]">
                  {formatChips(bankReserve)}
                </span>
              </div>
              <div>
                <span className="block text-xs text-[var(--text-secondary)]">Total Chip Supply</span>
                <span className="font-mono-tabular font-bold text-[var(--gold-accent)]">
                  {formatChips(totalSupply)}
                </span>
              </div>
            </div>

            {/* Denominations */}
            <div className="space-y-3">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Chip Denominations &amp; Colors
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-3">
                {denominations.map((chip) => (
                  <div
                    key={chip.id}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 flex flex-col items-center gap-2 relative"
                  >
                    {denominations.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDenominations((prev) => prev.filter((c) => c.id !== chip.id))
                        }
                        className="absolute top-1.5 right-1.5 text-[var(--text-muted)] hover:text-red-400 cursor-pointer"
                        title="Remove denomination"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                    <PokerChip
                      value={chip.value}
                      color={chip.color}
                      accentColor={chip.accentColor}
                      appearance={settings.chipAppearance}
                      size={44}
                    />
                    <div className="text-center">
                      <p className="font-mono-tabular text-xs font-bold text-[var(--text-primary)]">
                        {formatChips(chip.value)}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">{chip.label}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Add custom chip */}
              <div className="pt-2 flex flex-wrap items-end gap-2.5">
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Value</label>
                  <input
                    type="number"
                    min={1}
                    value={newChipValue}
                    onChange={(e) => setNewChipValue(e.target.value)}
                    placeholder="2500"
                    className="w-28 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono-tabular text-xs text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Label</label>
                  <input
                    type="text"
                    value={newChipLabel}
                    onChange={(e) => setNewChipLabel(e.target.value)}
                    placeholder="Teal"
                    className="w-28 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Color</label>
                  <input
                    type="color"
                    value={newChipColor}
                    onChange={(e) => setNewChipColor(e.target.value)}
                    className="h-8 w-12 rounded border border-[var(--border-subtle)] bg-transparent cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddDenomination}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#D4AF37] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Chip</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Step 3: Betting Configuration
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Choose betting limits and customize betting rounds for your poker variant.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(
                [
                  { id: 'no-limit', title: 'No-Limit', desc: 'Bet any amount up to your entire stack.' },
                  { id: 'pot-limit', title: 'Pot-Limit', desc: 'Maximum raise capped at current pot size.' },
                  { id: 'fixed-limit', title: 'Fixed-Limit', desc: 'Structured small and big bet increments.' },
                  { id: 'custom', title: 'Custom Rules', desc: 'Custom minimum raise and optional raise cap.' },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => setBettingFormat(fmt.id)}
                  className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                    bettingFormat === fmt.id
                      ? 'border-[#D4AF37] bg-[#D4AF37]/12'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[#D4AF37]/40'
                  }`}
                >
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{fmt.title}</p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">{fmt.desc}</p>
                </button>
              ))}
            </div>

            {bettingFormat === 'fixed-limit' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1.5">
                    Small Bet (Early Rounds)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={fixedBetSmall}
                    onChange={(e) => setFixedBetSmall(Math.max(1, Number(e.target.value)))}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1.5">
                    Big Bet (Late Rounds)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={fixedBetBig}
                    onChange={(e) => setFixedBetBig(Math.max(1, Number(e.target.value)))}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1.5">
                    Max Raises Per Round
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={maxRaisesPerRound}
                    onChange={(e) => setMaxRaisesPerRound(e.target.value)}
                    placeholder="4 (blank = unlimited)"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm"
                  />
                </div>
              </div>
            )}

            {bettingFormat === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1.5">
                    Minimum Raise Increment
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={minRaiseIncrement}
                    onChange={(e) => setMinRaiseIncrement(Math.max(1, Number(e.target.value)))}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1.5">
                    Max Raises Per Round (Blank = Unlimited)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={maxRaisesPerRound}
                    onChange={(e) => setMaxRaisesPerRound(e.target.value)}
                    placeholder="Unlimited"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-sm"
                  />
                </div>
              </div>
            )}

            {/* Configurable Betting Rounds */}
            <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Betting Round Sequence
                </label>
                <div className="flex flex-wrap gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setRounds(['Pre-Flop', 'Flop', 'Turn', 'River'])}
                    className="text-[var(--gold-accent)] hover:underline cursor-pointer"
                  >
                    Hold&apos;em / Omaha (4 rounds)
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setRounds(['First Bet', 'Second Bet', 'Final Bet'])}
                    className="text-[var(--gold-accent)] hover:underline cursor-pointer"
                  >
                    Draw Poker (3 rounds)
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() =>
                      setRounds(['3rd Street', '4th Street', '5th Street', '6th Street', '7th Street'])
                    }
                    className="text-[var(--gold-accent)] hover:underline cursor-pointer"
                  >
                    7-Card Stud (5 rounds)
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {rounds.map((r, idx) => (
                  <div key={`${r}-${idx}`} className="flex items-center gap-2">
                    <span className="w-6 text-xs font-mono-tabular text-[var(--text-muted)]">
                      {idx + 1}.
                    </span>
                    <input
                      type="text"
                      value={r}
                      onChange={(e) => {
                        const copy = [...rounds];
                        copy[idx] = e.target.value;
                        setRounds(copy);
                      }}
                      className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
                    />
                    {rounds.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setRounds((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-[var(--text-muted)] hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newRoundName}
                  onChange={(e) => setNewRoundName(e.target.value)}
                  placeholder="Add custom round name..."
                  className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={handleAddRound}
                  className="rounded-lg border border-[var(--border-subtle)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#D4AF37] cursor-pointer"
                >
                  Add Round
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Step 4: Review &amp; Start Session
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Verify your table configuration before issuing initial chip stacks from the Vault.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)]">
                  Seated Players ({selectedPlayers.length})
                </h3>
                <div className="divide-y divide-[var(--border-subtle)]">
                  {selectedPlayers.map((p, i) => (
                    <div key={p.id} className="py-2 flex items-center justify-between text-sm">
                      <span className="text-[var(--text-primary)]">
                        <span className="font-mono-tabular text-xs text-[var(--text-muted)] mr-2">
                          Seat {i + 1}
                        </span>
                        {p.name}
                      </span>
                      <span className="font-mono-tabular font-semibold text-[var(--gold-accent)]">
                        {formatChips(startingStack)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-sm">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gold-accent)]">
                  Table Rules &amp; Supply
                </h3>
                <dl className="space-y-2">
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-secondary)]">Betting Format</dt>
                    <dd className="font-semibold capitalize text-[var(--text-primary)]">
                      {bettingFormat.replace('-', ' ')}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-secondary)]">Blinds (SB / BB)</dt>
                    <dd className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                      {formatChips(smallBlind)} / {formatChips(bigBlind)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-secondary)]">Ante</dt>
                    <dd className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                      {formatChips(ante)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-secondary)]">Starting Stack</dt>
                    <dd className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                      {formatChips(startingStack)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-secondary)]">Total Chip Supply</dt>
                    <dd className="font-mono-tabular font-bold text-[var(--gold-accent)]">
                      {formatChips(totalSupply)} ({formatChips(bankReserve)} in Bank)
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[var(--text-secondary)] shrink-0">Rounds</dt>
                    <dd className="text-right text-xs text-[var(--text-primary)]">
                      {rounds.join(' → ')}
                    </dd>
                  </div>
                </dl>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
                  {denominations.map((c) => (
                    <PokerChip
                      key={c.id}
                      value={c.value}
                      color={c.color}
                      accentColor={c.accentColor}
                      appearance={settings.chipAppearance}
                      size={32}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Wizard Footer Controls */}
        <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-4">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Previous</span>
          </button>

          {step < 3 ? (
            <button
              type="button"
              disabled={
                (step === 0 && !canProceedStep0) ||
                (step === 1 && !canProceedStep1) ||
                (step === 2 && !canProceedStep2)
              }
              onClick={() => setStep((s) => Math.min(3, s + 1))}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#0B0D0E] hover:bg-[#E6C665] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <span>Next Step</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLaunchGame}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-6 py-2.5 text-sm font-semibold text-[#0B0D0E] hover:bg-[#E6C665] transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Start Game</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
