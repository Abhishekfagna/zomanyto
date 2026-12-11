# zomanyto

**Anti-UX, Nº 01: the search bar that searches you.**

A perfectly normal food delivery app. Tap the search bar and, instead of a keyboard, the whole screen gets pulled into the caret and you fall into a 360° void of 5,080 dishes.

It is a joke about choice overload, and the first piece in a series of deliberately bad interface components.

## Try it

- Drag to look around
- Scroll (or pinch) to drift
- Tap a dish to pull it close
- Press `Esc` to climb back out

## How it works

- Plain HTML, CSS and JavaScript. No build step.
- [three.js](https://threejs.org) draws every dish tile in a single instanced draw call.
- 166 food photos are packed into one texture atlas at load time.
- The "suck-in" is plain DOM: every element is animated toward the caret, nearest first, while a `clip-path` circle opens onto the WebGL canvas.

## Run locally

```bash
python3 -m http.server 4477
```

Then open http://127.0.0.1:4477/

## Credits

Food photos are from [Unsplash](https://unsplash.com), used under the Unsplash License.

This is a parody. It is not affiliated with any food delivery company.
