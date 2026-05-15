#!/usr/bin/env python3
import argparse
import json
from pathlib import Path
from PIL import Image
import numpy as np
from tensorflow.keras.models import load_model


def main():
    parser = argparse.ArgumentParser(description='Predict originality for a specific component model')
    parser.add_argument('--component-key', required=True)
    parser.add_argument('--image', required=True)
    parser.add_argument('--json', action='store_true')
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parents[1]
    models_meta = repo_root / 'ml' / 'models' / 'components_meta.json'

    try:
        with open(models_meta, 'r', encoding='utf-8') as fh:
            meta = json.load(fh)
    except Exception as e:
        print(json.dumps({'error': f'Failed to load metadata: {e}'}))
        return 1

    components = meta.get('components', {})
    comp = components.get(args.component_key)
    if not comp:
        print(json.dumps({'error': f'Unsupported component: {args.component_key}'}))
        return 1

    model_file = comp.get('model_file')
    if not model_file:
        print(json.dumps({'error': f'No model file for component: {args.component_key}'}))
        return 1

    model_path = repo_root / 'ml' / 'models' / model_file
    if not model_path.exists():
        print(json.dumps({'error': f'Model file not found: {model_path}'}))
        return 1

    try:
        model = load_model(str(model_path), compile=False)
    except Exception as e:
        print(json.dumps({'error': f'Failed to load model: {e}'}))
        return 1

    image_size = meta.get('image_size', [224, 224])

    img_path = Path(args.image)
    if not img_path.exists():
        print(json.dumps({'error': 'Image file not found'}))
        return 1

    img = Image.open(str(img_path)).convert('RGB').resize((int(image_size[0]), int(image_size[1])))
    arr = np.asarray(img, dtype=np.float32) / 255.0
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

    out = {
        'prediction': pred,
        'confidence': round(conf, 6),
        'component_key': args.component_key,
        'model_file': model_file
    }

    print(json.dumps(out))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
