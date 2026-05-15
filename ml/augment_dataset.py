#!/usr/bin/env python3
"""
Dataset Augmentation Script for Component Scanner
Generates additional training images using various augmentation techniques
"""

import os
import sys
import argparse
import random
import shutil
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

def augment_image(image_path, output_dir, base_name, num_augmentations=5):
    """
    Generate augmented versions of an image
    """
    try:
        # Open image
        img = Image.open(image_path)
        if img.mode != 'RGB':
            img = img.convert('RGB')

        augmented_images = []

        for i in range(num_augmentations):
            # Start with original
            aug_img = img.copy()

            # Random rotation
            if random.random() > 0.5:
                angle = random.randint(-15, 15)
                aug_img = aug_img.rotate(angle, expand=True)

            # Random flip
            if random.random() > 0.5:
                if random.random() > 0.5:
                    aug_img = aug_img.transpose(Image.FLIP_LEFT_RIGHT)
                else:
                    aug_img = aug_img.transpose(Image.FLIP_TOP_BOTTOM)

            # Random brightness adjustment
            if random.random() > 0.7:
                enhancer = ImageEnhance.Brightness(aug_img)
                factor = random.uniform(0.8, 1.2)
                aug_img = enhancer.enhance(factor)

            # Random contrast adjustment
            if random.random() > 0.7:
                enhancer = ImageEnhance.Contrast(aug_img)
                factor = random.uniform(0.8, 1.2)
                aug_img = enhancer.enhance(factor)

            # Random color adjustment
            if random.random() > 0.7:
                enhancer = ImageEnhance.Color(aug_img)
                factor = random.uniform(0.8, 1.2)
                aug_img = enhancer.enhance(factor)

            # Random sharpness adjustment
            if random.random() > 0.7:
                enhancer = ImageEnhance.Sharpness(aug_img)
                factor = random.uniform(0.8, 1.5)
                aug_img = enhancer.enhance(factor)

            # Random crop and resize (simulate different distances)
            if random.random() > 0.6:
                width, height = aug_img.size
                crop_size = random.uniform(0.8, 1.0)
                crop_width = int(width * crop_size)
                crop_height = int(height * crop_size)
                left = random.randint(0, width - crop_width)
                top = random.randint(0, height - crop_height)
                aug_img = aug_img.crop((left, top, left + crop_width, top + crop_height))
                aug_img = aug_img.resize((width, height), Image.LANCZOS)

            # Add slight blur sometimes
            if random.random() > 0.8:
                aug_img = aug_img.filter(ImageFilter.GaussianBlur(radius=random.uniform(0.5, 1.5)))

            # Save augmented image
            aug_filename = f"{base_name}_aug_{i+1}.jpg"
            aug_path = output_dir / aug_filename
            aug_img.save(aug_path, 'JPEG', quality=95)
            augmented_images.append(aug_path)

        return augmented_images

    except Exception as e:
        print(f"Error augmenting {image_path}: {e}")
        return []

def add_noise_to_image(image_path, output_dir, base_name, num_variations=3):
    """
    Add different types of noise to images
    """
    try:
        img = cv2.imread(str(image_path))
        if img is None:
            return []

        noisy_images = []

        for i in range(num_variations):
            noisy_img = img.copy()

            noise_type = random.choice(['gaussian', 'salt_pepper', 'speckle'])

            if noise_type == 'gaussian':
                # Gaussian noise
                mean = 0
                sigma = random.uniform(5, 15)
                gauss = np.random.normal(mean, sigma, img.shape).astype(np.uint8)
                noisy_img = cv2.add(img, gauss)

            elif noise_type == 'salt_pepper':
                # Salt and pepper noise
                prob = random.uniform(0.01, 0.05)
                rnd = np.random.rand(*img.shape[:2])
                noisy_img[rnd < prob/2] = 0
                noisy_img[rnd > 1 - prob/2] = 255

            elif noise_type == 'speckle':
                # Speckle noise
                gauss = np.random.randn(*img.shape) * random.uniform(0.1, 0.3)
                noisy_img = img + img * gauss
                noisy_img = np.clip(noisy_img, 0, 255).astype(np.uint8)

            # Save noisy image
            noisy_filename = f"{base_name}_noise_{i+1}.jpg"
            noisy_path = output_dir / noisy_filename
            cv2.imwrite(str(noisy_path), noisy_img)
            noisy_images.append(noisy_path)

        return noisy_images

    except Exception as e:
        print(f"Error adding noise to {image_path}: {e}")
        return []

def augment_dataset(dataset_path, output_path=None, augmentations_per_image=10):
    """
    Augment the entire dataset
    """
    dataset_path = Path(dataset_path)
    if output_path is None:
        output_path = dataset_path.parent / f"{dataset_path.name}_augmented"
    else:
        output_path = Path(output_path)

    print(f"Augmenting dataset from {dataset_path} to {output_path}")

    # Create output directory structure
    for component_dir in dataset_path.iterdir():
        if component_dir.is_dir():
            (output_path / component_dir.name).mkdir(parents=True, exist_ok=True)

    total_original = 0
    total_augmented = 0

    # Process each component directory
    for component_dir in dataset_path.iterdir():
        if not component_dir.is_dir():
            continue

        component_name = component_dir.name
        output_component_dir = output_path / component_name
        print(f"Processing {component_name}...")

        # Copy original images
        original_images = []
        for img_path in component_dir.glob('*.jpg'):
            original_images.append(img_path)
            # Copy original
            shutil.copy2(img_path, output_component_dir / img_path.name)

        for img_path in component_dir.glob('*.png'):
            original_images.append(img_path)
            # Convert and copy
            img = Image.open(img_path)
            if img.mode != 'RGB':
                img = img.convert('RGB')
            img.save(output_component_dir / img_path.with_suffix('.jpg').name, 'JPEG', quality=95)

        total_original += len(original_images)

        # Generate augmentations for each original image
        for img_path in original_images:
            base_name = img_path.stem

            # Standard augmentations
            aug_images = augment_image(
                img_path,
                output_component_dir,
                base_name,
                num_augmentations=max(1, augmentations_per_image // 2)
            )

            # Noise augmentations
            noise_images = add_noise_to_image(
                img_path,
                output_component_dir,
                base_name,
                num_variations=max(1, augmentations_per_image // 3)
            )

            total_augmented += len(aug_images) + len(noise_images)

        print(f"  {component_name}: {len(original_images)} original + {len(aug_images) + len(noise_images)} augmented images")

    print(f"\nDataset augmentation complete!")
    print(f"Original images: {total_original}")
    print(f"Augmented images: {total_augmented}")
    print(f"Total images: {total_original + total_augmented}")
    print(f"Augmented dataset saved to: {output_path}")

    return output_path

def main():
    parser = argparse.ArgumentParser(description='Augment component dataset')
    parser.add_argument('--dataset-path', type=str, default='dataset/student_dataset',
                       help='Path to original dataset')
    parser.add_argument('--output-path', type=str, default=None,
                       help='Path to save augmented dataset')
    parser.add_argument('--augmentations', type=int, default=10,
                       help='Number of augmentations per original image')

    args = parser.parse_args()

    dataset_path = Path(args.dataset_path)
    if not dataset_path.exists():
        print(f"ERROR: Dataset path not found: {dataset_path}")
        sys.exit(1)

    augment_dataset(args.dataset_path, args.output_path, args.augmentations)

if __name__ == '__main__':
    main()