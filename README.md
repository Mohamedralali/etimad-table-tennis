# Etimad Table Tennis Tour · IDEX Edition

A 3D table tennis game in a single HTML file, made for the Etimad booth at IDEX.

**Play:** https://mohamedralali.github.io/etimad-table-tennis/

## Modes
- **Quick match** against the Etimad AI (Rookie, Pro, Legend)
- **Play online** 1 vs 1 between two laptops: one creates a match and shares the code or invite link, the other joins
- **World tour**: five rivals to the grand final
- **Booth challenge**: 3 lives, leaderboard saved on the laptop

## Controls
Move the mouse to move the paddle. Flick up as you hit for power, pull back for a drop shot. Hit at the top of the bounce for PERFECT; three perfects charge BOOST. Click or Space to serve, Esc to pause.

## Editing
The game is built from `src/` into `index.html`:

```
node build.js
```

`vendor/` holds Three.js r149, PeerJS 1.5 and the Rajdhani font, all embedded into the page so it also works offline (except online play).
