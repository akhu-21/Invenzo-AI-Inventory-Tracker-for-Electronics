from flask import Flask, request, render_template
import os
import keras
import numpy as np
import pandas as pd
from PIL import Image
import json

app = Flask(__name__)

# ✅ Load trained model
def create_model():
    model = keras.Sequential([
        keras.layers.Conv2D(32, (3,3), activation='relu', input_shape=(128,128,3)),
        keras.layers.MaxPooling2D(2,2),
        keras.layers.Conv2D(64, (3,3), activation='relu'),
        keras.layers.MaxPooling2D(2,2),
        keras.layers.Conv2D(128, (3,3), activation='relu'),
        keras.layers.MaxPooling2D(2,2),
        keras.layers.Flatten(),
        keras.layers.Dense(128, activation='relu'),
        keras.layers.Dropout(0.5),
        keras.layers.Dense(16, activation='softmax')
    ])
    return model

model = create_model()
model.load_weights("model_weights.weights.h5")

# ✅ Load CSV and clean column names
data = pd.read_csv("components_info.csv")
data.columns = data.columns.str.strip().str.lower()

# ✅ Load class labels
with open("labels.json") as f:
    class_indices = json.load(f)

classes = list(class_indices.keys())

# 🎯 Prediction function
def predict_image(img_path):
    img = Image.open(img_path).convert("RGB").resize((128, 128))
    img = np.array(img) / 255.0
    img = np.expand_dims(img, axis=0)

    prediction = model.predict(img)
    class_index = np.argmax(prediction)

    print("Prediction values:", prediction)
    print("Predicted class:", classes[class_index])

    return classes[class_index]

# 🌐 Main route
@app.route("/", methods=["GET", "POST"])
def index():
    result = None

    if request.method == "POST":
        file = request.files["image"]

        # Save uploaded file
        file.save("test.jpg")

        # Predict component
        prediction = predict_image("test.jpg")

        # Convert underscore → space and normalize class name
        comp_name = prediction.replace("_", " ").strip()

        if comp_name == "no components":
            result = {
                "name": "No components detected",
                "description": "No electronic components were detected in the uploaded image.",
                "usage": "-",
                "working": "-"
            }
        else:
            # Lookup in CSV
            info_row = data[data["component"] == comp_name]

            if not info_row.empty:
                info = info_row.iloc[0]

                result = {
                    "name": comp_name,
                    "description": info.get("description", "No description available"),
                    "usage": info.get("usage", "No usage info available"),
                    "working": info.get("working", "No working info available")
                }
            else:
                result = {
                    "name": comp_name,
                    "description": "Component not found in database",
                    "usage": "-",
                    "working": "-"
                }

    return render_template("index.html", result=result)

# 🚀 Run app
if __name__ == "__main__":
    app.run(debug=True)