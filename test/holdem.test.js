// test/holdem.test.js
const test = require('node:test');
const assert = require('node:assert');
const { OperacionBovedaGame } = require('../js/game.js');
const { Card } = require('../js/poker.js');

test('Texas Hold\'em - Setup, Blinds and Initial State with 2 players', () => {
    const game = new OperacionBovedaGame({ minPlayers: 2, maxPlayers: 8 });
    game.addPlayer('p1', 'Alice', '🕵️');
    game.addPlayer('p2', 'Bob', '🧠');
    game.setRoomSettings({ gameMode: 'texas_holdem', perksEnabled: false });

    assert.strictEqual(game.gameMode, 'texas_holdem');
    const started = game.startNewGame();
    assert.strictEqual(started.success, true);

    assert.strictEqual(game.phase, 'preflop');
    assert.strictEqual(game.pot, 30); // SB (10) + BB (20)
    assert.strictEqual(game.currentBet, 20);

    const p1 = game.players.find(p => p.id === 'p1');
    const p2 = game.players.find(p => p.id === 'p2');

    // En heads-up, Dealer es p1 (SB = 10, chips = 990), p2 es BB (20, chips = 980)
    assert.strictEqual(p1.chips, 990);
    assert.strictEqual(p2.chips, 980);
    assert.strictEqual(p1.cards.length, 2);
    assert.strictEqual(p2.cards.length, 2);
    assert.strictEqual(game.communityCards.length, 0);

    // Turno inicial en heads-up preflop es del Small Blind (p1)
    assert.strictEqual(game.turnPlayerId, 'p1');
});

test('Texas Hold\'em - Fold gives pot directly to the remaining player', () => {
    const game = new OperacionBovedaGame({ minPlayers: 2 });
    game.addPlayer('p1', 'Alice', '🕵️');
    game.addPlayer('p2', 'Bob', '🧠');
    game.setRoomSettings({ gameMode: 'texas_holdem', perksEnabled: false });
    game.startNewGame();

    // p1 tiene el turno y foldea
    const res = game.handleHoldemAction('p1', 'fold');
    assert.strictEqual(res.success, true);

    const p1 = game.players.find(p => p.id === 'p1');
    const p2 = game.players.find(p => p.id === 'p2');

    assert.strictEqual(p1.folded, true);
    assert.strictEqual(game.phase, 'round_end');
    // p2 gana el bote acumulado (30) -> 980 + 30 = 1010
    assert.strictEqual(p2.chips, 1010);
});

test('Texas Hold\'em - Betting cycle through Preflop, Flop, Turn, River to Showdown', () => {
    const game = new OperacionBovedaGame({ minPlayers: 2 });
    game.addPlayer('p1', 'Alice', '🕵️');
    game.addPlayer('p2', 'Bob', '🧠');
    game.setRoomSettings({ gameMode: 'texas_holdem', perksEnabled: false });
    game.startNewGame();

    // 1. Preflop:
    // p1 (SB, apostó 10) hace CALL de 10 más (igualando BB de 20)
    let act = game.handleHoldemAction('p1', 'call');
    assert.strictEqual(act.success, true);
    assert.strictEqual(game.turnPlayerId, 'p2');

    // p2 (BB, apostó 20) hace CHECK
    act = game.handleHoldemAction('p2', 'check');
    assert.strictEqual(act.success, true);

    // Debe avanzar al FLOP (3 cartas comunitarias en mesa)
    assert.strictEqual(game.phase, 'flop');
    assert.strictEqual(game.communityCards.length, 3);
    assert.strictEqual(game.pot, 40); // 20 + 20

    // 2. Flop:
    // Ambos pasan (check)
    act = game.handleHoldemAction(game.turnPlayerId, 'check');
    assert.strictEqual(act.success, true);
    act = game.handleHoldemAction(game.turnPlayerId, 'check');
    assert.strictEqual(act.success, true);

    // Debe avanzar al TURN (4 cartas comunitarias)
    assert.strictEqual(game.phase, 'turn');
    assert.strictEqual(game.communityCards.length, 4);

    // 3. Turn:
    // Jugador 1 hace RAISE a 50
    const firstTurnPlayer = game.turnPlayerId;
    act = game.handleHoldemAction(firstTurnPlayer, 'raise', 50);
    assert.strictEqual(act.success, true);
    assert.strictEqual(game.currentBet, 50);

    // Jugador 2 hace CALL
    const secondTurnPlayer = game.turnPlayerId;
    act = game.handleHoldemAction(secondTurnPlayer, 'call');
    assert.strictEqual(act.success, true);

    // Debe avanzar al RIVER (5 cartas comunitarias)
    assert.strictEqual(game.phase, 'river');
    assert.strictEqual(game.communityCards.length, 5);
    assert.strictEqual(game.pot, 140); // 40 + 50 + 50

    // 4. River:
    // Ambos checkean para ir al Showdown
    act = game.handleHoldemAction(game.turnPlayerId, 'check');
    assert.strictEqual(act.success, true);
    act = game.handleHoldemAction(game.turnPlayerId, 'check');
    assert.strictEqual(act.success, true);

    // Fase finaliza en round_end con ganador definido
    assert.strictEqual(game.phase, 'round_end');
    const p1 = game.players.find(p => p.id === 'p1');
    const p2 = game.players.find(p => p.id === 'p2');
    const totalChips = p1.chips + p2.chips;
    assert.strictEqual(totalChips, 2000, 'La suma total de fichas en la mesa debe conservarse exactamente');
});
