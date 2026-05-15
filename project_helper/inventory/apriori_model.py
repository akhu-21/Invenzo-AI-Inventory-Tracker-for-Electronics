from pathlib import Path

import pandas as pd
from mlxtend.frequent_patterns import apriori, association_rules
from mlxtend.preprocessing import TransactionEncoder

# Load dataset
BASE_DIR = Path(__file__).resolve().parents[2]
df = pd.read_csv(BASE_DIR / "proj_explain" / "transactions.csv")

# Convert string → list
transactions = df['components'].apply(lambda x: x.split(','))

# One-hot encoding
te = TransactionEncoder()
te_data = te.fit(transactions).transform(transactions)
df2 = pd.DataFrame(te_data, columns=te.columns_)

# Apply Apriori
frequent = apriori(df2, min_support=0.2, use_colnames=True)

rules = association_rules(frequent, metric="confidence", min_threshold=0.5)

# 🎯 FUNCTION YOU WILL USE
def get_recommendations(component):
    component = component.lower()

    suggestions = []

    for _, row in rules.iterrows():
        if component in row['antecedents']:
            suggestions.extend(list(row['consequents']))

    return list(set(suggestions))