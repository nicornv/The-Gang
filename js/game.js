// game.js - Máquina de estado y lógica principal de "Operación Bóveda"

if (typeof module !== 'undefined' && typeof require !== 'undefined') {
    if (typeof Deck === 'undefined') {
        const poker = require('./poker.js');
        global.Deck = poker.Deck;
        global.Card = poker.Card;
        global.getBestHand = poker.getBestHand;
        global.evaluate5Cards = poker.evaluate5Cards;
        global.compareHandScores = poker.compareHandScores;
        global.HAND_CATEGORIES = poker.HAND_CATEGORIES;
        global.evaluatePartialHand = poker.evaluatePartialHand;
        global.SUITS = poker.SUITS;
        global.RANKS = poker.RANKS;
    }
    if (typeof BotPlayer === 'undefined') {
        const botModule = require('./bot.js');
        global.BotPlayer = botModule.BotPlayer;
        global.BOT_NAMES = botModule.BOT_NAMES;
    }
    if (typeof PerksDeck === 'undefined') {
        const perksModule = require('./perks.js');
        global.PerksDeck = perksModule.PerksDeck;
        global.VENTAJAS_DEFINITIONS = perksModule.VENTAJAS_DEFINITIONS;
        global.DESVENTAJAS_DEFINITIONS = perksModule.DESVENTAJAS_DEFINITIONS;
    }
}

// Sanitizadores y Constantes de Seguridad
const VALID_AVATAR_EMOJIS = ['🕵️', '🧠', '🕶️', '💻', '🔑', '🧨', '🏎️', '🤖'];
const DEFAULT_AVATAR = '🕵️';
const VALID_EMOTES = ['👀', '🤔', '😅', '😱', '🤞', '💰', '🚨'];

// Validador estricto de Avatares (Emoji permitido o Data URL imagen <= 40KB)
function sanitizeAvatar(avatar) {
    if (!avatar || typeof avatar !== 'string') return DEFAULT_AVATAR;
    const trimmed = avatar.trim();
    if (VALID_AVATAR_EMOJIS.includes(trimmed)) {
        return trimmed;
    }
    // Strict Data URL regex: data:image/(jpeg|png|webp);base64,... (cap at ~55,000 chars ≈ 40KB)
    const dataUrlRegex = /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
    if (trimmed.length <= 55000 && dataUrlRegex.test(trimmed)) {
        return trimmed;
    }
    return DEFAULT_AVATAR;
}

// Sanitizador de Nombres de Jugador: strip control/bidi chars, collapse whitespace, max 15 chars
function sanitizePlayerName(name) {
    if (!name || typeof name !== 'string') return 'Agente';
    // Strip control characters and bidirectional overrides
    const cleaned = name.replace(/[\x00-\x1F\x7F-\x9F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
                        .replace(/\s+/g, ' ')
                        .trim()
                        .slice(0, 15);
    return cleaned || 'Agente';
}

// Sanitizador de Mensajes de Chat: strip control chars, max 120 chars, drop empty
function sanitizeChatMessage(text) {
    if (!text || typeof text !== 'string') return '';
    const cleaned = text.replace(/[\x00-\x1F\x7F-\x9F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
                        .trim()
                        .slice(0, 120);
    return cleaned;
}

function isValidEmote(emote) {
    return typeof emote === 'string' && VALID_EMOTES.includes(emote.trim());
}

class OperacionBovedaGame {
    constructor(options = {}) {
        this.options = Object.assign({
            gameMode: 'the_gang', // 'the_gang' o 'texas_holdem'
            perksEnabled: false,  // Sistema de 10 Ventajas y 10 Desventajas
            maxVaults: 3,
            maxAlarms: 3,
            minPlayers: 3,
            maxPlayers: 6,
            onStateChange: null
        }, options);

        if (this.options.gameMode === 'texas_holdem') {
            this.options.minPlayers = 2; // Texas Hold'em permite mano a mano (2 jugadores)
        }

        this.gameMode = this.options.gameMode;
        this.perksEnabled = !!this.options.perksEnabled;
        this.perksDeck = (typeof PerksDeck !== 'undefined') ? new PerksDeck() : null;
        this.activePerk = null;
        this.drawnPerksHistory = [];

        this.onStateChange = this.options.onStateChange;
        this.players = [];
        this.communityCards = [];
        this.deck = new Deck();
        this.phase = 'lobby'; // lobby, preflop, flop, turn, river, showdown, round_end, game_over
        this.round = 1;

        // Estado The Gang (Operación Bóveda)
        this.vaultsCracked = 0;
        this.alarmsTriggered = 0;
        this.availableChips = [];
        this.showdownStep = 0;
        this.showdownResults = [];
        this.roundSuccess = null;
        this.failureReason = null;

        // Estado Texas Hold'em Clásico
        this.pot = 0;
        this.currentBet = 0;
        this.smallBlind = 10;
        this.bigBlind = 20;
        this.dealerIndex = 0;
        this.turnPlayerIndex = 0;
        this.lastRaiserIndex = null;
        this.actedPlayers = new Set();
        this.holdemWinners = [];

        this.log = [];
    }

    get turnPlayerId() {
        const p = this.players[this.turnPlayerIndex];
        return p ? p.id : null;
    }

    setRoomSettings(settings = {}, maybePerks) {
        if (this.phase !== 'lobby') return false;
        if (typeof settings === 'string') {
            settings = { gameMode: settings, perksEnabled: !!maybePerks };
        }
        if (settings.gameMode) {
            this.gameMode = settings.gameMode;
            this.options.gameMode = settings.gameMode;
            this.options.minPlayers = (this.gameMode === 'texas_holdem') ? 2 : 3;
        }
        if (typeof settings.perksEnabled === 'boolean') {
            this.perksEnabled = settings.perksEnabled;
            this.options.perksEnabled = settings.perksEnabled;
            if (this.perksEnabled && !this.perksDeck && typeof PerksDeck !== 'undefined') {
                this.perksDeck = new PerksDeck();
            }
        }
        this.notifyChange();
        return true;
    }

    notifyChange() {
        if (typeof this.onStateChange === 'function') {
            this.onStateChange();
        }
    }

    addPlayer(id, name, avatar, isBot = false) {
        if (this.phase !== 'lobby' && this.phase !== 'game_over') {
            return { success: false, message: 'La partida ya está en curso.' };
        }
        if (this.players.length >= this.options.maxPlayers) {
            return { success: false, message: 'La sala está llena (máximo 6 jugadores).' };
        }
        if (this.players.some(p => p.id === id)) {
            return { success: false, message: 'El jugador ya está en la sala.' };
        }

        const safeName = sanitizePlayerName(name || `Agente ${this.players.length + 1}`);
        const safeAvatar = sanitizeAvatar(avatar || DEFAULT_AVATAR);

        const player = {
            id,
            name: safeName,
            avatar: safeAvatar,
            isBot,
            cards: [],
            currentChip: null,
            chipsHistory: {
                preflop: null,
                flop: null,
                turn: null,
                river: null
            },
            bestHand: null,
            ready: false,
            // Propiedades Texas Hold'em
            chips: 1000,
            currentBet: 0,
            folded: false,
            allIn: false
        };

        this.players.push(player);
        this.addLog(`El agente ${player.name} (${player.avatar}) se unió al equipo.`);
        this.notifyChange();
        return { success: true, player };
    }

    updatePlayerProfile(id, newName, newAvatar) {
        const player = this.players.find(p => p.id === id);
        if (!player) return { success: false };

        if (newName !== undefined && newName !== null) {
            player.name = sanitizePlayerName(newName);
        }
        if (newAvatar !== undefined && newAvatar !== null) {
            player.avatar = sanitizeAvatar(newAvatar);
        }

        this.notifyChange();
        return { success: true, player };
    }

    removePlayer(id) {
        const idx = this.players.findIndex(p => p.id === id);
        if (idx !== -1) {
            const removed = this.players.splice(idx, 1)[0];
            this.addLog(`El agente ${removed.name} abandonó el equipo.`);

            // Acomodar la partida en curso a los jugadores que quedan (1..total)
            const total = this.players.length;
            if (total > 0 && ['preflop', 'flop', 'turn', 'river'].includes(this.phase)) {
                // Reordenar y compactar fichas actuales dentro del rango 1..total preservando el orden relativo
                const withChip = this.players
                    .filter(p => p.currentChip !== null)
                    .sort((a, b) => a.currentChip - b.currentChip);

                // Si alguna ficha excede el nuevo total (o para evitar huecos fuera de rango), reindexar
                if (withChip.some(p => p.currentChip > total)) {
                    const used = new Set();
                    withChip.forEach(p => {
                        if (p.currentChip <= total && !used.has(p.currentChip)) {
                            used.add(p.currentChip);
                        } else {
                            // Buscar la ficha libre más alta disponible <= total
                            for (let c = total; c >= 1; c--) {
                                if (!used.has(c)) {
                                    p.currentChip = c;
                                    p.chipsHistory[this.phase] = c;
                                    used.add(c);
                                    break;
                                }
                            }
                        }
                    });
                }

                // Compactar historial de fases anteriores para que estén dentro de 1..total
                ['preflop', 'flop', 'turn', 'river'].forEach(ph => {
                    const holders = this.players
                        .filter(p => p.chipsHistory && p.chipsHistory[ph] !== null)
                        .sort((a, b) => a.chipsHistory[ph] - b.chipsHistory[ph]);
                    if (holders.some(p => p.chipsHistory[ph] > total)) {
                        holders.forEach((p, rankIdx) => {
                            p.chipsHistory[ph] = Math.min(total, rankIdx + 1);
                        });
                    }
                });

                this.updateAvailableChips();
                this.reassignOrphanBots();
                this.checkAllReadyCondition();
            }

            this.notifyChange();
            return { success: true, player: removed };
        }
        return { success: false };
    }

    addBot() {
        if (this.players.length >= this.options.maxPlayers) return false;
        // Evitar nombres o avatares repetidos con cualquier jugador actual
        const availableBots = BOT_NAMES.filter(b => 
            !this.players.some(p => p.name.toLowerCase().includes(b.name.toLowerCase()) || p.avatar === b.avatar)
        );
        const botData = availableBots[0] || BOT_NAMES[this.players.length % BOT_NAMES.length] || { name: `Bot ${this.players.length + 1}`, avatar: '🤖' };
        const botId = `bot_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
        return this.addPlayer(botId, botData.name, botData.avatar, true);
    }

    removeBots() {
        this.players = this.players.filter(p => !p.isBot);
    }

    startNewGame() {
        if (this.players.length < this.options.minPlayers) {
            return {
                success: false,
                message: `Se necesitan mínimo ${this.options.minPlayers} jugadores (puedes agregar cómplices bots).`
            };
        }

        if (this.gameMode === 'texas_holdem') {
            this.startHoldemGame();
        } else {
            this.vaultsCracked = 0;
            this.alarmsTriggered = 0;
            this.round = 1;
            this.activePerk = null;
            if (this.perksDeck) this.perksDeck.reset();
            this.addLog(`--- ¡COMIENZA EL GOLPE! Objetivo: 3 Bóvedas sin activar 3 Alarmas ---`);
            this.startNewRound();
        }
        return { success: true };
    }

    // ==========================================
    // MODO COMPETITIVO: TEXAS HOLD'EM CLÁSICO
    // ==========================================
    startHoldemGame() {
        this.round = 1;
        this.dealerIndex = 0;
        this.addLog(`--- ¡COMIENZA LA MESA DE TEXAS HOLD'EM CLÁSICO! ---`);
        for (const p of this.players) {
            p.chips = 1000;
        }
        this.startNewHoldemHand();
    }

    startNewHoldemHand() {
        this.deck.reset();
        this.communityCards = [];
        this.pot = 0;
        this.currentBet = this.bigBlind;
        this.holdemWinners = [];
        this.phase = 'preflop';
        this.actedPlayers = new Set();

        const activePlayers = this.players.filter(p => p.chips > 0);
        if (activePlayers.length < 2) {
            this.phase = 'game_over';
            this.gameResult = 'victory';
            this.addLog(`¡Partida terminada! ${activePlayers[0]?.name || 'Un jugador'} conquistó todas las fichas.`);
            this.notifyChange();
            return;
        }

        const total = this.players.length;
        for (let i = 0; i < total; i++) {
            const p = this.players[i];
            p.cards = [this.deck.deal(), this.deck.deal()];
            p.bestHand = evaluatePartialHand(p.cards);
            p.currentBet = 0;
            p.folded = (p.chips <= 0);
            p.allIn = false;
            p.ready = false;
        }

        // Posiciones de Ciegas
        const sbIndex = (total === 2) ? this.dealerIndex : (this.dealerIndex + 1) % total;
        const bbIndex = (total === 2) ? (this.dealerIndex + 1) % total : (this.dealerIndex + 2) % total;

        const pSB = this.players[sbIndex];
        const pBB = this.players[bbIndex];

        const sbAmt = Math.min(pSB.chips, this.smallBlind);
        pSB.chips -= sbAmt;
        pSB.currentBet = sbAmt;
        this.pot += sbAmt;
        if (pSB.chips === 0) pSB.allIn = true;

        const bbAmt = Math.min(pBB.chips, this.bigBlind);
        pBB.chips -= bbAmt;
        pBB.currentBet = bbAmt;
        this.pot += bbAmt;
        if (pBB.chips === 0) pBB.allIn = true;

        // Turno inicial preflop: a la izquierda de la BB
        this.turnPlayerIndex = (bbIndex + 1) % total;
        this.skipInactiveHoldemPlayers();
        this.lastRaiserIndex = bbIndex;

        this.addLog(`Mano #${this.round}: Texas Hold'em. Ciegas: ${this.smallBlind}/${this.bigBlind}. Bote inicial: ${this.pot}.`);
        this.notifyChange();
        this.triggerHoldemBotIfTurn();
    }

    handleHoldemAction(playerId, action, amount = 0) {
        if (this.gameMode !== 'texas_holdem') return { success: false, message: 'Modo incorrecto.' };
        if (!['preflop', 'flop', 'turn', 'river'].includes(this.phase)) {
            return { success: false, message: 'No es momento de apuestas.' };
        }

        const curPlayer = this.players[this.turnPlayerIndex];
        if (!curPlayer || curPlayer.id !== playerId) {
            return { success: false, message: 'No es tu turno de actuar.' };
        }

        const toCall = Math.max(0, this.currentBet - curPlayer.currentBet);

        switch (action) {
            case 'fold':
                curPlayer.folded = true;
                this.addLog(`${curPlayer.name} se retira (Fold).`);
                break;

            case 'check':
                if (toCall > 0) {
                    return { success: false, message: 'No puedes pasar, hay una apuesta pendiente.' };
                }
                this.addLog(`${curPlayer.name} pasa (Check).`);
                break;

            case 'call': {
                const callAmt = Math.min(curPlayer.chips, toCall);
                curPlayer.chips -= callAmt;
                curPlayer.currentBet += callAmt;
                this.pot += callAmt;
                if (curPlayer.chips === 0) curPlayer.allIn = true;
                this.addLog(`${curPlayer.name} iguala con ${callAmt} fichas (Call).`);
                break;
            }

            case 'raise': {
                const raiseTarget = Math.max(Number(amount) || 0, this.currentBet + this.bigBlind);
                const diff = raiseTarget - curPlayer.currentBet;
                const raiseAmt = Math.min(curPlayer.chips, diff);
                curPlayer.chips -= raiseAmt;
                curPlayer.currentBet += raiseAmt;
                this.pot += raiseAmt;
                if (curPlayer.chips === 0) curPlayer.allIn = true;
                this.currentBet = curPlayer.currentBet;
                this.lastRaiserIndex = this.turnPlayerIndex;
                this.actedPlayers.clear();
                this.addLog(`${curPlayer.name} sube la apuesta a ${this.currentBet} fichas (Raise).`);
                break;
            }
        }

        this.actedPlayers.add(curPlayer.id);

        // Verificar si queda solo un jugador sin retirarse
        const activePlayers = this.players.filter(p => !p.folded);
        if (activePlayers.length === 1) {
            this.endHoldemHand(activePlayers);
            return { success: true };
        }

        // Comprobar si la ronda de apuestas concluyó
        if (this.isHoldemBettingRoundComplete()) {
            this.advanceHoldemBettingRound();
        } else {
            this.advanceHoldemTurn();
        }

        this.notifyChange();
        return { success: true };
    }

    isHoldemBettingRoundComplete() {
        const activeUnfolded = this.players.filter(p => !p.folded);
        const notAllIn = activeUnfolded.filter(p => !p.allIn);
        if (notAllIn.length <= 1 && activeUnfolded.every(p => p.currentBet === this.currentBet || p.allIn)) {
            return true;
        }
        return activeUnfolded.every(p => this.actedPlayers.has(p.id) && (p.currentBet === this.currentBet || p.allIn));
    }

    advanceHoldemBettingRound() {
        for (const p of this.players) {
            p.currentBet = 0;
        }
        this.currentBet = 0;
        this.actedPlayers.clear();
        this.lastRaiserIndex = null;

        if (this.phase === 'preflop') {
            this.communityCards = [this.deck.deal(), this.deck.deal(), this.deck.deal()];
            this.phase = 'flop';
            this.addLog(`FLOP: [${this.communityCards.map(c => c.toString()).join(' ')}]. Bote: ${this.pot}.`);
        } else if (this.phase === 'flop') {
            this.communityCards.push(this.deck.deal());
            this.phase = 'turn';
            this.addLog(`TURN: [${this.communityCards.map(c => c.toString()).join(' ')}]. Bote: ${this.pot}.`);
        } else if (this.phase === 'turn') {
            this.communityCards.push(this.deck.deal());
            this.phase = 'river';
            this.addLog(`RIVER: [${this.communityCards.map(c => c.toString()).join(' ')}]. Bote: ${this.pot}.`);
        } else if (this.phase === 'river') {
            this.phase = 'showdown';
            this.resolveHoldemShowdown();
            return;
        }

        for (const p of this.players) {
            if (!p.folded) {
                p.bestHand = getBestHand([...p.cards, ...this.communityCards]);
            }
        }

        this.turnPlayerIndex = (this.dealerIndex + 1) % this.players.length;
        this.skipInactiveHoldemPlayers();
        this.triggerHoldemBotIfTurn();
    }

    resolveHoldemShowdown() {
        const activePlayers = this.players.filter(p => !p.folded);
        for (const p of activePlayers) {
            p.bestHand = getBestHand([...p.cards, ...this.communityCards]);
        }

        activePlayers.sort((a, b) => compareHandScores(b.bestHand.score, a.bestHand.score));
        const bestScore = activePlayers[0].bestHand.score;
        const winners = activePlayers.filter(p => compareHandScores(p.bestHand.score, bestScore) === 0);

        this.endHoldemHand(winners);
    }

    endHoldemHand(winners) {
        const splitPot = Math.floor(this.pot / winners.length);
        for (const w of winners) {
            w.chips += splitPot;
        }

        this.holdemWinners = winners.map(w => ({
            id: w.id,
            name: w.name,
            avatar: w.avatar,
            amount: splitPot,
            handName: w.bestHand ? w.bestHand.name : 'Retirada de los rivales'
        }));

        const winnerNames = winners.map(w => w.name).join(', ');
        this.addLog(`🏆 ${winnerNames} gana la mano llevándose ${this.pot} fichas.`);
        this.pot = 0;
        this.phase = 'round_end';
        this.dealerIndex = (this.dealerIndex + 1) % this.players.length;
        this.round++;
        this.notifyChange();
    }

    advanceHoldemTurn() {
        const total = this.players.length;
        this.turnPlayerIndex = (this.turnPlayerIndex + 1) % total;
        this.skipInactiveHoldemPlayers();
        this.notifyChange();
        this.triggerHoldemBotIfTurn();
    }

    skipInactiveHoldemPlayers() {
        const total = this.players.length;
        let attempts = 0;
        while (attempts < total) {
            const p = this.players[this.turnPlayerIndex];
            if (!p.folded && !p.allIn && p.chips > 0) {
                break;
            }
            this.turnPlayerIndex = (this.turnPlayerIndex + 1) % total;
            attempts++;
        }
    }

    triggerHoldemBotIfTurn() {
        if (this.phase === 'round_end' || this.phase === 'game_over') return;
        const curPlayer = this.players[this.turnPlayerIndex];
        if (curPlayer && curPlayer.isBot && !curPlayer.folded && !curPlayer.allIn) {
            setTimeout(() => {
                if (this.phase === 'round_end' || this.phase === 'game_over') return;
                const state = this.getStateForPlayer(curPlayer.id);
                if (typeof BotPlayer !== 'undefined' && typeof BotPlayer.decideHoldemAction === 'function') {
                    const decision = BotPlayer.decideHoldemAction(curPlayer, state);
                    this.handleHoldemAction(curPlayer.id, decision.action, decision.amount || 0);
                }
            }, 650);
        }
    }

    startNewRound() {
        this.deck.reset();
        this.communityCards = [];
        this.showdownStep = 0;
        this.showdownResults = [];
        this.roundSuccess = null;
        this.failureReason = null;

        // Resetear cartas y fichas de cada jugador
        for (const p of this.players) {
            p.cards = [this.deck.deal(), this.deck.deal()];
            p.currentChip = null;
            p.chipsHistory = { preflop: null, flop: null, turn: null, river: null };
            p.bestHand = evaluatePartialHand(p.cards);
            p.ready = false;
            p.finalRank = null;
        }

        this.setPhase('preflop');
        this.addLog(`Ronda ${this.round}: Fase PREFLOP. Se evalúan las 2 cartas privadas.`);
    }

    getPhaseColor() {
        switch (this.phase) {
            case 'preflop': return { key: 'white', name: 'Blancas', hex: '#ffffff', textColor: '#111827' };
            case 'flop': return { key: 'yellow', name: 'Amarillas', hex: '#facc15', textColor: '#1f2937' };
            case 'turn': return { key: 'orange', name: 'Naranjas', hex: '#fb923c', textColor: '#ffffff' };
            case 'river': return { key: 'red', name: 'Rojas', hex: '#ef4444', textColor: '#ffffff' };
            default: return { key: 'white', name: 'Mesa', hex: '#3b82f6', textColor: '#ffffff' };
        }
    }

    setPhase(newPhase) {
        this.phase = newPhase;
        const total = this.players.length;
        // Todas las fichas de 1 a N disponibles
        this.availableChips = [];
        for (let i = 1; i <= total; i++) {
            this.availableChips.push(i);
        }

        for (const p of this.players) {
            p.currentChip = null;
            p.ready = false;
            // Actualizar mejor mano con las cartas comunitarias actuales
            if (this.communityCards.length > 0) {
                p.bestHand = getBestHand([...p.cards, ...this.communityCards]);
            } else {
                p.bestHand = evaluatePartialHand(p.cards);
            }
        }

        // Si hay bots, hacer que tomen fichas con un leve retraso para naturalidad
        this.triggerBots();
    }

    // Un jugador selecciona o pide cambiar una ficha
    selectChip(playerId, chipValue) {
        if (!['preflop', 'flop', 'turn', 'river'].includes(this.phase)) {
            return { success: false, message: 'No es momento de elegir fichas.' };
        }

        const player = this.players.find(p => p.id === playerId);
        if (!player) return { success: false, message: 'Jugador no encontrado.' };

        // Si el jugador ya tiene esta ficha, no hace nada
        if (player.currentChip === chipValue) {
            return { success: true };
        }

        // Comprobar si otro jugador ya tiene esta ficha
        const otherPlayer = this.players.find(p => p.id !== playerId && p.currentChip === chipValue);

        // Si la ficha está libre en la mesa, tomarla directamente
        if (!otherPlayer) {
            player.currentChip = chipValue;
            player.chipsHistory[this.phase] = chipValue;
            player.ready = true;
            this.updateAvailableChips();
            this.checkAllReadyCondition();
            this.notifyChange();
            return { success: true, swapped: false };
        }

        // Si otro jugador la tiene, se genera una solicitud de intercambio
        const previousChip = player.currentChip;

        // Si el otro jugador es un bot, evalúa el intercambio con shouldAcceptSwap
        if (otherPlayer.isBot) {
            const botAccepted = typeof BotPlayer !== 'undefined' && typeof BotPlayer.shouldAcceptSwap === 'function'
                ? BotPlayer.shouldAcceptSwap(
                    otherPlayer.cards,
                    this.communityCards,
                    this.phase,
                    this.players.length,
                    otherPlayer.currentChip,
                    previousChip
                )
                : false;

            if (!botAccepted) {
                return {
                    success: false,
                    declined: true,
                    targetPlayer: otherPlayer.name,
                    message: `${otherPlayer.name} rechazó el intercambio de ficha.`
                };
            }

            // El bot acepta e intercambia
            otherPlayer.currentChip = previousChip;
            otherPlayer.chipsHistory[this.phase] = otherPlayer.currentChip;
            otherPlayer.ready = otherPlayer.currentChip !== null;

            player.currentChip = chipValue;
            player.chipsHistory[this.phase] = chipValue;
            player.ready = true;

            this.updateAvailableChips();
            this.reassignOrphanBots();
            this.checkAllReadyCondition();
            this.notifyChange();
            return { success: true, swapped: true, targetPlayer: otherPlayer.name };
        }

        // Si el otro jugador es un humano, requiere confirmación
        return { 
            success: false, 
            needsRequest: true, 
            targetPlayerId: otherPlayer.id, 
            targetPlayerName: otherPlayer.name,
            requestedChip: chipValue,
            offeredChip: previousChip 
        };
    }

    // Ejecuta el intercambio aceptado entre dos jugadores
    executeSwap(requesterId, targetId, requestedChip, offeredChip) {
        const requester = this.players.find(p => p.id === requesterId);
        const target = this.players.find(p => p.id === targetId);

        if (!requester || !target) return false;

        requester.currentChip = requestedChip;
        requester.chipsHistory[this.phase] = requestedChip;
        requester.ready = true;

        target.currentChip = offeredChip || null;
        target.chipsHistory[this.phase] = target.currentChip;
        target.ready = target.currentChip !== null;

        this.updateAvailableChips();
        this.reassignOrphanBots();
        this.checkAllReadyCondition();
        this.notifyChange();
        return true;
    }

    updateAvailableChips() {
        const total = this.players.length;
        const taken = this.players.map(p => p.currentChip).filter(c => c !== null);
        this.availableChips = [];
        for (let i = 1; i <= total; i++) {
            if (!taken.includes(i)) {
                this.availableChips.push(i);
            }
        }
    }

    // Reasigna fichas a bots que no tengan ninguna asignada
    reassignOrphanBots() {
        const orphanBots = this.players.filter(p => p.isBot && p.currentChip === null);
        for (const bot of orphanBots) {
            this.updateAvailableChips();
            if (this.availableChips.length > 0) {
                const chosen = BotPlayer.chooseChip(
                    bot.cards,
                    this.communityCards,
                    this.phase,
                    this.players.length,
                    this.availableChips
                );
                bot.currentChip = chosen;
                bot.chipsHistory[this.phase] = chosen;
                bot.ready = true;
                this.updateAvailableChips();
            }
        }
    }

    triggerBots() {
        const bots = this.players.filter(p => p.isBot);
        if (bots.length === 0) return;

        // Asignar fichas a todos los bots para la fase actual
        for (const bot of bots) {
            this.updateAvailableChips();
            if (this.availableChips.length > 0) {
                const chosen = BotPlayer.chooseChip(
                    bot.cards,
                    this.communityCards,
                    this.phase,
                    this.players.length,
                    this.availableChips
                );
                bot.currentChip = chosen;
                bot.chipsHistory[this.phase] = chosen;
                bot.ready = true;
                this.updateAvailableChips();
            }
        }

        this.checkAllReadyCondition();
        this.notifyChange();
    }

    setPlayerReady(playerId, ready = true) {
        const player = this.players.find(p => p.id === playerId);
        if (!player) return { success: false };
        if (player.currentChip === null) {
            return { success: false, message: 'Debes elegir una ficha antes de confirmar.' };
        }
        player.ready = ready;
        this.checkAllReadyCondition();
        this.notifyChange();
        return { success: true };
    }

    // Comprueba si todos los jugadores tienen fichas únicas y están listos para avanzar
    canAdvancePhase() {
        // Asegurar que ningún bot haya quedado sin ficha
        this.reassignOrphanBots();

        const total = this.players.length;
        const chips = this.players.map(p => p.currentChip);
        if (chips.some(c => c === null)) return false;

        // Deben ser todos únicos
        const unique = new Set(chips);
        if (unique.size !== total) return false;

        // Todos listos
        return this.players.every(p => p.ready);
    }

    checkAllReadyCondition() {
        // Reasignar bots huérfanos si los hay
        this.reassignOrphanBots();

        // En partidas con bots, marcarlos listos si tienen ficha
        for (const p of this.players) {
            if (p.isBot && p.currentChip !== null) {
                p.ready = true;
            }
        }
    }

    advancePhase() {
        if (!this.canAdvancePhase()) {
            return { success: false, message: 'Todos los jugadores deben tener una ficha única y estar listos.' };
        }

        switch (this.phase) {
            case 'preflop':
                // Entregar Flop (3 cartas comunitarias)
                this.communityCards = [this.deck.deal(), this.deck.deal(), this.deck.deal()];
                this.addLog(`FLOP revelado: [${this.communityCards.map(c => c.toString()).join(' ')}]. Fichas Amarillas.`);
                this.setPhase('flop');
                break;

            case 'flop':
                // Entregar Turn (1 carta comunitaria, total 4)
                this.communityCards.push(this.deck.deal());
                this.addLog(`TURN revelado: [${this.communityCards.map(c => c.toString()).join(' ')}]. Fichas Naranjas.`);
                this.setPhase('turn');
                break;

            case 'turn':
                // Entregar River (1 carta comunitaria, total 5)
                this.communityCards.push(this.deck.deal());
                this.addLog(`RIVER revelado: [${this.communityCards.map(c => c.toString()).join(' ')}]. Fichas Rojas (Orden Final).`);
                this.setPhase('river');
                break;

            case 'river':
                // Iniciar Resolución (Showdown)
                this.startShowdown();
                break;
        }

        return { success: true, phase: this.phase };
    }

    startShowdown() {
        this.phase = 'showdown';
        this.showdownStep = 0;
        this.showdownResults = [];
        this.roundSuccess = null;
        this.failureReason = null;

        // Ordenar jugadores según su ficha del River (de menor a mayor estrella: 1, 2, ..., N)
        this.orderedShowdownPlayers = [...this.players].sort((a, b) => {
            const chipA = a.chipsHistory.river || 0;
            const chipB = b.chipsHistory.river || 0;
            return chipA - chipB;
        });

        this.addLog(`--- INICIA LA RESOLUCIÓN ---`);
        this.addLog(`Se revelarán las cartas estrictamente del orden ⭐ 1 al ⭐ ${this.players.length}.`);
    }

    // Avanza un paso en la resolución: revela al siguiente jugador y evalúa
    stepShowdown() {
        if (this.phase !== 'showdown') return null;

        if (this.showdownStep >= this.orderedShowdownPlayers.length) {
            // Ya se revelaron todos
            this.concludeRound();
            return { done: true, success: this.roundSuccess };
        }

        const player = this.orderedShowdownPlayers[this.showdownStep];
        const allCards = [...player.cards, ...this.communityCards];
        const bestHand = getBestHand(allCards);
        player.bestHand = bestHand;

        let passed = true;
        let comparisonText = '';

        if (this.showdownStep === 0) {
            comparisonText = `⭐ ${player.chipsHistory.river}: Mano base inicial.`;
        } else {
            const prevPlayer = this.orderedShowdownPlayers[this.showdownStep - 1];
            const cmp = compareHandScores(bestHand.score, prevPlayer.bestHand.score);

            if (cmp >= 0) {
                // Igual o superior -> Éxito!
                passed = true;
                if (cmp === 0) {
                    comparisonText = `⭐ ${player.chipsHistory.river}: ¡Mano de igual fuerza que ${prevPlayer.name}! Cumple la regla.`;
                } else {
                    comparisonText = `⭐ ${player.chipsHistory.river}: Más fuerte que ${prevPlayer.name}. ¡Correcto!`;
                }
            } else {
                // Inferior -> Falló la secuencia!
                passed = false;
                comparisonText = `🚨 ¡FALLO! La mano de ${player.name} (${bestHand.name}) es MÁS DÉBIL que la de ${prevPlayer.name} (${prevPlayer.bestHand.name}).`;
                this.roundSuccess = false;
                this.failureReason = `${player.name} tenía una combinación inferior a ${prevPlayer.name}.`;
            }
        }

        const prevPlayerObj = (this.showdownStep > 0) ? this.orderedShowdownPlayers[this.showdownStep - 1] : null;

        const cleanPlayerCards = player.cards.map(c => ({
            id: c.id,
            rank: c.rank,
            suit: c.suit,
            label: c.label,
            symbol: c.symbol || c.suitSymbol,
            suitSymbol: c.suitSymbol || c.symbol,
            color: c.color,
            suitName: c.suitName
        }));

        const stepResult = {
            player: {
                ...player,
                cards: cleanPlayerCards
            },
            step: this.showdownStep + 1,
            total: this.orderedShowdownPlayers.length,
            bestHand,
            passed,
            comparisonText,
            prevPlayer: prevPlayerObj ? {
                id: prevPlayerObj.id,
                name: prevPlayerObj.name,
                bestHand: prevPlayerObj.bestHand
            } : null
        };

        this.showdownResults.push(stepResult);
        this.addLog(`[Showdown] ${player.name} revela: ${bestHand.description}. ${comparisonText}`);

        this.showdownStep++;

        // Si falló el orden, se marca fallo del golpe pero se siguen revelando todas las cartas
        if (!passed) {
            this.roundSuccess = false;
            if (!this.failureReason) {
                this.failureReason = comparisonText;
            }
        }

        // Al terminar de revelar a todos los jugadores, se concluye la ronda
        if (this.showdownStep >= this.orderedShowdownPlayers.length) {
            if (this.roundSuccess === null) {
                this.roundSuccess = true;
            }
            this.concludeRound();
            return { done: true, stepResult };
        }

        return { done: false, stepResult };
    }

    concludeRound() {
        this.phase = 'round_end';

        // Calcular puesto de fuerza real de cada jugador (1 = mano más débil, N = más fuerte)
        const sortedByStrength = [...this.players].sort((a, b) => {
            const handA = a.bestHand ? a.bestHand.score : [];
            const handB = b.bestHand ? b.bestHand.score : [];
            return compareHandScores(handA, handB);
        });

        sortedByStrength.forEach((p, idx) => {
            p.finalRank = idx + 1;
        });

        if (this.roundSuccess) {
            this.vaultsCracked++;
            this.addLog(`🏦 ¡ÉXITO ROTUNDO! Bóveda ${this.vaultsCracked}/3 abierta.`);
            if (this.perksEnabled && this.perksDeck && this.vaultsCracked < this.options.maxVaults) {
                this.activePerk = this.perksDeck.draw('desventaja');
                this.drawnPerksHistory.push(this.activePerk);
                this.addLog(`🚨 DESVENTAJA ACTIVADA para la siguiente ronda: [${this.activePerk.title}] - ${this.activePerk.description}`);
            }
        } else {
            this.alarmsTriggered++;
            this.addLog(`🚨 ¡ALARMA DISPARADA! Nivel de alarma: ${this.alarmsTriggered}/3.`);
            if (this.perksEnabled && this.perksDeck && this.alarmsTriggered < this.options.maxAlarms) {
                this.activePerk = this.perksDeck.draw('ventaja');
                this.drawnPerksHistory.push(this.activePerk);
                this.addLog(`⭐ VENTAJA ACTIVADA para la siguiente ronda: [${this.activePerk.title}] - ${this.activePerk.description}`);
            }
        }

        // Comprobar condiciones de victoria / derrota
        if (this.vaultsCracked >= this.options.maxVaults) {
            this.phase = 'game_over';
            this.gameResult = 'victory';
            this.addLog(`🎉 ¡¡VICTORIA DEL EQUIPO!! Lograron los 3 golpes maestros y escaparon con el botín.`);
        } else if (this.alarmsTriggered >= this.options.maxAlarms) {
            this.phase = 'game_over';
            this.gameResult = 'defeat';
            this.addLog(`💥 ¡¡DERROTA!! Sonaron 3 alarmas y la policía rodeó el lugar. Fin de la partida.`);
        } else {
            this.round++;
        }
    }

    addLog(msg) {
        const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        this.log.unshift(`[${time}] ${msg}`);
        if (this.log.length > 50) this.log.pop();
    }

    // Exportar estado sanitizado para red / UI
    getStateForPlayer(playerId) {
        const isRoundOver = ['round_end', 'game_over'].includes(this.phase);
        const curTurnPlayer = this.players[this.turnPlayerIndex];

        return {
            gameMode: this.gameMode,
            perksEnabled: this.perksEnabled,
            activePerk: this.activePerk ? { ...this.activePerk } : null,
            phase: this.phase,
            round: this.round,
            // The Gang
            vaultsCracked: this.vaultsCracked,
            alarmsTriggered: this.alarmsTriggered,
            maxVaults: this.options.maxVaults,
            maxAlarms: this.options.maxAlarms,
            phaseColor: this.getPhaseColor(),
            availableChips: this.availableChips,
            canAdvance: this.canAdvancePhase(),
            roundSuccess: this.roundSuccess,
            failureReason: this.failureReason,
            gameResult: this.gameResult || null,
            showdownStep: this.showdownStep,
            showdownResults: this.showdownResults.map(r => ({
                playerId: r.player.id,
                name: r.player.name,
                avatar: r.player.avatar,
                chip: r.player.chipsHistory.river,
                passed: r.passed,
                handName: r.bestHand.name,
                handDesc: r.bestHand.description,
                comparisonText: r.comparisonText
            })),
            // Texas Hold'em
            pot: this.pot,
            currentBet: this.currentBet,
            smallBlind: this.smallBlind,
            bigBlind: this.bigBlind,
            dealerIndex: this.dealerIndex,
            turnPlayerId: curTurnPlayer ? curTurnPlayer.id : null,
            holdemWinners: this.holdemWinners,
            communityCards: this.communityCards.map(c => ({
                id: c.id,
                rank: c.rank,
                suit: c.suit,
                label: c.label,
                symbol: c.suitSymbol,
                color: c.color,
                suitName: c.suitName
            })),
            players: this.players.map((p, idx) => {
                const isMe = p.id === playerId;
                const isRevealedInShowdown = this.showdownResults.some(r => r.player.id === p.id);
                const showCards = isMe || isRoundOver || isRevealedInShowdown || (this.gameMode === 'texas_holdem' && this.phase === 'showdown' && !p.folded);

                return {
                    id: p.id,
                    name: p.name,
                    avatar: p.avatar,
                    isBot: p.isBot,
                    currentChip: p.currentChip,
                    chipsHistory: p.chipsHistory,
                    ready: p.ready,
                    finalRank: isRoundOver ? p.finalRank : null,
                    // Propiedades Texas Hold'em
                    chips: p.chips,
                    currentBet: p.currentBet,
                    folded: p.folded,
                    allIn: p.allIn,
                    isDealer: (idx === this.dealerIndex),
                    isTurn: (idx === this.turnPlayerIndex),
                    cards: showCards ? p.cards.map(c => ({
                        id: c.id,
                        rank: c.rank,
                        suit: c.suit,
                        label: c.label,
                        symbol: c.suitSymbol,
                        color: c.color,
                        suitName: c.suitName
                    })) : [{ hidden: true }, { hidden: true }],
                    bestHand: (isMe || isRoundOver || isRevealedInShowdown) && p.bestHand ? {
                        name: p.bestHand.name,
                        description: p.bestHand.description,
                        category: p.bestHand.category
                    } : null
                };
            }),
            log: this.log
        };
    }

    // Serializar estado completo autoritativo para migración de anfitrión si el Host abandona
    serializeFullGame() {
        return {
            gameMode: this.gameMode,
            perksEnabled: this.perksEnabled,
            activePerk: this.activePerk,
            pot: this.pot,
            currentBet: this.currentBet,
            dealerIndex: this.dealerIndex,
            turnPlayerIndex: this.turnPlayerIndex,
            phase: this.phase,
            round: this.round,
            vaultsCracked: this.vaultsCracked,
            alarmsTriggered: this.alarmsTriggered,
            availableChips: this.availableChips,
            roundSuccess: this.roundSuccess,
            failureReason: this.failureReason,
            gameResult: this.gameResult || null,
            showdownStep: this.showdownStep,
            communityCards: this.communityCards.map(c => ({ rank: c.rank, suit: c.suit })),
            deckCards: this.deck.cards.map(c => ({ rank: c.rank, suit: c.suit })),
            players: this.players.map(p => ({
                id: p.id,
                name: p.name,
                avatar: p.avatar,
                isBot: p.isBot,
                cards: (p.cards || []).map(c => ({ rank: c.rank, suit: c.suit })),
                currentChip: p.currentChip,
                chipsHistory: Object.assign({}, p.chipsHistory),
                ready: p.ready,
                chips: p.chips,
                currentBet: p.currentBet,
                folded: p.folded,
                allIn: p.allIn,
                finalRank: p.finalRank || null
            })),
            log: this.log
        };
    }

    restoreFromSerialized(data) {
        if (!data) return;
        this.gameMode = data.gameMode || 'the_gang';
        this.perksEnabled = !!data.perksEnabled;
        this.activePerk = data.activePerk || null;
        this.pot = data.pot || 0;
        this.currentBet = data.currentBet || 0;
        this.dealerIndex = data.dealerIndex || 0;
        this.turnPlayerIndex = data.turnPlayerIndex || 0;
        this.phase = data.phase || 'lobby';
        this.round = data.round || 1;
        this.vaultsCracked = data.vaultsCracked || 0;
        this.alarmsTriggered = data.alarmsTriggered || 0;
        this.availableChips = data.availableChips || [];
        this.roundSuccess = data.roundSuccess;
        this.failureReason = data.failureReason;
        this.gameResult = data.gameResult || null;
        this.showdownStep = data.showdownStep || 0;
        this.communityCards = (data.communityCards || []).map(c => new Card(c.rank, c.suit));
        this.deck.cards = (data.deckCards || []).map(c => new Card(c.rank, c.suit));
        this.players = (data.players || []).map(p => {
            const restoredCards = (p.cards || []).map(c => new Card(c.rank, c.suit));
            let bestHand = null;
            if (restoredCards.length === 2) {
                bestHand = this.communityCards.length > 0
                    ? getBestHand([...restoredCards, ...this.communityCards])
                    : evaluatePartialHand(restoredCards);
            }
            return {
                id: p.id,
                name: p.name,
                avatar: p.avatar,
                isBot: !!p.isBot,
                cards: restoredCards,
                currentChip: p.currentChip,
                chipsHistory: Object.assign({ preflop: null, flop: null, turn: null, river: null }, p.chipsHistory),
                ready: !!p.ready,
                chips: p.chips !== undefined ? p.chips : 1000,
                currentBet: p.currentBet || 0,
                folded: !!p.folded,
                allIn: !!p.allIn,
                bestHand,
                finalRank: p.finalRank || null
            };
        });
        this.log = data.log || [];
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        OperacionBovedaGame,
        sanitizeAvatar,
        sanitizePlayerName,
        sanitizeChatMessage,
        isValidEmote,
        VALID_AVATAR_EMOJIS,
        DEFAULT_AVATAR,
        VALID_EMOTES
    };
}
