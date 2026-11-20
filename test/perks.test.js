// test/perks.test.js
const test = require('node:test');
const assert = require('node:assert');
const { VENTAJAS_DEFINITIONS, DESVENTAJAS_DEFINITIONS, PerksDeck } = require('../js/perks.js');
const { OperacionBovedaGame } = require('../js/game.js');
const { Card } = require('../js/poker.js');

test('PerksDeck - Definitions completeness (10 Ventajas + 10 Desventajas)', () => {
    assert.strictEqual(VENTAJAS_DEFINITIONS.length, 10, 'Deben existir exactamente 10 cartas de ventaja');
    assert.strictEqual(DESVENTAJAS_DEFINITIONS.length, 10, 'Deben existir exactamente 10 cartas de desventaja');

    VENTAJAS_DEFINITIONS.forEach((perk, idx) => {
        assert.ok(perk.id, `Ventaja #${idx + 1} debe tener id`);
        assert.strictEqual(perk.type, 'ventaja');
        assert.ok(perk.title, `Ventaja ${perk.id} debe tener title`);
        assert.ok(perk.description, `Ventaja ${perk.id} debe tener description`);
        assert.ok(perk.icon, `Ventaja ${perk.id} debe tener icon`);
    });

    DESVENTAJAS_DEFINITIONS.forEach((perk, idx) => {
        assert.ok(perk.id, `Desventaja #${idx + 1} debe tener id`);
        assert.strictEqual(perk.type, 'desventaja');
        assert.ok(perk.title, `Desventaja ${perk.id} debe tener title`);
        assert.ok(perk.description, `Desventaja ${perk.id} debe tener description`);
        assert.ok(perk.icon, `Desventaja ${perk.id} debe tener icon`);
    });
});

test('PerksDeck - Drawing without duplicates and reset', () => {
    const deck = new PerksDeck();
    const drawnVentajas = [];

    for (let i = 0; i < 10; i++) {
        const card = deck.drawVentaja();
        assert.ok(card);
        assert.strictEqual(card.type, 'ventaja');
        assert.ok(!drawnVentajas.includes(card.id));
        drawnVentajas.push(card.id);
    }

    assert.strictEqual(deck.availableVentajas.length, 0);
    // Draw 11th card auto-reshuffles
    const nextVentaja = deck.drawVentaja();
    assert.ok(nextVentaja);
    assert.strictEqual(deck.availableVentajas.length, 9);

    const drawnDesventajas = [];
    for (let i = 0; i < 10; i++) {
        const card = deck.drawDesventaja();
        assert.ok(card);
        assert.strictEqual(card.type, 'desventaja');
        assert.ok(!drawnDesventajas.includes(card.id));
        drawnDesventajas.push(card.id);
    }
});

test('OperacionBovedaGame - Perks integration on win (Desventaja) and loss (Ventaja)', () => {
    const game = new OperacionBovedaGame({ minPlayers: 3 });
    game.addPlayer('p1', 'Alice', '🕵️');
    game.addPlayer('p2', 'Bob', '🧠');
    game.addPlayer('p3', 'Charlie', '🕶️');
    game.setRoomSettings({ gameMode: 'the_gang', perksEnabled: true });

    assert.strictEqual(game.perksEnabled, true);
    assert.ok(game.perksDeck);

    // Caso 1: Alarma disparada (ronda perdida) -> Roba Ventaja de auxilio
    game.roundSuccess = false;
    game.concludeRound();
    assert.ok(game.activePerk);
    assert.strictEqual(game.activePerk.type, 'ventaja');

    // Caso 2: Bóveda abierta (ronda ganada) -> Roba Desventaja para subir dificultad
    game.roundSuccess = true;
    game.concludeRound();
    assert.ok(game.activePerk);
    assert.strictEqual(game.activePerk.type, 'desventaja');
});
