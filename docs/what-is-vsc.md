# What Is VSC? — Visual Self-Contained Computing, explained

**VSC** stands for **Visual Self-Contained Computing**. It is an open document format —
`.vsc` — for content that is *computed*: animations, simulations, dashboards, kinetic
typography, 3D scenes, generative art, and video-like media. Everything a document needs
lives inside that single file: markup, styles, code, and every asset.

## The problem VSC solves

Traditional video formats (MP4, WebM, GIF) store **finished pixels**. They are the end
result of a creative process, frozen. That has real costs:

- **No editability.** Fixing a typo in an MP4 means re-rendering from a project folder you
  may no longer have.
- **No computability.** A particle simulation, a live data animation or a procedural
  texture cannot be expressed as finished pixels without losing its logic.
- **Fragile projects.** Editing tools keep assets in sprawling project directories; moving
  a project breaks it.
- **Poor fit for automation.** AI agents and scripts cannot easily *author* pixels — but
  they are excellent at writing code.

Meanwhile, plain HTML/CSS/JS files *can* express all of that — but as loose project
folders with external assets, they are not portable as one artifact.

## What VSC is

A `.vsc` file is a **UTF-8 HTML document** with:

1. a small **manifest** (`application/vnd.vsc.manifest+json`) — title, size, frame rate,
   duration, capabilities;
2. an optional **asset registry** — every embedded image/audio/font/model, with mime type,
   encoding (`utf8`, `base64`, `gzip+base64`) and a SHA-256 checksum;
3. an embedded **runtime shim** giving documents a deterministic clock, asset decoding and
   an offline audio render hook;
4. your readable HTML, CSS and JavaScript.

Open it in a browser: it runs. Open it in a text editor: it is inspectable and editable.
Open it in **VSC Player**: it plays, and can be rendered to **MP4 or WebM** frame-exactly.
Give it to an **AI agent** with the VSC Agent Plugin: it can be created, edited, validated,
executed and rendered programmatically.

## What VSC is not

- Not a new programming language — it is HTML/CSS/JS with conventions.
- Not a restricted "animation template" system — there is no whitelist of styles.
- Not a codec — output video is standard MP4/WebM via FFmpeg.
- Not an editor — VSC Player deliberately contains no editing UI; authoring happens in
  editors and agents.

## A 60-second example

```html
<script type="application/vnd.vsc.manifest+json">
{ "vsc": { "format": 1 }, "title": "Pulse", "width": 1280, "height": 720,
  "frameRate": 60, "duration": 4 }
</script>
<script id="vsc-runtime">/*! VSC Runtime … */</script>
<body style="margin:0;height:100vh;background:#0b1020">
  <div id="t" style="color:#22d3ee;font:700 64px system-ui;text-align:center;line-height:100vh">0.00</div>
  <script id="vsc-main">
    window.vsc.time.onFrame((t) => {
      document.getElementById("t").textContent = t.toFixed(2);
    });
  </script>
</body>
```

That file plays in any browser, and VSC Player exports it to a 4-second, frame-exact MP4.

## Where to go next

- [Create your first VSC document](create-vsc.md)
- [Render HTML/JS animations to MP4](render-html-to-mp4.md)
- [How AI agents use VSC](agents.md)
- [The full format specification](spec/VSC-FORMAT-SPEC.md)
