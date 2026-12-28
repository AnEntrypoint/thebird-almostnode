# Feature 14: tiled layout, live witness

Driven on the live page (relay on http://127.0.0.1:8791, open-source Chromium over the DevTools protocol, the agent answered by a scripted OpenAI-compatible stub that turns `tool {json}` into a thebird_layout call). Every layout change went through the agent tool or through clicks on the page.

| Step | Result |
|---|---|
| Default with terminal and two panels | 3 tiles, 0 overlaps, grid fills the area |
| place weather-widget at 12,0 12x8 | placed, widget-test auto-placed below, 0 overlaps |
| place widget-test over an occupied area | refused: "no free space for panel:widget-test: it overlaps another tile" |
| split terminal with widget-test, column, 0.6 | two stacked tiles, 0 overlaps |
| hide terminal | refused: "the terminal stays visible and cannot be hidden" |
| hide, then show weather-widget | tile leaves and re-flows, then returns, 0 overlaps |
| tabs widget-test + weather-widget, active weather | one visible tile, 0 overlaps |
| activate widget-test | the other tab shows |
| grid, 2 columns | 2 tiles side by side, 0 overlaps, nothing unplaced |
| panel enlarge button (header) | widget-test fills the area, layout bar shows terminal, weather, widget-test |
| switch in layout bar to weather-widget | weather-widget is the full-screen tile |
| terminal full-screen button | terminal fills the area |
| refresh while full-screen | full-screen tile restored (term:primary) |
| layout bar leave | the grid is restored, identical rectangles |
| refresh again | identical rectangles to before leaving |

Also checked: panel resize handles are off (`resize: none`), so no dividers. Unit tests in test/tile-plan.test.mjs cover the reducer (13 + 2 cases).

Design notes: the layout is a 24 by 24 grid stored in localStorage (`thebird.layout`). Auto placement fills free space when the agent has not placed a tile. Full-screen hides the other tiles while the terminal is full-screen; the terminal is visible in the layout whenever full-screen is off.
