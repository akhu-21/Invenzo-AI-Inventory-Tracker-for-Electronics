import pandas as pd

file_path = 'dataset/iot_inventory_dataset.csv'
df = pd.read_csv(file_path)

print(f'Total rows before deduplication: {len(df)}')
print(f'Duplicate rows (complete): {df.duplicated().sum()}')
print(f'Duplicate SKUs: {df["SKU"].duplicated().sum()}')

if df.duplicated().sum() > 0:
    print('\nFirst few duplicates:')
    print(df[df.duplicated(keep=False)].sort_values('SKU').head(10))

# Remove duplicates and save
df_cleaned = df.drop_duplicates()
print(f'\nTotal rows after deduplication: {len(df_cleaned)}')
print(f'Rows removed: {len(df) - len(df_cleaned)}')

# Save the cleaned file
df_cleaned.to_csv(file_path, index=False)
print(f'\nFile saved: {file_path}')
