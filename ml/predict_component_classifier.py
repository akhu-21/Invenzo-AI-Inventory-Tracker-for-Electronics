import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from tensorflow.keras.models import load_model
import tensorflow as tf

# Set seeds for reproducibility
np.random.seed(42)
tf.random.set_seed(42)


def load_unified_model(model_path: Path):
    """Load the unified model.h5 file"""
    if not model_path.exists():
        raise FileNotFoundError(f'Model file not found: {model_path}')
    
    try:
        model = load_model(str(model_path), compile=False)
    except Exception as e:
        raise RuntimeError(f'Failed to load model {model_path}: {str(e)}')
    
    return model


def predict_image(image_path: Path, model):
    """Predict component class from image using unified model"""
    if not image_path.exists():
        raise FileNotFoundError(f'Image file not found: {image_path}')

    # Load and preprocess image to 128x128 (standard size)
    img = Image.open(image_path).convert('RGB').resize((128, 128))
    arr = np.asarray(img, dtype=np.float32) / 255.0
    arr = np.expand_dims(arr, axis=0)

    # Get prediction from model
    prediction = model.predict(arr, verbose=0)[0]
    
    # Get class index and confidence
    class_index = int(np.argmax(prediction))
    confidence = float(prediction[class_index])
    
    # Determine if confidence is high enough
    if confidence < 0.7:
        predicted_class = 'unknown'
    else:
        predicted_class = 'detected'
    
    return {
        'prediction': predicted_class,
        'confidence': round(confidence, 6),
        'class_index': class_index,
        'all_scores': {f'class_{i}': round(float(score), 6) for i, score in enumerate(prediction)}
    }


def main():
    parser = argparse.ArgumentParser(description='Predict component from image using unified model.')
    parser.add_argument('--image', required=True, help='Path to the image file to classify')
    parser.add_argument('--model', help='Path to the model.h5 file')
    parser.add_argument('--model-dir', help='Legacy model directory argument; if provided, model.h5 is loaded from this directory')
    parser.add_argument('--component', help='Legacy component argument kept for backward compatibility')
    parser.add_argument('--json', action='store_true', help='Print JSON output')
    args = parser.parse_args()

    try:
        model_path = Path(args.model) if args.model else None
        if model_path is None:
            if args.model_dir:
                candidate_model_path = Path(args.model_dir) / 'model.h5'
                model_path = candidate_model_path if candidate_model_path.exists() else Path('project_helper/inventory/model.h5')
            else:
                model_path = Path('project_helper/inventory/model.h5')

        model = load_unified_model(model_path)
        result = predict_image(Path(args.image), model)
        print(json.dumps(result))
    except Exception as exc:
        payload = {'error': str(exc)}
        print(json.dumps(payload))
        return 1

    return 0


if __name__ == '__main__':
    sys.exit(main())
