#!/usr/bin/env python3
"""
Simple Object Detection Script for Component Scanner
Uses pre-trained YOLOv8 to detect if any objects are present in the image
"""

import os
import sys
import json
import argparse
from pathlib import Path
from ultralytics import YOLO

def detect_objects(image_path, conf_threshold=0.3):
    """
    Detect if any objects are present in the image
    Returns detection results
    """
    if not os.path.exists(image_path):
        raise FileNotFoundError(f"Image not found: {image_path}")

    # Load pre-trained YOLOv8 model (nano for speed)
    model = YOLO('yolov8n.pt')

    # Run inference
    results = model(image_path, conf=conf_threshold, verbose=False)

    if len(results) == 0:
        return {
            'has_objects': False,
            'object_count': 0,
            'message': 'No objects detected'
        }

    result = results[0]

    object_count = 0
    if result.boxes is not None:
        object_count = len(result.boxes)

    return {
        'has_objects': object_count > 0,
        'object_count': object_count,
        'message': f'Detected {object_count} object(s)'
    }

def main():
    parser = argparse.ArgumentParser(description='Detect objects in image')
    parser.add_argument('--image', type=str, required=True, help='Path to image')
    parser.add_argument('--conf', type=float, default=0.3, help='Confidence threshold')
    parser.add_argument('--json', action='store_true', help='Output JSON format')

    args = parser.parse_args()

    try:
        result = detect_objects(args.image, args.conf)

        if args.json:
            print(json.dumps(result, indent=2))
        else:
            print(f"Objects detected: {result['has_objects']}")
            print(f"Object count: {result['object_count']}")
            print(f"Message: {result['message']}")

    except Exception as e:
        if args.json:
            print(json.dumps({'error': str(e)}, indent=2))
        else:
            print(f"ERROR: {e}")
        sys.exit(1)

if __name__ == '__main__':
    main()