Project Helper
===============

YouTube: https://www.youtube.com/watch?v=dQw4w9WgXcQ

This folder contains the new `project_helper` integration for the Student "Project Helper" section.

Files:

- `model.h5` — trained Keras model (place your trained model here).
- `project_predictor.py` — a lightweight shim that returns a JSON payload with model presence and a demo YouTube link.

How to Add Your YouTube Demo Link:

Update the YouTube link at the top of this file (line 3) with your own video URL.

The server will automatically read this line and include the link in API responses for any project search.
