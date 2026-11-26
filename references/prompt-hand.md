# Prompt: the whiteboard hand

Use with any image model (GPT image, Gemini, Midjourney, Flux...). Generate 2 variants and keep the best.

```
Photorealistic studio photo of a single adult RIGHT HAND holding a black whiteboard marker in a natural, relaxed
writing grip, like the hand in a whiteboard explainer animation. Camera from above at about 45 degrees, as if the
hand is writing on a flat board.
Mandatory composition (the marker tip must follow the line in the video):
- The marker points DOWN-LEFT: its tip is in the LOWER-LEFT area (about 15% from the left edge, about 70% down),
  clearly visible, uncapped, touching nothing.
- The hand is above-right of the tip; the forearm continues diagonally and EXITS the frame at the right edge /
  upper-right corner (the forearm is the only thing allowed to touch an edge).
- Wrist covered by a plain navy-blue long-sleeve shirt cuff.
- Marker: black body with a white label stripe, no text, no brand.
- Natural skin, clean short nails, soft even studio light from the top-left, NO cast shadow on the backdrop.
Background: flat solid pure magenta #FF00FF chroma-key, no gradient, no floor, no vignette, no shadow.
No pink, purple or magenta on the hand, marker or sleeve. No text, letters, numbers, logos or watermarks.
One hand only: no face, no body, no other people.
Format: landscape 3:2 (1536x1024), PNG.
```

Check by eye: correct anatomy (5 fingers, believable grip), tip lower-left, forearm exits right, flat magenta, no text.
Then: `python3 assets/hand/pack_hand.py <name>`.
