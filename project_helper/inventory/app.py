from flask import Flask, request, render_template
from pathlib import Path
import tensorflow as tf
import numpy as np
import pandas as pd
from PIL import Image
import json
from fuzzywuzzy import process
from youtube_links import youtube_links

from project_recommendation import (
    recommend_components,
    generate_project_description,
    generate_project_steps
)

from apriori_model import get_recommendations

app = Flask(__name__)
BASE_DIR = Path(__file__).resolve().parent

# ✅ Load model
model = tf.keras.models.load_model(BASE_DIR / "model.h5", compile=False)

# ✅ Load component info
data = pd.read_csv(BASE_DIR / "components_info.csv")
data.columns = data.columns.str.strip().str.lower()

# ✅ Load labels
with open(BASE_DIR.parents[1] / "proj_explain" / "labels.json") as f:
    class_indices = json.load(f)

classes = list(class_indices.keys())

# --- Originality models metadata + cache
ML_MODELS_META = Path(__file__).resolve().parents[1].joinpath('..', 'ml', 'models', 'components_meta.json').resolve()
_originality_model_cache = {}

# 🎯 Prediction function
def predict_image(img_path):

    try:
        # ✅ Load image
        img = Image.open(img_path).convert("RGB").resize((128, 128))

        # ✅ Convert to array
        img = np.array(img) / 255.0

        # ✅ Add batch dimension
        img = np.expand_dims(img, axis=0)

        # ✅ Predict
        prediction = model.predict(img)

        # ✅ Confidence
        confidence = float(np.max(prediction))

        # ✅ Class index
        class_index = int(np.argmax(prediction))

        # ✅ Predicted class
        predicted_class = classes[class_index]

        print("Prediction:", prediction)
        print("Confidence:", confidence)
        print("Predicted:", predicted_class)

        # ✅ Unknown detection
        if confidence < 0.7:
            return "unknown", confidence

        # ✅ Return prediction + confidence
        return predicted_class, confidence

    except Exception as e:

        print("Error in prediction:", e)

        return "unknown", 0

def _load_components_meta():
    if not ML_MODELS_META.exists():
        return None
    with open(ML_MODELS_META, 'r', encoding='utf-8') as fh:
        return json.load(fh)

def predict_originality_for_component(component_key, image_path):
    """Return (prediction_label, confidence) where prediction_label is 'original'|'clone' or None on error."""
    try:
        meta = _load_components_meta()
        if not meta:
            return None, 0.0

        components = meta.get('components', {})
        comp = components.get(component_key)
        if not comp:
            return None, 0.0

        model_file = comp.get('model_file')
        if not model_file:
            return None, 0.0

        model_path = Path(__file__).resolve().parents[2] / 'ml' / 'models' / model_file

        # load model (cache)
        model = _originality_model_cache.get(model_file)
        if model is None:
            model = tf.keras.models.load_model(str(model_path), compile=False)
            _originality_model_cache[model_file] = model

        # image size from metadata
        image_size = meta.get('image_size', [224, 224])

        img = Image.open(image_path).convert('RGB').resize((int(image_size[0]), int(image_size[1])))
        arr = np.array(img, dtype=np.float32) / 255.0
        arr = np.expand_dims(arr, axis=0)

        raw = model.predict(arr, verbose=0)[0]
        raw = np.asarray(raw).reshape(-1)

        class_labels = meta.get('class_labels', ['clone', 'original'])
        threshold = float(meta.get('threshold', 0.35) or 0.35)

        if len(raw) == 1:
            score = float(raw[0])
            pred = 'original' if score >= threshold else 'clone'
            conf = score if pred == 'original' else 1.0 - score
        else:
            best = int(np.argmax(raw))
            pred = class_labels[best]
            conf = float(raw[best])

        return pred, round(conf, 6)

    except Exception:
        return None, 0.0


# 🌐 MAIN PAGE
@app.route("/", methods=["GET", "POST"])
def index():

    result = None

    if request.method == "POST":

        file = request.files.get("image")

        if file:

            file.save("test.jpg")

            # ✅ FIXED
            prediction, confidence = predict_image("test.jpg")

            # ✅ UNKNOWN
            if prediction == "unknown":

                result = {
                    "name": "Unknown",
                    "description": "This is not a valid IoT component.",
                    "usage": "-",
                    "working": "-"
                }

            else:

                # ✅ Convert underscore to space
                comp_name = prediction.replace("_", " ")

                # ✅ Fuzzy match
                components_list = data["component"].tolist()

                best_match, score = process.extractOne(
                    comp_name,
                    components_list
                )

                print("Matched with:", best_match)
                print("Score:", score)

                if score > 70:
                    info_row = data[data["component"] == best_match]
                else:
                    info_row = pd.DataFrame()

                # ✅ Found component
                if not info_row.empty:

                    info = info_row.iloc[0]

                    result = {
                        "name": best_match,
                        "description": info.get(
                            "description",
                            "No description"
                        ),

                        "usage": info.get(
                            "usage",
                            "No usage"
                        ),

                        "working": info.get(
                            "working",
                            "No working"
                        )
                    }

                # ❌ Not found
                else:

                    result = {
                        "name": comp_name,
                        "description": "Not found in database",
                        "usage": "-",
                        "working": "-"
                    }

    return render_template(
        "index.html",
        result=result
    )


# 📦 PROJECT RECOMMENDATION
@app.route("/project", methods=["GET", "POST"])
def project():

    components = None
    project_title = None
    project_desc = None
    steps = None

    # ✅ video links
    video_links = []

    if request.method == "POST":

        project_name = request.form.get("project")

        if project_name:

            # ✅ get components
            components = recommend_components(project_name)

            # ✅ project title
            project_title = project_name

            # ✅ component names
            component_names = []

            if components:

                component_names = [
                    item["component"]
                    for item in components
                ]

            # ✅ project description
            project_desc = generate_project_description(
                project_name,
                component_names
            )

            # ✅ project build steps
            steps = generate_project_steps(
                project_name,
                component_names
            )

            # ✅ Dynamic YouTube tutorial search
            search_query = (
                project_name +
                " arduino project tutorial"
            )

            youtube_search_link = (
                "https://www.youtube.com/results?search_query="
                + search_query.replace(" ", "+")
            )

            # ✅ store inside list
            video_links = [youtube_search_link]

    return render_template(
        "project.html",
        components=components,
        project_title=project_title,
        project_desc=project_desc,
        steps=steps,
        video_links=video_links
    )
# 🔗 COMPONENT RECOMMENDATION
@app.route("/component_recommend", methods=["POST"])
def component_recommend():

    component = request.form.get("component")

    suggestions = []

    if component:
        suggestions = get_recommendations(component)

    return render_template(
        "component.html",
        suggestions=suggestions
    )


# 🔥 ORIGINAL vs DUPLICATE DETECTOR
@app.route("/authenticity", methods=["GET", "POST"])
def authenticity():

    result = None

    if request.method == "POST":

        file = request.files.get("image")

        if file:

            file.save("test.jpg")

            # ✅ prediction + confidence (component classifier)
            prediction, confidence = predict_image("test.jpg")

            # Normalize predicted label to display name
            comp_name = prediction.replace("_", " ")

            # Try to determine originality using per-component originality models
            comp_key = prediction.lower().replace(' ', '_')
            orig_label, orig_conf = predict_originality_for_component(comp_key, "test.jpg")

            if orig_label:
                status = "Original Component" if orig_label == 'original' else "Duplicate/Clone Component"
                # combine confidences: show component confidence and originality confidence
                result = {
                    "name": comp_name,
                    "status": status,
                    "component_confidence": round(confidence * 100, 2),
                    "originality_confidence": round(orig_conf * 100, 2)
                }
            else:
                # fallback: original/clone not available for this component
                result = {
                    "name": comp_name,
                    "status": "Unknown",
                    "component_confidence": round(confidence * 100, 2),
                    "originality_confidence": None
                }

    return render_template(
        "authenticity.html",
        result=result
    )


# 🚀 RUN APP
if __name__ == "__main__":
    app.run(debug=True)