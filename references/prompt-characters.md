# Prompt: characters that are outlined, then colored

Replace only the character description. Keep the style block identical across every image of the same video.

```
STYLE (identical in every image): high-quality modern whiteboard-animation cartoon illustration, like a premium
explainer video. Clean, confident, UNIFORM thick pure-black marker outlines (about 6-8px at 1024px), all shapes
closed, every color area fully enclosed by black lines. Flat solid color fills only: NO gradients, NO shading,
NO texture, NO hatching, NO highlights; at most one flat darker shadow tone per area. Warm friendly palette:
navy, orange, sky blue, teal, warm skin tones, soft yellow. Full body, front 3/4 view, centered, standing,
nothing cut by the image edges, generous ~10% margin all around.
BACKGROUND: flat solid pure magenta #FF00FF chroma-key, no gradient, no floor line, no ground shadow, no vignette.
No pink, purple or magenta inside the character. No text, letters, numbers, logos or watermarks.
Portrait 2:3 (1024x1536), PNG.

CHARACTER: <who, clothes with explicit colors, pose, props, emotion>
```

Example pair used in the demo (request both in one call so the character stays the same):
1. `owner-stressed` - a small-business owner in an orange baseball cap, navy t-shirt, jeans and sneakers, overwhelmed:
   a phone exploding with empty colored chat bubbles in one hand, a messy stack of papers under the other arm.
2. `owner-happy` - THE SAME man (same face, cap and clothes), calm and smiling, thumbs-up, next to a small friendly
   round robot (white body, teal accents, happy screen-face) holding a tablet with a big green check mark.

Check by eye: continuous thick outlines, flat colors, correct anatomy, flat magenta, no text, nothing cropped.
Then: `python3 assets/pack_color_char.py assets/chars/source/<name>.png <slug> --max 1100 --line 45 --k 18`.
