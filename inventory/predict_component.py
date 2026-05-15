import argparse
import json
import os
from pathlib import Path

import numpy as np
import pandas as pd
from PIL import Image

import keras


def normalize_component_name(label: str) -> str:
    text = str(label or '').strip().lower()
    text = text.replace('_', ' ')
    # Keep compatibility with existing typo in labels.json
    text = text.replace('ardunio', 'arduino')
    return ' '.join(text.split())


def load_assets(base_dir: Path):
    weights_path = base_dir / 'model_weights.weights.h5'
    labels_path = base_dir / 'labels.json'
    components_csv = base_dir / 'components_info.csv'

    if not weights_path.exists():
        raise FileNotFoundError(f'Model weights not found: {weights_path}')
    if not labels_path.exists():
        raise FileNotFoundError(f'Labels file not found: {labels_path}')
    if not components_csv.exists():
        raise FileNotFoundError(f'Components CSV not found: {components_csv}')

    # Create model architecture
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
    
    # Load weights
    model.load_weights(str(weights_path))


    with labels_path.open('r', encoding='utf-8') as f:
        class_indices = json.load(f)

    # Build stable index->label map
    index_to_label = {int(index): label for label, index in class_indices.items()}

    info_df = pd.read_csv(components_csv)
    info_df.columns = [str(c).strip().lower() for c in info_df.columns]
    if 'component' in info_df.columns:
        info_df['component'] = info_df['component'].astype(str).str.strip().str.lower()

    return model, index_to_label, info_df


def predict(image_path: Path, model, index_to_label, info_df):
    if not image_path.exists():
        raise FileNotFoundError(f'Image not found: {image_path}')

    img = Image.open(image_path).convert('RGB').resize((128, 128))
    arr = np.array(img, dtype=np.float32) / 255.0
    arr = np.expand_dims(arr, axis=0)

    prediction = model.predict(arr, verbose=0)
    scores = prediction[0]
    class_index = int(np.argmax(scores))
    confidence = float(scores[class_index])

    # If confidence is below threshold, classify as no components
    if confidence < 0.5:
        component_name = 'no components'
        class_index = 15  # as per labels.json
    else:
        raw_label = index_to_label.get(class_index, 'unknown_component')
        component_name = normalize_component_name(raw_label)

    result = {
        'component_name': component_name,
        'confidence': round(confidence, 6),
        'class_index': class_index,
        'description': 'No description available',
        'usage': 'No usage info available',
        'working': 'No working info available'
    }

    if 'component' in info_df.columns:
        row = info_df[info_df['component'] == component_name]
        if not row.empty:
            record = row.iloc[0]
            result['description'] = str(record.get('description', result['description']))
            result['usage'] = str(record.get('usage', result['usage']))
            result['working'] = str(record.get('working', result['working']))

    return result


def main():
    parser = argparse.ArgumentParser(description='Predict electronic component from image')
    parser.add_argument('--image', required=True, help='Path to image file')
    parser.add_argument('--base-dir', default='inventory', help='Directory containing model/data files')
    parser.add_argument('--json', action='store_true', help='Return JSON output')
    args = parser.parse_args()

    try:
        base_dir = Path(args.base_dir)
        model, index_to_label, info_df = load_assets(base_dir)
        result = predict(Path(args.image), model, index_to_label, info_df)

        if args.json:
            print(json.dumps(result))
        else:
            print(f"Detected: {result['component_name']}")
            print(f"Confidence: {result['confidence']}")
            print(f"Description: {result['description']}")
            print(f"Usage: {result['usage']}")
            print(f"Working: {result['working']}")
    except Exception as exc:
        payload = {'error': str(exc)}
        if args.json:
            print(json.dumps(payload))
        else:
            print(f'Error: {exc}')
        raise SystemExit(1)


if __name__ == '__main__':
    main()
