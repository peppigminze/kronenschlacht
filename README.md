# Kronenschlacht

Ein Clash-Royale-artiges Echtzeit-Kartenduell (Singleplayer vs. KI), gebaut als
PWA in reinem HTML/CSS/JS — keine externen Assets, keine Frameworks, keine
Abhängigkeiten. Läuft komplett offline nach dem ersten Laden.

**Warum Singleplayer vs. KI und kein Live-Multiplayer:** Echtes 1-vs-1 würde
einen Server für Matchmaking + Echtzeit-Sync brauchen. Das geht auf GitHub
Pages (statisches Hosting) nicht. Die KI ist reaktiv: sie verteidigt bedrohte
Türme, spielt Feuerball auf Gruppen oder schwache Türme, und startet
Offensiven, sobald genug Elixier gebankt ist.

## Features

- Elixier-System mit Doppel-Elixier in der letzten Minute
- 8 Karten: Ritter, Bogenschützinnen, Riese, Vasallen, Musketierin, Goblins,
  Babydrache, Feuerball — mit echter Deck-Rotation (Hand + verdeckte
  Nachziehreihe, genau wie im Original)
- 6 Türme (2× König, 4× Prinzessin), Kronen-Zählung, Brücken-Freischaltung
  nach zerstörtem Turm
- Echte Pfadfindung über die zwei Brücken (Lufteinheiten fliegen direkt)
- 3-Minuten-Timer, bei Gleichstand Verlängerung mit Sudden Death
- Canvas-Rendering mit Partikeln, Schatten, Turm-Treffer-Screenshake
- Synthetische Sound-Effekte per WebAudio (keine Audio-Dateien nötig)
- Als PWA installierbar (Manifest + Service Worker, offline-fähig)

## Deploy auf GitHub Pages

```bash
git init
git add .
git commit -m "Kronenschlacht"
git branch -M main
git remote add origin https://github.com/peppigminze/kronenschlacht.git
git push -u origin main
```

Dann in den Repo-Einstellungen: **Settings → Pages → Source: main / (root)**.
Nach ein bis zwei Minuten ist es live unter
`https://peppigminze.github.io/kronenschlacht/`.

## Auf dem Handy installieren

Seite in Chrome (Android) oder Safari (iOS) öffnen → "Zum Startbildschirm
hinzufügen". Danach läuft es als eigenständige App, auch offline.

## Dateien

- `index.html` — Markup, Styling, UI
- `game.js` — komplette Spiellogik (Elixier, KI, Kampf, Rendering)
- `pm-kit.js`, `pm-setup.js` — gemeinsame peppigminze-Leiste (Rück-Link zum Hub, Ton, Anleitung)
- `manifest.json`, `sw.js` — PWA-Konfiguration und Offline-Cache
- `icon-192.png`, `icon-512.png`, `icon-512-maskable.png` — App-Icons

## Bekannte Grenzen

- Kein echtes 1-vs-1 online (siehe oben)
- Kein lokales Speichern von Statistiken/Fortschritt — jedes Match ist
  eigenständig
- Die KI ist regelbasiert, kein Machine Learning — spielbar und reaktiv,
  aber nicht "perfekt"
