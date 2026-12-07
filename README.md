<img src="assets/icon.svg" width="64" height="64" alt="">

# Kleister & Gleis

You're on a 1990s Berlin U-Bahn poster crew. You scrape, paste and hang ads on the wall behind the tracks while trains keep running, and your lookout yells when one is coming.

```sh
npm install
npm run dev        # http://localhost:5173
```

Stations: Rosenthaler Platz, Heinrich-Heine-Straße, Hermannplatz (U8), Fehrbelliner Platz (U7). Colours are taken from reference photos.
Built with Three.js and Vite. All sound is synthesised, and the lookout's voice uses the browser's speech synthesis (German voice if your browser has one).

Assets: textures from [Poly Haven](https://polyhaven.com) (CC0). Characters and animations are the Mixamo models that ship with the three.js examples (`public/models`). The ads are fictional and drawn in code.
Dev shortcut: `?s=rosenthaler|heine|hermannplatz|fehrbelliner` skips the menu.
