# Design direction: low tide, with the request as ink

Opening screen only, a draft for review. "Brandname" is a placeholder. Nothing is loaded from other sites.

Clear water runs over pale sand in many small streams, which keep joining until one current is left. The water is worked
out live (shallow water on a grid, WebGL2); it is not a film or a picture that gets moved. A clear bubble follows the mouse
or a finger: the water parts around it, and on dry sand it digs a track that fills with water and slowly closes again.
A click pours out some water.

The bubble is the visitor. A thread of magenta ink, the visitor's request, comes out of it and drifts down the current. On
dry sand the ink leaves a stain that dries up within seconds.

- To look at it, serve the repository (`python3 -m http.server`) and open `/ink/`. Add `?fps` to see how fast it runs, or
  `?blue` for the other colour that was tried.
- The streams are laid out from the boxes of the texts, so changing or moving a text moves the streams too.
- The thread is not a picture. It is three rows of points that the water moves (`src/9-ink.js`), so it bends and stretches
  but never tears.
- After a change in `src/`, run `sh ink/build.sh`, which joins the parts into `water.js`.
- People who ask their device for less motion get a single frame. Devices that are too slow get a still picture
  (`still-desk.webp`, `still-phone.webp`), so far without the ink.

## Credits

- Typeface: Familjen Grotesk, SIL Open Font License 1.1, see `fonts/OFL-Familjen-Grotesk.txt`.
