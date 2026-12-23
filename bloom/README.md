# Design direction: real sea currents from space

Opening screen only, a draft for review. "Brandname" is a placeholder. Nothing is loaded from other sites.

- `index.html`: the first version, with a still photo. Open it in a browser; there is no build step.
- `live/`: the second version, with moving water and a bubble that follows the mouse or a finger (WebGL2). Browsers
  don't allow this from a plain file, so serve this folder (`python3 -m http.server`) and open `/live/`. After a change
  in `live/src/`, run `sh live/build.sh`, which joins the parts into `water.js`. Add `?fps` to the address to see how
  fast it runs. People who ask their device for less motion, and devices that are too slow, get a still picture.
  `sea.webp` (how milky the water is) and `flow.json` (which way it runs) come from the same satellite data. The picture
  shows the lines of the current, but not its direction, so the direction is a guess.

## Credits

- Photo: the Baltic Sea at about 57.4 N 20.3 E, 25 July 2018. Contains modified Copernicus Sentinel data 2018
  (Sentinel-2). Cropped, coloured, smoothed and partly darkened for this page.
- Typeface: Familjen Grotesk, SIL Open Font License 1.1, see `fonts/OFL-Familjen-Grotesk.txt`.
