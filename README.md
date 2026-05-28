# 5 Crowns Score Tracker

A digital score tracker for the [5 Crowns](https://www.setgame.com/game/five_crowns) card game by Set Enterprises.

## Features

- 🎴 Tracks all 11 rounds (3s through Kings)
- 🃏 Shows the wild card for each round
- 🏅 Live leaderboard after every round
- 📊 Round-by-round score history
- 💾 Persistent storage — resumes if you close the tab
- 👥 Saved player name presets
- 🏆 Game history with past winners
- 🔊 Synthesized sound effects (mutable)
- 🎉 Confetti celebration on the win screen

## Getting Started

```bash
npm install
npm run dev
```

Then open [http://localhost:5173](http://localhost:5173) in your browser.

## Build for Production

```bash
npm run build
```

Output goes to the `dist/` folder — ready to deploy to GitHub Pages, Netlify, Vercel, etc.

## Deploy to GitHub Pages

1. Install the gh-pages package:
   ```bash
   npm install --save-dev gh-pages
   ```

2. Add to `package.json` scripts:
   ```json
   "deploy": "gh-pages -d dist"
   ```

3. Build and deploy:
   ```bash
   npm run build && npm run deploy
   ```

## Tech Stack

- [React 18](https://react.dev/)
- [Vite 5](https://vitejs.dev/)
- Web Audio API (sound synthesis)
- localStorage (persistence)
- Google Fonts: Cinzel Decorative, Cinzel, Lora
