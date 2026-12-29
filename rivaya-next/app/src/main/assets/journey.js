/* RIVAYA — чистый расчёт маршрута, без сети, хранилища и доступа к HealthKit. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Journey = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const worlds = Object.freeze([
    { name: 'Долина огней', length: 8000 },
    { name: 'Снежные горы', length: 15000 },
    { name: 'Затерянный остров', length: 25000 },
    { name: 'Золотая пустыня', length: 35000 },
    { name: 'Небесное королевство', length: 50000 }
  ].map(Object.freeze));
  const cycleLength = worlds.reduce((n, world) => n + world.length, 0);
  const count = n => Number.isSafeInteger(n) && n >= 0;
  // Ключ уже обозначает локальный день. Не переводим его в другой часовой пояс.
  function validDay(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
    const [y, m, d] = key.split('-').map(Number);
    const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
    return y > 0 && d > 0 && d <= [0,31,leap ? 29 : 28,31,30,31,30,31,31,30,31,30,31][m];
  }

  function position(total) {
    if (!count(total)) throw new TypeError('Invalid journey total');
    // Деление по полным кругам ограничивает поиск пятью проверками.
    let inWorld = total % cycleLength;
    const loops = (total - inWorld) / cycleLength;
    let worldIndex = 0;
    while (inWorld >= worlds[worldIndex].length) {
      inWorld -= worlds[worldIndex++].length;
    }
    const { name: worldName, length } = worlds[worldIndex];
    return { total, worldIndex, worldName, completed: loops * worlds.length + worldIndex,
      cycle: loops + 1, inWorld, length, remaining: length - inWorld, ratio: inWorld / length };
  }

  return Object.freeze({ position, validDay, worlds, cycleLength });
});
