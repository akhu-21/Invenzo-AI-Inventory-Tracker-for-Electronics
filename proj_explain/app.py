from flask import Flask, request, render_template
import tensorflow as tf
import numpy as np
import pandas as pd
from PIL import Image
import json
from fuzzywuzzy import process
from project_recommendation import recommend_components
from apriori_model import get_recommendations
from project_recommendation import generate_project_description
from project_recommendation import generate_project_steps
app = Flask(__name__)

# ✅ Load model safely
model = tf.keras.models.load_model("model.h5")

# ✅ Load component info
data = pd.read_csv("components_info.csv")
data.columns = data.columns.str.strip().str.lower()

# ✅ Load labels
with open("labels.json") as f:
    class_indices = json.load(f)

classes = list(class_indices.keys())

# 🎯 Prediction function
def predict_image(img_path):
    try:
        img = Image.open(img_path).convert("RGB").resize((128, 128))
        img = np.array(img) / 255.0
        img = np.expand_dims(img, axis=0)

        prediction = model.predict(img)
        confidence = float(np.max(prediction))
        class_index = int(np.argmax(prediction))

        print("Prediction:", prediction)
        print("Confidence:", confidence)
        print("Predicted:", classes[class_index])

        # 🔥 Unknown handling
        if confidence < 0.7:
            return "unknown"

        return classes[class_index]

    except Exception as e:
        print("Error in prediction:", e)
        return "unknown"

# 🌐 MAIN PAGE (IMAGE DETECTION)
@app.route("/", methods=["GET", "POST"])
def index():
    result = None

    if request.method == "POST":
        file = request.files.get("image")

        if file:
            file.save("test.jpg")

            prediction = predict_image("test.jpg")

            if prediction == "unknown":
                result = {
                    "name": "Unknown",
                    "description": "This is not a valid IoT component.",
                    "usage": "-",
                    "working": "-"
                }
            else:
                comp_name = prediction.replace("_", " ")

                components_list = data["component"].tolist()
                best_match, score = process.extractOne(comp_name, components_list)

                print("Matched with:", best_match, "Score:", score)

                if score > 70:
                    info_row = data[data["component"] == best_match]
                else:
                    info_row = pd.DataFrame()

                if not info_row.empty:
                    info = info_row.iloc[0]

                    result = {
                        "name": best_match,
                        "description": info.get("description", "No description"),
                        "usage": info.get("usage", "No usage"),
                        "working": info.get("working", "No working")
                    }
                else:
                    result = {
                        "name": comp_name,
                        "description": "Not found in database",
                        "usage": "-",
                        "working": "-"
                    }

    return render_template("index.html", result=result)

# 📦 PROJECT RECOMMENDATION
@app.route("/project", methods=["GET", "POST"])
def project():
    components = None
    project_title = None
    project_desc = None
    steps = None   # ✅ ADD THIS

    if request.method == "POST":
        project_name = request.form.get("project")

        if project_name:
            components = recommend_components(project_name)
            project_title = project_name

            # 🔥 extract component names
            component_names = []
            if components:
                component_names = [item["component"] for item in components]

            # 🔥 generate description
            project_desc = generate_project_description(project_name, component_names)

            # 🔥 generate steps (FIXED)
            steps = generate_project_steps(project_name, component_names)

    return render_template(
        "project.html",
        components=components,
        project_title=project_title,
        project_desc=project_desc,
        steps=steps   # ✅ PASS THIS
    )

# 🔗 COMPONENT RECOMMENDATION (APRIORI)
@app.route("/component_recommend", methods=["POST"])
def component_recommend():
    component = request.form.get("component")

    suggestions = []

    if component:
        suggestions = get_recommendations(component)

    return render_template("component.html", suggestions=suggestions)

# 🚀 RUN
if __name__ == "__main__":
    app.run(debug=True)