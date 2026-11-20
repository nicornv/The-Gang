// js/perks.js - Sistema de Ventajas y Desventajas para "Abrimela si podés"

const VENTAJAS_DEFINITIONS = [
    {
        id: 'ventaja_01',
        type: 'ventaja',
        title: 'Soplo del Informante',
        icon: '🕵️',
        badge: 'VENTAJA',
        description: 'Un contacto en la policía filtra información: se revela una carta comunitaria adicional antes de deliberar.'
    },
    {
        id: 'ventaja_02',
        type: 'ventaja',
        title: 'Infiltración Sigilosa',
        icon: '🕶️',
        badge: 'VENTAJA',
        description: 'Pisar sobre seguro: la próxima alarma que fuera a sonar queda anulada por completo.'
    },
    {
        id: 'ventaja_03',
        type: 'ventaja',
        title: 'Comodín del Hacker',
        icon: '💻',
        badge: 'VENTAJA',
        description: 'Acceso al sistema central: un jugador puede rectificar y cambiar su ficha incluso después de haber confirmado.'
    },
    {
        id: 'ventaja_04',
        type: 'ventaja',
        title: 'Caja de Herramientas',
        icon: '🧰',
        badge: 'VENTAJA',
        description: 'Margen de error calibrado: un empate en fuerza de mano durante el showdown se considera válido sin penalización.'
    },
    {
        id: 'ventaja_05',
        type: 'ventaja',
        title: 'Distracción Callejera',
        icon: '📢',
        badge: 'VENTAJA',
        description: 'Un cómplice detona fuegos artificiales afuera: permite reintentar la fase actual sin gastar ronda.'
    },
    {
        id: 'ventaja_06',
        type: 'ventaja',
        title: 'Interferencia Radial',
        icon: '📻',
        badge: 'VENTAJA',
        description: 'Bloqueador de frecuencias: las alarmas quedan temporalmente deshabilitadas durante esta ronda.'
    },
    {
        id: 'ventaja_07',
        type: 'ventaja',
        title: 'Copia de Respaldo',
        icon: '💾',
        badge: 'VENTAJA',
        description: 'Auditoría interna: los jugadores pueden inspeccionar discretamente una de las cartas ocultas de un compañero.'
    },
    {
        id: 'ventaja_08',
        type: 'ventaja',
        title: 'Ruta de Fuga Rápida',
        icon: '🏎️',
        badge: 'VENTAJA',
        description: 'Coordinación veloz: el equipo puede intercambiar dos fichas de estrella de manera directa e inmediata.'
    },
    {
        id: 'ventaja_09',
        type: 'ventaja',
        title: 'Bolsa de Sobornos',
        icon: '💰',
        badge: 'VENTAJA',
        description: 'Negociación bajo la mesa: se descarta la peor mano evaluada y se reparte un nuevo par de cartas.'
    },
    {
        id: 'ventaja_10',
        type: 'ventaja',
        title: 'Golpe Maestro',
        icon: '🏆',
        badge: 'VENTAJA',
        description: 'Precisión milimétrica: si la ronda concluye con éxito, se abren 2 bóvedas en lugar de 1.'
    }
];

const DESVENTAJAS_DEFINITIONS = [
    {
        id: 'desventaja_01',
        type: 'desventaja',
        title: 'Refuerzo Policial',
        icon: '🚔',
        badge: 'DESVENTAJA',
        description: 'Móviles adicionales en la zona: el límite máximo de alarmas permitidas antes de perder se reduce a 2.'
    },
    {
        id: 'desventaja_02',
        type: 'desventaja',
        title: 'Cámaras Térmicas',
        icon: '📹',
        badge: 'DESVENTAJA',
        description: 'Sensores de temperatura activos: no se permiten intercambios de fichas durante la fase del Flop.'
    },
    {
        id: 'desventaja_03',
        type: 'desventaja',
        title: 'Bloqueo de Frecuencia',
        icon: '📡',
        badge: 'DESVENTAJA',
        description: 'Ruido en los comunicadores: las fichas elegidas por los bots permanecen ocultas hasta confirmar todos.'
    },
    {
        id: 'desventaja_04',
        type: 'desventaja',
        title: 'Cerradura Biométrica',
        icon: '🔒',
        badge: 'DESVENTAJA',
        description: 'Seguridad estricta: se exige que el orden en el River sea estrictamente ascendente, sin empates.'
    },
    {
        id: 'desventaja_05',
        type: 'desventaja',
        title: 'Barrera Láser',
        icon: '🚨',
        badge: 'DESVENTAJA',
        description: 'Zona vedada: una ficha de estrella al azar queda bloqueada e inutilizable para todos los jugadores.'
    },
    {
        id: 'desventaja_06',
        type: 'desventaja',
        title: 'Guardias en Alerta',
        icon: '👮',
        badge: 'DESVENTAJA',
        description: 'Tensión máxima: cualquier error o fallo de orden durante el Showdown activará 2 alarmas simultáneas.'
    },
    {
        id: 'desventaja_07',
        type: 'desventaja',
        title: 'Inspección Invertida',
        icon: '🔎',
        badge: 'DESVENTAJA',
        description: 'Protocolo invertido: la resolución del Showdown se evalúa de mayor a menor fuerza.'
    },
    {
        id: 'desventaja_08',
        type: 'desventaja',
        title: 'Bóveda Reforzada',
        icon: '🏦',
        badge: 'DESVENTAJA',
        description: 'Cerradura secundaria activada: el equipo necesita abrir 4 bóvedas en total para lograr la victoria.'
    },
    {
        id: 'desventaja_09',
        type: 'desventaja',
        title: 'Cortocircuito en el Fieltro',
        icon: '⚡',
        badge: 'DESVENTAJA',
        description: 'Falla eléctrica: una carta comunitaria aleatoria del Flop es descartada y rebarajada.'
    },
    {
        id: 'desventaja_10',
        type: 'desventaja',
        title: 'Alarma Silenciosa',
        icon: '🔕',
        badge: 'DESVENTAJA',
        description: 'Llamada directa al cuartel: cometer un fallo en esta ronda provocará la derrota inmediata del equipo.'
    }
];

class PerksDeck {
    constructor() {
        this.availableVentajas = [...VENTAJAS_DEFINITIONS];
        this.availableDesventajas = [...DESVENTAJAS_DEFINITIONS];
        this.usedPerks = [];
    }

    draw(type) {
        const pool = (type === 'ventaja') ? this.availableVentajas : this.availableDesventajas;
        if (pool.length === 0) {
            const base = (type === 'ventaja') ? VENTAJAS_DEFINITIONS : DESVENTAJAS_DEFINITIONS;
            pool.push(...base);
        }
        const index = Math.floor(Math.random() * pool.length);
        const [card] = pool.splice(index, 1);
        const perkInstance = { ...card, drawnAt: Date.now() };
        this.usedPerks.push(perkInstance);
        return perkInstance;
    }

    drawVentaja() {
        return this.draw('ventaja');
    }

    drawDesventaja() {
        return this.draw('desventaja');
    }

    reset() {
        this.availableVentajas = [...VENTAJAS_DEFINITIONS];
        this.availableDesventajas = [...DESVENTAJAS_DEFINITIONS];
        this.usedPerks = [];
    }
}

// Export for Browser & Node.js
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        VENTAJAS_DEFINITIONS,
        DESVENTAJAS_DEFINITIONS,
        PerksDeck
    };
}
