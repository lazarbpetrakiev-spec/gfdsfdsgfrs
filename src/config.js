/**
 * Global game configuration, tuning constants, and user preferences.
 */
export const CONFIG = {
  world: {
    groundRadius: 12000,
    playRadius: 4800,
    minAltitude: 12,
    maxAltitude: 2200,
    spawnAltitude: 160,
    mountainCount: 38,
    cloudCount: 75,
    skyRingCount: 16,
  },

  flight: {
    modes: {
      STALL: {
        name: 'STALL',
        turnScale: 0.55,
      },
      NORMAL: {
        name: 'NORMAL',
        minSpeed: 0,
        cruiseSpeed: 72,
        maxSpeed: 135,
        accel: 75,
        turnScale: 1.0,
      },
      TURBO: {
        name: 'TURBO',
        minSpeed: 135,
        cruiseSpeed: 185,
        maxSpeed: 215,
        accel: 190,
        turnScale: 1.15,
      },
      SUPERSONIC: {
        name: 'SUPERSONIC',
        minSpeed: 268,
        cruiseSpeed: 430,
        maxSpeed: 520,
        accel: 460,
        turnScale: 1.25,
      },
    },
    gravity: 26,
    stallSpeed: 26,
    supersonicSpeedThreshold: 268,
    displayMultiplier: 4.6,
    basePitchRate: 1.85,
    baseYawRate: 1.75,
    baseRollRate: 2.8,
    barrelRollDuration: 0.46,
    barrelRollDodgeBoost: 45,
    verticalLoopDuration: 0.95,
    comfortAutoLevelRate: 2.2,
  },

  weapons: {
    cooldown: 0.11,
    projectileSpeed: 680,
    projectileLifetime: 2.2,
    poolSize: 64,
    enemyBoltPoolSize: 28,
    enemyBoltSpeed: 210,
    enemyBoltLifetime: 3.5,
    hitRadius: 7.2,
  },

  enemies: {
    maxActive: 18,
    respawnDelay: 1.6,
    patrolRadius: 2200,
    spawnMinDist: 260,
    spawnMaxDist: 1650,
    scorePerKill: 100,
    supersonicBonus: 50,
  },

  effects: {
    particlePoolSize: 240,
    speedLinePoolSize: 110,
    trailPoolSize: 160,
  },
};

export const SETTINGS = {
  sensitivity: 1.0,
  comfortMode: true,
  invertPitch: false,
  soundEnabled: true,
};
