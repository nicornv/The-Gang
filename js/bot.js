// bot.js - Lógica y comportamiento de cómplices IA para pruebas o partidas con pocos jugadores

if (typeof module !== 'undefined' && typeof require !== 'undefined') {
    if (typeof HAND_CATEGORIES === 'undefined' || typeof getBestHand === 'undefined') {
        const poker = require('./poker.js');
        global.HAND_CATEGORIES = poker.HAND_CATEGORIES;
        global.getBestHand = poker.getBestHand;
    }
}

const BOT_NAMES = [
    { name: 'El Cerebro', avatar: '🧠' },
    { name: 'La Sombra', avatar: '🕶️' },
    { name: 'El Cerrajero', avatar: '🔑' },
    { name: 'La Hacker', avatar: '💻' },
    { name: 'El Piloto', avatar: '🏎️' },
    { name: 'El Demoledor', avatar: '🧨' }
];

class BotPlayer {
    static estimatePreflopStrength(c1, c2) {
        const sorted = [c1, c2].sort((a, b) => b.rank - a.rank);
        const isPair = sorted[0].rank === sorted[1].rank;
        const isSuited = sorted[0].suit === sorted[1].suit;
        const diff = sorted[0].rank - sorted[1].rank;
        const high = sorted[0].rank;
        const low = sorted[1].rank;

        // Chen Formula aproximada para fuerza preflop (escala 0 - 20)
        let score = 0;
        if (high === 14) score = 10;
        else if (high === 13) score = 8;
        else if (high === 12) score = 7;
        else if (high === 11) score = 6;
        else score = high / 2;

        if (isPair) {
            score = Math.max(score * 2, 5);
        }
        if (isSuited) {
            score += 2;
        }
        if (!isPair) {
            if (diff === 1) score += 1;
            else if (diff === 2) score += 0;
            else if (diff >= 4) score -= (diff - 3);
        }
        return Math.max(1, score);
    }

    static estimateHandPercentile(bestHand, phase) {
        // Devuelve un valor aproximado de percentil entre 0.0 (peor mano) y 1.0 (mano invencible)
        const cat = bestHand.category;

        // HIGH_CARD (1): 0.05 a 0.25 según cartas altas
        if (cat === HAND_CATEGORIES.HIGH_CARD) {
            const highRank = bestHand.score[1] || 10;
            return 0.05 + (highRank - 7) * 0.02;
        }
        // ONE_PAIR (2): 0.25 a 0.55
        if (cat === HAND_CATEGORIES.ONE_PAIR) {
            const pairRank = bestHand.score[1] || 8;
            return 0.28 + (pairRank - 2) * 0.02;
        }
        // TWO_PAIR (3): 0.55 a 0.75
        if (cat === HAND_CATEGORIES.TWO_PAIR) {
            const highPair = bestHand.score[1] || 10;
            return 0.58 + (highPair - 4) * 0.015;
        }
        // THREE_OF_A_KIND (4): 0.75 a 0.85
        if (cat === HAND_CATEGORIES.THREE_OF_A_KIND) {
            const r = bestHand.score[1] || 8;
            return 0.76 + (r - 2) * 0.007;
        }
        // STRAIGHT (5): 0.85 a 0.90
        if (cat === HAND_CATEGORIES.STRAIGHT) {
            return 0.86;
        }
        // FLUSH (6): 0.90 a 0.94
        if (cat === HAND_CATEGORIES.FLUSH) {
            return 0.91;
        }
        // FULL_HOUSE (7): 0.94 a 0.98
        if (cat === HAND_CATEGORIES.FULL_HOUSE) {
            return 0.95;
        }
        // FOUR_OF_A_KIND o superior (8..10)
        return 0.99;
    }

    static getIdealStar(botCards, communityCards, phase, totalPlayers) {
        let targetPercentile = 0.5;

        if (phase === 'preflop') {
            const chen = BotPlayer.estimatePreflopStrength(botCards[0], botCards[1]);
            // Chen suele ir de ~ -1 a 20
            targetPercentile = Math.max(0.05, Math.min(0.95, chen / 18));
        } else {
            const allCards = [...botCards, ...communityCards];
            const best = getBestHand(allCards);
            targetPercentile = BotPlayer.estimateHandPercentile(best, phase);
        }

        // Mapear el percentil al rango de estrellas 1..totalPlayers
        const idealStar = Math.round(1 + targetPercentile * (totalPlayers - 1));
        return Math.max(1, Math.min(totalPlayers, idealStar));
    }

    // Decide qué ficha (1..totalPlayers) debería tomar el bot
    static chooseChip(botCards, communityCards, phase, totalPlayers, availableChips) {
        if (!availableChips || availableChips.length === 0) return 1;

        const clampedStar = BotPlayer.getIdealStar(botCards, communityCards, phase, totalPlayers);

        // Si la ficha ideal está disponible en la mesa, tomarla
        if (availableChips.includes(clampedStar)) {
            return clampedStar;
        }

        // Si no está disponible, buscar la más cercana disponible
        let bestDist = 999;
        let chosen = availableChips[0];
        for (const chip of availableChips) {
            const dist = Math.abs(chip - clampedStar);
            if (dist < bestDist) {
                bestDist = dist;
                chosen = chip;
            }
        }
        return chosen;
    }

    // Regla de aceptación de intercambio para bots:
    // Acepta solo si recibe una ficha no-nula y dicha ficha ofrecida está ESTRICTAMENTE más cerca
    // de su ficha ideal que la ficha que tiene actualmente.
    static shouldAcceptSwap(botCards, communityCards, phase, totalPlayers, currentChip, offeredChip) {
        if (offeredChip === null || offeredChip === undefined || typeof offeredChip !== 'number') {
            return false;
        }
        if (currentChip === null || currentChip === undefined || typeof currentChip !== 'number') {
            return true;
        }
        const idealStar = BotPlayer.getIdealStar(botCards, communityCards, phase, totalPlayers);
        const currentDist = Math.abs(currentChip - idealStar);
        const offeredDist = Math.abs(offeredChip - idealStar);
        return offeredDist < currentDist;
    }

    // Toma de decisiones para Bots en modo Texas Hold'em clásico
    static decideHoldemAction(bot, state) {
        if (!bot || !state) return { action: 'check' };
        const currentBet = state.currentBet || 0;
        const myBet = bot.currentBet || 0;
        const toCall = Math.max(0, currentBet - myBet);
        const canCheck = (toCall === 0);

        let strength = 0.35;
        if (state.phase === 'preflop' && bot.cards && bot.cards.length === 2) {
            const chen = this.estimatePreflopStrength(bot.cards[0], bot.cards[1]);
            strength = Math.min(1.0, chen / 12);
        } else if (bot.bestHand) {
            strength = this.estimateHandPercentile(bot.bestHand, state.phase);
        }

        // Si tiene mano fuerte y fichas de sobra: subir (Raise)
        const bb = state.bigBlind || 20;
        if (strength >= 0.70 && bot.chips > toCall + bb) {
            const minRaise = currentBet + bb;
            return { action: 'raise', amount: minRaise };
        }

        // Si pasar es gratis, siempre pasa
        if (canCheck) {
            return { action: 'check' };
        }

        // Si cuesta pagar: iguala si la mano tiene valor o el precio es bajo
        if (strength >= 0.35 || toCall <= bb * 1.5) {
            return { action: 'call' };
        }

        // En caso de mano floja con apuesta alta: se retira
        return { action: 'fold' };
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { BotPlayer, BOT_NAMES };
}
