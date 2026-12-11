/* pm-setup.js – bindet die gemeinsame peppigminze-Leiste (pm-kit.js) an Kronenschlacht an:
   Rück-Link zum Hub, Ton-Knopf und das einheitliche Anleitungs-Fenster. */
(function () {
  'use strict';
  if (!window.PMKit) return;

  function visible(id) {
    var el = document.getElementById(id);
    return !!el && !el.classList.contains('hidden');
  }

  window.pmKit = PMKit.mount({
    id: 'kronenschlacht',
    name: 'Kronenschlacht',
    theme: {
      bg: '#0a1420',
      surface: '#122135',
      text: '#e9dcbb',
      muted: '#9fb4cc',
      accent: '#f2cd76',
      onAccent: '#3a2708',
      line: 'rgba(51, 80, 122, 0.7)',
      lineStrong: 'rgba(216, 174, 76, 0.5)',
      font: '"Trebuchet MS", "Segoe UI", system-ui, sans-serif',
      radius: 12,
    },
    // Im Kampf ist die obere Leiste mit Kronen und Timer belegt und es gibt keine Pause → Kit ausblenden.
    mode: function () {
      if (visible('startScreen')) return 'home';
      if (visible('howtoScreen') || visible('gameOverScreen')) return 'menu';
      return 'off';
    },
    hubModes: ['home', 'menu'],
    sound: {
      get: function () {
        return !Sound.isMuted();
      },
      set: function (on) {
        if (on === Sound.isMuted()) Sound.toggle();
        if (on) Sound.unlock();
      },
      persist: true, // Kronenschlacht speichert den Ton-Zustand selbst nicht
    },
    info: {
      title: 'So spielst du Kronenschlacht',
      intro: 'Echtzeit-Kartenduell gegen die KI: Setze Truppen und zerstöre die Türme des Gegners, bevor er deine erwischt.',
      sections: [
        {
          h: 'Ziel',
          p: 'Zerstörst du den Königsturm, gewinnst du sofort. Jeder Prinzessinnenturm bringt eine Krone. Nach 3 Minuten entscheidet die Kronenzahl.',
        },
        {
          h: 'Steuerung',
          keys: [
            ['Karte antippen', 'Karte auswählen'],
            ['Feld antippen', 'Truppe in der grünen Zone setzen'],
          ],
        },
        {
          h: 'Elixier',
          p: 'Elixier füllt sich von selbst (max. 10) und jede Karte kostet welches. In der letzten Minute läuft doppeltes Elixier.',
        },
        {
          h: 'Tipps',
          list: [
            'Ein zerstörter Prinzessinnenturm öffnet dir die Brücke auf seiner Spur.',
            'Unentschieden nach 3 Minuten → Verlängerung mit doppeltem Elixier und plötzlichem Tod.',
            'Links neben der Elixierleiste siehst du deine nächste Karte.',
          ],
        },
      ],
    },
  });
})();
