// The two Blender crops share the still's 1080 × 780 coordinate system.
ImperialUI.playScene(document.querySelector('.store-model'), {
  trigger: document.querySelector('[data-hub-continue]'),
  duration: 3250,
  rest: 2200,
  layers: {
    attendant: { src: '/assets/store/greeting.webp', x: 36, y: 270, width: 276, height: 228, columns: 5 },
    door: { src: '/assets/store/door.webp', x: 528, y: 252, width: 264, height: 396, columns: 4 },
  },
  draw(ms, { door, attendant }) {
    const progress = t => Math.max(0, Math.min(1, t));
    const swing = progress(Math.min(ms, 3250 - ms) / 850);
    door(Math.round(8 - 8 * Math.cos(Math.PI * swing)));
    const wave = progress((ms - 280) / 1550);
    const blink = Math.round(4 * Math.sin(Math.PI * progress((ms - 2020) / 180)));
    attendant(blink ? 16 + blink : Math.round(8 - 8 * Math.cos(4 * Math.PI * wave)));
  },
});
